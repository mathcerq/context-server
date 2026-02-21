'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';

interface Endpoint {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  path: string;
  description: string;
}

interface ServiceDef {
  name: string;
  proxyKey: string;
  port: number;
  healthPath: string;
  description: string;
  endpoints: Endpoint[];
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  PATCH: 'bg-violet-500/20 text-violet-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

const SERVICES: ServiceDef[] = [
  {
    name: 'BFF (Buddy Agent BFF)',
    proxyKey: 'bff',
    port: 5000,
    healthPath: '/health',
    description: 'Backend-for-Frontend that exposes MCP tools and proxies requests from the agent portal.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'POST', path: '/mcp/getCustomerContext', description: 'Get complete customer context snapshot' },
      { method: 'POST', path: '/mcp/getLifecycleStage', description: 'Get customer lifecycle stage' },
      { method: 'POST', path: '/mcp/getRiskScore', description: 'Get churn risk score' },
      { method: 'POST', path: '/mcp/recommendNextBestAction', description: 'Get recommended next-best actions' },
    ],
  },
  {
    name: 'Context Server',
    proxyKey: 'context',
    port: 4600,
    healthPath: '/health',
    description: 'Manages customer context snapshots, lifecycle stages, risk scores, product profiles and customer CRUD.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'GET', path: '/context/:cpf', description: 'Retrieve full customer context' },
      { method: 'GET', path: '/context/:cpf/lifecycle', description: 'Get lifecycle stage for a customer' },
      { method: 'GET', path: '/context/:cpf/risk', description: 'Get risk score for a customer' },
      { method: 'POST', path: '/context/:cpf/refresh', description: 'Force context refresh from source systems' },
      { method: 'GET', path: '/api/customers', description: 'List customers (search, pagination)' },
      { method: 'GET', path: '/api/customers/:idOrCpf', description: 'Get customer by ID or CPF' },
      { method: 'POST', path: '/api/customers', description: 'Create a new customer' },
      { method: 'PUT', path: '/api/customers/:id', description: 'Update an existing customer' },
      { method: 'DELETE', path: '/api/customers/:id', description: 'Delete a customer' },
    ],
  },
  {
    name: 'CRM',
    proxyKey: 'context',
    port: 4600,
    healthPath: '/health',
    description: 'Customer Relationship Management — phones, products, tickets (chamados) and comments per customer.',
    endpoints: [
      { method: 'GET', path: '/api/crm/customers/:id/phones', description: 'List customer phones' },
      { method: 'POST', path: '/api/crm/customers/:id/phones', description: 'Add phone to customer' },
      { method: 'DELETE', path: '/api/crm/customers/:id/phones/:phoneId', description: 'Remove phone' },
      { method: 'GET', path: '/api/crm/customers/:id/products', description: 'List customer products' },
      { method: 'POST', path: '/api/crm/customers/:id/products', description: 'Add product to customer' },
      { method: 'PUT', path: '/api/crm/customers/:id/products/:productId', description: 'Update product status' },
      { method: 'DELETE', path: '/api/crm/customers/:id/products/:productId', description: 'Remove product' },
      { method: 'GET', path: '/api/crm/customers/:id/tickets', description: 'List tickets (filter by type, product, status)' },
      { method: 'POST', path: '/api/crm/customers/:id/tickets', description: 'Create ticket (chamado)' },
      { method: 'GET', path: '/api/crm/tickets/:ticketId', description: 'Get ticket detail with comments' },
      { method: 'PUT', path: '/api/crm/tickets/:ticketId', description: 'Update ticket (status, etc.)' },
      { method: 'GET', path: '/api/crm/tickets/:ticketId/comments', description: 'List ticket comments' },
      { method: 'POST', path: '/api/crm/tickets/:ticketId/comments', description: 'Add comment to ticket' },
      { method: 'GET', path: '/api/crm/customers/:id/summary', description: 'Full CRM summary (phones, products, tickets, stats)' },
    ],
  },
  {
    name: 'Billing',
    proxyKey: 'context',
    port: 4600,
    healthPath: '/health',
    description: 'Invoice management — monthly bills, line items per product, payment status tracking.',
    endpoints: [
      { method: 'GET', path: '/api/billing/customers/:id/invoices', description: 'List invoices (filter by status, year)' },
      { method: 'POST', path: '/api/billing/customers/:id/invoices', description: 'Create invoice with items' },
      { method: 'GET', path: '/api/billing/invoices/:invoiceId', description: 'Get invoice detail with items' },
      { method: 'PUT', path: '/api/billing/invoices/:invoiceId', description: 'Update invoice status' },
      { method: 'POST', path: '/api/billing/invoices/:invoiceId/items', description: 'Add item to invoice' },
      { method: 'DELETE', path: '/api/billing/invoices/:invoiceId/items/:itemId', description: 'Remove item from invoice' },
      { method: 'GET', path: '/api/billing/customers/:id/summary', description: 'Billing summary (totals, stats)' },
    ],
  },
  {
    name: 'Contacts',
    proxyKey: 'context',
    port: 4600,
    healthPath: '/health',
    description: 'Customer contact history — calls made/received via phone, landline or WhatsApp with duration and status.',
    endpoints: [
      { method: 'GET', path: '/api/contacts/customers/:id', description: 'List contacts (filter by channel, direction, status)' },
      { method: 'POST', path: '/api/contacts/customers/:id', description: 'Register a new contact' },
      { method: 'GET', path: '/api/contacts/:contactId', description: 'Get contact detail' },
      { method: 'PUT', path: '/api/contacts/:contactId', description: 'Update contact' },
      { method: 'DELETE', path: '/api/contacts/:contactId', description: 'Delete contact' },
    ],
  },
  {
    name: 'Credit Recovery',
    proxyKey: 'context',
    port: 4600,
    healthPath: '/health',
    description: 'Credit recovery management — overdue contracts, products, installments and negotiation tracking.',
    endpoints: [
      { method: 'GET', path: '/api/recovery/customers/:id', description: 'List recovery entries (filter by status)' },
      { method: 'GET', path: '/api/recovery/:recoveryId', description: 'Get recovery detail with products and installments' },
      { method: 'POST', path: '/api/recovery/customers/:id', description: 'Create recovery entry with products and installments' },
      { method: 'PUT', path: '/api/recovery/:recoveryId', description: 'Update recovery status/notes' },
      { method: 'POST', path: '/api/recovery/:recoveryId/installments', description: 'Add installment to recovery' },
      { method: 'PUT', path: '/api/recovery/installments/:installmentId', description: 'Update installment status' },
      { method: 'GET', path: '/api/recovery/customers/:id/summary', description: 'Recovery summary (totals, stats)' },
    ],
  },
  {
    name: 'Capability Registry',
    proxyKey: 'registry',
    port: 4200,
    healthPath: '/health',
    description: 'Registry of all platform capabilities with versioning, schema validation and execution tracking.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'GET', path: '/capabilities', description: 'List all capabilities' },
      { method: 'GET', path: '/capabilities/:key', description: 'Get capability by key' },
      { method: 'POST', path: '/capabilities', description: 'Register a new capability' },
      { method: 'GET', path: '/capabilities/:key/executions', description: 'List executions for a capability' },
      { method: 'GET', path: '/audit', description: 'Get audit log' },
    ],
  },
  {
    name: 'Orchestrator',
    proxyKey: 'orchestrator',
    port: 4300,
    healthPath: '/health',
    description: 'Resolves intents into execution plans and runs capabilities sequentially or in parallel.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'POST', path: '/orchestrate', description: 'Submit an intent and create an execution plan' },
      { method: 'GET', path: '/plans', description: 'List all orchestration plans' },
      { method: 'GET', path: '/plans/:planId', description: 'Get plan details' },
      { method: 'GET', path: '/plans/:planId/steps', description: 'Get steps for a plan' },
      { method: 'POST', path: '/plans/:planId/retry', description: 'Retry a failed plan' },
    ],
  },
  {
    name: 'Journey Designer',
    proxyKey: 'journey',
    port: 4400,
    healthPath: '/health',
    description: 'Manages customer journey definitions, versions, and simulation runs.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'GET', path: '/api/journeys', description: 'List all journeys' },
      { method: 'GET', path: '/api/journeys/:id', description: 'Get journey by ID' },
      { method: 'POST', path: '/api/journeys', description: 'Create a new journey' },
      { method: 'GET', path: '/api/journeys/:id/versions', description: 'Get journey versions' },
      { method: 'POST', path: '/api/journeys/:id/simulate', description: 'Simulate a journey run' },
      { method: 'GET', path: '/api/products', description: 'List all products' },
      { method: 'GET', path: '/api/products/:productKey', description: 'Get product by key' },
      { method: 'POST', path: '/api/products', description: 'Create a product' },
      { method: 'PUT', path: '/api/products/:productKey', description: 'Update a product' },
      { method: 'DELETE', path: '/api/products/:productKey', description: 'Delete inactive product' },
    ],
  },
  {
    name: 'Resource Registry',
    proxyKey: 'resource',
    port: 4500,
    healthPath: '/health',
    description: 'Tracks platform resources, configurations and service metadata.',
    endpoints: [
      { method: 'GET', path: '/health', description: 'Health check' },
      { method: 'GET', path: '/resources', description: 'List all resources' },
      { method: 'GET', path: '/resources/:id', description: 'Get resource by ID' },
      { method: 'POST', path: '/resources', description: 'Register a new resource' },
      { method: 'PUT', path: '/resources/:id', description: 'Update an existing resource' },
      { method: 'DELETE', path: '/resources/:id', description: 'Delete a resource' },
    ],
  },
  {
    name: 'Domains (Internal)',
    proxyKey: '_domains',
    port: 3100,
    healthPath: '/api/domains',
    description: 'Internal API for managing business domains (Vendas, Suporte, Atendimento, etc.).',
    endpoints: [
      { method: 'GET', path: '/api/domains', description: 'List all domains' },
      { method: 'POST', path: '/api/domains', description: 'Create a new domain' },
      { method: 'PATCH', path: '/api/domains/:domainId', description: 'Update a domain' },
      { method: 'DELETE', path: '/api/domains/:domainId', description: 'Delete a domain' },
    ],
  },
  {
    name: 'Users & Auth (Internal)',
    proxyKey: '_auth',
    port: 3100,
    healthPath: '/api/auth/me',
    description: 'Internal API for user management, authentication, sessions and access profiles.',
    endpoints: [
      { method: 'POST', path: '/api/auth/login', description: 'Authenticate user and create session' },
      { method: 'POST', path: '/api/auth/logout', description: 'Destroy current session' },
      { method: 'GET', path: '/api/auth/me', description: 'Get current authenticated user' },
      { method: 'GET', path: '/api/auth/users', description: 'List all users' },
      { method: 'POST', path: '/api/auth/users', description: 'Create a new user' },
      { method: 'PATCH', path: '/api/auth/users/:userId', description: 'Update user (name, role, tenant, isActive)' },
      { method: 'DELETE', path: '/api/auth/users/:userId', description: 'Delete a user' },
    ],
  },
];

