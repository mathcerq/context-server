import express from 'express';
import dotenv from 'dotenv';
import { randomUUID, randomBytes, createHash } from 'crypto';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { createMemoryModule } from './memory.js';
import { agenticLoop } from './tools/loop.js';
import { toolSchemas } from './tools/registry.js';
import { executeTool } from './tools/executor.js';
import { buildToolDrivenSystemPrompt } from './tools/prompt-builder.js';
import { validateSsrfUrl } from './lib/ssrf-validator.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4000);
const opsBaseUrl = process.env.OPS_BASE_URL || 'http://localhost:4100';
const resourceRegistryUrl = process.env.RESOURCE_REGISTRY_URL || 'http://localhost:4500';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('[FATAL] JWT_SECRET environment variable is required. Set it in your .env file.');
  process.exit(1);
}
const ACCESS_TOKEN_EXPIRY = '60m';

// Internal service URLs for inter-service communication
const INTERNAL_SERVICE_MAP = {
  context: `http://localhost:${Number(process.env.PORT || 4000)}`,
  bff: process.env.BFF_INTERNAL_BASE_URL || 'http://bff:5000',
  orchestrator: process.env.ORCH_INTERNAL_BASE_URL || 'http://orchestrator:4300',
  registry: process.env.REGISTRY_INTERNAL_BASE_URL || 'http://capability-registry:4200',
  journey: process.env.JOURNEY_INTERNAL_BASE_URL || 'http://journey-designer:4400',
  resource: process.env.RESOURCE_INTERNAL_BASE_URL || 'http://resource-registry:4500',
  uicomponents: process.env.UI_COMPONENTS_INTERNAL_BASE_URL || 'http://ui-component-registry:4800',
  opsmock: process.env.OPS_MOCK_INTERNAL_BASE_URL || 'http://ops-mock:4100',
};
const REFRESH_TOKEN_DAYS = 7;
const MAX_SESSIONS_PER_USER = 3;

// ─── Security helpers ─────────────────────────────────────────────────────────

/**
 * Returns error details only in non-production environments.
 * In production, returns empty object to prevent information leakage.
 *
 * NOTE: NODE_ENV must be set to 'production' in the Docker environment
 * (docker-compose.yml env block or .env file) for this protection to take effect.
 */
function safeError(error) {
  if (process.env.NODE_ENV === 'production') return {};
  return { error: error?.message || String(error) };
}

/**
 * Redacts sensitive fields from an object before logging.
 * Prevents PII (CPF, passwords, tokens, etc.) from appearing in server logs.
 */
const SENSITIVE_FIELDS = ['cpf', 'idOrCpf', 'password', 'token', 'secret', 'card', 'cvv', 'pin', 'cnpj'];
function redactSensitive(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const result = { ...obj };
  for (const key of Object.keys(result)) {
    if (SENSITIVE_FIELDS.some(f => key.toLowerCase().includes(f.toLowerCase()))) {
      result[key] = '[REDACTED]';
    } else if (typeof result[key] === 'object' && result[key] !== null && !Array.isArray(result[key])) {
      result[key] = redactSensitive(result[key]);
    }
  }
  return result;
}

// Database connection (optional — degrades gracefully if not configured)
const pool = process.env.DB_HOST
  ? new pg.Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME || 'buddy',
      user: process.env.DB_USER || 'buddy',
      password: process.env.DB_PASSWORD || ''
    })
  : null;

// Auto-create MCP tables on startup
if (pool) {
  pool.query(`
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
  `).then(() => {
    // Migrate: add mcp_apps columns used by INSERT/UPDATE but missing from CREATE TABLE
    return pool.query(`
      DO $$ BEGIN
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_prompt_template TEXT;
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS default_domain_code TEXT;
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS intent_confidence_threshold NUMERIC DEFAULT 0.4;
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS fallback_journey_code TEXT;
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS ui_theme TEXT DEFAULT 'default';
        ALTER TABLE mcp_apps ADD COLUMN IF NOT EXISTS app_version TEXT DEFAULT 'v2';
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;
    `);
  }).then(() => {
    // Migrate: add variables_json for scoped session/journey variables
    return pool.query(`
      DO $$ BEGIN
        ALTER TABLE mcp_sessions ADD COLUMN IF NOT EXISTS variables_json JSONB DEFAULT '{"session": {}, "journey": {}}';
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;
    `);
  }).then(() => {
    // API Keys table for external access to MCP Apps
    return pool.query(`
      CREATE TABLE IF NOT EXISTS api_keys (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        key_hash TEXT NOT NULL UNIQUE,
        key_prefix VARCHAR(12) NOT NULL,
        app_id UUID NOT NULL REFERENCES mcp_apps(id) ON DELETE CASCADE,
        name VARCHAR(200) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_used_at TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT true
      );
    `);
  }).then(() => {
    // Domains table — central domain registry
    return pool.query(`
      CREATE TABLE IF NOT EXISTS domains (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR(100) NOT NULL UNIQUE,
        label VARCHAR(200) NOT NULL,
        description TEXT DEFAULT '',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }).then(async () => {
    // Seed domains if empty
    const { rowCount } = await pool.query('SELECT 1 FROM domains LIMIT 1');
    if (!rowCount) {
      const seeds = [
        ['telecom', 'Telecom', 'Domínio de telecomunicações'],
        ['banking', 'Banking', 'Domínio bancário e financeiro'],
        ['insurance', 'Insurance', 'Domínio de seguros'],
        ['retail', 'Retail', 'Domínio de varejo'],
        ['healthcare', 'Healthcare', 'Domínio de saúde'],
      ];
      for (const [name, label, desc] of seeds) {
        await pool.query('INSERT INTO domains (name, label, description) VALUES ($1, $2, $3)', [name, label, desc]);
      }
      console.log('Domains: seeded 5 default domains');
    }
  }).then(() => pool.query(`
      CREATE TABLE IF NOT EXISTS branding (
        id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        eoiw_title VARCHAR(200) NOT NULL DEFAULT 'OIW - Agent Workspace',
        eoiw_logo_url VARCHAR(500) NOT NULL DEFAULT '/eng-logo.png',
        governance_title VARCHAR(200) NOT NULL DEFAULT 'Eng Context Server',
        governance_logo_url VARCHAR(500) NOT NULL DEFAULT '/eng-logo.png',
        header_color VARCHAR(20) NOT NULL DEFAULT '#10b981',
        header_border_color VARCHAR(20) NOT NULL DEFAULT '#059669',
        btn_gradient_from VARCHAR(20) NOT NULL DEFAULT '#6366f1',
        btn_gradient_to VARCHAR(20) NOT NULL DEFAULT '#818cf8',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO branding (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
    `)).then(() => pool.query(`
      ALTER TABLE assistants ADD COLUMN IF NOT EXISTS domain TEXT;
    `).catch(() => {})).then(() => pool.query(`
      ALTER TABLE branding ADD COLUMN IF NOT EXISTS btn_gradient_from VARCHAR(20) NOT NULL DEFAULT '#6366f1';
      ALTER TABLE branding ADD COLUMN IF NOT EXISTS btn_gradient_to VARCHAR(20) NOT NULL DEFAULT '#818cf8';
    `).catch(() => {})).catch(e => console.error('MCP tables auto-create:', e.message));
}

// Auto-create EOIW auth tables
if (pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS eoiw_users (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('CALL_CENTER_AGENT','SUPERVISOR','ADMIN')),
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS eoiw_sessions (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES eoiw_users(id) ON DELETE CASCADE,
      refresh_token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `).then(async () => {
    // Migrate: add unified auth columns (studio_role, app_profiles, tenant)
    await pool.query(`
      ALTER TABLE eoiw_users ADD COLUMN IF NOT EXISTS studio_role TEXT;
      ALTER TABLE eoiw_users ADD COLUMN IF NOT EXISTS app_profiles JSONB DEFAULT '{}';
      ALTER TABLE eoiw_users ADD COLUMN IF NOT EXISTS tenant TEXT DEFAULT 'default';
    `).catch(() => {});

    // Seed default users if table is empty
    const { rows } = await pool.query('SELECT COUNT(*) AS c FROM eoiw_users');
    const DISABLE_SEED = process.env.NODE_ENV === 'production' || process.env.DISABLE_SEED_USERS === 'true';
    if (Number(rows[0].c) === 0 && !DISABLE_SEED) {
      const allAppProfiles = JSON.stringify({
        'governance-insight': ['READ','WRITE','ADMIN'],
        'journey-designer-web': ['READ','WRITE','ADMIN'],
        'journey-designer-api': ['READ','WRITE','ADMIN'],
        'capability-registry': ['READ','WRITE','ADMIN'],
        'orchestrator': ['READ','WRITE','ADMIN'],
        'mcp-bff': ['READ','WRITE','ADMIN'],
        'context-server': ['READ','WRITE','ADMIN']
      });
      const readOnlyProfiles = JSON.stringify({
        'governance-insight': ['READ'],
        'journey-designer-web': ['READ'],
        'journey-designer-api': ['READ'],
        'capability-registry': ['READ'],
        'orchestrator': ['READ'],
        'mcp-bff': ['READ'],
        'context-server': ['READ']
      });
      const seeds = [
        { name: 'Agent Default', email: 'agent@eoiw.local', password: 'agent123', role: 'CALL_CENTER_AGENT', studio_role: 'operator', app_profiles: readOnlyProfiles },
        { name: 'Supervisor Default', email: 'supervisor@eoiw.local', password: 'super123', role: 'SUPERVISOR', studio_role: 'ops_lead', app_profiles: readOnlyProfiles },
        { name: 'Admin Default', email: 'admin@eoiw.local', password: 'admin123', role: 'ADMIN', studio_role: 'admin', app_profiles: allAppProfiles }
      ];
      for (const s of seeds) {
        const hash = await bcrypt.hash(s.password, 10);
        await pool.query(
          'INSERT INTO eoiw_users (name, email, password_hash, role, studio_role, app_profiles, tenant) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [s.name, s.email, hash, s.role, s.studio_role, s.app_profiles, 'default']
        );
      }
      console.log('EOIW: seeded 3 default users (with unified auth fields)');
    } else if (Number(rows[0].c) === 0 && DISABLE_SEED) {
      console.log('EOIW: seed users disabled (production mode or DISABLE_SEED_USERS=true)');
    } else {
      // Ensure existing admin user has studio_role if missing
      await pool.query(`
        UPDATE eoiw_users SET studio_role = 'admin',
          app_profiles = '{"governance-insight":["READ","WRITE","ADMIN"],"journey-designer-web":["READ","WRITE","ADMIN"],"journey-designer-api":["READ","WRITE","ADMIN"],"capability-registry":["READ","WRITE","ADMIN"],"orchestrator":["READ","WRITE","ADMIN"],"mcp-bff":["READ","WRITE","ADMIN"],"context-server":["READ","WRITE","ADMIN"]}'
        WHERE role = 'ADMIN' AND (studio_role IS NULL OR studio_role = '')
      `).catch(() => {});
    }
  }).catch(e => console.error('EOIW tables auto-create:', e.message));
}

// Auto-create EOIW session domain tables
if (pool) {
  pool.query(`
    CREATE TABLE IF NOT EXISTS eoiw_service_sessions (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      agent_id UUID NOT NULL REFERENCES eoiw_users(id),
      customer_id UUID,
      customer_name TEXT,
      channel TEXT NOT NULL CHECK (channel IN ('CALL','CHAT','WHATSAPP')) DEFAULT 'CALL',
      product_key TEXT,
      journey_code TEXT,
      journey_version TEXT,
      current_stage TEXT,
      status TEXT NOT NULL CHECK (status IN ('OPEN','ON_HOLD','CLOSED')) DEFAULT 'OPEN',
      sla_minutes INTEGER NOT NULL DEFAULT 15,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ,
      total_duration_seconds INTEGER DEFAULT 0,
      mcp_session_id UUID,
      mcp_app_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    -- Add MCP columns if table already exists
    DO $$ BEGIN
      ALTER TABLE eoiw_service_sessions ADD COLUMN IF NOT EXISTS mcp_session_id UUID;
      ALTER TABLE eoiw_service_sessions ADD COLUMN IF NOT EXISTS mcp_app_id UUID;
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;
    CREATE TABLE IF NOT EXISTS eoiw_session_messages (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      session_id UUID NOT NULL REFERENCES eoiw_service_sessions(id) ON DELETE CASCADE,
      sender TEXT NOT NULL CHECK (sender IN ('AGENT','CUSTOMER','SYSTEM')),
      content TEXT NOT NULL,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS eoiw_session_events (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      session_id UUID NOT NULL REFERENCES eoiw_service_sessions(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      payload JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `).then(async () => {
    // Seed demo sessions if empty
    const { rows } = await pool.query('SELECT COUNT(*) AS c FROM eoiw_service_sessions');
    if (Number(rows[0].c) === 0) {
      const agents = await pool.query('SELECT id, role FROM eoiw_users');
      const agentUser = agents.rows.find(u => u.role === 'CALL_CENTER_AGENT');
      const supUser = agents.rows.find(u => u.role === 'SUPERVISOR');
      if (!agentUser) return;

      const customers = await pool.query('SELECT customer_id, full_name, cpf FROM customers LIMIT 6');
      const custs = customers.rows;
      if (custs.length === 0) return;

      const sessions = [
        { agent: agentUser.id, cust: custs[0], channel: 'CALL', product: 'FIBRA_500', stage: 'diagnosis', status: 'OPEN', sla: 15, ago: 8 },
        { agent: agentUser.id, cust: custs[1], channel: 'CHAT', product: 'MOVEL_POS', stage: 'negotiation', status: 'OPEN', sla: 20, ago: 18 },
        { agent: agentUser.id, cust: custs[2], channel: 'WHATSAPP', product: 'FIBRA_200', stage: 'resolution', status: 'ON_HOLD', sla: 10, ago: 12 },
        { agent: supUser?.id || agentUser.id, cust: custs[3] || custs[0], channel: 'CALL', product: 'TV_PREMIUM', stage: 'closure', status: 'CLOSED', sla: 15, ago: 45 },
        { agent: agentUser.id, cust: custs[4] || custs[1], channel: 'CALL', product: 'COMBO_FULL', stage: 'identification', status: 'OPEN', sla: 15, ago: 2 },
        { agent: agentUser.id, cust: custs[5] || custs[2], channel: 'CHAT', product: 'FIBRA_500', stage: 'diagnosis', status: 'OPEN', sla: 10, ago: 9 }
      ];

      for (const s of sessions) {
        const startedAt = new Date(Date.now() - s.ago * 60 * 1000);
        const endedAt = s.status === 'CLOSED' ? new Date(startedAt.getTime() + 30 * 60 * 1000) : null;
        const duration = s.status === 'CLOSED' ? 1800 : 0;
        const { rows: inserted } = await pool.query(
          `INSERT INTO eoiw_service_sessions (agent_id, customer_id, customer_name, channel, product_key, current_stage, status, sla_minutes, started_at, ended_at, total_duration_seconds)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
          [s.agent, s.cust.customer_id, s.cust.full_name, s.channel, s.product, s.stage, s.status, s.sla, startedAt, endedAt, duration]
        );
        // Add a welcome message
        await pool.query(
          `INSERT INTO eoiw_session_messages (session_id, sender, content) VALUES ($1, 'SYSTEM', $2)`,
          [inserted[0].id, `Session started via ${s.channel} for product ${s.product}`]
        );
      }
      console.log('EOIW: seeded 6 demo sessions');
    }

    // Seed default EOIW MCP app if none exists
    const { rows: existingApp } = await pool.query("SELECT id FROM mcp_apps WHERE name = 'EOIW Agent Workspace' LIMIT 1");
    if (existingApp.length === 0) {
      await pool.query(
        `INSERT INTO mcp_apps (name, description, domain, product_key, llm_resource_key, system_prompt, config_json, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE')`,
        [
          'EOIW Agent Workspace',
          'MCP App for EOIW operational workspace — handles customer service journeys with AI-driven intent classification, capability execution, and dynamic UI rendering.',
          'telecom',
          'ALL',
          'gpt-4o-mini',
          'You are an AI assistant helping call center agents serve telecom customers. Classify customer intents, resolve journeys, execute capabilities, and provide clear summaries in Brazilian Portuguese.',
          JSON.stringify({ intent_confidence_threshold: 0.6, fallback_journey_code: 'general-support', default_domain_code: 'telecom' })
        ]
      );
      console.log('EOIW: seeded default MCP app');
    }
  }).catch(e => console.error('EOIW session tables auto-create:', e.message));
}

// Initialize Memory Layer
const memory = pool ? createMemoryModule(pool) : null;
if (memory) memory.ensureTables();

// ─── Security headers ────────────────────────────────────────────────
app.use(helmet());

// ─── CORS origin allowlist ───────────────────────────────────────────
// ALLOWED_ORIGINS: comma-separated list of browser origins, e.g. "http://localhost:3100,http://localhost:3200"
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no Origin header (server-to-server, curl, health checks)
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
}));

// ─── Body size limit (default 100KB) ─────────────────────────────────
app.use(express.json({ limit: '100kb' }));

// ─── Rate limiting ───────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 60 * 1000,        // 1 minute
  limit: 5,                    // max 5 per window
  standardHeaders: 'draft-7',  // RateLimit-* headers
  legacyHeaders: false,
  message: { message: 'Too many login attempts, please try again in 1 minute' },
});

const llmLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Rate limit exceeded for message endpoint' },
});

const crudLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Rate limit exceeded' },
});

// ─── Global JWT authentication ────────────────────────────────────────
const PUBLIC_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/health',
  '/api/branding',
]);

const SKIP_JWT_PREFIXES = [
  '/api/v2/mcp-apps/',   // API-key authenticated endpoints (handle their own auth)
  '/api/crm/',           // Internal proxy to ops-mock (called by capability-registry)
  '/api/billing/',
  '/api/customers/',
  '/api/contacts/',
  '/api/recovery/',
  '/api/fiber/',
];

function requireJwt(req, res, next) {
  if (PUBLIC_PATHS.has(req.path)) return next();
  if (SKIP_JWT_PREFIXES.some(p => req.path.startsWith(p))) return next();

  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    return res.status(401).json({ message: 'Invalid token' });
  }

  next();
}

app.use(requireJwt);
app.use('/api/', crudLimiter);

// ─── Proxy external service paths to ops-mock ────────────────────────────
// The capability-registry calls http://backend:4000/api/crm/... etc.
// Backend forwards these to ops-mock which implements the mock endpoints.
const EXTERNAL_PREFIXES = ['/api/crm/', '/api/billing/', '/api/customers/', '/api/contacts/', '/api/recovery/', '/api/fiber/'];
app.use(EXTERNAL_PREFIXES, async (req, res) => {
  const target = `${INTERNAL_SERVICE_MAP.opsmock}${req.originalUrl}`;
  try {
    const opts = { method: req.method, headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000) };
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body) opts.body = JSON.stringify(req.body);
    const upstream = await fetch(target, opts);
    const data = await upstream.text();
    res.status(upstream.status).set('Content-Type', upstream.headers.get('content-type') || 'application/json').send(data);
  } catch (err) {
    console.error(`[proxy→ops-mock] ${req.method} ${target} failed:`, err.message);
    res.status(502).json({ message: 'Downstream service unavailable', error: err.message });
  }
});

async function fetchJson(path) {
  const response = await fetch(`${opsBaseUrl}${path}`);
  const body = await response.json();
  return { status: response.status, body };
}

async function fetchOperationalData(cpf) {
  const [crm, ticketing, billing, sales, analytics] = await Promise.all([
    fetchJson(`/crm/customers/${cpf}`),
    fetchJson(`/ticketing/customers/${cpf}/tickets`),
    fetchJson(`/billing/customers/${cpf}/invoices`),
    fetchJson(`/sales/customers/${cpf}/offers`),
    fetchJson(`/analytics/customers/${cpf}/events`)
  ]);

  if (crm.status !== 200) {
    return { notFound: true };
  }

  return {
    notFound: false,
    customer: crm.body,
    tickets: ticketing.status === 200 ? ticketing.body.tickets : [],
    invoices: billing.status === 200 ? billing.body.invoices : [],
    offers: sales.status === 200 ? sales.body.offers : [],
    events: analytics.status === 200 ? analytics.body.events : []
  };
}

function calculateRisk(data) {
  const openTickets = data.tickets.filter((ticket) => ticket.status === 'OPEN').length;
  const avgDelay = data.invoices.length
    ? data.invoices.reduce((acc, invoice) => acc + Number(invoice.delayDays || 0), 0) / data.invoices.length
    : 0;
  const hasNegativeFeedback = data.events.some((event) => event.type === 'NEGATIVE_FEEDBACK');

  let score = 0.2;
  score += Math.min(0.3, openTickets * 0.12);
  score += Math.min(0.3, avgDelay * 0.04);
  if (hasNegativeFeedback) score += 0.2;

  const churnScore = Number(Math.min(0.99, score).toFixed(2));
  let riskLevel = 'LOW';
  if (churnScore >= 0.7) riskLevel = 'HIGH';
  else if (churnScore >= 0.4) riskLevel = 'MEDIUM';

  return { churnScore, riskLevel };
}

function buildTimeline(data) {
  const ticketEvents = data.tickets.map((ticket) => ({
    eventId: ticket.ticketId,
    type: 'TICKET',
    timestamp: ticket.openedAt,
    description: `${ticket.status}: ${ticket.description}`
  }));

  const paymentEvents = data.invoices.map((invoice) => ({
    eventId: invoice.invoiceId,
    type: 'PAYMENT',
    timestamp: `${invoice.dueDate}T00:00:00Z`,
    description: `${invoice.status} - atraso ${invoice.delayDays} dias`
  }));

  const salesEvents = data.offers.map((offer) => ({
    eventId: offer.offerId,
    type: 'PURCHASE',
    timestamp: new Date().toISOString(),
    description: `Oferta sugerida: ${offer.name} (${offer.category})`
  }));

  const analyticsEvents = data.events.map((event) => ({
    eventId: event.eventId,
    type: 'CALL',
    timestamp: event.timestamp,
    description: `Evento digital: ${event.type}`
  }));

  return [...ticketEvents, ...paymentEvents, ...salesEvents, ...analyticsEvents]
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 20);
}

function buildAlerts(riskLevel, data) {
  const alerts = [];

  if (riskLevel === 'HIGH') {
    alerts.push({ type: 'CHURN_RISK', severity: 'HIGH', message: 'Cliente com alto risco de churn.' });
  }

  const openTickets = data.tickets.filter((ticket) => ticket.status === 'OPEN').length;
  if (openTickets > 0) {
    alerts.push({ type: 'OPEN_TICKETS', severity: 'MEDIUM', message: `${openTickets} chamado(s) em aberto.` });
  }

  const delayedInvoices = data.invoices.filter((invoice) => Number(invoice.delayDays || 0) > 0).length;
  if (delayedInvoices > 0) {
    alerts.push({ type: 'PAYMENT_DELAY', severity: 'MEDIUM', message: 'Historico de atraso em pagamento.' });
  }

  return alerts;
}

function buildRecommendedActions(riskLevel, lifecycleStage, data) {
  const actions = [];

  if (riskLevel === 'HIGH') {
    actions.push('Acionar fluxo de retencao com beneficio temporario.');
    actions.push('Priorizar tratativa tecnica para reduzir friccao do cliente.');
  }

  const bestOffer = data.offers.sort((a, b) => b.score - a.score)[0];
  if (bestOffer && bestOffer.score > 0.7) {
    actions.push(`Oferecer: ${bestOffer.name}.`);
  }

  if (lifecycleStage === 'MATURE' && actions.length < 2) {
    actions.push('Reforcar programa de fidelidade e beneficios de permanencia.');
  }

  if (actions.length === 0) {
    actions.push('Realizar acompanhamento proativo para manter satisfacao do cliente.');
  }

  return actions;
}

function buildSnapshot(data) {
  const { churnScore, riskLevel } = calculateRisk(data);
  const lifecycleStage = data.customer.products[0]?.lifecycleStage || 'UNKNOWN';
  const timeline = buildTimeline(data);
  const alerts = buildAlerts(riskLevel, data);
  const recommendedActions = buildRecommendedActions(riskLevel, lifecycleStage, data);

  return {
    snapshotId: randomUUID(),
    customerId: data.customer.customerId,
    generatedAt: new Date().toISOString(),
    summary: `${data.customer.fullName} (${data.customer.segment}) com risco ${riskLevel} e lifecycle ${lifecycleStage}.`,
    alerts,
    recommendedActions,
    customer: {
      customerId: data.customer.customerId,
      cpf: data.customer.cpf,
      fullName: data.customer.fullName,
      segment: data.customer.segment,
      lifetimeValue: Number(data.customer.lifetimeValue),
      churnScore,
      riskLevel
    },
    products: data.customer.products,
    timeline
  };
}

app.get('/health', async (_, res) => {
  try {
    const health = await fetchJson('/health');
    if (health.status !== 200) {
      return res.status(500).json({ status: 'error', service: 'backend', dependency: 'ops-mock' });
    }
    return res.json({ status: 'ok', service: 'backend' });
  } catch {
    return res.status(500).json({ status: 'error', service: 'backend', dependency: 'ops-mock' });
  }
});

app.get('/api/customers/:cpf/context', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });
    return res.json(buildSnapshot(data));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to build context snapshot', ...safeError(error) });
  }
});

// Alias para compatibilidade com orchestrator PRD (id = cpf)
app.get('/context/:id', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.id);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });
    return res.json(buildSnapshot(data));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to build context snapshot', ...safeError(error) });
  }
});

app.get('/api/customers/:cpf/lifecycle', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });

    const lifecycleStage = data.customer.products[0]?.lifecycleStage || 'UNKNOWN';
    return res.json({ cpf: req.params.cpf, lifecycleStage });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get lifecycle stage', ...safeError(error) });
  }
});

app.get('/api/customers/:cpf/risk', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });

    const risk = calculateRisk(data);
    return res.json({ cpf: req.params.cpf, riskScore: risk.churnScore, riskLevel: risk.riskLevel });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get risk score', ...safeError(error) });
  }
});

app.get('/api/customers/:cpf/next-best-action', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });

    const risk = calculateRisk(data);
    const lifecycleStage = data.customer.products[0]?.lifecycleStage || 'UNKNOWN';
    const actions = buildRecommendedActions(risk.riskLevel, lifecycleStage, data);
    return res.json({ cpf: req.params.cpf, recommendedActions: actions });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get recommendations', ...safeError(error) });
  }
});

// ─── Customer CRUD (PostgreSQL) ───────────────────────────────────────────────

function ensureDb(res) {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  return null;
}

// Resolve a customerId param that may be a UUID or a CPF into a UUID
async function resolveCustomerId(param) {
  const isUuid = param.includes('-') && param.length === 36;
  if (isUuid) return param;
  const result = await pool.query('SELECT customer_id FROM customers WHERE cpf = $1', [param]);
  return result.rowCount ? result.rows[0].customer_id : null;
}

// List customers (with pagination & search)
app.get('/api/customers', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { q, limit = '50', offset = '0' } = req.query;
    const values = [];
    let where = '';
    if (q) {
      values.push(`%${q}%`);
      where = `WHERE full_name ILIKE $1 OR cpf LIKE $1`;
    }
    const countResult = await pool.query(`SELECT COUNT(*) FROM customers ${where}`, values);
    const total = Number(countResult.rows[0].count);

    values.push(Number(limit), Number(offset));
    const dataResult = await pool.query(
      `SELECT * FROM customers ${where} ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );

    return res.json({ items: dataResult.rows, total, limit: Number(limit), offset: Number(offset) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list customers', ...safeError(error) });
  }
});

// Get customer by ID or CPF
app.get('/api/customers/:idOrCpf', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const param = req.params.idOrCpf;
    // If it looks like a UUID, search by customer_id; otherwise by CPF
    const isUuid = param.includes('-') && param.length === 36;
    const result = isUuid
      ? await pool.query('SELECT * FROM customers WHERE customer_id = $1', [param])
      : await pool.query('SELECT * FROM customers WHERE cpf = $1', [param]);

    if (!result.rowCount) return res.status(404).json({ message: 'Customer not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get customer', ...safeError(error) });
  }
});

// Create customer
app.post('/api/customers', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const {
      cpf, fullName, birthDate, gender, maritalStatus, segment = 'STANDARD',
      lifetimeValue = 0, churnScore = 0, riskLevel = 'LOW',
      addressCep, addressState, addressCity, addressStreet, addressNumber, addressComplement
    } = req.body;

    if (!cpf || !fullName) {
      return res.status(400).json({ message: 'Missing required fields: cpf, fullName' });
    }

    const result = await pool.query(
      `INSERT INTO customers
        (cpf, full_name, birth_date, gender, marital_status, segment,
         lifetime_value, churn_score, risk_level,
         address_cep, address_state, address_city, address_street, address_number, address_complement)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [cpf, fullName, birthDate || null, gender || null, maritalStatus || null, segment,
       lifetimeValue, churnScore, riskLevel,
       addressCep || null, addressState || null, addressCity || null, addressStreet || null, addressNumber || null, addressComplement || null]
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'CPF already exists' });
    return res.status(500).json({ message: 'Unable to create customer', ...safeError(error) });
  }
});

// Update customer
app.put('/api/customers/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query('SELECT * FROM customers WHERE customer_id = $1', [req.params.id]);
    if (!current.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE customers SET
        full_name = $2, birth_date = $3, gender = $4, marital_status = $5, segment = $6,
        lifetime_value = $7, churn_score = $8, risk_level = $9,
        address_cep = $10, address_state = $11, address_city = $12, address_street = $13,
        address_number = $14, address_complement = $15, updated_at = NOW()
       WHERE customer_id = $1 RETURNING *`,
      [req.params.id,
       b.fullName ?? c.full_name, b.birthDate ?? c.birth_date, b.gender ?? c.gender,
       b.maritalStatus ?? c.marital_status, b.segment ?? c.segment,
       b.lifetimeValue ?? c.lifetime_value, b.churnScore ?? c.churn_score, b.riskLevel ?? c.risk_level,
       b.addressCep ?? c.address_cep, b.addressState ?? c.address_state, b.addressCity ?? c.address_city,
       b.addressStreet ?? c.address_street, b.addressNumber ?? c.address_number, b.addressComplement ?? c.address_complement]
    );

    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update customer', ...safeError(error) });
  }
});

// Delete customer
app.delete('/api/customers/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('DELETE FROM customers WHERE customer_id = $1 RETURNING customer_id', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ message: 'Customer not found' });
    return res.json({ message: 'Customer deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete customer', ...safeError(error) });
  }
});

// ─── CRM: Customer Phones ──────────────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/phones', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const result = await pool.query(
      'SELECT * FROM customer_phones WHERE customer_id = $1 ORDER BY created_at', [customerId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list phones', ...safeError(error) });
  }
});

app.post('/api/crm/customers/:customerId/phones', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { phoneNumber, label = 'PRINCIPAL' } = req.body;
    if (!phoneNumber) return res.status(400).json({ message: 'phoneNumber is required' });
    const result = await pool.query(
      'INSERT INTO customer_phones (customer_id, phone_number, label) VALUES ($1,$2,$3) RETURNING *',
      [req.params.customerId, phoneNumber, label]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to add phone', ...safeError(error) });
  }
});

app.delete('/api/crm/customers/:customerId/phones/:phoneId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'DELETE FROM customer_phones WHERE phone_id = $1 AND customer_id = $2 RETURNING phone_id',
      [req.params.phoneId, req.params.customerId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Phone not found' });
    return res.json({ message: 'Phone deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete phone', ...safeError(error) });
  }
});

// ─── CRM: Customer Products ────────────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/products', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const result = await pool.query(
      'SELECT * FROM product_instances WHERE customer_id = $1 ORDER BY contract_date DESC', [customerId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list products', ...safeError(error) });
  }
});

app.post('/api/crm/customers/:customerId/products', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { productName, status = 'ACTIVE', contractNumber, contractDate, monthlyValue, journeyStage = 'ONBOARDING', lifecycleStage = 'NEW' } = req.body;
    if (!productName || !contractDate || monthlyValue == null) {
      return res.status(400).json({ message: 'productName, contractDate and monthlyValue are required' });
    }
    const result = await pool.query(
      `INSERT INTO product_instances (customer_id, product_name, status, contract_number, contract_date, monthly_value, journey_stage, lifecycle_stage)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.params.customerId, productName, status, contractNumber || null, contractDate, monthlyValue, journeyStage, lifecycleStage]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to add product', ...safeError(error) });
  }
});

app.put('/api/crm/customers/:customerId/products/:productId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query(
      'SELECT * FROM product_instances WHERE product_id = $1 AND customer_id = $2',
      [req.params.productId, req.params.customerId]
    );
    if (!current.rowCount) return res.status(404).json({ message: 'Product not found' });
    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE product_instances SET product_name=$2, status=$3, contract_number=$4, contract_date=$5, monthly_value=$6, journey_stage=$7, lifecycle_stage=$8
       WHERE product_id=$1 RETURNING *`,
      [req.params.productId,
       b.productName ?? c.product_name, b.status ?? c.status, b.contractNumber !== undefined ? b.contractNumber : c.contract_number,
       b.contractDate ?? c.contract_date, b.monthlyValue ?? c.monthly_value, b.journeyStage ?? c.journey_stage, b.lifecycleStage ?? c.lifecycle_stage]
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update product', ...safeError(error) });
  }
});

app.delete('/api/crm/customers/:customerId/products/:productId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'DELETE FROM product_instances WHERE product_id = $1 AND customer_id = $2 RETURNING product_id',
      [req.params.productId, req.params.customerId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Product not found' });
    return res.json({ message: 'Product deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete product', ...safeError(error) });
  }
});

// ─── CRM: Tickets (Chamados) ───────────────────────────────────────────────────

// List tickets for a customer (filter by type, product, status)
app.get('/api/crm/customers/:customerId/tickets', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const { type, productId, status, limit = '50', offset = '0' } = req.query;
    const values = [customerId];
    const conditions = ['t.customer_id = $1'];
    if (type) { values.push(type); conditions.push(`t.type = $${values.length}`); }
    if (productId) { values.push(productId); conditions.push(`t.product_id = $${values.length}`); }
    if (status) { values.push(status); conditions.push(`t.status = $${values.length}`); }

    const where = conditions.join(' AND ');
    const countResult = await pool.query(`SELECT COUNT(*) FROM tickets t WHERE ${where}`, values);

    values.push(Number(limit), Number(offset));
    const result = await pool.query(
      `SELECT t.*, p.product_name,
        (SELECT COUNT(*) FROM ticket_comments tc WHERE tc.ticket_id = t.ticket_id) AS comment_count
       FROM tickets t
       LEFT JOIN product_instances p ON p.product_id = t.product_id
       WHERE ${where}
       ORDER BY t.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );

    return res.json({ items: result.rows, total: Number(countResult.rows[0].count) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list tickets', ...safeError(error) });
  }
});

// Get ticket detail with comments
app.get('/api/crm/tickets/:ticketId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const ticketResult = await pool.query(
      `SELECT t.*, p.product_name, c.full_name AS customer_name, c.cpf
       FROM tickets t
       LEFT JOIN product_instances p ON p.product_id = t.product_id
       JOIN customers c ON c.customer_id = t.customer_id
       WHERE t.ticket_id = $1`,
      [req.params.ticketId]
    );
    if (!ticketResult.rowCount) return res.status(404).json({ message: 'Ticket not found' });

    const commentsResult = await pool.query(
      'SELECT * FROM ticket_comments WHERE ticket_id = $1 ORDER BY created_at ASC',
      [req.params.ticketId]
    );

    return res.json({ ...ticketResult.rows[0], comments: commentsResult.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get ticket', ...safeError(error) });
  }
});

// Create ticket
app.post('/api/crm/customers/:customerId/tickets', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { productId, phoneNumber, type, subject, description } = req.body;
    if (!type || !subject) return res.status(400).json({ message: 'type and subject are required' });
    const result = await pool.query(
      `INSERT INTO tickets (customer_id, product_id, phone_number, type, status, subject, description)
       VALUES ($1,$2,$3,$4,'ABERTO',$5,$6) RETURNING *`,
      [req.params.customerId, productId || null, phoneNumber || null, type, subject, description || null]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create ticket', ...safeError(error) });
  }
});

