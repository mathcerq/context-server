#!/usr/bin/env bash
set -euo pipefail

BASE_REGISTRY="${BASE_REGISTRY:-http://localhost:4200}"
ROLE_HEADER="${ROLE_HEADER:-admin}"
ACTOR_ID="${ACTOR_ID:-smoke-test-user}"
KEY_SUFFIX="$(date +%s)"
CAPABILITY_KEY="${CAPABILITY_KEY:-billing.generate_offer_${KEY_SUFFIX}}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

request() {
  local method="$1"
  local path="$2"
  local body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$BASE_REGISTRY$path" \
      -H "Content-Type: application/json" \
      -H "x-role: $ROLE_HEADER" \
      -H "x-actor-id: $ACTOR_ID" \
      -d "$body"
  else
    curl -fsS -X "$method" "$BASE_REGISTRY$path" \
      -H "x-role: $ROLE_HEADER" \
      -H "x-actor-id: $ACTOR_ID"
  fi
}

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

printf "== Capability Registry health ==\n"
health="$(request GET /health)" || fail "registry health"
contains "$health" '"status":"ok"' && pass "registry health"

printf "\n== Create capability ==\n"
capability_payload="{\"capability_key\":\"$CAPABILITY_KEY\",\"display_name\":\"Generate Billing Offer\",\"description\":\"Gera oferta de retencao para billing\",\"domain\":\"billing\",\"owner_team\":\"payments-squad\",\"tags\":[\"offer\",\"retention\"]}"
capability_created="$(request POST /capabilities "$capability_payload")" || fail "create capability"
contains "$capability_created" "\"capability_key\":\"$CAPABILITY_KEY\"" && pass "create capability"

printf "\n== Create version draft ==\n"
version_payload='{"version":"1.0","status":"DRAFT","change_log":"initial version","execution_type":"MOCK","execution_config_json":{"mode":"simulation"},"input_schema_json":{"type":"object","properties":{"cpf":{"type":"string"}},"required":["cpf"]},"output_schema_json":{"type":"object"},"policy_bundle_json":{"rbac":{"required_roles":["admin"]},"masking":{"mask_fields":["cpf"],"strategy":"redact_last_5"}}}'
version_created="$(request POST "/capabilities/$CAPABILITY_KEY/versions" "$version_payload")" || fail "create version"
contains "$version_created" '"version":"1.0"' && pass "create version"

printf "\n== Publish version ==\n"
published="$(request POST "/capabilities/$CAPABILITY_KEY/versions/1.0/publish")" || fail "publish version"
contains "$published" '"status":"ACTIVE"' && pass "publish version"

printf "\n== Execute capability ==\n"
execute_payload="{\"capability_key\":\"$CAPABILITY_KEY\",\"version\":\"1.0\",\"invocation_source\":\"ui_test_console\",\"correlation_id\":\"corr-$KEY_SUFFIX\",\"input_json\":{\"cpf\":\"12345678901\",\"channel\":\"call-center\"}}"
execution="$(request POST /execute "$execute_payload")" || fail "execute capability"
contains "$execution" '"status":"SUCCEEDED"' && pass "execute capability"
contains "$execution" '"output_json"' && pass "execution returns output"

execution_id="$(extract_json_field "$execution" execution_id)"
[ -n "$execution_id" ] || fail "extract execution_id"
pass "execution id extracted: $execution_id"

printf "\n== Execution detail/list ==\n"
execution_detail="$(request GET "/executions/$execution_id")" || fail "execution detail"
contains "$execution_detail" "\"execution_id\":\"$execution_id\"" && pass "execution detail"

execution_list="$(request GET "/executions?capability_key=$CAPABILITY_KEY")" || fail "execution list"
contains "$execution_list" "\"capability_key\":\"$CAPABILITY_KEY\"" && pass "execution list filtered"

printf "\n== Audit trail ==\n"
audit="$(request GET /audit)" || fail "audit list"
contains "$audit" '"items"' && pass "audit list"

printf "\n== RBAC enforcement check ==\n"
rbac_code="$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_REGISTRY/execute" \
  -H "Content-Type: application/json" \
  -H "x-role: agent" \
  -H "x-actor-id: $ACTOR_ID" \
  -d "{\"capability_key\":\"$CAPABILITY_KEY\",\"version\":\"1.0\",\"invocation_source\":\"ui_test_console\",\"input_json\":{\"cpf\":\"12345678901\"}}")"
if [ "$rbac_code" = "403" ]; then
  pass "policy RBAC blocks agent role"
else
  fail "policy RBAC blocks agent role (expected 403, got $rbac_code)"
fi

printf "\nCapability Registry smoke test concluido com sucesso.\n"
