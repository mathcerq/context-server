CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS customers (
  customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cpf VARCHAR(14) UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  birth_date DATE,
  gender TEXT CHECK (gender IN ('M','F','O')),
  marital_status TEXT CHECK (marital_status IN ('SOLTEIRO','CASADO','DIVORCIADO','VIUVO','UNIAO_ESTAVEL')),
  segment TEXT NOT NULL DEFAULT 'STANDARD',
  lifetime_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  churn_score REAL NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW','MEDIUM','HIGH')),
  -- Address
  address_cep VARCHAR(9),
  address_state VARCHAR(2),
  address_city TEXT,
  address_street TEXT,
  address_number TEXT,
  address_complement TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fiber_availability (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cep VARCHAR(9) NOT NULL UNIQUE,
  availability TEXT NOT NULL CHECK (availability IN ('SIM', 'FUTURA')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_phones (
  phone_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  phone_number VARCHAR(20) NOT NULL,
  label TEXT NOT NULL DEFAULT 'PRINCIPAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_instances (
  product_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED','CANCELLED')),
  contract_number VARCHAR(20),
  contract_date DATE NOT NULL,
  monthly_value NUMERIC(12,2) NOT NULL,
  journey_stage TEXT NOT NULL,
  lifecycle_stage TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  ticket_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  product_id UUID REFERENCES product_instances(product_id) ON DELETE SET NULL,
  phone_number VARCHAR(20),
  type TEXT NOT NULL CHECK (type IN ('SUPORTE','RECLAMACAO','SOLICITACAO','FINANCEIRO','TECNICO')),
  status TEXT NOT NULL CHECK (status IN ('ABERTO','EM_ANDAMENTO','PENDENTE','RESOLVIDO','FECHADO')),
  subject TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_comments (
  comment_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id UUID NOT NULL REFERENCES tickets(ticket_id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  invoice_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  contract_number VARCHAR(20),
  reference_year INT NOT NULL,
  reference_month INT NOT NULL CHECK (reference_month BETWEEN 1 AND 12),
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  grace_limit_date DATE NOT NULL,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PAGA','PENDENTE','ATRASADA','CANCELADA')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, reference_year, reference_month)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  item_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id UUID NOT NULL REFERENCES invoices(invoice_id) ON DELETE CASCADE,
  product_id UUID REFERENCES product_instances(product_id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  contact_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('CELULAR','FIXO','WHATSAPP')),
  direction TEXT NOT NULL CHECK (direction IN ('ATIVO','RECEPTIVO')),
  status TEXT NOT NULL CHECK (status IN ('EFETIVO','NAO_EFETIVO')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_recovery (
  recovery_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  contract_number VARCHAR(20) NOT NULL,
  inclusion_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ATIVO','NEGOCIADO','QUITADO','CANCELADO')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_recovery_products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recovery_id UUID NOT NULL REFERENCES credit_recovery(recovery_id) ON DELETE CASCADE,
  product_id UUID REFERENCES product_instances(product_id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  monthly_value NUMERIC(12,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_recovery_installments (
  installment_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recovery_id UUID NOT NULL REFERENCES credit_recovery(recovery_id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('VENCIDA','PAGA','NEGOCIADA'))
);

CREATE TABLE IF NOT EXISTS interaction_events (
  event_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('TICKET','CALL','PAYMENT','PURCHASE')),
  event_timestamp TIMESTAMPTZ NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS context_snapshots (
  snapshot_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  summary TEXT NOT NULL,
  alerts JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_actions JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS audit_trail (
  id BIGSERIAL PRIMARY KEY,
  actor_role TEXT NOT NULL,
  action_name TEXT NOT NULL,
  cpf_token TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  response_status SMALLINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_cpf ON customers(cpf);
CREATE INDEX IF NOT EXISTS idx_phones_customer ON customer_phones(customer_id);
CREATE INDEX IF NOT EXISTS idx_products_customer ON product_instances(customer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_customer ON tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_product ON tickets(product_id);
CREATE INDEX IF NOT EXISTS idx_ticket_comments_ticket ON ticket_comments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_contacts_customer ON contacts(customer_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_credit_recovery_customer ON credit_recovery(customer_id);
CREATE INDEX IF NOT EXISTS idx_credit_recovery_products ON credit_recovery_products(recovery_id);
CREATE INDEX IF NOT EXISTS idx_credit_recovery_installments ON credit_recovery_installments(recovery_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_ref ON invoices(reference_year, reference_month);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_events_customer_time ON interaction_events(customer_id, event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_snapshot_customer_time ON context_snapshots(customer_id, generated_at DESC);

-- Tools (MCP tool definitions generated by AI)
CREATE TABLE IF NOT EXISTS tools (
  tool_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL UNIQUE,
  display_name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  api_service VARCHAR(50) NOT NULL,
  api_method VARCHAR(10) NOT NULL,
  api_path TEXT NOT NULL,
  input_schema JSONB NOT NULL DEFAULT '{}',
  output_description TEXT,
  required_roles TEXT[] DEFAULT ARRAY['AGENT','SUPERVISOR','ADMIN'],
  status TEXT NOT NULL CHECK (status IN ('DRAFT','ACTIVE','DEPRECATED')) DEFAULT 'DRAFT',
  generated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tools_status ON tools(status);
CREATE INDEX IF NOT EXISTS idx_tools_service ON tools(api_service);

-- Call transcriptions (Whisper speech-to-text)
CREATE TABLE IF NOT EXISTS call_transcriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cpf VARCHAR(14),
  agent_role VARCHAR(20),
  text TEXT NOT NULL,
  language VARCHAR(10),
  duration_seconds NUMERIC(8,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transcriptions_cpf ON call_transcriptions(cpf);

-- Assistants (AI assistants linked to journeys)
CREATE TABLE IF NOT EXISTS assistants (
  assistant_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(200) NOT NULL,
  persona TEXT,
  tone VARCHAR(50) DEFAULT 'Technical',
  response_format VARCHAR(50) DEFAULT 'JSON',
  temperature NUMERIC(3,2) DEFAULT 1.0,
  max_tokens INTEGER,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  interpretation_context TEXT,
  guardrails TEXT[],
  status TEXT NOT NULL CHECK (status IN ('DRAFT','ACTIVE','INACTIVE')) DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_assistants_status ON assistants(status);

-- MCP Apps (conversational journey execution layer)
CREATE TABLE IF NOT EXISTS mcp_apps (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(200) NOT NULL,
  description TEXT,
  domain TEXT NOT NULL,
  product_key TEXT NOT NULL,
  llm_resource_key TEXT NOT NULL,
  system_prompt TEXT,
  config_json JSONB DEFAULT '{}',
  status TEXT NOT NULL CHECK (status IN ('DRAFT','ACTIVE','INACTIVE')) DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mcp_apps_status ON mcp_apps(status);

-- MCP Sessions (conversational state per app)
CREATE TABLE IF NOT EXISTS mcp_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  app_id UUID NOT NULL REFERENCES mcp_apps(id) ON DELETE CASCADE,
  customer_cpf TEXT,
  current_journey_id UUID,
  current_stage_key TEXT,
  context_json JSONB DEFAULT '{}',
  history_json JSONB DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','COMPLETED','ABANDONED')) DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mcp_sessions_app ON mcp_sessions(app_id);
CREATE INDEX IF NOT EXISTS idx_mcp_sessions_status ON mcp_sessions(status);

-- V2 columns on mcp_apps
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_prompt_template TEXT;
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS default_domain_code TEXT;
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_confidence_threshold REAL DEFAULT 0.4;
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS fallback_journey_code TEXT;
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS ui_theme TEXT DEFAULT 'default';
ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS app_version TEXT DEFAULT 'v1';

-- V2 columns on mcp_sessions
ALTER TABLE mcp_sessions ADD COLUMN IF NOT EXISTS journey_code TEXT;
ALTER TABLE mcp_sessions ADD COLUMN IF NOT EXISTS journey_version TEXT;
ALTER TABLE mcp_sessions ADD COLUMN IF NOT EXISTS last_ui_json JSONB;
ALTER TABLE mcp_sessions ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'web';

-- MCP App Events (observability)
CREATE TABLE IF NOT EXISTS mcp_app_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_data JSONB DEFAULT '{}',
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mcp_app_events_session ON mcp_app_events(session_id);
CREATE INDEX IF NOT EXISTS idx_mcp_app_events_type ON mcp_app_events(event_type);

-- ─── Memory Layer ──────────────────────────────────────────────────────────────

-- Conversational Memory: structured per-turn records with metadata
CREATE TABLE IF NOT EXISTS memory_conversational (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  intent TEXT,
  confidence REAL,
  capabilities_used TEXT[],
  journey_stage TEXT,
  is_summarized BOOLEAN DEFAULT false,
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_conv_session ON memory_conversational(session_id, turn_index);

-- Journey State Memory: stage transitions and capability results per session
CREATE TABLE IF NOT EXISTS memory_journey_state (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
  journey_id UUID,
  journey_name TEXT,
  stage_key TEXT NOT NULL,
  stage_name TEXT,
  stage_type TEXT,
  capabilities_executed JSONB DEFAULT '[]',
  transition_from TEXT,
  transition_reason TEXT,
  context_snapshot JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_journey_session ON memory_journey_state(session_id, created_at);

-- Operational Event Memory: unified audit log per session
CREATE TABLE IF NOT EXISTS memory_operational_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL DEFAULT '{}',
  actor TEXT DEFAULT 'system',
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mem_ops_session ON memory_operational_events(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mem_ops_type ON memory_operational_events(event_type);

-- Customer Memory: cross-session learned facts, preferences, risk flags
CREATE TABLE IF NOT EXISTS memory_customer (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_cpf TEXT NOT NULL,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('learned_fact','preference','risk_flag','interaction_note')),
  key TEXT NOT NULL,
  value JSONB NOT NULL,
  source_session_id UUID REFERENCES mcp_sessions(id),
  confidence REAL DEFAULT 1.0,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mem_customer_key ON memory_customer(customer_cpf, memory_type, key);
CREATE INDEX IF NOT EXISTS idx_mem_customer_cpf ON memory_customer(customer_cpf);

-- Seed: 50 customers with realistic Brazilian data
INSERT INTO customers (cpf, full_name, birth_date, gender, marital_status, segment, lifetime_value, churn_score, risk_level, address_cep, address_state, address_city, address_street, address_number, address_complement)
VALUES
  ('12345678901', 'Maria Silva', '1985-03-15', 'F', 'CASADO', 'GOLD', 15200.30, 0.72, 'HIGH', '01310-100', 'SP', 'São Paulo', 'Av. Paulista', '1000', 'Apto 121'),
  ('98765432100', 'João Pereira', '1990-07-22', 'M', 'SOLTEIRO', 'SILVER', 6200.00, 0.28, 'LOW', '20040-020', 'RJ', 'Rio de Janeiro', 'Rua do Ouvidor', '50', NULL),
  ('11122233344', 'Ana Carolina Souza', '1992-11-08', 'F', 'SOLTEIRO', 'GOLD', 18500.00, 0.15, 'LOW', '30130-000', 'MG', 'Belo Horizonte', 'Av. Afonso Pena', '1500', 'Sala 502'),
  ('22233344455', 'Carlos Eduardo Lima', '1978-04-30', 'M', 'CASADO', 'PLATINUM', 45000.00, 0.55, 'MEDIUM', '01001-000', 'SP', 'São Paulo', 'Praça da Sé', '100', NULL),
  ('33344455566', 'Fernanda Oliveira', '1995-01-12', 'F', 'SOLTEIRO', 'STANDARD', 3200.00, 0.82, 'HIGH', '40020-000', 'BA', 'Salvador', 'Rua Chile', '200', 'Apto 45'),
  ('44455566677', 'Roberto Santos', '1982-09-25', 'M', 'DIVORCIADO', 'GOLD', 22000.00, 0.35, 'LOW', '80010-000', 'PR', 'Curitiba', 'Rua XV de Novembro', '300', NULL),
  ('55566677788', 'Juliana Martins', '1988-06-18', 'F', 'CASADO', 'SILVER', 8900.00, 0.48, 'MEDIUM', '90010-000', 'RS', 'Porto Alegre', 'Rua dos Andradas', '400', 'Conj 12'),
  ('66677788899', 'Pedro Almeida', '1975-12-03', 'M', 'CASADO', 'PLATINUM', 67000.00, 0.12, 'LOW', '70040-010', 'DF', 'Brasília', 'SBS Quadra 2', '1', 'Bloco E'),
  ('77788899900', 'Camila Ferreira', '1993-08-20', 'F', 'UNIAO_ESTAVEL', 'GOLD', 14300.00, 0.65, 'MEDIUM', '60060-000', 'CE', 'Fortaleza', 'Rua Barão do Rio Branco', '500', NULL),
  ('88899900011', 'Lucas Barbosa', '1987-02-14', 'M', 'SOLTEIRO', 'STANDARD', 2100.00, 0.91, 'HIGH', '50010-000', 'PE', 'Recife', 'Av. Dantas Barreto', '600', 'Apto 803'),
  ('99900011122', 'Patrícia Costa', '1980-05-27', 'F', 'VIUVO', 'SILVER', 9500.00, 0.42, 'MEDIUM', '66010-000', 'PA', 'Belém', 'Av. Presidente Vargas', '700', NULL),
  ('10111213141', 'Marcos Ribeiro', '1991-10-09', 'M', 'CASADO', 'GOLD', 19800.00, 0.22, 'LOW', '69005-000', 'AM', 'Manaus', 'Rua Marechal Deodoro', '800', 'Sala 3'),
  ('11213141516', 'Letícia Gomes', '1996-03-31', 'F', 'SOLTEIRO', 'STANDARD', 1800.00, 0.78, 'HIGH', '79002-000', 'MS', 'Campo Grande', 'Rua 14 de Julho', '900', NULL),
  ('12314151617', 'Rafael Mendes', '1983-07-04', 'M', 'CASADO', 'SILVER', 7600.00, 0.38, 'LOW', '64000-000', 'PI', 'Teresina', 'Av. Frei Serafim', '1000', 'Apto 201'),
  ('13415161718', 'Beatriz Nascimento', '1989-09-16', 'F', 'DIVORCIADO', 'GOLD', 16700.00, 0.52, 'MEDIUM', '49010-000', 'SE', 'Aracaju', 'Rua João Pessoa', '1100', NULL),
  ('14516171819', 'Thiago Carvalho', '1977-01-28', 'M', 'CASADO', 'PLATINUM', 52000.00, 0.18, 'LOW', '57020-000', 'AL', 'Maceió', 'Rua do Comércio', '1200', 'Cobertura'),
  ('15617181920', 'Isabela Rocha', '1994-04-11', 'F', 'SOLTEIRO', 'STANDARD', 2800.00, 0.85, 'HIGH', '65020-000', 'MA', 'São Luís', 'Rua Grande', '1300', NULL),
  ('16718192021', 'Gustavo Araújo', '1986-11-23', 'M', 'UNIAO_ESTAVEL', 'GOLD', 21000.00, 0.30, 'LOW', '76801-000', 'RO', 'Porto Velho', 'Av. Sete de Setembro', '1400', 'Loja 5'),
  ('17819202122', 'Mariana Dias', '1992-06-07', 'F', 'CASADO', 'SILVER', 8200.00, 0.62, 'MEDIUM', '78005-000', 'MT', 'Cuiabá', 'Av. Historiador Rubens de Mendonça', '1500', NULL),
  ('18920212223', 'Diego Cardoso', '1981-08-19', 'M', 'SOLTEIRO', 'GOLD', 17400.00, 0.45, 'MEDIUM', '59010-000', 'RN', 'Natal', 'Av. Rio Branco', '1600', 'Apto 502'),
  ('19021222324', 'Renata Pinto', '1997-12-01', 'F', 'SOLTEIRO', 'STANDARD', 1500.00, 0.88, 'HIGH', '58010-000', 'PB', 'João Pessoa', 'Rua Duque de Caxias', '1700', NULL),
  ('20122232425', 'André Moreira', '1984-03-13', 'M', 'CASADO', 'PLATINUM', 48000.00, 0.20, 'LOW', '68900-000', 'AP', 'Macapá', 'Av. FAB', '1800', 'Bloco C'),
  ('21223242526', 'Vanessa Teixeira', '1990-05-25', 'F', 'CASADO', 'GOLD', 13900.00, 0.58, 'MEDIUM', '69300-000', 'RR', 'Boa Vista', 'Av. Capitão Ene Garcez', '1900', NULL),
  ('22324252627', 'Felipe Correia', '1976-10-08', 'M', 'DIVORCIADO', 'SILVER', 6800.00, 0.75, 'HIGH', '77001-000', 'TO', 'Palmas', 'Quadra 104 Norte', '2000', 'Apto 12'),
  ('23425262728', 'Carolina Farias', '1993-02-20', 'F', 'SOLTEIRO', 'GOLD', 20500.00, 0.25, 'LOW', '88010-000', 'SC', 'Florianópolis', 'Rua Felipe Schmidt', '2100', 'Sala 801'),
  ('24526272829', 'Henrique Cunha', '1988-07-14', 'M', 'CASADO', 'SILVER', 7200.00, 0.50, 'MEDIUM', '29010-000', 'ES', 'Vitória', 'Av. Jerônimo Monteiro', '2200', NULL),
  ('25627282930', 'Amanda Freitas', '1995-09-03', 'F', 'SOLTEIRO', 'STANDARD', 3500.00, 0.70, 'HIGH', '68040-000', 'PA', 'Santarém', 'Rua Siqueira Campos', '2300', NULL),
  ('26728293031', 'Vinícius Lopes', '1979-04-17', 'M', 'CASADO', 'PLATINUM', 55000.00, 0.10, 'LOW', '13015-000', 'SP', 'Campinas', 'Rua Barão de Jaguara', '2400', 'Conj 3'),
  ('27829303132', 'Larissa Nunes', '1991-12-29', 'F', 'UNIAO_ESTAVEL', 'GOLD', 15800.00, 0.40, 'MEDIUM', '35010-000', 'MG', 'Governador Valadares', 'Rua Israel Pinheiro', '2500', NULL),
  ('28930313233', 'Bruno Machado', '1985-06-11', 'M', 'SOLTEIRO', 'SILVER', 5900.00, 0.68, 'MEDIUM', '14010-000', 'SP', 'Ribeirão Preto', 'Rua General Osório', '2600', 'Apto 304'),
  ('29031323334', 'Gabriela Reis', '1998-01-23', 'F', 'SOLTEIRO', 'STANDARD', 1200.00, 0.92, 'HIGH', '38400-000', 'MG', 'Uberlândia', 'Av. Afonso Pena', '2700', NULL),
  ('30132333435', 'Eduardo Ramos', '1974-08-06', 'M', 'VIUVO', 'GOLD', 24000.00, 0.33, 'LOW', '15015-000', 'SP', 'São José do Rio Preto', 'Rua Bernardino de Campos', '2800', NULL),
  ('31233343536', 'Tatiana Vieira', '1987-10-18', 'F', 'CASADO', 'SILVER', 9100.00, 0.55, 'MEDIUM', '86010-000', 'PR', 'Londrina', 'Rua Sergipe', '2900', 'Sala 12'),
  ('32334343637', 'Rodrigo Azevedo', '1992-02-02', 'M', 'SOLTEIRO', 'GOLD', 18200.00, 0.28, 'LOW', '87010-000', 'PR', 'Maringá', 'Av. Brasil', '3000', NULL),
  ('33435354738', 'Daniela Campos', '1983-05-14', 'F', 'CASADO', 'PLATINUM', 42000.00, 0.22, 'LOW', '36010-000', 'MG', 'Juiz de Fora', 'Rua Halfeld', '3100', 'Apto 901'),
  ('34536455839', 'Mateus Borges', '1996-07-26', 'M', 'SOLTEIRO', 'STANDARD', 2500.00, 0.80, 'HIGH', '17012-000', 'SP', 'Bauru', 'Rua Batista de Carvalho', '3200', NULL),
  ('35637556940', 'Priscila Monteiro', '1989-11-08', 'F', 'DIVORCIADO', 'GOLD', 16200.00, 0.47, 'MEDIUM', '18010-000', 'SP', 'Sorocaba', 'Rua XV de Novembro', '3300', NULL),
  ('36738657041', 'Leonardo Castro', '1981-03-20', 'M', 'CASADO', 'SILVER', 8500.00, 0.60, 'MEDIUM', '11010-000', 'SP', 'Santos', 'Rua João Pessoa', '3400', 'Apto 67'),
  ('37839758142', 'Aline Pereira', '1994-08-02', 'F', 'SOLTEIRO', 'STANDARD', 2900.00, 0.73, 'HIGH', '24020-000', 'RJ', 'Niterói', 'Rua Visconde de Sepetiba', '3500', NULL),
  ('38940859243', 'Fábio Duarte', '1978-01-15', 'M', 'CASADO', 'PLATINUM', 61000.00, 0.15, 'LOW', '25010-000', 'RJ', 'Duque de Caxias', 'Av. Presidente Kennedy', '3600', NULL),
  ('39041950344', 'Cristiane Melo', '1986-04-27', 'F', 'UNIAO_ESTAVEL', 'GOLD', 14700.00, 0.42, 'MEDIUM', '21210-000', 'RJ', 'Rio de Janeiro', 'Rua Hadock Lobo', '3700', 'Bloco B'),
  ('40142051445', 'Sérgio Barros', '1973-09-09', 'M', 'CASADO', 'SILVER', 7800.00, 0.65, 'MEDIUM', '22041-000', 'RJ', 'Rio de Janeiro', 'Rua Barata Ribeiro', '3800', 'Apto 1501'),
  ('41243152546', 'Michele Guimarães', '1997-06-21', 'F', 'SOLTEIRO', 'STANDARD', 1600.00, 0.87, 'HIGH', '74003-000', 'GO', 'Goiânia', 'Rua 3', '3900', NULL),
  ('42344253647', 'Paulo Henrique', '1980-12-13', 'M', 'CASADO', 'GOLD', 23500.00, 0.19, 'LOW', '79100-000', 'MS', 'Campo Grande', 'Av. Calógeras', '4000', 'Sala 15'),
  ('43445354748', 'Sandra Medeiros', '1991-03-05', 'F', 'CASADO', 'SILVER', 6500.00, 0.53, 'MEDIUM', '04001-000', 'SP', 'São Paulo', 'Rua da Liberdade', '4100', NULL),
  ('44546455849', 'Márcio Tavares', '1984-07-17', 'M', 'DIVORCIADO', 'GOLD', 19500.00, 0.37, 'LOW', '05001-000', 'SP', 'São Paulo', 'Rua Cardoso de Almeida', '4200', 'Apto 82'),
  ('45647556950', 'Elaine Batista', '1993-10-29', 'F', 'SOLTEIRO', 'STANDARD', 3800.00, 0.76, 'HIGH', '06010-000', 'SP', 'Osasco', 'Rua Antônio Agú', '4300', NULL),
  ('46748658051', 'Ricardo Nogueira', '1976-02-10', 'M', 'CASADO', 'PLATINUM', 58000.00, 0.14, 'LOW', '07011-000', 'SP', 'Guarulhos', 'Rua Paulo VI', '4400', NULL),
  ('47849759152', 'Viviane Andrade', '1988-05-22', 'F', 'CASADO', 'GOLD', 17100.00, 0.48, 'MEDIUM', '08010-000', 'SP', 'São Paulo', 'Rua Doutor João Ribeiro', '4500', 'Conj 7'),
  ('48950860253', 'Alexandre Pires', '1982-08-04', 'M', 'SOLTEIRO', 'SILVER', 5400.00, 0.71, 'HIGH', '09010-000', 'SP', 'Santo André', 'Rua Coronel Oliveira Lima', '4600', NULL)
ON CONFLICT (cpf) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- FIBER AVAILABILITY SEED: 80% SIM, 20% FUTURA (based on customer CEPs)
-- ═══════════════════════════════════════════════════════════════════════════════

INSERT INTO fiber_availability (cep, availability) VALUES
  -- SIM (40 CEPs — 80%)
  ('01310-100', 'SIM'),
  ('20040-020', 'SIM'),
  ('30130-000', 'SIM'),
  ('01001-000', 'SIM'),
  ('40020-000', 'SIM'),
  ('80010-000', 'SIM'),
  ('90010-000', 'SIM'),
  ('70040-010', 'SIM'),
  ('60060-000', 'SIM'),
  ('50010-000', 'SIM'),
  ('66010-000', 'SIM'),
  ('69005-000', 'SIM'),
  ('79002-000', 'SIM'),
  ('64000-000', 'SIM'),
  ('49010-000', 'SIM'),
  ('57020-000', 'SIM'),
  ('65020-000', 'SIM'),
  ('76801-000', 'SIM'),
  ('78005-000', 'SIM'),
  ('59010-000', 'SIM'),
  ('58010-000', 'SIM'),
  ('68900-000', 'SIM'),
  ('69300-000', 'SIM'),
  ('77001-000', 'SIM'),
  ('88010-000', 'SIM'),
  ('29010-000', 'SIM'),
  ('68040-000', 'SIM'),
  ('13015-000', 'SIM'),
  ('35010-000', 'SIM'),
  ('14010-000', 'SIM'),
  ('38400-000', 'SIM'),
  ('15015-000', 'SIM'),
  ('86010-000', 'SIM'),
  ('87010-000', 'SIM'),
  ('36010-000', 'SIM'),
  ('17012-000', 'SIM'),
  ('18010-000', 'SIM'),
  ('11010-000', 'SIM'),
  ('24020-000', 'SIM'),
  ('25010-000', 'SIM'),
  -- FUTURA (10 CEPs — 20%)
  ('21210-000', 'FUTURA'),
  ('22041-000', 'FUTURA'),
  ('74003-000', 'FUTURA'),
  ('79100-000', 'FUTURA'),
  ('04001-000', 'FUTURA'),
  ('05001-000', 'FUTURA'),
  ('06010-000', 'FUTURA'),
  ('07011-000', 'FUTURA'),
  ('08010-000', 'FUTURA'),
  ('09010-000', 'FUTURA')
ON CONFLICT (cep) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- CRM SEED: phones, products, tickets (3+ per customer), comments
-- ═══════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  r RECORD;
  prod_id UUID;
  tkt_id UUID;
  inv_id UUID;
  p_rec RECORD;
  i INT;
  prod_idx INT;
  tkt_idx INT;
  phone_ddd TEXT;
  ref_date DATE;
  inv_status TEXT;
  products TEXT[] := ARRAY[
    'Internet Fibra 600MB', 'Internet Fibra 300MB', 'Internet Fibra 100MB',
    'Plano Movel 40GB', 'Plano Movel 20GB', 'Plano Movel 10GB',
    'TV por Assinatura Premium', 'TV por Assinatura Basico',
    'Telefone Fixo Ilimitado', 'Combo Fibra + TV + Movel',
    'Seguro Residencial', 'Streaming Music', 'Cloud Backup 1TB'
  ];
  prod_values NUMERIC[] := ARRAY[149.90, 99.90, 59.90, 89.90, 59.90, 39.90, 129.90, 69.90, 49.90, 249.90, 29.90, 19.90, 34.90];
  prod_statuses TEXT[] := ARRAY['ACTIVE','ACTIVE','ACTIVE','ACTIVE','SUSPENDED','CANCELLED'];
  journey_stages TEXT[] := ARRAY['ONBOARDING','ADOPTION','EXPANSION','RETENTION','RENEWAL'];
  lifecycle_stages TEXT[] := ARRAY['NEW','GROWTH','MATURE','DECLINING','AT_RISK'];
  ticket_types TEXT[] := ARRAY['SUPORTE','RECLAMACAO','SOLICITACAO','FINANCEIRO','TECNICO'];
  ticket_statuses TEXT[] := ARRAY['ABERTO','EM_ANDAMENTO','PENDENTE','RESOLVIDO','FECHADO'];
  ticket_subjects TEXT[][] := ARRAY[
    ARRAY['Internet lenta', 'Sem conexão desde ontem', 'Queda frequente de sinal', 'Velocidade abaixo do contratado', 'Roteador com defeito'],
    ARRAY['Cobrança indevida na fatura', 'Valor diferente do acordado', 'Não recebi o desconto prometido', 'Fatura duplicada', 'Multa de cancelamento abusiva'],
    ARRAY['Solicito upgrade de plano', 'Mudança de endereço', 'Troca de equipamento', 'Alteração de titularidade', 'Segunda via de fatura'],
    ARRAY['Pagamento não reconhecido', 'Solicito parcelamento', 'Estorno de valor', 'Negociação de dívida', 'Desconto por fidelidade'],
    ARRAY['Configuração de roteador', 'Instalação técnica', 'Troca de modem', 'Problema no cabeamento', 'Interferência no sinal Wi-Fi']
  ];
  comment_texts TEXT[] := ARRAY[
    'Cliente entrou em contato via telefone.',
    'Agendada visita técnica para amanhã.',
    'Problema identificado, encaminhado para equipe especializada.',
    'Cliente informado sobre prazo de resolução.',
    'Verificado no sistema, sem pendências.',
    'Protocolo gerado e enviado por SMS.',
    'Resolvido conforme solicitação do cliente.',
    'Cliente solicitou retorno em 48h.',
    'Transferido para setor financeiro.',
    'Aguardando retorno do cliente com documentação.',
    'Técnico realizou atendimento no local.',
    'Crédito aplicado na próxima fatura.',
    'Cliente satisfeito com a resolução.',
    'Escalonado para supervisão.',
    'Ajuste realizado com sucesso no sistema.'
  ];
  comment_authors TEXT[] := ARRAY['Ana Paula', 'Carlos Silva', 'Marcos Oliveira', 'Juliana Santos', 'Roberto Lima', 'Fernanda Costa'];
  num_products INT;
  num_tickets INT;
  num_comments INT;
BEGIN
  FOR r IN SELECT customer_id, cpf, address_state FROM customers ORDER BY created_at LOOP
    -- DDD based on state
    phone_ddd := CASE r.address_state
      WHEN 'SP' THEN '11' WHEN 'RJ' THEN '21' WHEN 'MG' THEN '31'
      WHEN 'BA' THEN '71' WHEN 'PR' THEN '41' WHEN 'RS' THEN '51'
      WHEN 'DF' THEN '61' WHEN 'CE' THEN '85' WHEN 'PE' THEN '81'
      WHEN 'PA' THEN '91' WHEN 'AM' THEN '92' WHEN 'MS' THEN '67'
      WHEN 'PI' THEN '86' WHEN 'SE' THEN '79' WHEN 'AL' THEN '82'
      WHEN 'MA' THEN '98' WHEN 'RO' THEN '69' WHEN 'MT' THEN '65'
      WHEN 'RN' THEN '84' WHEN 'PB' THEN '83' WHEN 'AP' THEN '96'
      WHEN 'RR' THEN '95' WHEN 'TO' THEN '63' WHEN 'SC' THEN '48'
      WHEN 'ES' THEN '27' WHEN 'GO' THEN '62'
      ELSE '11'
    END;

    -- 1-2 phones per customer
    INSERT INTO customer_phones (customer_id, phone_number, label)
    VALUES (r.customer_id, '(' || phone_ddd || ') 9' || lpad((random()*89999999+10000000)::int::text, 8, '0'), 'PRINCIPAL');

    IF random() > 0.4 THEN
      INSERT INTO customer_phones (customer_id, phone_number, label)
      VALUES (r.customer_id, '(' || phone_ddd || ') ' || lpad((random()*89999999+10000000)::int::text, 8, '0'), 'COMERCIAL');
    END IF;

    -- 1-3 products per customer
    num_products := 1 + (random() * 2)::int;
    FOR prod_idx IN 1..num_products LOOP
      INSERT INTO product_instances (customer_id, product_name, status, contract_number, contract_date, monthly_value, journey_stage, lifecycle_stage)
      VALUES (
        r.customer_id,
        products[1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(products, 1))],
        prod_statuses[1 + ((abs(hashtext(r.cpf)) + prod_idx) % 4)],
        'CTR-' || EXTRACT(YEAR FROM CURRENT_DATE)::text || '-' || lpad((abs(hashtext(r.cpf)) + prod_idx * 1000)::int::text, 6, '0'),
        (CURRENT_DATE - ((random() * 730 + 30)::int || ' days')::interval)::date,
        prod_values[1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(prod_values, 1))],
        journey_stages[1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(journey_stages, 1))],
        lifecycle_stages[1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(lifecycle_stages, 1))]
      )
      RETURNING product_id INTO prod_id;

      -- 1 ticket linked to this product
      IF prod_idx <= 2 THEN
        tkt_idx := 1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(ticket_types, 1));
        INSERT INTO tickets (customer_id, product_id, phone_number, type, status, subject, description, created_at, updated_at)
        VALUES (
          r.customer_id, prod_id,
          '(' || phone_ddd || ') 9' || lpad((random()*89999999+10000000)::int::text, 8, '0'),
          ticket_types[tkt_idx],
          ticket_statuses[1 + ((abs(hashtext(r.cpf)) + prod_idx) % array_length(ticket_statuses, 1))],
          ticket_subjects[tkt_idx][1 + ((abs(hashtext(r.cpf)) + prod_idx * 3) % 5)],
          'Detalhes do chamado aberto pelo cliente referente ao produto.',
          NOW() - ((random() * 60 + 1)::int || ' days')::interval,
          NOW() - ((random() * 10)::int || ' days')::interval
        )
        RETURNING ticket_id INTO tkt_id;

        -- 1-3 comments per ticket
        num_comments := 1 + (random() * 2)::int;
        FOR i IN 1..num_comments LOOP
          INSERT INTO ticket_comments (ticket_id, author, content, created_at)
          VALUES (
            tkt_id,
            comment_authors[1 + ((abs(hashtext(r.cpf)) + i) % array_length(comment_authors, 1))],
            comment_texts[1 + ((abs(hashtext(r.cpf)) + prod_idx + i) % array_length(comment_texts, 1))],
            NOW() - ((random() * 30 + 1)::int || ' days')::interval
          );
        END LOOP;
      END IF;
    END LOOP;

    -- Extra ticket NOT linked to a product (general inquiry)
    INSERT INTO tickets (customer_id, product_id, phone_number, type, status, subject, description, created_at, updated_at)
    VALUES (
      r.customer_id, NULL,
      '(' || phone_ddd || ') 9' || lpad((random()*89999999+10000000)::int::text, 8, '0'),
      ticket_types[1 + ((abs(hashtext(r.cpf)) + 99) % array_length(ticket_types, 1))],
      ticket_statuses[1 + ((abs(hashtext(r.cpf)) + 99) % array_length(ticket_statuses, 1))],
      'Informações gerais sobre conta',
      'Cliente solicitou informações gerais sobre sua conta e serviços disponíveis.',
      NOW() - ((random() * 90 + 1)::int || ' days')::interval,
      NOW() - ((random() * 15)::int || ' days')::interval
    )
    RETURNING ticket_id INTO tkt_id;

    -- 1-2 comments on the general ticket
    INSERT INTO ticket_comments (ticket_id, author, content, created_at)
    VALUES (
      tkt_id,
      comment_authors[1 + ((abs(hashtext(r.cpf))) % array_length(comment_authors, 1))],
      comment_texts[1 + ((abs(hashtext(r.cpf)) + 7) % array_length(comment_texts, 1))],
      NOW() - ((random() * 20 + 1)::int || ' days')::interval
    );
    INSERT INTO ticket_comments (ticket_id, author, content, created_at)
    VALUES (
      tkt_id,
      comment_authors[1 + ((abs(hashtext(r.cpf)) + 3) % array_length(comment_authors, 1))],
      comment_texts[1 + ((abs(hashtext(r.cpf)) + 11) % array_length(comment_texts, 1))],
      NOW() - ((random() * 10)::int || ' days')::interval
    );

    -- ── Billing: 6 invoices per customer (last 6 months) ──
    FOR i IN 0..5 LOOP
      ref_date := (date_trunc('month', CURRENT_DATE) - (i || ' months')::interval)::date;

      -- Older invoices are paid, recent ones may be pending
      IF i >= 2 THEN
        inv_status := 'PAGA';
      ELSIF i = 1 THEN
        inv_status := CASE WHEN random() > 0.3 THEN 'PAGA' ELSE 'PENDENTE' END;
      ELSE
        inv_status := CASE WHEN random() > 0.6 THEN 'PAGA' ELSE 'PENDENTE' END;
      END IF;

      INSERT INTO invoices (customer_id, contract_number, reference_year, reference_month, issue_date, due_date, grace_limit_date, total_amount, status)
      VALUES (
        r.customer_id,
        (SELECT contract_number FROM product_instances WHERE customer_id = r.customer_id AND status IN ('ACTIVE','SUSPENDED') LIMIT 1),
        EXTRACT(YEAR FROM ref_date)::int,
        EXTRACT(MONTH FROM ref_date)::int,
        ref_date + 1,
        ref_date + 10,
        ref_date + 15,
        0,
        inv_status
      )
      RETURNING invoice_id INTO inv_id;

      -- Add line items from customer's active/suspended products
      FOR p_rec IN
        SELECT product_id, product_name, monthly_value
        FROM product_instances
        WHERE customer_id = r.customer_id AND status IN ('ACTIVE','SUSPENDED')
      LOOP
        INSERT INTO invoice_items (invoice_id, product_id, product_name, amount)
        VALUES (inv_id, p_rec.product_id, p_rec.product_name, p_rec.monthly_value);
      END LOOP;

      -- Update invoice total from items
      UPDATE invoices SET total_amount = (
        SELECT COALESCE(SUM(amount), 0) FROM invoice_items WHERE invoice_id = inv_id
      ) WHERE invoice_id = inv_id;
    END LOOP;

    -- ── Contacts: 3+ per customer ──
    FOR i IN 1..3 + (random() * 2)::int LOOP
      DECLARE
        c_start TIMESTAMPTZ := NOW() - ((random() * 180 + 1)::int || ' days')::interval
                                     + ((random() * 12 + 8)::int || ' hours')::interval;
        c_duration INT := (random() * 25 + 2)::int; -- 2-27 minutes
        c_channel TEXT := (ARRAY['CELULAR','FIXO','WHATSAPP'])[1 + floor(random() * 3)::int];
        c_direction TEXT := CASE WHEN random() > 0.5 THEN 'ATIVO' ELSE 'RECEPTIVO' END;
        c_status TEXT := CASE WHEN random() > 0.25 THEN 'EFETIVO' ELSE 'NAO_EFETIVO' END;
      BEGIN
        INSERT INTO contacts (customer_id, start_time, end_time, channel, direction, status, notes)
        VALUES (
          r.customer_id,
          c_start,
          c_start + (c_duration || ' minutes')::interval,
          c_channel,
          c_direction,
          c_status,
          CASE c_status
            WHEN 'EFETIVO' THEN (ARRAY[
              'Cliente atendeu, tratativa realizada com sucesso.',
              'Contato realizado para acompanhamento de chamado.',
              'Cliente confirmou recebimento de fatura.',
              'Oferecido upgrade de plano, cliente demonstrou interesse.',
              'Suporte técnico remoto realizado.'
            ])[1 + floor(random() * 5)::int]
            ELSE (ARRAY[
              'Cliente não atendeu.',
              'Caixa postal.',
              'Número ocupado, tentar novamente.',
              'Cliente solicitou retorno em outro horário.'
            ])[1 + floor(random() * 4)::int]
          END
        );
      END;
    END LOOP;

    -- ── Credit Recovery: for ~half the customers (those with higher risk) ──
    IF r.customer_id IN (
      SELECT customer_id FROM customers WHERE risk_level IN ('HIGH','MEDIUM') ORDER BY churn_score DESC LIMIT 25
    ) THEN
      DECLARE
        rec_id UUID;
        rec_contract TEXT;
        rec_prod RECORD;
        inst_count INT;
      BEGIN
        -- Use first product's contract
        SELECT contract_number, product_id, product_name, monthly_value
        INTO rec_prod
        FROM product_instances
        WHERE customer_id = r.customer_id LIMIT 1;

        rec_contract := COALESCE(rec_prod.contract_number, 'CTR-REC-' || lpad((abs(hashtext(r.cpf)))::int::text, 6, '0'));

        INSERT INTO credit_recovery (customer_id, contract_number, inclusion_date, status, notes)
        VALUES (
          r.customer_id,
          rec_contract,
          (CURRENT_DATE - ((random() * 120 + 30)::int || ' days')::interval)::date,
          (ARRAY['ATIVO','ATIVO','ATIVO','NEGOCIADO','QUITADO'])[1 + floor(random() * 5)::int],
          (ARRAY[
            'Cliente incluído por inadimplência de 3+ parcelas.',
            'Conta em atraso superior a 60 dias.',
            'Negociação em andamento com cliente.',
            'Cliente demonstrou interesse em regularização.',
            'Encaminhado para cobrança terceirizada.'
          ])[1 + floor(random() * 5)::int]
        )
        RETURNING recovery_id INTO rec_id;

        -- Add products linked to the recovery
        FOR rec_prod IN
          SELECT product_id, product_name, monthly_value
          FROM product_instances WHERE customer_id = r.customer_id
        LOOP
          INSERT INTO credit_recovery_products (recovery_id, product_id, product_name, monthly_value)
          VALUES (rec_id, rec_prod.product_id, rec_prod.product_name, rec_prod.monthly_value);
        END LOOP;

        -- 2-5 overdue installments
        inst_count := 2 + (random() * 3)::int;
        FOR i IN 1..inst_count LOOP
          INSERT INTO credit_recovery_installments (recovery_id, due_date, amount, status)
          VALUES (
            rec_id,
            (CURRENT_DATE - ((i * 30 + (random() * 10)::int) || ' days')::interval)::date,
            (SELECT COALESCE(SUM(monthly_value), 99.90) FROM product_instances WHERE customer_id = r.customer_id AND status IN ('ACTIVE','SUSPENDED')),
            (ARRAY['VENCIDA','VENCIDA','VENCIDA','PAGA','NEGOCIADA'])[1 + floor(random() * 5)::int]
          );
        END LOOP;
      END;
    END IF;

  END LOOP;
END $$;

-- ─── Knowledge Bases ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS knowledge_bases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(200) NOT NULL,
  description TEXT,
  domain TEXT,
  embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
  embedding_dimensions INTEGER NOT NULL DEFAULT 1536,
  llm_resource_key TEXT NOT NULL,
  chunk_size INTEGER NOT NULL DEFAULT 500,
  chunk_overlap INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')) DEFAULT 'DRAFT',
  document_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  kb_id UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  original_content TEXT NOT NULL,
  chunk_content TEXT NOT NULL,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  total_chunks INTEGER NOT NULL DEFAULT 1,
  embedding vector(1536),
  metadata JSONB DEFAULT '{}',
  source_type TEXT CHECK (source_type IN ('PDF','TXT','MANUAL','URL')) DEFAULT 'MANUAL',
  source_name TEXT,
  token_count INTEGER,
  status TEXT NOT NULL CHECK (status IN ('PENDING','INDEXED','FAILED')) DEFAULT 'PENDING',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kb_docs_kb ON kb_documents(kb_id);
CREATE INDEX IF NOT EXISTS idx_kb_docs_status ON kb_documents(kb_id, status);