// Update ticket (status, subject, etc.)
app.put('/api/crm/tickets/:ticketId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query('SELECT * FROM tickets WHERE ticket_id = $1', [req.params.ticketId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Ticket not found' });
    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE tickets SET status=$2, subject=$3, description=$4, phone_number=$5, product_id=$6, type=$7, updated_at=NOW()
       WHERE ticket_id=$1 RETURNING *`,
      [req.params.ticketId,
       b.status ?? c.status, b.subject ?? c.subject, b.description ?? c.description,
       b.phoneNumber ?? c.phone_number, b.productId !== undefined ? b.productId : c.product_id, b.type ?? c.type]
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update ticket', ...safeError(error) });
  }
});

// ─── CRM: Ticket Comments ──────────────────────────────────────────────────────

app.get('/api/crm/tickets/:ticketId/comments', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'SELECT * FROM ticket_comments WHERE ticket_id = $1 ORDER BY created_at ASC',
      [req.params.ticketId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list comments', ...safeError(error) });
  }
});

app.post('/api/crm/tickets/:ticketId/comments', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { author, content } = req.body;
    if (!author || !content) return res.status(400).json({ message: 'author and content are required' });
    const result = await pool.query(
      'INSERT INTO ticket_comments (ticket_id, author, content) VALUES ($1,$2,$3) RETURNING *',
      [req.params.ticketId, author, content]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to add comment', ...safeError(error) });
  }
});

// ─── Contacts ──────────────────────────────────────────────────────────────────

// List contacts for a customer
app.get('/api/contacts/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const { channel, direction, status, limit = '50', offset = '0' } = req.query;
    const values = [customerId];
    const conditions = ['customer_id = $1'];
    if (channel) { values.push(channel); conditions.push(`channel = $${values.length}`); }
    if (direction) { values.push(direction); conditions.push(`direction = $${values.length}`); }
    if (status) { values.push(status); conditions.push(`status = $${values.length}`); }

    const where = conditions.join(' AND ');
    const countResult = await pool.query(`SELECT COUNT(*) FROM contacts WHERE ${where}`, values);

    values.push(Number(limit), Number(offset));
    const result = await pool.query(
      `SELECT * FROM contacts WHERE ${where} ORDER BY start_time DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );

    return res.json({ items: result.rows, total: Number(countResult.rows[0].count) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list contacts', ...safeError(error) });
  }
});

// Get single contact
app.get('/api/contacts/:contactId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      `SELECT ct.*, c.full_name AS customer_name, c.cpf
       FROM contacts ct JOIN customers c ON c.customer_id = ct.customer_id
       WHERE ct.contact_id = $1`,
      [req.params.contactId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Contact not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get contact', ...safeError(error) });
  }
});

// Create contact
app.post('/api/contacts/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { startTime, endTime, channel, direction, status, notes } = req.body;
    if (!startTime || !endTime || !channel || !direction || !status) {
      return res.status(400).json({ message: 'startTime, endTime, channel, direction and status are required' });
    }
    const result = await pool.query(
      `INSERT INTO contacts (customer_id, start_time, end_time, channel, direction, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.params.customerId, startTime, endTime, channel, direction, status, notes || null]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create contact', ...safeError(error) });
  }
});

// Update contact
app.put('/api/contacts/:contactId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query('SELECT * FROM contacts WHERE contact_id = $1', [req.params.contactId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Contact not found' });
    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE contacts SET start_time=$2, end_time=$3, channel=$4, direction=$5, status=$6, notes=$7
       WHERE contact_id=$1 RETURNING *`,
      [req.params.contactId,
       b.startTime ?? c.start_time, b.endTime ?? c.end_time, b.channel ?? c.channel,
       b.direction ?? c.direction, b.status ?? c.status, b.notes !== undefined ? b.notes : c.notes]
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update contact', ...safeError(error) });
  }
});

// Delete contact
app.delete('/api/contacts/:contactId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('DELETE FROM contacts WHERE contact_id = $1 RETURNING contact_id', [req.params.contactId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Contact not found' });
    return res.json({ message: 'Contact deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete contact', ...safeError(error) });
  }
});

// ─── Billing: Invoices ─────────────────────────────────────────────────────────

// List invoices for a customer
app.get('/api/billing/customers/:customerId/invoices', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const { status, year, limit = '50', offset = '0' } = req.query;
    const values = [customerId];
    const conditions = ['i.customer_id = $1'];
    if (status) { values.push(status); conditions.push(`i.status = $${values.length}`); }
    if (year) { values.push(Number(year)); conditions.push(`i.reference_year = $${values.length}`); }

    const where = conditions.join(' AND ');
    const countResult = await pool.query(`SELECT COUNT(*) FROM invoices i WHERE ${where}`, values);

    values.push(Number(limit), Number(offset));
    const result = await pool.query(
      `SELECT i.*,
        (SELECT json_agg(json_build_object('item_id', ii.item_id, 'product_id', ii.product_id, 'product_name', ii.product_name, 'amount', ii.amount))
         FROM invoice_items ii WHERE ii.invoice_id = i.invoice_id) AS items
       FROM invoices i
       WHERE ${where}
       ORDER BY i.reference_year DESC, i.reference_month DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );

    return res.json({ items: result.rows, total: Number(countResult.rows[0].count) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list invoices', ...safeError(error) });
  }
});

// Get single invoice with items
app.get('/api/billing/invoices/:invoiceId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const invResult = await pool.query(
      `SELECT i.*, c.full_name AS customer_name, c.cpf
       FROM invoices i JOIN customers c ON c.customer_id = i.customer_id
       WHERE i.invoice_id = $1`,
      [req.params.invoiceId]
    );
    if (!invResult.rowCount) return res.status(404).json({ message: 'Invoice not found' });

    const itemsResult = await pool.query(
      'SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY product_name',
      [req.params.invoiceId]
    );

    return res.json({ ...invResult.rows[0], items: itemsResult.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get invoice', ...safeError(error) });
  }
});

// Create invoice
app.post('/api/billing/customers/:customerId/invoices', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { contractNumber, referenceYear, referenceMonth, issueDate, dueDate, graceLimitDate, status = 'PENDENTE', items = [] } = req.body;
    if (!referenceYear || !referenceMonth || !issueDate || !dueDate || !graceLimitDate) {
      return res.status(400).json({ message: 'referenceYear, referenceMonth, issueDate, dueDate, graceLimitDate are required' });
    }
    const totalAmount = items.reduce((sum, it) => sum + Number(it.amount || 0), 0);

    const invResult = await pool.query(
      `INSERT INTO invoices (customer_id, contract_number, reference_year, reference_month, issue_date, due_date, grace_limit_date, total_amount, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.params.customerId, contractNumber || null, referenceYear, referenceMonth, issueDate, dueDate, graceLimitDate, totalAmount, status]
    );
    const invoice = invResult.rows[0];

    for (const it of items) {
      await pool.query(
        'INSERT INTO invoice_items (invoice_id, product_id, product_name, amount) VALUES ($1,$2,$3,$4)',
        [invoice.invoice_id, it.productId || null, it.productName, Number(it.amount)]
      );
    }

    return res.status(201).json(invoice);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'Invoice for this month already exists' });
    return res.status(500).json({ message: 'Unable to create invoice', ...safeError(error) });
  }
});

// Update invoice status
app.put('/api/billing/invoices/:invoiceId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query('SELECT * FROM invoices WHERE invoice_id = $1', [req.params.invoiceId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Invoice not found' });
    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE invoices SET status=$2, due_date=$3, grace_limit_date=$4
       WHERE invoice_id=$1 RETURNING *`,
      [req.params.invoiceId, b.status ?? c.status, b.dueDate ?? c.due_date, b.graceLimitDate ?? c.grace_limit_date]
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update invoice', ...safeError(error) });
  }
});

// Add item to invoice
app.post('/api/billing/invoices/:invoiceId/items', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { productId, productName, amount } = req.body;
    if (!productName || amount == null) return res.status(400).json({ message: 'productName and amount are required' });
    const result = await pool.query(
      'INSERT INTO invoice_items (invoice_id, product_id, product_name, amount) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.params.invoiceId, productId || null, productName, Number(amount)]
    );
    // Update total
    await pool.query(
      'UPDATE invoices SET total_amount = (SELECT COALESCE(SUM(amount),0) FROM invoice_items WHERE invoice_id = $1) WHERE invoice_id = $1',
      [req.params.invoiceId]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to add item', ...safeError(error) });
  }
});

// Delete item from invoice
app.delete('/api/billing/invoices/:invoiceId/items/:itemId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'DELETE FROM invoice_items WHERE item_id = $1 AND invoice_id = $2 RETURNING item_id',
      [req.params.itemId, req.params.invoiceId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Item not found' });
    // Update total
    await pool.query(
      'UPDATE invoices SET total_amount = (SELECT COALESCE(SUM(amount),0) FROM invoice_items WHERE invoice_id = $1) WHERE invoice_id = $1',
      [req.params.invoiceId]
    );
    return res.json({ message: 'Item deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete item', ...safeError(error) });
  }
});

// Billing summary for a customer
app.get('/api/billing/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const custResult = await pool.query('SELECT customer_id, full_name, cpf FROM customers WHERE customer_id = $1', [customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const invoicesResult = await pool.query(
      `SELECT i.*,
        (SELECT json_agg(json_build_object('item_id', ii.item_id, 'product_name', ii.product_name, 'amount', ii.amount))
         FROM invoice_items ii WHERE ii.invoice_id = i.invoice_id) AS items
       FROM invoices i WHERE i.customer_id = $1
       ORDER BY i.reference_year DESC, i.reference_month DESC`,
      [customerId]
    );

    const rows = invoicesResult.rows;
    return res.json({
      customer: custResult.rows[0],
      invoices: rows,
      stats: {
        totalInvoices: rows.length,
        paid: rows.filter(r => r.status === 'PAGA').length,
        pending: rows.filter(r => r.status === 'PENDENTE').length,
        overdue: rows.filter(r => r.status === 'ATRASADA').length,
        totalBilled: rows.reduce((s, r) => s + Number(r.total_amount), 0),
        totalPaid: rows.filter(r => r.status === 'PAGA').reduce((s, r) => s + Number(r.total_amount), 0)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get billing summary', ...safeError(error) });
  }
});

// ─── Fiber Availability (Disponibilidade de Fibra) ─────────────────────────────

app.get('/api/fiber/availability', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { q, limit = '50', offset = '0' } = req.query;
    const values = [];
    let where = '';
    if (q) {
      values.push(`${q}%`);
      where = `WHERE cep LIKE $1`;
    }
    const countResult = await pool.query(`SELECT COUNT(*) FROM fiber_availability ${where}`, values);
    const total = Number(countResult.rows[0].count);
    values.push(Number(limit), Number(offset));
    const dataResult = await pool.query(
      `SELECT * FROM fiber_availability ${where} ORDER BY cep ASC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );
    return res.json({ items: dataResult.rows, total, limit: Number(limit), offset: Number(offset) });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list fiber availability', ...safeError(error) });
  }
});

app.get('/api/fiber/availability/:cep', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const cep = req.params.cep;
    const result = await pool.query('SELECT * FROM fiber_availability WHERE cep = $1', [cep]);
    if (!result.rowCount) {
      return res.json({ cep, availability: 'INDISPONIVEL', available: false });
    }
    const row = result.rows[0];
    return res.json({ cep: row.cep, availability: row.availability, available: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to check fiber availability', ...safeError(error) });
  }
});

// ─── Credit Recovery (Recuperação de Crédito) ──────────────────────────────────

// List recovery entries for a customer
app.get('/api/recovery/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const { status } = req.query;
    const values = [customerId];
    let where = 'cr.customer_id = $1';
    if (status) { values.push(status); where += ` AND cr.status = $${values.length}`; }

    const result = await pool.query(
      `SELECT cr.*,
        (SELECT json_agg(json_build_object('id', p.id, 'product_name', p.product_name, 'monthly_value', p.monthly_value))
         FROM credit_recovery_products p WHERE p.recovery_id = cr.recovery_id) AS products,
        (SELECT json_agg(json_build_object('installment_id', i.installment_id, 'due_date', i.due_date, 'amount', i.amount, 'status', i.status) ORDER BY i.due_date)
         FROM credit_recovery_installments i WHERE i.recovery_id = cr.recovery_id) AS installments
       FROM credit_recovery cr WHERE ${where}
       ORDER BY cr.inclusion_date DESC`,
      values
    );

    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list recovery entries', ...safeError(error) });
  }
});

// Get single recovery entry with products and installments
app.get('/api/recovery/:recoveryId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const recResult = await pool.query(
      `SELECT cr.*, c.full_name AS customer_name, c.cpf
       FROM credit_recovery cr JOIN customers c ON c.customer_id = cr.customer_id
       WHERE cr.recovery_id = $1`,
      [req.params.recoveryId]
    );
    if (!recResult.rowCount) return res.status(404).json({ message: 'Recovery entry not found' });

    const [products, installments] = await Promise.all([
      pool.query('SELECT * FROM credit_recovery_products WHERE recovery_id = $1', [req.params.recoveryId]),
      pool.query('SELECT * FROM credit_recovery_installments WHERE recovery_id = $1 ORDER BY due_date', [req.params.recoveryId])
    ]);

    return res.json({ ...recResult.rows[0], products: products.rows, installments: installments.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get recovery entry', ...safeError(error) });
  }
});

// Create recovery entry
app.post('/api/recovery/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { contractNumber, inclusionDate, status = 'ATIVO', notes, products = [], installments = [] } = req.body;
    if (!contractNumber || !inclusionDate) {
      return res.status(400).json({ message: 'contractNumber and inclusionDate are required' });
    }

    const recResult = await pool.query(
      `INSERT INTO credit_recovery (customer_id, contract_number, inclusion_date, status, notes)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.customerId, contractNumber, inclusionDate, status, notes || null]
    );
    const recovery = recResult.rows[0];

    for (const p of products) {
      await pool.query(
        'INSERT INTO credit_recovery_products (recovery_id, product_id, product_name, monthly_value) VALUES ($1,$2,$3,$4)',
        [recovery.recovery_id, p.productId || null, p.productName, Number(p.monthlyValue)]
      );
    }

    for (const inst of installments) {
      await pool.query(
        'INSERT INTO credit_recovery_installments (recovery_id, due_date, amount, status) VALUES ($1,$2,$3,$4)',
        [recovery.recovery_id, inst.dueDate, Number(inst.amount), inst.status || 'VENCIDA']
      );
    }

    return res.status(201).json(recovery);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create recovery entry', ...safeError(error) });
  }
});

// Update recovery entry status
app.put('/api/recovery/:recoveryId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const current = await pool.query('SELECT * FROM credit_recovery WHERE recovery_id = $1', [req.params.recoveryId]);
    if (!current.rowCount) return res.status(404).json({ message: 'Recovery entry not found' });
    const c = current.rows[0];
    const b = req.body;
    const result = await pool.query(
      `UPDATE credit_recovery SET status=$2, notes=$3, updated_at=NOW()
       WHERE recovery_id=$1 RETURNING *`,
      [req.params.recoveryId, b.status ?? c.status, b.notes !== undefined ? b.notes : c.notes]
    );
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update recovery entry', ...safeError(error) });
  }
});

// Add installment to recovery
app.post('/api/recovery/:recoveryId/installments', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { dueDate, amount, status = 'VENCIDA' } = req.body;
    if (!dueDate || amount == null) return res.status(400).json({ message: 'dueDate and amount are required' });
    const result = await pool.query(
      'INSERT INTO credit_recovery_installments (recovery_id, due_date, amount, status) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.params.recoveryId, dueDate, Number(amount), status]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to add installment', ...safeError(error) });
  }
});

// Update installment status
app.put('/api/recovery/installments/:installmentId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ message: 'status is required' });
    const result = await pool.query(
      'UPDATE credit_recovery_installments SET status=$2 WHERE installment_id=$1 RETURNING *',
      [req.params.installmentId, status]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Installment not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update installment', ...safeError(error) });
  }
});

// Recovery summary for a customer
app.get('/api/recovery/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const custResult = await pool.query('SELECT customer_id, full_name, cpf FROM customers WHERE customer_id = $1', [customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const recResult = await pool.query(
      `SELECT cr.*,
        (SELECT json_agg(json_build_object('product_name', p.product_name, 'monthly_value', p.monthly_value))
         FROM credit_recovery_products p WHERE p.recovery_id = cr.recovery_id) AS products,
        (SELECT json_agg(json_build_object('due_date', i.due_date, 'amount', i.amount, 'status', i.status) ORDER BY i.due_date)
         FROM credit_recovery_installments i WHERE i.recovery_id = cr.recovery_id) AS installments
       FROM credit_recovery cr WHERE cr.customer_id = $1
       ORDER BY cr.inclusion_date DESC`,
      [customerId]
    );

    const rows = recResult.rows;
    const allInstallments = rows.flatMap(r => r.installments || []);
    return res.json({
      customer: custResult.rows[0],
      recoveries: rows,
      stats: {
        totalRecoveries: rows.length,
        active: rows.filter(r => r.status === 'ATIVO').length,
        negotiated: rows.filter(r => r.status === 'NEGOCIADO').length,
        settled: rows.filter(r => r.status === 'QUITADO').length,
        totalOverdue: allInstallments.filter(i => i.status === 'VENCIDA').length,
        totalOverdueAmount: allInstallments.filter(i => i.status === 'VENCIDA').reduce((s, i) => s + Number(i.amount), 0)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get recovery summary', ...safeError(error) });
  }
});

// ─── CRM: Summary for a customer ───────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const customerId = await resolveCustomerId(req.params.customerId);
    if (!customerId) return res.status(404).json({ message: 'Customer not found' });
    const custResult = await pool.query('SELECT * FROM customers WHERE customer_id = $1', [customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const [phones, products, tickets] = await Promise.all([
      pool.query('SELECT * FROM customer_phones WHERE customer_id = $1 ORDER BY created_at', [customerId]),
      pool.query('SELECT * FROM product_instances WHERE customer_id = $1 ORDER BY contract_date DESC', [customerId]),
      pool.query(
        `SELECT t.*, p.product_name,
          (SELECT COUNT(*) FROM ticket_comments tc WHERE tc.ticket_id = t.ticket_id) AS comment_count
         FROM tickets t LEFT JOIN product_instances p ON p.product_id = t.product_id
         WHERE t.customer_id = $1 ORDER BY t.created_at DESC`,
        [customerId]
      )
    ]);

    return res.json({
      customer: custResult.rows[0],
      phones: phones.rows,
      products: products.rows,
      tickets: tickets.rows,
      stats: {
        totalProducts: products.rowCount,
        activeProducts: products.rows.filter(p => p.status === 'ACTIVE').length,
        totalTickets: tickets.rowCount,
        openTickets: tickets.rows.filter(t => ['ABERTO','EM_ANDAMENTO','PENDENTE'].includes(t.status)).length
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get CRM summary', ...safeError(error) });
  }
});

// ─── Assistants: CRUD ─────────────────────────────────────────────────────────

app.get('/api/assistants', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    if (req.query.status) { params.push(req.query.status); conditions.push(`status = $${params.length}`); }
    if (req.query.q) { params.push(`%${req.query.q}%`); conditions.push(`(name ILIKE $${params.length} OR persona ILIKE $${params.length})`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM assistants ${where} ORDER BY created_at DESC`, params);
    return res.json(result.rows);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list assistants', ...safeError(error) });
  }
});

app.get('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('SELECT * FROM assistants WHERE assistant_id = $1', [req.params.assistantId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get assistant', ...safeError(error) });
  }
});

app.post('/api/assistants', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, persona, tone = 'Technical', responseFormat = 'JSON', temperature = 1.0, maxTokens, tokensIn = 0, tokensOut = 0, interpretationContext, guardrails = [], domain } = req.body;
    if (!name) return res.status(400).json({ message: 'name is required' });
    const result = await pool.query(
      `INSERT INTO assistants (name, persona, tone, response_format, temperature, max_tokens, tokens_in, tokens_out, interpretation_context, guardrails, domain)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [name, persona || null, tone, responseFormat, temperature, maxTokens || null, tokensIn, tokensOut, interpretationContext || null, guardrails, domain || null]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create assistant', ...safeError(error) });
  }
});

app.put('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, persona, tone, responseFormat, temperature, maxTokens, tokensIn, tokensOut, interpretationContext, guardrails, status, domain } = req.body;
    const result = await pool.query(
      `UPDATE assistants SET
        name = COALESCE($2, name),
        persona = COALESCE($3, persona),
        tone = COALESCE($4, tone),
        response_format = COALESCE($5, response_format),
        temperature = COALESCE($6, temperature),
        max_tokens = $7,
        tokens_in = COALESCE($8, tokens_in),
        tokens_out = COALESCE($9, tokens_out),
        interpretation_context = COALESCE($10, interpretation_context),
        guardrails = COALESCE($11, guardrails),
        status = COALESCE($12, status),
        domain = COALESCE($13, domain),
        updated_at = NOW()
       WHERE assistant_id = $1 RETURNING *`,
      [req.params.assistantId, name, persona, tone, responseFormat, temperature, maxTokens !== undefined ? maxTokens : null,
       tokensIn, tokensOut, interpretationContext, guardrails, status, domain]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update assistant', ...safeError(error) });
  }
});

app.delete('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('DELETE FROM assistants WHERE assistant_id = $1 RETURNING assistant_id', [req.params.assistantId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json({ deleted: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete assistant', ...safeError(error) });
  }
});

// ─── Assistant: AI Generate ───────────────────────────────────────────────────

app.post('/api/assistants/generate', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { domain, products, llmResourceKey } = req.body;
    if (!domain || !products || !products.length || !llmResourceKey) {
      return res.status(400).json({ message: 'domain, products (array) and llmResourceKey are required' });
    }

    const productList = products.join(', ');

    const messages = [
      {
        role: 'system',
        content: `Você é um especialista em design de AI Assistants para plataformas de atendimento ao cliente.
Gere a configuração completa de um AI Assistant para o domínio e produtos informados.
O assistant será usado por atendentes humanos para auxiliar no atendimento ao cliente.

Responda APENAS em JSON válido com esta estrutura exata:
{
  "name": "Nome descritivo do assistant",
  "persona": "Descrição detalhada da persona do assistant (quem ele é, como se comporta, qual seu papel)",
  "tone": "Um dos: Technical, Friendly, Formal, Casual, Empathetic, Assertive, Analytical",
  "responseFormat": "Um dos: JSON, Text, Markdown",
  "temperature": 0.7,
  "interpretationContext": "Contexto detalhado de interpretação: qual o domínio de atuação, quais produtos atende, como deve interpretar as solicitações dos clientes, regras de negócio relevantes",
  "guardrails": ["regra 1", "regra 2", "regra 3"]
}

Regras:
- O nome deve refletir o domínio e os produtos
- A persona deve ser detalhada (mínimo 2 frases)
- O contexto de interpretação deve ser rico e específico para o domínio/produtos
- Inclua pelo menos 5 guardrails relevantes para o domínio
- Todo o conteúdo deve ser em português do Brasil
- Temperature entre 0.3 e 0.8 dependendo do tipo de atendimento`
      },
      {
        role: 'user',
        content: `Gere um AI Assistant para:\n- Domínio: ${domain}\n- Produtos: ${productList}`
      }
    ];

    const result = await callLLM(llmResourceKey, messages);

    return res.json(result);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to generate assistant', ...safeError(error) });
  }
});

// ─── Journey: AI Generate ─────────────────────────────────────────────────────

const JOURNEY_GENERATION_SYSTEM_PROMPT = `Voce e um arquiteto de jornadas de atendimento ao cliente para uma plataforma de CRM/Telco.
Dada uma lista de capabilities disponiveis e um caso de uso, gere uma jornada completa no formato GraphJson.

REGRAS DE ESTRUTURA:
1. A jornada DEVE ter exatamente 1 stage do tipo "START" e pelo menos 1 stage do tipo "END"
2. Stages intermediarios sao do tipo "NORMAL"
3. Cada stage NORMAL deve ter pelo menos 1 capability atribuida
4. O startStageKey deve ser o stageKey do stage START
5. Todas as capabilities usadas DEVEM ser da lista fornecida (use exatamente o capability_key informado)
6. Transitions conectam stages pelo stageKey (campo "from" e "to")
7. Nao pode haver stages orfaos — todo stage deve ter pelo menos uma transition de entrada ou saida

REGRAS DE LAYOUT (uiPosition):
- O stage START fica em { "x": 300, "y": 50 }
- Stages NORMAL sao dispostos verticalmente: { "x": 300, "y": 200 }, { "x": 300, "y": 350 }, etc (incremento de ~150 em y)
- Se houver ramificacoes, distribua horizontalmente: ramo esquerdo x: 100, centro x: 300, ramo direito x: 500
- O stage END fica na posicao y mais baixa (ultima linha + 150)

REGRAS DE CONTEUDO:
- Todos os nomes de stages (stageName), descricoes e transition descriptions devem ser em portugues do Brasil
- O stageKey deve ser em kebab-case em ingles (ex: "identificacao-cliente", "analise-risco")
- O stage START deve ter stageName "Inicio" e o stage END deve ter stageName "Fim"
- Cada stage NORMAL deve ter uma descricao que explique o objetivo daquele estagio

REGRAS DE CAPABILITIES:
- Atribua capabilities relevantes a cada stage com base no objetivo do estagio
- Use gate.type "ALWAYS" para capabilities obrigatorias
- Use gate.type "CONDITION" para capabilities condicionais (adicione condition como string descritiva)
- Use gate.type "MANUAL_APPROVAL" para acoes que precisam de aprovacao humana
- O selector deve ser sempre "active"
- required: true para capabilities essenciais do estagio, false para opcionais
- orderIndex comeca em 0 e incrementa por stage
- inputMapping deve ser um array vazio []

REGRAS DE TRANSITIONS:
- Cada transition deve ter uma description em portugues explicando a condicao de progressao
- Use priority 0 para o caminho principal (happy path), 1 para caminhos alternativos
- O campo condition deve ser um objeto vazio {} para transicoes incondicionais, ou um objeto descritivo para transicoes condicionais

REGRAS DE LLM ASSIST:
- Stages que envolvem analise, decisao ou comunicacao com cliente devem ter llmAssist: true
- O promptTemplate deve instruir o LLM sobre como assistir o atendente naquele estagio especifico
- Stages puramente operacionais/automaticos podem ter llmAssist: false

FORMATO DE RESPOSTA (JSON estrito):
{
  "startStageKey": "inicio",
  "journeyName": "Nome sugerido para a jornada",
  "stages": [
    {
      "stageKey": "inicio",
      "stageName": "Inicio",
      "stageType": "START",
      "description": "Ponto de entrada da jornada",
      "entryRules": {},
      "exitRules": {},
      "uiPosition": { "x": 300, "y": 50 },
      "capabilities": [],
      "llmAssist": false,
      "promptTemplate": "",
      "executionType": "automatic"
    },
    {
      "stageKey": "exemplo-stage",
      "stageName": "Nome em Portugues",
      "stageType": "NORMAL",
      "description": "Descricao do objetivo do estagio",
      "entryRules": {},
      "exitRules": {},
      "uiPosition": { "x": 300, "y": 200 },
      "capabilities": [
        {
          "capabilityKey": "chave-da-capability",
          "selector": "active",
          "required": true,
          "orderIndex": 0,
          "gate": { "type": "ALWAYS" },
          "inputMapping": []
        }
      ],
      "llmAssist": true,
      "promptTemplate": "Instrucao para o LLM neste estagio...",
      "executionType": "automatic"
    },
    {
      "stageKey": "fim",
      "stageName": "Fim",
      "stageType": "END",
      "description": "Encerramento da jornada",
      "entryRules": {},
      "exitRules": {},
      "uiPosition": { "x": 300, "y": 500 },
      "capabilities": [],
      "llmAssist": false,
      "promptTemplate": "",
      "executionType": "automatic"
    }
  ],
  "transitions": [
    {
      "from": "inicio",
      "to": "exemplo-stage",
      "priority": 0,
      "condition": {},
      "description": "Descricao da transicao"
    }
  ]
}

Responda APENAS com o JSON valido. Nao inclua markdown, explicacoes ou texto fora do JSON.`;

app.post('/api/journeys/generate', async (req, res) => {
  try {
    const { domain, productKey, capabilities, useCase, llmResourceKey, journeyName } = req.body;
    if (!domain || !capabilities?.length || !useCase || !llmResourceKey) {
      return res.status(400).json({ message: 'domain, capabilities (array), useCase, and llmResourceKey are required' });
    }

    const capabilityList = capabilities.map((c, i) =>
      `${i + 1}. ${c.capability_key} — "${c.display_name}": ${c.description || 'Sem descricao'}`
    ).join('\n');

    const validKeys = new Set(capabilities.map(c => c.capability_key));

    const messages = [
      { role: 'system', content: JOURNEY_GENERATION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Gere uma jornada de atendimento ao cliente com os seguintes parametros:\n\n- Dominio: ${domain}${productKey ? `\n- Produto: ${productKey}` : ''}\n- Nome da Jornada: ${journeyName || '(gere um nome descritivo)'}\n\nCAPABILITIES DISPONIVEIS (use apenas estas):\n${capabilityList}\n\nCASO DE USO / HISTORIA:\n${useCase}`
      }
    ];

    const result = await callLLM(llmResourceKey, messages);

    // Validate basic structure
    if (!result.stages || !Array.isArray(result.stages) || !result.startStageKey) {
      return res.status(422).json({ message: 'LLM returned invalid journey structure', raw: result });
    }

    // Post-process: strip hallucinated capabilities not in the input list
    for (const stage of result.stages) {
      if (stage.capabilities && Array.isArray(stage.capabilities)) {
        stage.capabilities = stage.capabilities.filter(c => validKeys.has(c.capabilityKey));
      }
    }

    return res.json(result);
  } catch (error) {
    return res.status(500).json({ message: 'Journey generation failed', ...safeError(error) });
  }
});

// ─── Assistant Persona Helper ──────────────────────────────────────────────────
// Loads the assistant persona, tone and guardrails associated with a journey.
// Returns a context string to append to LLM system prompts, or empty string if
// no assistant is linked. Safe to call with null journeyId — returns ''.

async function loadAssistantContext(journeyId) {
  if (!journeyId) return '';
  try {
    const aResult = await pool.query(
      `SELECT a.persona, a.tone, a.guardrails
       FROM journeys j JOIN assistants a ON a.assistant_id::text = j.assistant_id::text
       WHERE j.id = $1`,
      [journeyId]
    );
    if (aResult.rows.length === 0) return '';
    const ast = aResult.rows[0];
    let ctx = '';
    if (ast.persona) ctx += `\nPersona: ${ast.persona}`;
    if (ast.tone) ctx += `\nTom: ${ast.tone}`;
    if (ast.guardrails) {
      const rules = Array.isArray(ast.guardrails) ? ast.guardrails : Object.values(ast.guardrails);
      if (rules.length > 0) ctx += `\nRegras: ${rules.join('; ')}`;
    }
    return ctx;
  } catch {
    return '';
  }
}

// ─── LLM Helper: fetch resource from registry + call LLM ──────────────────────

async function callLLM(resourceKey, messages, trackOpts) {
  // 1. Fetch resource + active version summary from resource-registry
  const resResource = await fetch(`${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}`, {
    headers: { 'x-role': 'admin' }
  });
  if (!resResource.ok) throw new Error(`LLM resource "${resourceKey}" not found in Resource Registry`);
  const resource = await resResource.json();

  // activeVersions is an object keyed by env (LOCAL, DEV, QA, STG, PRD), not an array
  const activeVersions = resource.activeVersions || {};
  const firstActive = Object.entries(activeVersions).find(([, v]) => v !== null);
  if (!firstActive) throw new Error(`LLM resource "${resourceKey}" has no active version`);

  const [activeEnv, activeVersionSummary] = firstActive;

  // 2. Fetch full version details (summary only has versionId/version/status)
  const resVersion = await fetch(
    `${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(activeVersionSummary.versionId)}`,
    { headers: { 'x-role': 'admin' } }
  );
  if (!resVersion.ok) throw new Error(`Unable to fetch version details for "${resourceKey}" env=${activeEnv}`);
  const version = await resVersion.json();

  const endpointUrl = version.endpointUrl;
  if (!endpointUrl) throw new Error(`LLM resource "${resourceKey}" version has no endpointUrl configured`);
  const authRef = version.authRef || '';
  const connection = version.connection || {};
  const model = connection.model || 'gpt-4o-mini';
  const temperature = connection.temperature ?? 0.7;

  // 3. Call OpenAI-compatible chat completions endpoint
  const llmRes = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authRef}`
    },
    body: JSON.stringify({
      model,
      temperature,
      messages,
      response_format: { type: 'json_object' }
    })
  });

  if (!llmRes.ok) {
    const errBody = await llmRes.text();
    throw new Error(`LLM call failed (${llmRes.status}): ${errBody}`);
  }

  const llmData = await llmRes.json();
  const content = llmData.choices?.[0]?.message?.content || '{}';

  // Token usage tracking
  if (trackOpts?.sessionId) {
    const usage = llmData.usage || {};
    logAppEvent(trackOpts.sessionId, 'llm_call', {
      purpose: trackOpts.purpose || 'unknown',
      model,
      tokens_in: usage.prompt_tokens || 0,
      tokens_out: usage.completion_tokens || 0,
      total_tokens: usage.total_tokens || 0,
      app_id: trackOpts.appId || null,
      capability_key: trackOpts.capabilityKey || null
    });
  }

  return JSON.parse(content);
}

// ─── LLM Helper: call LLM returning plain text (no JSON format) ──
async function callLLMText(resourceKey, messages, trackOpts) {
  const resResource = await fetch(`${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}`, {
    headers: { 'x-role': 'admin' }
  });
  if (!resResource.ok) throw new Error(`LLM resource "${resourceKey}" not found`);
  const resource = await resResource.json();
  const activeVersions = resource.activeVersions || {};
  const firstActive = Object.entries(activeVersions).find(([, v]) => v !== null);
  if (!firstActive) throw new Error(`LLM resource "${resourceKey}" has no active version`);
  const [activeEnv, activeVersionSummary] = firstActive;
  const resVersion = await fetch(
    `${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(activeVersionSummary.versionId)}`,
    { headers: { 'x-role': 'admin' } }
  );
  if (!resVersion.ok) throw new Error(`Unable to fetch version details for "${resourceKey}"`);
  const version = await resVersion.json();
  const endpointUrl = version.endpointUrl;
  if (!endpointUrl) throw new Error(`LLM resource "${resourceKey}" has no endpointUrl`);
  const authRef = version.authRef || '';
  const connection = version.connection || {};
  const model = connection.model || 'gpt-4o-mini';
  const temperature = connection.temperature ?? 0.7;

  const llmRes = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authRef}`
    },
    body: JSON.stringify({ model, temperature, messages })
  });
  if (!llmRes.ok) {
    const errBody = await llmRes.text();
    throw new Error(`LLM text call failed (${llmRes.status}): ${errBody}`);
  }
  const llmData = await llmRes.json();

  // Token usage tracking
  if (trackOpts?.sessionId) {
    const usage = llmData.usage || {};
    logAppEvent(trackOpts.sessionId, 'llm_call', {
      purpose: trackOpts.purpose || 'unknown',
      model,
      tokens_in: usage.prompt_tokens || 0,
      tokens_out: usage.completion_tokens || 0,
      total_tokens: usage.total_tokens || 0,
      app_id: trackOpts.appId || null,
      capability_key: trackOpts.capabilityKey || null
    });
  }

  return llmData.choices?.[0]?.message?.content || '';
}

// ─── LLM Helper: fetch resource from registry + call LLM with tools (agentic loop) ──

async function callLLMWithTools(resourceKey, messages, tools, executeToolCall, trackOpts) {
  // 1. Fetch resource + active version summary from resource-registry
  //    (identical resolution to callLLM above)
  const resResource = await fetch(`${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}`, {
    headers: { 'x-role': 'admin' }
  });
  if (!resResource.ok) throw new Error(`LLM resource "${resourceKey}" not found in Resource Registry`);
  const resource = await resResource.json();

  const activeVersions = resource.activeVersions || {};
  const firstActive = Object.entries(activeVersions).find(([, v]) => v !== null);
  if (!firstActive) throw new Error(`LLM resource "${resourceKey}" has no active version`);

  const [activeEnv, activeVersionSummary] = firstActive;

  const resVersion = await fetch(
    `${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(activeVersionSummary.versionId)}`,
    { headers: { 'x-role': 'admin' } }
  );
  if (!resVersion.ok) throw new Error(`Unable to fetch version details for "${resourceKey}" env=${activeEnv}`);
  const version = await resVersion.json();

  const endpointUrl = version.endpointUrl;
  if (!endpointUrl) throw new Error(`LLM resource "${resourceKey}" version has no endpointUrl configured`);
  const authRef = version.authRef || '';
  const connection = version.connection || {};
  const model = connection.model || 'gpt-4o-mini';
  const temperature = connection.temperature ?? 0.7;

  // Build onLLMCall callback for token tracking
  let onLLMCall;
  if (trackOpts?.sessionId) {
    onLLMCall = ({ usage, model: m, iteration }) => {
      logAppEvent(trackOpts.sessionId, 'llm_call', {
        purpose: trackOpts.purpose || 'tool_loop',
        model: m,
        tokens_in: usage.prompt_tokens || 0,
        tokens_out: usage.completion_tokens || 0,
        total_tokens: usage.total_tokens || 0,
        app_id: trackOpts.appId || null,
        capability_key: trackOpts.capabilityKey || null,
        iteration
      });
    };
  }

  // 2. Run agentic loop (tools + tool_choice: auto, NO response_format)
  return agenticLoop({ endpointUrl, authRef, model, temperature, messages, tools, executeToolCall, onLLMCall });
}

// ─── Embedding helper (reuses Resource Registry resolution from callLLM) ──────

async function getEmbedding(resourceKey, text, embeddingModel) {
  // Resolve resource the same way callLLM does
  const resResource = await fetch(`${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}`, {
    headers: { 'x-role': 'admin' }
  });
  if (!resResource.ok) throw new Error(`LLM resource "${resourceKey}" not found`);
  const resource = await resResource.json();

  const activeVersions = resource.activeVersions || {};
  const firstActive = Object.entries(activeVersions).find(([, v]) => v !== null);
  if (!firstActive) throw new Error(`LLM resource "${resourceKey}" has no active version`);

  const [activeEnv, activeVersionSummary] = firstActive;
  const resVersion = await fetch(
    `${resourceRegistryUrl}/api/resources/${encodeURIComponent(resourceKey)}/versions/${encodeURIComponent(activeVersionSummary.versionId)}`,
    { headers: { 'x-role': 'admin' } }
  );
  if (!resVersion.ok) throw new Error(`Unable to fetch version details for "${resourceKey}"`);
  const version = await resVersion.json();

  const baseUrl = (version.endpointUrl || '').replace(/\/chat\/completions\/?$/, '').replace(/\/$/, '');
  const embeddingsUrl = `${baseUrl}/embeddings`;
  const authRef = version.authRef || '';
  const model = embeddingModel || version.connection?.embedding_model || 'text-embedding-3-small';

  const embRes = await fetch(embeddingsUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authRef}`
    },
    body: JSON.stringify({ model, input: text })
  });

  if (!embRes.ok) {
    const errBody = await embRes.text();
    throw new Error(`Embedding call failed (${embRes.status}): ${errBody}`);
  }

  const embData = await embRes.json();
  return embData.data?.[0]?.embedding || null;
}

