#!/usr/bin/env bash
set -euo pipefail

BASE_WEB="${BASE_WEB:-http://localhost:3100}"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "$COOKIE_JAR"' EXIT

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

curl -fsS -c "$COOKIE_JAR" -X POST "$BASE_WEB/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@buddy.local","password":"admin123"}' >/dev/null || fail "login"
pass "login"

resources_status="$(curl -s -o /dev/null -w "%{http_code}" -b "$COOKIE_JAR" "$BASE_WEB/admin/resources")"
if [ "$resources_status" = "200" ]; then
  pass "resources page responds 200"
else
  fail "resources page status $resources_status"
fi

bindings_status="$(curl -s -o /dev/null -w "%{http_code}" -b "$COOKIE_JAR" "$BASE_WEB/admin/bindings")"
if [ "$bindings_status" = "200" ]; then
  pass "bindings page responds 200"
else
  fail "bindings page status $bindings_status"
fi

printf "\nResource Registry UI smoke test concluido com sucesso.\n"
