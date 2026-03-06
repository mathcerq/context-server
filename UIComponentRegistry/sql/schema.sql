CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ═══ ENUMs ═══

DO $$ BEGIN
  CREATE TYPE ui_component_version_status AS ENUM ('DRAFT', 'ACTIVE', 'DEPRECATED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ui_component_category AS ENUM (
    'FORM', 'TABLE', 'KPI_DASHBOARD', 'DETAIL_VIEW', 'WIZARD',
    'CONFIRMATION', 'SUMMARY', 'CHAT_CARD', 'CUSTOM'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ═══ Trigger function ═══

CREATE OR REPLACE FUNCTION ui_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ═══ Parent: ui_components ═══

CREATE TABLE IF NOT EXISTS ui_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category ui_component_category NOT NULL DEFAULT 'CUSTOM',
  domain TEXT NOT NULL,
  owner_team TEXT NOT NULL,
  description TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS trg_ui_components_updated ON ui_components;
CREATE TRIGGER trg_ui_components_updated
BEFORE UPDATE ON ui_components
FOR EACH ROW EXECUTE FUNCTION ui_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_ui_components_code ON ui_components(component_code);
CREATE INDEX IF NOT EXISTS idx_ui_components_domain ON ui_components(domain);
CREATE INDEX IF NOT EXISTS idx_ui_components_category ON ui_components(category);

-- ═══ Versioned children: ui_component_versions ═══

CREATE TABLE IF NOT EXISTS ui_component_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_id UUID NOT NULL REFERENCES ui_components(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  status ui_component_version_status NOT NULL DEFAULT 'DRAFT',
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ui_contract_json JSONB NOT NULL DEFAULT '{"sections":[]}'::jsonb,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  deprecated_at TIMESTAMPTZ,
  CONSTRAINT uq_ui_component_version UNIQUE (component_id, version)
);

DROP TRIGGER IF EXISTS trg_ui_component_versions_updated ON ui_component_versions;
CREATE TRIGGER trg_ui_component_versions_updated
BEFORE UPDATE ON ui_component_versions
FOR EACH ROW EXECUTE FUNCTION ui_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_ui_comp_versions_component ON ui_component_versions(component_id);
CREATE INDEX IF NOT EXISTS idx_ui_comp_versions_status ON ui_component_versions(component_id, status);
CREATE INDEX IF NOT EXISTS idx_ui_comp_versions_active ON ui_component_versions(component_id, is_active);

-- ═══ Actions per version: ui_component_actions ═══

CREATE TABLE IF NOT EXISTS ui_component_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_version_id UUID NOT NULL REFERENCES ui_component_versions(id) ON DELETE CASCADE,
  action_key TEXT NOT NULL,
  label TEXT NOT NULL,
  capability_key TEXT NOT NULL,
  input_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  confirmation_required BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 10,
  style TEXT NOT NULL DEFAULT 'primary',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_action_per_version UNIQUE (component_version_id, action_key)
);

CREATE INDEX IF NOT EXISTS idx_ui_comp_actions_version ON ui_component_actions(component_version_id);

-- ═══ Binding rules: ui_component_bindings ═══

CREATE TABLE IF NOT EXISTS ui_component_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_version_id UUID NOT NULL REFERENCES ui_component_versions(id) ON DELETE CASCADE,
  tenant_id TEXT,
  domain_code TEXT,
  product_key TEXT,
  journey_code TEXT,
  stage_code TEXT,
  capability_code TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_ui_comp_bindings_updated ON ui_component_bindings;
CREATE TRIGGER trg_ui_comp_bindings_updated
BEFORE UPDATE ON ui_component_bindings
FOR EACH ROW EXECUTE FUNCTION ui_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_ui_comp_bindings_version ON ui_component_bindings(component_version_id);
CREATE INDEX IF NOT EXISTS idx_ui_comp_bindings_resolve ON ui_component_bindings(
  capability_code, domain_code, product_key, journey_code, stage_code, tenant_id
) WHERE is_active = TRUE;

-- ═══ Drafts (auto-save): ui_component_drafts ═══

CREATE TABLE IF NOT EXISTS ui_component_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_version_id UUID NOT NULL REFERENCES ui_component_versions(id) ON DELETE CASCADE,
  draft_data_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  saved_by TEXT,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_draft_per_version UNIQUE (component_version_id)
);

-- ═══ Audit: ui_component_audit ═══

CREATE TABLE IF NOT EXISTS ui_component_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  actor TEXT,
  actor_role TEXT,
  component_id UUID,
  component_version_id UUID,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ui_comp_audit_component ON ui_component_audit(component_id);
CREATE INDEX IF NOT EXISTS idx_ui_comp_audit_version ON ui_component_audit(component_version_id);
CREATE INDEX IF NOT EXISTS idx_ui_comp_audit_created ON ui_component_audit(created_at DESC);

-- ═══ Migrations ═══

ALTER TABLE ui_components ADD COLUMN IF NOT EXISTS capability_key TEXT;
CREATE INDEX IF NOT EXISTS idx_ui_components_capability ON ui_components(capability_key);

-- Add COMPOSITE category for multi-capability components
DO $$ BEGIN
  ALTER TYPE ui_component_category ADD VALUE IF NOT EXISTS 'COMPOSITE';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
