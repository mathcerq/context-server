import express from 'express';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';
import pg from 'pg';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4000);
const opsBaseUrl = process.env.OPS_BASE_URL || 'http://localhost:4100';
const resourceRegistryUrl = process.env.RESOURCE_REGISTRY_URL || 'http://localhost:4500';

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

app.use(express.json());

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
    return res.status(500).json({ message: 'Unable to build context snapshot', error: error.message });
  }
});

// Alias para compatibilidade com orchestrator PRD (id = cpf)
app.get('/context/:id', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.id);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });
    return res.json(buildSnapshot(data));
  } catch (error) {
    return res.status(500).json({ message: 'Unable to build context snapshot', error: error.message });
  }
});

app.get('/api/customers/:cpf/lifecycle', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });

    const lifecycleStage = data.customer.products[0]?.lifecycleStage || 'UNKNOWN';
    return res.json({ cpf: req.params.cpf, lifecycleStage });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get lifecycle stage', error: error.message });
  }
});

app.get('/api/customers/:cpf/risk', async (req, res) => {
  try {
    const data = await fetchOperationalData(req.params.cpf);
    if (data.notFound) return res.status(404).json({ message: 'Customer not found' });

    const risk = calculateRisk(data);
    return res.json({ cpf: req.params.cpf, riskScore: risk.churnScore, riskLevel: risk.riskLevel });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get risk score', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get recommendations', error: error.message });
  }
});

// ─── Customer CRUD (PostgreSQL) ───────────────────────────────────────────────

function ensureDb(res) {
  if (!pool) return res.status(503).json({ message: 'Database not configured' });
  return null;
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
    return res.status(500).json({ message: 'Unable to list customers', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get customer', error: error.message });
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
    return res.status(500).json({ message: 'Unable to create customer', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update customer', error: error.message });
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
    return res.status(500).json({ message: 'Unable to delete customer', error: error.message });
  }
});

// ─── CRM: Customer Phones ──────────────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/phones', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'SELECT * FROM customer_phones WHERE customer_id = $1 ORDER BY created_at', [req.params.customerId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list phones', error: error.message });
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
    return res.status(500).json({ message: 'Unable to add phone', error: error.message });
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
    return res.status(500).json({ message: 'Unable to delete phone', error: error.message });
  }
});

