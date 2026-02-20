# Phase 1: SSH Foundation - Research

**Researched:** 2026-02-20
**Domain:** SSH key management, GitHub Secrets, Linux user administration, appleboy/ssh-action
**Confidence:** HIGH

---

## Summary

Phase 1 establishes the prerequisite for all subsequent CI/CD phases: a working, authenticated SSH
channel from GitHub Actions to the VPS at `72.61.52.70`. This is not a complex technical problem —
it is a well-documented operational procedure with a clear sequence of steps and no meaningful
alternative approaches.

The standard approach is: generate an ED25519 key pair locally (passphrase-empty for CI), create a
dedicated `deploy` user on the VPS that belongs to the `docker` group, place the public key in
`/home/deploy/.ssh/authorized_keys` with correct permissions (700 for `.ssh`, 600 for
`authorized_keys`), and store the private key content verbatim as `VPS_SSH_KEY` in GitHub Secrets
alongside `VPS_HOST` (`72.61.52.70`) and `VPS_USER` (`deploy`). The `appleboy/ssh-action@v1`
action handles the SSH connection mechanics; its `fingerprint` parameter enables host identity
validation without relying on a pre-populated `known_hosts` file.

A dedicated `deploy` user (not root) with `docker` group membership is the correct security
posture: it grants exactly the permissions needed to run `docker compose` commands without
requiring root access. Root SSH with a static CI key is a documented attack vector — CI supply-chain
incidents (tj-actions, etc.) in 2025 demonstrate this is an active risk, not theoretical. Using
`deploy` in the `docker` group eliminates that blast radius.

**Primary recommendation:** Create `deploy` user in docker group, generate ED25519 key pair,
store private key as `VPS_SSH_KEY` in GitHub Secrets, use `appleboy/ssh-action@v1` with the
`fingerprint` input for host validation.

---

## Standard Stack

### Core

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| `appleboy/ssh-action` | v1.2.5 (use `@v1` tag) | Execute remote SSH commands from GitHub Actions | Purpose-built, 6000+ stars, ED25519 support, handles multi-line scripts, Go-based (not Python) |
| `ssh-keygen` | OpenSSH built-in | Generate ED25519 key pair | System tool, no installation needed |
| GitHub Secrets | Repository-level | Store private key and VPS credentials | Native GitHub feature, values are masked in logs automatically |
| Linux user management | OS built-in (`useradd`, `usermod`) | Create deploy user and add to docker group | Standard POSIX user administration |

### Supporting

| Tool | Version | Purpose | When to Use |
|------|---------|---------|-------------|
| `ssh-keyscan` | OpenSSH built-in | Retrieve VPS host fingerprint for storage in GitHub Secrets | Pre-flight step to capture fingerprint before configuring the workflow |
| `chmod` / `chown` | OS built-in | Set correct permissions on `.ssh/` and `authorized_keys` | Required — SSH daemon refuses keys with wrong permissions |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `appleboy/ssh-action@v1` | `webfactory/ssh-agent` + raw `ssh` step | appleboy is purpose-built and simpler; webfactory adds flexibility for complex multi-host scenarios but requires more boilerplate |
| `appleboy/ssh-action@v1` | `shimataro/ssh-key-action` + raw `ssh` step | shimataro installs key to agent; valid alternative but adds a step; not needed for simple remote execution |
| Dedicated `deploy` user | Root user with SSH key | Root = full server compromise if key leaks; deploy user limits blast radius to docker operations only |
| ED25519 | RSA 4096 | ED25519 is smaller, faster, and avoids modern Ubuntu RSA algorithm restrictions; RSA still works but is legacy |
| `appleboy/ssh-action` `fingerprint` input | `ssh-keyscan` in `known_hosts` pre-step | Both prevent MITM; `fingerprint` is simpler and built into the action; `known_hosts` approach requires an extra step but is the traditional method |

**No installation needed.** All tools are OS-level or GitHub-native.

---

## Architecture Patterns

### Recommended Project Structure

This phase involves no code files — it is purely operational setup:

```
GitHub Secrets (repository settings):
  VPS_HOST        = "72.61.52.70"
  VPS_USER        = "deploy"
  VPS_SSH_KEY     = "-----BEGIN OPENSSH PRIVATE KEY-----\n..."
  VPS_FINGERPRINT = "SHA256:xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

VPS filesystem (72.61.52.70):
  /home/deploy/                  # deploy user home directory
  /home/deploy/.ssh/             # SSH config directory (chmod 700)
  /home/deploy/.ssh/authorized_keys  # public key file (chmod 600)

Local (developer workstation, temporary):
  ~/.ssh/context_server_deploy      # private key (stored as VPS_SSH_KEY, then delete)
  ~/.ssh/context_server_deploy.pub  # public key (copied to VPS authorized_keys)
```

