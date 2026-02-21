'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageHeader } from '@/components/page-header';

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
}: {
  form: AssistantForm;
  setForm: (fn: (prev: AssistantForm) => AssistantForm) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  loading: boolean;
  error: string | null;
  title: string;
  submitLabel: string;
}) {
  return (
    <div className="card p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-slate-100 text-sm font-semibold">{title}</h3>
        {onCancel && (
          <button onClick={onCancel} className="text-muted text-xs hover:text-slate-200">Cancelar</button>
        )}
      </div>

      {/* Row 1: Name */}
      <div>
        <label className={LABEL_CLS}>Nome</label>
        <input value={form.name} onChange={(e) => setForm(s => ({ ...s, name: e.target.value }))} placeholder="Nome do Assistant" className={INPUT_CLS} />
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

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await fetchAssistants();
    setAssistants(data);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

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
    });
    setFormError(null);
  };

  const handleStatusChange = async (id: string, status: string) => {
    await updateAssistant(id, { status });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assistants"
        description="Cadastro de AI Assistants — cada assistant pode ser associado a uma Jornada."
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
        <button
          onClick={() => { setShowCreate(v => !v); setEditingId(null); setFormError(null); setCreateForm(EMPTY_FORM); }}
          className="ml-auto px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          {showCreate ? 'Fechar' : 'Novo Assistant'}
        </button>
      </div>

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
        />
      )}

      {/* List */}
      {loading ? (
        <div className="card p-8 text-center text-muted text-sm">Carregando assistants...</div>
      ) : assistants.length === 0 ? (
        <div className="card p-8 text-center text-muted text-sm">Nenhum assistant cadastrado.</div>
      ) : (
        <div className="space-y-3">
          {assistants.map((a) => {
            const isExpanded = expandedId === a.assistant_id;
            return (
              <div key={a.assistant_id} className="card overflow-hidden p-0">
                <button
                  onClick={() => setExpandedId(isExpanded ? null : a.assistant_id)}
                  className="w-full text-left px-5 py-4 flex items-start justify-between gap-4 hover:bg-surface-raised/40 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-slate-100 text-sm font-semibold">{a.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_COLORS[a.status]}`}>{a.status}</span>
                      <span className="text-muted text-xs">{a.tone}</span>
                      <span className="text-muted text-xs font-mono">{a.response_format}</span>
                      <span className="text-muted text-xs">T={Number(a.temperature).toFixed(1)}</span>
                    </div>
                    {a.persona && <p className="text-muted text-xs mt-1 truncate">{a.persona}</p>}
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <div className="text-right text-[10px] text-muted">
                      <div>In: {a.tokens_in.toLocaleString()}</div>
                      <div>Out: {a.tokens_out.toLocaleString()}</div>
                    </div>
                    <span className={`text-muted text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`}>›</span>
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-border px-5 py-4 space-y-4">
                    {a.persona && (
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Persona</h4>
                        <p className="text-slate-300 text-xs">{a.persona}</p>
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-4">
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Tom</h4>
                        <p className="text-slate-200 text-xs">{a.tone}</p>
                      </div>
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Formato</h4>
                        <p className="text-slate-200 text-xs">{a.response_format}</p>
                      </div>
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Temperatura</h4>
                        <p className="text-slate-200 text-xs">{Number(a.temperature).toFixed(1)}</p>
                      </div>
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Max Tokens</h4>
                        <p className="text-slate-200 text-xs">{a.max_tokens ?? 'Model default'}</p>
                      </div>
                    </div>

                    <div className="rounded-md border border-slate-600/40 bg-surface-hover p-3">
                      <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Uso de Tokens</h4>
                      <div className="flex items-center gap-6 text-xs">
                        <span className="text-slate-300">Entrada: <span className="text-cyan-300 font-semibold">{a.tokens_in.toLocaleString()}</span></span>
                        <span className="text-slate-300">Saída: <span className="text-emerald-300 font-semibold">{a.tokens_out.toLocaleString()}</span></span>
                      </div>
                    </div>

                    {a.interpretation_context && (
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Contexto de Interpretação</h4>
                        <pre className="text-xs text-slate-200 bg-surface-hover rounded p-3 border border-slate-600/40 whitespace-pre-wrap max-h-40 overflow-y-auto">
                          {a.interpretation_context}
                        </pre>
                      </div>
                    )}

                    {a.guardrails && a.guardrails.length > 0 && (
                      <div>
                        <h4 className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide mb-1">Guardrails</h4>
                        <ul className="space-y-1">
                          {a.guardrails.map((g, i) => (
                            <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                              <span className="text-muted mt-0.5">•</span>
                              <span>{g}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-2 border-t border-border">
                      <button
                        onClick={() => startEdit(a)}
                        className="px-3 py-1.5 rounded text-xs font-semibold bg-slate-500/20 text-slate-300 hover:bg-slate-500/30 transition-colors"
                      >
                        Editar
                      </button>
                      {a.status === 'DRAFT' && (
                        <button onClick={() => handleStatusChange(a.assistant_id, 'ACTIVE')} className="px-3 py-1.5 rounded text-xs font-semibold bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 transition-colors">
                          Ativar
                        </button>
                      )}
                      {a.status === 'ACTIVE' && (
                        <button onClick={() => handleStatusChange(a.assistant_id, 'INACTIVE')} className="px-3 py-1.5 rounded text-xs font-semibold bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 transition-colors">
                          Desativar
                        </button>
                      )}
                      <button onClick={() => handleDelete(a.assistant_id)} className="px-3 py-1.5 rounded text-xs font-semibold bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 transition-colors">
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
  );
}
