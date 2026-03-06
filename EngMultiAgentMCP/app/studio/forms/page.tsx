'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponents, createUIComponent, createUIComponentVersion, deleteUIComponent } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { ClipboardList, Plus, Trash2, ExternalLink } from 'lucide-react';

async function fetchForms() {
  const data = await fetchUIComponents({ category: 'FORM' });
  return data.items || [];
}

export default function FormsListPage() {
  const query = useQuery({ queryKey: ['forms-list'], queryFn: fetchForms });
  const [showCreate, setShowCreate] = useState(false);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formDomain, setFormDomain] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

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
      // Auto-create first draft version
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

  const forms = query.data || [];

  if (query.isLoading) return <div className="card p-6">Carregando formulários...</div>;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Formulários"
        description="Crie e edite formulários visuais vinculados a capabilities"
        actions={
          <button onClick={() => { setError(''); setShowCreate(true); }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold transition-all shadow-lg">
            <Plus size={16} /> Novo Formulário
          </button>
        }
      />

      <div className="flex items-center gap-3">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm text-muted">
          {forms.length} formulário{forms.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {forms.length === 0 ? (
          <p className="col-span-full text-center text-muted text-sm py-8">Nenhum formulário criado. Crie o primeiro!</p>
        ) : (
          forms.map((f: any) => (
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

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => !creating && setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Novo Formulário</h2>
            {error && <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Nome *</label>
              <input value={formName} onChange={e => setFormName(e.target.value)} placeholder="Formulário de Aprovação de Acesso"
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Código *</label>
              <input value={formCode} onChange={e => setFormCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="form-aprovacao-acesso"
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Domínio *</label>
              <input value={formDomain} onChange={e => setFormDomain(e.target.value)} placeholder="telecom"
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Descrição</label>
              <textarea value={formDesc} onChange={e => setFormDesc(e.target.value)} rows={2} placeholder="Formulário para..."
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} disabled={creating}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
              <button onClick={handleCreate} disabled={creating || !formName.trim() || !formCode.trim() || !formDomain.trim()}
                className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40">
                {creating ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Modal */}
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