### Pattern 1: ED25519 Key Generation + Deploy User Setup

**What:** Generate a dedicated ED25519 key pair for CI use. Create a `deploy` OS user with `docker`
group membership. Place the public key in the deploy user's `authorized_keys`. Store private key
in GitHub Secrets.

**When to use:** Always — this is the only pattern for this phase.

**Key generation (run locally, not on VPS):**

```bash
# Source: https://github.com/appleboy/ssh-action + drewgoldsberry.com guide
ssh-keygen -t ed25519 -a 100 -C "github-actions-context-server-deploy" -f ~/.ssh/context_server_deploy
# Leave passphrase EMPTY — GitHub Actions cannot type passphrases interactively
```

**Deploy user creation (run as root on VPS via existing SSH session):**

```bash
# Source: Standard Linux user administration
# Create user with bash shell and home directory
useradd -m -s /bin/bash -G docker deploy

# Create SSH directory with correct permissions
mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh

# Add the public key (paste content of ~/.ssh/context_server_deploy.pub)
echo "ssh-ed25519 AAAA... github-actions-context-server-deploy" >> /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
```

**Verify deploy user has docker group membership:**

```bash
id deploy
# Expected output includes: groups=...,docker
```

**Verify SSH works (from local workstation):**

```bash
ssh -i ~/.ssh/context_server_deploy deploy@72.61.52.70 "echo ok"
# Must exit 0 without any prompts
```

### Pattern 2: GitHub Secrets Storage

**What:** Store the private key, host address, username, and host fingerprint as GitHub repository
secrets. Never commit them to the repository.

**When to use:** After key generation and VPS setup are complete.

```bash
# Get the VPS host fingerprint (run from local workstation AFTER confirming genuine connection)
# Source: appleboy/ssh-action README
ssh-keyscan -H 72.61.52.70 | ssh-keygen -lf - | grep ed25519
# Output format: 2048 SHA256:xxxx... 72.61.52.70 (ED25519)
# Store "SHA256:xxxx..." as VPS_FINGERPRINT in GitHub Secrets

# Copy private key content to clipboard (macOS)
cat ~/.ssh/context_server_deploy | pbcopy
# Or display for manual copy
cat ~/.ssh/context_server_deploy
# Store entire content (including BEGIN/END lines) as VPS_SSH_KEY
```

GitHub Secrets to create (repository → Settings → Secrets and variables → Actions):

| Secret Name | Value |
|-------------|-------|
| `VPS_HOST` | `72.61.52.70` |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | Full private key content (include `-----BEGIN OPENSSH PRIVATE KEY-----` header) |
| `VPS_FINGERPRINT` | SHA256 fingerprint string from `ssh-keyscan` step above |

### Pattern 3: Workflow Verification Step

**What:** A minimal GitHub Actions workflow step that tests the SSH connection without deploying
anything. Used to verify Phase 1 is complete.

**When to use:** As the acceptance test for this phase.

```yaml
# Source: appleboy/ssh-action README + official marketplace page
name: Test SSH Connection

on:
  workflow_dispatch:  # Manual trigger for testing only

jobs:
  test-ssh:
    runs-on: ubuntu-latest
    steps:
      - name: Test SSH connection to VPS
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          fingerprint: ${{ secrets.VPS_FINGERPRINT }}
          script: echo ok
```

This step must exit 0 without password prompts to satisfy the phase success criterion.

### Anti-Patterns to Avoid

- **Using root as `VPS_USER`:** Root SSH + static key = full server compromise if key leaks.
  If the `appleboy/ssh-action` supply chain is compromised, an attacker reads `VPS_SSH_KEY`
  from the environment and has root access. Use `deploy` user with `docker` group instead.

- **Passphrase on the private key:** GitHub Actions cannot type a passphrase interactively.
  A passphrase-protected key will cause authentication to fail silently. Leave passphrase empty.

- **Using `StrictHostKeyChecking=no` in SSH commands:** Disables host verification, opening MITM.
  Use `appleboy/ssh-action`'s `fingerprint` input instead.

