#!/usr/bin/env bash
set -euo pipefail

# ─────────────────────────────────────────────
# ANSI color codes
# ─────────────────────────────────────────────
BOLD='\033[1m'
CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
RESET='\033[0m'

section() {
  echo ""
  echo -e "${CYAN}${BOLD}══════════════════════════════════════════════════════${RESET}"
  echo -e "${CYAN}${BOLD}  $1${RESET}"
  echo -e "${CYAN}${BOLD}══════════════════════════════════════════════════════${RESET}"
  echo ""
}

info() {
  echo -e "  ${GREEN}▶${RESET} $1"
}

cmd() {
  echo -e "  ${YELLOW}$1${RESET}"
}

warn() {
  echo -e "  ${RED}!${RESET} $1"
}

# ─────────────────────────────────────────────
# Variables
# ─────────────────────────────────────────────
KEY_NAME="context_server_deploy"
KEY_PATH="$HOME/.ssh/$KEY_NAME"
VPS_HOST="72.61.52.70"
VPS_USER="deploy"

# ─────────────────────────────────────────────
# SECTION 1 — KEY GENERATION
# ─────────────────────────────────────────────
section "1 / 6 — KEY GENERATION"

if [[ -f "$KEY_PATH" ]]; then
  warn "Key already exists at: $KEY_PATH"
  read -r -p "  Overwrite? This will delete the existing key pair. [y/N] " confirm
  if [[ "${confirm,,}" != "y" ]]; then
    info "Skipping key generation — using existing key."
  else
    rm -f "$KEY_PATH" "$KEY_PATH.pub"
    ssh-keygen -t ed25519 -a 100 \
      -C "github-actions-context-server-deploy" \
      -f "$KEY_PATH" \
      -N ""
    info "New key pair generated at $KEY_PATH"
  fi
else
  ssh-keygen -t ed25519 -a 100 \
    -C "github-actions-context-server-deploy" \
    -f "$KEY_PATH" \
    -N ""
  info "Key pair generated at $KEY_PATH"
fi

chmod 600 "$KEY_PATH"
chmod 644 "$KEY_PATH.pub"

PUBLIC_KEY="$(cat "$KEY_PATH.pub")"

echo ""
info "Public key (you will need this in Section 2):"
echo ""
echo -e "  ${GREEN}${PUBLIC_KEY}${RESET}"
echo ""

# ─────────────────────────────────────────────
# SECTION 2 — SERVER SETUP INSTRUCTIONS
# ─────────────────────────────────────────────
section "2 / 6 — SERVER SETUP INSTRUCTIONS"

info "Run these commands as root on your VPS (${VPS_HOST}):"
info "SSH in as root first:  ssh root@${VPS_HOST}"
echo ""
echo -e "  ${YELLOW}# Create the deploy user and add to docker group"
echo -e "  useradd -m -s /bin/bash -G docker ${VPS_USER}"
echo ""
echo -e "  # Set up SSH directory for the deploy user"
echo -e "  mkdir -p /home/${VPS_USER}/.ssh"
echo -e "  chmod 700 /home/${VPS_USER}/.ssh"
echo ""
echo -e "  # Paste the public key into authorized_keys"
echo -e "  echo \"${PUBLIC_KEY}\" > /home/${VPS_USER}/.ssh/authorized_keys"
echo ""
echo -e "  # Set correct permissions"
echo -e "  chmod 600 /home/${VPS_USER}/.ssh/authorized_keys"
echo -e "  chown -R ${VPS_USER}:${VPS_USER} /home/${VPS_USER}/.ssh"
echo ""
echo -e "  # Verify deploy user and docker group membership"
echo -e "  id ${VPS_USER}${RESET}"
echo ""
warn "After running the above, verify docker is installed on your VPS:"
cmd "  docker --version"

# ─────────────────────────────────────────────
# SECTION 3 — LOCAL VERIFICATION
# ─────────────────────────────────────────────
section "3 / 6 — LOCAL VERIFICATION"

