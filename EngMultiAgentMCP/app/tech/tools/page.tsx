'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { PageHeader } from '@/components/page-header';
import { SERVICES, type ServiceDef, type Endpoint } from '@/lib/api-catalog';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface ToolRow {
  tool_id: string;
  name: string;
  display_name: string;
  description: string;
  api_service: string;
  api_method: string;
  api_path: string;
  input_schema: Record<string, unknown>;
  output_description: string | null;
  required_roles: string[];
  status: 'DRAFT' | 'ACTIVE' | 'DEPRECATED';
  generated_by: string | null;
  created_at: string;
}

interface LLMResource {
  id: string;
  resourceKey: string;
  name: string;
  type: string;
  status: string;
}

interface GeneratedCapability {
  capabilityKey: string;
  displayName: string;
  description: string;
  domain: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  tools: { name: string; role: string }[];
  executionSteps: string[];
}

/* ─── Constants ─────────────────────────────────────────────────────────────── */

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-amber-500/20 text-amber-300',
  ACTIVE: 'bg-emerald-500/20 text-emerald-300',
  DEPRECATED: 'bg-slate-500/20 text-slate-400',
};

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

const TABS = ['Tools', 'Chat', 'Generate Tools', 'Generate Capability'] as const;
type Tab = typeof TABS[number];

/* ─── API helpers ───────────────────────────────────────────────────────────── */

const PROXY = '/api/proxy';

async function fetchTools(): Promise<ToolRow[]> {
  const res = await fetch(`${PROXY}/context/api/tools`);
  if (!res.ok) return [];
  return res.json();
}

async function fetchLLMResources(): Promise<LLMResource[]> {
  try {
    const res = await fetch(`${PROXY}/resource/api/resources?type=LLM_PROVIDER`, { headers: { 'x-role': 'admin' } });
    if (!res.ok) return [];
    const data = await res.json();
    return data.items || data || [];
  } catch { return []; }
}

async function deleteToolApi(toolId: string) {
  return fetch(`${PROXY}/context/api/tools/${toolId}`, { method: 'DELETE' });
}

