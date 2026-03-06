'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import {
  fetchApiCatalogServices, createApiCatalogService, updateApiCatalogService,
  deleteApiCatalogService, addApiCatalogEndpoint, deleteApiCatalogEndpoint,
  discoverApi, seedApiCatalog,
} from '@/lib/api';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  PATCH: 'bg-violet-500/20 text-violet-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

type HealthMap = Record<string, 'up' | 'down' | 'loading'>;

interface CatalogServiceView {
  id: string;
  name: string;
  proxyKey: string;
  port: number | null;
  healthPath: string;
  description: string;
  endpoints: { id?: string; method: string; path: string; description: string }[];
  status?: string;
  base_url?: string;
}

export default function APICatalogPage() {
  const [dbServices, setDbServices] = useState<any[]>([]);
  const [health, setHealth] = useState<HealthMap>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Create service modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', proxy_key: '', base_url: '', port: '', health_path: '/health', description: '' });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Discover modal
  const [showDiscover, setShowDiscover] = useState(false);
  const [discoverUrl, setDiscoverUrl] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discoverResult, setDiscoverResult] = useState<any | null>(null);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [savingDiscovery, setSavingDiscovery] = useState(false);

  // Add endpoint modal
  const [addEndpointFor, setAddEndpointFor] = useState<string | null>(null);
  const [epForm, setEpForm] = useState({ method: 'GET', path: '', description: '' });
  const [addingEp, setAddingEp] = useState(false);

  // Delete
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deletingEp, setDeletingEp] = useState<string | null>(null);

  const loadDbServices = async () => {
    try {
      const data = await fetchApiCatalogServices();
      setDbServices(data.items || []);
    } catch { /* ignore */ }
  };

  useEffect(() => { loadDbServices(); }, []);

  // Map db services to view model
  const services: CatalogServiceView[] = dbServices.map((s: any) => ({
    id: s.id, name: s.name, proxyKey: s.proxy_key || '', port: s.port, healthPath: s.health_path || '/health',
    description: s.description || '', endpoints: s.endpoints || [],
    status: s.status, base_url: s.base_url,
  }));

  const filtered = search
    ? services.filter(s => s.name.toLowerCase().includes(search.toLowerCase()) || s.description.toLowerCase().includes(search.toLowerCase()))
    : services;

  // Health checks
  useEffect(() => {
    const checkAll = async () => {
      const updates: HealthMap = {};
      await Promise.allSettled(
        services.map(async (svc) => {
          try {
            let healthUrl: string;
            if (svc.base_url) {
              healthUrl = `${svc.base_url}${svc.healthPath}`;
            } else if (svc.proxyKey.startsWith('_')) {
              healthUrl = svc.healthPath;
            } else {
              healthUrl = `/api/proxy/${svc.proxyKey}${svc.healthPath}`;
            }
            const res = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
            updates[svc.id] = res.ok ? 'up' : 'down';
          } catch { updates[svc.id] = 'down'; }
        }),
      );
      setHealth(prev => ({ ...prev, ...updates }));
    };
    checkAll();
    const interval = setInterval(checkAll, 30000);
    return () => clearInterval(interval);
  }, [dbServices.length]);

  const handleCreate = async () => {
    if (!createForm.name) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createApiCatalogService({
        ...createForm,
        port: createForm.port ? Number(createForm.port) : null,
      });
      await loadDbServices();
      setShowCreate(false);
      setCreateForm({ name: '', proxy_key: '', base_url: '', port: '', health_path: '/health', description: '' });
    } catch (err) { setCreateError((err as Error).message); }
    finally { setCreating(false); }
  };

  const handleDiscover = async () => {
    if (!discoverUrl.trim()) return;
    setDiscovering(true);
    setDiscoverError(null);
    setDiscoverResult(null);
    try {
      const result = await discoverApi(discoverUrl.trim());
      setDiscoverResult(result);
    } catch (err) { setDiscoverError((err as Error).message); }
    finally { setDiscovering(false); }
  };

  const handleSaveDiscovery = async () => {
    if (!discoverResult?.discovered) return;
    setSavingDiscovery(true);
    try {
      const svc = await createApiCatalogService({
        name: discoverResult.service.name,
        description: discoverResult.service.description,
        base_url: discoverResult.service.base_url,
      });
      for (const ep of discoverResult.endpoints) {
        await addApiCatalogEndpoint(svc.id, { method: ep.method, path: ep.path, description: ep.description });
      }
      await loadDbServices();
      setShowDiscover(false);
      setDiscoverUrl('');
      setDiscoverResult(null);
    } catch (err) { setDiscoverError((err as Error).message); }
    finally { setSavingDiscovery(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteApiCatalogService(deleteTarget.id);
      await loadDbServices();
      setDeleteTarget(null);
    } catch (err) { alert((err as Error).message); }
    finally { setDeleting(false); }
  };

  const handleAddEndpoint = async () => {
    if (!addEndpointFor || !epForm.method || !epForm.path) return;
    setAddingEp(true);
    try {
      await addApiCatalogEndpoint(addEndpointFor, epForm);
      await loadDbServices();
      setAddEndpointFor(null);
      setEpForm({ method: 'GET', path: '', description: '' });
    } catch (err) { alert((err as Error).message); }
    finally { setAddingEp(false); }
  };

  const handleDeleteEp = async (epId: string) => {
    setDeletingEp(epId);
    try {
      await deleteApiCatalogEndpoint(epId);
      await loadDbServices();
    } catch (err) { alert((err as Error).message); }
    finally { setDeletingEp(null); }
  };

  const totalUp = Object.values(health).filter(v => v === 'up').length;
  const totalDown = Object.values(health).filter(v => v === 'down').length;

  return (
    <div className="space-y-6">
      <PageHeader title="API Catalog" description="Catalogo de APIs da plataforma com health check e auto-discovery" />

      {/* Toolbar */}
      <div className="card p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /><span className="text-slate-300">{totalUp} online</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="w-2 h-2 rounded-full bg-rose-400" /><span className="text-slate-300">{totalDown} offline</span>
          </div>
          <span className="text-xs text-muted">|</span>
          <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
            {dbServices.length} API(s)
          </span>
          <input placeholder="Buscar..." value={search} onChange={e => setSearch(e.target.value)}
            className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-accent/60" />
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowDiscover(true)}
            className="px-4 py-2 rounded-md bg-teal-600/20 text-teal-300 text-xs font-semibold hover:bg-teal-600/40 transition-colors">
            Descobrir API
          </button>
          <button onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
            + Nova API
          </button>
        </div>
      </div>

      {/* Service Cards */}
      <div className="space-y-3">
        {filtered.map(svc => {
          const status = health[svc.id] ?? 'loading';
          const isExpanded = expanded === svc.id;

          return (
            <div key={svc.id} className="card overflow-hidden p-0">
              <button onClick={() => setExpanded(prev => prev === svc.id ? null : svc.id)}
                className="w-full text-left px-5 py-4 flex items-start justify-between gap-4 hover:bg-surface-raised/40 transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-slate-100 font-semibold text-sm">{svc.name}</h3>
                    {svc.port && <span className="text-muted text-xs font-mono">:{svc.port}</span>}
                    {svc.proxyKey && (
                      <span className="text-muted text-xs font-mono bg-surface-raised px-2 py-0.5 rounded border border-border">
                        {svc.proxyKey.startsWith('_') ? 'internal' : `/api/proxy/${svc.proxyKey}`}
                      </span>
                    )}
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${svc.status === 'ACTIVE' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}>{svc.status || 'ACTIVE'}</span>
                  </div>
                  <p className="text-muted text-xs mt-1">{svc.description}</p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-muted text-xs">{svc.endpoints.length} endpoints</span>
                  <span className="flex items-center gap-1.5 text-xs">
                    {status === 'loading' && <><span className="w-2 h-2 rounded-full bg-slate-500 animate-pulse" /><span className="text-muted">...</span></>}
                    {status === 'up' && <><span className="w-2 h-2 rounded-full bg-emerald-400" /><span className="text-emerald-300">Online</span></>}
                    {status === 'down' && <><span className="w-2 h-2 rounded-full bg-rose-400" /><span className="text-rose-300">Offline</span></>}
                  </span>
                  <span className={`text-muted text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`}>›</span>
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-border px-5 py-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">Endpoints</h4>
                    <div className="flex gap-2">
                      <button onClick={(e) => { e.stopPropagation(); setAddEndpointFor(svc.id); }}
                        className="text-[10px] px-2 py-1 rounded-md bg-accent/20 text-accent-light font-semibold hover:bg-accent/30 transition-colors">
                        + Endpoint
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); setDeleteTarget({ id: svc.id, name: svc.name }); }}
                        className="text-[10px] px-2 py-1 rounded-md bg-rose-600/20 text-rose-300 font-semibold hover:bg-rose-600/40 transition-colors">
                        Excluir API
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {svc.endpoints.map((ep: any, i: number) => (
                      <div key={ep.id || i} className="flex items-start gap-3 py-2 px-3 rounded bg-surface-raised border border-border text-sm">
                        <span className={`flex-shrink-0 px-1.5 py-0.5 rounded text-xs font-bold font-mono min-w-[48px] text-center ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>
                          {ep.method}
                        </span>
                        <span className="text-slate-200 font-mono text-xs flex-1 min-w-0 break-all">{ep.path}</span>
                        <span className="text-muted text-xs flex-shrink-0 hidden sm:block max-w-xs truncate">{ep.description}</span>
                        {ep.id && (
                          <button onClick={() => handleDeleteEp(ep.id)} disabled={deletingEp === ep.id}
                            className="text-rose-400/60 hover:text-rose-400 text-xs shrink-0 disabled:opacity-30">
                            {deletingEp === ep.id ? '...' : '×'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Create Service Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-xl space-y-5" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-slate-100">Nova API</h2>
            {createError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{createError}</div>}
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Nome *</label>
                <input value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Ex: Payment Gateway"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Proxy Key</label>
                <input value={createForm.proxy_key} onChange={e => setCreateForm(f => ({ ...f, proxy_key: e.target.value }))}
                  placeholder="Ex: payment"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Porta</label>
                <input type="number" value={createForm.port} onChange={e => setCreateForm(f => ({ ...f, port: e.target.value }))}
                  placeholder="3000"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Base URL</label>
                <input value={createForm.base_url} onChange={e => setCreateForm(f => ({ ...f, base_url: e.target.value }))}
                  placeholder="http://my-service:3000"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Health Path</label>
                <input value={createForm.health_path} onChange={e => setCreateForm(f => ({ ...f, health_path: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Descricao</label>
                <textarea value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                  rows={2} className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none resize-y" />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleCreate} disabled={creating || !createForm.name}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discover Modal */}
      {showDiscover && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => { setShowDiscover(false); setDiscoverResult(null); }}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-2xl space-y-5" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-slate-100">Descobrir API</h2>
            <p className="text-xs text-muted">Informe a URL base do servico. O sistema tentara buscar a spec OpenAPI/Swagger automaticamente.</p>

            {discoverError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{discoverError}</div>}

            <div className="flex gap-2">
              <input value={discoverUrl} onChange={e => setDiscoverUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleDiscover()}
                placeholder="http://my-service:3000"
                className="flex-1 rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              <button onClick={handleDiscover} disabled={discovering || !discoverUrl.trim()}
                className="px-4 py-2.5 rounded-md bg-teal-600 text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {discovering ? 'Buscando...' : 'Descobrir'}
              </button>
            </div>

            {discoverResult && !discoverResult.discovered && (
              <div className="space-y-3">
                <div className={`rounded-lg p-4 text-sm ${discoverResult.service_reachable ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
                  {discoverResult.message}
                  {discoverResult.probe_status && (
                    <p className="text-xs mt-1 text-muted">
                      HTTP {discoverResult.probe_status} | Content-Type: {discoverResult.probe_content_type || 'N/A'}
                    </p>
                  )}
                </div>
                {discoverResult.probe_sample && (
                  <details className="group">
                    <summary className="text-muted text-[10px] uppercase tracking-wider cursor-pointer hover:text-slate-300">Amostra da resposta</summary>
                    <pre className="mt-1 rounded-lg bg-[#0d1117] p-3 text-xs text-slate-300 overflow-x-auto max-h-40">
                      {discoverResult.probe_sample}
                    </pre>
                  </details>
                )}
                {discoverResult.service_reachable && discoverResult.inferred_service && (
                  <div className="rounded-lg bg-surface border border-border p-4 space-y-2">
                    <p className="text-xs text-muted">Sem spec OpenAPI, mas o serviço responde. Deseja salvar manualmente?</p>
                    <p className="text-sm font-semibold text-slate-100 capitalize">{discoverResult.inferred_service.name}</p>
                    <p className="text-xs text-muted">{discoverResult.inferred_service.base_url}</p>
                    {discoverResult.inferred_endpoints?.length > 0 && (
                      <div className="space-y-1 mt-2">
                        {discoverResult.inferred_endpoints.map((ep: any, i: number) => (
                          <div key={i} className="flex items-center gap-2 text-xs">
                            <span className={`px-1.5 py-0.5 rounded font-bold font-mono min-w-[40px] text-center text-[10px] ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>
                              {ep.method}
                            </span>
                            <span className="font-mono text-slate-300">{ep.path}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2 justify-end pt-2">
                      <button onClick={() => { setDiscoverResult(null); setDiscoverUrl(''); }}
                        className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Descartar</button>
                      <button
                        onClick={async () => {
                          setSavingDiscovery(true);
                          try {
                            const svc = await createApiCatalogService({
                              name: discoverResult.inferred_service.name,
                              description: discoverResult.inferred_service.description,
                              base_url: discoverResult.inferred_service.base_url,
                            });
                            for (const ep of discoverResult.inferred_endpoints || []) {
                              await addApiCatalogEndpoint(svc.id, { method: ep.method, path: ep.path, description: ep.description });
                            }
                            await loadDbServices();
                            setShowDiscover(false);
                            setDiscoverUrl('');
                            setDiscoverResult(null);
                          } catch (err) { setDiscoverError((err as Error).message); }
                          finally { setSavingDiscovery(false); }
                        }}
                        disabled={savingDiscovery}
                        className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                        {savingDiscovery ? 'Salvando...' : 'Salvar no Catálogo'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {discoverResult?.discovered && (
              <div className="space-y-3">
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4">
                  <p className="text-sm text-emerald-300 font-semibold">Spec encontrada!</p>
                  <p className="text-xs text-muted mt-1">Fonte: {discoverResult.spec_url}</p>
                </div>
                <div className="rounded-lg bg-surface border border-border p-4 space-y-2">
                  <p className="text-sm font-semibold text-slate-100">{discoverResult.service.name}</p>
                  <p className="text-xs text-muted">{discoverResult.service.description}</p>
                  <p className="text-xs text-accent-light">{discoverResult.total_endpoints} endpoint(s) encontrado(s)</p>
                  <div className="max-h-48 overflow-y-auto space-y-1 mt-2">
                    {discoverResult.endpoints.map((ep: any, i: number) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <span className={`px-1.5 py-0.5 rounded font-bold font-mono min-w-[40px] text-center text-[10px] ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>
                          {ep.method}
                        </span>
                        <span className="font-mono text-slate-300">{ep.path}</span>
                        <span className="text-muted truncate">{ep.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => { setDiscoverResult(null); setDiscoverUrl(''); }}
                    className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Descartar</button>
                  <button onClick={handleSaveDiscovery} disabled={savingDiscovery}
                    className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                    {savingDiscovery ? 'Salvando...' : 'Salvar no Catalogo'}
                  </button>
                </div>
              </div>
            )}

            {!discoverResult && (
              <div className="flex gap-2 justify-end pt-2">
                <button onClick={() => setShowDiscover(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Fechar</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Endpoint Modal */}
      {addEndpointFor && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setAddEndpointFor(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Adicionar Endpoint</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted block mb-1">Metodo *</label>
                <select value={epForm.method} onChange={e => setEpForm(f => ({ ...f, method: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Path *</label>
                <input value={epForm.path} onChange={e => setEpForm(f => ({ ...f, path: e.target.value }))}
                  placeholder="/api/resource/:id"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Descricao</label>
                <input value={epForm.description} onChange={e => setEpForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setAddEndpointFor(null)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleAddEndpoint} disabled={addingEp || !epForm.path}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {addingEp ? 'Adicionando...' : 'Adicionar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-10 h-10 rounded-full text-lg bg-rose-500/15 text-rose-400">!</span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">Excluir API</h3>
                <p className="text-muted text-xs mt-0.5">Todos os endpoints serao removidos.</p>
              </div>
            </div>
            <p className="text-slate-300 text-sm">Excluir <span className="font-semibold text-rose-300">{deleteTarget.name}</span>?</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleDelete} disabled={deleting}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold disabled:opacity-40 transition-colors">
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