// ─── CRM: Customer Products ────────────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/products', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query(
      'SELECT * FROM product_instances WHERE customer_id = $1 ORDER BY contract_date DESC', [req.params.customerId]
    );
    return res.json({ items: result.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list products', error: error.message });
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
    return res.status(500).json({ message: 'Unable to add product', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update product', error: error.message });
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
    return res.status(500).json({ message: 'Unable to delete product', error: error.message });
  }
});

// ─── CRM: Tickets (Chamados) ───────────────────────────────────────────────────

// List tickets for a customer (filter by type, product, status)
app.get('/api/crm/customers/:customerId/tickets', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { type, productId, status, limit = '50', offset = '0' } = req.query;
    const values = [req.params.customerId];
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
    return res.status(500).json({ message: 'Unable to list tickets', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get ticket', error: error.message });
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
    return res.status(500).json({ message: 'Unable to create ticket', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update ticket', error: error.message });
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
    return res.status(500).json({ message: 'Unable to list comments', error: error.message });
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
    return res.status(500).json({ message: 'Unable to add comment', error: error.message });
  }
});

// ─── Contacts ──────────────────────────────────────────────────────────────────

// List contacts for a customer
app.get('/api/contacts/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { channel, direction, status, limit = '50', offset = '0' } = req.query;
    const values = [req.params.customerId];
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
    return res.status(500).json({ message: 'Unable to list contacts', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get contact', error: error.message });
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
    return res.status(500).json({ message: 'Unable to create contact', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update contact', error: error.message });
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
    return res.status(500).json({ message: 'Unable to delete contact', error: error.message });
  }
});

// ─── Billing: Invoices ─────────────────────────────────────────────────────────

// List invoices for a customer
app.get('/api/billing/customers/:customerId/invoices', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { status, year, limit = '50', offset = '0' } = req.query;
    const values = [req.params.customerId];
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
    return res.status(500).json({ message: 'Unable to list invoices', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get invoice', error: error.message });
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
    return res.status(500).json({ message: 'Unable to create invoice', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update invoice', error: error.message });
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
    return res.status(500).json({ message: 'Unable to add item', error: error.message });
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
    return res.status(500).json({ message: 'Unable to delete item', error: error.message });
  }
});

// Billing summary for a customer
app.get('/api/billing/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const custResult = await pool.query('SELECT customer_id, full_name, cpf FROM customers WHERE customer_id = $1', [req.params.customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const invoicesResult = await pool.query(
      `SELECT i.*,
        (SELECT json_agg(json_build_object('item_id', ii.item_id, 'product_name', ii.product_name, 'amount', ii.amount))
         FROM invoice_items ii WHERE ii.invoice_id = i.invoice_id) AS items
       FROM invoices i WHERE i.customer_id = $1
       ORDER BY i.reference_year DESC, i.reference_month DESC`,
      [req.params.customerId]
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
    return res.status(500).json({ message: 'Unable to get billing summary', error: error.message });
  }
});

// ─── Credit Recovery (Recuperação de Crédito) ──────────────────────────────────

// List recovery entries for a customer
app.get('/api/recovery/customers/:customerId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { status } = req.query;
    const values = [req.params.customerId];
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
    return res.status(500).json({ message: 'Unable to list recovery entries', error: error.message });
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
    return res.status(500).json({ message: 'Unable to get recovery entry', error: error.message });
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
    return res.status(500).json({ message: 'Unable to create recovery entry', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update recovery entry', error: error.message });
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
    return res.status(500).json({ message: 'Unable to add installment', error: error.message });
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
    return res.status(500).json({ message: 'Unable to update installment', error: error.message });
  }
});

// Recovery summary for a customer
app.get('/api/recovery/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const custResult = await pool.query('SELECT customer_id, full_name, cpf FROM customers WHERE customer_id = $1', [req.params.customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const recResult = await pool.query(
      `SELECT cr.*,
        (SELECT json_agg(json_build_object('product_name', p.product_name, 'monthly_value', p.monthly_value))
         FROM credit_recovery_products p WHERE p.recovery_id = cr.recovery_id) AS products,
        (SELECT json_agg(json_build_object('due_date', i.due_date, 'amount', i.amount, 'status', i.status) ORDER BY i.due_date)
         FROM credit_recovery_installments i WHERE i.recovery_id = cr.recovery_id) AS installments
       FROM credit_recovery cr WHERE cr.customer_id = $1
       ORDER BY cr.inclusion_date DESC`,
      [req.params.customerId]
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
    return res.status(500).json({ message: 'Unable to get recovery summary', error: error.message });
  }
});

// ─── CRM: Summary for a customer ───────────────────────────────────────────────

app.get('/api/crm/customers/:customerId/summary', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const custResult = await pool.query('SELECT * FROM customers WHERE customer_id = $1', [req.params.customerId]);
    if (!custResult.rowCount) return res.status(404).json({ message: 'Customer not found' });

    const [phones, products, tickets] = await Promise.all([
      pool.query('SELECT * FROM customer_phones WHERE customer_id = $1 ORDER BY created_at', [req.params.customerId]),
      pool.query('SELECT * FROM product_instances WHERE customer_id = $1 ORDER BY contract_date DESC', [req.params.customerId]),
      pool.query(
        `SELECT t.*, p.product_name,
          (SELECT COUNT(*) FROM ticket_comments tc WHERE tc.ticket_id = t.ticket_id) AS comment_count
         FROM tickets t LEFT JOIN product_instances p ON p.product_id = t.product_id
         WHERE t.customer_id = $1 ORDER BY t.created_at DESC`,
        [req.params.customerId]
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
    return res.status(500).json({ message: 'Unable to get CRM summary', error: error.message });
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
    return res.status(500).json({ message: 'Unable to list assistants', error: error.message });
  }
});

app.get('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('SELECT * FROM assistants WHERE assistant_id = $1', [req.params.assistantId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get assistant', error: error.message });
  }
});

