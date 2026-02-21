'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/page-header';

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, { type: string; description: string; required?: boolean }>;
  roles: string[];
  endpoint: string;
}

const TOOLS: ToolDef[] = [
  {
    name: 'getCustomerContext',
    description: 'Get a complete snapshot of the customer context including segment, lifecycle stage, products, risk level, alerts, and recent timeline events.',
    inputSchema: {
      cpf: {
        type: 'string',
        description: "Customer's CPF identifier",
        required: true,
      },
    },
    roles: ['AGENT', 'SUPERVISOR', 'ADMIN'],
    endpoint: '/api/proxy/bff/mcp/getCustomerContext',
  },
  {
    name: 'getLifecycleStage',
    description: "Get the customer's current lifecycle stage (e.g. onboarding, active, at-risk, churned) based on behavioral signals.",
    inputSchema: {
      cpf: {
        type: 'string',
        description: "Customer's CPF identifier",
        required: true,
      },
    },
    roles: ['AGENT', 'SUPERVISOR', 'ADMIN'],
    endpoint: '/api/proxy/bff/mcp/getLifecycleStage',
  },
  {
    name: 'getRiskScore',
    description: 'Get the churn risk score and risk level (LOW/MEDIUM/HIGH) for a given customer. Scores range from 0 to 100.',
    inputSchema: {
      cpf: {
        type: 'string',
        description: "Customer's CPF identifier",
        required: true,
      },
    },
    roles: ['AGENT', 'SUPERVISOR', 'ADMIN'],
    endpoint: '/api/proxy/bff/mcp/getRiskScore',
  },
  {
    name: 'recommendNextBestAction',
    description: 'Get a ranked list of recommended next-best actions for the agent to take with the customer during the current interaction.',
    inputSchema: {
      cpf: {
        type: 'string',
        description: "Customer's CPF identifier",
        required: true,
      },
    },
    roles: ['AGENT', 'SUPERVISOR', 'ADMIN'],
    endpoint: '/api/proxy/bff/mcp/recommendNextBestAction',
  },
];

const ROLE_COLORS: Record<string, string> = {
  AGENT: 'bg-cyan-500/20 text-cyan-300',
  SUPERVISOR: 'bg-violet-500/20 text-violet-300',
  ADMIN: 'bg-amber-500/20 text-amber-300',
};

interface TestState {
  cpf: string;
  role: string;
  loading: boolean;
  result: unknown;
  error: string | null;
}

