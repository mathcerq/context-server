'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponent, createUIComponentVersion, publishUIComponentVersion, deprecateUIComponentVersion, deleteUIComponent } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function UIComponentDetailPage({ params }: { params: { componentId: string } }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ['uiComponentDetail', params.componentId], queryFn: () => fetchUIComponent(params.componentId) });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleCreateVersion = async () => {
    setActionLoading('create');
    setActionMsg(null);
    try {
      await createUIComponentVersion(params.componentId);
      query.refetch();
      setActionMsg({ ok: true, text: 'New DRAFT version created.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handlePublish = async (versionId: string) => {
    setActionLoading(`publish-${versionId}`);
    setActionMsg(null);
    try {
      await publishUIComponentVersion(params.componentId, versionId);
      query.refetch();
      setActionMsg({ ok: true, text: 'Version published!' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeprecate = async (versionId: string) => {
    setActionLoading(`deprecate-${versionId}`);
    setActionMsg(null);
    try {
      await deprecateUIComponentVersion(params.componentId, versionId);
      query.refetch();
      setActionMsg({ ok: true, text: 'Version deprecated.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    setActionLoading('delete');
    setActionMsg(null);
    try {
      await deleteUIComponent(params.componentId);
      router.push('/studio/ui-components');
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
      setShowDeleteConfirm(false);
    } finally {
      setActionLoading(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading component...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load component.</div>;

  const { component, versions } = query.data!;
  const hasActive = versions.some((v: any) => v.status === 'ACTIVE');

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/studio/ui-components" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; UI Components</Link>
      </div>

      <PageHeader title={component.name} description={`${component.component_code} / ${component.category}`} />

      {/* Component info */}
      <div className="card p-5">
        <div className="grid grid-cols-5 gap-4 text-sm">
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Code</span>
            <p className="font-mono font-medium mt-1">{component.component_code}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Category</span>
            <p className="font-medium mt-1">{component.category}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Domain</span>
            <p className="font-medium mt-1">{component.domain}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Owner</span>
            <p className="font-medium mt-1">{component.owner_team}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Description</span>
            <p className="font-medium mt-1 text-muted">{component.description || '—'}</p>
          </div>
        </div>
      </div>

      {/* Feedback */}
      {actionMsg && (
        <div className={`rounded-lg px-4 py-2 text-sm ${actionMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
          {actionMsg.text}
        </div>
      )}

      {/* Versions */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide">Versions</h3>
          <button onClick={handleCreateVersion} disabled={actionLoading === 'create'}
            className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            {actionLoading === 'create' ? 'Creating...' : '+ New Version'}
          </button>
        </div>

        {versions.length === 0 ? (
          <p className="text-muted text-sm">No versions yet. Create the first one to start editing.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v: any) => (
              <div key={v.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold">v{v.version}</span>
                  <StatusBadge value={v.status} />
                  {v.published_at && (
                    <span className="text-muted text-[10px]">pub. {new Date(v.published_at).toLocaleDateString('pt-BR')}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {v.status === 'DRAFT' && (
                    <>
                      <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition-colors">
                        Open Editor
                      </Link>
                      <button onClick={() => handlePublish(v.id)} disabled={actionLoading === `publish-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                        {actionLoading === `publish-${v.id}` ? '...' : 'Publish'}
                      </button>
                    </>
                  )}
                  {v.status === 'ACTIVE' && (
                    <>
                      <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors">
                        View
                      </Link>
                      <button onClick={() => handleDeprecate(v.id)} disabled={actionLoading === `deprecate-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-amber-500 transition-colors">
                        {actionLoading === `deprecate-${v.id}` ? '...' : 'Deprecate'}
                      </button>
                    </>
                  )}
                  {v.status === 'DEPRECATED' && (
                    <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors">
                      View
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete */}
      {!hasActive && (
        <div className="flex justify-end">
          <button onClick={() => setShowDeleteConfirm(true)}
            className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 transition-colors">
            Delete Component
          </button>
        </div>
      )}

      {/* Delete Confirm */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Delete Component?</h2>
            <p className="text-sm text-muted">
              Are you sure you want to delete <strong className="text-slate-200">{component.name}</strong>? This cannot be undone.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancel</button>
              <button onClick={handleDelete} disabled={actionLoading === 'delete'}
                className="px-4 py-2 rounded-md bg-rose-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-rose-500 transition-colors">
                {actionLoading === 'delete' ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
