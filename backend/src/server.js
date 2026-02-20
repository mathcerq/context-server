import express from 'express';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4000);
const opsBaseUrl = process.env.OPS_BASE_URL || 'http://localhost:4100';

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

app.listen(port, () => {
  console.log(`Buddy backend listening on port ${port}`);
});
