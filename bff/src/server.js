import express from 'express';
import dotenv from 'dotenv';
import crypto from 'crypto';
import pool from './db.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 5000);
const backendBaseUrl = process.env.BACKEND_BASE_URL || 'http://localhost:4000';

app.use(express.json());

function maskCpf(cpf) {
  if (!cpf || cpf.length < 4) return '***';
  return `${'*'.repeat(cpf.length - 4)}${cpf.slice(-4)}`;
}

function tokenizeCpf(cpf) {
  return crypto.createHash('sha256').update(cpf).digest('hex');
}

function roleFromHeader(req) {
  return (req.header('x-role') || 'AGENT').toUpperCase();
}

function ensureAuthorized(req, res, next) {
  const role = roleFromHeader(req);
  const allowed = ['AGENT', 'SUPERVISOR', 'ADMIN'];

  if (!allowed.includes(role)) {
    return res.status(403).json({ message: 'Role is not allowed' });
  }

  req.actorRole = role;
  return next();
}

async function audit({ actorRole, actionName, cpf, responseStatus }) {
  try {
    await pool.query(
      `
        INSERT INTO audit_trail (actor_role, action_name, cpf_token, response_status)
        VALUES ($1, $2, $3, $4)
      `,
      [actorRole, actionName, tokenizeCpf(cpf), responseStatus]
    );
  } catch (error) {
    console.error('Audit trail failed:', error.message);
  }
}

async function callBackend(path) {
  const response = await fetch(`${backendBaseUrl}${path}`);
  const body = await response.json();
  return { status: response.status, body };
}

function sanitizeSnapshotForRole(snapshot, role) {
  if (role === 'ADMIN' || role === 'SUPERVISOR') {
    return snapshot;
  }

  return {
    ...snapshot,
    customer: {
      ...snapshot.customer,
      cpf: maskCpf(snapshot.customer.cpf)
    }
  };
}

app.get('/health', async (_, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'bff' });
  } catch {
    res.status(500).json({ status: 'error', service: 'bff' });
  }
});

app.post('/mcp/getCustomerContext', ensureAuthorized, async (req, res) => {
  const cpf = req.body?.cpf;

  if (!cpf) {
    return res.status(400).json({ message: 'cpf is required' });
  }

  try {
    const result = await callBackend(`/api/customers/${cpf}/context`);
    const responseBody = result.status === 200
      ? sanitizeSnapshotForRole(result.body, req.actorRole)
      : result.body;

    await audit({
      actorRole: req.actorRole,
      actionName: 'getCustomerContext',
      cpf,
      responseStatus: result.status
    });

    return res.status(result.status).json(responseBody);
  } catch (error) {
    await audit({
      actorRole: req.actorRole,
      actionName: 'getCustomerContext',
      cpf,
      responseStatus: 500
    });

    return res.status(500).json({ message: 'BFF failed to fetch customer context', error: error.message });
  }
});

app.post('/mcp/getLifecycleStage', ensureAuthorized, async (req, res) => {
  const cpf = req.body?.cpf;

  if (!cpf) {
    return res.status(400).json({ message: 'cpf is required' });
  }

  try {
    const result = await callBackend(`/api/customers/${cpf}/lifecycle`);
    await audit({ actorRole: req.actorRole, actionName: 'getLifecycleStage', cpf, responseStatus: result.status });

    return res.status(result.status).json(result.body);
  } catch (error) {
    await audit({ actorRole: req.actorRole, actionName: 'getLifecycleStage', cpf, responseStatus: 500 });
    return res.status(500).json({ message: 'BFF failed to fetch lifecycle stage', error: error.message });
  }
});

app.post('/mcp/getRiskScore', ensureAuthorized, async (req, res) => {
  const cpf = req.body?.cpf;

  if (!cpf) {
    return res.status(400).json({ message: 'cpf is required' });
  }

  try {
    const result = await callBackend(`/api/customers/${cpf}/risk`);
    await audit({ actorRole: req.actorRole, actionName: 'getRiskScore', cpf, responseStatus: result.status });

    return res.status(result.status).json(result.body);
  } catch (error) {
    await audit({ actorRole: req.actorRole, actionName: 'getRiskScore', cpf, responseStatus: 500 });
    return res.status(500).json({ message: 'BFF failed to fetch risk score', error: error.message });
  }
});

app.post('/mcp/recommendNextBestAction', ensureAuthorized, async (req, res) => {
  const cpf = req.body?.cpf;

  if (!cpf) {
    return res.status(400).json({ message: 'cpf is required' });
  }

  try {
    const result = await callBackend(`/api/customers/${cpf}/next-best-action`);
    await audit({ actorRole: req.actorRole, actionName: 'recommendNextBestAction', cpf, responseStatus: result.status });

    return res.status(result.status).json(result.body);
  } catch (error) {
    await audit({ actorRole: req.actorRole, actionName: 'recommendNextBestAction', cpf, responseStatus: 500 });
    return res.status(500).json({ message: 'BFF failed to fetch recommendations', error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Buddy BFF listening on port ${port}`);
});
