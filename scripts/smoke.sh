#!/usr/bin/env bash
set -euo pipefail

BASE_OPS="${BASE_OPS:-http://localhost:4100}"
BASE_BACKEND="${BASE_BACKEND:-http://localhost:4000}"
BASE_BFF="${BASE_BFF:-http://localhost:5000}"
CPF="${CPF:-12345678901}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

check_contains() {
  local label="$1"
  local content="$2"
  local expected="$3"

  if printf "%s" "$content" | grep -q "$expected"; then
    pass "$label"
  else
    printf "Resposta recebida:\n%s\n" "$content"
    fail "$label"
  fi
}

printf "== Health checks ==\n"
ops_health="$(curl -fsS "$BASE_OPS/health")" || fail "ops-mock health"
backend_health="$(curl -fsS "$BASE_BACKEND/health")" || fail "backend health"
bff_health="$(curl -fsS "$BASE_BFF/health")" || fail "bff health"

check_contains "ops-mock health" "$ops_health" '"status":"ok"'
check_contains "backend health" "$backend_health" '"status":"ok"'
check_contains "bff health" "$bff_health" '"status":"ok"'

printf "\n== MCP checks ==\n"
context_agent="$(curl -fsS -X POST "$BASE_BFF/mcp/getCustomerContext" -H "Content-Type: application/json" -H "x-role: AGENT" -d "{\"cpf\":\"$CPF\"}")" || fail "getCustomerContext AGENT"
check_contains "getCustomerContext AGENT returns masked CPF" "$context_agent" '"cpf":"*******8901"'

context_supervisor="$(curl -fsS -X POST "$BASE_BFF/mcp/getCustomerContext" -H "Content-Type: application/json" -H "x-role: SUPERVISOR" -d "{\"cpf\":\"$CPF\"}")" || fail "getCustomerContext SUPERVISOR"
check_contains "getCustomerContext SUPERVISOR returns full CPF" "$context_supervisor" '"cpf":"12345678901"'

lifecycle="$(curl -fsS -X POST "$BASE_BFF/mcp/getLifecycleStage" -H "Content-Type: application/json" -H "x-role: SUPERVISOR" -d "{\"cpf\":\"$CPF\"}")" || fail "getLifecycleStage"
check_contains "getLifecycleStage" "$lifecycle" '"lifecycleStage":"GROWTH"'

risk="$(curl -fsS -X POST "$BASE_BFF/mcp/getRiskScore" -H "Content-Type: application/json" -H "x-role: AGENT" -d "{\"cpf\":\"$CPF\"}")" || fail "getRiskScore"
check_contains "getRiskScore has riskLevel" "$risk" '"riskLevel"'

nba="$(curl -fsS -X POST "$BASE_BFF/mcp/recommendNextBestAction" -H "Content-Type: application/json" -H "x-role: AGENT" -d "{\"cpf\":\"$CPF\"}")" || fail "recommendNextBestAction"
check_contains "recommendNextBestAction returns list" "$nba" '"recommendedActions"'

rbac_status="$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_BFF/mcp/getCustomerContext" -H "Content-Type: application/json" -H "x-role: INVALID" -d "{\"cpf\":\"$CPF\"}")"
if [ "$rbac_status" = "403" ]; then
  pass "RBAC blocks invalid role"
else
  fail "RBAC blocks invalid role (expected 403, got $rbac_status)"
fi

printf "\nSmoke test concluido com sucesso.\n"
