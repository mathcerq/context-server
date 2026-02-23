'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const PROXY = '/api/proxy';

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
  updated_at?: string;
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  POST: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  PUT: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  PATCH: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  DELETE: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
};

async function fetchTool(toolId: string): Promise<ToolRow | null> {
  const res = await fetch(`${PROXY}/context/api/tools`);
  if (!res.ok) return null;
  const tools: ToolRow[] = await res.json();
  return tools.find(t => t.tool_id === toolId) || null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-5 space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="text-muted text-xs uppercase tracking-wide block mb-1">{label}</span>
      <div className="text-slate-100 text-sm">{children}</div>
    </div>
  );
}

export default function ToolDetailPage({ params }: { params: { toolId: string } }) {
  const query = useQuery({
    queryKey: ['toolDetail', params.toolId],
    queryFn: () => fetchTool(params.toolId),
  });
  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    display_name: '',
    description: '',
    api_service: '',
    api_method: '',
    api_path: '',
    output_description: '',
  });

  const startEditing = () => {
    const t = query.data;
    if (!t) return;
    setEditForm({
      display_name: t.display_name || '',
      description: t.description || '',
      api_service: t.api_service || '',
      api_method: t.api_method || '',
      api_path: t.api_path || '',
      output_description: t.output_description || '',
    });
    setEditing(true);
  };

  const saveEdit = async () => {
    setUpdating(true);
    try {
      await fetch(`${PROXY}/context/api/tools/${params.toolId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      setEditing(false);
      query.refetch();
    } finally {
      setUpdating(false);
    }
  };

  const handleStatusChange = async (status: string) => {
    setUpdating(true);
    try {
      await fetch(`${PROXY}/context/api/tools/${params.toolId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      query.refetch();
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Tem certeza que deseja excluir esta tool?')) return;
    await fetch(`${PROXY}/context/api/tools/${params.toolId}`, { method: 'DELETE' });
    window.location.href = '/tech/tools';
  };

  if (query.isLoading) return <div className="card p-6 text-muted text-sm">Carregando tool...</div>;
  if (query.isError || !query.data) {
    return (
      <section className="space-y-5">
        <Link href="/tech/tools" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Tools</Link>
        <div className="card p-6 border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">Tool não encontrada.</div>
      </section>
    );
  }

  const tool = query.data;
  const methodColor = METHOD_COLORS[tool.api_method] ?? 'bg-slate-500/20 text-slate-300 border-slate-500/30';
  const inputClass = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent/60';

  return (
    <section className="space-y-5">
      <Link href="/tech/tools" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Tools</Link>
      <PageHeader title="Tool Detail" description={tool.name} />

      {/* ── Basic Information ─────────────────────────────────────── */}
      <Section title="Informações Básicas">
        {editing ? (
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Display Name</label>
              <input className={inputClass} value={editForm.display_name} onChange={e => setEditForm(f => ({ ...f, display_name: e.target.value }))} />
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Description</label>
              <textarea className={inputClass + ' resize-none'} rows={3} value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
        ) : (
          <>
            {/* Tool Code - prominent */}
            <div className="flex items-center gap-3">
              <span className="text-muted text-xs uppercase tracking-wide">Tool Code:</span>
              <span className="font-mono text-sm font-semibold text-cyan-400 bg-cyan-500/10 px-3 py-1 rounded-lg">{tool.name}</span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <Field label="Display Name">
                <p className="font-medium">{tool.display_name || '-'}</p>
              </Field>
              <Field label="Categoria">
                <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-300">
                  {tool.api_service || '-'}
                </span>
              </Field>
              <div className="col-span-2">
                <Field label="Descrição">
                  <p className="text-slate-300 leading-relaxed">{tool.description || '-'}</p>
                </Field>
              </div>
              <Field label="Visibilidade (Roles)">
                {tool.required_roles && tool.required_roles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tool.required_roles.map(r => (
                      <span key={r} className="rounded-md bg-slate-500/20 px-2 py-0.5 text-xs font-medium text-slate-300">{r}</span>
                    ))}
                  </div>
                ) : (
                  <span className="text-emerald-400 text-xs font-medium">Público (sem restrição)</span>
                )}
              </Field>
              <Field label="Status">
                <StatusBadge value={tool.status} />
              </Field>
            </div>
          </>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-3 border-t border-border">
          {editing ? (
            <>
              <button onClick={() => setEditing(false)} disabled={updating} className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors">
                Cancelar
              </button>
              <button onClick={saveEdit} disabled={updating} className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 disabled:opacity-40 transition-colors">
                Salvar
              </button>
            </>
          ) : (
            <>
              <button onClick={startEditing} disabled={updating} className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors">
                Editar
              </button>
              {tool.status === 'DRAFT' && (
                <button onClick={() => handleStatusChange('ACTIVE')} disabled={updating} className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-40 transition-colors">
                  Ativar
                </button>
              )}
              {tool.status === 'ACTIVE' && (
                <button onClick={() => handleStatusChange('DEPRECATED')} disabled={updating} className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 disabled:opacity-40 transition-colors">
                  Deprecar
                </button>
              )}
              {tool.status !== 'DRAFT' && (
                <button onClick={() => handleStatusChange('DRAFT')} disabled={updating} className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors">
                  Voltar p/ Draft
                </button>
              )}
              <button onClick={handleDelete} className="ml-auto px-3 py-1.5 rounded-md bg-rose-500/20 text-rose-300 text-xs font-semibold hover:bg-rose-500/30 transition-colors">
                Excluir
              </button>
            </>
          )}
        </div>
      </Section>

      {/* ── API Binding ───────────────────────────────────────────── */}
      <Section title="API Binding">
        {editing ? (
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Service</label>
              <input className={inputClass} value={editForm.api_service} onChange={e => setEditForm(f => ({ ...f, api_service: e.target.value }))} />
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Method</label>
              <select className={inputClass} value={editForm.api_method} onChange={e => setEditForm(f => ({ ...f, api_method: e.target.value }))}>
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Path</label>
              <input className={inputClass} value={editForm.api_path} onChange={e => setEditForm(f => ({ ...f, api_path: e.target.value }))} />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`px-2.5 py-1 rounded-md text-xs font-bold font-mono border ${methodColor}`}>
              {tool.api_method}
            </span>
            <span className="text-slate-200 font-mono text-sm">{tool.api_path}</span>
            <span className="text-muted text-xs">via</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-300">
              {tool.api_service}
            </span>
          </div>
        )}
      </Section>

      {/* ── Input Schema ──────────────────────────────────────────── */}
      {tool.input_schema && Object.keys(tool.input_schema).length > 0 && (
        <Section title="Input Schema">
          <pre className="text-xs text-slate-200 bg-surface-hover rounded-lg p-4 border border-slate-600/40 overflow-x-auto max-h-72 overflow-y-auto">
            {JSON.stringify(tool.input_schema, null, 2)}
          </pre>
        </Section>
      )}

      {/* ── Output ────────────────────────────────────────────────── */}
      <Section title="Output">
        {editing ? (
          <div>
            <label className="text-muted text-xs uppercase tracking-wide block mb-1">Output Description</label>
            <textarea className={inputClass + ' resize-none'} rows={3} value={editForm.output_description} onChange={e => setEditForm(f => ({ ...f, output_description: e.target.value }))} />
          </div>
        ) : (
          <p className="text-slate-300 text-sm leading-relaxed">{tool.output_description || 'Sem descrição de output.'}</p>
        )}
      </Section>

      {/* ── Metadata ──────────────────────────────────────────────── */}
      <Section title="Metadata">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <Field label="Criado em">
            <p className="font-mono text-xs text-slate-300">
              {tool.created_at ? new Date(tool.created_at).toLocaleString('pt-BR') : '-'}
            </p>
          </Field>
          <Field label="Atualizado em">
            <p className="font-mono text-xs text-slate-300">
              {tool.updated_at ? new Date(tool.updated_at).toLocaleString('pt-BR') : '-'}
            </p>
          </Field>
          <Field label="Gerado por">
            {tool.generated_by ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/10 px-2 py-0.5 text-xs font-medium text-indigo-300">
                {tool.generated_by}
              </span>
            ) : (
              <span className="text-muted text-xs">Manual</span>
            )}
          </Field>
          <Field label="Tool ID">
            <p className="font-mono text-[10px] text-slate-500">{tool.tool_id}</p>
          </Field>
        </div>
      </Section>
    </section>
  );
}