async function updateToolStatus(toolId: string, status: string) {
  return fetch(`${PROXY}/context/api/tools/${toolId}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
}

/* ─── Built-in MCP tools (BFF) ──────────────────────────────────────────────── */

const BFF_TOOLS = [
  { name: 'getCustomerContext', description: 'Snapshot completo do contexto do cliente (segmento, lifecycle, produtos, risco, alertas, timeline).', endpoint: '/api/proxy/bff/mcp/getCustomerContext' },
  { name: 'getLifecycleStage', description: 'Estágio do ciclo de vida do cliente (onboarding, active, at-risk, churned).', endpoint: '/api/proxy/bff/mcp/getLifecycleStage' },
  { name: 'getRiskScore', description: 'Score de risco de churn (0-100) e nível (LOW/MEDIUM/HIGH).', endpoint: '/api/proxy/bff/mcp/getRiskScore' },
  { name: 'recommendNextBestAction', description: 'Lista ranqueada de próximas melhores ações para o agente.', endpoint: '/api/proxy/bff/mcp/recommendNextBestAction' },
];

/* ─── Tab 1: Tools List ─────────────────────────────────────────────────────── */

function ToolsTab({ tools, loading, onRefresh }: { tools: ToolRow[]; loading: boolean; onRefresh: () => void }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleDelete = async (toolId: string) => {
    await deleteToolApi(toolId);
    onRefresh();
  };

  const handleStatusChange = async (toolId: string, status: string) => {
    await updateToolStatus(toolId, status);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Built-in BFF Tools */}
      <div>
        <h3 className="text-slate-300 text-xs font-semibold uppercase tracking-wide mb-3">Built-in MCP Tools (BFF)</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {BFF_TOOLS.map((t) => (
            <div key={t.name} className="card p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-mono text-sm font-semibold">{t.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/20 text-cyan-300">BUILT-IN</span>
              </div>
              <p className="text-muted text-xs leading-relaxed">{t.description}</p>
              <code className="text-[10px] text-slate-400 font-mono">POST {t.endpoint}</code>
            </div>
          ))}
        </div>
      </div>

      {/* Generated / DB Tools */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">Generated Tools</h3>
          <span className="text-muted text-xs">{tools.length} tools</span>
        </div>

        {loading ? (
          <div className="card p-8 text-center text-muted text-sm">Carregando tools...</div>
        ) : tools.length === 0 ? (
          <div className="card p-8 text-center text-muted text-sm">
            Nenhuma tool gerada ainda. Use a aba &quot;Generate Tools&quot; para criar tools a partir do catálogo de APIs.
          </div>
        ) : (
          <div className="space-y-3">
            {tools.map((tool) => {
              const isExpanded = expandedId === tool.tool_id;
              return (
                <div key={tool.tool_id} className="card overflow-hidden p-0">
                  <button
                    onClick={() => setExpandedId(isExpanded ? null : tool.tool_id)}
                    className="w-full text-left px-5 py-4 flex items-start justify-between gap-4 hover:bg-surface-raised/40 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-100 font-mono text-sm font-semibold">{tool.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_COLORS[tool.status]}`}>{tool.status}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${METHOD_COLORS[tool.api_method] ?? 'bg-slate-500/20 text-slate-300'}`}>{tool.api_method}</span>
                        <span className="text-muted text-xs font-mono">{tool.api_path}</span>
                      </div>
                      <p className="text-muted text-xs mt-1">{tool.display_name} — {tool.api_service}</p>
                    </div>
                    <span className={`text-muted text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`}>›</span>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-border px-5 py-4 space-y-4">
                      <p className="text-slate-300 text-xs leading-relaxed">{tool.description}</p>

                      {tool.input_schema && Object.keys(tool.input_schema).length > 0 && (
                        <div>
                          <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-2">Input Schema</h4>
                          <pre className="text-xs text-slate-200 bg-surface-hover rounded p-3 border border-slate-600/40 overflow-x-auto max-h-40 overflow-y-auto">
                            {JSON.stringify(tool.input_schema, null, 2)}
                          </pre>
                        </div>
                      )}

                      {tool.output_description && (
                        <div>
                          <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Output</h4>
                          <p className="text-muted text-xs">{tool.output_description}</p>
                        </div>
                      )}

                      {tool.generated_by && (
                        <p className="text-muted text-[10px]">Gerada por: <span className="font-mono">{tool.generated_by}</span></p>
                      )}

                      <div className="flex items-center gap-2 pt-2 border-t border-border">
                        {tool.status === 'DRAFT' && (
                          <button onClick={() => handleStatusChange(tool.tool_id, 'ACTIVE')} className="px-3 py-1.5 rounded text-xs font-semibold bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 transition-colors">
                            Ativar
                          </button>
                        )}
                        {tool.status === 'ACTIVE' && (
                          <button onClick={() => handleStatusChange(tool.tool_id, 'DEPRECATED')} className="px-3 py-1.5 rounded text-xs font-semibold bg-slate-500/20 text-slate-300 hover:bg-slate-500/30 transition-colors">
                            Depreciar
                          </button>
                        )}
                        <button onClick={() => handleDelete(tool.tool_id)} className="px-3 py-1.5 rounded text-xs font-semibold bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 transition-colors">
                          Excluir
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 2: Generate Tools ─────────────────────────────────────────────────── */

interface SelectedEndpoint {
  service: string;
  method: string;
  path: string;
  description: string;
}

function GenerateToolsTab({ llmResources, onRefresh }: { llmResources: LLMResource[]; onRefresh: () => void }) {
  const [selectedLLM, setSelectedLLM] = useState('');
  const [selectedEndpoints, setSelectedEndpoints] = useState<SelectedEndpoint[]>([]);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ generated: unknown[]; saved: unknown[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filter only services with real API endpoints (not health-only)
  const apiServices = SERVICES.filter(s => s.endpoints.some(e => e.path !== '/health' && !e.path.startsWith('/health')));

  const toggleEndpoint = (svc: ServiceDef, ep: Endpoint) => {
    const key = `${svc.name}:${ep.method}:${ep.path}`;
    setSelectedEndpoints(prev => {
      const exists = prev.find(s => `${s.service}:${s.method}:${s.path}` === key);
      if (exists) return prev.filter(s => `${s.service}:${s.method}:${s.path}` !== key);
      return [...prev, { service: svc.name, method: ep.method, path: ep.path, description: ep.description }];
    });
  };

  const toggleService = (svc: ServiceDef) => {
    const svcEndpoints = svc.endpoints.filter(e => e.path !== '/health');
    const allSelected = svcEndpoints.every(ep =>
      selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path)
    );
    if (allSelected) {
      setSelectedEndpoints(prev => prev.filter(s => s.service !== svc.name));
    } else {
      const newOnes = svcEndpoints.filter(ep =>
        !selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path)
      ).map(ep => ({ service: svc.name, method: ep.method, path: ep.path, description: ep.description }));
      setSelectedEndpoints(prev => [...prev, ...newOnes]);
    }
  };

  const isEndpointSelected = (svc: ServiceDef, ep: Endpoint) =>
    selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path);

  const handleGenerate = async () => {
    if (!selectedLLM || selectedEndpoints.length === 0) return;
    setGenerating(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`${PROXY}/context/api/tools/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoints: selectedEndpoints, llmResourceKey: selectedLLM }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ? `${data.message}: ${data.error}` : (data.message || 'Generation failed'));
      setResult(data);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Select LLM */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">1</span>
          <h3 className="text-slate-200 text-sm font-semibold">Selecionar LLM</h3>
        </div>
        {llmResources.length === 0 ? (
          <p className="text-muted text-xs">Nenhum recurso LLM_PROVIDER cadastrado. Cadastre um em <span className="font-mono">Tech &gt; Resources</span> com tipo LLM_PROVIDER.</p>
        ) : (
          <select
            value={selectedLLM}
            onChange={(e) => setSelectedLLM(e.target.value)}
            className="rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm w-full max-w-md"
          >
            <option value="">Selecionar recurso LLM...</option>
            {llmResources.map(r => (
              <option key={r.resourceKey} value={r.resourceKey}>{r.name} ({r.resourceKey})</option>
            ))}
          </select>
        )}
      </div>

      {/* Step 2: Select API Endpoints */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">2</span>
            <h3 className="text-slate-200 text-sm font-semibold">Selecionar API Endpoints</h3>
          </div>
          <span className="text-muted text-xs">{selectedEndpoints.length} selecionados</span>
        </div>

        <div className="space-y-3 max-h-[500px] overflow-y-auto">
          {apiServices.map(svc => {
            const eps = svc.endpoints.filter(e => e.path !== '/health');
            const allSelected = eps.every(ep => isEndpointSelected(svc, ep));
            const someSelected = eps.some(ep => isEndpointSelected(svc, ep));

            return (
              <div key={svc.name} className="rounded-md border border-slate-600/40 bg-surface-hover overflow-hidden">
                <button
                  onClick={() => toggleService(svc)}
                  className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-surface-raised/40 transition-colors"
                >
                  <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${
                    allSelected ? 'bg-accent border-accent text-white' : someSelected ? 'bg-accent/30 border-accent text-accent' : 'border-border'
                  }`}>
                    {allSelected ? '✓' : someSelected ? '—' : ''}
                  </span>
                  <span className="text-slate-200 text-sm font-semibold">{svc.name}</span>
                  <span className="text-muted text-xs">{eps.length} endpoints</span>
                </button>
                <div className="border-t border-border divide-y divide-border">
                  {eps.map((ep, i) => {
                    const selected = isEndpointSelected(svc, ep);
                    return (
                      <button
                        key={i}
                        onClick={() => toggleEndpoint(svc, ep)}
                        className={`w-full text-left px-4 py-2 flex items-center gap-3 text-xs transition-colors ${selected ? 'bg-accent/5' : 'hover:bg-surface-raised/30'}`}
                      >
                        <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] ${selected ? 'bg-accent border-accent text-white' : 'border-border'}`}>
                          {selected ? '✓' : ''}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded font-bold font-mono min-w-[40px] text-center text-[10px] ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>{ep.method}</span>
                        <span className="text-slate-300 font-mono flex-1 min-w-0 truncate">{ep.path}</span>
                        <span className="text-muted hidden sm:block truncate max-w-[200px]">{ep.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 3: Generate */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">3</span>
          <h3 className="text-slate-200 text-sm font-semibold">Gerar Tools com IA</h3>
        </div>

        <button
          onClick={handleGenerate}
          disabled={generating || !selectedLLM || selectedEndpoints.length === 0}
          className="px-5 py-2.5 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          {generating ? 'Gerando...' : `Gerar ${selectedEndpoints.length} Tool(s)`}
        </button>

        {error && <p className="text-rose-300 text-xs">{error}</p>}

        {result && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-emerald-300 text-xs font-semibold">Geradas com sucesso!</span>
              <span className="text-muted text-xs">{(result.saved as unknown[]).length} tools salvas</span>
            </div>
            <pre className="text-xs text-slate-200 bg-surface-hover rounded p-3 border border-slate-600/40 overflow-x-auto max-h-60 overflow-y-auto whitespace-pre-wrap">
              {JSON.stringify(result.generated, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 3: Generate Capability ────────────────────────────────────────────── */

function GenerateCapabilityTab({ tools, llmResources }: { tools: ToolRow[]; llmResources: LLMResource[] }) {
  const [selectedLLM, setSelectedLLM] = useState('');
  const [selectedToolIds, setSelectedToolIds] = useState<string[]>([]);
  const [businessContext, setBusinessContext] = useState('');
  const [generating, setGenerating] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [capability, setCapability] = useState<GeneratedCapability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);

  const activeTools = tools.filter(t => t.status === 'ACTIVE' || t.status === 'DRAFT');

  const toggleTool = (toolId: string) => {
    setSelectedToolIds(prev => prev.includes(toolId) ? prev.filter(id => id !== toolId) : [...prev, toolId]);
  };

  const handleGenerate = async () => {
    if (!selectedLLM || selectedToolIds.length === 0) return;
    setGenerating(true);
    setError(null);
    setCapability(null);
    setRegistered(false);

    try {
      const res = await fetch(`${PROXY}/context/api/tools/generate-capability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolIds: selectedToolIds, businessContext, llmResourceKey: selectedLLM }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ? `${data.message}: ${data.error}` : (data.message || 'Generation failed'));
      setCapability(data.capability);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleRegister = async () => {
    if (!capability) return;
    setRegistering(true);
    setError(null);

    try {
      // 1. Create capability in registry
      const capRes = await fetch(`${PROXY}/registry/capabilities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'tool-generator' },
        body: JSON.stringify({
          capability_key: capability.capabilityKey,
          display_name: capability.displayName,
          description: capability.description,
          domain: capability.domain,
          owner_team: 'platform',
          tags: ['ai-generated'],
        }),
      });
      if (!capRes.ok) {
        const err = await capRes.json();
        throw new Error(err.message || 'Failed to create capability');
      }

      // 2. Create version with execution config
      const verRes = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(capability.capabilityKey)}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'tool-generator' },
        body: JSON.stringify({
          version: '1.0.0',
          change_log: 'AI-generated capability',
          input_schema_json: capability.inputSchema,
          output_schema_json: capability.outputSchema,
          execution_type: 'HTTP',
          execution_config_json: {
            tools: capability.tools,
            executionSteps: capability.executionSteps,
          },
          ai_metadata_json: {
            generatedBy: selectedLLM,
            businessContext,
            toolIds: selectedToolIds,
          },
        }),
      });
      if (!verRes.ok) {
        const err = await verRes.json();
        throw new Error(err.message || 'Failed to create version');
      }

      setRegistered(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRegistering(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Select LLM */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold flex items-center justify-center">1</span>
          <h3 className="text-slate-200 text-sm font-semibold">Selecionar LLM</h3>
        </div>
        {llmResources.length === 0 ? (
          <p className="text-muted text-xs">Nenhum recurso LLM_PROVIDER cadastrado.</p>
        ) : (
          <select
            value={selectedLLM}
            onChange={(e) => setSelectedLLM(e.target.value)}
            className="rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm w-full max-w-md"
          >
            <option value="">Selecionar recurso LLM...</option>
            {llmResources.map(r => (
              <option key={r.resourceKey} value={r.resourceKey}>{r.name} ({r.resourceKey})</option>
            ))}
          </select>
        )}
      </div>

      {/* Step 2: Select Tools */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold flex items-center justify-center">2</span>
            <h3 className="text-slate-200 text-sm font-semibold">Selecionar Tools</h3>
          </div>
          <span className="text-muted text-xs">{selectedToolIds.length} selecionadas</span>
        </div>

        {activeTools.length === 0 ? (
          <p className="text-muted text-xs">Nenhuma tool gerada ainda. Gere tools na aba &quot;Generate Tools&quot; primeiro.</p>
        ) : (
          <div className="space-y-2 max-h-[400px] overflow-y-auto">
            {activeTools.map(tool => {
              const selected = selectedToolIds.includes(tool.tool_id);
              return (
                <button
                  key={tool.tool_id}
                  onClick={() => toggleTool(tool.tool_id)}
                  className={`w-full text-left px-4 py-3 rounded-md border flex items-center gap-3 transition-colors ${
                    selected ? 'border-violet-500/50 bg-violet-500/5' : 'border-slate-600/40 bg-surface-hover hover:bg-surface-raised/30'
                  }`}
                >
                  <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${
                    selected ? 'bg-violet-500 border-violet-500 text-white' : 'border-border'
                  }`}>
                    {selected ? '✓' : ''}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-200 font-mono text-xs font-semibold">{tool.name}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${METHOD_COLORS[tool.api_method] ?? 'bg-slate-500/20 text-slate-300'}`}>{tool.api_method}</span>
                      <span className="text-muted text-[10px] font-mono truncate">{tool.api_path}</span>
                    </div>
                    <p className="text-muted text-[10px] mt-0.5 truncate">{tool.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 3: Business Context */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold flex items-center justify-center">3</span>
          <h3 className="text-slate-200 text-sm font-semibold">Contexto de Negócio</h3>
        </div>
        <textarea
          value={businessContext}
          onChange={(e) => setBusinessContext(e.target.value)}
          placeholder="Descreva o comportamento de negócio desejado... Ex: Workflow de retenção de cliente em risco de churn"
          rows={3}
          className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 placeholder:text-slate-500 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm resize-none"
        />
      </div>

      {/* Step 4: Generate */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-300 text-xs font-bold flex items-center justify-center">4</span>
          <h3 className="text-slate-200 text-sm font-semibold">Gerar Capability com IA</h3>
        </div>

        <button
          onClick={handleGenerate}
          disabled={generating || !selectedLLM || selectedToolIds.length === 0}
          className="px-5 py-2.5 rounded-md bg-violet-600 text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          {generating ? 'Gerando...' : `Gerar Capability (${selectedToolIds.length} tools)`}
        </button>

        {error && <p className="text-rose-300 text-xs">{error}</p>}

        {capability && (
          <div className="space-y-4">
            <div className="rounded-md border border-violet-500/30 bg-violet-500/5 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <h4 className="text-violet-200 text-sm font-semibold">{capability.displayName}</h4>
                <span className="text-violet-400 text-[10px] font-mono px-2 py-0.5 rounded bg-violet-500/20">{capability.capabilityKey}</span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">{capability.description}</p>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted">Domínio:</span>
                <span className="text-slate-200 font-semibold">{capability.domain}</span>
              </div>

              {capability.tools && capability.tools.length > 0 && (
                <div>
                  <h5 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-2">Tools Utilizadas</h5>
                  <div className="space-y-1">
                    {capability.tools.map((t, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <span className="text-cyan-300 font-mono">{t.name}</span>
                        <span className="text-muted">— {t.role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {capability.executionSteps && capability.executionSteps.length > 0 && (
                <div>
                  <h5 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-2">Plano de Execução</h5>
                  <ol className="space-y-1 list-decimal list-inside">
                    {capability.executionSteps.map((step, i) => (
                      <li key={i} className="text-slate-300 text-xs">{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              {(capability.inputSchema || capability.outputSchema) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {capability.inputSchema && (
                    <div>
                      <h5 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Input Schema</h5>
                      <pre className="text-[10px] text-slate-200 bg-surface-hover rounded p-2 border border-slate-600/40 overflow-x-auto max-h-32 overflow-y-auto">
                        {JSON.stringify(capability.inputSchema, null, 2)}
                      </pre>
                    </div>
                  )}
                  {capability.outputSchema && (
                    <div>
                      <h5 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Output Schema</h5>
                      <pre className="text-[10px] text-slate-200 bg-surface-hover rounded p-2 border border-slate-600/40 overflow-x-auto max-h-32 overflow-y-auto">
                        {JSON.stringify(capability.outputSchema, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>

            {!registered ? (
              <button
                onClick={handleRegister}
                disabled={registering}
                className="px-5 py-2.5 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
              >
                {registering ? 'Registrando...' : 'Registrar no Capability Registry'}
              </button>
            ) : (
              <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                <span>✓</span>
                <span>Capability registrada com sucesso!</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 4: Chat (MCP Test) ───────────────────────────────────────────────── */

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  toolCall?: {
    toolName: string;
    displayName?: string;
    method?: string;
    path?: string;
    parameters?: Record<string, unknown>;
    result?: Record<string, unknown> | unknown[];
    status?: number;
  };
}

function ChatTab({ llmResources }: { llmResources: LLMResource[] }) {
  const [selectedLLM, setSelectedLLM] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedResults, setExpandedResults] = useState<Set<number>>(new Set());
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const toggleResult = (idx: number) => {
    setExpandedResults(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !selectedLLM || sending) return;

    const userMsg: ChatMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const history = messages.map(m => ({ role: m.role, content: m.content }));
      const res = await fetch(`${PROXY}/context/api/tools/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, llmResourceKey: selectedLLM, history }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || data.message || 'Erro no chat');

      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: data.summary || 'Sem resposta.',
      };

      if (data.action === 'execute' && data.toolName) {
        assistantMsg.toolCall = {
          toolName: data.toolName,
          displayName: data.displayName,
          method: data.method,
          path: data.path,
          parameters: data.parameters,
          result: data.result,
          status: data.status,
        };
      }

      setMessages(prev => {
        setExpandedResults(p => new Set([...p, prev.length + 1]));
        return [...prev, assistantMsg];
      });
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: `Erro: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 280px)', minHeight: '400px' }}>
      {/* LLM Selector */}
      <div className="flex items-center gap-3 mb-4">
        <span className="text-muted text-xs">LLM:</span>
        {llmResources.length === 0 ? (
          <span className="text-muted text-xs">Nenhum LLM_PROVIDER cadastrado.</span>
        ) : (
          <select
            value={selectedLLM}
            onChange={(e) => setSelectedLLM(e.target.value)}
            className="rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 text-sm max-w-sm"
          >
            <option value="">Selecionar...</option>
            {llmResources.map(r => (
              <option key={r.resourceKey} value={r.resourceKey}>{r.name}</option>
            ))}
          </select>
        )}
        {messages.length > 0 && (
          <button
            onClick={() => { setMessages([]); setExpandedResults(new Set()); }}
            className="ml-auto text-muted text-xs hover:text-slate-200 transition-colors"
          >
            Limpar chat
          </button>
        )}
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1 mb-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center space-y-3">
              <p className="text-muted text-sm">Digite uma mensagem para testar as MCP Tools</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {['Listar o cliente com CPF 123.456.789-01', 'Qual o risco do cliente 123.456.789-01?', 'Listar todos os assistentes'].map((ex, i) => (
                  <button
                    key={i}
                    onClick={() => setInput(ex)}
                    className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-xs text-slate-300 hover:text-slate-100 hover:border-slate-500 transition-colors"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-lg px-4 py-3 ${
              msg.role === 'user'
                ? 'bg-accent/20 border border-accent/30 text-slate-100'
                : 'bg-surface-raised border border-border text-slate-200'
            }`}>
              {/* Tool badge */}
              {msg.toolCall && (
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${METHOD_COLORS[msg.toolCall.method || 'GET'] ?? 'bg-slate-500/20 text-slate-300'}`}>
                    {msg.toolCall.method}
                  </span>
                  <span className="text-cyan-400 font-mono text-xs font-semibold">{msg.toolCall.toolName}</span>
                  <span className="text-muted text-[10px] font-mono">{msg.toolCall.path}</span>
                  {msg.toolCall.status && (
                    <span className={`text-[10px] font-mono ${msg.toolCall.status < 300 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {msg.toolCall.status}
                    </span>
                  )}
                </div>
              )}

              {/* Message text */}
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>

              {/* Tool result (collapsible) */}
              {msg.toolCall?.result && (
                <div className="mt-3">
                  <button
                    onClick={() => toggleResult(idx)}
                    className="flex items-center gap-1.5 text-[10px] text-muted hover:text-slate-200 transition-colors"
                  >
                    <span className={`transition-transform ${expandedResults.has(idx) ? 'rotate-90' : ''}`}>›</span>
                    {expandedResults.has(idx) ? 'Ocultar resultado' : 'Ver resultado'}
                  </button>
                  {expandedResults.has(idx) && (
                    <pre className="mt-2 text-[11px] text-slate-200 bg-surface-hover rounded p-3 border border-slate-600/40 overflow-x-auto max-h-80 overflow-y-auto whitespace-pre-wrap">
                      {JSON.stringify(msg.toolCall.result, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-surface-raised border border-border rounded-lg px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                <span className="text-muted text-xs">Processando...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Input bar */}
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder={selectedLLM ? 'Digite uma mensagem...' : 'Selecione um LLM primeiro...'}
          disabled={!selectedLLM || sending}
          className="flex-1 rounded-md px-4 py-3 bg-surface-hover text-slate-100 placeholder:text-slate-500 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm disabled:opacity-40"
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || !selectedLLM || sending}
          className="px-5 py-3 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          Enviar
        </button>
      </div>
    </div>
  );
}

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function MCPToolsPage() {
  const [tab, setTab] = useState<Tab>('Tools');
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [llmResources, setLLMResources] = useState<LLMResource[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [t, r] = await Promise.all([fetchTools(), fetchLLMResources()]);
    setTools(t);
    setLLMResources(r);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP Tools"
        description="Tools (conectores técnicos de API), geração com IA, e composição em Capabilities de negócio."
      />

      {/* Stats row */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Built-in:</span>{' '}
          <span className="text-slate-200 font-semibold">{BFF_TOOLS.length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Generated:</span>{' '}
          <span className="text-slate-200 font-semibold">{tools.length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Active:</span>{' '}
          <span className="text-emerald-300 font-semibold">{tools.filter(t => t.status === 'ACTIVE').length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">LLM Resources:</span>{' '}
          <span className="text-slate-200 font-semibold">{llmResources.length}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-surface-raised rounded-md p-1 border border-border w-fit">
        {TABS.map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded text-sm font-semibold transition-colors ${
              tab === t ? 'bg-accent text-white' : 'text-muted hover:text-slate-200'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'Tools' && <ToolsTab tools={tools} loading={loading} onRefresh={loadData} />}
      {tab === 'Chat' && <ChatTab llmResources={llmResources} />}
      {tab === 'Generate Tools' && <GenerateToolsTab llmResources={llmResources} onRefresh={loadData} />}
      {tab === 'Generate Capability' && <GenerateCapabilityTab tools={tools} llmResources={llmResources} />}
    </div>
  );
}
