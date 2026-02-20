CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS customers (
  customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cpf VARCHAR(14) UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  segment TEXT NOT NULL,
  lifetime_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  churn_score REAL NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW','MEDIUM','HIGH')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_instances (
  product_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED','CANCELLED')),
  contract_date DATE NOT NULL,
  monthly_value NUMERIC(12,2) NOT NULL,
  journey_stage TEXT NOT NULL,
  lifecycle_stage TEXT NOT NULL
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
CREATE INDEX IF NOT EXISTS idx_events_customer_time ON interaction_events(customer_id, event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_snapshot_customer_time ON context_snapshots(customer_id, generated_at DESC);

INSERT INTO customers (cpf, full_name, segment, lifetime_value, churn_score, risk_level)
VALUES
  ('12345678901', 'Maria Silva', 'GOLD', 15200.30, 0.72, 'HIGH'),
  ('98765432100', 'Joao Pereira', 'SILVER', 6200.00, 0.28, 'LOW')
ON CONFLICT (cpf) DO NOTHING;

INSERT INTO product_instances (customer_id, product_name, status, contract_date, monthly_value, journey_stage, lifecycle_stage)
SELECT customer_id, 'Internet Fibra 600MB', 'ACTIVE', '2024-03-10', 149.90, 'ADOPTION', 'GROWTH'
FROM customers WHERE cpf = '12345678901'
ON CONFLICT DO NOTHING;

INSERT INTO product_instances (customer_id, product_name, status, contract_date, monthly_value, journey_stage, lifecycle_stage)
SELECT customer_id, 'Plano Movel 40GB', 'ACTIVE', '2023-08-05', 89.90, 'EXPANSION', 'MATURE'
FROM customers WHERE cpf = '98765432100'
ON CONFLICT DO NOTHING;

INSERT INTO interaction_events (customer_id, type, event_timestamp, description)
SELECT customer_id, 'TICKET', NOW() - INTERVAL '2 days', 'Cliente reportou instabilidade no sinal.'
FROM customers WHERE cpf = '12345678901'
ON CONFLICT DO NOTHING;

INSERT INTO interaction_events (customer_id, type, event_timestamp, description)
SELECT customer_id, 'PAYMENT', NOW() - INTERVAL '1 day', 'Pagamento com atraso de 5 dias.'
FROM customers WHERE cpf = '12345678901'
ON CONFLICT DO NOTHING;

INSERT INTO interaction_events (customer_id, type, event_timestamp, description)
SELECT customer_id, 'PURCHASE', NOW() - INTERVAL '5 days', 'Upgrade para pacote com streaming.'
FROM customers WHERE cpf = '98765432100'
ON CONFLICT DO NOTHING;
