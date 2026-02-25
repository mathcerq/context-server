'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { useQuery } from '@/hooks/use-query';
import { fetchJourney, fetchJourneyVersion, createJourneyVersion, validateJourneyVersion, publishJourneyVersion, updateJourney, deleteJourney, deprecateJourneyVersion, fetchCapabilityCatalog } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const API_PROXY = '/api/proxy';

const EMPTY_GRAPH = {
  startStageKey: 'start',
  stages: [
    { stageKey: 'start', stageName: 'Início', stageType: 'START', description: '', uiPosition: { x: 250, y: 50 }, capabilities: [] },
    { stageKey: 'end', stageName: 'Fim', stageType: 'END', description: '', uiPosition: { x: 250, y: 500 }, capabilities: [] },
  ],
  transitions: [],
};

export default function JourneyDetailPage({ params }: { params: { journeyId: string } }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ['journeyDetail', params.journeyId], queryFn: () => fetchJourney(params.journeyId) });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [assistants, setAssistants] = useState<any[]>([]);
  const [savingAssistant, setSavingAssistant] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', domain: '', productKey: '', ownerTeam: '', description: '' });
  const [deprecateVersionId, setDeprecateVersionId] = useState<string | null>(null);
  const [reactivateVersionId, setReactivateVersionId] = useState<string | null>(null);
  const [capabilityCatalog, setCapabilityCatalog] = useState<any[]>([]);
  const [versionCapabilities, setVersionCapabilities] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${API_PROXY}/context/api/assistants`)
      .then(r => r.json())
      .then(d => setAssistants(Array.isArray(d) ? d : d.items || []))
      .catch(() => {});
    fetchCapabilityCatalog()
      .then(d => setCapabilityCatalog(d.items || []))
      .catch(() => {});
  }, []);

  // Load capabilities from the latest version graph
  useEffect(() => {
    if (!query.data) return;
    const versions = query.data.versions || [];
    const target = versions.find((v: any) => v.status === 'ACTIVE') || versions[0];
    if (!target) return;
    fetchJourneyVersion(params.journeyId, target.id)
      .then((v: any) => {
        const graph = v.graph_json || {};
        const caps: any[] = [];
        (graph.stages || []).forEach((stage: any) => {
          (stage.capabilities || []).forEach((cap: any) => {
            if (!caps.find(c => c.capability_key === cap.capabilityKey)) {
              caps.push({ capability_key: cap.capabilityKey, stage_key: stage.stageKey, stage_name: stage.stageName });
            }
          });
        });
        setVersionCapabilities(caps);
      })
      .catch(() => {});
  }, [query.data, params.journeyId]);

  const openEditModal = () => {
    if (!query.data) return;
    const j = query.data.journey;
    setEditForm({ name: j.name || '', domain: j.domain || '', productKey: j.product_key || '', ownerTeam: j.owner_team || '', description: j.description || '' });
    setShowEditModal(true);
  };

  const handleEditSave = async () => {
    setActionLoading('edit');
    setActionMsg(null);
    try {
      await updateJourney(params.journeyId, editForm);
      query.refetch();
      setShowEditModal(false);
      setActionMsg({ ok: true, text: 'Jornada atualizada!' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAssistantChange = async (assistantId: string) => {
    setSavingAssistant(true);
    try {
      await updateJourney(params.journeyId, { assistantId: assistantId || null });
      query.refetch();
      setActionMsg({ ok: true, text: assistantId ? 'Assistant associado!' : 'Assistant removido.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSavingAssistant(false);
    }
  };

  const handleCreateVersion = async () => {
    setActionLoading('create');
    setActionMsg(null);
    try {
      await createJourneyVersion(params.journeyId, EMPTY_GRAPH);
      query.refetch();
      setActionMsg({ ok: true, text: 'New DRAFT version created.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleValidate = async (versionId: string) => {
    setActionLoading(`validate-${versionId}`);
    setActionMsg(null);
    try {
      const result = await validateJourneyVersion(params.journeyId, versionId);
      setActionMsg({ ok: result.valid !== false, text: result.valid === false ? `${result.errors?.length || 0} validation error(s)` : 'Graph is valid!' });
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
      await publishJourneyVersion(params.journeyId, versionId);
      query.refetch();
      setActionMsg({ ok: true, text: 'Version published!' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeprecate = async () => {
    if (!deprecateVersionId) return;
    setActionLoading(`deprecate-${deprecateVersionId}`);
    setActionMsg(null);
    try {
      await deprecateJourneyVersion(params.journeyId, deprecateVersionId);
      query.refetch();
      setDeprecateVersionId(null);
      setActionMsg({ ok: true, text: 'Versão desativada.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReactivate = async () => {
    if (!reactivateVersionId) return;
    setActionLoading(`reactivate-${reactivateVersionId}`);
    setActionMsg(null);
    try {
      await publishJourneyVersion(params.journeyId, reactivateVersionId);
      query.refetch();
      setReactivateVersionId(null);
      setActionMsg({ ok: true, text: 'Versão reativada com sucesso!' });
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
      await deleteJourney(params.journeyId);
      router.push('/studio/journeys');
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
      setShowDeleteConfirm(false);
    } finally {
      setActionLoading(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading journey...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journey.</div>;

  const { journey, versions } = query.data!;

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/studio/journeys" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Journeys</Link>
      </div>

      <div className="flex items-center justify-between">
        <PageHeader title={journey.name} description={`${journey.domain} / ${journey.product_key}`} />
        <button
          onClick={openEditModal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-surface-hover border border-border text-slate-300 text-xs font-medium hover:text-white hover:border-slate-500 transition-colors"
        >
          <Pencil size={12} />
          Editar
        </button>
      </div>

      {/* Journey info */}
      <div className="card p-5">
        <div className="grid grid-cols-4 gap-4 text-sm">
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Domain</span>
            <p className="font-medium mt-1">{journey.domain}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Product</span>
            <p className="font-medium mt-1">{journey.product_key}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Owner</span>
            <p className="font-medium mt-1">{journey.owner_team}</p>
          </div>
          <div>
            <span className="text-muted text-xs uppercase tracking-wide">Assistant</span>
            <select
              value={journey.assistant_id || ''}
              onChange={(e) => handleAssistantChange(e.target.value)}
              disabled={savingAssistant}
              className="w-full mt-1 rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none focus:ring-2 focus:ring-accent/60"
            >
              <option value="">Nenhum</option>
              {assistants.filter((a: any) => a.status === 'ACTIVE').map((a: any) => (
                <option key={a.assistant_id} value={a.assistant_id}>{a.name}</option>
              ))}
            </select>
          </div>
        </div>
        {journey.description && (
          <p className="text-xs text-muted mt-3 border-t border-border pt-3">{journey.description}</p>
        )}
      </div>

      {/* Action feedback */}
      {actionMsg && (
        <div className={`rounded-lg px-4 py-2 text-sm ${actionMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
          {actionMsg.text}
        </div>
      )}

      {/* Versions */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide">Versions</h3>
          <button
            onClick={handleCreateVersion}
            disabled={actionLoading === 'create'}
            className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
          >
            {actionLoading === 'create' ? 'Creating...' : '+ New Version'}
          </button>
        </div>

        {versions.length === 0 ? (
          <p className="text-muted text-sm">Nenhuma versão. Crie a primeira para começar a editar.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v: any) => (
              <div key={v.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold">v{v.version}</span>
                  <StatusBadge value={v.status} />
                  {v.published_at && (
                    <span className="text-muted text-[10px]">
                      pub. {new Date(v.published_at).toLocaleDateString('pt-BR')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {v.status === 'DRAFT' && (
                    <>
                      <Link
                        href={`/studio/journeys/${params.journeyId}/editor?versionId=${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition-colors"
                      >
                        Open Editor
                      </Link>
                      <button
                        onClick={() => handleValidate(v.id)}
                        disabled={actionLoading === `validate-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-amber-500 transition-colors"
                      >
                        {actionLoading === `validate-${v.id}` ? '...' : 'Validate'}
                      </button>
                      <button
                        onClick={() => handlePublish(v.id)}
                        disabled={actionLoading === `publish-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors"
                      >
                        {actionLoading === `publish-${v.id}` ? '...' : 'Publish'}
                      </button>
                    </>
                  )}
                  {v.status === 'ACTIVE' && (
                    <Link
                      href={`/studio/journeys/${params.journeyId}/editor?versionId=${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors"
                    >
                      View
                    </Link>
                  )}
                  {v.status === 'DEPRECATED' && (
                    <Link
                      href={`/studio/journeys/${params.journeyId}/editor?versionId=${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition-colors"
                    >
                      Open Editor
                    </Link>
                  )}
                  {v.status === 'ACTIVE' && (
                    <button
                      onClick={() => setDeprecateVersionId(v.id)}
                      disabled={actionLoading === `deprecate-${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium disabled:opacity-40 hover:bg-rose-500/20 transition-colors"
                    >
                      Desativar
                    </button>
                  )}
                  {v.status === 'DEPRECATED' && (
                    <button
                      onClick={() => setReactivateVersionId(v.id)}
                      disabled={!!actionLoading}
                      className="px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium disabled:opacity-40 hover:bg-emerald-500/20 transition-colors"
                    >
                      Reativar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Capabilities used in this journey */}
      {versionCapabilities.length > 0 && (
        <div className="card p-5">
          <h3 className="text-sm font-semibold uppercase tracking-wide mb-4">Capabilities</h3>
          <div className="space-y-2">
            {versionCapabilities.map((vc: any) => {
              const catalogEntry = capabilityCatalog.find((c: any) => c.capability_key === vc.capability_key);
              const status = catalogEntry?.status || 'UNKNOWN';
              const isActive = status === 'ACTIVE' || status === 'active';
              return (
                <div key={vc.capability_key} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-200">{catalogEntry?.display_name || vc.capability_key}</span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${isActive ? 'bg-emerald-500/20 text-emerald-300' : status === 'UNKNOWN' ? 'bg-slate-500/20 text-slate-400' : 'bg-amber-500/20 text-amber-300'}`}>
                          {status}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] font-mono text-muted">{vc.capability_key}</span>
                        <span className="text-[10px] text-muted">em <span className="text-slate-400">{vc.stage_name}</span></span>
                      </div>
                    </div>
                  </div>
                  <Link
                    href={`/tech/capabilities/${vc.capability_key}`}
                    className="px-2.5 py-1 rounded-md bg-surface-hover border border-border text-muted text-[10px] hover:text-slate-200 transition-colors shrink-0"
                  >
                    Ver
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Delete Journey */}
      <div className="flex justify-end">
        <button
          onClick={() => setShowDeleteConfirm(true)}
          className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 transition-colors"
        >
          Excluir Jornada
        </button>
      </div>

      {/* Edit Journey Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowEditModal(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Editar Jornada</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-muted mb-1">Nome</label>
                <input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted mb-1">Domain</label>
                  <input
                    value={editForm.domain}
                    onChange={(e) => setEditForm({ ...editForm, domain: e.target.value })}
                    className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted mb-1">Product Key</label>
                  <input
                    value={editForm.productKey}
                    onChange={(e) => setEditForm({ ...editForm, productKey: e.target.value })}
                    className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Owner Team</label>
                <input
                  value={editForm.ownerTeam}
                  onChange={(e) => setEditForm({ ...editForm, ownerTeam: e.target.value })}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Descrição</label>
                <textarea
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  rows={3}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60 resize-none"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowEditModal(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleEditSave} disabled={actionLoading === 'edit'}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {actionLoading === 'edit' ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deprecate Confirmation Modal */}
      {deprecateVersionId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setDeprecateVersionId(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Desativar Versão?</h2>
            <p className="text-sm text-muted">
              A versão será marcada como <strong className="text-rose-400">DEPRECATED</strong>. A jornada ficará sem versão ativa até que outra seja publicada.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setDeprecateVersionId(null)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleDeprecate} disabled={!!actionLoading}
                className="px-4 py-2 rounded-md bg-rose-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-rose-500 transition-colors">
                {actionLoading ? 'Desativando...' : 'Desativar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reactivate Confirmation Modal */}
      {reactivateVersionId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setReactivateVersionId(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Reativar Versão?</h2>
            <p className="text-sm text-muted">
              A versão será republicada como <strong className="text-emerald-400">ACTIVE</strong>. Qualquer outra versão ativa será automaticamente desativada.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setReactivateVersionId(null)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleReactivate} disabled={!!actionLoading}
                className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                {actionLoading ? 'Reativando...' : 'Reativar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Excluir Jornada?</h2>
            <p className="text-sm text-muted">
              Tem certeza que deseja excluir <strong className="text-slate-200">{journey.name}</strong>? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleDelete} disabled={actionLoading === 'delete'}
                className="px-4 py-2 rounded-md bg-rose-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-rose-500 transition-colors">
                {actionLoading === 'delete' ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
