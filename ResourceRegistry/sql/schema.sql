CREATE SCHEMA IF NOT EXISTS resource_registry;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE resource_registry.resource_type AS ENUM (
    'HTTP_API','DATABASE','VECTOR_DB','LLM_PROVIDER','QUEUE','CACHE','WEBHOOK',
    'FILE_STORAGE','SECRET','PROMPT_TEMPLATE','FEATURE_FLAG','SERVICE','SDK','A2A_AGENT'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_registry.resource_status AS ENUM ('DRAFT','ACTIVE','DEPRECATED','DISABLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_registry.environment AS ENUM ('LOCAL','DEV','QA','STG','PRD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_registry.auth_type AS ENUM (
    'NONE','API_KEY','BASIC','OAUTH2_CLIENT_CREDENTIALS','JWT','MTLS','CUSTOM'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_registry.sla_tier AS ENUM ('BRONZE','SILVER','GOLD','PLATINUM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_registry.cost_unit AS ENUM (
    'PER_CALL','PER_1K_CALLS','PER_GB','PER_1K_TOKENS','PER_HOUR','PER_MONTH','PER_EVENT'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS resource_registry.resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type resource_registry.resource_type NOT NULL,
  owner_team TEXT NOT NULL DEFAULT 'unknown',
  description TEXT,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  data_class TEXT NOT NULL DEFAULT 'INTERNAL',
  status resource_registry.resource_status NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_resources_type ON resource_registry.resources(type);
CREATE INDEX IF NOT EXISTS idx_resources_owner ON resource_registry.resources(owner_team);
CREATE INDEX IF NOT EXISTS idx_resources_status ON resource_registry.resources(status);

CREATE TABLE IF NOT EXISTS resource_registry.resource_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resource_registry.resources(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  status resource_registry.resource_status NOT NULL DEFAULT 'DRAFT',
  env resource_registry.environment NOT NULL,
  endpoint_url TEXT,
  connection_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  auth_type resource_registry.auth_type NOT NULL DEFAULT 'NONE',
  auth_ref TEXT,
  timeout_ms INT NOT NULL DEFAULT 3000,
  retry_json JSONB NOT NULL DEFAULT '{"maxRetries":2,"backoffMs":200,"jitter":true}'::jsonb,
  circuit_breaker_json JSONB NOT NULL DEFAULT '{"enabled":true,"failureThreshold":5,"resetMs":10000}'::jsonb,
  rate_limit_json JSONB NOT NULL DEFAULT '{"enabled":false,"rps":0}'::jsonb,
  sla_tier resource_registry.sla_tier NOT NULL DEFAULT 'BRONZE',
  cost_model_json JSONB NOT NULL DEFAULT '{"unit":"PER_CALL","price":0,"currency":"BRL"}'::jsonb,
  compliance_json JSONB NOT NULL DEFAULT '{"lgpd":true,"pii":false,"dataResidency":"BR"}'::jsonb,
  observability_json JSONB NOT NULL DEFAULT '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}'::jsonb,
  healthcheck_json JSONB NOT NULL DEFAULT '{"enabled":true,"type":"HTTP","path":"/health","intervalSec":30}'::jsonb,
  notes TEXT,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_resource_versions ON resource_registry.resource_versions(resource_id, env, version);
CREATE INDEX IF NOT EXISTS idx_resource_versions_status ON resource_registry.resource_versions(resource_id, env, status);

CREATE TABLE IF NOT EXISTS resource_registry.resource_active_version (
  resource_id UUID NOT NULL REFERENCES resource_registry.resources(id) ON DELETE CASCADE,
  env resource_registry.environment NOT NULL,
  active_version_id UUID NOT NULL REFERENCES resource_registry.resource_versions(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id, env)
);

CREATE TABLE IF NOT EXISTS resource_registry.resource_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_version_id UUID NOT NULL REFERENCES resource_registry.resource_versions(id) ON DELETE CASCADE,
  depends_on_resource_key TEXT NOT NULL,
  relationship TEXT NOT NULL DEFAULT 'USES',
  required BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_resource_deps_version ON resource_registry.resource_dependencies(resource_version_id);

CREATE TABLE IF NOT EXISTS resource_registry.capability_resource_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_key TEXT NOT NULL,
  capability_version TEXT NOT NULL,
  env resource_registry.environment NOT NULL,
  resource_key TEXT NOT NULL,
  resource_selector TEXT NOT NULL DEFAULT 'active',
  access_scope_json JSONB NOT NULL DEFAULT '{"mode":"read"}'::jsonb,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (capability_key, capability_version, env, resource_key)
);

CREATE INDEX IF NOT EXISTS idx_cap_resource_bindings_cap ON resource_registry.capability_resource_bindings(capability_key, env);

CREATE TABLE IF NOT EXISTS resource_registry.resource_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'unknown',
  resource_key TEXT,
  env resource_registry.environment,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_resource_audit_events_key ON resource_registry.resource_audit_events(resource_key, created_at DESC);

CREATE OR REPLACE FUNCTION resource_registry.set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_resources_updated_at ON resource_registry.resources;
CREATE TRIGGER trg_resources_updated_at
BEFORE UPDATE ON resource_registry.resources
FOR EACH ROW EXECUTE FUNCTION resource_registry.set_updated_at();
