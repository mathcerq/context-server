#!/usr/bin/env bash
set -euo pipefail

BASE_RESOURCE="${BASE_RESOURCE:-http://localhost:4500}"
ROLE_HEADER="${ROLE_HEADER:-admin}"
ACTOR_ID="${ACTOR_ID:-resource-registry-smoke}"
SUFFIX="$(date +%s)"
RESOURCE_KEY="smoke_http_${SUFFIX}"
CAPABILITY_KEY="resource_smoke_cap_${SUFFIX}"

pass() { printf "[PASS] %s\n" "$1"; }
fail() { printf "[FAIL] %s\n" "$1"; exit 1; }

request() {
  local method="$1"
  local path="$2"
  local body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$BASE_RESOURCE$path" \
      -H "Content-Type: application/json" \
      -H "x-role: $ROLE_HEADER" \
      -H "x-actor-id: $ACTOR_ID" \
      -d "$body"
  else
    curl -fsS -X "$method" "$BASE_RESOURCE$path" \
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

printf "== Resource Registry health ==\n"
health="$(curl -fsS "$BASE_RESOURCE/health")" || fail "resource-registry health"
contains "$health" '"status":"ok"' && pass "resource-registry health"

printf "\n== Create resource ==\n"
resource_payload="{\"resourceKey\":\"$RESOURCE_KEY\",\"name\":\"Smoke HTTP API\",\"type\":\"HTTP_API\",\"ownerTeam\":\"platform\",\"description\":\"smoke test\",\"tags\":[\"smoke\",\"http\"],\"isSensitive\":false,\"dataClass\":\"INTERNAL\"}"
created="$(request POST /api/resources "$resource_payload")" || fail "create resource"
contains "$created" "\"resourceKey\":\"$RESOURCE_KEY\"" && pass "create resource"

printf "\n== Duplicate resource -> 409 ==\n"
dupe_code="$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_RESOURCE/api/resources" \
  -H "Content-Type: application/json" -H "x-role: $ROLE_HEADER" \
  -d "$resource_payload")"
if [ "$dupe_code" = "409" ]; then
  pass "duplicate resource blocked"
else
  fail "duplicate resource expected 409, got $dupe_code"
fi

printf "\n== Create draft version ==\n"
version_payload='{"env":"DEV","version":"1.0.0","endpointUrl":"http://localhost:4100/health","authType":"API_KEY","timeoutMs":2000}'
version_created="$(request POST "/api/resources/$RESOURCE_KEY/versions" "$version_payload")" || fail "create version"
contains "$version_created" '"version":"1.0.0"' && pass "create version"
version_id="$(extract_json_field "$version_created" id)"
[ -n "$version_id" ] || fail "extract version id"
pass "version id extracted: $version_id"

printf "\n== Validate missing authRef -> ok=false ==\n"
validation_fail="$(request POST "/api/resources/$RESOURCE_KEY/versions/$version_id/validate")" || fail "validate version"
contains "$validation_fail" '"ok":false' && pass "validation fail as expected"

printf "\n== Update version with authRef ==\n"
update_payload='{"authType":"API_KEY","authRef":"secret://smoke/api_key","endpointUrl":"http://localhost:4100/health","timeoutMs":2500}'
updated="$(request PUT "/api/resources/$RESOURCE_KEY/versions/$version_id" "$update_payload")" || fail "update version"
contains "$updated" '"authRef":"secret://smoke/api_key"' && pass "version updated"

printf "\n== Validate success ==\n"
validation_ok="$(request POST "/api/resources/$RESOURCE_KEY/versions/$version_id/validate")" || fail "validate version success"
contains "$validation_ok" '"ok":true' && pass "validation ok"

printf "\n== Publish version ==\n"
published="$(request POST "/api/resources/$RESOURCE_KEY/versions/$version_id/publish")" || fail "publish version"
contains "$published" '"ok":true' && pass "publish version"

printf "\n== Detail includes activeVersions ==\n"
detail="$(request GET "/api/resources/$RESOURCE_KEY")" || fail "resource detail"
contains "$detail" '"activeVersions"' && pass "detail contains activeVersions"

printf "\n== Create binding and resolve active ==\n"
binding_payload="{\"capabilityKey\":\"$CAPABILITY_KEY\",\"capabilityVersion\":\"active\",\"env\":\"DEV\",\"resourceKey\":\"$RESOURCE_KEY\",\"resourceSelector\":\"active\",\"required\":true}"
binding_created="$(request POST /api/bindings "$binding_payload")" || fail "create binding"
contains "$binding_created" '"resourceSelector":"active"' && pass "create binding"
binding_id="$(extract_json_field "$binding_created" id)"

resolved="$(request POST /api/resolve "{\"capabilityKey\":\"$CAPABILITY_KEY\",\"capabilityVersion\":\"active\",\"env\":\"DEV\"}")" || fail "resolve active"
contains "$resolved" '"resolved"' && pass "resolve active"

printf "\n== Pinned selector resolve ==\n"
pinned_payload="{\"capabilityKey\":\"$CAPABILITY_KEY\",\"capabilityVersion\":\"1.0.0\",\"env\":\"DEV\",\"resourceKey\":\"$RESOURCE_KEY\",\"resourceSelector\":\"pinned:1.0.0\",\"required\":true}"
request POST /api/bindings "$pinned_payload" >/dev/null || fail "create pinned binding"
resolved_pinned="$(request POST /api/resolve "{\"capabilityKey\":\"$CAPABILITY_KEY\",\"capabilityVersion\":\"1.0.0\",\"env\":\"DEV\"}")" || fail "resolve pinned"
contains "$resolved_pinned" '"resolvedVersionId"' && pass "resolve pinned"

printf "\n== Disable resource blocks resolve ==\n"
request POST "/api/resources/$RESOURCE_KEY/disable" >/dev/null || fail "disable resource"
resolve_code="$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_RESOURCE/api/resolve" \
  -H "Content-Type: application/json" -H "x-role: $ROLE_HEADER" \
  -d "{\"capabilityKey\":\"$CAPABILITY_KEY\",\"capabilityVersion\":\"active\",\"env\":\"DEV\"}")"
if [ "$resolve_code" = "422" ]; then
  pass "resolve blocked for disabled resource"
else
  fail "resolve expected 422, got $resolve_code"
fi

printf "\n== Delete binding ==\n"
request DELETE "/api/bindings/$binding_id" >/dev/null || fail "delete binding"
pass "delete binding"

printf "\n== Write blocked for operator ==\n"
write_code="$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_RESOURCE/api/resources" \
  -H "Content-Type: application/json" -H "x-role: operator" \
  -d '{"resourceKey":"should_fail","name":"x","type":"HTTP_API","ownerTeam":"x"}')"
if [ "$write_code" = "403" ]; then
  pass "write blocked for operator"
else
  fail "write expected 403, got $write_code"
fi

printf "\nResource Registry smoke test concluido com sucesso.\n"
