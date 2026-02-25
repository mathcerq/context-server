'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponent, fetchUIComponentVersion, createUIComponentVersion, publishUIComponentVersion, deprecateUIComponentVersion, deleteUIComponent, updateUIComponent, simulateUIComponent, generateUIComponent, updateUIComponentVersion, addUIComponentAction, addUIComponentBinding, fetchMcpApps, fetchComponentAppLinks, linkComponentApp, unlinkComponentApp } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { UIPreviewRenderer } from '@/components/ui-preview-renderer';

const API_PROXY = '/api/proxy';

export default function UIComponentDetailPage({ params }: { params: { componentId: string } }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ['uiComponentDetail', params.componentId], queryFn: () => fetchUIComponent(params.componentId) });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Edit component state
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', category: '', domain: '', owner_team: '', description: '', capability_key: '' });
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [linkedApps, setLinkedApps] = useState<any[]>([]);
  const [allApps, setAllApps] = useState<any[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkingAppId, setLinkingAppId] = useState('');

  useEffect(() => {
    fetch(`${API_PROXY}/registry/capabilities?page=1&pageSize=100`)
      .then(r => r.json())
      .then(d => setCapabilities(d.items || []))
      .catch(() => {});
  }, []);

  const loadLinkedApps = async () => {
    setAppsLoading(true);
    try {
      const data = await fetchComponentAppLinks(params.componentId);
      setLinkedApps(data.items || []);
    } catch { /* ignore */ }
    finally { setAppsLoading(false); }
  };

  useEffect(() => {
    if (!query.data?.component) return;
    loadLinkedApps();
    fetchMcpApps()
      .then((data: any) => setAllApps(data.items || data || []))
      .catch(() => {});
  }, [query.data?.component]);

  const handleLinkApp = async () => {
    if (!linkingAppId) return;
    setActionLoading('link');
    try {
      await linkComponentApp(params.componentId, linkingAppId);
      await loadLinkedApps();
      setShowLinkModal(false);
      setLinkingAppId('');
      setActionMsg({ ok: true, text: 'App vinculado com sucesso.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally { setActionLoading(null); }
  };

  const handleUnlinkApp = async (appId: string) => {
    setActionLoading(`unlink-${appId}`);
    try {
      await unlinkComponentApp(params.componentId, appId);
      await loadLinkedApps();
      setActionMsg({ ok: true, text: 'App desvinculado.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally { setActionLoading(null); }
  };

  const startEdit = () => {
    const c = query.data?.component;
    if (!c) return;
    setEditForm({ name: c.name || '', category: c.category || '', domain: c.domain || '', owner_team: c.owner_team || '', description: c.description || '', capability_key: c.capability_key || '' });
    setEditing(true);
    setActionMsg(null);
  };

  const handleSaveEdit = async () => {
    setActionLoading('edit');
    setActionMsg(null);
    try {
      await updateUIComponent(params.componentId, editForm);
      query.refetch();
      setEditing(false);
      setActionMsg({ ok: true, text: 'Component updated.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  // Preview state
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{ schema: any; contract: any; mock_data: any } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [selectedLlm, setSelectedLlm] = useState('');

  // AI Generate state
  const [genTargetVersionId, setGenTargetVersionId] = useState<string | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingGenerated, setSavingGenerated] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genStep, setGenStep] = useState<'form' | 'preview'>('form');
  const [selectedGenLlm, setSelectedGenLlm] = useState('');
  const [generatedData, setGeneratedData] = useState<{ schema_json: any; ui_contract_json: any; actions: any[]; bindings: any[] } | null>(null);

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

  const openPreview = async (versionId: string) => {
    setPreviewVersionId(versionId);
    setPreviewData(null);
    setPreviewError(null);
    setPreviewLoading(true);

    // Load LLM resources if not loaded
    if (llmResources.length === 0) {
      try {
        const res = await fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`);
        const d = await res.json();
        const items = d.items || [];
        setLlmResources(items);
        if (items.length > 0) setSelectedLlm(items[0].resourceKey || items[0].resource_key || '');
      } catch { /* ignore */ }
    }

    // Fetch version data
    try {
      const vData = await fetchUIComponentVersion(params.componentId, versionId);
      const schema = vData.schema_json || {};
      const contract = vData.ui_contract_json || { sections: [] };
      const fields = Object.keys(schema.properties || {});

      if (fields.length === 0) {
        setPreviewError('Nenhum campo definido no Schema. Abra o Editor e defina campos primeiro.');
        setPreviewLoading(false);
        return;
      }

      // Try to simulate with first LLM
      const llmKey = selectedLlm || llmResources[0]?.resourceKey || llmResources[0]?.resource_key;
      if (llmKey) {
        try {
          const result = await simulateUIComponent({
            schema_json: schema,
            contract_json: contract,
            llm_resource_key: llmKey,
            context: `Preview do componente ${query.data?.component?.name || ''}`,
          });
          setPreviewData(result);
        } catch {
          // LLM failed, generate basic mock data from schema
          const mockData: Record<string, any> = {};
          for (const [key, def] of Object.entries(schema.properties || {} as Record<string, any>)) {
            const d = def as any;
            if (d.type === 'string') mockData[key] = `Exemplo de ${key}`;
            else if (d.type === 'number' || d.type === 'integer') mockData[key] = 42;
            else if (d.type === 'boolean') mockData[key] = true;
            else if (d.type === 'array') mockData[key] = [];
            else mockData[key] = null;
          }
          setPreviewData({ schema, contract, mock_data: mockData });
        }
      } else {
        // No LLM, generate basic mock data
        const mockData: Record<string, any> = {};
        for (const [key, def] of Object.entries(schema.properties || {} as Record<string, any>)) {
          const d = def as any;
          if (d.type === 'string') mockData[key] = `Exemplo de ${key}`;
          else if (d.type === 'number' || d.type === 'integer') mockData[key] = 42;
          else if (d.type === 'boolean') mockData[key] = true;
          else if (d.type === 'array') mockData[key] = [];
          else mockData[key] = null;
        }
        setPreviewData({ schema, contract, mock_data: mockData });
      }
    } catch (err) {
      setPreviewError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  // ── AI Generate handlers ──
  const loadLlmResources = async () => {
    if (llmResources.length > 0) return;
    try {
      const res = await fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`);
      const d = await res.json();
      const items = d.items || [];
      setLlmResources(items);
      const first = items[0]?.resourceKey || items[0]?.resource_key || '';
      if (first) { setSelectedLlm(first); setSelectedGenLlm(first); }
    } catch { /* ignore */ }
  };

  const openGenerateModal = (versionId: string) => {
    setGenTargetVersionId(versionId);
    setShowGenerate(true);
    setGenerating(false);
    setGenError(null);
    setGenStep('form');
    setGeneratedData(null);
    loadLlmResources();
  };

  const handleGenerate = async () => {
    if (!selectedGenLlm) return;
    setGenerating(true);
    setGenError(null);
    try {
      const result = await generateUIComponent({ componentId: params.componentId, llmResourceKey: selectedGenLlm });
      setGeneratedData(result);
      setGenStep('preview');
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveGenerated = async () => {
    if (!generatedData || !genTargetVersionId) return;
    setSavingGenerated(true);
    setGenError(null);
    try {
      await updateUIComponentVersion(params.componentId, genTargetVersionId, {
        schemaJson: generatedData.schema_json,
        uiContractJson: generatedData.ui_contract_json,
        notes: 'Generated by AI',
      });
      for (const action of generatedData.actions) {
        try {
          await addUIComponentAction(params.componentId, genTargetVersionId, {
            actionKey: action.actionKey, label: action.label,
            capabilityKey: action.capabilityKey || query.data?.component?.capability_key || '',
            style: action.style || 'primary', confirmationRequired: action.confirmationRequired || false,
            displayOrder: action.displayOrder || 10,
          });
        } catch { /* skip duplicate actions */ }
      }
      for (const binding of generatedData.bindings) {
        try {
          await addUIComponentBinding(params.componentId, genTargetVersionId, {
            domainCode: binding.domainCode || query.data?.component?.domain || '',
            capabilityCode: binding.capabilityCode || query.data?.component?.capability_key || '',
            priority: binding.priority || 0, productKey: binding.productKey,
          });
        } catch { /* skip duplicate bindings */ }
      }
      setShowGenerate(false);
      query.refetch();
      setActionMsg({ ok: true, text: 'Component generated by AI! Opening editor...' });
      setTimeout(() => { router.push(`/studio/ui-components/${params.componentId}/editor?versionId=${genTargetVersionId}`); }, 500);
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setSavingGenerated(false);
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
        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Name</label>
                <input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Category</label>
                <input value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Domain</label>
                <input value={editForm.domain} onChange={e => setEditForm(f => ({ ...f, domain: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Owner Team</label>
                <input value={editForm.owner_team} onChange={e => setEditForm(f => ({ ...f, owner_team: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Capability</label>
                <select value={editForm.capability_key} onChange={e => setEditForm(f => ({ ...f, capability_key: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
                  <option value="">Nenhuma</option>
                  {capabilities.map((c: any) => (
                    <option key={c.capability_key} value={c.capability_key}>
                      {c.capability_key} — {c.display_name || c.description?.slice(0, 60)}
                    </option>
                  ))}
                  {editForm.capability_key && !capabilities.some((c: any) => c.capability_key === editForm.capability_key) && (
                    <option value={editForm.capability_key}>{editForm.capability_key}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Description</label>
                <input value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditing(false)}
                className="px-3 py-1.5 rounded-md bg-surface-hover text-muted text-xs hover:text-slate-100 transition-colors">Cancel</button>
              <button onClick={handleSaveEdit} disabled={actionLoading === 'edit'}
                className="px-4 py-1.5 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {actionLoading === 'edit' ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between">
            <div className="grid grid-cols-3 gap-4 text-sm flex-1">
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
                <span className="text-muted text-xs uppercase tracking-wide">Capability</span>
                <p className="font-mono font-medium mt-1 text-cyan-400">{component.capability_key || '—'}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Description</span>
                <p className="font-medium mt-1 text-muted">{component.description || '—'}</p>
              </div>
            </div>
            <button onClick={startEdit}
              className="ml-4 px-3 py-1.5 rounded-md bg-surface-hover text-slate-300 text-xs border border-border hover:text-slate-100 hover:border-accent/50 transition-colors shrink-0">
              Edit
            </button>
          </div>
        )}
      </div>

      {/* Related Apps */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide">Apps Relacionados</h3>
          <button onClick={() => { setShowLinkModal(true); setLinkingAppId(''); }}
            className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
            + Vincular App
          </button>
        </div>
        {appsLoading ? (
          <p className="text-muted text-sm">Carregando apps...</p>
        ) : linkedApps.length === 0 ? (
          <p className="text-muted text-sm">Nenhum app vinculado a este componente.</p>
        ) : (
          <div className="space-y-2">
            {linkedApps.map((app: any) => (
              <div key={app.app_id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-slate-200">{app.name}</span>
                  <StatusBadge value={app.status} />
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-hover text-muted">{app.domain}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-hover text-muted">{app.product_key}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/studio/mcp-apps/${app.app_id}`}
                    className="px-3 py-1.5 rounded-md bg-surface-hover text-slate-300 text-xs border border-border hover:text-slate-100 hover:border-accent/50 transition-colors">
                    Abrir App &rarr;
                  </Link>
                  <button onClick={() => handleUnlinkApp(app.app_id)}
                    disabled={actionLoading === `unlink-${app.app_id}`}
                    className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 disabled:opacity-40 transition-colors">
                    {actionLoading === `unlink-${app.app_id}` ? '...' : 'Remover'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Link App Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowLinkModal(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Vincular App</h2>
            <p className="text-sm text-muted">Selecione um MCP App para vincular a este componente.</p>
            <select value={linkingAppId} onChange={e => setLinkingAppId(e.target.value)}
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
              <option value="">Selecione um app...</option>
              {allApps
                .filter(a => !linkedApps.some(la => la.app_id === a.id))
                .map((a: any) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.domain || a.product_key || '—'})</option>
                ))}
            </select>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowLinkModal(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
              <button onClick={handleLinkApp} disabled={!linkingAppId || actionLoading === 'link'}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {actionLoading === 'link' ? 'Vinculando...' : 'Vincular'}
              </button>
            </div>
          </div>
        </div>
      )}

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
                  {/* Preview button - always available */}
                  <button onClick={() => openPreview(v.id)}
                    className="px-3 py-1.5 rounded-md bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 transition-colors">
                    Preview
                  </button>

                  {v.status === 'DRAFT' && (
                    <>
                      {component.capability_key && (
                        <button onClick={() => openGenerateModal(v.id)}
                          className="px-3 py-1.5 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-fuchsia-500 transition-all shadow-sm">
                          Generate with AI
                        </button>
                      )}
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

      {/* AI Generate Modal */}
      {showGenerate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowGenerate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h2 className="text-lg font-semibold text-slate-100">Generate with AI</h2>
              <button onClick={() => setShowGenerate(false)} className="text-muted hover:text-slate-200 text-lg">&times;</button>
            </div>
            <div className="p-6 space-y-4">
              {genStep === 'form' && (
                <>
                  <div className="rounded-lg bg-surface-hover p-4 space-y-2">
                    <p className="text-sm"><span className="text-muted">Component:</span> <span className="font-medium">{component.name}</span></p>
                    <p className="text-sm"><span className="text-muted">Category:</span> <span className="font-medium">{component.category}</span></p>
                    <p className="text-sm"><span className="text-muted">Capability:</span> <span className="font-mono text-cyan-400">{component.capability_key}</span></p>
                    {component.description && <p className="text-sm"><span className="text-muted">Description:</span> <span className="text-slate-300">{component.description}</span></p>}
                  </div>
                  <div>
                    <label className="text-xs text-muted uppercase block mb-1">LLM Resource *</label>
                    <select value={selectedGenLlm} onChange={e => setSelectedGenLlm(e.target.value)}
                      className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
                      <option value="">Select LLM resource...</option>
                      {llmResources.filter((r: any) => r.status === 'ACTIVE').map((r: any) => (
                        <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>
                          {r.name || r.display_name || r.resourceKey || r.resource_key}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-xs text-muted">AI will generate schema, layout, actions and bindings based on the linked capability output.</p>
                  {genError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{genError}</div>}
                  <div className="flex gap-2 justify-end pt-2">
                    <button onClick={() => setShowGenerate(false)} className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancel</button>
                    <button onClick={handleGenerate} disabled={generating || !selectedGenLlm}
                      className="px-4 py-2 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-sm font-semibold disabled:opacity-40 hover:from-violet-500 hover:to-fuchsia-500 transition-all">
                      {generating ? 'Generating...' : 'Generate'}
                    </button>
                  </div>
                </>
              )}
              {genStep === 'preview' && generatedData && (
                <>
                  <div className="flex gap-4">
                    {[
                      { n: Object.keys(generatedData.schema_json.properties || {}).length, label: 'Schema Fields', color: 'text-cyan-400' },
                      { n: (generatedData.ui_contract_json.sections || []).length, label: 'Sections', color: 'text-violet-400' },
                      { n: generatedData.actions.length, label: 'Actions', color: 'text-emerald-400' },
                      { n: generatedData.bindings.length, label: 'Bindings', color: 'text-amber-400' },
                    ].map(s => (
                      <div key={s.label} className="text-center px-4 py-2 rounded-lg bg-surface-hover flex-1">
                        <p className={`text-lg font-bold ${s.color}`}>{s.n}</p>
                        <p className="text-[10px] text-muted">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-muted uppercase mb-2">Schema Fields</h4>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(generatedData.schema_json.properties || {}).map(([key, def]: [string, any]) => (
                        <span key={key} className="text-xs px-2 py-1 rounded-md bg-surface-hover border border-slate-600/30">
                          <span className="font-mono">{key}</span>
                          <span className="text-muted ml-1">({def.type || '?'})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-muted uppercase mb-2">Layout Sections</h4>
                    <div className="space-y-1">
                      {(generatedData.ui_contract_json.sections || []).map((s: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-xs">
                          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300">{s.type}</span>
                          <span>{s.title}</span>
                          <span className="text-muted">({(s.fields || []).length} fields)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {generatedData.actions.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Actions</h4>
                      <div className="space-y-1">
                        {generatedData.actions.map((a: any, i: number) => (
                          <div key={i} className="flex items-center gap-2 text-xs">
                            <span className="font-mono text-slate-300">{a.actionKey}</span>
                            <span className="font-medium">{a.label}</span>
                            <span className={`px-2 py-0.5 rounded-full ${a.style === 'danger' ? 'bg-rose-500/20 text-rose-300' : a.style === 'secondary' ? 'bg-slate-500/20 text-slate-300' : 'bg-accent/20 text-cyan-300'}`}>{a.style}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <details>
                    <summary className="text-xs text-muted cursor-pointer hover:text-slate-300">View raw JSON</summary>
                    <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                      {JSON.stringify(generatedData, null, 2)}
                    </pre>
                  </details>
                  {genError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{genError}</div>}
                  <div className="flex gap-2 justify-end pt-2">
                    <button onClick={() => { setGenStep('form'); setGeneratedData(null); }}
                      className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Regenerate</button>
                    <button onClick={handleSaveGenerated} disabled={savingGenerated}
                      className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                      {savingGenerated ? 'Saving...' : 'Apply & Open Editor'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewVersionId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => { setPreviewVersionId(null); setPreviewData(null); }}>
          <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold text-slate-100">Preview</h2>
                <span className="text-xs text-muted font-mono">{component.component_code}</span>
              </div>
              <button onClick={() => { setPreviewVersionId(null); setPreviewData(null); }}
                className="text-muted hover:text-slate-200 text-lg transition-colors">&times;</button>
            </div>

            <div className="p-6">
              {previewLoading && (
                <div className="flex items-center justify-center py-16">
                  <div className="flex items-center gap-3 text-muted">
                    <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm">Gerando preview com dados simulados...</span>
                  </div>
                </div>
              )}

              {previewError && (
                <div className="rounded-lg px-4 py-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
                  {previewError}
                </div>
              )}

              {previewData && (
                <div className="space-y-6">
                  <UIPreviewRenderer
                    component={component.component_code}
                    version={versions.find((v: any) => v.id === previewVersionId)?.version || '1.0.0'}
                    schema={previewData.schema}
                    contract={previewData.contract}
                    data={previewData.mock_data}
                    actions={[]}
                  />

                  <details className="group">
                    <summary className="text-xs text-muted cursor-pointer hover:text-slate-300 transition-colors">
                      Ver dados simulados (JSON)
                    </summary>
                    <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                      {JSON.stringify(previewData.mock_data, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