info "After completing server setup (Section 2), test the connection locally:"
echo ""
cmd "  ssh -i ${KEY_PATH} ${VPS_USER}@${VPS_HOST} \"echo ok && id && docker --version\""
echo ""
info "Expected output: 'ok' followed by user info and docker version."
warn "Run this AFTER you have completed the server setup steps above."

# ─────────────────────────────────────────────
# SECTION 4 — FINGERPRINT CAPTURE
# ─────────────────────────────────────────────
section "4 / 6 — FINGERPRINT CAPTURE"

info "Fetching host fingerprint from ${VPS_HOST} ..."
echo ""

FINGERPRINT=""
if FINGERPRINT="$(ssh-keyscan -t ed25519 "$VPS_HOST" 2>/dev/null | ssh-keygen -lf - 2>/dev/null)"; then
  info "Fingerprint captured:"
  echo ""
  echo -e "  ${GREEN}${FINGERPRINT}${RESET}"
  echo ""
  info "Store this as GitHub Secret: VPS_FINGERPRINT"
else
  warn "Could not automatically fetch fingerprint (VPS may not be reachable from this machine)."
  warn "After the server is accessible, run:"
  echo ""
  cmd "  ssh-keyscan -t ed25519 ${VPS_HOST} 2>/dev/null | ssh-keygen -lf -"
  echo ""
  info "Copy the output and store it as GitHub Secret: VPS_FINGERPRINT"
fi

# ─────────────────────────────────────────────
# SECTION 5 — GITHUB SECRETS INSTRUCTIONS
# ─────────────────────────────────────────────
section "5 / 6 — GITHUB SECRETS CONFIGURATION"

info "Go to: GitHub repo → Settings → Secrets and variables → Actions → New repository secret"
echo ""
info "Create these 4 secrets:"
echo ""

PRIVATE_KEY="$(cat "$KEY_PATH")"

echo -e "  ${BOLD}Secret 1: VPS_HOST${RESET}"
echo -e "  Value:"
echo -e "  ${GREEN}${VPS_HOST}${RESET}"
echo ""

echo -e "  ${BOLD}Secret 2: VPS_USER${RESET}"
echo -e "  Value:"
echo -e "  ${GREEN}${VPS_USER}${RESET}"
echo ""

echo -e "  ${BOLD}Secret 3: VPS_SSH_KEY${RESET}"
echo -e "  Value (copy everything including the BEGIN and END lines):"
echo ""
echo -e "${GREEN}${PRIVATE_KEY}${RESET}"
echo ""

if [[ -n "${FINGERPRINT:-}" ]]; then
  echo -e "  ${BOLD}Secret 4: VPS_FINGERPRINT${RESET}"
  echo -e "  Value:"
  echo -e "  ${GREEN}${FINGERPRINT}${RESET}"
  echo ""
else
  echo -e "  ${BOLD}Secret 4: VPS_FINGERPRINT${RESET}"
  echo -e "  Value: (run fingerprint command from Section 4 first)"
  echo ""
fi

warn "The private key above is sensitive. Do not share it or commit it anywhere."

# ─────────────────────────────────────────────
# SECTION 6 — CLEANUP REMINDER
# ─────────────────────────────────────────────
section "6 / 6 — CLEANUP REMINDER"

info "The private key is now stored in GitHub Secrets."
info "You may optionally delete the local copy of the private key:"
echo ""
cmd "  rm ${KEY_PATH}"
echo ""
warn "The public key (${KEY_PATH}.pub) is not sensitive — you can keep or delete it."
warn "If you delete the private key locally, make sure it is correctly saved in GitHub Secrets first."
echo ""
info "Next step: Go to GitHub Actions and trigger the 'Test SSH Connection' workflow manually."
info "Navigate to: Actions → Test SSH Connection → Run workflow"
echo ""
echo -e "${GREEN}${BOLD}  Setup complete. All required values printed above.${RESET}"
echo ""