- **Storing secrets in workflow YAML:** The workflow file is committed to the repository.
  Hardcoded IPs, keys, or passwords in the YAML are visible to anyone with repo access.
  Use `${{ secrets.NAME }}` references only.

- **Using `ssh-keyscan` without verification:** `ssh-keyscan 72.61.52.70` retrieves the host
  key without confirming it is genuine. Run `ssh-keyscan` immediately after your first verified
  login (when you know the connection is authentic) and store the result as `VPS_FINGERPRINT`.

- **Adding root's public key to root's authorized_keys:** If you create the key as your dev
  user and then add it to `/root/.ssh/authorized_keys` on the VPS, future phases will need root
  access. The `deploy` user approach is cleaner from the start.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSH command execution from Actions | Custom `run: ssh -i key host "command"` step | `appleboy/ssh-action@v1` | Handles key loading, multi-line scripts, timeouts, fingerprint verification, connection retries cleanly |
| Host key verification | Manual `known_hosts` management in bash | `appleboy/ssh-action` `fingerprint` input | One field in YAML vs. a multi-step bash sequence prone to errors |
| Secret masking | `sed` to redact secrets from logs | GitHub Secrets (`${{ secrets.X }}`) | GitHub automatically masks secret values in all log output |

**Key insight:** SSH setup for CI is a solved operational problem. Every component needed
(key generation, user creation, secrets storage, SSH execution in Actions) has a standard tool.
No custom scripting is needed for Phase 1.

---

## Common Pitfalls

### Pitfall 1: Wrong File Permissions on authorized_keys

**What goes wrong:** SSH daemon silently rejects connections. `ssh -v` output shows "Authentication
failed" with no useful error. The key is correct but permissions are wrong.

**Why it happens:** SSH has strict permission requirements. If `.ssh/` is world-readable (e.g.,
755) or `authorized_keys` is group-writable (e.g., 644), sshd ignores the file entirely as a
security measure.

**How to avoid:**
```bash
chmod 700 /home/deploy/.ssh
chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
```

**Warning signs:** `ssh -v` shows "Authentications that can continue: publickey" but auth fails;
`/var/log/auth.log` on server shows "Authentication refused: bad ownership or modes for file".

---

### Pitfall 2: Passphrase Entered During Key Generation

**What goes wrong:** `appleboy/ssh-action` fails with a cryptic authentication error because
the private key stored in `VPS_SSH_KEY` is passphrase-protected. The action cannot supply the
passphrase interactively.

**Why it happens:** `ssh-keygen` prompts for a passphrase. Developers habitually enter one for
security. CI cannot handle interactive prompts.

**How to avoid:** Press Enter (empty) at both passphrase prompts during `ssh-keygen`. If a key
was already generated with a passphrase, regenerate it:
```bash
ssh-keygen -p -f ~/.ssh/context_server_deploy  # Remove passphrase by entering empty new passphrase
```

**Warning signs:** `appleboy/ssh-action` step fails; GitHub Actions log shows
"ssh: handshake failed: ssh: unable to authenticate".

---

### Pitfall 3: Deploy User Not in Docker Group

**What goes wrong:** Phase 1 SSH test passes (user can connect), but later phases fail when
deploy user runs `docker compose` commands. Error: "permission denied while trying to connect
to the Docker daemon socket".

**Why it happens:** Docker daemon socket (`/var/run/docker.sock`) is owned by root:docker.
Users must be in the `docker` group to use Docker without sudo. `usermod -aG docker deploy`
adds the group but the change takes effect only at next login.

**How to avoid:** Add to group during user creation (`useradd -m -s /bin/bash -G docker deploy`)
and verify immediately:
```bash
id deploy
# Must show docker in groups before continuing
```

For group membership to apply to existing sessions, the user must log out and back in, or use
`newgrp docker`.

**Warning signs:** `ssh deploy@72.61.52.70 "docker ps"` returns "Got permission denied while
trying to connect to the Docker daemon socket".

---

### Pitfall 4: Private Key Stored Without Newlines (Truncated Secret)

**What goes wrong:** GitHub Secrets sometimes strips trailing newlines or the pasted content
is truncated. The action fails to parse the private key format.

**Why it happens:** OpenSSH private key format is strict. The key must end with a newline
after `-----END OPENSSH PRIVATE KEY-----`. If the final newline is lost, the key is malformed.

**How to avoid:** Paste the full key content including the trailing newline. Verify the stored
secret by checking if actions using it succeed. If the key is malformed, re-paste it.

