#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3300}"

assert_contains() {
  local haystack="$1"
  local needle="$2"
  local label="$3"
  if ! grep -q "$needle" <<<"$haystack"; then
    echo "[FAIL] $label (missing: $needle)"
    exit 1
  fi
  echo "[PASS] $label"
}

home="$(curl -fsS "$BASE_URL")"
assert_contains "$home" "Call Center Experience" "agent home renders"

call="$(curl -fsS "$BASE_URL/call")"
assert_contains "$call" "Main Call Screen" "call screen renders"

echo
echo "Buddy Agent Web smoke test concluido com sucesso."