// ─── Text chunking helper ────────────────────────────────────────────────────

function chunkText(text, chunkSize = 500, overlap = 50) {
  const charLimit = chunkSize * 4; // ~4 chars per token
  const overlapChars = overlap * 4;
  const paragraphs = text.split(/\n\n+/).filter(p => p.trim());

  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 > charLimit && current.length > 0) {
      chunks.push(current.trim());
      // Keep overlap from end of current chunk
      const overlapText = current.slice(-overlapChars);
      current = overlapText + '\n\n' + para;
    } else {
      current += (current ? '\n\n' : '') + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  // If no paragraph breaks, split by sentences
  if (chunks.length === 1 && chunks[0].length > charLimit) {
    const longText = chunks[0];
    chunks.length = 0;
    let pos = 0;
    while (pos < longText.length) {
      const end = Math.min(pos + charLimit, longText.length);
      chunks.push(longText.slice(pos, end).trim());
      pos = end - overlapChars;
    }
  }

  return chunks.length > 0 ? chunks : [text.trim()];
}

// ─── UI Component Simulator: LLM-powered mock data generation ────────────────

app.post('/api/ui-components/simulate', async (req, res) => {
  try {
    const { schema_json, contract_json, llm_resource_key, context } = req.body;
    if (!schema_json || !llm_resource_key) {
      return res.status(400).json({ message: 'schema_json and llm_resource_key are required' });
    }

    const systemPrompt = `You are a mock data generator. Given a JSON Schema describing a UI component's data model, generate realistic mock data that conforms to the schema.
Rules:
- Return ONLY valid JSON matching the schema
- Use realistic Brazilian Portuguese values (names, addresses, etc.) when appropriate
- For dates use ISO 8601 format
- For currency use numbers (not formatted strings)
- If the schema has arrays, generate 2-4 items
- Make the data look like a real production scenario`;

    const userPrompt = `Generate mock data for this UI component.

JSON Schema:
${JSON.stringify(schema_json, null, 2)}

${context ? `Context/Description: ${context}` : ''}

Return ONLY the JSON object matching the schema. No markdown, no explanation.`;

    const mockData = await callLLM(llm_resource_key, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]);

    return res.json({
      mock_data: mockData,
      schema: schema_json,
      contract: contract_json || { sections: [] }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Simulation failed', ...safeError(error) });
  }
});

// ─── UI Component: AI Generate (full component from capability) ──────────────

const UI_CATEGORY_GUIDANCE = {
  FORM: 'Gere um formulário com campos de entrada. Layout: seções FORM + ACTION_BAR. Ações: submit e cancel.',
  TABLE: 'Gere uma tabela de dados. Schema: propriedades representando colunas. Layout: seção TABLE. NÃO gere actions a menos que o usuário peça explicitamente.',
  KPI_DASHBOARD: 'Gere um dashboard de KPIs. Schema: campos numéricos para indicadores e períodos. Layout: seções KPI agrupando métricas + HEADER para contexto.',
  DETAIL_VIEW: 'Gere uma tela de detalhe (somente leitura). Schema: campos de exibição. Layout: seções DETAIL.',
  WIZARD: 'Gere um wizard multi-etapa. Schema: campos para cada etapa. Layout: múltiplas seções ordenadas + ACTION_BAR.',
  CONFIRMATION: 'Gere uma tela de confirmação. Schema: campos de resumo. Layout: DETAIL + ACTION_BAR com confirmar/cancelar.',
  SUMMARY: 'Gere uma tela de resumo com dados agregados. Layout: HEADER + KPI + DETAIL.',
  CHAT_CARD: 'Gere um card compacto para chat. Schema minimalista com campos de mensagem/status.',
  COMPOSITE: 'Gere um componente composto que combina dados de múltiplas capabilities. Cada section deve ter "data_source" indicando a capability_key de onde vêm os dados. Use "layout" no nível raiz: "split-horizontal" (lado a lado), "split-vertical" (empilhado), "tabs", ou "grid". Exemplo: CHART com data_source "consultar-consumo" + FORM com data_source "abrir-chamado". Bindings devem usar capabilityCode null (resolve por contexto).',
  CUSTOM: 'Gere um componente genérico baseado nos dados de saída da capability.',
};

app.post('/api/ui-components/generate', async (req, res) => {
  try {
    const { componentId, llmResourceKey, wizardConfig } = req.body;
    if (!componentId || !llmResourceKey) {
      return res.status(400).json({ message: 'componentId and llmResourceKey are required' });
    }

    // 1. Fetch component metadata from UIComponentRegistry
    const compRes = await fetch(
      `${INTERNAL_SERVICE_MAP.uicomponents}/api/components/${encodeURIComponent(componentId)}`,
      { headers: { 'x-role': 'admin' } }
    );
    if (!compRes.ok) return res.status(404).json({ message: 'Component not found in UIComponentRegistry' });
    const component = await compRes.json();

    if (!component.capability_key) {
      return res.status(400).json({ message: 'Component has no linked capability_key. Set one before generating.' });
    }

    // 2. Fetch capability output_schema from CapabilityRegistry
    let outputSchema = {};
    let inputSchema = {};
    try {
      const capRes = await fetch(
        `${INTERNAL_SERVICE_MAP.registry}/capabilities/${encodeURIComponent(component.capability_key)}/versions`,
        { headers: { 'x-role': 'admin' } }
      );
      if (capRes.ok) {
        const capData = await capRes.json();
        const versions = capData.items || capData || [];
        const activeVersion = versions.find(v => v.status === 'ACTIVE') || versions[0];
        if (activeVersion) {
          outputSchema = activeVersion.output_schema_json || {};
          inputSchema = activeVersion.input_schema_json || {};
        }
      }
    } catch (capErr) {
      console.error('Failed to fetch capability versions:', capErr.message);
    }

    // 3. Build LLM prompt
    const categoryGuide = UI_CATEGORY_GUIDANCE[component.category] || UI_CATEGORY_GUIDANCE.CUSTOM;

    const systemPrompt = `Você é um designer de UI Components para uma plataforma de atendimento ao cliente.
Dada a metadata de um componente e o output schema da capability vinculada, gere a configuração completa.

CATEGORIA: ${component.category}
${categoryGuide}

REGRAS:
- schema_json deve ser JSON Schema válido: { "type": "object", "properties": {...}, "required": [...] }
- Mapeie os campos do output_schema da capability para campos de UI apropriados
- Use labels em português do Brasil
- ui_contract_json: { "sections": [...] } onde cada section tem "type", "title", "fields"
- Tipos de section disponíveis: HEADER, TABLE, KPI, FORM, DETAIL, CHART, CHOICE, CONFIRMATION, ACTION_BAR, CUSTOM
- Para seções simples (HEADER, TABLE, KPI, FORM, DETAIL): cada field tem "key" e "label"
- Para CHART: { "type": "CHART", "title": "...", "chart_type": "bar|line|pie|donut|sparkline", "data_key": "campo_array_no_schema", "x_key": "campo_x", "y_key": "campo_y", "y_format": "currency|number|percent", "color": "#06b6d4", "fields": [] }
- Para CHOICE: { "type": "CHOICE", "title": "...", "choice_type": "radio|card", "value_key": "campo_resultado", "options_key": "campo_array_opcoes", "option_value_key": "campo_id", "option_label_template": "{campo1} - {campo2}", "detail_fields": [{"key":"...","label":"..."}], "fields": [] }
- Para CONFIRMATION: { "type": "CONFIRMATION", "title": "...", "value_key": "campo_resultado", "message_key": "campo_mensagem", "options": [{"value": true, "label": "Sim", "style": "primary"}, {"value": false, "label": "Não", "style": "secondary"}], "fields": [] }
- COMPOSITE: componentes que combinam dados de múltiplas capabilities. Cada section deve ter "data_source" com a capability_key de onde vêm os dados.
  Exemplo: { "type": "CHART", "title": "Consumo", "data_source": "consultar-consumo", "chart_type": "bar", ... } e { "type": "FORM", "title": "Chamado", "data_source": "abrir-chamado", ... }
- Para componentes COMPOSITE, inclua "layout" no nível raiz do ui_contract_json: "stacked" (padrão), "split-horizontal", "split-vertical", "tabs", ou "grid"
- actions: array de ações com actionKey (kebab-case), label (pt-BR), capabilityKey, style (primary/secondary/danger), confirmationRequired, displayOrder
- bindings: array com domainCode, capabilityCode (use null para composites que se ligam apenas ao domínio/journey), priority

Retorne APENAS JSON:
{
  "schema_json": { "type": "object", "properties": {...}, "required": [...] },
  "ui_contract_json": { "layout": "stacked|split-horizontal|split-vertical|tabs|grid", "sections": [{ "type": "...", "title": "...", "data_source": "capability-key-ou-null", ... }] },
  "actions": [{ "actionKey": "...", "label": "...", "capabilityKey": "...", "style": "primary", "confirmationRequired": false, "displayOrder": 10 }],
  "bindings": [{ "domainCode": "...", "capabilityCode": "...", "priority": 10 }]
}`;

    let userPrompt = `Gere a configuração completa:

Componente: ${component.name}
Código: ${component.component_code}
Categoria: ${component.category}
Domínio: ${component.domain}
Descrição: ${component.description || 'N/A'}
Capability: ${component.capability_key}

Output Schema da Capability:
${JSON.stringify(outputSchema, null, 2)}
${Object.keys(inputSchema).length > 0 ? `\nInput Schema da Capability:\n${JSON.stringify(inputSchema, null, 2)}` : ''}`;

    // 3b. If wizardConfig provided, add structured instructions
    if (wizardConfig && wizardConfig.sections && wizardConfig.sections.length > 0) {
      const sectionDescriptions = wizardConfig.sections.map((s, i) => {
        let desc = `${i + 1}. Tipo: ${s.type}, Título: "${s.title}"`;
        if (s.type === 'CHART') {
          desc += `, chart_type: "${s.chartType || 'bar'}", data_key: "${s.dataKey || ''}", x_key: "${s.xKey || ''}", y_key: "${s.yKey || ''}"`;
        } else if (s.type === 'CHOICE') {
          desc += `, choice_type: "${s.choiceType || 'radio'}", options_key: "${s.optionsKey || ''}", value_key: "${s.valueKey || ''}"`;
        } else if (s.type === 'CONFIRMATION') {
          desc += `, value_key: "${s.valueKey || ''}"`;
        } else if (s.fields && s.fields.length > 0) {
          desc += `, campos: [${s.fields.join(', ')}]`;
        }
        return desc;
      }).join('\n');

      userPrompt += `\n\n--- WIZARD CONFIG (siga EXATAMENTE esta estrutura) ---
Seções solicitadas pelo usuário:
${sectionDescriptions}

${wizardConfig.generateActions === false ? 'NÃO gere actions (retorne array vazio).' : 'Gere actions apropriadas.'}
${wizardConfig.generateBindings === false ? 'NÃO gere bindings (retorne array vazio).' : 'Gere bindings apropriados.'}

IMPORTANTE: Respeite a ordem e tipos de seção definidos. Não adicione seções extras além das solicitadas.
Para seções CHART, CHOICE e CONFIRMATION, use os campos configurados acima.
Para seções comuns (HEADER, KPI, TABLE, DETAIL, FORM), se "campos" foi especificado, use apenas esses campos.`;
    }

    // 4. Call LLM
    const result = await callLLM(llmResourceKey, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]);

    // 5. Normalize and return
    const generated = {
      schema_json: result.schema_json || { type: 'object', properties: {}, required: [] },
      ui_contract_json: result.ui_contract_json || { sections: [] },
      actions: Array.isArray(result.actions) ? result.actions : [],
      bindings: Array.isArray(result.bindings) ? result.bindings : [],
    };
    if (!generated.schema_json.type) generated.schema_json.type = 'object';
    if (!generated.schema_json.properties) generated.schema_json.properties = {};

    return res.json(generated);
  } catch (error) {
    return res.status(500).json({ message: 'UI Component generation failed', ...safeError(error) });
  }
});

// ─── Form Generation by AI ───────────────────────────────────────────────────

app.post('/api/forms/generate', async (req, res) => {
  try {
    const { domain, prompt, llmResourceKey, capabilityKey } = req.body;
    if (!domain || !prompt || !llmResourceKey) {
      return res.status(400).json({ message: 'domain, prompt and llmResourceKey are required' });
    }

    // Fetch domain capabilities for context
    let domainCaps = [];
    let targetCapSchema = null;
    try {
      const capsRes = await fetch(
        `${INTERNAL_SERVICE_MAP.registry}/capabilities?domain=${encodeURIComponent(domain)}&page=1&pageSize=50`,
        { headers: { 'x-role': 'admin' } }
      );
      if (capsRes.ok) {
        const capsData = await capsRes.json();
        domainCaps = (capsData.items || []).map(c => ({
          key: c.capability_key,
          name: c.display_name,
          description: c.description,
        }));
      }
    } catch {}

    // If a specific capability was provided, fetch its input schema
    if (capabilityKey) {
      try {
        const schemaRes = await pool.query(
          `SELECT cv.input_schema_json, cv.output_schema_json, c.display_name, c.description
           FROM capabilities c
           JOIN capability_versions cv ON cv.capability_id = c.capability_id
           LEFT JOIN capability_active_version cav ON cav.capability_id = c.capability_id AND cav.capability_version_id = cv.capability_version_id
           WHERE c.capability_key = $1
           ORDER BY cav.activated_at DESC NULLS LAST, cv.created_at DESC LIMIT 1`,
          [capabilityKey]
        );
        if (schemaRes.rows.length > 0) {
          targetCapSchema = schemaRes.rows[0];
        }
      } catch {}
    }

    const systemPrompt = `Você é um designer de formulários para uma plataforma de atendimento ao cliente.
Gere a definição completa de um formulário com base no domínio e na descrição fornecida.

REGRAS:
- schema_json: JSON Schema válido { "type": "object", "properties": {...}, "required": [...] }
- Cada campo tem type (string, number, boolean, array), title (pt-BR), description
- ui_contract_json: { "layout": "stacked", "sections": [{ "type": "FORM", "title": "...", "fields": [{ "key": "...", "label": "...", "type": "text|textarea|number|email|phone|date|datetime|checkbox|radio|select|toggle|hidden", "required": true/false, "placeholder": "...", "options": ["..."] }] }] }
- Use labels em português do Brasil
- Agrupe campos em seções lógicas (ex: Dados Pessoais, Endereço, Detalhes)
- Tipos de campo: text, textarea, number, email, phone, date, datetime, checkbox, radio, select, toggle, hidden
- Para select/radio inclua "options" array
- actions: array de ações com actionKey, label, capabilityKey (pode ser vazio se não souber), style (primary/secondary/danger)
- Se houver capabilities do domínio que façam sentido, vincule nos actions

Retorne APENAS JSON:
{
  "schema_json": { "type": "object", "properties": {...}, "required": [...] },
  "ui_contract_json": { "layout": "stacked", "sections": [...] },
  "actions": [{ "actionKey": "...", "label": "...", "capabilityKey": "...", "style": "primary" }],
  "suggested_name": "Nome do Formulário",
  "suggested_code": "codigo-do-formulario"
}`;

    const capsContext = domainCaps.length > 0
      ? `\n\nCapabilities disponíveis no domínio "${domain}":\n${domainCaps.map(c => `- ${c.key}: ${c.name} — ${c.description || ''}`).join('\n')}`
      : '';

    let capSchemaContext = '';
    if (targetCapSchema) {
      const inputProps = targetCapSchema.input_schema_json?.properties;
      if (inputProps && Object.keys(inputProps).length > 0) {
        capSchemaContext = `\n\nIMPORTANTE: O formulário DEVE mapear os campos do input_schema da capability "${capabilityKey}" (${targetCapSchema.display_name || ''}).
Input Schema:
${JSON.stringify(targetCapSchema.input_schema_json, null, 2)}
Gere um campo de formulário para CADA propriedade do input_schema. Use o "key" do campo igual ao nome da propriedade no schema.
Vincule a action principal com capabilityKey: "${capabilityKey}".`;
      }
    }

    const userPrompt = `Gere um formulário para o domínio "${domain}".

Descrição do usuário: ${prompt}${capsContext}${capSchemaContext}`;

    const result = await callLLM(llmResourceKey, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ]);

    const generated = {
      schema_json: result.schema_json || { type: 'object', properties: {}, required: [] },
      ui_contract_json: result.ui_contract_json || { layout: 'stacked', sections: [] },
      actions: Array.isArray(result.actions) ? result.actions : [],
      suggested_name: result.suggested_name || '',
      suggested_code: result.suggested_code || '',
    };

    return res.json(generated);
  } catch (error) {
    return res.status(500).json({ message: 'Form generation failed', ...safeError(error) });
  }
});

// ─── Capabilities: AI Generation & Chat ──────────────────────────────────────

// ── Capability generation prompt builders ─────────────────────────────────────
function buildApiCatalogMessages(endpoints, domain) {
  const endpointList = endpoints.map(e => `- ${e.method} ${e.path} (${e.service}): ${e.description}`).join('\n');
  return [
    {
      role: 'system',
      content: `You are a business Capability designer for a customer service platform. Given API endpoints, generate Capability definitions.
A Capability is a business-level function — one API call = one capability. You MUST generate exactly one capability for EACH endpoint provided.

Return a JSON object with key "capabilities" containing an array of exactly ${endpoints.length} objects. Each has:
- capabilityKey: kebab-case identifier (e.g., obter-telefones-cliente)
- displayName: Human-readable name in Portuguese
- description: Business-level description for a customer service agent (Portuguese)
- domain: "${domain || 'atendimento'}"
- ownerTeam: "platform"
- executionType: "HTTP"
- executionConfig: { "endpoint": "the API path", "method": "HTTP method", "service": "service name" }
- inputSchema: JSON Schema object with "type": "object", "properties" and "required" array
- outputSchema: JSON Schema object describing the expected response

CRITICAL: Path parameter names in the endpoint MUST EXACTLY MATCH the inputSchema property names.
For example, if the endpoint is "/api/crm/customers/:id/products" and you name the input property "customerId",
you MUST rename the path parameter to match: "/api/crm/customers/:customerId/products".
The system interpolates :paramName from input_json[paramName] — if they don't match, execution will fail.

Infer the input parameters from the API path. Include query params where relevant.
IMPORTANT: Generate exactly ${endpoints.length} capabilities — one for each endpoint below. Return ONLY valid JSON with key "capabilities".`
    },
    {
      role: 'user',
      content: `Generate Capability definitions for these ${endpoints.length} API endpoints (one capability each):\n\n${endpointList}`
    }
  ];
}

function buildResourceMessages(resource, description) {
  return [
    {
      role: 'system',
      content: `You are a business Capability designer. A Resource represents a backend integration point (API, database, queue, etc.).
Generate capability definitions that expose useful business operations against this resource.

Resource details:
- Name: ${resource.name || 'unknown'}
- Type: ${resource.type || 'HTTP_API'}
- Description: ${resource.description || 'N/A'}
- Endpoint URL: ${resource.endpoint_url || 'N/A'}
- Auth type: ${resource.auth_type || 'N/A'}

Return a JSON object with key "capabilities" containing an array of objects. Each has:
- capabilityKey: kebab-case identifier
- displayName: Human-readable name in Portuguese
- description: Business-level description in Portuguese
- domain: "${resource.domain || 'atendimento'}"
- ownerTeam: "platform"
- executionType: "HTTP"
- executionConfig: { "endpoint": "inferred API path", "method": "HTTP method", "service": "${resource.name || 'service'}" }
- inputSchema: JSON Schema object with "type": "object", "properties" and "required"
- outputSchema: JSON Schema object describing the expected response

CRITICAL: Path parameter names MUST EXACTLY MATCH inputSchema property names.
Generate as many capabilities as make sense for the user's description. Return ONLY valid JSON.`
    },
    {
      role: 'user',
      content: `Generate capabilities for this resource based on my needs:\n\n${description}`
    }
  ];
}

function buildMcpAppMessages(app, description) {
  const existingCaps = (app.capabilities || [])
    .map(c => `- ${c.capability_key}: ${c.display_name} — ${c.description || ''}`)
    .join('\n');
  return [
    {
      role: 'system',
      content: `You are a business Capability designer for the "${app.domain || 'atendimento'}" domain.
You are generating NEW capabilities to complement an existing MCP App.

App context:
- Name: ${app.name}
- Description: ${app.description || 'N/A'}
- Domain: ${app.domain || 'atendimento'}

${existingCaps ? `Existing capabilities (DO NOT duplicate these):\n${existingCaps}` : 'No existing capabilities.'}

Return a JSON object with key "capabilities" containing an array of objects. Each has:
- capabilityKey: kebab-case identifier
- displayName: Human-readable name in Portuguese
- description: Business-level description in Portuguese
- domain: "${app.domain || 'atendimento'}"
- ownerTeam: "platform"
- executionType: "HTTP"
- executionConfig: { "endpoint": "inferred API path", "method": "HTTP method", "service": "inferred service" }
- inputSchema: JSON Schema object with "type": "object", "properties" and "required"
- outputSchema: JSON Schema object describing the expected response

Generate capabilities that COMPLEMENT the existing ones. Do NOT duplicate. Return ONLY valid JSON.`
    },
    {
      role: 'user',
      content: `Generate new capabilities for this app:\n\n${description}`
    }
  ];
}

function buildJsonDescribeMessages(description) {
  return [
    {
      role: 'system',
      content: `You are a business Capability designer. Given a natural language description, generate a complete capability definition.

Return a JSON object with key "capabilities" containing an array with ONE object:
- capabilityKey: kebab-case identifier
- displayName: Human-readable name in Portuguese
- description: Business-level description in Portuguese
- domain: infer from context or use "atendimento"
- ownerTeam: "platform"
- executionType: "HTTP"
- executionConfig: { "endpoint": "inferred API path", "method": "HTTP method", "service": "inferred service name" }
- inputSchema: JSON Schema object with "type": "object", "properties" and "required"
- outputSchema: JSON Schema object describing the expected response

Be creative and thorough when inferring schemas from the description. Return ONLY valid JSON.`
    },
    {
      role: 'user',
      content: description
    }
  ];
}

app.post('/api/capabilities/generate', async (req, res) => {
  try {
    const { source = 'api-catalog', llmResourceKey, dryRun } = req.body;
    if (!llmResourceKey) return res.status(400).json({ message: 'llmResourceKey is required' });

    let messages;

    if (source === 'api-catalog') {
      const { endpoints, domain } = req.body;
      if (!endpoints?.length) return res.status(400).json({ message: 'endpoints array is required for api-catalog source' });
      messages = buildApiCatalogMessages(endpoints, domain);
    } else if (source === 'resources') {
      const { resource, description } = req.body;
      if (!resource) return res.status(400).json({ message: 'resource object is required for resources source' });
      if (!description) return res.status(400).json({ message: 'description is required for resources source' });
      messages = buildResourceMessages(resource, description);
    } else if (source === 'mcp-apps') {
      const { app, description } = req.body;
      if (!app) return res.status(400).json({ message: 'app object is required for mcp-apps source' });
      if (!description) return res.status(400).json({ message: 'description is required for mcp-apps source' });
      messages = buildMcpAppMessages(app, description);
    } else if (source === 'json-describe') {
      const { description } = req.body;
      if (!description) return res.status(400).json({ message: 'description is required for json-describe source' });
      messages = buildJsonDescribeMessages(description);
    } else {
      return res.status(400).json({ message: `Unknown source: ${source}` });
    }

    const result = await callLLM(llmResourceKey, messages);
    const capabilities = result.capabilities || (Array.isArray(result) ? result : [result]);

    // Dry run: return generated capabilities without saving
    if (dryRun) {
      return res.json({ generated: capabilities });
    }

    // Save to CapabilityRegistry
    const saved = [];
    const domain = req.body.domain || req.body.resource?.domain || req.body.app?.domain;
    for (const cap of (Array.isArray(capabilities) ? capabilities : [])) {
      try {
        const createRes = await fetch(`${INTERNAL_SERVICE_MAP.registry}/capabilities`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'capability-generator' },
          body: JSON.stringify({
            capability_key: cap.capabilityKey,
            display_name: cap.displayName,
            description: cap.description,
            domain: cap.domain || domain || 'atendimento',
            owner_team: cap.ownerTeam || 'platform',
            tags: ['ai-generated'],
          }),
        });
        if (!createRes.ok) {
          const err = await createRes.json().catch(() => ({}));
          saved.push({ capabilityKey: cap.capabilityKey, error: err.message || 'Failed to create capability' });
          continue;
        }
        const created = await createRes.json();

        const versionRes = await fetch(`${INTERNAL_SERVICE_MAP.registry}/capabilities/${encodeURIComponent(cap.capabilityKey)}/versions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'capability-generator' },
          body: JSON.stringify({
            version: '1.0.0',
            execution_type: cap.executionType || 'HTTP',
            execution_config_json: cap.executionConfig || {},
            input_schema_json: cap.inputSchema || {},
            output_schema_json: cap.outputSchema || {},
          }),
        });
        const version = versionRes.ok ? await versionRes.json() : null;
        saved.push({ ...created, version });
      } catch (e) {
        saved.push({ capabilityKey: cap.capabilityKey, error: e.message });
      }
    }

    return res.json({ generated: capabilities, saved });
  } catch (error) {
    return res.status(500).json({ message: 'Capability generation failed', ...safeError(error) });
  }
});

// ─── Capabilities Chat: intent → capability selection → execution ────────────

app.post('/api/capabilities/chat', async (req, res) => {
  try {
    const { message, llmResourceKey, history = [] } = req.body;
    if (!message) return res.status(400).json({ message: 'message is required' });
    if (!llmResourceKey) return res.status(400).json({ message: 'llmResourceKey is required' });

    // 1. Fetch ACTIVE capabilities from CapabilityRegistry
    let capabilities = [];
    try {
      const capRes = await fetch(`${INTERNAL_SERVICE_MAP.registry}/capabilities?status=ACTIVE`, {
        headers: { 'x-role': 'admin' },
        signal: AbortSignal.timeout(5000),
      });
      if (capRes.ok) {
        const capData = await capRes.json();
        capabilities = capData.items || capData || [];
      }
    } catch { /* registry unavailable */ }

    // 2. Fetch versions for each capability to get execution_config
    const capabilitiesWithConfig = [];
    for (const cap of capabilities) {
      try {
        const verRes = await fetch(`${INTERNAL_SERVICE_MAP.registry}/capabilities/${encodeURIComponent(cap.capability_key)}/versions`, {
          headers: { 'x-role': 'admin' },
          signal: AbortSignal.timeout(3000),
        });
        if (verRes.ok) {
          const versions = await verRes.json();
          const active = (versions.items || versions || []).find(v => v.status === 'ACTIVE') || (versions.items || versions || [])[0];
          if (active) {
            capabilitiesWithConfig.push({ ...cap, _version: active });
          }
        }
      } catch { /* skip */ }
    }

    if (capabilitiesWithConfig.length === 0) {
      return res.json({
        action: 'no_tool',
        summary: 'Nenhuma capability ativa disponivel no registry.',
        capabilityKey: null,
        parameters: null,
        result: null,
      });
    }

    // 3. Build capability catalog for LLM prompt
    const catalog = capabilitiesWithConfig.map(c => {
      const exec = c._version?.execution_config_json || {};
      const input = c._version?.input_schema_json || {};
      return `- ${c.capability_key} (${exec.method || 'POST'} ${exec.endpoint || '/execute'}) [${c.domain || 'general'}]\n  Description: ${c.description}\n  Input: ${JSON.stringify(input)}`;
    }).join('\n\n');

    // 4. Call LLM for intent understanding + capability selection
    const messages = [
      {
        role: 'system',
        content: `Voce e um roteador de capabilities. Sua UNICA funcao e selecionar qual capability executar e extrair parametros.

CAPABILITIES DISPONIVEIS:
${catalog}

INSTRUCOES:
- Analise a mensagem e selecione a capability mais adequada
- SEMPRE tente encontrar uma capability que se aplique antes de desistir
- Extraia os parametros necessarios da mensagem (CPF, IDs, filtros, termos de busca, etc.)
- Se a capability precisa de parametros nao fornecidos, retorne action "ask" pedindo os dados
- Para capabilities com path params como :cpf, coloque no campo "pathParams"
- Para POST, coloque dados no campo "body"
- Para GET com query params, coloque no campo "queryParams"

RESPONDA em JSON com:
{
  "action": "execute" | "ask" | "no_tool",
  "capability": "capability-key",
  "pathParams": {},
  "queryParams": {},
  "body": {},
  "summary": "Resumo em portugues do que sera feito",
  "question": "Pergunta se action=ask"
}

IMPORTANTE: Se nenhuma capability se aplica, use action "no_tool". NAO invente respostas.`
      },
      ...history.map(h => ({ role: h.role, content: h.content })),
      { role: 'user', content: message }
    ];

    const llmResponse = await callLLM(llmResourceKey, messages);

    if (llmResponse.action === 'ask') {
      return res.json({
        action: 'ask',
        summary: llmResponse.question || llmResponse.summary || 'Preciso de mais informacoes. Pode detalhar?',
        capabilityKey: null,
        parameters: null,
        result: null,
      });
    }

    if (llmResponse.action !== 'execute' || !llmResponse.capability) {
      return res.json({
        action: 'no_tool',
        summary: 'Nenhuma capability disponivel para responder essa solicitacao.',
        capabilityKey: null,
        parameters: null,
        result: null,
      });
    }

    // 5. Find capability and execute
    const selected = capabilitiesWithConfig.find(c => c.capability_key === llmResponse.capability);
    if (!selected) {
      return res.json({ action: 'no_tool', summary: `Capability "${llmResponse.capability}" nao encontrada.`, capabilityKey: null, parameters: null, result: null });
    }

    const exec = selected._version?.execution_config_json || {};
    const service = exec.service || 'context';
    const serviceBase = INTERNAL_SERVICE_MAP[service] || INTERNAL_SERVICE_MAP.context;

    let urlPath = exec.endpoint || `/execute`;
    const pathParams = llmResponse.pathParams || {};
    for (const [key, val] of Object.entries(pathParams)) {
      urlPath = urlPath.replace(`:${key}`, encodeURIComponent(String(val)));
    }

    const queryParams = llmResponse.queryParams || {};
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(queryParams)) qs.set(k, String(v));
    const queryString = qs.toString() ? `?${qs.toString()}` : '';

    const targetUrl = `${serviceBase}${urlPath}${queryString}`;
    const method = exec.method || 'POST';

    const fetchOpts = {
      method,
      headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
      signal: AbortSignal.timeout(15000),
    };
    if (['POST', 'PUT', 'PATCH'].includes(method) && llmResponse.body) {
      fetchOpts.body = JSON.stringify(llmResponse.body);
    }

    const capRes = await fetch(targetUrl, fetchOpts);
    const capData = await capRes.json();

    return res.json({
      action: 'execute',
      summary: llmResponse.summary,
      capabilityKey: selected.capability_key,
      displayName: selected.display_name,
      method,
      path: urlPath,
      parameters: { pathParams, queryParams, body: llmResponse.body },
      result: capData,
      status: capRes.status,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Chat processing failed', ...safeError(error) });
  }
});

// ─── Test Connection (server-side proxy to avoid CORS) ───────────────────────

app.post('/api/test-connection', async (req, res) => {
  try {
    const { url, method = 'GET', authType, authRef, resourceType, connection } = req.body;
    if (!url) return res.status(400).json({ message: 'url is required' });

    try {
      await validateSsrfUrl(url);
    } catch (e) {
      return res.status(e.status || 400).json({ message: e.message });
    }

    const headers = {};
    if (authType === 'JWT' && authRef) headers['Authorization'] = `Bearer ${authRef}`;
    if (authType === 'API_KEY' && authRef) headers['x-api-key'] = authRef;

    const fetchOpts = {
      method: method === 'POST' ? 'POST' : 'GET',
      headers,
      signal: AbortSignal.timeout(10000)
    };

    // For LLM providers, send a minimal chat completions body
    if (resourceType === 'LLM_PROVIDER' && method === 'POST') {
      const model = connection?.model || 'gpt-4o';
      headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 5,
      });
    }

    const upstream = await fetch(url, fetchOpts);
    let responsePreview = '';
    if (upstream.ok) {
      try {
        const data = await upstream.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) responsePreview = content;
      } catch {}
    }

    return res.json({ ok: upstream.ok, status: upstream.status, statusText: upstream.statusText, preview: responsePreview });
  } catch (error) {
    return res.json({ ok: false, status: 0, statusText: process.env.NODE_ENV === 'production' ? 'Request failed' : error.message });
  }
});

// ─── Transcriptions ──────────────────────────────────────────────────────────

app.post('/api/transcriptions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { cpf, agentRole, text, language, duration } = req.body;
    if (!text) return res.status(400).json({ message: 'text is required' });
    const result = await pool.query(
      `INSERT INTO call_transcriptions (cpf, agent_role, text, language, duration_seconds) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [cpf || null, agentRole || null, text, language || null, duration || null]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to save transcription', ...safeError(error) });
  }
});

app.get('/api/transcriptions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    if (req.query.cpf) { params.push(req.query.cpf); conditions.push(`cpf = $${params.length}`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM call_transcriptions ${where} ORDER BY created_at DESC LIMIT 50`, params);
    return res.json({ items: result.rows, total: result.rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list transcriptions', ...safeError(error) });
  }
});

// ─── API Keys: helpers + CRUD ────────────────────────────────────────────────

function generateApiKey() {
  return `sk_live_${randomBytes(32).toString('hex')}`;
}
function hashApiKey(key) {
  return createHash('sha256').update(key).digest('hex');
}
function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function authenticateApiKey(req) {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return null; // no key = internal request (via proxy with JWT)
  const keyHash = hashApiKey(apiKey);
  const result = await pool.query(
    'SELECT ak.*, ma.name as app_name FROM api_keys ak JOIN mcp_apps ma ON ma.id = ak.app_id WHERE ak.key_hash = $1 AND ak.is_active = true',
    [keyHash]
  );
  if (!result.rowCount) return { error: 'Invalid API key', status: 401 };
  const key = result.rows[0];
  pool.query('UPDATE api_keys SET last_used_at = NOW() WHERE id = $1', [key.id]);
  return { appId: key.app_id, keyId: key.id, keyName: key.name };
}

// List API keys
app.get('/api/v2/api-keys', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { app_id } = req.query;
    let q = 'SELECT ak.id, ak.key_prefix, ak.app_id, ma.name as app_name, ak.name, ak.created_at, ak.last_used_at, ak.is_active FROM api_keys ak JOIN mcp_apps ma ON ma.id = ak.app_id';
    const params = [];
    if (app_id) { params.push(app_id); q += ` WHERE ak.app_id = $1`; }
    q += ' ORDER BY ak.created_at DESC';
    const result = await pool.query(q, params);
    return res.json(result.rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list API keys', ...safeError(error) });
  }
});

