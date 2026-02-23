'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapability } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const PROXY = '/api/proxy';

export default function CapabilityDetailPage({ params }: { params: { capabilityKey: string } }) {
  const query = useQuery({ queryKey: ['capabilityDetail', params.capabilityKey], queryFn: () => fetchCapability(params.capabilityKey) });
  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ display_name: '', description: '', domain: '', owner_team: '' });
  const [domains, setDomains] = useState<{ name: string; label: string }[]>([]);

  useEffect(() => {
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => {
        const items = d.items || [];
        setDomains(items.map((i: any) => ({ name: i.name?.toLowerCase() || i.name, label: i.label || i.name })));
      })
      .catch(() => {});
  }, []);

  const updateCapabilityStatus = async (status: string) => {
    setUpdating(true);
    try {
      await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        body: JSON.stringify({ status }),
      });
      query.refetch();
    } finally {
      setUpdating(false);
    }
  };

  const startEditing = () => {
    const cap = query.data?.capability;
    setEditForm({
      display_name: cap?.display_name || '',
      description: cap?.description || '',
      domain: cap?.domain || '',
      owner_team: cap?.owner_team || '',
    });
    setEditing(true);
  };

  const saveEdit = async () => {
    setUpdating(true);
    try {
      await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        body: JSON.stringify(editForm),
      });
      setEditing(false);
      query.refetch();
    } finally {
      setUpdating(false);
    }
  };

  const publishVersion = async (version: string) => {
    setUpdating(true);
    try {
      await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(version)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
      });
      query.refetch();
    } finally {
      setUpdating(false);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capability...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capability detail.</div>;

  const capability = query.data?.capability;
  const versions = query.data?.versions || [];
  const currentStatus = capability?.status || 'DRAFT';

  const inputClass = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent/60';

  return (
    <section className="space-y-5">
      <Link href="/tech/capabilities" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Capabilities</Link>
      <PageHeader title="Capability Detail" description={capability?.capability_key} />

      {/* Capability info */}
      <div className="card p-5 space-y-4">
        {editing ? (
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Name</label>
              <input className={inputClass} value={editForm.display_name} onChange={e => setEditForm(f => ({ ...f, display_name: e.target.value }))} />
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Domain</label>
              <select
                className={inputClass}
                value={editForm.domain}
                onChange={e => setEditForm(f => ({ ...f, domain: e.target.value }))}
              >
                <option value="">Selecione um domínio</option>
                {domains.map(d => (
                  <option key={d.name} value={d.name}>{d.label}</option>
                ))}
                {editForm.domain && !domains.some(d => d.name === editForm.domain) && (
                  <option value={editForm.domain}>{editForm.domain}</option>
                )}
              </select>
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Owner</label>
              <input className={inputClass} value={editForm.owner_team} onChange={e => setEditForm(f => ({ ...f, owner_team: e.target.value }))} />
            </div>
            <div>
              <label className="text-muted text-xs uppercase tracking-wide block mb-1">Description</label>
              <textarea className={inputClass + ' resize-none'} rows={3} value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-muted text-xs uppercase tracking-wide">Code:</span>
              <span className="font-mono text-sm font-semibold text-cyan-400 bg-cyan-500/10 px-3 py-1 rounded-lg">{capability?.capability_key}</span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Name</span>
                <p className="text-slate-100 font-medium mt-1">{capability?.display_name}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Domain</span>
                <p className="text-slate-100 font-medium mt-1">{capability?.domain || '-'}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Owner</span>
                <p className="text-slate-100 font-medium mt-1">{capability?.owner_team}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Description</span>
                <p className="text-slate-300 text-xs mt-1">{capability?.description || '-'}</p>
              </div>
            </div>
          </div>
        )}

        {/* Status + actions */}
        <div className="flex items-center gap-3 pt-3 border-t border-border">
          <span className="text-muted text-xs uppercase tracking-wide">Status:</span>
          <StatusBadge value={currentStatus} />
          <div className="ml-auto flex items-center gap-2">
            {editing ? (
              <>
                <button
                  onClick={() => setEditing(false)}
                  disabled={updating}
                  className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={saveEdit}
                  disabled={updating}
                  className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 disabled:opacity-40 transition-colors"
                >
                  Salvar
                </button>
              </>
            ) : (
              <>
                {currentStatus === 'DRAFT' && (
                  <>
                    <button
                      onClick={startEditing}
                      disabled={updating}
                      className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => updateCapabilityStatus('ACTIVE')}
                      disabled={updating}
                      className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                    >
                      Ativar
                    </button>
                  </>
                )}
                {currentStatus === 'ACTIVE' && (
                  <button
                    onClick={() => updateCapabilityStatus('DEPRECATED')}
                    disabled={updating}
                    className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 disabled:opacity-40 transition-colors"
                  >
                    Deprecar
                  </button>
                )}
                {currentStatus !== 'DRAFT' && (
                  <button
                    onClick={() => updateCapabilityStatus('DRAFT')}
                    disabled={updating}
                    className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors"
                  >
                    Voltar p/ Draft
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Versions */}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-semibold text-slate-200 uppercase tracking-wide">Versions</h3>
        {versions.length === 0 ? (
          <p className="text-muted text-sm">Nenhuma versão registrada.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v: any) => (
              <div key={v.capability_version_id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-slate-100 font-mono text-sm font-semibold">v{v.version}</span>
                  <StatusBadge value={v.status} />
                </div>
                <div className="flex items-center gap-2">
                  {v.status === 'DRAFT' && (
                    <button
                      onClick={() => publishVersion(v.version)}
                      disabled={updating}
                      className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 disabled:opacity-40 transition-colors"
                    >
                      Publicar
                    </button>
                  )}
                  {v.effective_from && (
                    <span className="text-muted text-[10px]">
                      desde {new Date(v.effective_from).toLocaleDateString('pt-BR')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