type HealthMap = Record<string, 'up' | 'down' | 'loading'>;

export default function APICatalogPage() {
  const [health, setHealth] = useState<HealthMap>(() =>
    Object.fromEntries(SERVICES.map((s) => [s.proxyKey, 'loading'])),
  );
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const checkAll = async () => {
      const updates: HealthMap = {};
      await Promise.allSettled(
        SERVICES.map(async (svc) => {
          try {
            const healthUrl = svc.proxyKey.startsWith('_')
              ? svc.healthPath
              : `/api/proxy/${svc.proxyKey}${svc.healthPath}`;
            const res = await fetch(healthUrl, {
              signal: AbortSignal.timeout(5000),
            });
            updates[svc.proxyKey] = res.ok ? 'up' : 'down';
          } catch {
            updates[svc.proxyKey] = 'down';
          }
        }),
      );
      setHealth((prev) => ({ ...prev, ...updates }));
    };

    checkAll();
    const interval = setInterval(checkAll, 30_000);
    return () => clearInterval(interval);
  }, []);

  const toggleExpanded = (key: string) => {
    setExpanded((prev) => (prev === key ? null : key));
  };

  const totalUp = Object.values(health).filter((v) => v === 'up').length;
  const totalDown = Object.values(health).filter((v) => v === 'down').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Catalog"
        description="All platform APIs, their endpoints, and live health status."
      />

      {/* Summary */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="text-slate-300">{totalUp} online</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-rose-400" />
          <span className="text-slate-300">{totalDown} offline</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-slate-500 animate-pulse" />
          <span className="text-muted">{Object.values(health).filter((v) => v === 'loading').length} checking</span>
        </div>
      </div>

      {/* Service Cards */}
      <div className="space-y-3">
        {SERVICES.map((svc) => {
          const status = health[svc.proxyKey] ?? 'loading';
          const isExpanded = expanded === svc.proxyKey;

          return (
            <div key={svc.proxyKey} className="card overflow-hidden p-0">
              {/* Header */}
              <button
                onClick={() => toggleExpanded(svc.proxyKey)}
                className="w-full text-left px-5 py-4 flex items-start justify-between gap-4 hover:bg-surface-raised/40 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-slate-100 font-semibold text-sm">{svc.name}</h3>
                    <span className="text-muted text-xs font-mono">:{svc.port}</span>
                    <span className="text-muted text-xs font-mono bg-surface-raised px-2 py-0.5 rounded border border-border">
                      {svc.proxyKey.startsWith('_') ? 'internal' : `/api/proxy/${svc.proxyKey}`}
                    </span>
                  </div>
                  <p className="text-muted text-xs mt-1">{svc.description}</p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  {/* Health dot */}
                  <span className="flex items-center gap-1.5 text-xs">
                    {status === 'loading' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-slate-500 animate-pulse" />
                        <span className="text-muted">Checking</span>
                      </>
                    )}
                    {status === 'up' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="text-emerald-300">Online</span>
                      </>
                    )}
                    {status === 'down' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                        <span className="text-rose-300">Offline</span>
                      </>
                    )}
                  </span>
                  <span className={`text-muted text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`}>
                    ›
                  </span>
                </div>
              </button>

              {/* Endpoints */}
              {isExpanded && (
                <div className="border-t border-border px-5 py-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">
                      Endpoints
                    </h4>
                    <span className="text-muted text-xs">{svc.endpoints.length} endpoints</span>
                  </div>
                  <div className="space-y-2">
                    {svc.endpoints.map((ep, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-3 py-2 px-3 rounded bg-surface-raised border border-border text-sm"
                      >
                        <span className={`flex-shrink-0 px-1.5 py-0.5 rounded text-xs font-bold font-mono min-w-[48px] text-center ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>
                          {ep.method}
                        </span>
                        <span className="text-slate-200 font-mono text-xs flex-1 min-w-0 break-all">{ep.path}</span>
                        <span className="text-muted text-xs flex-shrink-0 hidden sm:block">{ep.description}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <span>Health endpoint:</span>
                    <code className="font-mono bg-surface-raised px-1.5 py-0.5 rounded border border-border text-slate-300">
                      GET {svc.proxyKey.startsWith('_') ? svc.healthPath : `/api/proxy/${svc.proxyKey}${svc.healthPath}`}
                    </code>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