// Create API key
app.post('/api/v2/api-keys', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { app_id, name } = req.body;
    if (!app_id || !name) return res.status(400).json({ message: 'app_id and name are required' });
    // Verify app exists
    const appCheck = await pool.query('SELECT id, name FROM mcp_apps WHERE id = $1', [app_id]);
    if (!appCheck.rowCount) return res.status(404).json({ message: 'MCP App not found' });
    const rawKey = generateApiKey();
    const keyHash = hashApiKey(rawKey);
    const keyPrefix = rawKey.substring(0, 12);
    const result = await pool.query(
      'INSERT INTO api_keys (key_hash, key_prefix, app_id, name) VALUES ($1, $2, $3, $4) RETURNING id, key_prefix, app_id, name, created_at, is_active',
      [keyHash, keyPrefix, app_id, name]
    );
    return res.status(201).json({
      ...result.rows[0],
      key: rawKey,
      app_name: appCheck.rows[0].name,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create API key', ...safeError(error) });
  }
});

// Revoke API key (soft delete)
app.delete('/api/v2/api-keys/:keyId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'UPDATE api_keys SET is_active = false WHERE id = $1 RETURNING id',
      [req.params.keyId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'API key not found' });
    return res.json({ message: 'API key revoked', id: req.params.keyId });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to revoke API key', ...safeError(error) });
  }
});

// Rotate API key (revoke old, create new)
app.post('/api/v2/api-keys/:keyId/rotate', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const old = await pool.query('SELECT app_id, name FROM api_keys WHERE id = $1 AND is_active = true', [req.params.keyId]);
    if (!old.rowCount) return res.status(404).json({ message: 'Active API key not found' });
    const { app_id, name } = old.rows[0];
    // Revoke old
    await pool.query('UPDATE api_keys SET is_active = false WHERE id = $1', [req.params.keyId]);
    // Create new
    const rawKey = generateApiKey();
    const keyHash = hashApiKey(rawKey);
    const keyPrefix = rawKey.substring(0, 12);
    const result = await pool.query(
      'INSERT INTO api_keys (key_hash, key_prefix, app_id, name) VALUES ($1, $2, $3, $4) RETURNING id, key_prefix, app_id, name, created_at, is_active',
      [keyHash, keyPrefix, app_id, name]
    );
    const appName = await pool.query('SELECT name FROM mcp_apps WHERE id = $1', [app_id]);
    return res.status(201).json({
      ...result.rows[0],
      key: rawKey,
      app_name: appName.rows[0]?.name,
      rotated_from: req.params.keyId,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to rotate API key', ...safeError(error) });
  }
});

// ─── Domains: CRUD ───────────────────────────────────────────────────────────

app.get('/api/domains', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { active } = req.query;
    let q = `SELECT d.*, (SELECT COUNT(*)::int FROM mcp_apps WHERE domain = d.name) as app_count FROM domains d`;
    const params = [];
    if (active === 'true') { params.push(true); q += ` WHERE d.is_active = $1`; }
    q += ' ORDER BY d.name';
    const result = await pool.query(q, params);
    return res.json({ items: result.rows, total: result.rowCount });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list domains', ...safeError(error) });
  }
});

app.post('/api/domains', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, label, description } = req.body;
    if (!name || !label) return res.status(400).json({ message: 'name and label are required' });
    const result = await pool.query(
      'INSERT INTO domains (name, label, description) VALUES ($1, $2, $3) RETURNING *',
      [name.trim(), label.trim(), description || '']
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'Domain name already exists' });
    return res.status(500).json({ message: 'Failed to create domain', ...safeError(error) });
  }
});

app.patch('/api/domains/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, label, description, is_active, isActive } = req.body;
    const active = is_active !== undefined ? is_active : isActive;
    const sets = []; const vals = []; let idx = 1;
    if (name !== undefined) { sets.push(`name = $${idx++}`); vals.push(name.trim()); }
    if (label !== undefined) { sets.push(`label = $${idx++}`); vals.push(label.trim()); }
    if (description !== undefined) { sets.push(`description = $${idx++}`); vals.push(description); }
    if (active !== undefined) { sets.push(`is_active = $${idx++}`); vals.push(active); }
    if (sets.length === 0) return res.status(400).json({ message: 'No fields to update' });
    sets.push(`updated_at = NOW()`);
    vals.push(req.params.id);
    const result = await pool.query(`UPDATE domains SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`, vals);
    if (!result.rowCount) return res.status(404).json({ message: 'Domain not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'Domain name already exists' });
    return res.status(500).json({ message: 'Failed to update domain', ...safeError(error) });
  }
});

app.delete('/api/domains/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const deps = await pool.query(
      'SELECT COUNT(*)::int as c FROM mcp_apps WHERE domain = (SELECT name FROM domains WHERE id = $1)', [req.params.id]
    );
    if (deps.rows[0]?.c > 0) return res.status(409).json({ message: `Domain em uso por ${deps.rows[0].c} MCP App(s). Remova as dependências primeiro.` });
    const result = await pool.query('DELETE FROM domains WHERE id = $1 RETURNING id', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ message: 'Domain not found' });
    return res.json({ message: 'Domain deleted', id: req.params.id });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete domain', ...safeError(error) });
  }
});

// ─── Branding ────────────────────────────────────────────────────────────────

app.get('/api/branding', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('SELECT * FROM branding WHERE id = 1');
    if (!result.rowCount) {
      return res.json({
        eoiwTitle: 'OIW - Agent Workspace', eoiwLogoUrl: '/eng-logo.png',
        governanceTitle: 'Eng Context Server', governanceLogoUrl: '/eng-logo.png',
        headerColor: '#10b981', headerBorderColor: '#059669',
        btnGradientFrom: '#6366f1', btnGradientTo: '#818cf8',
      });
    }
    const row = result.rows[0];
    return res.json({
      eoiwTitle: row.eoiw_title,
      eoiwLogoUrl: row.eoiw_logo_url,
      governanceTitle: row.governance_title,
      governanceLogoUrl: row.governance_logo_url,
      headerColor: row.header_color,
      headerBorderColor: row.header_border_color,
      btnGradientFrom: row.btn_gradient_from,
      btnGradientTo: row.btn_gradient_to,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to get branding', ...safeError(error) });
  }
});

app.patch('/api/branding', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { eoiwTitle, eoiwLogoUrl, governanceTitle, governanceLogoUrl, headerColor, headerBorderColor, btnGradientFrom, btnGradientTo } = req.body;
    const sets = []; const vals = []; let idx = 1;
    if (eoiwTitle !== undefined) { sets.push(`eoiw_title = $${idx++}`); vals.push(eoiwTitle); }
    if (eoiwLogoUrl !== undefined) { sets.push(`eoiw_logo_url = $${idx++}`); vals.push(eoiwLogoUrl); }
    if (governanceTitle !== undefined) { sets.push(`governance_title = $${idx++}`); vals.push(governanceTitle); }
    if (governanceLogoUrl !== undefined) { sets.push(`governance_logo_url = $${idx++}`); vals.push(governanceLogoUrl); }
    if (headerColor !== undefined) { sets.push(`header_color = $${idx++}`); vals.push(headerColor); }
    if (headerBorderColor !== undefined) { sets.push(`header_border_color = $${idx++}`); vals.push(headerBorderColor); }
    if (btnGradientFrom !== undefined) { sets.push(`btn_gradient_from = $${idx++}`); vals.push(btnGradientFrom); }
    if (btnGradientTo !== undefined) { sets.push(`btn_gradient_to = $${idx++}`); vals.push(btnGradientTo); }
    if (sets.length === 0) return res.status(400).json({ message: 'No fields to update' });
    sets.push('updated_at = NOW()');
    const result = await pool.query(`UPDATE branding SET ${sets.join(', ')} WHERE id = 1 RETURNING *`, vals);
    const row = result.rows[0];
    return res.json({
      eoiwTitle: row.eoiw_title,
      eoiwLogoUrl: row.eoiw_logo_url,
      governanceTitle: row.governance_title,
      governanceLogoUrl: row.governance_logo_url,
      headerColor: row.header_color,
      headerBorderColor: row.header_border_color,
      btnGradientFrom: row.btn_gradient_from,
      btnGradientTo: row.btn_gradient_to,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update branding', ...safeError(error) });
  }
});

// ─── MCP Apps: CRUD ──────────────────────────────────────────────────────────

app.get('/api/mcp/apps', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    if (req.query.status) { params.push(req.query.status); conditions.push(`status = $${params.length}`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM mcp_apps ${where} ORDER BY created_at DESC`, params);
    return res.json({ items: result.rows, total: result.rowCount });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list MCP apps', ...safeError(error) });
  }
});

app.post('/api/mcp/apps', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, description, domain, product_key, llm_resource_key, system_prompt, config_json, app_version, intent_prompt_template, default_domain_code, intent_confidence_threshold, fallback_journey_code, ui_theme } = req.body;
    if (!name || !domain || !llm_resource_key) {
      return res.status(400).json({ message: 'name, domain, llm_resource_key are required' });
    }
    const result = await pool.query(
      `INSERT INTO mcp_apps (name, description, domain, product_key, llm_resource_key, system_prompt, config_json, app_version, intent_prompt_template, default_domain_code, intent_confidence_threshold, fallback_journey_code, ui_theme)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [name, description || null, domain, product_key || 'ALL', llm_resource_key, system_prompt || null, JSON.stringify(config_json || {}), app_version || 'v2', intent_prompt_template || null, default_domain_code || domain, intent_confidence_threshold || 0.4, fallback_journey_code || null, ui_theme || 'default']
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create MCP app', ...safeError(error) });
  }
});

app.get('/api/mcp/apps/:appId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!result.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get MCP app', ...safeError(error) });
  }
});

app.patch('/api/mcp/apps/:appId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, description, domain, product_key, llm_resource_key, system_prompt, config_json, status,
            intent_prompt_template, default_domain_code, intent_confidence_threshold, fallback_journey_code, ui_theme, app_version } = req.body;
    const result = await pool.query(
      `UPDATE mcp_apps SET
        name = COALESCE($2, name), description = COALESCE($3, description),
        domain = COALESCE($4, domain), product_key = COALESCE($5, product_key),
        llm_resource_key = COALESCE($6, llm_resource_key), system_prompt = COALESCE($7, system_prompt),
        config_json = COALESCE($8::jsonb, config_json), status = COALESCE($9, status),
        intent_prompt_template = COALESCE($10, intent_prompt_template),
        default_domain_code = COALESCE($11, default_domain_code),
        intent_confidence_threshold = COALESCE($12, intent_confidence_threshold),
        fallback_journey_code = COALESCE($13, fallback_journey_code),
        ui_theme = COALESCE($14, ui_theme),
        app_version = COALESCE($15, app_version),
        updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [req.params.appId, name, description, domain, product_key, llm_resource_key, system_prompt,
       config_json ? JSON.stringify(config_json) : null, status,
       intent_prompt_template, default_domain_code,
       intent_confidence_threshold !== undefined ? intent_confidence_threshold : null,
       fallback_journey_code, ui_theme, app_version]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update MCP app', ...safeError(error) });
  }
});

// ─── Classification Prompt Preview ──────────────────────────────────────────

app.get('/api/v2/classification-prompt-preview/:appId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const appResult = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!appResult.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    const mcpApp = appResult.rows[0];

    const domainCode = mcpApp.default_domain_code || mcpApp.domain;

    // Fetch active journeys for the domain
    let availableJourneys = [];
    try {
      const jResult = await pool.query(
        `SELECT j.name, j.domain FROM journeys j
         JOIN journey_versions v ON v.journey_id = j.id
         WHERE j.domain = $1 AND j.deleted_at IS NULL AND v.is_active = true AND v.status = 'ACTIVE'`,
        [domainCode]
      );
      availableJourneys = jResult.rows;
    } catch {}

    const journeyList = availableJourneys.length > 0
      ? `\nJORNADAS DISPONÍVEIS (retorne o nome EXATO em journey_name):\n${availableJourneys.map(j => `- "${j.name}"`).join('\n')}`
      : '';

    const appContext = mcpApp.intent_prompt_template || mcpApp.system_prompt || '';
    const resolvedPrompt = `Você é um classificador de intenções.
Analise a mensagem e retorne APENAS JSON com:
{
  "intent": "string (ex: consultar_dados, listar_produtos, abrir_chamado, verificar_disponibilidade)",
  "journey_name": "string (nome EXATO de uma das jornadas disponíveis, ou null se não for possível determinar)",
  "entities": { "chave": "valor extraído da mensagem" },
  "confidence": 0.0-1.0
}
IMPORTANTE: Extraia TODAS as entidades e identificadores mencionados na mensagem (qualquer número de documento, código, endereço, nome, referência, etc.) e inclua em "entities" como pares chave-valor. Use nomes descritivos em camelCase. Valores devem ser strings limpas.
Domínio: ${domainCode}.${journeyList}
${appContext ? `\nCONTEXTO DO APLICATIVO: ${appContext}` : ''}
Se a mensagem for uma saudação ou não tiver intenção clara, use intent "greeting" com confidence 0.3.
Se não houver jornadas disponíveis mas a intenção for clara, retorne o intent com confidence alta e journey_name null.`;

    return res.json({
      resolved_prompt: resolvedPrompt,
      dynamic_parts: {
        domain_code: domainCode,
        journey_list: journeyList,
        available_journeys: availableJourneys,
        app_context: appContext,
      },
      config: {
        intent_prompt_template: mcpApp.intent_prompt_template || '',
        system_prompt: mcpApp.system_prompt || '',
        intent_confidence_threshold: mcpApp.intent_confidence_threshold || 0.4,
        fallback_journey_code: mcpApp.fallback_journey_code || '',
        default_domain_code: mcpApp.default_domain_code || mcpApp.domain || '',
      },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to generate prompt preview', ...safeError(error) });
  }
});

// ─── MCP App AI Generate ─────────────────────────────────────────────────────

app.post('/api/mcp/apps/generate', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { appId, llmResourceKey, domain, appDescription, journeys, capabilities, appVersion } = req.body;
    if (!llmResourceKey || !domain) {
      return res.status(400).json({ message: 'llmResourceKey and domain are required' });
    }

    const journeyList = (journeys || []).map((j, i) =>
      `${i + 1}. Intent: "${j.journey_code}" — ${j.name}${j.description ? ` (${j.description})` : ''}`
    ).join('\n');

    const capabilityList = (capabilities || []).map((c, i) =>
      `${i + 1}. ${c.capability_key} — ${c.name}${c.description ? ` (${c.description})` : ''}`
    ).join('\n');

    const systemPrompt = `Você é um especialista em configuração de apps MCP (Multi-Channel Platform) para atendimento ao cliente.

Dado o domínio, as jornadas disponíveis e as capabilities, gere a configuração ideal para o app.

Retorne APENAS JSON válido com esta estrutura exata:
{
  "intent_prompt_template": "string",
  "intent_confidence_threshold": number,
  "fallback_journey_code": "string",
  "system_prompt": "string"
}

Regras para intent_prompt_template:
- DEVE conter a palavra "json" (exigência do OpenAI response_format)
- DEVE instruir o LLM a classificar a mensagem do usuário em um dos intents disponíveis
- DEVE listar CADA journey disponível como um intent possível, com seu journey_code e descrição
- DEVE instruir o LLM a retornar JSON com formato: { "intent": "journey_code", "confidence": 0.0-1.0, "entities": {} }
- O prompt deve ser em português do Brasil
- Deve ser detalhado o suficiente para o LLM entender o domínio e os intents

Regras para intent_confidence_threshold:
- Valor entre 0.0 e 1.0
- Para domínios com poucas jornadas (1-3): usar 0.5-0.6
- Para domínios com muitas jornadas (4+): usar 0.3-0.5
- Para domínios críticos (financeiro, saúde): usar valores mais altos (0.6+)

Regras para fallback_journey_code:
- Deve ser o journey_code da jornada mais genérica/abrangente
- Se houver uma jornada de "suporte geral" ou "atendimento genérico", use essa
- Se não houver opção óbvia, use a primeira jornada da lista

Regras para system_prompt:
- Deve descrever o papel do agente no domínio
- Deve ser em português do Brasil
- Deve mencionar as capacidades disponíveis
- Deve definir o tom de voz (profissional, amigável, técnico — baseado no domínio)`;

    const userPrompt = `Domínio: ${domain}
Descrição do App: ${appDescription || 'App MCP para o domínio ' + domain}
Versão: ${appVersion || 'v2'}

Jornadas disponíveis:
${journeyList || '(nenhuma jornada cadastrada)'}

Capabilities disponíveis:
${capabilityList || '(nenhuma capability cadastrada)'}

Gere a configuração otimizada para este app MCP.`;

    const result = await callLLM(llmResourceKey, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]);

    // Normalize result
    const generated = {
      intent_prompt_template: result.intent_prompt_template || '',
      intent_confidence_threshold: typeof result.intent_confidence_threshold === 'number' ? result.intent_confidence_threshold : 0.4,
      fallback_journey_code: result.fallback_journey_code || '',
      system_prompt: result.system_prompt || '',
    };

    return res.json(generated);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to generate MCP app config', ...safeError(error) });
  }
});

app.delete('/api/mcp/apps/:appId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const check = await pool.query('SELECT id, status FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!check.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    if (check.rows[0].status !== 'DRAFT') return res.status(400).json({ message: 'Only DRAFT apps can be deleted' });
    // Cascade delete: memory tables → events → sessions → links → app
    const sessionIds = await pool.query('SELECT id FROM mcp_sessions WHERE app_id = $1', [req.params.appId]);
    const sids = sessionIds.rows.map(r => r.id);
    if (sids.length > 0) {
      await pool.query('DELETE FROM memory_conversational WHERE session_id = ANY($1)', [sids]);
      await pool.query('DELETE FROM memory_journey_state WHERE session_id = ANY($1)', [sids]);
      await pool.query('DELETE FROM memory_operational_events WHERE session_id = ANY($1)', [sids]);
      await pool.query('DELETE FROM memory_customer WHERE source_session_id = ANY($1)', [sids]);
      await pool.query('DELETE FROM mcp_app_events WHERE session_id = ANY($1)', [sids]);
    }
    await pool.query('DELETE FROM mcp_sessions WHERE app_id = $1', [req.params.appId]);
    await pool.query('DELETE FROM ui_component_app_links WHERE app_id = $1', [req.params.appId]);
    await pool.query('DELETE FROM mcp_apps WHERE id = $1', [req.params.appId]);
    return res.json({ deleted: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete MCP app', ...safeError(error) });
  }
});

// ─── MCP Sessions ────────────────────────────────────────────────────────────

app.get('/api/mcp/apps/:appId/sessions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      `SELECT id, app_id, customer_cpf, current_stage_key, status, created_at, updated_at
       FROM mcp_sessions WHERE app_id = $1 ORDER BY updated_at DESC LIMIT 20`,
      [req.params.appId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list sessions', ...safeError(error) });
  }
});

app.delete('/api/mcp/apps/:appId/sessions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const sessionIds = await pool.query('SELECT id FROM mcp_sessions WHERE app_id = $1', [req.params.appId]);
    if (sessionIds.rowCount) {
      const ids = sessionIds.rows.map(r => r.id);
      await pool.query('DELETE FROM mcp_app_events WHERE session_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM memory_conversational WHERE session_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM memory_journey_state WHERE session_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM memory_operational_events WHERE session_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM memory_customer WHERE source_session_id = ANY($1)', [ids]);
    }
    const result = await pool.query('DELETE FROM mcp_sessions WHERE app_id = $1', [req.params.appId]);
    return res.json({ deleted: result.rowCount });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to clear sessions', ...safeError(error) });
  }
});

app.post('/api/mcp/apps/:appId/sessions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { customer_cpf } = req.body || {};
    const result = await pool.query(
      `INSERT INTO mcp_sessions (app_id, customer_cpf) VALUES ($1, $2) RETURNING *`,
      [req.params.appId, customer_cpf || null]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create session', ...safeError(error) });
  }
});

app.get('/api/mcp/apps/:appId/sessions/:sessionId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
      [req.params.sessionId, req.params.appId]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Session not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get session', ...safeError(error) });
  }
});

// ─── Variable helpers: JSONPath get/set + variable reference resolution ──────
function getByPath(source, path) {
  if (!path || typeof path !== 'string') return undefined;
  const normalized = path.replace(/^\$\./, '');
  if (!normalized) return source;
  return normalized.split('.').reduce((acc, key) => {
    if (acc === null || acc === undefined) return undefined;
    return acc[key];
  }, source);
}

function setByPath(target, path, value) {
  const normalized = path.replace(/^\$\./, '');
  const parts = normalized.split('.');
  let cursor = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
    cursor = cursor[key];
  }
  cursor[parts[parts.length - 1]] = value;
  return target;
}

function resolveVariableRefs(input, variables) {
  const resolved = {};
  for (const [key, val] of Object.entries(input)) {
    if (typeof val === 'string' && val.startsWith('$session.')) {
      resolved[key] = getByPath(variables.session, val.slice('$session.'.length));
    } else if (typeof val === 'string' && val.startsWith('$journey.')) {
      resolved[key] = getByPath(variables.journey, val.slice('$journey.'.length));
    } else {
      resolved[key] = val;
    }
  }
  return resolved;
}

/**
 * Resolve inputMapping rules at runtime — handles all 5 source types including
 * STEP_OUTPUT which the JourneyDesigner can't resolve at resolve-time.
 *
 * @param {Array} mappings - inputMapping array from stage capability config
 * @param {Object} ctx - Runtime context
 * @param {Object} ctx.context   - Session context + request entities
 * @param {Object} ctx.variables - { session: {}, journey: {} }
 * @param {Object} ctx.stepOutputs - Previous capability outputs keyed by capabilityKey
 * @returns {Object} Resolved input object for the capability
 */
function resolveInputMapping(mappings, ctx) {
  const result = {};
  for (const m of mappings) {
    let value;
    if (m.source === 'CONTEXT') {
      value = getByPath(ctx.context || {}, m.path);
    } else if (m.source === 'CONSTANT') {
      value = m.value;
    } else if (m.source === 'STEP_OUTPUT') {
      value = getByPath(ctx.stepOutputs || {}, m.path);
    } else if (m.source === 'SESSION_VAR') {
      value = getByPath((ctx.variables || {}).session || {}, m.path);
    } else if (m.source === 'JOURNEY_VAR') {
      value = getByPath((ctx.variables || {}).journey || {}, m.path);
    }
    // Strip "input." prefix from target — matches JourneyDesigner's setByPath behavior
    const target = (m.target || '').replace(/^input\./, '');
    if (target) {
      setByPath(result, target, value);
      console.log(`[resolveInputMapping] ${m.source}${m.path ? '(' + m.path + ')' : ''} → ${target} = ${JSON.stringify(value)}`);
    }
  }
  return result;
}

function applyOutputMappings(outputMappings, mergedOutput, variables) {
  for (const mapping of outputMappings) {
    const sourcePath = (mapping.source || '').replace(/^\$\./, '');
    const value = getByPath(mergedOutput, sourcePath);
    if (value === undefined && mapping.required) {
      console.warn(`[engine] TRANSFORM required mapping failed: ${mapping.source} → ${mapping.target}`);
      continue;
    }
    if (mapping.target.startsWith('$session.')) {
      setByPath(variables.session, mapping.target.slice('$session.'.length), value);
    } else if (mapping.target.startsWith('$journey.')) {
      setByPath(variables.journey, mapping.target.slice('$journey.'.length), value);
    }
    console.log(`[engine] TRANSFORM: ${mapping.source} → ${mapping.target} = ${JSON.stringify(value)}`);
  }
}

// ─── MCP Process: intent → journey → capabilities → response ────────────────

app.post('/api/mcp/apps/:appId/process', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { message, sessionId, customerCpf } = req.body;
    if (!message) return res.status(400).json({ message: 'message is required' });

    // 1. Load app
    const appResult = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!appResult.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    const app = appResult.rows[0];

    // 2. Load or create session
    let session;
    if (sessionId) {
      const sResult = await pool.query('SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2', [sessionId, app.id]);
      session = sResult.rows[0];
    }
    if (!session) {
      const sResult = await pool.query(
        `INSERT INTO mcp_sessions (app_id, customer_cpf) VALUES ($1, $2) RETURNING *`,
        [app.id, customerCpf || null]
      );
      session = sResult.rows[0];
    }
    if (customerCpf && !session.customer_cpf) {
      await pool.query('UPDATE mcp_sessions SET customer_cpf = $2 WHERE id = $1', [session.id, customerCpf]);
      session.customer_cpf = customerCpf;
    }

    const history = session.history_json || [];

    // 2b. Load structured memory
    let mem = null;
    let contextPack = '';
    if (memory) {
      try {
        const entityId = session.context_json?._primary_entity_id || null;
        mem = await memory.loadMemory(session.id, entityId);
        contextPack = memory.buildContextPack(mem, app, null);
      } catch (memErr) {
        console.error('Memory load error:', memErr.message);
      }
    }

    // 3. Intent classification via LLM
    const classificationPrompt = app.system_prompt || `Você é um classificador de intenções.
Analise a mensagem e retorne APENAS JSON com:
{
  "intent": "string",
  "product": "string (produto mencionado ou null)",
  "entities": { "chave": "valor extraído da mensagem" },
  "confidence": 0.0-1.0
}
IMPORTANTE: Extraia TODAS as entidades e identificadores mencionados na mensagem como pares chave-valor em "entities". Use nomes descritivos em camelCase. Valores devem ser strings limpas.
Domínio: ${app.domain}.
Se a mensagem for uma saudação ou não tiver intenção clara, use intent "greeting" com confidence 0.3.`;

    let intentResult;
    const classificationStart = Date.now();
    try {
      const llmMessages = [
        { role: 'system', content: classificationPrompt + contextPack },
        ...history.slice(-10).map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: message }
      ];
      intentResult = await callLLM(app.llm_resource_key, llmMessages);
      if (memory) {
        memory.logOperationalEvent(session.id, 'llm.intent_classification', {
          intent: intentResult.intent, confidence: intentResult.confidence, entities: intentResult.entities
        }, Date.now() - classificationStart).catch(() => {});
      }
    } catch (llmErr) {
      // LLM failed — return graceful fallback
      const fallbackMsg = `Não consegui processar sua mensagem. Erro na classificação: ${llmErr.message}`;
      const newHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: fallbackMsg }];
      await pool.query('UPDATE mcp_sessions SET history_json = $2::jsonb, updated_at = NOW() WHERE id = $1', [session.id, JSON.stringify(newHistory)]);
      if (memory) memory.logOperationalEvent(session.id, 'llm.intent_classification', { error: llmErr.message }, Date.now() - classificationStart).catch(() => {});
      return res.json({ sessionId: session.id, message: fallbackMsg, intent: null, journey: null, capabilities: [], actions: [], transitions: [] });
    }

    // 4. Low confidence or greeting
    if (!intentResult.intent || intentResult.confidence < 0.4 || intentResult.intent === 'greeting') {
      const clarificationMsg = intentResult.intent === 'greeting'
        ? 'Olá! Como posso ajudar? Descreva o que precisa.'
        : 'Não entendi com clareza. Pode descrever melhor o problema do cliente?';
      const newHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: clarificationMsg }];
      await pool.query('UPDATE mcp_sessions SET history_json = $2::jsonb, updated_at = NOW() WHERE id = $1', [session.id, JSON.stringify(newHistory)]);
      return res.json({ sessionId: session.id, message: clarificationMsg, intent: intentResult, journey: null, capabilities: [], actions: [], transitions: [] });
    }

    // 5. Journey resolution
    let journeyResult = null;
    let capabilities = [];
    let actions = [];
    let transitions = [];

    try {
      const journeyUrl = `${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`;
      const journeyRes = await fetch(journeyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
        body: JSON.stringify({
          domain: app.domain,
          journeyName: intentResult.journey_name || null,
          actorRole: 'agent',
          channel: 'chat',
          intent: intentResult.intent,
          stageHint: session.current_stage_key || null,
          context: { ...(session.context_json || {}), ...(intentResult.entities || {}) }
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (journeyRes.ok) {
        journeyResult = await journeyRes.json();
      }
    } catch (journeyErr) {
      // Journey resolution failed — continue without it
      console.error('Journey resolve error:', journeyErr.message);
      if (memory) memory.logOperationalEvent(session.id, 'journey.resolve_failed', { error: journeyErr.message }).catch(() => {});
    }

    // Log journey resolution
    if (memory && journeyResult) {
      memory.logOperationalEvent(session.id, 'journey.resolved', {
        journeyId: journeyResult.journey?.id, stageKey: journeyResult.stage?.stageKey,
        stepsCount: journeyResult.executionBlueprint?.steps?.length || 0
      }).catch(() => {});
    }

    // 6. Execute capabilities from blueprint
    if (journeyResult?.executionBlueprint?.steps?.length) {
      for (const step of journeyResult.executionBlueprint.steps) {
        try {
          const execUrl = `${INTERNAL_SERVICE_MAP.registry}/execute`;
          const execRes = await fetch(execUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
            body: JSON.stringify({
              capability_key: step.capabilityKey,
              version: step.resolvedVersion || null,
              invocation_source: 'mcp',
              correlation_id: session.id,
              input_json: { ...(session.context_json || {}), ...(intentResult.entities || {}), ...(step.inputPreview || {}) },
              requested_by: 'mcp-app'
            }),
            signal: AbortSignal.timeout(15000)
          });
          const execData = await execRes.json();
          const capEntry = {
            capabilityKey: step.capabilityKey,
            status: execData.status || (execRes.ok ? 'SUCCEEDED' : 'FAILED'),
            duration_ms: execData.duration_ms,
            output: execData.output_json || execData
          };
          capabilities.push(capEntry);
          if (memory) memory.logOperationalEvent(session.id, capEntry.status === 'SUCCEEDED' ? 'capability.executed' : 'capability.failed', {
            capabilityKey: step.capabilityKey, duration_ms: capEntry.duration_ms
          }, capEntry.duration_ms).catch(() => {});
        } catch (execErr) {
          capabilities.push({ capabilityKey: step.capabilityKey, status: 'FAILED', error: execErr.message });
          if (memory) memory.logOperationalEvent(session.id, 'capability.failed', { capabilityKey: step.capabilityKey, error: execErr.message }).catch(() => {});
        }
      }
    }

    // Extract transitions from journey result
    if (journeyResult?.executionBlueprint?.transitionCandidates) {
      transitions = journeyResult.executionBlueprint.transitionCandidates.map(t => ({
        to: t.to,
        description: t.description || t.to,
        priority: t.priority,
        conditionPass: t.conditionPass
      }));
    }

    // Build actions from next stage capabilities (transition targets)
    if (journeyResult?.stage) {
      // Suggest capabilities that weren't executed (manual approval gate or next stage)
      const executedKeys = new Set(capabilities.map(c => c.capabilityKey));
      const allSteps = journeyResult.executionBlueprint?.steps || [];
      for (const step of allSteps) {
        if (!executedKeys.has(step.capabilityKey) && step.gate?.type === 'MANUAL_APPROVAL') {
          actions.push({ label: step.capabilityKey.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), capability: step.capabilityKey });
        }
      }
    }

    // 7. Build response message using LLM
    let responseMessage = 'Processamento concluído.';
    try {
      const summaryMessages = [
        {
          role: 'system',
          content: `Resuma os resultados das capabilities executadas em uma mensagem clara e curta para o atendente, em português.
Inclua dados relevantes encontrados (nome do cliente, status do modem, faturas pendentes, etc).
Se houve falha em alguma capability, mencione.
Retorne JSON: { "message": "string", "suggestedActions": ["string"] }`
        },
        {
          role: 'user',
          content: JSON.stringify({
            intent: intentResult,
            journey: journeyResult ? { name: journeyResult.journey?.name, stage: journeyResult.stage?.stageName } : null,
            capabilities: capabilities.map(c => ({ key: c.capabilityKey, status: c.status, output: c.output }))
          })
        }
      ];
      const summary = await callLLM(app.llm_resource_key, summaryMessages);
      responseMessage = summary.message || responseMessage;
      if (summary.suggestedActions?.length) {
        for (const a of summary.suggestedActions) {
          if (!actions.find(x => x.label === a)) actions.push({ label: a, capability: null });
        }
      }
    } catch (summaryErr) {
      // Fallback: just describe what happened
      const succeeded = capabilities.filter(c => c.status === 'SUCCEEDED').length;
      const failed = capabilities.filter(c => c.status === 'FAILED').length;
      responseMessage = `Intent: ${intentResult.intent} (${(intentResult.confidence * 100).toFixed(0)}%). ${succeeded} capabilities executadas${failed ? `, ${failed} falhas` : ''}.`;
    }

    // 8. Update session
    const newHistory = [
      ...history,
      { role: 'user', content: message },
      { role: 'assistant', content: responseMessage, meta: { intent: intentResult, capabilities: capabilities.map(c => ({ key: c.capabilityKey, status: c.status })) } }
    ];
    const newContext = { ...(session.context_json || {}), ...(intentResult.entities || {}) };
    for (const cap of capabilities) {
      if (cap.status === 'SUCCEEDED' && cap.output) {
        newContext[cap.capabilityKey] = cap.output;
      }
    }
    // V1: apply TRANSFORM output mappings if applicable
    const v1Variables = session.variables_json || { session: {}, journey: {} };
    if (!v1Variables.session) v1Variables.session = {};
    if (!v1Variables.journey) v1Variables.journey = {};
    if (journeyResult?.stage?.stageType === 'TRANSFORM' && journeyResult?.stage?.outputMapping?.length) {
      const v1Outputs = {};
      for (const cap of capabilities) {
        if (cap.status === 'SUCCEEDED' && cap.output) {
          Object.assign(v1Outputs, cap.output);
          if (cap.output.body && typeof cap.output.body === 'object') Object.assign(v1Outputs, cap.output.body);
        }
      }
      applyOutputMappings(journeyResult.stage.outputMapping, v1Outputs, v1Variables);
    }
    const newStage = journeyResult?.stage?.stageKey || session.current_stage_key;
    const newJourneyIdV1 = journeyResult?.journey?.id || session.current_journey_id;
    if (newJourneyIdV1 && newJourneyIdV1 !== session.current_journey_id) v1Variables.journey = {};
    await pool.query(
      `UPDATE mcp_sessions SET history_json = $2::jsonb, context_json = $3::jsonb, current_stage_key = $4,
       current_journey_id = $5, variables_json = $6::jsonb, updated_at = NOW() WHERE id = $1`,
      [session.id, JSON.stringify(newHistory), JSON.stringify(newContext), newStage, newJourneyIdV1, JSON.stringify(v1Variables)]
    );

    // 8b. Persist structured memory (non-blocking)
    if (memory) {
      const turnIndex = history.length;
      const memOps = [
        memory.saveConversationalMemory(session.id, {
          turnIndex, role: 'user', content: message,
          intent: intentResult?.intent, confidence: intentResult?.confidence
        }),
        memory.saveConversationalMemory(session.id, {
          turnIndex: turnIndex + 1, role: 'assistant', content: responseMessage,
          capabilitiesUsed: capabilities.filter(c => c.status === 'SUCCEEDED').map(c => c.capabilityKey),
          journeyStage: newStage
        })
      ];
      if (journeyResult?.stage) {
        memOps.push(memory.saveJourneyState(session.id, journeyResult, capabilities, session.current_stage_key));
      }
      const entityId = newContext.cpf || newContext.customerId || newContext._primary_entity_id || null;
      if (entityId) {
        memOps.push(memory.updateCustomerMemory(entityId, session.id, intentResult, capabilities));
      }
      // Summarize if conversation is getting long
      if (turnIndex > 15) {
        memOps.push(memory.summarizeOlderTurns(session.id, (msgs) => callLLM(app.llm_resource_key, msgs)));
      }
      Promise.all(memOps).catch(err => console.error('Memory persist error:', err.message));
    }

    // 9. Return structured response
    const memoryMeta = mem ? {
      turnCount: (mem.conversational.turnCount || 0) + 2,
      customerMemoryItems: Object.keys(mem.customer.learnedFacts || {}).length + Object.keys(mem.customer.riskFlags || {}).length,
      journeyStagesVisited: mem.journeyState.stagesVisited?.length || 0
    } : null;

    return res.json({
      sessionId: session.id,
      message: responseMessage,
      intent: intentResult,
      journey: journeyResult ? {
        journeyId: journeyResult.journey?.id,
        journeyName: journeyResult.journey?.name,
        currentStage: journeyResult.stage?.stageKey,
        stageName: journeyResult.stage?.stageName,
        stageType: journeyResult.stage?.stageType
      } : null,
      capabilities,
      actions,
      transitions,
      memory: memoryMeta
    });
  } catch (error) {
    return res.status(500).json({ message: 'MCP processing failed', ...safeError(error) });
  }
});

// ─── MCP Action: execute a specific capability from UI button ────────────────

app.post('/api/mcp/apps/:appId/sessions/:sessionId/action', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { capabilityKey, input } = req.body;
    if (!capabilityKey) return res.status(400).json({ message: 'capabilityKey is required' });

    const sessionResult = await pool.query(
      'SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2',
      [req.params.sessionId, req.params.appId]
    );
    if (!sessionResult.rowCount) return res.status(404).json({ message: 'Session not found' });
    const session = sessionResult.rows[0];

    // Execute the capability
    const execUrl = `${INTERNAL_SERVICE_MAP.registry}/execute`;
    const execRes = await fetch(execUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
      body: JSON.stringify({
        capability_key: capabilityKey,
        invocation_source: 'mcp',
        correlation_id: session.id,
        input_json: input || {},
        requested_by: 'mcp-app'
      }),
      signal: AbortSignal.timeout(15000)
    });
    const execData = await execRes.json();

    const capResult = {
      capabilityKey,
      status: execData.status || (execRes.ok ? 'SUCCEEDED' : 'FAILED'),
      duration_ms: execData.duration_ms,
      output: execData.output_json || execData
    };

    // Update session context
    const newContext = { ...(session.context_json || {}) };
    if (capResult.status === 'SUCCEEDED' && capResult.output) {
      newContext[capabilityKey] = capResult.output;
    }
    const history = session.history_json || [];
    const newHistory = [...history, { role: 'system', content: `Ação executada: ${capabilityKey} → ${capResult.status}`, meta: { capability: capResult } }];
    await pool.query(
      'UPDATE mcp_sessions SET context_json = $2::jsonb, history_json = $3::jsonb, updated_at = NOW() WHERE id = $1',
      [session.id, JSON.stringify(newContext), JSON.stringify(newHistory)]
    );

    return res.json({ sessionId: session.id, capability: capResult });
  } catch (error) {
    return res.status(500).json({ message: 'Action execution failed', ...safeError(error) });
  }
});

// ─── Memory API: session memory viewer ───────────────────────────────────────

app.get('/api/mcp/apps/:appId/sessions/:sessionId/memory', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  if (!memory) return res.status(501).json({ message: 'Memory layer not available' });
  try {
    const sessionResult = await pool.query(
      'SELECT id FROM mcp_sessions WHERE id = $1 AND app_id = $2',
      [req.params.sessionId, req.params.appId]
    );
    if (!sessionResult.rowCount) return res.status(404).json({ message: 'Session not found' });
    const data = await memory.getSessionMemory(req.params.sessionId);
    return res.json(data);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load session memory', ...safeError(error) });
  }
});

// ─── Memory API: customer memory profile ─────────────────────────────────────

app.get('/api/mcp/customers/:cpf/memory', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  if (!memory) return res.status(501).json({ message: 'Memory layer not available' });
  try {
    const data = await memory.getCustomerMemory(req.params.cpf);
    return res.json(data);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load customer memory', ...safeError(error) });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// ─── MCP V2: Journey-Driven with Dynamic UI ─────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

// Helper: log event to mcp_app_events
async function logAppEvent(sessionId, eventType, eventData, durationMs) {
  if (!pool) return;
  pool.query(
    'INSERT INTO mcp_app_events (session_id, event_type, event_data, duration_ms) VALUES ($1, $2, $3::jsonb, $4)',
    [sessionId, eventType, JSON.stringify(eventData || {}), durationMs || null]
  ).catch(e => console.error('logAppEvent error:', e.message));
}

// Helper: resolve UI component from ui-component-registry by capability_key
async function resolveUIComponent({ domainCode, journeyCode, stageCode, capabilityCode }) {
  try {
    // 1. List all components and find one matching the capability_key
    const listUrl = `${INTERNAL_SERVICE_MAP.uicomponents}/api/components`;
    const listRes = await fetch(listUrl, {
      headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
      signal: AbortSignal.timeout(5000)
    });
    if (!listRes.ok) return null;
    const listData = await listRes.json();
    const components = listData.items || listData;

    // Find component by capability_key, with optional domain filtering
    let match = components.find(c =>
      c.capability_key === capabilityCode && c.has_active !== '0'
    );
    if (!match) {
      match = components.find(c => c.capability_key === capabilityCode);
    }
    if (!match) return null;

    // 2. Get the active version with schema + contract
    const versionsUrl = `${INTERNAL_SERVICE_MAP.uicomponents}/api/components/${match.id}/versions`;
    const verRes = await fetch(versionsUrl, {
      headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
      signal: AbortSignal.timeout(5000)
    });
    if (!verRes.ok) return null;
    const verData = await verRes.json();
    const versions = verData.items || verData;
    const activeVer = versions.find(v => v.status === 'ACTIVE' || v.is_active) || versions[0];
    if (!activeVer) return null;

    // 3. Get version detail (includes actions)
    let actions = [];
    try {
      const detailUrl = `${INTERNAL_SERVICE_MAP.uicomponents}/api/components/${match.id}/versions/${activeVer.id}`;
      const detailRes = await fetch(detailUrl, {
        headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-app' },
        signal: AbortSignal.timeout(3000)
      });
      if (detailRes.ok) {
        const detail = await detailRes.json();
        actions = (detail.actions || []).map(a => ({
          action_key: a.action_key,
          label: a.label,
          style: a.style || 'primary',
          capability_code: a.capability_key,
          requires_confirmation: a.confirmation_required || false,
          input_schema: a.input_schema_json || {}
        }));
      }
    } catch (e) {
      console.error('[resolveUIComponent] Actions fetch error:', e.message);
    }

    return {
      component_code: match.component_code,
      component_version: activeVer.version,
      schema_json: activeVer.schema_json || {},
      ui_contract: activeVer.ui_contract_json || { sections: [] },
      actions,
      score: 100
    };
  } catch (err) {
    console.error('[resolveUIComponent] Error:', err.message);
    return null;
  }
}

// Helper: normalize capability output keys to match UI component schema
// Converts camelCase keys to snake_case and maps them to schema properties
function normalizeOutputForSchema(output, schema) {
  if (!output || !schema || !schema.properties) return output;
  const schemaKeys = Object.keys(schema.properties);
  if (schemaKeys.length === 0) return output;

  const toSnake = (s) => s.replace(/([A-Z])/g, '_$1').toLowerCase();
  const normalized = {};
  const schemaKeySet = new Set(schemaKeys);

  for (const [key, val] of Object.entries(output)) {
    if (schemaKeySet.has(key)) {
      // Key already matches schema
      normalized[key] = val;
    } else {
      // Try snake_case conversion
      const snaked = toSnake(key);
      if (schemaKeySet.has(snaked)) {
        normalized[snaked] = val;
      } else {
        // Keep original key
        normalized[key] = val;
      }
    }
  }
  return normalized;
}

// Helper: build V2 UI response block from UI resolver result + capability data
function buildUIBlock(uiResult, capabilityOutputs, actions) {
  if (!uiResult || (!uiResult.component && !uiResult.component_code)) {
    // Auto-generate smart contract from data shape
    const sections = [];
    const headerFields = [];
    const labelOf = (k) => k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    for (const [key, val] of Object.entries(capabilityOutputs || {})) {
      if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
        const cols = Object.keys(val[0]).filter(k => typeof val[0][k] !== 'object');
        sections.push({ type: 'TABLE', title: labelOf(key), fields: cols.map(k => ({ key: k, label: labelOf(k) })), data_key: key });
      } else if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
        sections.push({ type: 'DETAIL', title: labelOf(key), fields: Object.keys(val).filter(k => typeof val[k] !== 'object').map(k => ({ key: `${key}.${k}`, label: labelOf(k) })) });
      } else {
        headerFields.push({ key, label: labelOf(key) });
      }
    }
    if (headerFields.length > 0) sections.unshift({ type: 'HEADER', fields: headerFields });
    if (sections.length === 0) sections.push({ type: 'DETAIL', fields: Object.keys(capabilityOutputs || {}).map(k => ({ key: k, label: k })) });
    return {
      component: 'AutoPanel',
      version: '1.0.0',
      schema: {},
      contract: { sections },
      data: capabilityOutputs || {},
      actions: actions || [],
      resolver_score: 0
    };
  }
  // Support both nested (uiResult.component.x) and flat (uiResult.component_code) formats
  const comp = uiResult.component || uiResult;
  const schema = comp.schemaJson || comp.schema_json || {};
  const normalizedData = normalizeOutputForSchema(capabilityOutputs || {}, schema);
  // Merge: explicit actions take priority, then component actions as fallback
  const resolvedActions = (actions && actions.length > 0) ? actions : (comp.actions || []);
  return {
    component: comp.componentCode || comp.component_code,
    version: comp.componentVersion || comp.component_version || '1.0.0',
    schema,
    contract: comp.contractJson || comp.ui_contract || comp.contract_json || { sections: [] },
    data: normalizedData,
    actions: resolvedActions,
    resolver_score: uiResult.binding?.score || uiResult.score || 0
  };
}

// ─── V2 Session: create or resume ────────────────────────────────────────────

app.post('/api/v2/mcp-apps/:appId/sessions', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    // API key auth for external access
    const auth = await authenticateApiKey(req);
    if (auth?.error) return res.status(auth.status).json({ message: auth.error });
    if (auth && auth.appId !== req.params.appId) return res.status(403).json({ message: 'API key not authorized for this app' });

    // If no API key, try Bearer JWT (internal proxy calls)
    if (!auth) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!token) return res.status(401).json({ message: 'Authentication required' });
      try {
        req.user = jwt.verify(token, JWT_SECRET);
      } catch (err) {
        return res.status(401).json({ message: 'Invalid token' });
      }
    }

    const { customer_cpf, channel, product_key, journey_code } = req.body;

    // Validate app exists
    const appResult = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!appResult.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    const mcpApp = appResult.rows[0];

    // Try to resume existing active session for this CPF
    if (customer_cpf) {
      const existing = await pool.query(
        `SELECT * FROM mcp_sessions WHERE app_id = $1 AND customer_cpf = $2 AND status = 'ACTIVE' ORDER BY updated_at DESC LIMIT 1`,
        [mcpApp.id, customer_cpf]
      );
      if (existing.rowCount) {
        const session = existing.rows[0];
        return res.json({ session_id: session.id, status: session.status, resumed: true, journey_state: session.journey_code ? { journey_code: session.journey_code, journey_version: session.journey_version, stage_code: session.current_stage_key } : null });
      }
    }

    // Create new session
    const newSession = await pool.query(
      `INSERT INTO mcp_sessions (app_id, customer_cpf, channel) VALUES ($1, $2, $3) RETURNING *`,
      [mcpApp.id, customer_cpf || null, channel || 'web']
    );
    const session = newSession.rows[0];

    // Pre-set journey if requested (used by Console test UI)
    if (journey_code) {
      const domainCode = mcpApp.default_domain_code || mcpApp.domain;
      const jResult = await pool.query(
        `SELECT j.id, j.name, v.version FROM journeys j
         JOIN journey_versions v ON v.journey_id = j.id
         WHERE j.name = $1 AND j.domain = $2 AND v.is_active = true AND v.status = 'ACTIVE'
         LIMIT 1`,
        [journey_code, domainCode]
      );
      if (jResult.rowCount) {
        const j = jResult.rows[0];
        await pool.query(
          'UPDATE mcp_sessions SET current_journey_id = $2, journey_code = $3, journey_version = $4 WHERE id = $1',
          [session.id, j.id, j.name, j.version]
        );
        return res.json({
          session_id: session.id, status: 'ACTIVE', resumed: false,
          journey_state: { journey_code: j.name, journey_version: j.version, stage_code: null }
        });
      }
    }

    return res.json({ session_id: session.id, status: session.status, resumed: false, journey_state: null });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create V2 session', ...safeError(error) });
  }
});

// ─── Token Usage Analytics ──────────────────────────────────────────────────

app.get('/api/token-usage', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const days = Math.min(parseInt(req.query.days) || 30, 365);
    const appId = req.query.app_id || null;
    const purpose = req.query.purpose || null;
    const limit = Math.min(parseInt(req.query.limit) || 200, 1000);
    const offset = parseInt(req.query.offset) || 0;

    // Build dynamic WHERE clauses
    const conditions = ["event_type = 'llm_call'", `created_at >= NOW() - INTERVAL '${days} days'`];
    const params = [];
    let paramIdx = 1;
    if (appId) { conditions.push(`event_data->>'app_id' = $${paramIdx}`); params.push(appId); paramIdx++; }
    if (purpose) { conditions.push(`event_data->>'purpose' = $${paramIdx}`); params.push(purpose); paramIdx++; }
    const where = conditions.join(' AND ');

    // Items (paginated)
    const itemsQuery = await pool.query(
      `SELECT id, session_id, event_data, duration_ms, created_at
       FROM mcp_app_events WHERE ${where}
       ORDER BY created_at DESC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
      [...params, limit, offset]
    );

    // Summary aggregation
    const summaryQuery = await pool.query(
      `SELECT
         COUNT(*)::int AS total_calls,
         COALESCE(SUM((event_data->>'tokens_in')::int), 0) AS total_in,
         COALESCE(SUM((event_data->>'tokens_out')::int), 0) AS total_out,
         COALESCE(SUM((event_data->>'total_tokens')::int), 0) AS total_tokens
       FROM mcp_app_events WHERE ${where}`,
      params
    );

    // Daily aggregation for chart
    const dailyQuery = await pool.query(
      `SELECT
         DATE(created_at) AS date,
         COUNT(*)::int AS calls,
         COALESCE(SUM((event_data->>'tokens_in')::int), 0) AS tokens_in,
         COALESCE(SUM((event_data->>'tokens_out')::int), 0) AS tokens_out
       FROM mcp_app_events WHERE ${where}
       GROUP BY DATE(created_at) ORDER BY date`,
      params
    );

    const items = itemsQuery.rows.map(r => ({
      id: r.id,
      session_id: r.session_id,
      purpose: r.event_data?.purpose,
      model: r.event_data?.model,
      tokens_in: r.event_data?.tokens_in || 0,
      tokens_out: r.event_data?.tokens_out || 0,
      total_tokens: r.event_data?.total_tokens || 0,
      app_id: r.event_data?.app_id,
      capability_key: r.event_data?.capability_key,
      created_at: r.created_at
    }));

    return res.json({
      items,
      summary: summaryQuery.rows[0],
      daily: dailyQuery.rows,
      pagination: { limit, offset, total: summaryQuery.rows[0]?.total_calls || 0 }
    });
  } catch (error) {
    console.error('[Token Usage] Error:', error.message);
    return res.status(500).json({ message: 'Failed to fetch token usage', ...safeError(error) });
  }
});

