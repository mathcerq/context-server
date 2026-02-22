'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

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

const PROXY = '/api/proxy';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

const TABS = ['Catalog', 'Generate Capability'] as const;
type Tab = (typeof TABS)[number];

/* ─── API helpers ───────────────────────────────────────────────────────────── */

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

/* ─── Catalog Tab ──────────────────────────────────────────────────────────── */

function CatalogTab() {
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const [deleting, setDeleting] = useState<string | null>(null);

  const handleDelete = async (capabilityKey: string) => {
    if (!confirm(`Excluir capability "${capabilityKey}"?`)) return;
    setDeleting(capabilityKey);
    try {
      const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(capabilityKey)}`, {
        method: 'DELETE',
        headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.message || 'Erro ao excluir');
        return;
      }
      query.refetch();
    } finally {
      setDeleting(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capabilities...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capabilities.</div>;

  return (
    <div className="card p-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
          <tr>
            <th className="pb-2">Capability</th>
            <th className="pb-2">Name</th>
            <th className="pb-2">Owner</th>
            <th className="pb-2">Status</th>
            <th className="pb-2"></th>
          </tr>
        </thead>
        <tbody>
          {(query.data?.items || []).map((cap: any) => (
            <tr key={cap.capability_key} className="border-t border-border">
              <td className="py-3 font-medium"><Link href={`/tech/capabilities/${cap.capability_key}`} className="text-accent-light">{cap.capability_key}</Link></td>
              <td className="py-3">{cap.display_name}</td>
              <td className="py-3">{cap.owner_team}</td>
              <td className="py-3"><StatusBadge value={cap.status} /></td>
              <td className="py-3 text-right">
                {cap.status === 'DRAFT' && (
                  <button
                    onClick={() => handleDelete(cap.capability_key)}
                    disabled={deleting === cap.capability_key}
                    className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors"
                  >
                    {deleting === cap.capability_key ? 'Excluindo...' : 'Excluir'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ─── Generate Capability Tab ──────────────────────────────────────────────── */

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
                    {selected ? '\u2713' : ''}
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
          <h3 className="text-slate-200 text-sm font-semibold">Contexto de Negocio</h3>
        </div>
        <textarea
          value={businessContext}
          onChange={(e) => setBusinessContext(e.target.value)}
          placeholder="Descreva o comportamento de negocio desejado... Ex: Workflow de retencao de cliente em risco de churn"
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
                <span className="text-muted">Dominio:</span>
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
                  <h5 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-2">Plano de Execucao</h5>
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
                <span>{'\u2713'}</span>
                <span>Capability registrada com sucesso!</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function CapabilitiesCatalogPage() {
  const [activeTab, setActiveTab] = useState<Tab>('Catalog');
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [llmResources, setLLMResources] = useState<LLMResource[]>([]);

  const loadGenerateData = useCallback(async () => {
    const [t, l] = await Promise.all([fetchTools(), fetchLLMResources()]);
    setTools(t);
    setLLMResources(l);
  }, []);

  useEffect(() => {
    if (activeTab === 'Generate Capability') loadGenerateData();
  }, [activeTab, loadGenerateData]);

  return (
    <section className="space-y-5">
      <PageHeader title="Capabilities Catalog" description="Catalogo com status, owner e versoes" />

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === tab
                ? 'border-accent text-white'
                : 'border-transparent text-muted hover:text-slate-300'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'Catalog' && <CatalogTab />}
      {activeTab === 'Generate Capability' && (
        <GenerateCapabilityTab tools={tools} llmResources={llmResources} />
      )}
    </section>
  );
}
