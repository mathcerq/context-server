-- A2A Gateway Schema
-- Maps A2A protocol tasks to internal MCP sessions

CREATE TABLE IF NOT EXISTS a2a_tasks (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  context_id    UUID,                                       -- A2A contextId (groups related tasks)
  domain_code   VARCHAR(100) NOT NULL,                      -- Domain this task targets
  mcp_app_id    UUID,                                       -- Linked MCP app
  mcp_session_id UUID,                                      -- Linked MCP session
  status        VARCHAR(30) NOT NULL DEFAULT 'working',     -- working | input-required | completed | failed | canceled | rejected
  title         TEXT,                                       -- Human-readable task summary
  messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,         -- A2A message history [{role, parts}]
  artifacts_json JSONB NOT NULL DEFAULT '[]'::jsonb,        -- Output artifacts
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,         -- Caller metadata
  auth_info_json JSONB,                                     -- Auth context of the caller
  remote_agent_url TEXT,                                    -- URL of the calling agent (if known)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_a2a_tasks_domain ON a2a_tasks(domain_code);
CREATE INDEX IF NOT EXISTS idx_a2a_tasks_context ON a2a_tasks(context_id);
CREATE INDEX IF NOT EXISTS idx_a2a_tasks_session ON a2a_tasks(mcp_session_id);
CREATE INDEX IF NOT EXISTS idx_a2a_tasks_status ON a2a_tasks(status);

-- Push notification configs for async task updates
CREATE TABLE IF NOT EXISTS a2a_push_configs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       UUID NOT NULL REFERENCES a2a_tasks(id) ON DELETE CASCADE,
  url           TEXT NOT NULL,                              -- Webhook URL
  token         TEXT,                                       -- Bearer token for callback auth
  event_types   TEXT[] DEFAULT ARRAY['status', 'artifact'], -- Which events to push
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_a2a_push_task ON a2a_push_configs(task_id);