// ─── V2 Message: intent → journey → capabilities → UI resolve → response ────

app.post('/api/v2/mcp-apps/:appId/sessions/:sessionId/message', llmLimiter, async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    // API key auth for external access
    const auth = await authenticateApiKey(req);
    if (auth?.error) return res.status(auth.status).json({ message: auth.error });
    if (auth && auth.appId !== req.params.appId) return res.status(403).json({ message: 'API key not authorized for this app' });

    // If no API key, try Bearer JWT (internal proxy calls)
    if (!auth) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!token) return res.status(401).json({ message: 'Authentication required' });
      try {
        req.user = jwt.verify(token, JWT_SECRET);
      } catch (err) {
        return res.status(401).json({ message: 'Invalid token' });
      }
    }

    const { message, customerCpf } = req.body;
    if (!message) return res.status(400).json({ message: 'message is required' });

    // 1. Load app
    const appResult = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [req.params.appId]);
    if (!appResult.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    const mcpApp = appResult.rows[0];

    // 2. Load session
    const sResult = await pool.query('SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2', [req.params.sessionId, mcpApp.id]);
    if (!sResult.rowCount) return res.status(404).json({ message: 'Session not found' });
    const session = sResult.rows[0];

    // Bind CPF if provided and not yet bound
    if (customerCpf && !session.customer_cpf) {
      await pool.query('UPDATE mcp_sessions SET customer_cpf = $2 WHERE id = $1', [session.id, customerCpf]);
      session.customer_cpf = customerCpf;
    }

    const history = session.history_json || [];

    // ─── Tool-driven path (behind feature flag) ────
    // Uses buildToolDrivenSystemPrompt for dynamic, per-app system prompts.
    // LLM discovers context via tools (get_session_context, get_app_context).
    // No hardcoded greetings, entity knowledge, or domain-specific text.
    // Response schema matches old handler for frontend compatibility.
    if (process.env.USE_TOOL_LOOP === 'true') {
      const toolContext = {
        appId: mcpApp.id,
        sessionId: session.id,
        pool,
        services: INTERNAL_SERVICE_MAP,
        domainCode: mcpApp.default_domain_code || mcpApp.domain,
        channel: session.channel || 'web',
        journeyName: session.context_json?._last_journey_name || null,
        userRole: req.user?.studio_role || req.user?.role || 'operator',
        userId: req.user?.sub || 'mcp-system',
        getEmbedding,
      };

      const sessionHints = {};
      if (session.journey_code) sessionHints.journey_code = session.journey_code;

      // Load available journeys so the LLM can switch when user intent changes
      try {
        const journeyRes = await fetch(
          `${INTERNAL_SERVICE_MAP.journey}/api/journeys?domain=${encodeURIComponent(mcpApp.default_domain_code || mcpApp.domain)}`,
          { headers: { 'x-role': 'operator', 'x-actor-id': 'mcp-engine' }, signal: AbortSignal.timeout(5000) }
        );
        if (journeyRes.ok) {
          const journeyData = await journeyRes.json();
          const journeys = (journeyData.items || []).map(j => ({
            id: j.id,
            name: j.name,
            description: j.description || null
          }));
          if (journeys.length > 0) sessionHints.availableJourneys = journeys;
        }
      } catch (jErr) {
        console.error('[V2 tool-driven] Failed to load journeys:', jErr.message);
      }

      // Load available capabilities so the LLM knows exact capability_key values
      try {
        const capQuery = await pool.query(
          `SELECT DISTINCT ON (c.capability_key) c.capability_key, c.display_name,
                  cv.input_schema_json
           FROM capabilities c
           JOIN capability_versions cv ON cv.capability_id = c.capability_id
           LEFT JOIN capability_active_version cav ON cav.capability_id = c.capability_id AND cav.capability_version_id = cv.capability_version_id
           WHERE c.status IN ('ACTIVE', 'DRAFT')
           ORDER BY c.capability_key, cav.activated_at DESC NULLS LAST, cv.created_at DESC`
        );
        if (capQuery.rows.length > 0) {
          sessionHints.capabilities = capQuery.rows.map(r => ({
            capability_key: r.capability_key,
            display_name: r.display_name,
            input_fields: r.input_schema_json?.properties
              ? Object.keys(r.input_schema_json.properties).join(', ')
              : null
          }));
        }
      } catch (capErr) {
        console.error('[V2 tool-driven] Failed to load capabilities:', capErr.message);
      }

      // Load available A2A agents from Resource Registry
      try {
        const a2aRes = await fetch(`${INTERNAL_SERVICE_MAP.resource}/api/resources?type=A2A_AGENT&status=ACTIVE`, {
          headers: { 'x-role': 'admin', 'x-actor-id': 'mcp-engine' },
          signal: AbortSignal.timeout(3000)
        });
        if (a2aRes.ok) {
          const a2aData = await a2aRes.json();
          const agents = (a2aData.items || a2aData).filter(r => r.type === 'A2A_AGENT');
          if (agents.length > 0) {
            sessionHints.a2aAgents = agents.map(a => ({
              resource_key: a.resourceKey || a.resource_key,
              name: a.name,
              description: a.description
            }));
          }
        }
      } catch (a2aErr) {
        console.error('[V2 tool-driven] Failed to load A2A agents:', a2aErr.message);
      }

      const systemPrompt = buildToolDrivenSystemPrompt(mcpApp, toolSchemas, sessionHints);
      console.log('[V2 tool-driven] System prompt capabilities:', sessionHints.capabilities?.map(c => c.capability_key));
      console.log('[V2 tool-driven] A2A agents:', sessionHints.a2aAgents?.map(a => a.resource_key) || 'none');

      // Pre-inject session + journey context so the LLM doesn't need to discover them
      const contextMessages = [];
      try {
        const domainCode = toolContext.domainCode;

        // Session context
        const sessionCtx = {
          session_id: session.id,
          journey_code: session.journey_code || null,
          current_journey_id: session.current_journey_id || null,
          current_stage_key: session.current_stage_key || null,
          status: session.status,
          accumulated_context: session.context_json || {}
        };

        // Journey graph (if journey is active)
        let journeyCtx = null;
        if (session.current_journey_id) {
          const jResult = await pool.query(
            `SELECT j.id, j.name, j.description, jv.graph_json
             FROM journeys j
             JOIN journey_versions jv ON jv.journey_id = j.id
             WHERE j.id = $1 AND jv.is_active = true AND jv.status = 'ACTIVE'
             LIMIT 1`,
            [session.current_journey_id]
          );
          if (jResult.rows.length > 0) {
            const row = jResult.rows[0];
            const graph = typeof row.graph_json === 'string' ? JSON.parse(row.graph_json) : row.graph_json;
            // Extract only what the LLM needs: stages with descriptions, capabilities, and LLM assist
            const stages = (graph.stages || [])
              .filter(s => s.stageType !== 'START' && s.stageType !== 'END')
              .map((s, i) => ({
                order: i + 1,
                stage_key: s.stageKey,
                stage_name: s.stageName,
                description: s.description,
                llm_assist: s.promptTemplate || null,
                capabilities: (s.capabilities || []).map(c => c.capabilityKey)
              }));
            journeyCtx = {
              journey_id: row.id,
              name: row.name,
              description: row.description,
              stages
            };
          }
        }

        contextMessages.push({
          role: 'assistant',
          content: `Session and journey context loaded:\n${JSON.stringify({ session: sessionCtx, journey: journeyCtx }, null, 2)}`
        });
        console.log('[V2 tool-driven] Pre-injected context:', journeyCtx ? `${journeyCtx.stages.length} stages` : 'no journey');
      } catch (ctxErr) {
        console.error('[V2 tool-driven] Context pre-injection failed:', ctxErr.message);
      }

      const toolMessages = [
        { role: 'system', content: systemPrompt },
        ...contextMessages,
        ...history.map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: message }
      ];

      // QUAL-03: Audit trail — track every tool call made during this turn
      const requestStart = Date.now();
      const toolAuditLog = [];

      try {
        const llmResponse = await callLLMWithTools(
          mcpApp.llm_resource_key,
          toolMessages,
          toolSchemas,
          async (toolName, toolArgs) => {
            const callStart = Date.now();
            console.log(`[V2 tool-driven] Tool call: ${toolName}`, JSON.stringify(redactSensitive(toolArgs)).slice(0, 200));
            try {
              const result = await executeTool(toolName, toolArgs, toolContext);
              console.log(`[V2 tool-driven] Tool result: ${toolName} success`, JSON.stringify(result).slice(0, 300));
              toolAuditLog.push({
                toolName,
                args: toolArgs,
                success: true,
                result,
                duration_ms: Date.now() - callStart
              });
              return result;
            } catch (err) {
              console.error(`[V2 tool-driven] Tool error: ${toolName}`, err.message);
              toolAuditLog.push({
                toolName,
                args: toolArgs,
                success: false,
                error: err.message,
                duration_ms: Date.now() - callStart
              });
              throw err;
            }
          },
          { sessionId: session.id, appId: mcpApp.id, purpose: 'tool_loop' }
        );
        console.log(`[V2 tool-driven] Final LLM response:`, llmResponse?.slice(0, 300));

        // QUAL-03: Persist tool call audit to session memory (fire-and-forget)
        if (memory && toolAuditLog.length > 0) {
          memory.logOperationalEvent(session.id, 'tool_calls_audit',
            { tools: toolAuditLog, total_tools_called: toolAuditLog.length },
            Date.now() - requestStart
          ).catch(() => {});
        }

        // ── Engine-driven stage completion (transition-aware) ──
        // Navigates the journey graph following transitions and evaluating conditions.
        // DECISION stages route based on conditions evaluated against capability outputs.
        const capExecs = toolAuditLog.filter(e => e.toolName === 'execute_capability' && e.success && e.result);
        const executedCaps = new Set(capExecs.map(e => e.result.capability_key));

        // Merge outputs from LLM-executed capabilities
        const mergedOutput = {};
        for (const cap of capExecs) {
          const output = cap.result.output || {};
          Object.assign(mergedOutput, output);
          if (output.body && typeof output.body === 'object') {
            Object.assign(mergedOutput, output.body);
          }
        }

        // Condition evaluator (mirrors JourneyDesigner/src/lib/rules.js)
        const getByPath = (source, path) => {
          if (!path || typeof path !== 'string') return undefined;
          return path.replace(/^\$\./, '').split('.').reduce((acc, key) => {
            if (acc == null) return undefined;
            return acc[key];
          }, source);
        };
        const evalCondition = (cond, ctx) => {
          if (!cond || typeof cond !== 'object' || Object.keys(cond).length === 0) return true;
          const op = (cond.op || 'EQ').toUpperCase();
          if (op === 'AND' && Array.isArray(cond.conditions)) return cond.conditions.every(c => evalCondition(c, ctx));
          if (op === 'OR' && Array.isArray(cond.conditions)) return cond.conditions.some(c => evalCondition(c, ctx));
          if (op === 'NOT' && cond.condition) return !evalCondition(cond.condition, ctx);
          const left = typeof cond.left === 'string' && cond.left.startsWith('$.') ? getByPath(ctx, cond.left) : cond.left;
          const right = typeof cond.right === 'string' && cond.right.startsWith('$.') ? getByPath(ctx, cond.right) : cond.right;
          switch (op) {
            case 'EQ': return left === right;
            case 'NEQ': return left !== right;
            case 'GT': return Number(left) > Number(right);
            case 'GTE': return Number(left) >= Number(right);
            case 'LT': return Number(left) < Number(right);
            case 'LTE': return Number(left) <= Number(right);
            case 'IN': return (Array.isArray(right) ? right : [right]).includes(left);
            case 'NOT_IN': return !(Array.isArray(right) ? right : [right]).includes(left);
            case 'EXISTS': return left !== undefined && left !== null;
            case 'NOT_EXISTS': return left === undefined || left === null;
            default: return false;
          }
        };

        // Load scoped variables (session-level + journey-level)
        const variables = session.variables_json || { session: {}, journey: {} };
        if (!variables.session) variables.session = {};
        if (!variables.journey) variables.journey = {};

        // Helper: build input for a capability from session context + variables + mergedOutput
        const allContext = { ...(session.context_json || {}), ...variables.session, ...variables.journey, ...mergedOutput };
        const buildCapabilityInput = async (capabilityKey) => {
          const autoInput = {};
          try {
            const schemaRes = await pool.query(
              `SELECT cv.input_schema_json FROM capabilities c
               JOIN capability_versions cv ON cv.capability_id = c.capability_id
               LEFT JOIN capability_active_version cav ON cav.capability_id = c.capability_id AND cav.capability_version_id = cv.capability_version_id
               WHERE c.capability_key = $1
               ORDER BY cav.activated_at DESC NULLS LAST, cv.created_at DESC LIMIT 1`,
              [capabilityKey]
            );
            if (schemaRes.rows.length > 0) {
              const schema = schemaRes.rows[0].input_schema_json;
              const required = schema?.required || [];
              const allKeys = Object.keys(allContext);
              for (const reqField of required) {
                if (allContext[reqField] !== undefined) { autoInput[reqField] = allContext[reqField]; continue; }
                const lowerReq = reqField.toLowerCase();
                for (const ctxKey of allKeys) {
                  const lowerCtx = ctxKey.toLowerCase();
                  if (lowerCtx.includes(lowerReq) || lowerReq.includes(lowerCtx)) {
                    autoInput[reqField] = allContext[ctxKey];
                    console.log(`[V2 engine] Field map: "${ctxKey}" → "${reqField}" = ${allContext[ctxKey]}`);
                    break;
                  }
                }
              }
            }
          } catch {}
          // Resolve $session.X / $journey.Y references in auto-resolved input
          return resolveVariableRefs(autoInput, variables);
        };

        // Navigate journey graph via transitions
        if (session.current_journey_id) {
          try {
            const jResult = await pool.query(
              `SELECT jv.graph_json FROM journeys j
               JOIN journey_versions jv ON jv.journey_id = j.id
               WHERE j.id = $1 AND jv.is_active = true AND jv.status = 'ACTIVE' LIMIT 1`,
              [session.current_journey_id]
            );
            if (jResult.rows.length > 0) {
              const graph = typeof jResult.rows[0].graph_json === 'string'
                ? JSON.parse(jResult.rows[0].graph_json) : jResult.rows[0].graph_json;
              const stageMap = {};
              for (const s of (graph.stages || [])) stageMap[s.stageKey] = s;
              const transitions = graph.transitions || [];
              const startKey = graph.startStageKey || (graph.stages || []).find(s => s.stageType === 'START')?.stageKey;

              // Walk the graph from START following transitions
              let currentKey = startKey;
              let steps = 0;
              const maxSteps = 20; // safety limit
              const capOutputs = {}; // Accumulates outputs keyed by capabilityKey for STEP_OUTPUT resolution

              while (currentKey && steps < maxSteps) {
                steps++;
                const stage = stageMap[currentKey];
                if (!stage) break;

                // END stage — stop
                if (stage.stageType === 'END') {
                  console.log(`[V2 engine] Reached END stage "${currentKey}"`);
                  break;
                }

                // Execute capabilities for NORMAL stages (skip already-executed)
                if (stage.stageType === 'NORMAL' || (!stage.stageType || stage.stageType === '')) {
                  for (const cap of (stage.capabilities || [])) {
                    if (executedCaps.has(cap.capabilityKey)) continue;
                    console.log(`[V2 engine] Executing stage "${stage.stageName}" → ${cap.capabilityKey}`);
                    try {
                      const mappings = cap.inputMapping || [];
                      let autoInput;
                      if (mappings.length > 0) {
                        autoInput = resolveInputMapping(mappings, { context: allContext, variables, stepOutputs: capOutputs });
                        console.log(`[V2 engine] ${cap.capabilityKey} input via inputMapping:`, JSON.stringify(autoInput));
                      } else {
                        autoInput = await buildCapabilityInput(cap.capabilityKey);
                      }
                      const result = await executeTool('execute_capability', {
                        capability_key: cap.capabilityKey,
                        input_json: JSON.stringify(autoInput)
                      }, toolContext);
                      console.log(`[V2 engine] ${cap.capabilityKey} result:`, JSON.stringify(result).slice(0, 200));
                      capExecs.push({ toolName: 'execute_capability', success: true, result });
                      executedCaps.add(cap.capabilityKey);
                      capOutputs[cap.capabilityKey] = result.output || {};
                      Object.assign(mergedOutput, result.output || {});
                      if (result.output?.body && typeof result.output.body === 'object') {
                        Object.assign(mergedOutput, result.output.body);
                      }
                    } catch (execErr) {
                      console.error(`[V2 engine] ${cap.capabilityKey} failed:`, execErr.message);
                    }
                  }
                }

                // TRANSFORM stage — execute capabilities then apply output mappings to variables
                if (stage.stageType === 'TRANSFORM') {
                  for (const cap of (stage.capabilities || [])) {
                    if (executedCaps.has(cap.capabilityKey)) continue;
                    console.log(`[V2 engine] TRANSFORM stage "${stage.stageName}" → ${cap.capabilityKey}`);
                    try {
                      const mappings = cap.inputMapping || [];
                      let autoInput;
                      if (mappings.length > 0) {
                        autoInput = resolveInputMapping(mappings, { context: allContext, variables, stepOutputs: capOutputs });
                        console.log(`[V2 engine] TRANSFORM ${cap.capabilityKey} input via inputMapping:`, JSON.stringify(autoInput));
                      } else {
                        autoInput = await buildCapabilityInput(cap.capabilityKey);
                      }
                      const result = await executeTool('execute_capability', {
                        capability_key: cap.capabilityKey,
                        input_json: JSON.stringify(autoInput)
                      }, toolContext);
                      console.log(`[V2 engine] ${cap.capabilityKey} result:`, JSON.stringify(result).slice(0, 200));
                      capExecs.push({ toolName: 'execute_capability', success: true, result });
                      executedCaps.add(cap.capabilityKey);
                      capOutputs[cap.capabilityKey] = result.output || {};
                      Object.assign(mergedOutput, result.output || {});
                      if (result.output?.body && typeof result.output.body === 'object') {
                        Object.assign(mergedOutput, result.output.body);
                      }
                    } catch (execErr) {
                      console.error(`[V2 engine] TRANSFORM ${cap.capabilityKey} failed:`, execErr.message);
                    }
                  }
                  // Apply output mappings to scoped variables
                  applyOutputMappings(stage.outputMapping || [], mergedOutput, variables);
                  // Update allContext with new variable values
                  Object.assign(allContext, variables.session, variables.journey, mergedOutput);
                }

                // DECISION stage — no capabilities, just evaluate transitions
                if (stage.stageType === 'DECISION') {
                  console.log(`[V2 engine] DECISION stage "${stage.stageName}" — evaluating conditions`);
                }

                // Find outgoing transitions, sorted by priority (higher = more specific)
                const outgoing = transitions
                  .filter(t => t.from === currentKey)
                  .sort((a, b) => (b.priority || 0) - (a.priority || 0));

                // Evaluate conditions against mergedOutput (context = mergedOutput)
                const condCtx = { context: mergedOutput, ...mergedOutput };
                let nextKey = null;
                for (const t of outgoing) {
                  const passes = evalCondition(t.condition || {}, condCtx);
                  console.log(`[V2 engine] Transition ${t.from} → ${t.to} (priority ${t.priority || 0}): ${passes ? 'PASS' : 'FAIL'}${t.condition && Object.keys(t.condition).length ? ' condition=' + JSON.stringify(t.condition) : ''}`);
                  if (passes) { nextKey = t.to; break; }
                }

                if (!nextKey) {
                  console.log(`[V2 engine] No passing transition from "${currentKey}" — stopping`);
                  break;
                }
                currentKey = nextKey;
              }
            }
          } catch (jErr) {
            console.error('[V2 engine] Journey graph navigation failed:', jErr.message);
          }
        }

        // ── Re-summarize with ALL capability outputs + assistant persona ──
        let finalChatMessage = llmResponse;
        if (capExecs.length > 1) {
          try {
            // Load journey's assistant persona
            const assistantCtx = await loadAssistantContext(session.current_journey_id);

            const summaryMessages = [
              {
                role: 'system',
                content: `Resuma os resultados combinados de todas as etapas para o atendente. Seja conciso e natural (3-5 frases). Inclua os dados mais relevantes de cada etapa. Responda em português.${assistantCtx}`
              },
              {
                role: 'user',
                content: JSON.stringify(capExecs.map(c => ({
                  capability: c.result.capability_key,
                  status: c.result.status,
                  output: c.result.output
                })))
              }
            ];
            const summaryText = await callLLMText(mcpApp.llm_resource_key, summaryMessages, { sessionId: session.id, appId: mcpApp.id, purpose: 'journey_summary' });
            if (summaryText && summaryText.length > 10) {
              finalChatMessage = summaryText;
            }
            console.log('[V2 engine] Re-summarized with all capabilities + assistant persona');
          } catch (sumErr) {
            console.error('[V2 engine] Re-summarize failed:', sumErr.message);
          }
        }

        // Persist conversation turn + accumulated context
        const updatedHistoryFinal = [
          ...history,
          { role: 'user', content: message },
          { role: 'assistant', content: finalChatMessage }
        ];
        // Merge capability outputs into session context (entities accumulate across turns)
        const updatedContext = { ...(session.context_json || {}), ...mergedOutput };
        await pool.query(
          'UPDATE mcp_sessions SET history_json = $2, context_json = $3::jsonb, variables_json = $4::jsonb, updated_at = NOW() WHERE id = $1',
          [session.id, JSON.stringify(updatedHistoryFinal), JSON.stringify(updatedContext), JSON.stringify(variables)]
        ).catch(() => {});
        session.context_json = updatedContext;
        session.variables_json = variables;

        // ── Resolve UI components from ALL capability outputs ──
        let uiBlock = null;
        if (capExecs.length > 0) {
          const domainCode = toolContext.domainCode;
          const journeyCode = session.journey_code || null;

          try {
            const allSections = [];
            let primaryComponent = null;

            for (const cap of capExecs) {
              const uiResult = await resolveUIComponent({
                domainCode, journeyCode,
                capabilityCode: cap.result.capability_key
              });
              if (uiResult) {
                const contract = uiResult.ui_contract || uiResult.contract_json || { sections: [] };
                const sections = contract.sections || [];
                allSections.push(...sections);
                if (!primaryComponent) primaryComponent = uiResult;
                console.log(`[V2 tool-driven] UI resolved for ${cap.result.capability_key}: ${uiResult.component_code} (${sections.length} sections)`);
              } else {
                console.log(`[V2 tool-driven] No UI component for ${cap.result.capability_key}`);
              }
            }

            if (primaryComponent) {
              const pcSchema = primaryComponent.schema_json || {};
              uiBlock = {
                component: primaryComponent.component_code,
                version: primaryComponent.component_version || '1.0.0',
                schema: pcSchema,
                contract: { sections: allSections },
                data: normalizeOutputForSchema(mergedOutput, pcSchema),
                actions: primaryComponent.actions || [],
                resolver_score: primaryComponent.score || 100
              };
            } else {
              uiBlock = buildUIBlock(null, mergedOutput, []);
            }
            console.log(`[V2 tool-driven] Final UI: ${uiBlock.component} (${allSections.length} sections), caps: ${capExecs.map(c => c.result.capability_key).join(', ')}`);
          } catch (uiErr) {
            console.error('[V2 tool-driven] UI resolve error:', uiErr.message);
          }
        }

        // Persist last_ui_json so action execution endpoint can find actions
        if (uiBlock) {
          await pool.query(
            'UPDATE mcp_sessions SET last_ui_json = $2::jsonb, updated_at = NOW() WHERE id = $1',
            [session.id, JSON.stringify(uiBlock)]
          ).catch(e => console.error('[V2 tool-driven] last_ui_json persist error:', e.message));
        }

        return res.json({
          session_id: session.id,
          chat_message: finalChatMessage,
          ui: uiBlock,
          journey_state: session.current_journey_id ? {
            journey_code: session.journey_code || null,
            stage_code: session.current_stage_key || null,
          } : null,
          debug: {
            intent: null,
            capabilities_executed: capExecs.map(e => e.result?.capability_key),
            tools_called: toolAuditLog.map(e => e.toolName),
            ui_resolver_score: uiBlock?.resolver_score || 0,
            mode: 'tool-driven'
          }
        });
      } catch (toolErr) {
        console.error('[V2 tool-driven] Error:', toolErr.message);
        if (memory && toolAuditLog.length > 0) {
          memory.logOperationalEvent(session.id, 'tool_calls_audit',
            { tools: toolAuditLog, total_tools_called: toolAuditLog.length, error: toolErr.message },
            Date.now() - requestStart
          ).catch(() => {});
        }
        return res.status(500).json({ message: 'Tool-driven processing failed', error: toolErr.message });
      }
    }
    // ─── End tool-driven path ────

    // 2b. Load structured memory
    let mem = null;
    let contextPack = '';
    if (memory) {
      try {
        const entityId = session.context_json?._primary_entity_id || null;
        mem = await memory.loadMemory(session.id, entityId);
        contextPack = memory.buildContextPack(mem, mcpApp, null);
      } catch (memErr) {
        console.error('V2 memory load error:', memErr.message);
      }
    }

    // 3. Intent classification via LLM
    const domainCode = mcpApp.default_domain_code || mcpApp.domain;
    const confidenceThreshold = mcpApp.intent_confidence_threshold || 0.4;

    // Enrich classification with available journeys
    let availableJourneys = [];
    try {
      const jResult = await pool.query(
        `SELECT j.name, j.domain FROM journeys j
         JOIN journey_versions v ON v.journey_id = j.id
         WHERE j.domain = $1 AND j.deleted_at IS NULL AND v.is_active = true AND v.status = 'ACTIVE'`,
        [domainCode]
      );
      availableJourneys = jResult.rows;
    } catch {}

    const journeyList = availableJourneys.length > 0
      ? `\nJORNADAS DISPONÍVEIS (retorne o nome EXATO em journey_name):\n${availableJourneys.map(j => `- "${j.name}"`).join('\n')}`
      : '';

    const appContext = mcpApp.intent_prompt_template || mcpApp.system_prompt || '';
    const classificationPrompt = `Você é um classificador de intenções.
Analise a mensagem e retorne APENAS JSON com:
{
  "intent": "string",
  "journey_name": "string (nome EXATO de uma das jornadas disponíveis, ou null se não for possível determinar)",
  "entities": { "chave": "valor extraído da mensagem" },
  "confidence": 0.0-1.0
}
IMPORTANTE: Extraia TODAS as entidades e identificadores mencionados na mensagem (qualquer número de documento, código, endereço, nome, referência, etc.) e inclua em "entities" como pares chave-valor. Use nomes descritivos em camelCase (ex: cpf, cep, placa, protocolo, nomeCliente, customerId). Valores devem ser strings limpas.
Domínio: ${domainCode}.${journeyList}
${appContext ? `\nCONTEXTO DO APLICATIVO: ${appContext}` : ''}
Se a mensagem for uma saudação ou não tiver intenção clara, use intent "greeting" com confidence 0.3.
REGRA DE INÍCIO: Se o contexto da sessão ainda não contém um CPF de cliente identificado, oriente o atendente a iniciar informando o CPF do cliente. Use intent "greeting" neste caso.
PRIORIDADE DE JORNADAS (REGRA ABSOLUTA — APLIQUE ANTES DE TUDO):
1. Compare CADA PALAVRA da mensagem do usuário com os NOMES DAS JORNADAS DISPONÍVEIS acima.
2. Se QUALQUER palavra da mensagem aparece (total ou parcialmente) em um nome de jornada, USE ESSA JORNADA. Exemplos: "consumo" → jornada "Consumo", "produtos" → jornada "Produtos", "chamado" → jornada com "Chamado", "CEP" ou "disponibilidade" → jornada de disponibilidade.
3. NUNCA use "consulta_contexto" quando existe uma jornada cujo nome contém alguma palavra da mensagem. Mesmo que os dados já estejam no contexto. O operador quer a UI completa.
CONSULTA DE CONTEXTO: Use "consulta_contexto" SOMENTE para atributos simples do cliente (score, nascimento, nome, segmento, endereço) quando NENHUMA jornada disponível tem relação com a pergunta.
IMPORTANTE: Se o contexto anterior tem entidades que se relacionam com uma jornada disponível, infira o journey_name mesmo que o usuário não mencione explicitamente.
Se não houver jornadas disponíveis mas a intenção for clara, retorne o intent com confidence alta e journey_name null.`;

    let intentResult;
    const classificationStart = Date.now();
    try {
      const llmMessages = [
        { role: 'system', content: classificationPrompt + contextPack },
        ...history.slice(-10).map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: message }
      ];
      intentResult = await callLLM(mcpApp.llm_resource_key, llmMessages, { sessionId: session.id, appId: mcpApp.id, purpose: 'intent_classification' });

      // Context-driven journey_name inference when LLM doesn't resolve it
      if (!intentResult.journey_name && intentResult.intent && intentResult.intent !== 'greeting' && availableJourneys.length > 0) {
        if (availableJourneys.length === 1) {
          intentResult.journey_name = availableJourneys[0].name;
          intentResult._journey_name_source = 'single_journey_in_domain';
        }
      }

      // Hard override: if LLM chose consulta_contexto but message matches a journey name, route to journal
      if (intentResult.intent === 'consulta_contexto' && availableJourneys.length > 0) {
        const STOP_WORDS = new Set(['de','do','da','dos','das','por','para','em','com','sem','pelo','pela','ao','um','uma','os','as','que','se','no','na','nos','nas','listar','suporte']);
        const msgTokens = message.toLowerCase().replace(/[^a-záàâãéèêíóòôõúç\s]/gi, ' ').split(/\s+/).filter(t => t.length >= 4 && !STOP_WORDS.has(t));
        let bestJourney = null;
        let bestScore = 0;
        for (const j of availableJourneys) {
          const jTokens = j.name.toLowerCase().replace(/[^a-záàâãéèêíóòôõúç\s]/gi, ' ').split(/\s+/).filter(t => t.length >= 4 && !STOP_WORDS.has(t));
          let score = 0;
          for (const mt of msgTokens) {
            for (const jt of jTokens) {
              if (jt.includes(mt) || mt.includes(jt)) score++;
            }
          }
          if (score > bestScore) { bestScore = score; bestJourney = j; }
        }
        if (bestJourney && bestScore >= 1) {
          console.log(`[V2 Chat] Override consulta_contexto → journey "${bestJourney.name}" (score: ${bestScore}, msg: "${message}")`);
          intentResult.journey_name = bestJourney.name;
          intentResult.intent = bestJourney.name.toLowerCase().replace(/\s+/g, '_');
          intentResult._journey_name_source = 'keyword_override';
        }
      }

      await logAppEvent(session.id, 'intent_detected', {
        intent: intentResult.intent, confidence: intentResult.confidence, entities: intentResult.entities,
        journey_name: intentResult.journey_name, journey_name_source: intentResult._journey_name_source || 'llm'
      }, Date.now() - classificationStart);
      if (memory) memory.logOperationalEvent(session.id, 'llm.intent_classification', {
        intent: intentResult.intent, confidence: intentResult.confidence, entities: intentResult.entities
      }, Date.now() - classificationStart).catch(() => {});
    } catch (llmErr) {
      const fallbackMsg = `Não consegui processar sua mensagem. Erro: ${llmErr.message}`;
      const newHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: fallbackMsg }];
      await pool.query('UPDATE mcp_sessions SET history_json = $2::jsonb, updated_at = NOW() WHERE id = $1', [session.id, JSON.stringify(newHistory)]);
      await logAppEvent(session.id, 'intent_detected', { error: llmErr.message }, Date.now() - classificationStart);
      if (memory) memory.logOperationalEvent(session.id, 'llm.intent_classification', { error: llmErr.message }, Date.now() - classificationStart).catch(() => {});
      return res.json({ session_id: session.id, chat_message: fallbackMsg, ui: null, journey_state: null, debug: { intent: null, capabilities_executed: [], tools_called: [], ui_resolver_score: 0 } });
    }

    // 3b. Merge extracted entities into session context (accumulates across turns)
    if (intentResult.entities && Object.keys(intentResult.entities).length > 0) {
      const updatedContext = { ...(session.context_json || {}), ...intentResult.entities };
      await pool.query('UPDATE mcp_sessions SET context_json = $2::jsonb, updated_at = NOW() WHERE id = $1',
        [session.id, JSON.stringify(updatedContext)]);
      session.context_json = updatedContext;
    }

    // 4. Confidence check
    if (!intentResult.intent || intentResult.confidence < confidenceThreshold || intentResult.intent === 'greeting') {
      // Override: if message contains a CPF (11 digits), route to Identificação Cliente instead of greeting
      const cpfMatch = message.replace(/[.\-\/\s]/g, '').match(/\d{11}/);
      if (cpfMatch && availableJourneys.length > 0) {
        const idJourney = availableJourneys.find(j => j.name.toLowerCase().includes('identific'));
        if (idJourney) {
          console.log(`[V2 Chat] CPF override: greeting → journey "${idJourney.name}" (cpf: ${cpfMatch[0]})`);
          intentResult.intent = 'identificacao_cliente';
          intentResult.journey_name = idJourney.name;
          intentResult.confidence = 0.95;
          intentResult._journey_name_source = 'cpf_override';
          if (!intentResult.entities) intentResult.entities = {};
          intentResult.entities.cpf = cpfMatch[0];
          // Fall through to journey resolution below (don't return greeting)
        }
      }

      // Only show greeting/clarify if we didn't override above
      if (!intentResult.journey_name || intentResult.confidence < confidenceThreshold) {
        const hasCpf = session.context_json?.cpf || session.context_json?.['buscar-cliente-por-id-ou-cpf'];
        const clarifyMsg = intentResult.intent === 'greeting'
          ? (hasCpf
              ? 'Olá! Como posso ajudar? O cliente já foi identificado.'
              : 'Olá! Para iniciar o atendimento, por favor informe o CPF do cliente.')
          : 'Não entendi com clareza. Pode reformular sua pergunta?';
        const newHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: clarifyMsg }];
        await pool.query('UPDATE mcp_sessions SET history_json = $2::jsonb, updated_at = NOW() WHERE id = $1', [session.id, JSON.stringify(newHistory)]);
        return res.json({
          session_id: session.id,
          chat_message: clarifyMsg,
          ui: { component: 'ClarifyPanel', version: '1.0.0', schema: {}, contract: { sections: [] }, data: { message: clarifyMsg }, actions: [], resolver_score: 0 },
          journey_state: session.journey_code ? { journey_code: session.journey_code, journey_version: session.journey_version, stage_code: session.current_stage_key } : null,
          debug: { intent: intentResult, capabilities_executed: [], tools_called: [], ui_resolver_score: 0 }
        });
      }
    }

    // 4c. Context-aware response — answer from session memory + knowledge base
    if (intentResult.intent === 'consulta_contexto') {
      let contextAnswer = 'Não encontrei essa informação no contexto da sessão.';
      let answeredFrom = 'session_context';
      let kbResults = [];
      try {
        // Enrich context with available capabilities and journeys for system queries
        let availableCaps = [];
        try {
          const capResult = await pool.query(
            `SELECT c.capability_key, c.display_name, c.description FROM capabilities c WHERE c.status = 'ACTIVE' AND c.domain = $1 ORDER BY c.capability_key`,
            [mcpApp.default_domain_code || mcpApp.domain]
          );
          availableCaps = capResult.rows;
        } catch {}

        // Search Knowledge Bases for relevant content
        kbResults = [];
        try {
          const kbDomain = mcpApp.default_domain_code || mcpApp.domain;
          const kbQuery = await pool.query(
            `SELECT id, name, llm_resource_key, embedding_model FROM knowledge_bases WHERE status = 'ACTIVE' AND (domain = $1 OR domain IS NULL)`,
            [kbDomain]
          );
          for (const kb of kbQuery.rows) {
            try {
              const queryEmbedding = await getEmbedding(kb.llm_resource_key, message, kb.embedding_model);
              if (!queryEmbedding) continue;
              const vectorStr = `[${queryEmbedding.join(',')}]`;
              const { rows } = await pool.query(
                `SELECT title, chunk_content, 1 - (embedding <=> $1::vector) AS similarity
                 FROM kb_documents WHERE kb_id = $2 AND status = 'INDEXED'
                 ORDER BY embedding <=> $1::vector LIMIT 3`,
                [vectorStr, kb.id]
              );
              for (const r of rows) {
                if (r.similarity > 0.3) {
                  kbResults.push({ title: r.title, content: r.chunk_content, similarity: parseFloat(r.similarity.toFixed(4)), kb: kb.name });
                }
              }
            } catch (kbErr) {
              console.error(`[V2 Chat] KB search error for "${kb.name}":`, kbErr.message);
            }
          }
          kbResults.sort((a, b) => b.similarity - a.similarity);
          if (kbResults.length > 0) {
            console.log(`[V2 Chat] KB search found ${kbResults.length} results for "${message}" (best: ${kbResults[0].similarity})`);
            answeredFrom = 'knowledge_base';
          }
        } catch (kbSearchErr) {
          console.error('[V2 Chat] KB search failed:', kbSearchErr.message);
        }

        const contextData = {
          context_json: session.context_json || {},
          memory: mem ? {
            learnedFacts: mem.customer?.learnedFacts || {},
            riskFlags: mem.customer?.riskFlags || {},
            preferences: mem.customer?.preferences || {}
          } : {},
          available_capabilities: availableCaps,
          available_journeys: availableJourneys.map(j => j.name),
          knowledge_base_results: kbResults
        };
        const ctxAssistant = await loadAssistantContext(session.current_journey_id);
        const kbInstruction = kbResults.length > 0
          ? `\nIMPORTANTE: O campo "knowledge_base_results" contém informações da base de conhecimento. Use esses dados para responder a pergunta do operador de forma completa e útil. Cite a fonte quando relevante.`
          : '';
        const answerMessages = [
          {
            role: 'system',
            content: `Você é um assistente de atendimento. O atendente perguntou algo sobre o cliente, sobre dados da sessão, ou sobre recursos disponíveis no sistema. Responda de forma direta e concisa em português usando os dados do contexto fornecido (sessão e base de conhecimento). Se a informação não estiver disponível em nenhuma fonte, diga que não foi encontrada. Retorne JSON: { "message": "string" }${kbInstruction}${ctxAssistant}`
          },
          {
            role: 'user',
            content: JSON.stringify({ pergunta: message, dados_sessao: contextData })
          }
        ];
        const answerResult = await callLLM(mcpApp.llm_resource_key, answerMessages, { sessionId: session.id, appId: mcpApp.id, purpose: 'consulta_contexto' });
        contextAnswer = answerResult.message || contextAnswer;
      } catch {}

      const newHistory = [...history, { role: 'user', content: message }, { role: 'assistant', content: contextAnswer }];
      await pool.query('UPDATE mcp_sessions SET history_json = $2::jsonb, updated_at = NOW() WHERE id = $1', [session.id, JSON.stringify(newHistory)]);
      await logAppEvent(session.id, 'context_query_answered', { intent: intentResult, answered_from: answeredFrom, kb_results: kbResults?.length || 0 });

      return res.json({
        session_id: session.id,
        chat_message: contextAnswer,
        ui: null,
        journey_state: session.journey_code ? { journey_code: session.journey_code, journey_version: session.journey_version, stage_code: session.current_stage_key } : null,
        debug: { intent: intentResult, capabilities_executed: [], tools_called: [], ui_resolver_score: 0, kb_results: kbResults?.length || 0 }
      });
    }

    // 4b. Load scoped variables
    const variables = session.variables_json || { session: {}, journey: {} };
    if (!variables.session) variables.session = {};
    if (!variables.journey) variables.journey = {};

    // 5. Journey resolve/step
    let journeyResult = null;
    const targetJourneyName = intentResult.journey_name || null;
    // Clear stageHint when journey changes (different journey name)
    const journeyChanging = session.journey_code && targetJourneyName && session.context_json?._last_journey_name && session.context_json._last_journey_name !== targetJourneyName;
    const stageHint = journeyChanging ? null : (session.current_stage_key || null);
    try {
      const journeyUrl = `${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`;
      const journeyStart = Date.now();
      const journeyRes = await fetch(journeyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
        body: JSON.stringify({
          domain: domainCode,
          journeyName: targetJourneyName,
          actorRole: 'agent',
          channel: session.channel || 'web',
          intent: intentResult.intent,
          stageHint,
          context: { ...(session.context_json || {}), ...(intentResult.entities || {}) }
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (journeyRes.ok) {
        journeyResult = await journeyRes.json();
        await logAppEvent(session.id, 'journey_stepped', {
          journey_code: journeyResult.journey?.name,
          stage_code: journeyResult.stage?.stageKey,
          stage_name: journeyResult.stage?.stageName,
          steps_count: journeyResult.executionBlueprint?.steps?.length || 0
        }, Date.now() - journeyStart);
        if (memory) memory.logOperationalEvent(session.id, 'journey.resolved', {
          journeyId: journeyResult.journey?.id, journeyName: journeyResult.journey?.journeyName,
          stageKey: journeyResult.stage?.stageKey, stageName: journeyResult.stage?.stageName,
          stepsCount: journeyResult.executionBlueprint?.steps?.length || 0
        }, Date.now() - journeyStart).catch(() => {});
      }
    } catch (journeyErr) {
      console.error('V2 journey resolve error:', journeyErr.message);
      if (memory) memory.logOperationalEvent(session.id, 'journey.resolve_failed', { error: journeyErr.message }).catch(() => {});
    }

    // ── Stage-level LLM classification (Human in the Loop) ──────────────────
    let stageClassification = null;
    const isReturningToStage = session.current_stage_key &&
      session.current_stage_key === journeyResult?.stage?.stageKey;

    if (isReturningToStage &&
        journeyResult?.stage?.llmAssist &&
        journeyResult?.stage?.promptTemplate) {
      try {
        const stageClassStart = Date.now();
        const stageMessages = [
          {
            role: 'system',
            content: `${journeyResult.stage.promptTemplate}\n\nRESPONDA APENAS em JSON.`
          },
          ...history.slice(-6).map(h => ({ role: h.role, content: h.content })),
          { role: 'user', content: message }
        ];

        stageClassification = await callLLM(mcpApp.llm_resource_key, stageMessages, { sessionId: session.id, appId: mcpApp.id, purpose: 'stage_classification' });

        if (memory) memory.logOperationalEvent(session.id, 'stage.classification', {
          stageKey: journeyResult.stage.stageKey,
          classification: stageClassification
        }, Date.now() - stageClassStart).catch(() => {});

        // Enrich context with classification result
        const enrichedContext = {
          ...(session.context_json || {}),
          ...(intentResult.entities || {}),
          ...stageClassification
        };

        // Re-resolve journey with enriched context to re-evaluate transitions
        const reResolveRes = await fetch(`${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
          body: JSON.stringify({
            domain: domainCode, journeyName: targetJourneyName,
            actorRole: 'agent', channel: session.channel || 'web',
            intent: intentResult.intent,
            stageHint: journeyResult.stage.stageKey,
            context: enrichedContext
          }),
          signal: AbortSignal.timeout(10000)
        });

        if (reResolveRes.ok) {
          const reResolved = await reResolveRes.json();
          const passedTransition = reResolved.executionBlueprint?.transitionCandidates?.find(t => t.conditionPass);
          if (passedTransition) {
            // Transition condition passed — advance to next stage
            const advRes = await fetch(`${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
              body: JSON.stringify({
                domain: domainCode, journeyName: targetJourneyName,
                actorRole: 'agent', channel: session.channel || 'web',
                intent: intentResult.intent,
                stageHint: passedTransition.to,
                context: enrichedContext
              }),
              signal: AbortSignal.timeout(10000)
            });
            if (advRes.ok) journeyResult = await advRes.json();
          }
        }
      } catch (err) {
        console.error('Stage classification error:', err.message);
        // Fallback: continue with original resolve (non-blocking)
      }
    }

    // Auto-advance through START/DECISION/TRANSFORM/empty stages (no interactive input needed)
    let advanceCount = 0;
    while (advanceCount < 5 && journeyResult?.executionBlueprint?.transitionCandidates?.length && (
      journeyResult?.stage?.stageType === 'START' ||
      journeyResult?.stage?.stageType === 'DECISION' ||
      journeyResult?.stage?.stageType === 'TRANSFORM' ||
      journeyResult?.executionBlueprint?.steps?.length === 0
    )) {
      const nextStage = journeyResult.executionBlueprint.transitionCandidates.find(t => t.conditionPass);
      if (!nextStage) break;
      try {
        const advanceRes = await fetch(`${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
          body: JSON.stringify({ domain: domainCode, journeyName: targetJourneyName, actorRole: 'agent', channel: session.channel || 'web', intent: intentResult.intent, stageHint: nextStage.to, context: { ...(session.context_json || {}), ...(intentResult.entities || {}) } }),
          signal: AbortSignal.timeout(10000)
        });
        if (advanceRes.ok) journeyResult = await advanceRes.json();
        else break;
      } catch { break; }
      advanceCount++;
    }

    // If no journey found and fallback configured, try fallback
    if (!journeyResult && mcpApp.fallback_journey_code) {
      try {
        const fbRes = await fetch(`${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
          body: JSON.stringify({ domain: domainCode, journeyName: mcpApp.fallback_journey_code, actorRole: 'agent', channel: session.channel || 'web', intent: mcpApp.fallback_journey_code, context: {} }),
          signal: AbortSignal.timeout(10000)
        });
        if (fbRes.ok) journeyResult = await fbRes.json();
      } catch {}
    }

    // 6. Execute capabilities from blueprint
    const capabilities = [];
    const toolsCalled = [];
    // Build merged input from entities + session context + variables for capability execution
    const capabilityInput = { ...(session.context_json || {}), ...variables.session, ...variables.journey, ...(intentResult.entities || {}) };
    const chatCapOutputs = {}; // Accumulates outputs keyed by capabilityKey for STEP_OUTPUT resolution
    if (journeyResult?.executionBlueprint?.steps?.length) {
      for (const step of journeyResult.executionBlueprint.steps) {
        const capStart = Date.now();
        await logAppEvent(session.id, 'capability_started', { capability_key: step.capabilityKey });
        try {
          const execUrl = `${INTERNAL_SERVICE_MAP.registry}/execute`;
          // Use inputMapping when configured (resolves STEP_OUTPUT at runtime)
          const mappings = step.inputMapping || [];
          let mergedInput;
          if (mappings.length > 0) {
            mergedInput = resolveInputMapping(mappings, { context: capabilityInput, variables, stepOutputs: chatCapOutputs });
            console.log(`[V2 chat] ${step.capabilityKey} input via inputMapping:`, JSON.stringify(mergedInput));
          } else {
            const resolvedPreview = resolveVariableRefs(step.inputPreview || {}, variables);
            mergedInput = { ...capabilityInput, ...resolvedPreview };
          }
          const execRes = await fetch(execUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
            body: JSON.stringify({
              capability_key: step.capabilityKey,
              version: step.resolvedVersion || null,
              invocation_source: 'mcp-v2',
              correlation_id: session.id,
              input_json: mergedInput,
              requested_by: 'mcp-app-v2'
            }),
            signal: AbortSignal.timeout(15000)
          });
          const execData = await execRes.json();
          const capDuration = Date.now() - capStart;
          const capEntry = {
            capabilityKey: step.capabilityKey,
            status: execData.status || (execRes.ok ? 'SUCCEEDED' : 'FAILED'),
            duration_ms: capDuration,
            output: execData.output_json || execData
          };
          capabilities.push(capEntry);

          // Accumulate output for STEP_OUTPUT resolution in subsequent steps
          if (capEntry.status === 'SUCCEEDED' && capEntry.output) {
            chatCapOutputs[step.capabilityKey] = capEntry.output;
          }

          // Track tools invoked by capability
          if (execData.tools_invoked) {
            for (const t of execData.tools_invoked) toolsCalled.push(t);
            await logAppEvent(session.id, 'tool_invoked', { capability_key: step.capabilityKey, tools: execData.tools_invoked }, capDuration);
          }

          await logAppEvent(session.id, 'capability_completed', {
            capability_key: step.capabilityKey, status: capEntry.status, duration_ms: capDuration
          }, capDuration);
          if (memory) memory.logOperationalEvent(session.id, capEntry.status === 'SUCCEEDED' ? 'capability.executed' : 'capability.failed', {
            capabilityKey: step.capabilityKey, duration_ms: capDuration
          }, capDuration).catch(() => {});
        } catch (execErr) {
          capabilities.push({ capabilityKey: step.capabilityKey, status: 'FAILED', error: execErr.message });
          await logAppEvent(session.id, 'capability_completed', { capability_key: step.capabilityKey, status: 'FAILED', error: execErr.message }, Date.now() - capStart);
          if (memory) memory.logOperationalEvent(session.id, 'capability.failed', { capabilityKey: step.capabilityKey, error: execErr.message }).catch(() => {});
        }
      }
    }

    // Apply TRANSFORM output mappings if stage is TRANSFORM
    if (journeyResult?.stage?.stageType === 'TRANSFORM' && journeyResult?.stage?.outputMapping?.length) {
      const transformOutputs = {};
      for (const cap of capabilities) {
        if (cap.status === 'SUCCEEDED' && cap.output) {
          Object.assign(transformOutputs, cap.output);
          if (cap.output.body && typeof cap.output.body === 'object') {
            Object.assign(transformOutputs, cap.output.body);
          }
        }
      }
      applyOutputMappings(journeyResult.stage.outputMapping, transformOutputs, variables);
    }

    // Build merged capability output for UI data binding
    // capabilityOutputsKeyed: keyed by capabilityKey with body unwrapped (for inputMapping CONTEXT paths)
    const capabilityOutputsKeyed = {};
    const capabilityOutputsRaw = {};
    for (const cap of capabilities) {
      if (cap.status === 'SUCCEEDED' && cap.output) {
        capabilityOutputsRaw[cap.capabilityKey] = cap.output;
        const out = cap.output;
        capabilityOutputsKeyed[cap.capabilityKey] = (out.body && typeof out.body === 'object') ? out.body : out;
      }
    }
    // Flatten: extract body from first successful capability for UI data binding
    let capabilityOutputs = capabilityOutputsRaw;
    const firstSuccessful = capabilities.find(c => c.status === 'SUCCEEDED' && c.output);
    if (firstSuccessful) {
      const out = firstSuccessful.output;
      if (out.body && typeof out.body === 'object') {
        capabilityOutputs = out.body;
      } else if (out.httpStatus !== undefined) {
        const { httpStatus, ...rest } = out;
        capabilityOutputs = rest;
      }
    }

    // 7. Resolve UI component
    const stageCode = journeyResult?.stage?.stageKey;
    const journeyCode = journeyResult?.journey?.name;
    const firstCapability = capabilities.length > 0 ? capabilities[0].capabilityKey : null;

    // Build actions from execution blueprint transitions + manual gates
    // Skip transitions to END stages — they don't need user interaction
    const uiActions = [];
    if (journeyResult?.executionBlueprint?.transitionCandidates) {
      for (const t of journeyResult.executionBlueprint.transitionCandidates) {
        if (t.conditionPass && t.toType !== 'END') {
          uiActions.push({
            action_key: `transition_${t.to}`,
            label: t.description || t.to,
            style: 'secondary',
            capability_code: null,
            requires_confirmation: false,
            input_schema: {}
          });
        }
      }
    }
    // Manual approval gate capabilities as actions
    const executedKeys = new Set(capabilities.map(c => c.capabilityKey));
    if (journeyResult?.executionBlueprint?.steps) {
      for (const step of journeyResult.executionBlueprint.steps) {
        if (!executedKeys.has(step.capabilityKey) && step.gate?.type === 'MANUAL_APPROVAL') {
          uiActions.push({
            action_key: step.capabilityKey,
            label: step.capabilityKey.replace(/-|_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            style: 'primary',
            capability_code: step.capabilityKey,
            requires_confirmation: true,
            input_schema: step.inputPreview || {}
          });
        }
      }
    }

    const uiResolveStart = Date.now();
    const uiResult = await resolveUIComponent({
      domainCode,
      journeyCode,
      stageCode,
      capabilityCode: firstCapability
    });
    const mergedActions = [...uiActions, ...(uiResult?.actions || [])];
    const uiBlock = buildUIBlock(uiResult, capabilityOutputs, mergedActions);
    await logAppEvent(session.id, 'ui_resolved', {
      component: uiBlock.component, score: uiBlock.resolver_score, had_match: !!uiResult
    }, Date.now() - uiResolveStart);

    // 8. Build LLM summary message (with assistant persona if journey has one)
    let chatMessage = 'Processamento concluído.';
    try {
      const journeyId = journeyResult?.journey?.id || session.current_journey_id;
      const assistantCtx = await loadAssistantContext(journeyId);
      const summaryMessages = [
        {
          role: 'system',
          content: `Resuma brevemente os resultados para o atendente, em português. Seja conciso (1-2 frases). Inclua dados relevantes se disponíveis. Retorne JSON: { "message": "string" }${assistantCtx}`
        },
        {
          role: 'user',
          content: JSON.stringify({
            intent: intentResult,
            journey: journeyResult ? { name: journeyResult.journey?.name, stage: journeyResult.stage?.stageName } : null,
            capabilities: capabilities.map(c => ({ key: c.capabilityKey, status: c.status, output: c.output }))
          })
        }
      ];
      const summary = await callLLM(mcpApp.llm_resource_key, summaryMessages, { sessionId: session.id, appId: mcpApp.id, purpose: 'session_summary' });
      chatMessage = summary.message || chatMessage;
    } catch {
      const succeeded = capabilities.filter(c => c.status === 'SUCCEEDED').length;
      const failed = capabilities.filter(c => c.status === 'FAILED').length;
      chatMessage = `Intent: ${intentResult.intent} (${(intentResult.confidence * 100).toFixed(0)}%). ${succeeded} capabilities executadas${failed ? `, ${failed} falhas` : ''}.`;
    }

    // 9. Update session
    const newHistory = [
      ...history,
      { role: 'user', content: message },
      { role: 'assistant', content: chatMessage, meta: { intent: intentResult, capabilities: capabilities.map(c => ({ key: c.capabilityKey, status: c.status })) } }
    ];
    const newContext = { ...(session.context_json || {}), ...(intentResult.entities || {}), ...capabilityOutputs, ...capabilityOutputsKeyed, ...(stageClassification || {}), _last_journey_name: targetJourneyName };
    const newStageKey = journeyResult?.stage?.stageKey || session.current_stage_key;
    const newJourneyId = journeyResult?.journey?.id || session.current_journey_id;

    // Clear journey variables when journey changes
    if (newJourneyId && newJourneyId !== session.current_journey_id) {
      console.log(`[V2 engine] Journey changed: clearing journey variables`);
      variables.journey = {};
    }

    await pool.query(
      `UPDATE mcp_sessions SET
        history_json = $2::jsonb, context_json = $3::jsonb, current_stage_key = $4,
        current_journey_id = $5, journey_code = $6, journey_version = $7,
        last_ui_json = $8::jsonb, variables_json = $9::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [session.id, JSON.stringify(newHistory), JSON.stringify(newContext), newStageKey,
       newJourneyId, journeyCode || session.journey_code,
       journeyResult?.version?.version || session.journey_version,
       JSON.stringify(uiBlock), JSON.stringify(variables)]
    );

    // 10. Persist memory (non-blocking)
    if (memory) {
      const turnIndex = history.length;
      const memOps = [
        memory.saveConversationalMemory(session.id, { turnIndex, role: 'user', content: message, intent: intentResult?.intent, confidence: intentResult?.confidence }),
        memory.saveConversationalMemory(session.id, { turnIndex: turnIndex + 1, role: 'assistant', content: chatMessage, capabilitiesUsed: capabilities.filter(c => c.status === 'SUCCEEDED').map(c => c.capabilityKey), journeyStage: newStageKey })
      ];
      if (journeyResult?.stage) memOps.push(memory.saveJourneyState(session.id, journeyResult, capabilities, session.current_stage_key));
      const entityId = newContext.cpf || newContext.customerId || newContext._primary_entity_id || null;
      if (entityId) memOps.push(memory.updateCustomerMemory(entityId, session.id, intentResult, capabilities));
      if (turnIndex > 15) memOps.push(memory.summarizeOlderTurns(session.id, (msgs) => callLLM(mcpApp.llm_resource_key, msgs)));
      Promise.all(memOps).catch(err => console.error('V2 memory persist error:', err.message));
    }

    // 11. Return V2 response
    const journeyState = journeyResult ? {
      journey_code: journeyCode,
      journey_version: journeyResult.version?.version || null,
      stage_code: journeyResult.stage?.stageKey,
      stage_name: journeyResult.stage?.stageName,
      stage_type: journeyResult.stage?.stageType,
      transitions: (journeyResult.executionBlueprint?.transitionCandidates || []).map(t => ({ to: t.to, description: t.description || t.to }))
    } : null;

    return res.json({
      session_id: session.id,
      chat_message: chatMessage,
      ui: uiBlock,
      journey_state: journeyState,
      debug: {
        intent: intentResult,
        capabilities_executed: capabilities.map(c => c.capabilityKey),
        tools_called: toolsCalled,
        ui_resolver_score: uiBlock.resolver_score
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'V2 message processing failed', ...safeError(error) });
  }
});

// ─── V2 Action: execute UI action → capability → re-resolve UI ──────────────

app.post('/api/v2/mcp-apps/:appId/sessions/:sessionId/actions/:actionKey', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    // API key auth for external access
    const authCheck = await authenticateApiKey(req);
    if (authCheck?.error) return res.status(authCheck.status).json({ message: authCheck.error });
    if (authCheck && authCheck.appId !== req.params.appId) return res.status(403).json({ message: 'API key not authorized for this app' });

    // If no API key, try Bearer JWT (internal proxy calls)
    if (!authCheck) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!token) return res.status(401).json({ message: 'Authentication required' });
      try {
        req.user = jwt.verify(token, JWT_SECRET);
      } catch (err) {
        return res.status(401).json({ message: 'Invalid token' });
      }
    }

    const { input } = req.body;
    const { appId, sessionId, actionKey } = req.params;

    // Load app + session
    const appResult = await pool.query('SELECT * FROM mcp_apps WHERE id = $1', [appId]);
    if (!appResult.rowCount) return res.status(404).json({ message: 'MCP app not found' });
    const mcpApp = appResult.rows[0];

    const sResult = await pool.query('SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2', [sessionId, mcpApp.id]);
    if (!sResult.rowCount) return res.status(404).json({ message: 'Session not found' });
    const session = sResult.rows[0];
    const lastUI = session.last_ui_json || {};

    // Find action in last UI
    const action = (lastUI.actions || []).find(a => a.action_key === actionKey);
    const capabilityKey = action?.capability_code || actionKey;

    await logAppEvent(session.id, 'action_clicked', { action_key: actionKey, capability_code: capabilityKey });

    // Execute capability
    const capStart = Date.now();
    let capResult = { capabilityKey, status: 'SKIPPED', output: null };

    if (capabilityKey && !actionKey.startsWith('transition_')) {
      await logAppEvent(session.id, 'capability_started', { capability_key: capabilityKey });
      try {
        const execUrl = `${INTERNAL_SERVICE_MAP.registry}/execute`;
        const execRes = await fetch(execUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
          body: JSON.stringify({
            capability_key: capabilityKey,
            invocation_source: 'mcp-v2-action',
            correlation_id: session.id,
            input_json: input || {},
            requested_by: 'mcp-app-v2'
          }),
          signal: AbortSignal.timeout(15000)
        });
        const execData = await execRes.json();
        capResult = {
          capabilityKey,
          status: execData.status || (execRes.ok ? 'SUCCEEDED' : 'FAILED'),
          duration_ms: Date.now() - capStart,
          output: execData.output_json || execData
        };
        await logAppEvent(session.id, 'capability_completed', {
          capability_key: capabilityKey, status: capResult.status, duration_ms: capResult.duration_ms
        }, capResult.duration_ms);
      } catch (execErr) {
        capResult = { capabilityKey, status: 'FAILED', error: execErr.message };
        await logAppEvent(session.id, 'capability_completed', { capability_key: capabilityKey, status: 'FAILED', error: execErr.message }, Date.now() - capStart);
      }
    }

    // Update context with action result
    const newContext = { ...(session.context_json || {}) };
    if (capResult.status === 'SUCCEEDED' && capResult.output) {
      newContext[capResult.capabilityKey] = capResult.output;
    }

    // Check journey transitions (action may advance stage)
    let journeyResult = null;
    const domainCode = mcpApp.default_domain_code || mcpApp.domain;
    if (actionKey.startsWith('transition_')) {
      const targetStage = actionKey.replace('transition_', '');
      try {
        const journeyUrl = `${INTERNAL_SERVICE_MAP.journey}/api/journey/resolve`;
        const jRes = await fetch(journeyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
          body: JSON.stringify({ domain: domainCode, journeyName: session.journey_code || null, actorRole: 'agent', channel: session.channel || 'web', intent: null, stageHint: targetStage, context: newContext }),
          signal: AbortSignal.timeout(10000)
        });
        if (jRes.ok) {
          journeyResult = await jRes.json();
          await logAppEvent(session.id, 'journey_stepped', { stage_code: journeyResult.stage?.stageKey, trigger: 'action_transition' });

          // Auto-execute capabilities of the new stage (ALWAYS gate)
          const steps = journeyResult.executionBlueprint?.steps || [];
          const actionVars = session.variables_json || { session: {}, journey: {} };
          if (!actionVars.session) actionVars.session = {};
          if (!actionVars.journey) actionVars.journey = {};
          for (const step of steps) {
            if (step.gate?.type !== 'ALWAYS') continue;
            try {
              // Use inputMapping when configured (journey-driven data flow)
              const mappings = step.inputMapping || [];
              let stepInput;
              if (mappings.length > 0) {
                stepInput = resolveInputMapping(mappings, { context: newContext, variables: actionVars, stepOutputs: newContext });
                console.log(`[V2 action] ${step.capabilityKey} input via inputMapping:`, JSON.stringify(stepInput));
              } else {
                // Fallback: use inputPreview resolved by JourneyDesigner
                stepInput = resolveVariableRefs(step.inputPreview || {}, actionVars);
              }
              if (input) Object.assign(stepInput, input);
              const execUrl = `${INTERNAL_SERVICE_MAP.registry}/execute`;
              const stepRes = await fetch(execUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'mcp-app-v2' },
                body: JSON.stringify({
                  capability_key: step.capabilityKey,
                  invocation_source: 'mcp-v2-action',
                  correlation_id: session.id,
                  input_json: stepInput,
                  requested_by: 'mcp-app-v2'
                }),
                signal: AbortSignal.timeout(15000)
              });
              const stepData = await stepRes.json();
              if (stepRes.ok && stepData.output_json) {
                newContext[step.capabilityKey] = stepData.output_json;
                capResult = { capabilityKey: step.capabilityKey, status: stepData.status || 'SUCCEEDED', duration_ms: stepData.duration_ms, output: stepData.output_json };
              }
            } catch (stepErr) {
              console.error(`[V2 action] Auto-execute step ${step.capabilityKey} failed:`, stepErr.message);
            }
          }
        }
      } catch {}
    }

    // Re-resolve UI component
    const stageCode = journeyResult?.stage?.stageKey || session.current_stage_key;
    const journeyCode = journeyResult?.journey?.name || session.journey_code;

    const uiResult = await resolveUIComponent({
      domainCode,
      journeyCode,
      stageCode,
      capabilityCode: capResult.capabilityKey
    });

    const capabilityOutputs = { ...newContext };
    const uiBlock = buildUIBlock(uiResult, capabilityOutputs, lastUI.actions || []);
    await logAppEvent(session.id, 'ui_resolved', { component: uiBlock.component, score: uiBlock.resolver_score, trigger: 'action' });

    // Update session
    const history = session.history_json || [];
    const newHistory = [...history, { role: 'system', content: `Ação: ${actionKey} → ${capResult.status}`, meta: { action: actionKey, capability: capResult } }];
    const newStageKey = journeyResult?.stage?.stageKey || session.current_stage_key;

    await pool.query(
      `UPDATE mcp_sessions SET history_json = $2::jsonb, context_json = $3::jsonb, current_stage_key = $4,
       journey_code = $5, last_ui_json = $6::jsonb, updated_at = NOW() WHERE id = $1`,
      [session.id, JSON.stringify(newHistory), JSON.stringify(newContext), newStageKey,
       journeyCode || session.journey_code, JSON.stringify(uiBlock)]
    );

    // Build journey state
    const journeyState = journeyResult ? {
      journey_code: journeyCode,
      journey_version: journeyResult.version?.version || session.journey_version,
      stage_code: journeyResult.stage?.stageKey,
      stage_name: journeyResult.stage?.stageName,
      stage_type: journeyResult.stage?.stageType,
      transitions: (journeyResult.executionBlueprint?.transitionCandidates || []).map(t => ({ to: t.to, description: t.description || t.to }))
    } : (session.journey_code ? { journey_code: session.journey_code, journey_version: session.journey_version, stage_code: newStageKey } : null);

    return res.json({
      session_id: session.id,
      chat_message: `Ação ${actionKey} executada: ${capResult.status}`,
      ui: uiBlock,
      journey_state: journeyState,
      debug: {
        intent: null,
        capabilities_executed: capResult.status !== 'SKIPPED' ? [capResult.capabilityKey] : [],
        tools_called: [],
        ui_resolver_score: uiBlock.resolver_score
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'V2 action execution failed', ...safeError(error) });
  }
});

// ─── V2 State: session snapshot ──────────────────────────────────────────────

app.get('/api/v2/mcp-apps/:appId/sessions/:sessionId/state', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { appId, sessionId } = req.params;

    const sResult = await pool.query('SELECT * FROM mcp_sessions WHERE id = $1 AND app_id = $2', [sessionId, appId]);
    if (!sResult.rowCount) return res.status(404).json({ message: 'Session not found' });
    const session = sResult.rows[0];

    // Load events (last 50)
    const eventsResult = await pool.query(
      'SELECT * FROM mcp_app_events WHERE session_id = $1 ORDER BY created_at DESC LIMIT 50',
      [session.id]
    );

    // Load memory snapshot
    let memorySnapshot = null;
    if (memory) {
      try {
        const mem = await memory.getSessionMemory(session.id);
        memorySnapshot = {
          turnCount: mem?.conversational?.turnCount || 0,
          customerMemoryItems: Object.keys(mem?.customer?.learnedFacts || {}).length + Object.keys(mem?.customer?.riskFlags || {}).length,
          journeyStagesVisited: mem?.journeyState?.stagesVisited?.length || 0
        };
      } catch {}
    }

    return res.json({
      session_id: session.id,
      status: session.status,
      journey_state: session.journey_code ? {
        journey_code: session.journey_code,
        journey_version: session.journey_version,
        stage_code: session.current_stage_key
      } : null,
      last_ui: session.last_ui_json || null,
      memory: memorySnapshot,
      events: eventsResult.rows.reverse()
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to load session state', ...safeError(error) });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// ─── Knowledge Base: Document vectorization with pgvector ────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

// Auto-create KB tables
if (pool) {
  pool.query(`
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

    CREATE TABLE IF NOT EXISTS kb_audit_events (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      action TEXT NOT NULL,
      actor TEXT DEFAULT 'system',
      actor_role TEXT DEFAULT 'system',
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      entity_label TEXT,
      before_json JSONB,
      after_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_kb_audit_created ON kb_audit_events(created_at DESC);
  `).catch(e => console.error('KB tables auto-create:', e.message));
}

async function logKbAudit(req, action, entityType, entityId, entityLabel, before, after) {
  try {
    const actor = req?.header?.('x-actor-id') || 'system';
    const actorRole = req?.header?.('x-role') || 'system';
    await pool.query(
      `INSERT INTO kb_audit_events (action, actor, actor_role, entity_type, entity_id, entity_label, before_json, after_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
      [action, actor, actorRole, entityType, entityId, entityLabel, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]
    );
  } catch (e) { console.error('KB audit log error:', e.message); }
}

// GET /api/knowledge-bases — list KBs
app.get('/api/knowledge-bases', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (req.query.domain) { conditions.push(`domain = $${idx++}`); params.push(req.query.domain); }
    if (req.query.status) { conditions.push(`status = $${idx++}`); params.push(req.query.status); }
    if (req.query.q) { conditions.push(`(name ILIKE $${idx} OR description ILIKE $${idx})`); params.push(`%${req.query.q}%`); idx++; }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM knowledge_bases ${where} ORDER BY updated_at DESC`, params);

    return res.json({ items: rows, total: rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list knowledge bases', ...safeError(error) });
  }
});

// POST /api/knowledge-bases — create KB
app.post('/api/knowledge-bases', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, description, domain, llm_resource_key, embedding_model, chunk_size, chunk_overlap } = req.body;
    if (!name || !llm_resource_key) return res.status(400).json({ message: 'name and llm_resource_key are required' });

    const { rows } = await pool.query(
      `INSERT INTO knowledge_bases (name, description, domain, llm_resource_key, embedding_model, chunk_size, chunk_overlap)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [name, description || null, domain || null, llm_resource_key, embedding_model || 'text-embedding-3-small', chunk_size || 500, chunk_overlap || 50]
    );
    logKbAudit(req, 'CREATE', 'knowledge_base', rows[0].id, name, null, rows[0]);
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create knowledge base', ...safeError(error) });
  }
});

