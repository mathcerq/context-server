CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS execution_plans (
  plan_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intent TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','running','completed','failed','cancelled')),
  context_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  requested_by TEXT,
  requested_role TEXT,
  correlation_id TEXT,
  result JSONB,
  error_message TEXT,
  started_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_execution_plans_status ON execution_plans(status);
CREATE INDEX IF NOT EXISTS idx_execution_plans_intent ON execution_plans(intent);
CREATE INDEX IF NOT EXISTS idx_execution_plans_created_at ON execution_plans(created_at DESC);

CREATE TABLE IF NOT EXISTS execution_plan_steps (
  step_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES execution_plans(plan_id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  capability_key TEXT NOT NULL,
  capability_version TEXT,
  input JSONB NOT NULL DEFAULT '{}'::jsonb,
  output JSONB,
  status TEXT NOT NULL CHECK (status IN ('pending','running','completed','failed')),
  error_message TEXT,
  duration_ms INTEGER,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_execution_plan_steps_plan ON execution_plan_steps(plan_id);
CREATE INDEX IF NOT EXISTS idx_execution_plan_steps_status ON execution_plan_steps(status);
CREATE INDEX IF NOT EXISTS idx_execution_plan_steps_capability ON execution_plan_steps(capability_key);

CREATE TABLE IF NOT EXISTS execution_plan_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID REFERENCES execution_plans(plan_id) ON DELETE CASCADE,
  step_id UUID REFERENCES execution_plan_steps(step_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_data JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_execution_plan_events_plan ON execution_plan_events(plan_id);
CREATE INDEX IF NOT EXISTS idx_execution_plan_events_step ON execution_plan_events(step_id);