app.post('/api/assistants', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, persona, tone = 'Technical', responseFormat = 'JSON', temperature = 1.0, maxTokens, tokensIn = 0, tokensOut = 0, interpretationContext, guardrails = [] } = req.body;
    if (!name) return res.status(400).json({ message: 'name is required' });
    const result = await pool.query(
      `INSERT INTO assistants (name, persona, tone, response_format, temperature, max_tokens, tokens_in, tokens_out, interpretation_context, guardrails)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [name, persona || null, tone, responseFormat, temperature, maxTokens || null, tokensIn, tokensOut, interpretationContext || null, guardrails]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to create assistant', error: error.message });
  }
});

app.put('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, persona, tone, responseFormat, temperature, maxTokens, tokensIn, tokensOut, interpretationContext, guardrails, status } = req.body;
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
        updated_at = NOW()
       WHERE assistant_id = $1 RETURNING *`,
      [req.params.assistantId, name, persona, tone, responseFormat, temperature, maxTokens !== undefined ? maxTokens : null,
       tokensIn, tokensOut, interpretationContext, guardrails, status]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update assistant', error: error.message });
  }
});

app.delete('/api/assistants/:assistantId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('DELETE FROM assistants WHERE assistant_id = $1 RETURNING assistant_id', [req.params.assistantId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Assistant not found' });
    return res.json({ deleted: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete assistant', error: error.message });
  }
});

// ─── LLM Helper: fetch resource from registry + call LLM ──────────────────────

async function callLLM(resourceKey, messages) {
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
  return JSON.parse(content);
}

// ─── Tools: CRUD ──────────────────────────────────────────────────────────────

app.get('/api/tools', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const conditions = [];
    const params = [];
    if (req.query.status) { params.push(req.query.status); conditions.push(`status = $${params.length}`); }
    if (req.query.service) { params.push(req.query.service); conditions.push(`api_service = $${params.length}`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`SELECT * FROM tools ${where} ORDER BY api_service, name`, params);
    return res.json(result.rows);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list tools', error: error.message });
  }
});

app.get('/api/tools/:toolId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('SELECT * FROM tools WHERE tool_id = $1', [req.params.toolId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Tool not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to get tool', error: error.message });
  }
});

app.post('/api/tools', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { name, displayName, description, apiService, apiMethod, apiPath, inputSchema = {}, outputDescription, requiredRoles } = req.body;
    if (!name || !displayName || !description || !apiService || !apiMethod || !apiPath) {
      return res.status(400).json({ message: 'name, displayName, description, apiService, apiMethod, apiPath are required' });
    }
    const result = await pool.query(
      `INSERT INTO tools (name, display_name, description, api_service, api_method, api_path, input_schema, output_description, required_roles)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
       RETURNING *`,
      [name, displayName, description, apiService, apiMethod, apiPath, JSON.stringify(inputSchema), outputDescription || null, requiredRoles || ['AGENT','SUPERVISOR','ADMIN']]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: `Tool "${req.body.name}" already exists` });
    return res.status(500).json({ message: 'Unable to create tool', error: error.message });
  }
});

app.put('/api/tools/:toolId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { displayName, description, inputSchema, outputDescription, requiredRoles } = req.body;
    const result = await pool.query(
      `UPDATE tools SET display_name = COALESCE($2, display_name), description = COALESCE($3, description),
       input_schema = COALESCE($4::jsonb, input_schema), output_description = COALESCE($5, output_description),
       required_roles = COALESCE($6, required_roles), updated_at = NOW()
       WHERE tool_id = $1 RETURNING *`,
      [req.params.toolId, displayName, description, inputSchema ? JSON.stringify(inputSchema) : null, outputDescription, requiredRoles]
    );
    if (!result.rowCount) return res.status(404).json({ message: 'Tool not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update tool', error: error.message });
  }
});

app.delete('/api/tools/:toolId', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const result = await pool.query('DELETE FROM tools WHERE tool_id = $1 RETURNING tool_id', [req.params.toolId]);
    if (!result.rowCount) return res.status(404).json({ message: 'Tool not found' });
    return res.json({ deleted: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to delete tool', error: error.message });
  }
});

app.put('/api/tools/:toolId/status', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { status } = req.body;
    if (!['DRAFT','ACTIVE','DEPRECATED'].includes(status)) return res.status(400).json({ message: 'Invalid status' });
    const result = await pool.query('UPDATE tools SET status = $2, updated_at = NOW() WHERE tool_id = $1 RETURNING *', [req.params.toolId, status]);
    if (!result.rowCount) return res.status(404).json({ message: 'Tool not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to update tool status', error: error.message });
  }
});

