CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE capability_status AS ENUM ('DRAFT', 'ACTIVE', 'DEPRECATED', 'DISABLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invocation_source AS ENUM ('ui_test_console', 'orchestrator', 'mcp', 'mcp-v2', 'mcp-app', 'mcp-app-v2', 'mcp-tool', 'mcp-v2-action', 'eoiw', 'system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Add enum values for existing databases (safe if already present)
DO $$ BEGIN
  ALTER TYPE invocation_source ADD VALUE IF NOT EXISTS 'mcp-tool';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TYPE invocation_source ADD VALUE IF NOT EXISTS 'mcp-v2-action';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE execution_status AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED', 'TIMEOUT', 'CANCELED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE actor_type AS ENUM ('user', 'service');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ai_job_status AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ai_job_type AS ENUM ('generate_capability_spec', 'generate_json_schema', 'validate_security', 'generate_docs');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS roles (
  role_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS permissions (
  permission_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_key TEXT UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS capabilities (
  capability_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_key TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  domain TEXT NOT NULL,
  owner_team TEXT NOT NULL,
  status capability_status NOT NULL DEFAULT 'DRAFT',
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_capabilities_updated ON capabilities;
CREATE TRIGGER trg_capabilities_updated
BEFORE UPDATE ON capabilities
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_capabilities_domain ON capabilities(domain);
CREATE INDEX IF NOT EXISTS idx_capabilities_status ON capabilities(status);
CREATE INDEX IF NOT EXISTS idx_capabilities_tags_gin ON capabilities USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_capabilities_key ON capabilities(capability_key);

CREATE TABLE IF NOT EXISTS capability_versions (
  capability_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_id UUID NOT NULL REFERENCES capabilities(capability_id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  status capability_status NOT NULL DEFAULT 'DRAFT',
  effective_from TIMESTAMPTZ,
  effective_to TIMESTAMPTZ,
  change_log TEXT,
  input_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_type TEXT NOT NULL,
  execution_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  policy_bundle_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_capability_versions UNIQUE (capability_id, version)
);

DROP TRIGGER IF EXISTS trg_capability_versions_updated ON capability_versions;
CREATE TRIGGER trg_capability_versions_updated
BEFORE UPDATE ON capability_versions
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_capver_capability_id ON capability_versions(capability_id);
CREATE INDEX IF NOT EXISTS idx_capver_status ON capability_versions(status);
CREATE INDEX IF NOT EXISTS idx_capver_effective_window ON capability_versions(effective_from, effective_to);

CREATE TABLE IF NOT EXISTS capability_active_version (
  capability_id UUID PRIMARY KEY REFERENCES capabilities(capability_id) ON DELETE CASCADE,
  capability_version_id UUID NOT NULL REFERENCES capability_versions(capability_version_id) ON DELETE RESTRICT,
  activated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS capability_examples (
  example_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_version_id UUID NOT NULL REFERENCES capability_versions(capability_version_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_output_json JSONB,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_examples_capver ON capability_examples(capability_version_id);

CREATE TABLE IF NOT EXISTS capability_executions (
  execution_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_key TEXT NOT NULL,
  version TEXT NOT NULL,
  invocation invocation_source NOT NULL DEFAULT 'system',
  correlation_id TEXT,
  idempotency_key TEXT,
  requested_by TEXT,
  request_role TEXT,
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_json JSONB,
  status execution_status NOT NULL DEFAULT 'STARTED',
  error_code TEXT,
  error_message TEXT,
  duration_ms INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_exec_capability_key ON capability_executions(capability_key);
CREATE INDEX IF NOT EXISTS idx_exec_status ON capability_executions(status);
CREATE INDEX IF NOT EXISTS idx_exec_started_at ON capability_executions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_exec_correlation_id ON capability_executions(correlation_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_exec_idempotency
  ON capability_executions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS audit_events (
  audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type actor_type NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_events(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_type, actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS ai_assist_jobs (
  job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type ai_job_type NOT NULL,
  status ai_job_status NOT NULL DEFAULT 'QUEUED',
  prompt TEXT,
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_json JSONB,
  model TEXT,
  tokens_in INTEGER,
  tokens_out INTEGER,
  cost_estimate NUMERIC(10,4),
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_jobs_status ON ai_assist_jobs(status);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_type ON ai_assist_jobs(job_type);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_created_at ON ai_assist_jobs(created_at DESC);

INSERT INTO roles (role_key, display_name)
VALUES ('admin', 'Platform Admin'), ('agent', 'Agent'), ('dev', 'Engineer')
ON CONFLICT (role_key) DO NOTHING;

INSERT INTO permissions (permission_key, description)
VALUES
  ('capability:read', 'Read capability catalog'),
  ('capability:write', 'Create and update capabilities'),
  ('capability:publish', 'Publish capability versions'),
  ('capability:execute', 'Execute capabilities')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_key IN ('capability:read', 'capability:write', 'capability:publish', 'capability:execute')
WHERE r.role_key = 'admin'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_key IN ('capability:read', 'capability:execute')
WHERE r.role_key = 'agent'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_key IN ('capability:read', 'capability:write', 'capability:execute')
WHERE r.role_key = 'dev'
ON CONFLICT DO NOTHING;
