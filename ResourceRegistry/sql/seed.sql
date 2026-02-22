WITH billing AS (
  INSERT INTO resource_registry.resources (resource_key, name, type, owner_team, tags, is_sensitive, data_class, status, description)
  VALUES ('billing_api', 'Billing API', 'HTTP_API', 'billing_team', ARRAY['billing','core'], TRUE, 'CONFIDENTIAL', 'ACTIVE', 'Billing operations API')
  ON CONFLICT (resource_key) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
),
openai AS (
  INSERT INTO resource_registry.resources (resource_key, name, type, owner_team, tags, is_sensitive, data_class, status, description)
  VALUES ('openai_llm', 'OpenAI LLM Provider', 'LLM_PROVIDER', 'ai_platform', ARRAY['llm','genai'], TRUE, 'RESTRICTED', 'ACTIVE', 'OpenAI provider endpoint')
  ON CONFLICT (resource_key) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
),
fiber AS (
  INSERT INTO resource_registry.resources (resource_key, name, type, owner_team, tags, is_sensitive, data_class, status, description)
  VALUES ('fiber_availability_api', 'Fiber Availability API', 'HTTP_API', 'network_team', ARRAY['fiber','network','availability'], FALSE, 'INTERNAL', 'ACTIVE', 'Consulta disponibilidade de instalação de fibra por CEP')
  ON CONFLICT (resource_key) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
),
whisper AS (
  INSERT INTO resource_registry.resources (resource_key, name, type, owner_team, tags, is_sensitive, data_class, status, description)
  VALUES ('whisper_transcription_api', 'Whisper Transcription API', 'HTTP_API', 'ai_platform', ARRAY['whisper','speech-to-text','audio','ai'], FALSE, 'INTERNAL', 'ACTIVE', 'Transcrição de áudio para texto via Whisper (faster-whisper). Aceita upload de arquivo de áudio e retorna texto, idioma, duração e segmentos.')
  ON CONFLICT (resource_key) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
)
INSERT INTO resource_registry.resource_versions (
  resource_id, version, status, env, endpoint_url, auth_type, auth_ref, timeout_ms,
  retry_json, circuit_breaker_json, rate_limit_json, sla_tier, cost_model_json,
  compliance_json, observability_json, healthcheck_json, created_by
)
SELECT r.id, '1.0.0', 'ACTIVE', 'DEV', 'http://localhost:4100/billing/customers/12345678901/invoices', 'NONE', NULL, 3000,
       '{"maxRetries":2,"backoffMs":200,"jitter":true}'::jsonb,
       '{"enabled":true,"failureThreshold":5,"resetMs":10000}'::jsonb,
       '{"enabled":false,"rps":0}'::jsonb,
       'BRONZE',
       '{"unit":"PER_CALL","price":0,"currency":"BRL"}'::jsonb,
       '{"lgpd":true,"pii":true,"dataResidency":"BR"}'::jsonb,
       '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}'::jsonb,
       '{"enabled":true,"type":"HTTP","path":"/health","intervalSec":30}'::jsonb,
       'seed'
FROM resource_registry.resources r
WHERE r.resource_key = 'billing_api'
ON CONFLICT (resource_id, env, version) DO NOTHING;

INSERT INTO resource_registry.resource_versions (
  resource_id, version, status, env, endpoint_url, auth_type, auth_ref, timeout_ms,
  retry_json, circuit_breaker_json, rate_limit_json, sla_tier, cost_model_json,
  compliance_json, observability_json, healthcheck_json, created_by
)
SELECT r.id, '1.0.0', 'ACTIVE', 'DEV', 'https://api.openai.com/v1', 'API_KEY', 'secret://openai/api_key', 8000,
       '{"maxRetries":1,"backoffMs":400,"jitter":true}'::jsonb,
       '{"enabled":true,"failureThreshold":3,"resetMs":15000}'::jsonb,
       '{"enabled":true,"rps":5}'::jsonb,
       'SILVER',
       '{"unit":"PER_1K_TOKENS","price":0,"currency":"USD"}'::jsonb,
       '{"lgpd":true,"pii":false,"dataResidency":"US"}'::jsonb,
       '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}'::jsonb,
       '{"enabled":true,"type":"HTTP","path":"/models","intervalSec":300}'::jsonb,
       'seed'