// GET /api/knowledge-bases/:kbId — detail with stats
app.get('/api/knowledge-bases/:kbId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!rows[0]) return res.status(404).json({ message: 'Knowledge base not found' });

    const stats = await pool.query(
      `SELECT status, COUNT(*)::int AS count FROM kb_documents WHERE kb_id = $1 GROUP BY status`,
      [req.params.kbId]
    );
    const statMap = { PENDING: 0, INDEXED: 0, FAILED: 0 };
    for (const s of stats.rows) statMap[s.status] = s.count;

    const docs = await pool.query(
      `SELECT id, title, source_type, source_name, chunk_index, total_chunks, status, error_message, token_count, created_at
       FROM kb_documents WHERE kb_id = $1 AND chunk_index = 0 ORDER BY created_at DESC`,
      [req.params.kbId]
    );

    return res.json({ ...rows[0], stats: statMap, documents: docs.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load knowledge base', ...safeError(error) });
  }
});

// PUT /api/knowledge-bases/:kbId — update KB
app.put('/api/knowledge-bases/:kbId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, description, domain, status, llm_resource_key, embedding_model, chunk_size, chunk_overlap } = req.body;
    const fields = [];
    const params = [];
    let idx = 1;

    if (name !== undefined) { fields.push(`name = $${idx++}`); params.push(name); }
    if (description !== undefined) { fields.push(`description = $${idx++}`); params.push(description); }
    if (domain !== undefined) { fields.push(`domain = $${idx++}`); params.push(domain); }
    if (status !== undefined) { fields.push(`status = $${idx++}`); params.push(status); }
    if (llm_resource_key !== undefined) { fields.push(`llm_resource_key = $${idx++}`); params.push(llm_resource_key); }
    if (embedding_model !== undefined) { fields.push(`embedding_model = $${idx++}`); params.push(embedding_model); }
    if (chunk_size !== undefined) { fields.push(`chunk_size = $${idx++}`); params.push(chunk_size); }
    if (chunk_overlap !== undefined) { fields.push(`chunk_overlap = $${idx++}`); params.push(chunk_overlap); }

    if (fields.length === 0) return res.status(400).json({ message: 'No fields to update' });

    // Fetch before state for audit
    const { rows: beforeRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!beforeRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });

    fields.push('updated_at = NOW()');
    params.push(req.params.kbId);

    const { rows } = await pool.query(
      `UPDATE knowledge_bases SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    logKbAudit(req, 'UPDATE', 'knowledge_base', req.params.kbId, rows[0].name, beforeRows[0], rows[0]);
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update knowledge base', ...safeError(error) });
  }
});

// DELETE /api/knowledge-bases/:kbId — delete KB + documents (cascade)
app.delete('/api/knowledge-bases/:kbId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: beforeRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!beforeRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });
    await pool.query('DELETE FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    logKbAudit(req, 'DELETE', 'knowledge_base', req.params.kbId, beforeRows[0].name, beforeRows[0], null);
    return res.json({ message: 'Knowledge base deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete knowledge base', ...safeError(error) });
  }
});

// GET /api/knowledge-bases/:kbId/documents/:docId — get document detail with original content
app.get('/api/knowledge-bases/:kbId/documents/:docId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows } = await pool.query(
      `SELECT id, kb_id, title, original_content, chunk_content, chunk_index, total_chunks,
              source_type, source_name, status, error_message, token_count, created_at
       FROM kb_documents WHERE id = $1 AND kb_id = $2`,
      [req.params.docId, req.params.kbId]
    );
    if (!rows[0]) return res.status(404).json({ message: 'Document not found' });

    // If this is chunk_index=0, also get all chunks for this document
    const doc = rows[0];
    let chunks = [];
    if (doc.total_chunks > 1) {
      const { rows: chunkRows } = await pool.query(
        `SELECT id, chunk_index, chunk_content, status, token_count FROM kb_documents
         WHERE kb_id = $1 AND title = $2 ORDER BY chunk_index`,
        [req.params.kbId, doc.title]
      );
      chunks = chunkRows;
    }

    return res.json({ ...doc, chunks });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load document', ...safeError(error) });
  }
});

// POST /api/knowledge-bases/:kbId/documents — add document (text or file upload)
app.post('/api/knowledge-bases/:kbId/documents', express.json({ limit: '2mb' }), async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: kbRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!kbRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });
    const kb = kbRows[0];

    let title, content, sourceType, sourceName;
    const contentType = req.headers['content-type'] || '';

    if (contentType.includes('application/json')) {
      // JSON body: { title, content, source_type }
      ({ title, content, source_type: sourceType } = req.body);
      sourceName = req.body.source_name || null;
    } else {
      // Raw text body with headers
      title = req.headers['x-document-title'] || 'Untitled';
      sourceType = req.headers['x-source-type'] || 'TXT';
      sourceName = req.headers['x-source-name'] || null;
      content = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    }

    if (!title || !content) return res.status(400).json({ message: 'title and content are required' });

    // Chunk the content
    const chunks = chunkText(content, kb.chunk_size, kb.chunk_overlap);

    // Insert all chunks as PENDING documents
    const insertedIds = [];
    for (let i = 0; i < chunks.length; i++) {
      const { rows } = await pool.query(
        `INSERT INTO kb_documents (kb_id, title, original_content, chunk_content, chunk_index, total_chunks, source_type, source_name, token_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [req.params.kbId, title, i === 0 ? content : '', chunks[i], i, chunks.length, sourceType || 'MANUAL', sourceName, Math.ceil(chunks[i].length / 4)]
      );
      insertedIds.push(rows[0].id);
    }

    // Update document count
    await pool.query(
      `UPDATE knowledge_bases SET document_count = (SELECT COUNT(DISTINCT title) FROM kb_documents WHERE kb_id = $1), updated_at = NOW() WHERE id = $1`,
      [req.params.kbId]
    );

    logKbAudit(req, 'ADD_DOCUMENT', 'kb_document', insertedIds[0], title, null, { kb_id: req.params.kbId, title, source_type: sourceType, chunks: chunks.length });
    return res.status(201).json({ message: `Document added: ${chunks.length} chunk(s)`, chunks: chunks.length, ids: insertedIds });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to add document', ...safeError(error) });
  }
});