// ─── Tools: AI Generation ─────────────────────────────────────────────────────

app.post('/api/tools/generate', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { endpoints, llmResourceKey } = req.body;
    if (!endpoints?.length) return res.status(400).json({ message: 'endpoints array is required' });
    if (!llmResourceKey) return res.status(400).json({ message: 'llmResourceKey is required' });

    const endpointList = endpoints.map(e => `- ${e.method} ${e.path} (${e.service}): ${e.description}`).join('\n');

    const messages = [
      {
        role: 'system',
        content: `You are an MCP Tool designer for a customer service platform. Given API endpoints, generate Tool definitions.
A Tool is a technical connector — one API call, one tool.

For each endpoint, return in a JSON object with key "tools" containing an array. Each tool has:
- name: camelCase function name (e.g., getCustomerPhones)
- displayName: Human-readable name in Portuguese
- description: What this tool does for a customer service agent (Portuguese)
- apiService: The service name
- apiMethod: HTTP method
- apiPath: The API path
- inputSchema: JSON Schema object with "type": "object", "properties" and "required" array
- outputDescription: What the response contains (Portuguese)

Infer the input parameters from the API path (e.g., :id becomes customerId). Include query params where relevant.
Return ONLY valid JSON with key "tools".`
      },
      {
        role: 'user',
        content: `Generate MCP Tool definitions for these API endpoints:\n\n${endpointList}`
      }
    ];

    const result = await callLLM(llmResourceKey, messages);
    const tools = result.tools || result;

    // Save generated tools to DB with status DRAFT
    const saved = [];
    for (const tool of (Array.isArray(tools) ? tools : [])) {
      try {
        const row = await pool.query(
          `INSERT INTO tools (name, display_name, description, api_service, api_method, api_path, input_schema, output_description, generated_by, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'DRAFT')
           ON CONFLICT (name) DO UPDATE SET display_name = $2, description = $3, input_schema = $7::jsonb, output_description = $8, generated_by = $9, updated_at = NOW()
           RETURNING *`,
          [tool.name, tool.displayName || tool.name, tool.description, tool.apiService, tool.apiMethod, tool.apiPath,
           JSON.stringify(tool.inputSchema || {}), tool.outputDescription || null, llmResourceKey]
        );
        saved.push(row.rows[0]);
      } catch (e) {
        saved.push({ name: tool.name, error: e.message });
      }
    }

    return res.json({ generated: tools, saved });
  } catch (error) {
    return res.status(500).json({ message: 'Tool generation failed', error: error.message });
  }
});

app.post('/api/tools/generate-capability', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { toolIds, businessContext, llmResourceKey } = req.body;
    if (!toolIds?.length) return res.status(400).json({ message: 'toolIds array is required' });
    if (!llmResourceKey) return res.status(400).json({ message: 'llmResourceKey is required' });

    // Fetch tools from DB
    const placeholders = toolIds.map((_, i) => `$${i + 1}`).join(',');
    const toolsResult = await pool.query(`SELECT * FROM tools WHERE tool_id IN (${placeholders})`, toolIds);
    if (!toolsResult.rowCount) return res.status(404).json({ message: 'No tools found' });

    const toolDescriptions = toolsResult.rows.map(t =>
      `- ${t.name} (${t.api_method} ${t.api_path}): ${t.description}\n  Input: ${JSON.stringify(t.input_schema)}`
    ).join('\n');

    const messages = [
      {
        role: 'system',
        content: `You are a business Capability designer for a customer service platform. Given Tools (technical API connectors), design a Capability that composes them into a business behavior.

A Capability uses 1+ Tools via MCP orchestration. The MCP orchestrator calls each tool in sequence or parallel.

Return a JSON object with:
- capabilityKey: kebab-case identifier
- displayName: Human-readable name in Portuguese
- description: Business-level behavior description (Portuguese)
- domain: Business domain (e.g., "atendimento", "cobranca", "retencao")
- inputSchema: JSON Schema for capability input
- outputSchema: JSON Schema for capability output
- tools: Array of objects with { name, role } explaining each tool's role
- executionSteps: Array of strings describing the orchestration workflow in order

Return ONLY valid JSON.`
      },
      {
        role: 'user',
        content: `Design a business Capability using these Tools:\n\n${toolDescriptions}\n\nBusiness context: ${businessContext || 'General customer service workflow'}`
      }
    ];

    const capability = await callLLM(llmResourceKey, messages);
    return res.json({ capability, tools: toolsResult.rows });
  } catch (error) {
    return res.status(500).json({ message: 'Capability generation failed', error: error.message });
  }
});

