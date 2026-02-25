CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE journey_version_status AS ENUM ('DRAFT', 'ACTIVE', 'DEPRECATED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE journey_stage_type AS ENUM ('START', 'NORMAL', 'END');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE journey_stage_type ADD VALUE IF NOT EXISTS 'DECISION';
EXCEPTION WHEN others THEN NULL; END $$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  description TEXT,
  owner_team TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_products_updated ON products;
CREATE TRIGGER trg_products_updated
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_products_domain ON products(domain);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active);

CREATE TABLE IF NOT EXISTS journeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  product_key TEXT NOT NULL,
  description TEXT,
  owner_team TEXT NOT NULL,
  assistant_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_journey UNIQUE (domain, product_key, name)
);

DROP TRIGGER IF EXISTS trg_journeys_updated ON journeys;
CREATE TRIGGER trg_journeys_updated
BEFORE UPDATE ON journeys
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_journeys_domain_product ON journeys(domain, product_key);

CREATE TABLE IF NOT EXISTS journey_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_id UUID NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  status journey_version_status NOT NULL DEFAULT 'DRAFT',
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  deprecated_at TIMESTAMPTZ,
  notes TEXT,
  graph_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_journey_version UNIQUE (journey_id, version)
);

CREATE INDEX IF NOT EXISTS idx_journey_versions_journey_version ON journey_versions(journey_id, version);
CREATE INDEX IF NOT EXISTS idx_journey_versions_journey_status ON journey_versions(journey_id, status);
CREATE INDEX IF NOT EXISTS idx_journey_versions_journey_active ON journey_versions(journey_id, is_active);

CREATE TABLE IF NOT EXISTS journey_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_version_id UUID NOT NULL REFERENCES journey_versions(id) ON DELETE CASCADE,
  stage_key TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  stage_type journey_stage_type NOT NULL,
  description TEXT,
  entry_rules_json JSONB,
  exit_rules_json JSONB,
  ui_position_json JSONB,
  CONSTRAINT uq_stage_per_version UNIQUE (journey_version_id, stage_key)
);

CREATE INDEX IF NOT EXISTS idx_journey_stages_version_stage_key ON journey_stages(journey_version_id, stage_key);

CREATE TABLE IF NOT EXISTS journey_transitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_version_id UUID NOT NULL REFERENCES journey_versions(id) ON DELETE CASCADE,
  from_stage_key TEXT NOT NULL,
  to_stage_key TEXT NOT NULL,
  condition_json JSONB,
  priority INTEGER NOT NULL DEFAULT 1,
  description TEXT
);

CREATE INDEX IF NOT EXISTS idx_journey_transitions_version_from ON journey_transitions(journey_version_id, from_stage_key);

CREATE TABLE IF NOT EXISTS stage_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_version_id UUID NOT NULL REFERENCES journey_versions(id) ON DELETE CASCADE,
  stage_key TEXT NOT NULL,
  capability_key TEXT NOT NULL,
  capability_version_selector TEXT NOT NULL,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  order_index INTEGER NOT NULL DEFAULT 10,
  gate_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_mapping_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  policy_bundle_ref TEXT,
  fallback_json JSONB,
  CONSTRAINT uq_stage_capability UNIQUE (journey_version_id, stage_key, capability_key, order_index)
);

CREATE INDEX IF NOT EXISTS idx_stage_capabilities_version_stage ON stage_capabilities(journey_version_id, stage_key);
CREATE INDEX IF NOT EXISTS idx_stage_capabilities_version_capability ON stage_capabilities(journey_version_id, capability_key);

CREATE TABLE IF NOT EXISTS journey_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  actor TEXT,
  actor_role TEXT,
  journey_id UUID,
  journey_version_id UUID,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journey_audit_journey_id ON journey_audit_events(journey_id);
CREATE INDEX IF NOT EXISTS idx_journey_audit_journey_version_id ON journey_audit_events(journey_version_id);
CREATE INDEX IF NOT EXISTS idx_journey_audit_event_type ON journey_audit_events(event_type);