// POST /api/knowledge-bases/:kbId/documents/:docId/index — vectorize a single document
app.post('/api/knowledge-bases/:kbId/documents/:docId/index', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: kbRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!kbRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });
    const kb = kbRows[0];

    // Find all chunks for this document (by doc ID or same title if chunk_index > 0)
    const { rows: doc } = await pool.query('SELECT * FROM kb_documents WHERE id = $1 AND kb_id = $2', [req.params.docId, req.params.kbId]);
    if (!doc[0]) return res.status(404).json({ message: 'Document not found' });

    // Get all chunks for this document
    const { rows: chunks } = await pool.query(
      'SELECT * FROM kb_documents WHERE kb_id = $1 AND title = $2 ORDER BY chunk_index',
      [req.params.kbId, doc[0].title]
    );

    let indexed = 0;
    let failed = 0;
    for (const chunk of chunks) {
      try {
        const embedding = await getEmbedding(kb.llm_resource_key, chunk.chunk_content, kb.embedding_model);
        if (embedding) {
          const vectorStr = `[${embedding.join(',')}]`;
          await pool.query(
            `UPDATE kb_documents SET embedding = $1, status = 'INDEXED', error_message = NULL WHERE id = $2`,
            [vectorStr, chunk.id]
          );
          indexed++;
        } else {
          await pool.query(`UPDATE kb_documents SET status = 'FAILED', error_message = 'Empty embedding returned' WHERE id = $1`, [chunk.id]);
          failed++;
        }
      } catch (embErr) {
        await pool.query(`UPDATE kb_documents SET status = 'FAILED', error_message = $1 WHERE id = $2`, [embErr.message, chunk.id]);
        failed++;
      }
    }

    return res.json({ message: `Indexed ${indexed} chunk(s), ${failed} failed`, indexed, failed, total: chunks.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to index document', ...safeError(error) });
  }
});

// POST /api/knowledge-bases/:kbId/index-all — vectorize all PENDING documents
app.post('/api/knowledge-bases/:kbId/index-all', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: kbRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!kbRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });
    const kb = kbRows[0];

    const { rows: pending } = await pool.query(
      `SELECT * FROM kb_documents WHERE kb_id = $1 AND status = 'PENDING' ORDER BY created_at, chunk_index`,
      [req.params.kbId]
    );

    if (pending.length === 0) return res.json({ message: 'No pending documents', indexed: 0, failed: 0 });

    let indexed = 0;
    let failed = 0;
    for (const chunk of pending) {
      try {
        const embedding = await getEmbedding(kb.llm_resource_key, chunk.chunk_content, kb.embedding_model);
        if (embedding) {
          const vectorStr = `[${embedding.join(',')}]`;
          await pool.query(
            `UPDATE kb_documents SET embedding = $1, status = 'INDEXED', error_message = NULL WHERE id = $2`,
            [vectorStr, chunk.id]
          );
          indexed++;
        } else {
          await pool.query(`UPDATE kb_documents SET status = 'FAILED', error_message = 'Empty embedding returned' WHERE id = $1`, [chunk.id]);
          failed++;
        }
      } catch (embErr) {
        await pool.query(`UPDATE kb_documents SET status = 'FAILED', error_message = $1 WHERE id = $2`, [embErr.message, chunk.id]);
        failed++;
      }
    }

    return res.json({ message: `Indexed ${indexed} chunk(s), ${failed} failed`, indexed, failed, total: pending.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to index documents', ...safeError(error) });
  }
});

// POST /api/knowledge-bases/:kbId/search — semantic search
app.post('/api/knowledge-bases/:kbId/search', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: kbRows } = await pool.query('SELECT * FROM knowledge_bases WHERE id = $1', [req.params.kbId]);
    if (!kbRows[0]) return res.status(404).json({ message: 'Knowledge base not found' });
    const kb = kbRows[0];

    const { query, top_k } = req.body;
    if (!query) return res.status(400).json({ message: 'query is required' });
    const limit = Math.min(Number(top_k) || 5, 20);

    // Generate embedding for the query
    const queryEmbedding = await getEmbedding(kb.llm_resource_key, query, kb.embedding_model);
    if (!queryEmbedding) return res.status(500).json({ message: 'Failed to generate query embedding' });

    const vectorStr = `[${queryEmbedding.join(',')}]`;

    // Cosine similarity search
    const { rows } = await pool.query(
      `SELECT id, title, chunk_content, chunk_index, source_type, source_name, token_count,
              1 - (embedding <=> $1::vector) AS similarity
       FROM kb_documents
       WHERE kb_id = $2 AND status = 'INDEXED'
       ORDER BY embedding <=> $1::vector
       LIMIT $3`,
      [vectorStr, req.params.kbId, limit]
    );

    return res.json({ query, results: rows, total: rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to search knowledge base', ...safeError(error) });
  }
});

// DELETE /api/knowledge-bases/:kbId/documents/:docId — delete a document and its chunks
app.delete('/api/knowledge-bases/:kbId/documents/:docId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows: doc } = await pool.query('SELECT title FROM kb_documents WHERE id = $1 AND kb_id = $2', [req.params.docId, req.params.kbId]);
    if (!doc[0]) return res.status(404).json({ message: 'Document not found' });

    // Delete all chunks with same title
    const { rowCount } = await pool.query(
      'DELETE FROM kb_documents WHERE kb_id = $1 AND title = $2',
      [req.params.kbId, doc[0].title]
    );

    // Update document count
    await pool.query(
      `UPDATE knowledge_bases SET document_count = (SELECT COUNT(DISTINCT title) FROM kb_documents WHERE kb_id = $1), updated_at = NOW() WHERE id = $1`,
      [req.params.kbId]
    );

    logKbAudit(req, 'DELETE_DOCUMENT', 'kb_document', req.params.docId, doc[0].title, { kb_id: req.params.kbId, title: doc[0].title }, null);
    return res.json({ message: `Deleted ${rowCount} chunk(s)` });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete document', ...safeError(error) });
  }
});

// GET /api/kb-audit — list KB audit events
app.get('/api/kb-audit', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (req.query.from) { conditions.push(`created_at >= $${idx++}`); params.push(req.query.from); }
    if (req.query.to) { conditions.push(`created_at <= $${idx++}`); params.push(req.query.to); }
    if (req.query.action) { conditions.push(`action = $${idx++}`); params.push(req.query.action); }
    if (req.query.entityType) { conditions.push(`entity_type = $${idx++}`); params.push(req.query.entityType); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    params.push(limit);

    const { rows } = await pool.query(
      `SELECT * FROM kb_audit_events ${where} ORDER BY created_at DESC LIMIT $${idx++}`,
      params
    );

    return res.json({ items: rows, total: rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list KB audit events', ...safeError(error) });
  }
});

// ─── API Catalog ────────────────────────────────────────────────────────────

async function ensureApiCatalogTables() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS api_catalog_services (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      name VARCHAR(200) NOT NULL,
      proxy_key VARCHAR(50),
      base_url TEXT,
      port INTEGER,
      health_path TEXT DEFAULT '/health',
      description TEXT,
      is_internal BOOLEAN DEFAULT false,
      status TEXT CHECK (status IN ('ACTIVE','INACTIVE')) DEFAULT 'ACTIVE',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS api_catalog_endpoints (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      service_id UUID NOT NULL REFERENCES api_catalog_services(id) ON DELETE CASCADE,
      method TEXT NOT NULL CHECK (method IN ('GET','POST','PUT','PATCH','DELETE')),
      path TEXT NOT NULL,
      description TEXT,
      parameters JSONB DEFAULT '{}',
      request_body JSONB DEFAULT '{}',
      response_schema JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_api_catalog_ep_svc ON api_catalog_endpoints(service_id);
  `).catch(e => console.error('API Catalog tables auto-create:', e.message));
}
ensureApiCatalogTables();

// GET /api/api-catalog/services — list services
app.get('/api/api-catalog/services', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (req.query.status) { conditions.push(`status = $${idx++}`); params.push(req.query.status); }
    if (req.query.q) { conditions.push(`(name ILIKE $${idx} OR description ILIKE $${idx})`); params.push(`%${req.query.q}%`); idx++; }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM api_catalog_services ${where} ORDER BY name`, params);

    // For each service, load endpoints
    for (const svc of rows) {
      const { rows: eps } = await pool.query('SELECT * FROM api_catalog_endpoints WHERE service_id = $1 ORDER BY path, method', [svc.id]);
      svc.endpoints = eps;
      svc.endpoint_count = eps.length;
    }

    return res.json({ items: rows, total: rows.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list services', ...safeError(error) });
  }
});

// POST /api/api-catalog/services — create service
app.post('/api/api-catalog/services', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, proxy_key, base_url, port, health_path, description, is_internal, status } = req.body;
    if (!name) return res.status(400).json({ message: 'name is required' });

    const { rows } = await pool.query(
      `INSERT INTO api_catalog_services (name, proxy_key, base_url, port, health_path, description, is_internal, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [name, proxy_key || null, base_url || null, port || null, health_path || '/health', description || null, is_internal || false, status || 'ACTIVE']
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create service', ...safeError(error) });
  }
});

// GET /api/api-catalog/services/:id — detail with endpoints
app.get('/api/api-catalog/services/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows } = await pool.query('SELECT * FROM api_catalog_services WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ message: 'Service not found' });

    const { rows: endpoints } = await pool.query(
      'SELECT * FROM api_catalog_endpoints WHERE service_id = $1 ORDER BY path, method',
      [req.params.id]
    );

    return res.json({ ...rows[0], endpoints });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load service', ...safeError(error) });
  }
});

// PUT /api/api-catalog/services/:id — update service
app.put('/api/api-catalog/services/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, proxy_key, base_url, port, health_path, description, is_internal, status } = req.body;
    const fields = [];
    const params = [];
    let idx = 1;

    if (name !== undefined) { fields.push(`name = $${idx++}`); params.push(name); }
    if (proxy_key !== undefined) { fields.push(`proxy_key = $${idx++}`); params.push(proxy_key); }
    if (base_url !== undefined) { fields.push(`base_url = $${idx++}`); params.push(base_url); }
    if (port !== undefined) { fields.push(`port = $${idx++}`); params.push(port); }
    if (health_path !== undefined) { fields.push(`health_path = $${idx++}`); params.push(health_path); }
    if (description !== undefined) { fields.push(`description = $${idx++}`); params.push(description); }
    if (is_internal !== undefined) { fields.push(`is_internal = $${idx++}`); params.push(is_internal); }
    if (status !== undefined) { fields.push(`status = $${idx++}`); params.push(status); }

    if (fields.length === 0) return res.status(400).json({ message: 'No fields to update' });
    fields.push('updated_at = NOW()');
    params.push(req.params.id);

    const { rows } = await pool.query(
      `UPDATE api_catalog_services SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ message: 'Service not found' });
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update service', ...safeError(error) });
  }
});

// DELETE /api/api-catalog/services/:id — delete service + endpoints (cascade)
app.delete('/api/api-catalog/services/:id', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rowCount } = await pool.query('DELETE FROM api_catalog_services WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: 'Service not found' });
    return res.json({ message: 'Service deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete service', ...safeError(error) });
  }
});

// POST /api/api-catalog/services/:id/endpoints — add endpoint
app.post('/api/api-catalog/services/:id/endpoints', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { method, path, description, parameters, request_body, response_schema } = req.body;
    if (!method || !path) return res.status(400).json({ message: 'method and path are required' });

    const { rows } = await pool.query(
      `INSERT INTO api_catalog_endpoints (service_id, method, path, description, parameters, request_body, response_schema)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb) RETURNING *`,
      [req.params.id, method, path, description || null, JSON.stringify(parameters || {}), JSON.stringify(request_body || {}), JSON.stringify(response_schema || {})]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to add endpoint', ...safeError(error) });
  }
});

