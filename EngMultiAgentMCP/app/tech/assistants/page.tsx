'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageHeader } from '@/components/page-header';
import { HowItWorksAssistants } from '@/components/how-it-works-content';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface AssistantRow {
  assistant_id: string;
  name: string;
  persona: string | null;
  tone: string;
  response_format: string;
  temperature: number;
  max_tokens: number | null;
  tokens_in: number;
  tokens_out: number;
  interpretation_context: string | null;
  guardrails: string[];
  domain: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

interface AssistantForm {
  name: string;
  persona: string;
  tone: string;
  responseFormat: string;
  temperature: number;
  maxTokens: string;
  tokensIn: number;
  tokensOut: number;
  interpretationContext: string;
  guardrails: string;
  domain: string;
}

const EMPTY_FORM: AssistantForm = {
  name: '',
  persona: '',
  tone: 'Technical',
  responseFormat: 'JSON',
  temperature: 1.0,
  maxTokens: '',
  tokensIn: 0,
  tokensOut: 0,
  interpretationContext: '',
  guardrails: '',
  domain: '',
};

/* ─── Constants ─────────────────────────────────────────────────────────────── */

const TONES = ['Technical', 'Friendly', 'Formal', 'Casual', 'Empathetic', 'Assertive', 'Analytical'];
const FORMATS = ['JSON', 'Text', 'Markdown', 'HTML', 'XML'];

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-amber-500/20 text-amber-300',
  ACTIVE: 'bg-emerald-500/20 text-emerald-300',
  INACTIVE: 'bg-slate-500/20 text-slate-400',
};

const PROXY = '/api/proxy';
const INPUT_CLS = 'w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 placeholder:text-slate-500 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm';
const SELECT_CLS = 'w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm';
const LABEL_CLS = 'text-slate-300 text-xs font-semibold mb-1 block';

/* ─── API helpers ───────────────────────────────────────────────────────────── */

async function fetchAssistants(): Promise<AssistantRow[]> {
  const res = await fetch(`${PROXY}/context/api/assistants`);
  if (!res.ok) return [];
  return res.json();
}

