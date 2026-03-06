'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponents, createUIComponent, createUIComponentVersion, updateUIComponentVersion, deleteUIComponent, fetchLlmResources, generateForm } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { ClipboardList, Plus, Trash2, ExternalLink, Sparkles, Search, Filter } from 'lucide-react';

async function fetchForms() {
  const data = await fetchUIComponents({ category: 'FORM' });
  return data.items || [];
}

export default function FormsListPage() {
  const query = useQuery({ queryKey: ['forms-list'], queryFn: fetchForms });

  // Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'draft'>('all');
  const [filterDomain, setFilterDomain] = useState('');

  // Manual create
  const [showCreate, setShowCreate] = useState(false);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formDomain, setFormDomain] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  // AI generate
  const [showAI, setShowAI] = useState(false);
  const [aiDomain, setAiDomain] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLlm, setAiLlm] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiResult, setAiResult] = useState<any>(null);
  const [aiName, setAiName] = useState('');
  const [aiCode, setAiCode] = useState('');
  const [aiSaving, setAiSaving] = useState(false);

  // Delete
  const [confirmDelete, setConfirmDelete] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  // Data
  const [domains, setDomains] = useState<any[]>([]);
  const [llmResources, setLlmResources] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/domains').then(r => r.json()).then(d => setDomains(Array.isArray(d) ? d : (d.items || []))).catch(() => {});
    fetchLlmResources().then(d => setLlmResources((d.items || d || []).filter((r: any) => r.status === 'ACTIVE'))).catch(() => {});
  }, []);

  // Filtered forms
  const forms = query.data || [];
  const allDomains: string[] = useMemo(() => {
    const set = new Set<string>();
    forms.forEach((f: any) => { if (f.domain) set.add(f.domain); });
    return [...set].sort();
  }, [forms]);

  const filteredForms = useMemo(() => {
    let list = forms;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((f: any) => f.name?.toLowerCase().includes(q) || f.component_code?.toLowerCase().includes(q) || f.description?.toLowerCase().includes(q));
    }
    if (filterDomain) {
      list = list.filter((f: any) => f.domain === filterDomain);
    }
    if (filterStatus === 'active') {
      list = list.filter((f: any) => !f.deleted_at);
    } else if (filterStatus === 'draft') {
      list = list.filter((f: any) => f.deleted_at);
    }
    return list;
  }, [forms, search, filterDomain, filterStatus]);

  const toSlug = (name: string) =>
    name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Manual create handler
  const handleCreate = async () => {
    if (!formName.trim() || !formCode.trim() || !formDomain.trim()) {
      setError('Nome, código e domínio são obrigatórios');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const comp = await createUIComponent({
        componentCode: formCode.trim(),
        name: formName.trim(),
        category: 'FORM',
        domain: formDomain.trim(),
        ownerTeam: 'studio',
        description: formDesc.trim() || undefined,
      });
      await createUIComponentVersion(comp.id, {
        schemaJson: { type: 'object', properties: {}, required: [] },
        uiContractJson: { layout: 'stacked', sections: [{ type: 'FORM', title: formName.trim(), fields: [] }] },
        notes: 'Versão inicial criada pelo Form Builder',
      });
      setShowCreate(false);
      setFormName(''); setFormCode(''); setFormDomain(''); setFormDesc('');
      query.refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  // AI generation
  const handleAIGenerate = async () => {
    if (!aiDomain || !aiPrompt.trim() || !aiLlm) return;
    setAiGenerating(true);
    setError('');
    setAiResult(null);
    try {
      const result = await generateForm({ domain: aiDomain, prompt: aiPrompt.trim(), llmResourceKey: aiLlm });
      setAiResult(result);
      setAiName(result.suggested_name || '');
      setAiCode(result.suggested_code || toSlug(result.suggested_name || ''));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAiGenerating(false);
    }
  };

  const handleAISave = async () => {
    if (!aiResult || !aiName.trim() || !aiCode.trim() || !aiDomain) return;
    setAiSaving(true);
    setError('');
    try {
      const comp = await createUIComponent({
        componentCode: aiCode.trim(),
        name: aiName.trim(),
        category: 'FORM',
        domain: aiDomain,
        ownerTeam: 'studio',
        description: aiPrompt.trim(),
      });
      const ver = await createUIComponentVersion(comp.id, {
        schemaJson: aiResult.schema_json,
        uiContractJson: aiResult.ui_contract_json,
        notes: 'Gerado por IA — revisar antes de publicar',
      });
      setShowAI(false);
      setAiDomain(''); setAiPrompt(''); setAiResult(null); setAiName(''); setAiCode('');
      query.refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAiSaving(false);
    }
  };

  // Delete
  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteUIComponent(confirmDelete.id);
      setConfirmDelete(null);
      query.refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  if (query.isLoading) return <div className="card p-6">Carregando formulários...</div>;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Formulários"
        description="Crie e edite formulários visuais vinculados a capabilities"
        actions={
          <div className="flex gap-2">
            <button onClick={() => { setError(''); setShowAI(true); }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold transition-all shadow-lg hover:opacity-90">
              <Sparkles size={16} /> Gerar com IA
            </button>
            <button onClick={() => { setError(''); setShowCreate(true); }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold transition-all shadow-lg">
              <Plus size={16} /> Novo Formulário
            </button>
          </div>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm text-muted">
          {filteredForms.length} formulário{filteredForms.length !== 1 ? 's' : ''}
        </span>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-surface-raised border border-border">
          <Search size={14} className="text-muted" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar..."
            className="bg-transparent text-sm text-slate-100 placeholder:text-muted outline-none w-40" />
        </div>

        <div className="flex items-center gap-1.5">
          <Filter size={14} className="text-muted" />
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)}
            className="rounded-md px-2 py-1.5 bg-surface-raised border border-border text-sm text-slate-100">
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="draft">Inativos</option>
          </select>
        </div>

        {allDomains.length > 1 && (
          <select value={filterDomain} onChange={e => setFilterDomain(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-raised border border-border text-sm text-slate-100">
            <option value="">Todos os domínios</option>
            {allDomains.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        )}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredForms.length === 0 ? (
          <p className="col-span-full text-center text-muted text-sm py-8">Nenhum formulário encontrado.</p>
        ) : (
          filteredForms.map((f: any) => (
            <div key={f.id} className="card p-5 hover:shadow-md transition-shadow group relative">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ClipboardList size={16} className="text-amber-400" />
                  <h3 className="font-semibold text-sm">{f.name}</h3>
                </div>
                <StatusBadge value={f.deleted_at ? 'inactive' : 'active'} />
              </div>

              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 mb-2">
                {f.component_code}
              </span>

              {f.description && (
                <p className="text-xs text-muted mb-3 line-clamp-2">{f.description}</p>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                <div>
                  <span className="text-muted uppercase tracking-wide">Domínio</span>
                  <p className="font-medium mt-0.5">{f.domain}</p>
                </div>
                <div>
                  <span className="text-muted uppercase tracking-wide">Criado em</span>
                  <p className="font-medium mt-0.5">{new Date(f.created_at).toLocaleDateString('pt-BR')}</p>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-border">
                <Link href={`/studio/forms/${f.id}`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-accent/10 border border-accent/30 text-accent-light hover:bg-accent/20 transition-colors">
                  <ExternalLink size={12} /> Editar
                </Link>
                <button onClick={() => { setError(''); setConfirmDelete(f); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 transition-colors">
                  <Trash2 size={12} /> Excluir
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ═══ Create Modal ═══ */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => !creating && setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Novo Formulário</h2>
            {error && <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Nome *</label>
              <input value={formName} onChange={e => { setFormName(e.target.value); setFormCode(toSlug(e.target.value)); }}
                placeholder="Formulário de Aprovação de Acesso"
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Código *</label>
              <input value={formCode} onChange={e => setFormCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="form-aprovacao-acesso"
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Domínio *</label>
              <select value={formDomain} onChange={e => setFormDomain(e.target.value)}
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                <option value="">Selecionar domínio...</option>
                {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Descrição</label>
              <textarea value={formDesc} onChange={e => setFormDesc(e.target.value)} rows={2} placeholder="Formulário para..."
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} disabled={creating}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
              <button onClick={handleCreate} disabled={creating || !formName.trim() || !formCode.trim() || !formDomain}
                className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40">
                {creating ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ AI Generate Modal ═══ */}
      {showAI && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => !aiGenerating && !aiSaving && setShowAI(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-lg space-y-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-violet-400" />
              <h2 className="text-lg font-semibold text-slate-100">Gerar Formulário com IA</h2>
            </div>
            {error && <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}

            {!aiResult ? (
              <>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Domínio *</label>
                  <select value={aiDomain} onChange={e => setAiDomain(e.target.value)}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                    <option value="">Selecionar domínio...</option>
                    {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Descreva o formulário *</label>
                  <textarea value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} rows={4}
                    placeholder="Ex: Formulário para abertura de chamado técnico com campos para tipo de problema, descrição, prioridade, dados do cliente e equipamento afetado..."
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60 resize-none" />
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">LLM Resource *</label>
                  <select value={aiLlm} onChange={e => setAiLlm(e.target.value)}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                    <option value="">Selecione um LLM...</option>
                    {llmResources.map((r: any) => (
                      <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>
                        {r.name || r.resourceKey || r.resource_key}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2 justify-end pt-2">
                  <button onClick={() => setShowAI(false)} disabled={aiGenerating}
                    className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
                  <button onClick={handleAIGenerate} disabled={aiGenerating || !aiDomain || !aiPrompt.trim() || !aiLlm}
                    className="px-5 py-2 rounded-md bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40">
                    {aiGenerating ? (
                      <span className="flex items-center gap-2">
                        <span className="w-3 h-3 border-2 border-white/50 border-t-white rounded-full animate-spin" /> Gerando...
                      </span>
                    ) : 'Gerar'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3">
                  <p className="text-xs text-emerald-300 font-semibold">Formulário gerado com sucesso!</p>
                  <p className="text-[10px] text-muted mt-0.5">Revise o nome e código, depois salve. Você poderá editar os campos no editor visual.</p>
                </div>

                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Nome *</label>
                  <input value={aiName} onChange={e => { setAiName(e.target.value); setAiCode(toSlug(e.target.value)); }}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Código *</label>
                  <input value={aiCode} onChange={e => setAiCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>

                {/* Preview sections */}
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide mb-2 block">Preview dos campos</label>
                  <div className="max-h-48 overflow-y-auto space-y-1 rounded-lg bg-surface-hover p-3 border border-border">
                    {(aiResult.ui_contract_json?.sections || []).map((section: any, si: number) => (
                      <div key={si}>
                        <p className="text-[10px] text-muted uppercase font-bold mb-1">{section.title}</p>
                        {(section.fields || []).map((field: any, fi: number) => (
                          <div key={fi} className="flex items-center gap-2 text-xs py-0.5">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-mono">{field.type || 'text'}</span>
                            <span className="text-slate-200">{field.label}</span>
                            {field.required && <span className="text-rose-400 text-[10px]">*</span>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                {(aiResult.actions || []).length > 0 && (
                  <div>
                    <label className="text-xs text-muted uppercase tracking-wide mb-1 block">Ações sugeridas</label>
                    <div className="flex flex-wrap gap-1.5">
                      {aiResult.actions.map((a: any, i: number) => (
                        <span key={i} className="text-[10px] px-2 py-1 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/30">
                          {a.label} {a.capabilityKey ? `→ ${a.capabilityKey}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-2">
                  <button onClick={() => { setAiResult(null); setError(''); }}
                    className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                    Regenerar
                  </button>
                  <button onClick={handleAISave} disabled={aiSaving || !aiName.trim() || !aiCode.trim()}
                    className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40">
                    {aiSaving ? 'Salvando...' : 'Salvar e Editar'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ═══ Delete Modal ═══ */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => !deleting && setConfirmDelete(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Excluir Formulário</h2>
            <p className="text-sm text-muted">Tem certeza que deseja excluir <strong className="text-white">{confirmDelete.name}</strong>?</p>
            {error && <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setConfirmDelete(null)} disabled={deleting}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
              <button onClick={handleDelete} disabled={deleting}
                className="px-4 py-2 rounded-md bg-rose-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40">
                {deleting ? 'Excluindo...' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
