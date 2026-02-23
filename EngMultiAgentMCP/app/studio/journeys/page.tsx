'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchJourneys, createJourney, createJourneyVersion, fetchCapabilityCatalog, fetchLlmResources, generateJourneyWithAI } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksJourneys } from '@/components/how-it-works-content';

const API_PROXY = '/api/proxy';

const inputCls = 'w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60';

const STAGE_ICONS: Record<string, { icon: string; color: string }> = {
  START: { icon: '\u25B6', color: 'text-emerald-400' },
  NORMAL: { icon: '\u25C6', color: 'text-indigo-400' },
  END: { icon: '\u25A0', color: 'text-rose-400' },
};

export default function JourneysListPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['journeysList'], queryFn: fetchJourneys });

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '', product_key: '', owner_team: '', description: '', assistant_id: '' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared data
  const [domains, setDomains] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [assistants, setAssistants] = useState<any[]>([]);
  const [allCapabilities, setAllCapabilities] = useState<any[]>([]);
  const [llmResources, setLlmResources] = useState<any[]>([]);

  // AI Generation state
  const [showGenerate, setShowGenerate] = useState(false);
  const [genForm, setGenForm] = useState({ domain: '', productKey: '', useCase: '', journeyName: '', ownerTeam: 'platform', llmResourceKey: '' });
  const [genCapabilities, setGenCapabilities] = useState<any[]>([]);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genStep, setGenStep] = useState<'form' | 'preview'>('form');
  const [generatedGraph, setGeneratedGraph] = useState<any>(null);
  const [capSearch, setCapSearch] = useState('');
  const [creatingFromGen, setCreatingFromGen] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => setDomains((d.items || []).filter((dom: any) => dom.isActive).map((dom: any) => dom.name)))
      .catch(() => {});
    fetch(`${API_PROXY}/journey/api/products`)
      .then(r => r.json())
      .then(d => setProducts(d.items || d || []))
      .catch(() => {});
    fetch(`${API_PROXY}/context/api/assistants`)
      .then(r => r.json())
      .then(d => setAssistants(Array.isArray(d) ? d : d.items || []))
      .catch(() => {});
    fetchCapabilityCatalog()
      .then(d => setAllCapabilities(d.items || []))
      .catch(() => {});
    fetchLlmResources()
      .then(d => setLlmResources(d.items || []))
      .catch(() => {});
  }, []);

  /* ─── Create Journey (manual) ──────────────────────────────────────────────── */

  const handleCreate = async () => {
    if (!form.name || !form.domain || !form.product_key || !form.owner_team) return;
    setCreating(true);
    setError(null);
    try {
      const payload: any = { ...form };
      if (!payload.assistant_id) delete payload.assistant_id;
      const result = await createJourney(payload);
      router.push(`/studio/journeys/${result.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  /* ─── AI Generation handlers ───────────────────────────────────────────────── */

  const handleGenerate = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const graphJson = await generateJourneyWithAI({
        domain: genForm.domain,
        productKey: genForm.productKey,
        capabilities: genCapabilities.map((c: any) => ({
          capability_key: c.capability_key,
          display_name: c.display_name,
          description: c.description,
        })),
        useCase: genForm.useCase,
        llmResourceKey: genForm.llmResourceKey,
        journeyName: genForm.journeyName,
      });
      setGeneratedGraph(graphJson);
      // If LLM suggested a name and user didn't provide one, use it
      if (!genForm.journeyName && graphJson.journeyName) {
        setGenForm(f => ({ ...f, journeyName: graphJson.journeyName }));
      }
      setGenStep('preview');
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateFromGenerated = async () => {
    setCreatingFromGen(true);
    setGenError(null);
    try {
      // 1. Create the journey entity
      const journey = await createJourney({
        name: genForm.journeyName || 'Jornada Gerada por IA',
        domain: genForm.domain,
        product_key: genForm.productKey,
        owner_team: genForm.ownerTeam || 'platform',
        description: genForm.useCase,
      });

      // 2. Create the first version with the AI-generated graph
      // Remove the extra journeyName field from graph before saving
      const { journeyName: _jn, ...graphToSave } = generatedGraph;
      await createJourneyVersion(journey.id, graphToSave);

      // 3. Redirect to journey detail
      router.push(`/studio/journeys/${journey.id}`);
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setCreatingFromGen(false);
    }
  };

  const openGenerateModal = () => {
    setShowGenerate(true);
    setGenForm({ domain: '', productKey: '', useCase: '', journeyName: '', ownerTeam: 'platform', llmResourceKey: '' });
    setGenCapabilities([]);
    setGenError(null);
    setGenStep('form');
    setGeneratedGraph(null);
    setCapSearch('');
    setShowRawJson(false);
  };

  const toggleCapability = (cap: any) => {
    setGenCapabilities(prev => {
      const exists = prev.find((c: any) => c.capability_key === cap.capability_key);
      if (exists) return prev.filter((c: any) => c.capability_key !== cap.capability_key);
      return [...prev, cap];
    });
  };

  /* ─── Derived ──────────────────────────────────────────────────────────────── */

  const journeys = query.data?.items || [];

  const filteredCapabilities = allCapabilities.filter((c: any) => {
    const matchesSearch = !capSearch ||
      c.display_name?.toLowerCase().includes(capSearch.toLowerCase()) ||
      c.capability_key?.toLowerCase().includes(capSearch.toLowerCase()) ||
      c.domain?.toLowerCase().includes(capSearch.toLowerCase());
    return matchesSearch;
  });

  const canGenerate = genForm.domain && genForm.productKey && genCapabilities.length > 0 && genForm.useCase && genForm.llmResourceKey;

  if (query.isLoading) return <div className="card p-6">Loading journeys...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journeys.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Journeys" description="Catálogo de jornadas por domínio/produto" actions={<HowItWorksJourneys />} />

      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm text-muted">
          {journeys.length} journey{journeys.length !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={openGenerateModal}
            className="px-4 py-2 rounded-md bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Gerar por IA
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            + Create Journey
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card p-4 overflow-x-auto">
        {journeys.length === 0 ? (
          <p className="text-center text-muted text-sm py-8">Nenhuma jornada encontrada. Crie a primeira!</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2">Journey</th>
                <th className="pb-2">Domain</th>
                <th className="pb-2">Product</th>
                <th className="pb-2">Assistant</th>
                <th className="pb-2">Owner</th>
              </tr>
            </thead>
            <tbody>
              {journeys.map((journey: any) => {
                const ast = assistants.find((a: any) => a.assistant_id === journey.assistant_id);
                return (
                  <tr key={journey.id} className="border-t border-border">
                    <td className="py-3 font-medium">
                      <Link href={`/studio/journeys/${journey.id}`} className="text-accent-light hover:underline">{journey.name}</Link>
                    </td>
                    <td className="py-3">{journey.domain}</td>
                    <td className="py-3">{journey.product_key}</td>
                    <td className="py-3">{ast ? ast.name : <span className="text-muted">&mdash;</span>}</td>
                    <td className="py-3">{journey.owner_team}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ═══ Create Journey Modal ═══ */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Create Journey</h2>

            {error && <p className="text-rose-400 text-xs">{error}</p>}

            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Name</label>
                <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} className={inputCls} />
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Domain</label>
                <select value={form.domain} onChange={(e) => setForm(f => ({ ...f, domain: e.target.value, product_key: '' }))} className={inputCls}>
                  <option value="">Selecione o domínio...</option>
                  {domains.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Product</label>
                <input list="journey-product-options" value={form.product_key}
                  onChange={(e) => setForm(f => ({ ...f, product_key: e.target.value }))}
                  placeholder="Digite ou selecione..." className={inputCls} />
                <datalist id="journey-product-options">
                  {(form.domain ? products.filter((p: any) => p.domain === form.domain) : products)
                    .map((p: any) => <option key={p.product_key} value={p.product_key}>{p.name}</option>)}
                </datalist>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Assistant</label>
                <select value={form.assistant_id} onChange={(e) => setForm(f => ({ ...f, assistant_id: e.target.value }))} className={inputCls}>
                  <option value="">Selecione o assistant...</option>
                  {assistants.filter((a: any) => a.status === 'ACTIVE').map((a: any) => (
                    <option key={a.assistant_id} value={a.assistant_id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Owner Team</label>
                <input value={form.owner_team} onChange={(e) => setForm(f => ({ ...f, owner_team: e.target.value }))} className={inputCls} />
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Description</label>
                <textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} rows={2} className={inputCls} />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancel
              </button>
              <button onClick={handleCreate} disabled={creating || !form.name || !form.domain || !form.product_key || !form.owner_team}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ AI Generation Modal ═══ */}
      {showGenerate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowGenerate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4"
               onClick={(e) => e.stopPropagation()}>

            {/* Header */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center text-white text-sm font-bold shrink-0">
                AI
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-100">Gerar Jornada por IA</h2>
                <p className="text-xs text-muted">
                  Descreva o caso de uso e selecione capabilities. A IA gera o grafo completo.
                </p>
              </div>
            </div>

            {/* ── STEP 1: Form ── */}
            {genStep === 'form' && (
              <div className="space-y-4">

                {/* Section 1: Context */}
                <div className="card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">1</span>
                    <h3 className="text-xs font-semibold" style={{ color: '#334155' }}>Contexto da Jornada</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide">Nome da Jornada</label>
                      <input value={genForm.journeyName} onChange={(e) => setGenForm(f => ({ ...f, journeyName: e.target.value }))}
                        placeholder="Ex: Vendas Fibra 600" className={inputCls} />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide">Owner Team</label>
                      <input value={genForm.ownerTeam} onChange={(e) => setGenForm(f => ({ ...f, ownerTeam: e.target.value }))}
                        className={inputCls} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide">Domínio</label>
                      <select value={genForm.domain} onChange={(e) => setGenForm(f => ({ ...f, domain: e.target.value, productKey: '' }))} className={inputCls}>
                        <option value="">Selecione...</option>
                        {domains.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide">Produto</label>
                      <input list="gen-product-options" value={genForm.productKey}
                        onChange={(e) => setGenForm(f => ({ ...f, productKey: e.target.value }))}
                        placeholder="Digite ou selecione..." className={inputCls} />
                      <datalist id="gen-product-options">
                        {(genForm.domain ? products.filter((p: any) => p.domain === genForm.domain) : products)
                          .map((p: any) => <option key={p.product_key} value={p.product_key}>{p.name}</option>)}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* Section 2: Capabilities */}
                <div className="card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">2</span>
                    <h3 className="text-xs font-semibold text-muted">
                      Capabilities
                      {genCapabilities.length > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                          {genCapabilities.length} selecionada{genCapabilities.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </h3>
                  </div>
                  <input
                    value={capSearch}
                    onChange={(e) => setCapSearch(e.target.value)}
                    placeholder="Buscar capabilities..."
                    className={inputCls}
                  />
                  <div className="max-h-52 overflow-y-auto space-y-1 border border-border rounded-lg p-2">
                    {filteredCapabilities.length === 0 ? (
                      <p className="text-xs text-muted py-2 text-center">Nenhuma capability encontrada</p>
                    ) : (
                      filteredCapabilities.map((cap: any) => {
                        const isSelected = genCapabilities.some((c: any) => c.capability_key === cap.capability_key);
                        const isActive = cap.status === 'ACTIVE' || cap.status === 'active';
                        return (
                          <label key={cap.capability_key}
                            className={`flex items-start gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${isSelected ? 'bg-cyan-500/10 border border-cyan-500/30' : 'border border-transparent hover:bg-surface-hover'}`}>
                            <input type="checkbox" checked={isSelected} onChange={() => toggleCapability(cap)}
                              className="mt-0.5 accent-cyan-500" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-slate-200">{cap.display_name}</span>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                                  {cap.status}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-muted">{cap.capability_key}</span>
                              {cap.description && (
                                <p className="text-[10px] text-muted truncate">{cap.description}</p>
                              )}
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Section 3: Use Case */}
                <div className="card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">3</span>
                    <h3 className="text-xs font-semibold" style={{ color: '#334155' }}>Caso de Uso</h3>
                  </div>
                  <textarea
                    value={genForm.useCase}
                    onChange={(e) => setGenForm(f => ({ ...f, useCase: e.target.value }))}
                    rows={4}
                    placeholder="Descreva a história / cenário de uso da jornada...&#10;&#10;Ex: O cliente liga para o canal de atendimento telefônico querendo contratar o plano TIM Fibra 600. O atendente precisa verificar a elegibilidade do endereço, apresentar ofertas disponíveis, coletar dados do cliente e finalizar a contratação."
                    className={inputCls}
                  />
                </div>

                {/* Section 4: LLM Resource */}
                <div className="card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">4</span>
                    <h3 className="text-xs font-semibold" style={{ color: '#334155' }}>Recurso LLM</h3>
                  </div>
                  <select value={genForm.llmResourceKey} onChange={(e) => setGenForm(f => ({ ...f, llmResourceKey: e.target.value }))} className={inputCls}>
                    <option value="">Selecione o modelo...</option>
                    {llmResources.filter((r: any) => r.status === 'ACTIVE').map((r: any) => (
                      <option key={r.resourceKey} value={r.resourceKey}>{r.name || r.resourceKey}</option>
                    ))}
                  </select>
                </div>

                {/* Error + Actions */}
                {genError && (
                  <div className="rounded-lg px-4 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">
                    {genError}
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-1">
                  <button onClick={() => setShowGenerate(false)}
                    className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                    Cancelar
                  </button>
                  <button
                    onClick={handleGenerate}
                    disabled={generating || !canGenerate}
                    className="px-4 py-2 rounded-md bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
                  >
                    {generating ? 'Gerando...' : 'Gerar Jornada'}
                  </button>
                </div>
              </div>
            )}

            {/* ── STEP 2: Preview ── */}
            {genStep === 'preview' && generatedGraph && (
              <div className="space-y-4">
                {/* Stats */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="card p-3 text-center">
                    <p className="text-lg font-bold text-indigo-400">{generatedGraph.stages?.length || 0}</p>
                    <p className="text-[10px] text-muted">Stages</p>
                  </div>
                  <div className="card p-3 text-center">
                    <p className="text-lg font-bold text-violet-400">{generatedGraph.transitions?.length || 0}</p>
                    <p className="text-[10px] text-muted">Transitions</p>
                  </div>
                  <div className="card p-3 text-center">
                    <p className="text-lg font-bold text-cyan-500">
                      {(generatedGraph.stages || []).reduce((acc: number, s: any) => acc + (s.capabilities?.length || 0), 0)}
                    </p>
                    <p className="text-[10px] text-muted">Capabilities</p>
                  </div>
                </div>

                {/* Stage Flow */}
                <div className="card p-4 space-y-1">
                  <h3 className="text-xs font-semibold mb-2" style={{ color: '#334155' }}>Fluxo de Stages</h3>
                  {(generatedGraph.stages || []).map((stage: any, idx: number) => {
                    const si = STAGE_ICONS[stage.stageType] || STAGE_ICONS.NORMAL;
                    const capCount = stage.capabilities?.length || 0;
                    return (
                      <div key={stage.stageKey} className="flex items-start gap-2">
                        <div className="flex flex-col items-center">
                          <span className={`text-sm ${si.color}`}>{si.icon}</span>
                          {idx < (generatedGraph.stages || []).length - 1 && (
                            <div className="w-px h-6 bg-slate-300 my-0.5" />
                          )}
                        </div>
                        <div className="min-w-0 pb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold" style={{ color: '#1e293b' }}>{stage.stageName}</span>
                            <span className="text-[10px] font-mono text-slate-400">{stage.stageKey}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            {capCount > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600">
                                {capCount} cap{capCount > 1 ? 's' : ''}
                              </span>
                            )}
                            {stage.llmAssist && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-600">
                                LLM Assist
                              </span>
                            )}
                          </div>
                          {stage.description && stage.stageType === 'NORMAL' && (
                            <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{stage.description}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Raw JSON (collapsible) */}
                <div className="card p-4">
                  <button onClick={() => setShowRawJson(!showRawJson)}
                    className="text-xs font-semibold flex items-center gap-1" style={{ color: '#334155' }}>
                    <span className="text-[10px]">{showRawJson ? '\u25BC' : '\u25B6'}</span>
                    JSON Gerado
                  </button>
                  {showRawJson && (
                    <pre className="mt-2 p-3 rounded-lg bg-slate-100 text-[10px] text-slate-600 font-mono overflow-x-auto max-h-60 overflow-y-auto">
                      {JSON.stringify(generatedGraph, null, 2)}
                    </pre>
                  )}
                </div>

                {/* Error + Actions */}
                {genError && (
                  <div className="rounded-lg px-4 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">
                    {genError}
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-1">
                  <button onClick={() => setGenStep('form')}
                    className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                    Voltar
                  </button>
                  <button onClick={() => { setGenStep('form'); setGeneratedGraph(null); }}
                    className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                    Regenerar
                  </button>
                  <button
                    onClick={handleCreateFromGenerated}
                    disabled={creatingFromGen}
                    className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
                  >
                    {creatingFromGen ? 'Criando...' : 'Criar Jornada'}
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </section>
  );
}