function ToolCard({ tool }: { tool: ToolDef }) {
  const [showTest, setShowTest] = useState(false);
  const [testState, setTestState] = useState<TestState>({
    cpf: '',
    role: 'AGENT',
    loading: false,
    result: null,
    error: null,
  });

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testState.cpf.trim()) {
      setTestState((prev) => ({ ...prev, error: 'CPF is required.' }));
      return;
    }

    setTestState((prev) => ({ ...prev, loading: true, result: null, error: null }));

    try {
      const res = await fetch(tool.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-role': testState.role,
        },
        body: JSON.stringify({ cpf: testState.cpf }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? data?.message ?? `Failed with status ${res.status}`);
      }
      setTestState((prev) => ({ ...prev, result: data, loading: false }));
    } catch (err) {
      setTestState((prev) => ({ ...prev, error: (err as Error).message, loading: false }));
    }
  };

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-slate-100 font-semibold text-sm font-mono">{tool.name}</h3>
          </div>
          <p className="text-muted text-xs mt-1 leading-relaxed">{tool.description}</p>
        </div>
        <button
          onClick={() => { setShowTest((v) => !v); setTestState((prev) => ({ ...prev, result: null, error: null })); }}
          className={`flex-shrink-0 px-3 py-1.5 rounded text-xs font-semibold transition-opacity ${showTest ? 'bg-surface-raised border border-border text-slate-300 hover:text-slate-100' : 'bg-accent text-white hover:opacity-90'}`}
        >
          {showTest ? 'Close' : 'Test'}
        </button>
      </div>

      {/* Input Schema */}
      <div>
        <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide mb-2">Input Schema</h4>
        <div className="rounded-md border border-border bg-surface overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-raised">
                <th className="text-left px-3 py-2 text-muted font-medium">Field</th>
                <th className="text-left px-3 py-2 text-muted font-medium">Type</th>
                <th className="text-left px-3 py-2 text-muted font-medium">Required</th>
                <th className="text-left px-3 py-2 text-muted font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.entries(tool.inputSchema).map(([field, schema]) => (
                <tr key={field}>
                  <td className="px-3 py-2 font-mono text-slate-200">{field}</td>
                  <td className="px-3 py-2 font-mono text-cyan-300">{schema.type}</td>
                  <td className="px-3 py-2">
                    {schema.required ? (
                      <span className="text-rose-300">Yes</span>
                    ) : (
                      <span className="text-muted">No</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted">{schema.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Roles */}
      <div>
        <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide mb-2">Required Roles</h4>
        <div className="flex flex-wrap gap-2">
          {tool.roles.map((role) => (
            <span
              key={role}
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${ROLE_COLORS[role] ?? 'bg-slate-500/20 text-slate-300'}`}
            >
              {role}
            </span>
          ))}
        </div>
      </div>

      {/* Endpoint */}
      <div className="flex items-center gap-2 text-xs text-muted">
        <span>Endpoint:</span>
        <code className="font-mono bg-surface-raised px-2 py-0.5 rounded border border-border text-slate-300 break-all">
          POST {tool.endpoint}
        </code>
      </div>

      {/* Test Panel */}
      {showTest && (
        <div className="border-t border-border pt-4 space-y-4">
          <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">Test Tool</h4>

          <form onSubmit={handleTest} className="space-y-3">
            <div className="flex gap-3 flex-wrap">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-muted text-xs mb-1" htmlFor={`test-cpf-${tool.name}`}>
                  CPF
                </label>
                <input
                  id={`test-cpf-${tool.name}`}
                  type="text"
                  value={testState.cpf}
                  onChange={(e) => setTestState((prev) => ({ ...prev, cpf: e.target.value }))}
                  placeholder="000.000.000-00"
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                />
              </div>
              <div>
                <label className="block text-muted text-xs mb-1" htmlFor={`test-role-${tool.name}`}>
                  Role
                </label>
                <select
                  id={`test-role-${tool.name}`}
                  value={testState.role}
                  onChange={(e) => setTestState((prev) => ({ ...prev, role: e.target.value }))}
                  className="rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                >
                  {tool.roles.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={testState.loading}
                  className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
                >
                  {testState.loading ? 'Running…' : 'Run'}
                </button>
              </div>
            </div>

            {testState.error && (
              <p className="text-rose-300 text-xs">{testState.error}</p>
            )}
          </form>

          {testState.result !== null && (
            <div>
              <p className="text-emerald-300 text-xs mb-1 font-semibold">Response</p>
              <pre className="text-xs text-slate-200 bg-surface rounded p-3 border border-border overflow-x-auto whitespace-pre-wrap break-all max-h-60 overflow-y-auto">
                {JSON.stringify(testState.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MCPToolsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP Tools Catalog"
        description="All MCP tools exposed by the BFF service. Each tool can be called with a CPF and role header."
      />

      {/* Stats row */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Total tools:</span>{' '}
          <span className="text-slate-200 font-semibold">{TOOLS.length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Provider:</span>{' '}
          <span className="text-slate-200 font-semibold">BFF (port 5000)</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Protocol:</span>{' '}
          <span className="text-slate-200 font-semibold">HTTP POST + x-role header</span>
        </div>
      </div>

      {/* Tool Cards */}
      <div className="space-y-4">
        {TOOLS.map((tool) => (
          <ToolCard key={tool.name} tool={tool} />
        ))}
      </div>
    </div>
  );
}