**Warning signs:** `appleboy/ssh-action` fails with "ssh: no key found" or key parsing errors
in the workflow log.

---

### Pitfall 5: VPS_FINGERPRINT Captured After MITM Opportunity

**What goes wrong:** The fingerprint is captured via `ssh-keyscan` but not compared against
the fingerprint seen during the first genuine SSH login. If a MITM attack is already active
during fingerprint capture, the stored fingerprint is the attacker's key.

**Why it happens:** `ssh-keyscan` does not verify key authenticity — it just reports whatever
the server at that IP claims. This is a theoretical concern but real for IP-addressed deployments.

**How to avoid:** Compare the fingerprint from `ssh-keyscan` against what your SSH client shows
on first login:
```bash
# When connecting for the first time (or after re-installation), the fingerprint is displayed
ssh root@72.61.52.70
# The authenticity of host '72.61.52.70 (72.61.52.70)' can't be established.
# ED25519 key fingerprint is SHA256:xxxx...
# Compare this with the ssh-keyscan output
```

If they match, store as `VPS_FINGERPRINT`. If they don't match, investigate before proceeding.

---

## Code Examples

### Complete Deploy User Setup (Run as root on VPS)

```bash
# Source: Standard Linux user administration + docker group access pattern
# Verified: usermod -aG docker pattern from Docker official docs

# 1. Create deploy user with bash shell, home directory, and docker group
useradd -m -s /bin/bash -G docker deploy

# 2. Verify docker group membership
id deploy
# Should output: uid=1001(deploy) gid=1001(deploy) groups=1001(deploy),999(docker)

# 3. Set up SSH directory
mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
chown deploy:deploy /home/deploy/.ssh

# 4. Add public key (replace content with actual pub key)
echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA... github-actions-context-server-deploy" \
  > /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys

# 5. Verify key file
cat /home/deploy/.ssh/authorized_keys
# Should show the public key on a single line
```

### ED25519 Key Generation (Run on Local Workstation)

```bash
# Source: appleboy/ssh-action README, drewgoldsberry.com guide
# -t ed25519: key type (current standard over RSA)
# -a 100: key derivation rounds (higher = more resistant to brute force)
# -C: comment for identification
# -f: output file path
ssh-keygen -t ed25519 -a 100 -C "github-actions-context-server-deploy" \
  -f ~/.ssh/context_server_deploy
# Press Enter twice for empty passphrase
```

### Fingerprint Extraction

```bash
# Source: appleboy/ssh-action README
# Get the SHA256 fingerprint of the VPS host key
ssh-keyscan -t ed25519 72.61.52.70 2>/dev/null | ssh-keygen -lf -
# Output: 256 SHA256:xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx 72.61.52.70 (ED25519)
# Store "SHA256:xxxx..." value (without the leading "256 " and without the trailing host/type)
```

### Complete appleboy/ssh-action Usage (Verification Step)

```yaml
# Source: https://github.com/appleboy/ssh-action README + marketplace page
# This is the acceptance test for Phase 1 — run manually via workflow_dispatch
- name: Verify SSH connection
  uses: appleboy/ssh-action@v1
  with:
    host: ${{ secrets.VPS_HOST }}        # "72.61.52.70"
    username: ${{ secrets.VPS_USER }}     # "deploy"
    key: ${{ secrets.VPS_SSH_KEY }}       # full ED25519 private key content
    fingerprint: ${{ secrets.VPS_FINGERPRINT }}  # SHA256:xxx... host fingerprint
    command_timeout: 30s
    script: echo ok
```

### SSH Connection Test (Run from Local Workstation Before Configuring Secrets)

