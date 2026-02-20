#!/usr/bin/env bash
set -euo pipefail

BASE_JD="${BASE_JD:-http://localhost:4400}"
BASE_REG="${BASE_REG:-http://localhost:4200}"
ROLE="${ROLE:-admin}"
ACTOR_ID="${ACTOR_ID:-journey-smoke}"
SUFFIX="$(date +%s)"
CAPABILITY_KEY="billing_check_overdue_${SUFFIX}"
JOURNEY_NAME="Billing Journey ${SUFFIX}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }
contains() { printf "%s" "$1" | grep -q "$2"; }
extract() { printf "%s" "$1" | tr -d '\n' | sed -n "s/.*\"$2\":\"\([^\"]*\)\".*/\1/p"; }

reg() {
  local method="$1"
  local path="$2"
  local body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$BASE_REG$path" -H "Content-Type: application/json" -H "x-role: $ROLE" -H "x-actor-id: $ACTOR_ID" -d "$body"
  else
    curl -fsS -X "$method" "$BASE_REG$path" -H "x-role: $ROLE" -H "x-actor-id: $ACTOR_ID"
  fi
}

jd() {
  local method="$1"
  local path="$2"
  local body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$BASE_JD$path" -H "Content-Type: application/json" -H "x-role: $ROLE" -H "x-actor-id: $ACTOR_ID" -d "$body"
  else
    curl -fsS -X "$method" "$BASE_JD$path" -H "x-role: $ROLE" -H "x-actor-id: $ACTOR_ID"
  fi
}

printf "== Health ==\n"
health="$(jd GET /health)" || fail "journey-designer health"
contains "$health" '"status":"ok"' && pass "journey-designer health"

printf "\n== Prepare capability in registry ==\n"
cap_payload="{\"capability_key\":\"$CAPABILITY_KEY\",\"display_name\":\"Billing Check Overdue\",\"description\":\"Check overdue days\",\"domain\":\"billing\",\"owner_team\":\"journey-team\",\"tags\":[\"journey\"]}"
cap_created="$(reg POST /capabilities "$cap_payload")" || fail "create capability"
contains "$cap_created" "\"capability_key\":\"$CAPABILITY_KEY\"" && pass "create capability"

ver_payload='{"version":"1.0","status":"DRAFT","execution_type":"MOCK","execution_config_json":{"mode":"simulation"},"input_schema_json":{"type":"object"},"output_schema_json":{"type":"object"},"policy_bundle_json":{"rbac":{"required_roles":["admin"]}}}'
ver_created="$(reg POST "/capabilities/$CAPABILITY_KEY/versions" "$ver_payload")" || fail "create capability version"
contains "$ver_created" '"version":"1.0"' && pass "create capability version"

published="$(reg POST "/capabilities/$CAPABILITY_KEY/versions/1.0/publish")" || fail "publish capability version"
contains "$published" '"status":"ACTIVE"' && pass "publish capability version"

printf "\n== Create journey and draft version ==\n"
journey_payload="{\"name\":\"$JOURNEY_NAME\",\"domain\":\"Billing\",\"productKey\":\"InternetFibra\",\"description\":\"Journey for overdue handling\",\"ownerTeam\":\"callcenter-billing\"}"
journey_created="$(jd POST /api/journeys "$journey_payload")" || fail "create journey"
journey_id="$(extract "$journey_created" id)"
[ -n "$journey_id" ] || fail "extract journey_id"
pass "journey created: $journey_id"

graph_payload="{\"version\":\"1.0.0\",\"graphJson\":{\"journey\":{\"domain\":\"Billing\",\"productKey\":\"InternetFibra\",\"version\":\"1.0.0\"},\"startStageKey\":\"delinquency_check\",\"stages\":[{\"stageKey\":\"delinquency_check\",\"stageName\":\"Checagem\",\"stageType\":\"START\",\"capabilities\":[{\"capabilityKey\":\"$CAPABILITY_KEY\",\"selector\":\"active\",\"required\":true,\"orderIndex\":10,\"gate\":{\"type\":\"ALWAYS\"},\"inputMapping\":[{\"target\":\"input.cpf\",\"source\":\"CONTEXT\",\"path\":\"$.customer.cpf\"}],\"policyBundleRef\":\"default_callcenter\",\"fallback\":{\"onFail\":\"STOP\"}}]}],\"transitions\":[]}}"
version_created="$(jd POST "/api/journeys/$journey_id/versions" "$graph_payload")" || fail "create journey version"
version_id="$(extract "$version_created" id)"
[ -n "$version_id" ] || fail "extract version_id"
pass "journey version created: $version_id"

printf "\n== Validate and publish ==\n"
validation="$(jd POST "/api/journeys/$journey_id/versions/$version_id/validate" '{}')" || fail "validate journey"
contains "$validation" '"ok":true' && pass "validate journey"

publish="$(jd POST "/api/journeys/$journey_id/versions/$version_id/publish" '{}')" || fail "publish journey"
contains "$publish" '"status":"ACTIVE"' && pass "publish journey"

printf "\n== Resolve and simulate ==\n"
resolve_payload='{"domain":"Billing","productKey":"InternetFibra","actorRole":"admin","channel":"call-center","intent":"billing.generate_offer","context":{"cpf":"12345678901"}}'
resolve="$(jd POST /api/journey/resolve "$resolve_payload")" || fail "resolve journey"
contains "$resolve" '"executionBlueprint"' && pass "resolve blueprint"
contains "$resolve" '"steps"' && pass "resolve steps"

simulate_payload='{"domain":"Billing","productKey":"InternetFibra","actorRole":"admin","channel":"call-center","context":{"customer":{"cpf":"12345678901","customerId":"abc"}}}'
simulate="$(jd POST /api/journey/simulate "$simulate_payload")" || fail "simulate journey"
contains "$simulate" '"decisionExplain"' && pass "simulate decision explain"

catalog="$(jd GET /api/capabilities/catalog)" || fail "catalog proxy"
contains "$catalog" '"items"' && pass "catalog proxy"

printf "\nJourney Designer smoke test concluido com sucesso.\n"
