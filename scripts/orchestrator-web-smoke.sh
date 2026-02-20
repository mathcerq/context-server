#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3200}"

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
assert_contains "$home" "Execution Control Plane" "orchestrator web home renders"

plans="$(curl -fsS "$BASE_URL/plans")"
assert_contains "$plans" "Execution Plans" "plans page renders"

run="$(curl -fsS "$BASE_URL/run")"
assert_contains "$run" "Run Orchestration" "run page renders"

echo
echo "Orchestrator Web smoke test concluido com sucesso."
