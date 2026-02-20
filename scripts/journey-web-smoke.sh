#!/usr/bin/env bash
set -euo pipefail

BASE_WEB="${BASE_WEB:-http://localhost:3000}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

home="$(curl -fsS "$BASE_WEB")" || fail "web home"
printf "%s" "$home" | grep -qi "Journey Control Plane" && pass "web home renders"

journeys="$(curl -fsS "$BASE_WEB/journeys")" || fail "web journeys route"
printf "%s" "$journeys" | grep -qi "Journey Catalog" && pass "journeys page renders"

printf "\nJourney Web smoke test concluido com sucesso.\n"