```bash
# Verifies the deploy user and key work before putting anything in GitHub
ssh -i ~/.ssh/context_server_deploy deploy@72.61.52.70 "echo ok"
# Expected: "ok" printed, exit code 0, no password prompts
# If this works locally, the same key in VPS_SSH_KEY will work in Actions
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| RSA 4096 SSH keys | ED25519 SSH keys | ~2016, standard by 2020 | ED25519 is faster, smaller, and not affected by RSA algorithm deprecations in modern Ubuntu/Debian |
| `appleboy/ssh-action@master` | `appleboy/ssh-action@v1` | v1.0.0 release 2023 | Stable major tag, tracks v1.x.x automatically, avoids pinning patch versions manually |
| Root SSH for CI | Dedicated deploy user in docker group | Ongoing security hardening | Limits blast radius of compromised CI key to docker operations only |
| `StrictHostKeyChecking=no` | `fingerprint:` parameter in ssh-action | Available since early v1 | Validates host identity without manual known_hosts management |

**Current latest:** `appleboy/ssh-action` v1.2.5 (released January 28, 2025). Use `@v1` tag to
automatically receive v1.x.x patch releases.

**No deprecated approaches in scope:** Phase 1 uses only current standard tools.

---

## Open Questions

1. **Whether sshd_config needs changes on the VPS**
   - What we know: Root SSH access is confirmed working; this implies password and/or key auth
     is enabled in sshd_config
   - What's unclear: Whether `PasswordAuthentication no` is already set; whether `PubkeyAuthentication yes`
     is explicitly set (it's the default, but some hardened configs disable it)
   - Recommendation: After creating deploy user and adding key, test `ssh deploy@72.61.52.70 "echo ok"`
     immediately. If it fails, check `/etc/ssh/sshd_config` for `PubkeyAuthentication yes` (should
     be yes by default) and `AllowUsers` directive (if set to `root` only, add `deploy`)

2. **Whether the deploy user needs a password set**
   - What we know: SSH key authentication does not require a password
   - What's unclear: Some sshd configurations require users to have a password to SSH in even
     with key auth (less common)
   - Recommendation: No password needed for key-only auth. If SSH fails unexpectedly, try
     `passwd deploy` on the server and test again

3. **appleboy/ssh-action fingerprint format**
   - What we know: The `fingerprint` input accepts the SHA256 format as shown in `ssh-keygen -lf -` output
   - What's unclear: Whether the "SHA256:" prefix is included or just the base64 hash
   - Recommendation: Include the full `SHA256:xxxx...` string including the prefix; the action
     documentation shows this format in examples

---

## Sources

### Primary (HIGH confidence)

- `appleboy/ssh-action` GitHub repository — https://github.com/appleboy/ssh-action
  - Input schema verified: host, username, key, fingerprint, command_timeout, script
  - ED25519 key support confirmed
  - Latest release: v1.2.5 (Jan 28, 2025)
  - Fingerprint parameter documented for MITM prevention

- `appleboy/ssh-action` GitHub Marketplace — https://github.com/marketplace/actions/ssh-remote-commands
  - Complete input parameter list verified
  - fingerprint format: SHA256 hash of host public key

- `.planning/research/STACK.md` (project-level research, 2026-02-20)
  - appleboy/ssh-action@v1 selection rationale
  - ED25519 key generation command verified
  - VPS_SSH_KEY, VPS_HOST, VPS_USER secret names established

- `.planning/research/PITFALLS.md` (project-level research, 2026-02-20)
  - Pitfall 4: Root SSH with static key — full server compromise risk documented
  - Pitfall 5: StrictHostKeyChecking=no — MITM attack vector documented

### Secondary (MEDIUM confidence)

- drewgoldsberry.com SSH key generation guide — https://www.drewgoldsberry.com/posts/ssh-key-generation-for-use-in-github-actions
  - Key generation command with `-a 100` rounds confirmed
  - authorized_keys setup procedure confirmed
  - passphrase-empty requirement for CI confirmed

- paulsblog.dev SSH user setup — https://www.paulsblog.dev/how-to-create-an-ssh-enabled-user-with-public-key-authentication-on-linux/
  - File permission requirements (700/.ssh, 600/authorized_keys) confirmed
  - chown requirement confirmed

### Tertiary (LOW confidence)

- General WebSearch results for deploy user + docker group — multiple community sources agree
  on `useradd -m -s /bin/bash -G docker deploy` pattern, but no single authoritative source
  for this exact combination. The individual components (`useradd`, `usermod -aG docker`) are
  well-documented Linux standard commands.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — appleboy/ssh-action v1.2.5 verified against official releases page;
  ED25519 key approach verified from action README and multiple sources; GitHub Secrets
  mechanism is GitHub-native documentation
- Architecture: HIGH — deploy user + docker group is structural security fact; SSH permission
  requirements are sshd behavior, not configuration; appleboy action input schema verified
- Pitfalls: HIGH — permission errors and passphrase issues are documented SSH daemon behavior;
  docker group access is documented Docker security model; fingerprint MITM concern is documented
  SSH security principle

**Research date:** 2026-02-20
**Valid until:** 2026-05-20 (90 days — SSH setup is stable, appleboy/ssh-action v1.x is active)
