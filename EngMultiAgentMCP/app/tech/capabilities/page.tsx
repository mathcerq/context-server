'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const PROXY = '/api/proxy';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

/* ─── Types ─────────────────────────────────────────────────────────────────── */

type ModalAction = {
  type: 'delete' | 'deprecate' | 'activate' | 'draft';
  capabilityKey: string;
};

interface ToolRow {
  tool_id: string;
  name: string;
  display_name: string;
  description: string;
  api_method: string;
  api_path: string;
  status: string;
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

const ACTION_CONFIG = {
  delete: {
    title: 'Excluir Capability',
    description: 'Esta acao nao pode ser desfeita.',
    confirmLabel: 'Excluir',
    icon: '!',
    iconBg: 'bg-rose-500/15 text-rose-400',
    confirmBg: 'bg-rose-600 hover:bg-rose-500',
    message: (key: string) => <>Deseja excluir <span className="font-mono text-rose-300 font-semibold">{key}</span>?</>,
  },
  deprecate: {
    title: 'Desativar Capability',
    description: 'A capability ficara indisponivel para novas execucoes.',
    confirmLabel: 'Desativar',
    icon: '!',
    iconBg: 'bg-amber-500/15 text-amber-400',
    confirmBg: 'bg-amber-600 hover:bg-amber-500',
    message: (key: string) => <>Deseja desativar <span className="font-mono text-amber-300 font-semibold">{key}</span>?</>,
  },
  activate: {
    title: 'Ativar Capability',
    description: 'A capability ficara disponivel para execucoes.',
    confirmLabel: 'Ativar',
    icon: '\u2713',
    iconBg: 'bg-emerald-500/15 text-emerald-400',
    confirmBg: 'bg-emerald-600 hover:bg-emerald-500',
    message: (key: string) => <>Deseja ativar <span className="font-mono text-emerald-300 font-semibold">{key}</span>?</>,
  },
  draft: {
    title: 'Voltar para Draft',
    description: 'A capability voltara ao estado de rascunho.',
    confirmLabel: 'Voltar p/ Draft',
    icon: '\u270E',
    iconBg: 'bg-slate-500/15 text-slate-400',
    confirmBg: 'bg-slate-600 hover:bg-slate-500',
    message: (key: string) => <>Deseja mover <span className="font-mono text-slate-300 font-semibold">{key}</span> para Draft?</>,
  },
};

const TABS = ['Catalog', 'Generate Capability'] as const;
type Tab = typeof TABS[number];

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
          <p className="text-muted text-xs">Nenhuma tool gerada ainda. Gere tools em <span className="font-mono">Tech &gt; MCP Tools &gt; Generate Tools</span> primeiro.</p>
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

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function CapabilitiesCatalogPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalAction | null>(null);
  const [tab, setTab] = useState<Tab>('Catalog');
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [llmResources, setLLMResources] = useState<LLMResource[]>([]);

  const loadToolsData = useCallback(async () => {
    try {
      const [t, r] = await Promise.all([
        fetch(`${PROXY}/context/api/tools`).then(r => r.ok ? r.json() : []),
        fetch(`${PROXY}/resource/api/resources?type=LLM_PROVIDER`, { headers: { 'x-role': 'admin' } })
          .then(r => r.ok ? r.json() : { items: [] })
          .then(d => d.items || d || [])
          .catch(() => []),
      ]);
      setTools(t);
      setLLMResources(r);
    } catch {}
  }, []);

  useEffect(() => { loadToolsData(); }, [loadToolsData]);

  const executeAction = async (action: ModalAction) => {
    setModal(null);
    setBusy(action.capabilityKey);
    try {
      if (action.type === 'delete') {
        const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(action.capabilityKey)}`, {
          method: 'DELETE',
          headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err.message || 'Erro ao excluir');
          return;
        }
      } else {
        const statusMap = { deprecate: 'DEPRECATED', activate: 'ACTIVE', draft: 'DRAFT' };
        const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(action.capabilityKey)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
          body: JSON.stringify({ status: statusMap[action.type] }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err.message || 'Erro ao atualizar status');
          return;
        }
      }
      query.refetch();
    } finally {
      setBusy(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capabilities...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capabilities.</div>;

  const config = modal ? ACTION_CONFIG[modal.type] : null;

  return (
    <section className="space-y-5">
      <PageHeader title="Capabilities Catalog" description="Catalogo com status, owner e versoes" />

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

      {/* Tab: Catalog */}
      {tab === 'Catalog' && (
        <div className="card p-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2">Capability</th>
                <th className="pb-2">Name</th>
                <th className="pb-2">Owner</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.items || []).map((cap: any) => {
                const isBusy = busy === cap.capability_key;
                const status = cap.status as string;
                return (
                  <tr key={cap.capability_key} className="border-t border-border">
                    <td className="py-3 font-medium">
                      <Link href={`/tech/capabilities/${cap.capability_key}`} className="text-accent-light">{cap.capability_key}</Link>
                    </td>
                    <td className="py-3">{cap.display_name}</td>
                    <td className="py-3">{cap.owner_team}</td>
                    <td className="py-3"><StatusBadge value={status} /></td>
                    <td className="py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => router.push(`/tech/capabilities/${cap.capability_key}`)}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-md bg-slate-600/30 text-slate-300 text-xs font-semibold hover:bg-slate-600/50 disabled:opacity-40 transition-colors"
                        >
                          Editar
                        </button>

                        {status === 'DRAFT' && (
                          <button
                            onClick={() => setModal({ type: 'activate', capabilityKey: cap.capability_key })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-emerald-600/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/40 disabled:opacity-40 transition-colors"
                          >
                            Ativar
                          </button>
                        )}

                        {status === 'ACTIVE' && (
                          <button
                            onClick={() => setModal({ type: 'deprecate', capabilityKey: cap.capability_key })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-amber-600/20 text-amber-300 text-xs font-semibold hover:bg-amber-600/40 disabled:opacity-40 transition-colors"
                          >
                            Desativar
                          </button>
                        )}

                        {status === 'DEPRECATED' && (
                          <button
                            onClick={() => setModal({ type: 'draft', capabilityKey: cap.capability_key })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-slate-600/20 text-slate-300 text-xs font-semibold hover:bg-slate-600/40 disabled:opacity-40 transition-colors"
                          >
                            Reativar
                          </button>
                        )}

                        {(status === 'DRAFT' || status === 'DEPRECATED') && (
                          <button
                            onClick={() => setModal({ type: 'delete', capabilityKey: cap.capability_key })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors"
                          >
                            Excluir
                          </button>
                        )}

                        {isBusy && <span className="text-muted text-[10px] animate-pulse">...</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Generate Capability */}
      {tab === 'Generate Capability' && (
        <GenerateCapabilityTab tools={tools} llmResources={llmResources} />
      )}

      {/* Confirmation Modal */}
      {modal && config && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setModal(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className={`flex items-center justify-center w-10 h-10 rounded-full text-lg ${config.iconBg}`}>
                {config.icon}
              </span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">{config.title}</h3>
                <p className="text-muted text-xs mt-0.5">{config.description}</p>
              </div>
            </div>

            <p className="text-slate-300 text-sm">
              {config.message(modal.capabilityKey)}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setModal(null)}
                className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => executeAction(modal)}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold transition-colors ${config.confirmBg}`}
              >
                {config.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
