#!/usr/bin/env bash
set -euo pipefail

BASE_WEB="${BASE_WEB:-http://localhost:3100}"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "$COOKIE_JAR"' EXIT

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

login_page="$(curl -fsS "$BASE_WEB/login")" || fail "login route"
printf "%s" "$login_page" | grep -qi "Governance Console Login" && pass "login page renders"

login_api="$(curl -fsS -c "$COOKIE_JAR" -X POST "$BASE_WEB/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@buddy.local","password":"admin123"}')" || fail "login api"
printf "%s" "$login_api" | grep -qi "admin@buddy.local" && pass "login api works"

dash="$(curl -fsS -b "$COOKIE_JAR" "$BASE_WEB/dashboard")" || fail "dashboard route"
printf "%s" "$dash" | grep -qi "Dashboard" && pass "dashboard renders"

plans="$(curl -fsS -b "$COOKIE_JAR" "$BASE_WEB/execution/plans")" || fail "plans route"
printf "%s" "$plans" | grep -qi "Execution Plans" && pass "plans renders"

users="$(curl -fsS -b "$COOKIE_JAR" "$BASE_WEB/admin/users")" || fail "admin users route"
printf "%s" "$users" | grep -qi "Users & Access Profiles" && pass "admin users renders"

printf "\nGovernance Insight smoke test concluido com sucesso.\n"