// ─── Tools Chat: intent → tool selection → execution ─────────────────────────

const INTERNAL_SERVICE_MAP = {
  context: `http://localhost:${port}`,
  bff: process.env.BFF_INTERNAL_BASE_URL || 'http://bff:5000',
  orchestrator: process.env.ORCH_INTERNAL_BASE_URL || 'http://orchestrator:4300',
  registry: process.env.REGISTRY_INTERNAL_BASE_URL || 'http://capability-registry:4200',
  journey: process.env.JOURNEY_INTERNAL_BASE_URL || 'http://journey-designer:4400',
  resource: process.env.RESOURCE_INTERNAL_BASE_URL || 'http://resource-registry:4500',
};

const BFF_BUILTIN_TOOLS = [
  { name: 'getCustomerContext', display_name: 'Contexto do Cliente', description: 'Snapshot completo do contexto do cliente (segmento, lifecycle, produtos, risco, alertas, timeline). Requer CPF.', api_service: 'bff', api_method: 'POST', api_path: '/mcp/getCustomerContext', input_schema: { type: 'object', properties: { cpf: { type: 'string', description: 'CPF do cliente' } }, required: ['cpf'] } },
  { name: 'getLifecycleStage', display_name: 'Lifecycle do Cliente', description: 'Estágio do ciclo de vida do cliente (onboarding, active, at-risk, churned). Requer CPF.', api_service: 'bff', api_method: 'POST', api_path: '/mcp/getLifecycleStage', input_schema: { type: 'object', properties: { cpf: { type: 'string', description: 'CPF do cliente' } }, required: ['cpf'] } },
  { name: 'getRiskScore', display_name: 'Score de Risco', description: 'Score de risco de churn (0-100) e nível (LOW/MEDIUM/HIGH). Requer CPF.', api_service: 'bff', api_method: 'POST', api_path: '/mcp/getRiskScore', input_schema: { type: 'object', properties: { cpf: { type: 'string', description: 'CPF do cliente' } }, required: ['cpf'] } },
  { name: 'recommendNextBestAction', display_name: 'Próxima Melhor Ação', description: 'Lista ranqueada de próximas melhores ações para o agente. Requer CPF.', api_service: 'bff', api_method: 'POST', api_path: '/mcp/recommendNextBestAction', input_schema: { type: 'object', properties: { cpf: { type: 'string', description: 'CPF do cliente' } }, required: ['cpf'] } },
];

