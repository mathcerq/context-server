#!/usr/bin/env bash
set -euo pipefail

BASE_ORCH="${BASE_ORCH:-http://localhost:4300}"
BASE_REG="${BASE_REG:-http://localhost:4200}"
ACTOR_ID="${ACTOR_ID:-orchestrator-smoke}"
ROLE="${ROLE:-admin}"
KEY_SUFFIX="$(date +%s)"
INTENT_KEY="${INTENT_KEY:-billing.generate_offer_orch_${KEY_SUFFIX}}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

contains() {
  local content="$1"
  local expected="$2"
  printf "%s" "$content" | grep -q "$expected"
}

extract_json_field() {
  local content="$1"
  local field="$2"
  printf "%s" "$content" | tr -d '\n' | sed -n "s/.*\"$field\":\"\([^\"]*\)\".*/\1/p"
}

request_registry() {
  local method="$1"
  local path="$2"
  local body="${3:-}"

  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$BASE_REG$path" \
      -H "Content-Type: application/json" \
      -H "x-role: $ROLE" \
      -H "x-actor-id: $ACTOR_ID" \
      -d "$body"
  else
    curl -fsS -X "$method" "$BASE_REG$path" \
      -H "x-role: $ROLE" \
      -H "x-actor-id: $ACTOR_ID"
  fi
}

printf "== Health checks ==\n"
orch_health="$(curl -fsS "$BASE_ORCH/health")" || fail "orchestrator health"
contains "$orch_health" '"status":"ok"' && pass "orchestrator health"

printf "\n== Prepare capability in registry ==\n"
create_cap_payload="{\"capability_key\":\"$INTENT_KEY\",\"display_name\":\"Orchestrator Test Capability\",\"description\":\"Capability para teste do orchestrator\",\"domain\":\"billing\",\"owner_team\":\"orchestrator-team\",\"tags\":[\"orchestrator\",\"test\"]}"
cap_created="$(request_registry POST /capabilities "$create_cap_payload")" || fail "create capability"
contains "$cap_created" "\"capability_key\":\"$INTENT_KEY\"" && pass "create capability"

version_payload='{"version":"1.0","status":"DRAFT","change_log":"orchestrator smoke","execution_type":"MOCK","execution_config_json":{"mode":"simulation"},"input_schema_json":{"type":"object"},"output_schema_json":{"type":"object"},"policy_bundle_json":{"rbac":{"required_roles":["admin"]}}}'
version_created="$(request_registry POST "/capabilities/$INTENT_KEY/versions" "$version_payload")" || fail "create version"
contains "$version_created" '"version":"1.0"' && pass "create version"

published="$(request_registry POST "/capabilities/$INTENT_KEY/versions/1.0/publish")" || fail "publish version"
contains "$published" '"status":"ACTIVE"' && pass "publish version"

printf "\n== Orchestrate intent ==\n"
orchestrate_payload="{\"intent\":\"$INTENT_KEY\",\"context\":{\"cpf\":\"12345678901\"},\"requested_by\":\"$ACTOR_ID\",\"role\":\"$ROLE\",\"correlation_id\":\"corr-$KEY_SUFFIX\"}"
orchestrated="$(curl -fsS -X POST "$BASE_ORCH/orchestrate" -H "Content-Type: application/json" -d "$orchestrate_payload")" || fail "orchestrate"
contains "$orchestrated" '"status":"completed"' && pass "orchestrate completed"

plan_id="$(extract_json_field "$orchestrated" plan_id)"
[ -n "$plan_id" ] || fail "extract plan_id"
pass "plan id extracted: $plan_id"

printf "\n== Query plan and steps ==\n"
plan_detail="$(curl -fsS "$BASE_ORCH/plans/$plan_id")" || fail "plan detail"
contains "$plan_detail" "\"plan_id\":\"$plan_id\"" && pass "plan detail"

plan_steps="$(curl -fsS "$BASE_ORCH/plans/$plan_id/steps")" || fail "plan steps"
contains "$plan_steps" '"capability_key"' && pass "plan steps"

plans_list="$(curl -fsS "$BASE_ORCH/plans?intent=$INTENT_KEY")" || fail "plans list"
contains "$plans_list" "\"intent\":\"$INTENT_KEY\"" && pass "plans list filtered"

printf "\n== Retry plan ==\n"
retry="$(curl -fsS -X POST "$BASE_ORCH/plans/$plan_id/retry" -H "Content-Type: application/json")" || fail "retry plan"
contains "$retry" '"retried_from"' && pass "retry created"
contains "$retry" '"status":"completed"' && pass "retry completed"

printf "\nOrchestrator smoke test concluido com sucesso.\n"