FROM resource_registry.resources r
WHERE r.resource_key = 'openai_llm'
ON CONFLICT (resource_id, env, version) DO NOTHING;

INSERT INTO resource_registry.resource_versions (
  resource_id, version, status, env, endpoint_url, auth_type, auth_ref, timeout_ms,
  retry_json, circuit_breaker_json, rate_limit_json, sla_tier, cost_model_json,
  compliance_json, observability_json, healthcheck_json, created_by
)
SELECT r.id, '1.0.0', 'ACTIVE', 'DEV', 'http://backend:4000/api/fiber/availability', 'NONE', NULL, 3000,
       '{"maxRetries":2,"backoffMs":200,"jitter":true}'::jsonb,
       '{"enabled":true,"failureThreshold":5,"resetMs":10000}'::jsonb,
       '{"enabled":false,"rps":0}'::jsonb,
       'BRONZE',
       '{"unit":"PER_CALL","price":0,"currency":"BRL"}'::jsonb,
       '{"lgpd":true,"pii":false,"dataResidency":"BR"}'::jsonb,
       '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}'::jsonb,
       '{"enabled":true,"type":"HTTP","path":"/health","intervalSec":30}'::jsonb,
       'seed'
FROM resource_registry.resources r
WHERE r.resource_key = 'fiber_availability_api'
ON CONFLICT (resource_id, env, version) DO NOTHING;

INSERT INTO resource_registry.resource_versions (
  resource_id, version, status, env, endpoint_url, auth_type, auth_ref, timeout_ms,
  retry_json, circuit_breaker_json, rate_limit_json, sla_tier, cost_model_json,
  compliance_json, observability_json, healthcheck_json, created_by
)
SELECT r.id, '1.0.0', 'ACTIVE', 'DEV', 'http://whisper:4700/transcribe', 'NONE', NULL, 30000,
       '{"maxRetries":1,"backoffMs":500,"jitter":true}'::jsonb,
       '{"enabled":true,"failureThreshold":3,"resetMs":15000}'::jsonb,
       '{"enabled":true,"rps":2}'::jsonb,
       'BRONZE',
       '{"unit":"PER_CALL","price":0,"currency":"BRL"}'::jsonb,
       '{"lgpd":true,"pii":true,"dataResidency":"BR"}'::jsonb,
       '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}'::jsonb,
       '{"enabled":true,"type":"HTTP","path":"/health","intervalSec":60}'::jsonb,
       'seed'
FROM resource_registry.resources r
WHERE r.resource_key = 'whisper_transcription_api'
ON CONFLICT (resource_id, env, version) DO NOTHING;

INSERT INTO resource_registry.resource_active_version (resource_id, env, active_version_id)
SELECT rv.resource_id, rv.env, rv.id
FROM resource_registry.resource_versions rv
JOIN resource_registry.resources r ON r.id = rv.resource_id
WHERE r.resource_key IN ('billing_api','openai_llm','fiber_availability_api','whisper_transcription_api') AND rv.env = 'DEV' AND rv.version = '1.0.0'
ON CONFLICT (resource_id, env) DO UPDATE SET active_version_id = EXCLUDED.active_version_id, updated_at = now();

INSERT INTO resource_registry.capability_resource_bindings (capability_key, capability_version, env, resource_key, resource_selector, access_scope_json, required)
VALUES
  ('billing_check_overdue', 'active', 'DEV', 'billing_api', 'active', '{"mode":"read"}'::jsonb, TRUE),
  ('llm_summarize_context', 'active', 'DEV', 'openai_llm', 'active', '{"mode":"invoke"}'::jsonb, TRUE)
ON CONFLICT (capability_key, capability_version, env, resource_key) DO NOTHING;