app.post('/api/tools/chat', async (req, res) => {
  const err = ensureDb(res); if (err) return err;
  try {
    const { message, llmResourceKey, history = [] } = req.body;
    if (!message) return res.status(400).json({ message: 'message is required' });
    if (!llmResourceKey) return res.status(400).json({ message: 'llmResourceKey is required' });

    // 1. Fetch ACTIVE tools from DB
    const toolsResult = await pool.query("SELECT * FROM tools WHERE status = 'ACTIVE'");
    const dbTools = toolsResult.rows;

    // 2. Build tool catalog for prompt
    const allTools = [...BFF_BUILTIN_TOOLS, ...dbTools];
    const toolCatalog = allTools.map(t =>
      `- ${t.name} (${t.api_method} ${t.api_path}) [service: ${t.api_service}]\n  Description: ${t.description}\n  Input: ${JSON.stringify(t.input_schema)}`
    ).join('\n\n');

    // 3. Call LLM for intent understanding + tool selection
    const messages = [
      {
        role: 'system',
        content: `Você é um assistente de atendimento ao cliente com acesso a tools MCP. Analise a mensagem do usuário e decida qual tool executar.

TOOLS DISPONÍVEIS:
${toolCatalog}

INSTRUÇÕES:
- Analise a mensagem e selecione a tool mais adequada
- Extraia os parâmetros necessários da mensagem (CPF, IDs, filtros, etc.)
- Se a mensagem contém um CPF (formato XXX.XXX.XXX-XX ou só números), extraia-o
- Se a tool precisa de parâmetros que não foram fornecidos, retorne action "ask" pedindo os dados
- Para tools com path params como :cpf ou :customerId, coloque no campo "pathParams"
- Para tools POST, coloque dados no campo "body"
- Para tools GET com query params, coloque no campo "queryParams"

RESPONDA em JSON com:
{
  "action": "execute" | "ask" | "chat",
  "tool": "toolName",
  "pathParams": { "cpf": "123.456.789-01" },
  "queryParams": { "status": "ACTIVE" },
  "body": { "cpf": "123.456.789-01" },
  "summary": "Resumo em português do que será feito",
  "question": "Pergunta se action=ask"
}

Se nenhuma tool se aplica, use action "chat" e responda normalmente em "summary".`
      },
      ...history.map(h => ({ role: h.role, content: h.content })),
      { role: 'user', content: message }
    ];

    const llmResponse = await callLLM(llmResourceKey, messages);

    // 4. If action is not "execute", return LLM response directly
    if (llmResponse.action !== 'execute' || !llmResponse.tool) {
      return res.json({
        action: llmResponse.action || 'chat',
        summary: llmResponse.summary || llmResponse.question || 'Não entendi. Pode reformular?',
        toolName: null,
        parameters: null,
        result: null,
      });
    }

    // 5. Find the tool and execute it
    const selectedTool = allTools.find(t => t.name === llmResponse.tool);
    if (!selectedTool) {
      return res.json({ action: 'chat', summary: `Tool "${llmResponse.tool}" não encontrada.`, toolName: null, parameters: null, result: null });
    }

    const serviceBase = INTERNAL_SERVICE_MAP[selectedTool.api_service] || INTERNAL_SERVICE_MAP.context;

    // Build URL: replace path params
    let urlPath = selectedTool.api_path;
    const pathParams = llmResponse.pathParams || {};
    for (const [key, val] of Object.entries(pathParams)) {
      urlPath = urlPath.replace(`:${key}`, encodeURIComponent(String(val)));
    }

    // Add query params for GET
    const queryParams = llmResponse.queryParams || {};
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(queryParams)) qs.set(k, String(v));
    const queryString = qs.toString() ? `?${qs.toString()}` : '';

    const targetUrl = `${serviceBase}${urlPath}${queryString}`;
    const method = selectedTool.api_method;

    const fetchOpts = {
      method,
      headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
      signal: AbortSignal.timeout(15000),
    };
    if (['POST', 'PUT', 'PATCH'].includes(method) && llmResponse.body) {
      fetchOpts.body = JSON.stringify(llmResponse.body);
    }

    const toolRes = await fetch(targetUrl, fetchOpts);
    const toolData = await toolRes.json();

    return res.json({
      action: 'execute',
      summary: llmResponse.summary,
      toolName: selectedTool.name,
      displayName: selectedTool.display_name,
      method: selectedTool.api_method,
      path: urlPath,
      parameters: { pathParams, queryParams, body: llmResponse.body },
      result: toolData,
      status: toolRes.status,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Chat processing failed', error: error.message });
  }
});

// ─── Test Connection (server-side proxy to avoid CORS) ───────────────────────

app.post('/api/test-connection', async (req, res) => {
  try {
    const { url, method = 'GET', authType, authRef } = req.body;
    if (!url) return res.status(400).json({ message: 'url is required' });

    const headers = {};
    if (authType === 'JWT' && authRef) headers['Authorization'] = `Bearer ${authRef}`;
    if (authType === 'API_KEY' && authRef) headers['x-api-key'] = authRef;

    const upstream = await fetch(url, {
      method: method === 'POST' ? 'POST' : 'GET',
      headers,
      signal: AbortSignal.timeout(10000)
    });

    return res.json({ ok: upstream.ok, status: upstream.status, statusText: upstream.statusText });
  } catch (error) {
    return res.json({ ok: false, status: 0, statusText: error.message });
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
    return res.status(500).json({ message: 'Unable to save transcription', error: error.message });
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
    return res.status(500).json({ message: 'Unable to list transcriptions', error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Buddy backend listening on port ${port}`);
});
