'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchJourney, createJourneyVersion, validateJourneyVersion, publishJourneyVersion, updateJourney } from '@/lib/api';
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
  const query = useQuery({ queryKey: ['journeyDetail', params.journeyId], queryFn: () => fetchJourney(params.journeyId) });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [assistants, setAssistants] = useState<any[]>([]);
  const [savingAssistant, setSavingAssistant] = useState(false);

  useEffect(() => {
    fetch(`${API_PROXY}/context/api/assistants`)
      .then(r => r.json())
      .then(d => setAssistants(Array.isArray(d) ? d : d.items || []))
      .catch(() => {});
  }, []);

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

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading journey...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journey.</div>;

  const { journey, versions } = query.data!;

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/studio/journeys" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Journeys</Link>
      </div>

      <PageHeader title={journey.name} description={`${journey.domain} / ${journey.product_key}`} />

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
                  {v.status !== 'DRAFT' && (
                    <Link
                      href={`/studio/journeys/${params.journeyId}/editor?versionId=${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors"
                    >
                      View
                    </Link>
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