async function createAssistant(body: Record<string, unknown>) {
  const res = await fetch(`${PROXY}/context/api/assistants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to create');
  return data;
}

async function updateAssistant(id: string, body: Record<string, unknown>) {
  const res = await fetch(`${PROXY}/context/api/assistants/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update');
  return data;
}

async function deleteAssistant(id: string) {
  const res = await fetch(`${PROXY}/context/api/assistants/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete');
}

/* ─── Form Component ────────────────────────────────────────────────────────── */

function AssistantFormPanel({
  form,
  setForm,
  onSubmit,
  onCancel,
  loading,
  error,
  title,
  submitLabel,
  domainOptions,
}: {
  form: AssistantForm;
  setForm: (fn: (prev: AssistantForm) => AssistantForm) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  loading: boolean;
  error: string | null;
  title: string;
  submitLabel: string;
  domainOptions?: string[];
}) {
  return (
    <div className="card p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-slate-100 text-sm font-semibold">{title}</h3>
        {onCancel && (
          <button onClick={onCancel} className="text-muted text-xs hover:text-slate-200">Cancelar</button>
        )}
      </div>

      {/* Row 1: Name + Domain */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLS}>Nome</label>
          <input value={form.name} onChange={(e) => setForm(s => ({ ...s, name: e.target.value }))} placeholder="Nome do Assistant" className={INPUT_CLS} />
        </div>
        <div>
          <label className={LABEL_CLS}>Domínio</label>
          <select value={form.domain} onChange={(e) => setForm(s => ({ ...s, domain: e.target.value }))} className={SELECT_CLS}>
            <option value="">Selecione...</option>
            {(domainOptions || []).map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>

      {/* Row 2: Persona + Tone */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLS}>Persona</label>
          <input value={form.persona} onChange={(e) => setForm(s => ({ ...s, persona: e.target.value }))} placeholder="Característica/Definição da Persona" className={INPUT_CLS} />
        </div>
        <div>
          <label className={LABEL_CLS}>Tom</label>
          <select value={form.tone} onChange={(e) => setForm(s => ({ ...s, tone: e.target.value }))} className={SELECT_CLS}>
            {TONES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {/* Row 3: Format + Temperature */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLS}>Formato de resposta</label>
          <select value={form.responseFormat} onChange={(e) => setForm(s => ({ ...s, responseFormat: e.target.value }))} className={SELECT_CLS}>
            {FORMATS.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Temperatura: {form.temperature.toFixed(1)}</label>
          <input
            type="range"
            min="0"
            max="2"
            step="0.1"
            value={form.temperature}
            onChange={(e) => setForm(s => ({ ...s, temperature: parseFloat(e.target.value) }))}
            className="w-full accent-accent mt-1"
          />
          <p className="text-muted text-[10px] mt-1">Valores mais baixos (0.0-0.5) são mais determinísticos, valores mais altos (1.0-2.0) são mais criativos.</p>
        </div>
      </div>

      {/* Row 4: Max Tokens */}
      <div>
        <label className={LABEL_CLS}>Máximo de Tokens (opcional)</label>
        <input
          type="number"
          value={form.maxTokens}
          onChange={(e) => setForm(s => ({ ...s, maxTokens: e.target.value }))}
          placeholder="Token limit for the response. Leave empty to use the model default."
          className={INPUT_CLS}
        />
      </div>

      {/* Row 5: Token Usage */}
      <div className="rounded-md border border-slate-600/40 bg-surface-hover p-4 space-y-3">
        <h4 className="text-slate-300 text-xs font-semibold">Uso de Tokens</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLS}>Tokens de Entrada (Envio)</label>
            <input
              type="number"
              value={form.tokensIn}
              onChange={(e) => setForm(s => ({ ...s, tokensIn: parseInt(e.target.value) || 0 }))}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Tokens de Saída (Recebimento)</label>
            <input
              type="number"
              value={form.tokensOut}
              onChange={(e) => setForm(s => ({ ...s, tokensOut: parseInt(e.target.value) || 0 }))}
              className={INPUT_CLS}
            />
          </div>
        </div>
        <p className="text-muted text-[10px]">Contador de tokens acumulados para monitoramento de uso e custos.</p>
      </div>

      {/* Row 6: Interpretation Context */}
      <div>
        <label className={LABEL_CLS}>Contexto de interpretação</label>
        <textarea
          value={form.interpretationContext}
          onChange={(e) => setForm(s => ({ ...s, interpretationContext: e.target.value }))}
          rows={4}
          placeholder="Descreva o contexto de interpretação do assistant..."
          className={`${INPUT_CLS} resize-none`}
        />
      </div>

      {/* Row 7: Guardrails */}
      <div>
        <label className={LABEL_CLS}>Guardrails (um por linha)</label>
        <textarea
          value={form.guardrails}
          onChange={(e) => setForm(s => ({ ...s, guardrails: e.target.value }))}
          rows={4}
          placeholder={"Não gerar código ou respostas que violem padrões de segurança web (Ex: OWASP Top 10).\nNão fornecer justificativas para bugs ou código não funcional."}
          className={`${INPUT_CLS} resize-none`}
        />
      </div>

      {error && <p className="text-rose-300 text-xs">{error}</p>}

      <button
        onClick={onSubmit}
        disabled={loading || !form.name.trim()}
        className="px-5 py-2.5 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
      >
        {loading ? 'Salvando...' : submitLabel}
      </button>
    </div>
  );
}

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function AssistantsPage() {
  const [assistants, setAssistants] = useState<AssistantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState<AssistantForm>(EMPTY_FORM);
  const [editForm, setEditForm] = useState<AssistantForm>(EMPTY_FORM);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // AI Generate state
  const [showGenerate, setShowGenerate] = useState(false);
  const [genDomain, setGenDomain] = useState('');
  const [genProducts, setGenProducts] = useState<string[]>([]);
  const [genLlm, setGenLlm] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [domains, setDomains] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [llmResources, setLlmResources] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await fetchAssistants();
    setAssistants(data);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => setDomains((d.items || []).filter((dom: any) => dom.is_active !== false).map((dom: any) => dom.name)))
      .catch(() => {});
    fetch(`${PROXY}/journey/api/products`)
      .then(r => r.json())
      .then(d => setProducts(d.items || d || []))
      .catch(() => {});
    fetch(`${PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`)
      .then(r => r.json())
      .then(d => setLlmResources(d.items || []))
      .catch(() => {});
  }, []);

  const formToPayload = (form: AssistantForm) => ({
    name: form.name,
    persona: form.persona || null,
    tone: form.tone,
    responseFormat: form.responseFormat,
    temperature: form.temperature,
    maxTokens: form.maxTokens ? parseInt(form.maxTokens) : null,
    tokensIn: form.tokensIn,
    tokensOut: form.tokensOut,
    interpretationContext: form.interpretationContext || null,
    guardrails: form.guardrails ? form.guardrails.split('\n').map(l => l.trim()).filter(Boolean) : [],
    domain: form.domain || null,
  });

  const handleCreate = async () => {
    setFormLoading(true);
    setFormError(null);
    try {
      await createAssistant(formToPayload(createForm));
      setCreateForm(EMPTY_FORM);
      setShowCreate(false);
      loadData();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdate = async () => {
    if (!editingId) return;
    setFormLoading(true);
    setFormError(null);
    try {
      await updateAssistant(editingId, formToPayload(editForm));
      setEditingId(null);
      loadData();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteAssistant(id);
    loadData();
  };

  const startEdit = (a: AssistantRow) => {
    setEditingId(a.assistant_id);
    setShowCreate(false);
    setEditForm({
      name: a.name,
      persona: a.persona || '',
      tone: a.tone,
      responseFormat: a.response_format,
      temperature: Number(a.temperature),
      maxTokens: a.max_tokens ? String(a.max_tokens) : '',
      tokensIn: a.tokens_in,
      tokensOut: a.tokens_out,
      interpretationContext: a.interpretation_context || '',
      guardrails: (a.guardrails || []).join('\n'),
      domain: a.domain || '',
    });
    setFormError(null);
  };

  const handleStatusChange = async (id: string, status: string) => {
    await updateAssistant(id, { status });
    loadData();
  };

  const handleGenerate = async () => {
    if (!genDomain || !genProducts.length || !genLlm) return;
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch(`${PROXY}/context/api/assistants/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: genDomain, products: genProducts, llmResourceKey: genLlm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to generate');

      // Fill the create form with AI-generated data
      setCreateForm({
        name: data.name || '',
        persona: data.persona || '',
        tone: data.tone || 'Technical',
        responseFormat: data.responseFormat || 'JSON',
        temperature: data.temperature ?? 0.7,
        maxTokens: '',
        tokensIn: 0,
        tokensOut: 0,
        interpretationContext: data.interpretationContext || '',
        guardrails: Array.isArray(data.guardrails) ? data.guardrails.join('\n') : '',
        domain: genDomain,
      });

      setShowGenerate(false);
      setShowCreate(true);
      setEditingId(null);
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const toggleGenProduct = (pk: string) => {
    setGenProducts(prev => prev.includes(pk) ? prev.filter(p => p !== pk) : [...prev, pk]);
  };

  return (
    <div className="space-y-6 min-w-0 overflow-hidden">
      <PageHeader
        title="Assistants"
        description="Cadastro de AI Assistants — cada assistant pode ser associado a uma Jornada."
        actions={<HowItWorksAssistants />}
      />

      {/* Stats */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Total:</span>{' '}
          <span className="text-slate-200 font-semibold">{assistants.length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Active:</span>{' '}
          <span className="text-emerald-300 font-semibold">{assistants.filter(a => a.status === 'ACTIVE').length}</span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => { setShowGenerate(true); setGenDomain(''); setGenProducts([]); setGenLlm(''); setGenError(null); }}
            className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Gerar por IA
          </button>
          <button
            onClick={() => { setShowCreate(v => !v); setEditingId(null); setFormError(null); setCreateForm(EMPTY_FORM); }}
            className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {showCreate ? 'Fechar' : 'Novo Assistant'}
          </button>
        </div>
      </div>

      {/* AI Generate Modal */}
      {showGenerate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowGenerate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-lg space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center text-white text-sm font-bold">AI</div>
              <h2 className="text-lg font-semibold text-slate-100">Gerar Assistant por IA</h2>
            </div>
            <p className="text-xs text-muted">Selecione o domínio, os produtos e o LLM para gerar automaticamente a configuração do assistant.</p>

            {genError && <p className="text-rose-400 text-xs">{genError}</p>}

            <div className="space-y-3">
              <div>
                <label className={LABEL_CLS}>Domínio</label>
                <select value={genDomain} onChange={(e) => { setGenDomain(e.target.value); setGenProducts([]); }}
                  className={SELECT_CLS}>
                  <option value="">Selecione o domínio...</option>
                  {domains.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              <div>
                <label className={LABEL_CLS}>Produtos (selecione um ou mais)</label>
                <div className="max-h-40 overflow-y-auto rounded-md border border-slate-600/40 bg-surface-hover p-2 space-y-1">
                  {(genDomain ? products.filter((p: any) => p.domain === genDomain) : products).map((p: any) => (
                    <label key={p.product_key} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-surface-raised/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={genProducts.includes(p.product_key)}
                        onChange={() => toggleGenProduct(p.product_key)}
                        className="accent-accent"
                      />
                      <span className="text-sm text-slate-200">{p.name}</span>
                      <span className="text-xs text-muted ml-auto">{p.product_key}</span>
                    </label>
                  ))}
                  {/* Manual product input */}
                  <div className="flex items-center gap-2 px-2 py-1.5">
                    <input
                      type="text"
                      placeholder="Adicionar produto manualmente..."
                      className="flex-1 rounded px-2 py-1 bg-surface text-slate-200 border border-slate-600/40 text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const val = (e.target as HTMLInputElement).value.trim();
                          if (val && !genProducts.includes(val)) {
                            toggleGenProduct(val);
                            (e.target as HTMLInputElement).value = '';
                          }
                        }
                      }}
                    />
                  </div>
                </div>
                {genProducts.length > 0 && (
                  <p className="text-xs text-accent-light mt-1">{genProducts.length} produto(s) selecionado(s)</p>
                )}
              </div>

              <div>
                <label className={LABEL_CLS}>LLM Resource</label>
                <select value={genLlm} onChange={(e) => setGenLlm(e.target.value)}
                  className={SELECT_CLS}>
                  <option value="">Selecione o LLM...</option>
                  {llmResources.map((r: any) => (
                    <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>{r.name || r.display_name || r.resourceKey || r.resource_key}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowGenerate(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleGenerate} disabled={generating || !genDomain || !genProducts.length || !genLlm}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {generating ? 'Gerando...' : 'Gerar Assistant'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Form */}
      {showCreate && (
        <AssistantFormPanel
          form={createForm}
          setForm={setCreateForm}
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
          loading={formLoading}
          error={formError}
          title="Criar Novo Assistant"
          submitLabel="Criar"
          domainOptions={domains}
        />
      )}

      {/* Edit Form */}
      {editingId && (
        <AssistantFormPanel
          form={editForm}
          setForm={setEditForm}
          onSubmit={handleUpdate}
          onCancel={() => setEditingId(null)}
          loading={formLoading}
          error={formError}
          title={`Editar Assistant`}
          submitLabel="Salvar"
          domainOptions={domains}
        />
      )}

      {/* List */}
      {loading ? (
        <div className="card p-8 text-center text-muted text-sm">Carregando assistants...</div>
      ) : assistants.length === 0 ? (
        <div className="card p-8 text-center text-muted text-sm">Nenhum assistant cadastrado.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assistants.map((a) => {
            const isExpanded = expandedId === a.assistant_id;
            return (
              <div key={a.assistant_id} className="card p-4 flex flex-col group hover:border-accent/40 transition-all">
                {/* Header: Icon + Name + Status */}
                <div className="flex items-start gap-3 mb-2">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600/20 to-cyan-500/20 border border-violet-500/20 flex items-center justify-center shrink-0">
                    <span className="text-violet-400 text-sm font-bold">AI</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-slate-100 truncate">{a.name}</h3>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${STATUS_COLORS[a.status]}`}>{a.status}</span>
                      {a.domain && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 font-medium">{a.domain}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Persona */}
                {a.persona && (
                  <p className="text-xs text-muted line-clamp-2 mb-3">{a.persona}</p>
                )}

                {/* Info Grid */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] mb-3">
                  <div>
                    <span className="text-slate-500">Tom</span>
                    <p className="text-slate-300">{a.tone}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Formato</span>
                    <p className="text-slate-300 font-mono">{a.response_format}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Temperatura</span>
                    <p className="text-slate-300">{Number(a.temperature).toFixed(1)}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Max Tokens</span>
                    <p className="text-slate-300">{a.max_tokens ?? 'Default'}</p>
                  </div>
                </div>

                {/* Token Usage */}
                <div className="rounded-md border border-slate-600/40 bg-surface-hover px-3 py-2 mb-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Tokens In: <span className="text-cyan-300 font-semibold">{a.tokens_in.toLocaleString()}</span></span>
                    <span className="text-slate-400">Out: <span className="text-emerald-300 font-semibold">{a.tokens_out.toLocaleString()}</span></span>
                  </div>
                </div>

                {/* Expandable details */}
                {isExpanded && (
                  <div className="space-y-3 mb-3">
                    {a.interpretation_context && (
                      <div>
                        <h4 className="text-slate-500 text-[10px] font-semibold uppercase tracking-wide mb-1">Contexto</h4>
                        <pre className="text-[11px] text-slate-300 bg-surface-hover rounded p-2 border border-slate-600/40 whitespace-pre-wrap max-h-32 overflow-y-auto">
                          {a.interpretation_context}
                        </pre>
                      </div>
                    )}
                    {a.guardrails && a.guardrails.length > 0 && (
                      <div>
                        <h4 className="text-slate-500 text-[10px] font-semibold uppercase tracking-wide mb-1">Guardrails</h4>
                        <ul className="space-y-0.5">
                          {a.guardrails.map((g, i) => (
                            <li key={i} className="text-[11px] text-slate-300 flex items-start gap-1.5">
                              <span className="text-muted mt-0.5">•</span>
                              <span className="line-clamp-2">{g}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Footer: Expand + Actions */}
                <div className="mt-auto pt-3 border-t border-border flex items-center justify-between">
                  <button
                    onClick={() => setExpandedId(isExpanded ? null : a.assistant_id)}
                    className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {isExpanded ? 'Menos detalhes' : 'Mais detalhes'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => startEdit(a)}
                      className="px-2.5 py-1 rounded-md text-[11px] text-slate-400 hover:text-accent hover:bg-accent/10 border border-transparent hover:border-accent/30 transition-colors"
                    >
                      Editar
                    </button>
                    {a.status === 'DRAFT' && (
                      <button onClick={() => handleStatusChange(a.assistant_id, 'ACTIVE')}
                        className="px-2.5 py-1 rounded-md text-[11px] text-emerald-400 hover:bg-emerald-500/10 border border-transparent hover:border-emerald-500/30 transition-colors">
                        Ativar
                      </button>
                    )}
                    {a.status === 'ACTIVE' && (
                      <button onClick={() => handleStatusChange(a.assistant_id, 'INACTIVE')}
                        className="px-2.5 py-1 rounded-md text-[11px] text-amber-400 hover:bg-amber-500/10 border border-transparent hover:border-amber-500/30 transition-colors">
                        Desativar
                      </button>
                    )}
                    <button onClick={() => handleDelete(a.assistant_id)}
                      className="px-2.5 py-1 rounded-md text-[11px] text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-colors">
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