// PUT /api/api-catalog/endpoints/:epId — update endpoint
app.put('/api/api-catalog/endpoints/:epId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { method, path, description, parameters, request_body, response_schema } = req.body;
    const fields = [];
    const params = [];
    let idx = 1;

    if (method !== undefined) { fields.push(`method = $${idx++}`); params.push(method); }
    if (path !== undefined) { fields.push(`path = $${idx++}`); params.push(path); }
    if (description !== undefined) { fields.push(`description = $${idx++}`); params.push(description); }
    if (parameters !== undefined) { fields.push(`parameters = $${idx++}::jsonb`); params.push(JSON.stringify(parameters)); }
    if (request_body !== undefined) { fields.push(`request_body = $${idx++}::jsonb`); params.push(JSON.stringify(request_body)); }
    if (response_schema !== undefined) { fields.push(`response_schema = $${idx++}::jsonb`); params.push(JSON.stringify(response_schema)); }

    if (fields.length === 0) return res.status(400).json({ message: 'No fields to update' });
    params.push(req.params.epId);

    const { rows } = await pool.query(
      `UPDATE api_catalog_endpoints SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ message: 'Endpoint not found' });
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update endpoint', ...safeError(error) });
  }
});

// DELETE /api/api-catalog/endpoints/:epId — delete endpoint
app.delete('/api/api-catalog/endpoints/:epId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rowCount } = await pool.query('DELETE FROM api_catalog_endpoints WHERE id = $1', [req.params.epId]);
    if (!rowCount) return res.status(404).json({ message: 'Endpoint not found' });
    return res.json({ message: 'Endpoint deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete endpoint', ...safeError(error) });
  }
});

// POST /api/api-catalog/discover — auto-discover API from URL
app.post('/api/api-catalog/discover', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { url } = req.body;
    if (!url) return res.status(400).json({ message: 'url is required' });

    try {
      await validateSsrfUrl(url);
    } catch (e) {
      return res.status(e.status || 400).json({ message: e.message });
    }

    const inputUrl = url.replace(/\/+$/, '');

    // Parse URL to extract origin and path separately
    let parsedUrl;
    try { parsedUrl = new URL(inputUrl); } catch { return res.status(400).json({ message: 'Invalid URL format' }); }
    const origin = parsedUrl.origin; // e.g. https://api.correios.com.br
    const inputPath = parsedUrl.pathname; // e.g. /cep/v1/ufs/AC

    // Try spec discovery on multiple base URLs: full input, origin, and intermediate paths
    const baseCandidates = [inputUrl, origin];
    // Add intermediate paths: /cep/v1, /cep
    const pathParts = inputPath.split('/').filter(Boolean);
    for (let i = pathParts.length - 1; i >= 1; i--) {
      baseCandidates.push(`${origin}/${pathParts.slice(0, i).join('/')}`);
    }
    // Deduplicate
    const uniqueBases = [...new Set(baseCandidates)];

    const specPaths = ['/openapi.json', '/swagger.json', '/api-docs', '/docs/openapi.json', '/v3/api-docs'];

    let spec = null;
    let specUrl = '';

    for (const base of uniqueBases) {
      for (const p of specPaths) {
        try {
          const r = await fetch(`${base}${p}`, { signal: AbortSignal.timeout(5000) });
          if (r.ok) {
            const contentType = r.headers.get('content-type') || '';
            if (contentType.includes('json') || p.endsWith('.json')) {
              spec = await r.json();
              specUrl = `${base}${p}`;
              break;
            }
          }
        } catch { /* continue */ }
      }
      if (spec) break;
    }

    if (!spec) {
      // No spec found — try probing the input URL directly to check reachability
      let probeOk = false;
      let probeStatus = 0;
      let probeContentType = '';
      let probeSample = null;

      try {
        const r = await fetch(inputUrl, {
          signal: AbortSignal.timeout(8000),
          headers: { 'Accept': 'application/json' }
        });
        probeStatus = r.status;
        probeContentType = r.headers.get('content-type') || '';
        probeOk = r.status < 500; // 2xx, 3xx, even 401/403 mean the service is reachable
        if (probeOk && probeContentType.includes('json')) {
          try {
            const body = await r.json();
            // Capture a small sample for display
            probeSample = JSON.stringify(body).substring(0, 500);
          } catch { /* ignore */ }
        }
      } catch { /* unreachable */ }

      // Also try health on the origin
      let healthOk = false;
      try {
        const r = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(5000) });
        healthOk = r.ok;
      } catch { /* ignore */ }

      const reachable = probeOk || healthOk;

      // If reachable, infer a basic endpoint from the input URL
      const inferredEndpoints = [];
      if (probeOk && inputPath && inputPath !== '/') {
        inferredEndpoints.push({
          method: 'GET',
          path: inputPath,
          description: `Endpoint detectado (HTTP ${probeStatus})`,
        });
      }

      return res.json({
        discovered: false,
        service_reachable: reachable,
        probe_status: probeStatus || null,
        probe_content_type: probeContentType || null,
        probe_sample: probeSample,
        inferred_service: reachable ? {
          name: parsedUrl.hostname.replace(/^api\./, '').split('.')[0],
          description: `API em ${parsedUrl.hostname}`,
          base_url: origin,
        } : null,
        inferred_endpoints: inferredEndpoints,
        message: reachable
          ? `Serviço acessível (HTTP ${probeStatus}) mas sem spec OpenAPI. ${probeStatus === 401 || probeStatus === 403 ? 'Requer autenticação.' : ''} Você pode salvar manualmente.`
          : 'Service not reachable',
        url: inputUrl,
      });
    }

    // Parse OpenAPI/Swagger spec
    const service = {
      name: spec.info?.title || 'Unknown Service',
      description: spec.info?.description || '',
      base_url: origin,
    };

    const endpoints = [];
    const paths = spec.paths || {};
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, detail] of Object.entries(methods)) {
        if (['get', 'post', 'put', 'patch', 'delete'].includes(method.toLowerCase())) {
          endpoints.push({
            method: method.toUpperCase(),
            path,
            description: detail.summary || detail.description || '',
            parameters: detail.parameters || {},
          });
        }
      }
    }

    return res.json({
      discovered: true,
      spec_url: specUrl,
      service,
      endpoints,
      total_endpoints: endpoints.length,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Discovery failed', ...safeError(error) });
  }
});

// ─── UI Component ↔ App Links ───────────────────────────────────────────────

async function ensureComponentAppLinksTable() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ui_component_app_links (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      component_id UUID NOT NULL,
      app_id UUID NOT NULL REFERENCES mcp_apps(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(component_id, app_id)
    );
    CREATE INDEX IF NOT EXISTS idx_comp_app_links_comp ON ui_component_app_links(component_id);
  `).catch(e => console.error('ui_component_app_links auto-create:', e.message));
}
ensureComponentAppLinksTable();

// GET /api/component-app-links/:componentId — list linked apps for a component
app.get('/api/component-app-links/:componentId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { rows } = await pool.query(
      `SELECT l.id AS link_id, l.app_id, l.created_at AS linked_at,
              a.name, a.domain, a.product_key, a.status, a.description
       FROM ui_component_app_links l
       JOIN mcp_apps a ON a.id = l.app_id
       WHERE l.component_id = $1
       ORDER BY l.created_at DESC`,
      [req.params.componentId]
    );
    return res.json({ items: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error', ...safeError(error) });
  }
});

// POST /api/component-app-links/:componentId — link an app
app.post('/api/component-app-links/:componentId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { app_id } = req.body;
    if (!app_id) return res.status(400).json({ message: 'app_id is required' });
    const { rows } = await pool.query(
      `INSERT INTO ui_component_app_links (component_id, app_id) VALUES ($1, $2)
       ON CONFLICT (component_id, app_id) DO NOTHING
       RETURNING *`,
      [req.params.componentId, app_id]
    );
    if (rows.length === 0) return res.json({ message: 'Already linked' });
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error', ...safeError(error) });
  }
});

// DELETE /api/component-app-links/:componentId/:appId — unlink an app
app.delete('/api/component-app-links/:componentId/:appId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    await pool.query(
      'DELETE FROM ui_component_app_links WHERE component_id = $1 AND app_id = $2',
      [req.params.componentId, req.params.appId]
    );
    return res.json({ message: 'Unlinked' });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error', ...safeError(error) });
  }
});

// ─── EOIW Session Domain Routes ─────────────────────────────────────────────

function computeSlaRisk(session) {
  if (session.status === 'CLOSED') return 'OK';
  const elapsed = (Date.now() - new Date(session.started_at).getTime()) / 60000;
  const pct = elapsed / (session.sla_minutes || 15);
  if (pct >= 1) return 'BREACH';
  if (pct >= 0.8) return 'WARNING';
  return 'OK';
}

function formatDuration(session) {
  if (session.status === 'CLOSED' && session.total_duration_seconds > 0) {
    const m = Math.floor(session.total_duration_seconds / 60);
    return `${m}m`;
  }
  const elapsed = Math.floor((Date.now() - new Date(session.started_at).getTime()) / 1000);
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

// ─── EOIW session ownership check (AUTHZ-03) ──────────────────────────
function checkSessionOwnership(req, session) {
  const requestingUserId = req.user?.sub;
  const requestingRole = req.user?.role || req.user?.studio_role || '';
  const isPrivileged = ['ADMIN', 'admin', 'SUPERVISOR', 'ops_lead'].includes(requestingRole);
  if (!isPrivileged && session.agent_id && session.agent_id !== requestingUserId) {
    return { forbidden: true };
  }
  return { forbidden: false };
}

app.get('/eoiw/sessions', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (req.query.agent_id) { conditions.push(`agent_id = $${idx++}`); params.push(req.query.agent_id); }
    if (req.query.status) { conditions.push(`status = $${idx++}`); params.push(req.query.status); }
    if (req.query.channel) { conditions.push(`channel = $${idx++}`); params.push(req.query.channel); }
    if (req.query.product_key) { conditions.push(`product_key = $${idx++}`); params.push(req.query.product_key); }
    if (req.query.date_from) { conditions.push(`started_at >= $${idx++}`); params.push(req.query.date_from); }
    if (req.query.date_to) { conditions.push(`started_at <= $${idx++}`); params.push(req.query.date_to); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const offset = Number(req.query.offset) || 0;

    const { rows } = await pool.query(
      `SELECT * FROM eoiw_service_sessions ${where} ORDER BY started_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const countResult = await pool.query(`SELECT COUNT(*) AS total FROM eoiw_service_sessions ${where}`, params);

    const items = rows.map(s => ({
      ...s,
      sla_risk: computeSlaRisk(s),
      duration_display: formatDuration(s)
    }));

    return res.json({ items, total: Number(countResult.rows[0].total) });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list sessions', ...safeError(error) });
  }
});

app.post('/eoiw/sessions', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { agent_id, customer_cpf, channel, product_key, sla_minutes } = req.body;
    if (!agent_id) return res.status(400).json({ message: 'agent_id is required' });

    let customerId = null;
    let customerName = null;
    const cpfDigits = customer_cpf ? customer_cpf.replace(/\D/g, '') : null;

    if (cpfDigits) {
      const custResult = await pool.query('SELECT customer_id, full_name FROM customers WHERE cpf = $1', [cpfDigits]);
      if (custResult.rows[0]) {
        customerId = custResult.rows[0].customer_id;
        customerName = custResult.rows[0].full_name;
      }
    }

    const { rows } = await pool.query(
      `INSERT INTO eoiw_service_sessions (agent_id, customer_id, customer_name, channel, product_key, sla_minutes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [agent_id, customerId, customerName, channel || 'CALL', product_key || null, sla_minutes || 15]
    );

    const session = rows[0];
    await pool.query(
      `INSERT INTO eoiw_session_messages (session_id, sender, content) VALUES ($1, 'SYSTEM', $2)`,
      [session.id, `Session started via ${session.channel}${product_key ? ` for ${product_key}` : ''}`]
    );

    return res.status(201).json({ ...session, sla_risk: 'OK', duration_display: '0s' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create session', ...safeError(error) });
  }
});

app.get('/eoiw/sessions/:id', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { rows } = await pool.query('SELECT * FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ message: 'Session not found' });

    const session = rows[0];
    const ownership = checkSessionOwnership(req, session);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const msgCount = await pool.query('SELECT COUNT(*) AS c FROM eoiw_session_messages WHERE session_id = $1', [req.params.id]);

    // Enrich with customer details if customer_id exists
    let customer = null;
    if (session.customer_id) {
      try {
        const [custRow, phones, products, tickets, invoices] = await Promise.all([
          pool.query('SELECT customer_id, full_name, cpf, segment, risk_level, lifetime_value, churn_score, address_city, address_state FROM customers WHERE customer_id = $1', [session.customer_id]),
          pool.query('SELECT phone_number, label FROM customer_phones WHERE customer_id = $1 ORDER BY label', [session.customer_id]),
          pool.query('SELECT product_id, product_name, status, contract_number, monthly_value, lifecycle_stage FROM product_instances WHERE customer_id = $1 ORDER BY contract_date DESC LIMIT 10', [session.customer_id]),
          pool.query("SELECT ticket_id, subject, type, status, created_at FROM tickets WHERE customer_id = $1 AND status NOT IN ('FECHADO', 'RESOLVIDO') ORDER BY created_at DESC LIMIT 10", [session.customer_id]),
          pool.query('SELECT invoice_id, reference_month, reference_year, total_amount, status, due_date FROM invoices WHERE customer_id = $1 ORDER BY due_date DESC LIMIT 5', [session.customer_id])
        ]);
        if (custRow.rows[0]) {
          const c = custRow.rows[0];
          const mainPhone = phones.rows[0]?.phone_number || null;
          customer = {
            ...c,
            email: null,
            phone: mainPhone,
            address: c.address_city && c.address_state ? `${c.address_city}, ${c.address_state}` : null,
            products: products.rows,
            tickets: tickets.rows,
            invoices: invoices.rows
          };
        }
      } catch (e) { console.error('Customer enrichment error:', e.message); }
    }

    return res.json({
      ...session,
      sla_risk: computeSlaRisk(session),
      duration_display: formatDuration(session),
      message_count: Number(msgCount.rows[0].c),
      customer
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to get session', ...safeError(error) });
  }
});

app.patch('/eoiw/sessions/:id', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const sessCheck = await pool.query('SELECT agent_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!sessCheck.rows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessCheck.rows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const fields = [];
    const params = [];
    let idx = 1;

    for (const key of ['status', 'current_stage', 'journey_code', 'journey_version', 'customer_name', 'product_key']) {
      if (req.body[key] !== undefined) { fields.push(`${key} = $${idx++}`); params.push(req.body[key]); }
    }
    if (req.body.status === 'CLOSED') {
      fields.push(`ended_at = NOW()`);
      fields.push(`total_duration_seconds = EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER`);
    }
    if (!fields.length) return res.status(400).json({ message: 'No fields to update' });

    fields.push('updated_at = NOW()');
    params.push(req.params.id);

    const { rows } = await pool.query(
      `UPDATE eoiw_service_sessions SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ message: 'Session not found' });

    return res.json({ ...rows[0], sla_risk: computeSlaRisk(rows[0]), duration_display: formatDuration(rows[0]) });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update session', ...safeError(error) });
  }
});

app.get('/eoiw/sessions/:id/messages', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const sessCheck = await pool.query('SELECT agent_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!sessCheck.rows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessCheck.rows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const { rows } = await pool.query(
      'SELECT * FROM eoiw_session_messages WHERE session_id = $1 ORDER BY created_at DESC LIMIT $2',
      [req.params.id, limit]
    );
    return res.json({ items: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list messages', ...safeError(error) });
  }
});

app.post('/eoiw/sessions/:id/messages', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const sessCheck = await pool.query('SELECT agent_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!sessCheck.rows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessCheck.rows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const { sender, content, metadata } = req.body;
    if (!sender || !content) return res.status(400).json({ message: 'sender and content are required' });

    const { rows } = await pool.query(
      `INSERT INTO eoiw_session_messages (session_id, sender, content, metadata) VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.params.id, sender, content, metadata || {}]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create message', ...safeError(error) });
  }
});

app.get('/eoiw/sessions/:id/events', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const sessCheck = await pool.query('SELECT agent_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!sessCheck.rows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessCheck.rows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const { rows } = await pool.query(
      'SELECT * FROM eoiw_session_events WHERE session_id = $1 ORDER BY created_at DESC LIMIT $2',
      [req.params.id, limit]
    );
    return res.json({ items: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list events', ...safeError(error) });
  }
});

// DELETE /eoiw/sessions/cleanup — delete sessions older than N days
app.delete('/eoiw/sessions/cleanup', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const days = Math.max(1, Math.min(Number(req.query.older_than_days) || 7, 365));
    const dryRun = req.query.dry_run === 'true';

    // Find sessions to delete
    const { rows: targets } = await pool.query(
      `SELECT id, mcp_session_id, customer_name, channel, status, started_at
       FROM eoiw_service_sessions
       WHERE started_at < NOW() - INTERVAL '1 day' * $1`,
      [days]
    );

    if (dryRun) {
      return res.json({
        dry_run: true,
        would_delete: targets.length,
        sessions: targets.map(t => ({
          id: t.id,
          customer_name: t.customer_name,
          channel: t.channel,
          status: t.status,
          started_at: t.started_at
        }))
      });
    }

    // Collect linked MCP session IDs for cascade cleanup
    const mcpSessionIds = targets.map(t => t.mcp_session_id).filter(Boolean);
    const eoiwIds = targets.map(t => t.id);

    // Delete EOIW sessions (messages + events cascade automatically)
    const { rowCount: deletedEoiw } = await pool.query(
      'DELETE FROM eoiw_service_sessions WHERE id = ANY($1)',
      [eoiwIds]
    );

    // Delete linked MCP sessions (memory tables cascade automatically)
    let deletedMcp = 0;
    if (mcpSessionIds.length > 0) {
      const { rowCount } = await pool.query(
        'DELETE FROM mcp_sessions WHERE id = ANY($1)',
        [mcpSessionIds]
      );
      deletedMcp = rowCount;
    }

    return res.json({
      deleted: deletedEoiw,
      mcp_sessions_deleted: deletedMcp,
      older_than_days: days,
      message: `${deletedEoiw} sessao(oes) removida(s) com mais de ${days} dias.`
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to cleanup sessions', ...safeError(error) });
  }
});

// ─── EOIW Memory Layer Endpoints ─────────────────────────────────────────────

// GET /eoiw/sessions/:id/memory-view — formatted memory view for frontend
app.get('/eoiw/sessions/:id/memory-view', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  if (!memory) return res.status(501).json({ message: 'Memory layer not available' });
  try {
    // Get service session + linked MCP session
    const { rows: sessRows } = await pool.query(
      'SELECT s.*, s.mcp_session_id FROM eoiw_service_sessions s WHERE s.id = $1', [req.params.id]
    );
    if (!sessRows[0]) return res.status(404).json({ message: 'Session not found' });
    const session = sessRows[0];
    const ownership = checkSessionOwnership(req, session);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    if (!session.mcp_session_id) {
      return res.json({ flags: [], summary: null, journeyPath: [], lastCapabilities: [] });
    }

    // Load full memory from MCP session
    const mcpSession = await pool.query('SELECT * FROM mcp_sessions WHERE id = $1', [session.mcp_session_id]);
    const cpf = mcpSession.rows[0]?.customer_cpf;
    const mem = await memory.loadMemory(session.mcp_session_id, cpf);

    // Format flags from customer risk_flags
    const flags = Object.entries(mem.customer.riskFlags || {}).map(([key, val]) => ({
      key,
      label: typeof val === 'object' ? (val.label || key.replace(/_/g, ' ')) : key.replace(/_/g, ' '),
      severity: typeof val === 'object' ? (val.level || val.severity || 'MEDIUM') : 'MEDIUM',
      detail: typeof val === 'object' ? val : { value: val },
      createdAt: typeof val === 'object' ? val.timestamp : null
    }));

    // Format summary
    const summary = {
      turnCount: mem.conversational.turnCount,
      conversationSummary: mem.conversational.summary,
      currentStage: mem.journeyState.currentStage,
      currentStageName: mem.journeyState.currentStageName,
      stagesVisited: mem.journeyState.stagesVisited.length,
      lastCapabilities: mem.journeyState.lastCapabilities,
      learnedFacts: mem.customer.learnedFacts,
      preferences: mem.customer.preferences
    };

    // Journey path
    const journeyPath = mem.journeyState.stagesVisited.map(s => ({
      stageKey: s.stageKey,
      stageName: s.stageName,
      stageType: s.stageType,
      capabilities: s.capabilities,
      timestamp: s.timestamp
    }));

    // Last capabilities (from most recent stage)
    const lastCapabilities = (mem.journeyState.lastCapabilities || []).map(c => ({
      capabilityKey: c.capabilityKey || c,
      status: c.status || 'SUCCEEDED',
      durationMs: c.duration_ms || null
    }));

    return res.json({ flags, summary, journeyPath, lastCapabilities });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load memory view', ...safeError(error) });
  }
});

// GET /eoiw/sessions/:id/timeline — operational event timeline
app.get('/eoiw/sessions/:id/timeline', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { rows: sessRows } = await pool.query(
      'SELECT agent_id, mcp_session_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]
    );
    if (!sessRows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessRows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    if (!sessRows[0].mcp_session_id) {
      return res.json({ items: [], total: 0 });
    }

    const mcpSessionId = sessRows[0].mcp_session_id;
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const offset = Number(req.query.offset) || 0;
    const typeFilter = req.query.type; // e.g. 'journey', 'capability', 'llm'

    let where = 'WHERE session_id = $1';
    const params = [mcpSessionId];
    let idx = 2;

    if (typeFilter) {
      where += ` AND event_type LIKE $${idx}`;
      params.push(`${typeFilter}.%`);
      idx++;
    }

    const [eventsResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, event_type, event_data, actor, duration_ms, created_at
         FROM memory_operational_events ${where}
         ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        params
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total FROM memory_operational_events ${where}`,
        params
      )
    ]);

    const items = eventsResult.rows.map(e => ({
      id: e.id,
      type: e.event_type,
      actor: e.actor,
      payload: e.event_data,
      durationMs: e.duration_ms,
      ts: e.created_at
    }));

    return res.json({ items, total: countResult.rows[0]?.total || 0 });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load timeline', ...safeError(error) });
  }
});

// POST /eoiw/sessions/:id/notes — agent adds a note to the session
app.post('/eoiw/sessions/:id/notes', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { rows: sessRows } = await pool.query(
      'SELECT agent_id, mcp_session_id, customer_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]
    );
    if (!sessRows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessRows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    const { content, category } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ message: 'content is required' });

    const noteCategory = category || 'general';
    const mcpSessionId = sessRows[0].mcp_session_id;

    // Save as operational event
    if (mcpSessionId) {
      await pool.query(
        `INSERT INTO memory_operational_events (session_id, event_type, event_data, actor)
         VALUES ($1, 'agent.note', $2, 'agent')`,
        [mcpSessionId, JSON.stringify({ content: content.trim(), category: noteCategory })]
      );
    }

    // Also save in eoiw_session_events for the service session
    await pool.query(
      `INSERT INTO eoiw_session_events (session_id, event_type, payload)
       VALUES ($1, 'AGENT_NOTE', $2)`,
      [req.params.id, JSON.stringify({ content: content.trim(), category: noteCategory })]
    );

    // If customer linked, also save as customer memory interaction_note
    if (mcpSessionId && sessRows[0].customer_id) {
      const cpfResult = await pool.query('SELECT cpf FROM customers WHERE customer_id = $1', [sessRows[0].customer_id]);
      const cpf = cpfResult.rows[0]?.cpf;
      if (cpf) {
        const noteKey = `agent_note_${Date.now()}`;
        await pool.query(
          `INSERT INTO memory_customer (customer_cpf, memory_type, key, value, source_session_id)
           VALUES ($1, 'interaction_note', $2, $3, $4)`,
          [cpf, noteKey, JSON.stringify({ content: content.trim(), category: noteCategory, timestamp: new Date().toISOString() }), mcpSessionId]
        );
      }
    }

    return res.status(201).json({ message: 'Note saved', category: noteCategory });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to save note', ...safeError(error) });
  }
});

// GET /eoiw/sessions/:id/notes — list notes for a session
app.get('/eoiw/sessions/:id/notes', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { rows: sessRows } = await pool.query(
      'SELECT agent_id, mcp_session_id FROM eoiw_service_sessions WHERE id = $1', [req.params.id]
    );
    if (!sessRows[0]) return res.status(404).json({ message: 'Session not found' });
    const ownership = checkSessionOwnership(req, sessRows[0]);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    // Get notes from operational events
    const mcpSessionId = sessRows[0].mcp_session_id;
    let items = [];

    if (mcpSessionId) {
      const { rows } = await pool.query(
        `SELECT id, event_data, created_at FROM memory_operational_events
         WHERE session_id = $1 AND event_type = 'agent.note'
         ORDER BY created_at DESC LIMIT 100`,
        [mcpSessionId]
      );
      items = rows.map(r => ({
        id: r.id,
        content: r.event_data?.content || '',
        category: r.event_data?.category || 'general',
        createdAt: r.created_at
      }));
    }

    return res.json({ items });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list notes', ...safeError(error) });
  }
});

// GET /eoiw/customers/:cpf/memory-flags — customer risk flags with metadata
app.get('/eoiw/customers/:cpf/memory-flags', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const cpf = decodeURIComponent(req.params.cpf);

    const { rows } = await pool.query(
      `SELECT id, key, value, confidence, source_session_id, created_at, updated_at, expires_at
       FROM memory_customer
       WHERE customer_cpf = $1 AND memory_type = 'risk_flag'
       AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY updated_at DESC`,
      [cpf]
    );

    const flags = rows.map(r => ({
      id: r.id,
      key: r.key,
      label: r.key.replace(/_/g, ' '),
      severity: typeof r.value === 'object' ? (r.value.level || r.value.severity || 'MEDIUM') : 'MEDIUM',
      detail: r.value,
      confidence: r.confidence,
      sourceSessionId: r.source_session_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      expiresAt: r.expires_at
    }));

    // Also include learned_facts count and session history
    const [factsCount, sessionCount] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM memory_customer WHERE customer_cpf = $1 AND memory_type = 'learned_fact'`,
        [cpf]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM mcp_sessions WHERE customer_cpf = $1`,
        [cpf]
      )
    ]);

    return res.json({
      cpf,
      flags,
      meta: {
        totalFlags: flags.length,
        learnedFacts: factsCount.rows[0]?.cnt || 0,
        totalSessions: sessionCount.rows[0]?.cnt || 0
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load customer flags', ...safeError(error) });
  }
});

// ─── EOIW Config + MCP Link ──────────────────────────────────────────────────

app.get('/eoiw/config', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    const { rows } = await pool.query("SELECT id, name FROM mcp_apps WHERE name = 'EOIW Agent Workspace' AND status = 'ACTIVE' LIMIT 1");
    return res.json({
      mcp_app_id: rows[0]?.id || null,
      mcp_app_name: rows[0]?.name || null
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to get config', ...safeError(error) });
  }
});

app.post('/eoiw/sessions/:id/mcp-link', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  try {
    // Get service session
    const { rows: sessRows } = await pool.query('SELECT * FROM eoiw_service_sessions WHERE id = $1', [req.params.id]);
    if (!sessRows[0]) return res.status(404).json({ message: 'Session not found' });
    const session = sessRows[0];
    const ownership = checkSessionOwnership(req, session);
    if (ownership.forbidden) return res.status(403).json({ message: 'Access denied: session belongs to another agent' });

    // Already linked? Check if journey needs to be auto-linked, then return
    if (session.mcp_session_id && session.mcp_app_id) {
      // Check if MCP session has a journey — auto-link if missing
      const { rows: existingMcp } = await pool.query('SELECT current_journey_id FROM mcp_sessions WHERE id = $1', [session.mcp_session_id]);
      if (existingMcp[0] && !existingMcp[0].current_journey_id) {
        const { rows: appInfo } = await pool.query('SELECT default_domain_code, domain FROM mcp_apps WHERE id = $1', [session.mcp_app_id]);
        const dc = appInfo[0]?.default_domain_code || appInfo[0]?.domain;
        if (dc) {
          const jr = await pool.query(
            `SELECT j.id, j.name, v.version FROM journeys j
             JOIN journey_versions v ON v.journey_id = j.id
             WHERE j.domain = $1 AND v.is_active = true AND v.status = 'ACTIVE' LIMIT 1`, [dc]);
          if (jr.rowCount) {
            const j = jr.rows[0];
            await pool.query('UPDATE mcp_sessions SET current_journey_id = $2, journey_code = $3, journey_version = $4 WHERE id = $1',
              [session.mcp_session_id, j.id, j.name, j.version]);
            console.log(`[EOIW mcp-link] Late auto-linked journey "${j.name}" to existing MCP session ${session.mcp_session_id}`);
          }
        }
      }
      return res.json({ mcp_session_id: session.mcp_session_id, mcp_app_id: session.mcp_app_id });
    }

    // Find default EOIW MCP app
    const { rows: appRows } = await pool.query("SELECT id FROM mcp_apps WHERE name = 'EOIW Agent Workspace' AND status = 'ACTIVE' LIMIT 1");
    if (!appRows[0]) return res.status(500).json({ message: 'No EOIW MCP app configured' });
    const mcpAppId = appRows[0].id;

    // Get customer CPF for MCP session
    let customerCpf = null;
    if (session.customer_id) {
      const { rows: custRows } = await pool.query('SELECT cpf FROM customers WHERE customer_id = $1', [session.customer_id]);
      customerCpf = custRows[0]?.cpf || null;
    }

    // Create MCP session internally
    const { rows: mcpRows } = await pool.query(
      `INSERT INTO mcp_sessions (app_id, customer_cpf, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
      [mcpAppId, customerCpf]
    );
    const mcpSessionId = mcpRows[0].id;

    // Auto-link journey: find first journey matching app domain
    const { rows: appRows2 } = await pool.query('SELECT default_domain_code, domain FROM mcp_apps WHERE id = $1', [mcpAppId]);
    const domainCode = appRows2[0]?.default_domain_code || appRows2[0]?.domain;
    if (domainCode) {
      const jResult = await pool.query(
        `SELECT j.id, j.name, v.version FROM journeys j
         JOIN journey_versions v ON v.journey_id = j.id
         WHERE j.domain = $1 AND v.is_active = true AND v.status = 'ACTIVE'
         LIMIT 1`,
        [domainCode]
      );
      if (jResult.rowCount) {
        const j = jResult.rows[0];
        await pool.query(
          'UPDATE mcp_sessions SET current_journey_id = $2, journey_code = $3, journey_version = $4 WHERE id = $1',
          [mcpSessionId, j.id, j.name, j.version]
        );
        console.log(`[EOIW mcp-link] Auto-linked journey "${j.name}" to MCP session ${mcpSessionId}`);
      }
    }

    // Link to EOIW service session
    await pool.query(
      'UPDATE eoiw_service_sessions SET mcp_session_id = $1, mcp_app_id = $2, updated_at = NOW() WHERE id = $3',
      [mcpSessionId, mcpAppId, req.params.id]
    );

    return res.json({ mcp_session_id: mcpSessionId, mcp_app_id: mcpAppId });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to link MCP session', ...safeError(error) });
  }
});

// ─── Unified User Management CRUD ────────────────────────────────────────────

// Helper: verify JWT and check admin role
async function requireAdmin(req, res) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) { res.status(401).json({ message: 'No token provided' }); return null; }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== 'ADMIN' && payload.studio_role !== 'admin') {
      res.status(403).json({ message: 'Admin access required' }); return null;
    }
    return payload;
  } catch {
    res.status(401).json({ message: 'Invalid token' }); return null;
  }
}

// GET /api/users — list all users
app.get('/api/users', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, role, studio_role, app_profiles, tenant, is_active, created_at, updated_at FROM eoiw_users ORDER BY created_at ASC'
    );
    return res.json({ items: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to list users', ...safeError(error) });
  }
});

// POST /api/users — create user
app.post('/api/users', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const { name, email, password, role, studio_role, app_profiles, tenant } = req.body;
    if (!name || !email || !password) return res.status(400).json({ message: 'name, email, and password are required' });

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO eoiw_users (name, email, password_hash, role, studio_role, app_profiles, tenant)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, email, role, studio_role, app_profiles, tenant, is_active, created_at`,
      [name.trim(), email.trim().toLowerCase(), hash, role || 'CALL_CENTER_AGENT', studio_role || null,
       JSON.stringify(app_profiles || {}), tenant || 'default']
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'Email already exists' });
    return res.status(500).json({ message: 'Failed to create user', ...safeError(error) });
  }
});

// GET /api/users/:id — get user detail
app.get('/api/users/:id', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, role, studio_role, app_profiles, tenant, is_active, created_at, updated_at FROM eoiw_users WHERE id = $1',
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'User not found' });
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to get user', ...safeError(error) });
  }
});

// PUT /api/users/:id — update user
app.put('/api/users/:id', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const { name, role, studio_role, app_profiles, tenant, is_active, password } = req.body;
    const sets = [];
    const values = [];
    let idx = 1;

    if (name !== undefined) { sets.push(`name = $${idx++}`); values.push(name.trim()); }
    if (role !== undefined) { sets.push(`role = $${idx++}`); values.push(role || null); }
    if (studio_role !== undefined) { sets.push(`studio_role = $${idx++}`); values.push(studio_role || null); }
    if (app_profiles !== undefined) { sets.push(`app_profiles = $${idx++}`); values.push(JSON.stringify(app_profiles)); }
    if (tenant !== undefined) { sets.push(`tenant = $${idx++}`); values.push(tenant); }
    if (is_active !== undefined) { sets.push(`is_active = $${idx++}`); values.push(is_active); }
    if (password) { const hash = await bcrypt.hash(password, 10); sets.push(`password_hash = $${idx++}`); values.push(hash); }

    if (sets.length === 0) return res.status(400).json({ message: 'No fields to update' });

    sets.push(`updated_at = NOW()`);
    values.push(req.params.id);

    const { rows } = await pool.query(
      `UPDATE eoiw_users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING id, name, email, role, studio_role, app_profiles, tenant, is_active, created_at, updated_at`,
      values
    );
    if (rows.length === 0) return res.status(404).json({ message: 'User not found' });
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update user', ...safeError(error) });
  }
});

// DELETE /api/users/:id — delete user (CASCADE deletes sessions)
app.delete('/api/users/:id', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const { rowCount } = await pool.query('DELETE FROM eoiw_users WHERE id = $1', [req.params.id]);
    if (rowCount === 0) return res.status(404).json({ message: 'User not found' });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete user', ...safeError(error) });
  }
});

// ─── EOIW Auth Routes ───────────────────────────────────────────────────────

app.post('/auth/login', authLimiter, async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });

  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ message: 'email and password are required' });

    const { rows } = await pool.query('SELECT id, name, email, password_hash, role, studio_role, app_profiles, tenant, is_active FROM eoiw_users WHERE LOWER(email) = $1 AND is_active = true', [email]);
    const user = rows[0];
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ message: 'Invalid credentials' });

    // Enforce max sessions — evict oldest if at limit
    const sessResult = await pool.query(
      'SELECT id FROM eoiw_sessions WHERE user_id = $1 ORDER BY created_at ASC',
      [user.id]
    );
    if (sessResult.rows.length >= MAX_SESSIONS_PER_USER) {
      const toDelete = sessResult.rows.slice(0, sessResult.rows.length - MAX_SESSIONS_PER_USER + 1).map(r => r.id);
      await pool.query('DELETE FROM eoiw_sessions WHERE id = ANY($1)', [toDelete]);
    }

    // Create refresh token + session — store only the SHA-256 hash, return plaintext to client
    const refreshToken = randomUUID();
    const refreshTokenHash = hashRefreshToken(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO eoiw_sessions (user_id, refresh_token, expires_at) VALUES ($1, $2, $3)',
      [user.id, refreshTokenHash, expiresAt]
    );

    // Create access token (JWT) — includes both EOIW and Studio role info
    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, name: user.name, role: user.role,
        studio_role: user.studio_role || null, app_profiles: user.app_profiles || {}, tenant: user.tenant || 'default' },
      JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRY }
    );

    return res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role,
              studio_role: user.studio_role || null, app_profiles: user.app_profiles || {}, tenant: user.tenant || 'default' }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Login failed', ...safeError(error) });
  }
});

app.get('/auth/me', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });

  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'No token provided' });

    const payload = jwt.verify(token, JWT_SECRET);
    const { rows } = await pool.query('SELECT id, name, email, role, studio_role, app_profiles, tenant, is_active FROM eoiw_users WHERE id = $1', [payload.sub]);
    const user = rows[0];
    if (!user || !user.is_active) return res.status(401).json({ message: 'User not found or inactive' });

    return res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role,
      studio_role: user.studio_role || null, app_profiles: user.app_profiles || {}, tenant: user.tenant || 'default' } });
  } catch (error) {
    if (error.name === 'TokenExpiredError') return res.status(401).json({ message: 'Token expired' });
    if (error.name === 'JsonWebTokenError') return res.status(401).json({ message: 'Invalid token' });
    return res.status(500).json({ message: 'Auth check failed', ...safeError(error) });
  }
});

app.post('/auth/refresh', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });

  try {
    const refreshToken = req.body.refresh_token;
    if (!refreshToken) return res.status(400).json({ message: 'refresh_token is required' });
    const refreshTokenHash = hashRefreshToken(refreshToken);

    const { rows } = await pool.query(
      `SELECT s.*, u.id AS uid, u.name, u.email, u.role, u.studio_role, u.app_profiles, u.tenant, u.is_active
       FROM eoiw_sessions s JOIN eoiw_users u ON s.user_id = u.id
       WHERE s.refresh_token = $1`,
      [refreshTokenHash]
    );
    const session = rows[0];
    if (!session) return res.status(401).json({ message: 'Invalid refresh token' });
    if (!session.is_active) return res.status(401).json({ message: 'User inactive' });
    if (new Date(session.expires_at) < new Date()) {
      await pool.query('DELETE FROM eoiw_sessions WHERE refresh_token = $1', [refreshTokenHash]);
      return res.status(401).json({ message: 'Refresh token expired' });
    }

    const accessToken = jwt.sign(
      { sub: session.uid, email: session.email, name: session.name, role: session.role,
        studio_role: session.studio_role || null, app_profiles: session.app_profiles || {}, tenant: session.tenant || 'default' },
      JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRY }
    );

    return res.json({
      access_token: accessToken,
      user: { id: session.uid, name: session.name, email: session.email, role: session.role,
              studio_role: session.studio_role || null, app_profiles: session.app_profiles || {}, tenant: session.tenant || 'default' }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Refresh failed', ...safeError(error) });
  }
});

app.post('/auth/logout', async (req, res) => {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });

  try {
    const refreshToken = req.body.refresh_token;
    if (refreshToken) {
      const refreshTokenHash = hashRefreshToken(refreshToken);
      await pool.query('DELETE FROM eoiw_sessions WHERE refresh_token = $1', [refreshTokenHash]);
    }
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: 'Logout failed', ...safeError(error) });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

app.listen(port, () => {
  console.log(`Buddy backend listening on port ${port}`);
});
