'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import {
  createResource,
  createResourceVersion,
  getResource,
  listResources,
  listResourceVersions,
  publishResourceVersion,
  updateResource,
  updateResourceVersion,
} from '@/lib/resource-registry-api';

/* ─── Types ──────────────────────────────────────────────────── */

type ResourceRow = {
  id: string;
  resourceKey: string;
  name: string;
  type: string;
  ownerTeam: string;
  description: string;
  isSensitive: boolean;
  tags: string[];
  dataClass: string;
  status: string;
};

type VersionRow = {
  id: string;
  version: string;
  env: string;
  status: string;
  endpointUrl: string;
  authType: string;
  authRef: string;
  timeoutMs: number;
  connection: Record<string, unknown>;
  retry: Record<string, unknown>;
  circuitBreaker: Record<string, unknown>;
  rateLimit: Record<string, unknown>;
  costModel: Record<string, unknown>;
  compliance: Record<string, unknown>;
  observability: Record<string, unknown>;
  healthcheck: Record<string, unknown>;
  notes: string;
};

/* ─── Constants ──────────────────────────────────────────────── */

const RESOURCE_TYPES = [
  { value: 'HTTP_API', label: 'API HTTP (Outbound)' },
  { value: 'DATABASE', label: 'Database' },
  { value: 'VECTOR_DB', label: 'Vector Database' },
  { value: 'LLM_PROVIDER', label: 'LLM Provider' },
  { value: 'QUEUE', label: 'Message Queue' },
  { value: 'CACHE', label: 'Cache' },
  { value: 'WEBHOOK', label: 'Webhook' },
  { value: 'FILE_STORAGE', label: 'File Storage' },
  { value: 'SECRET', label: 'Secret' },
  { value: 'PROMPT_TEMPLATE', label: 'Prompt Template' },
  { value: 'SERVICE', label: 'Service' },
  { value: 'SDK', label: 'SDK' },
];
const typeValues = RESOURCE_TYPES.map((t) => t.value);

const SUBTYPES = ['LLM', 'REST', 'GraphQL', 'gRPC', 'WebSocket', 'SMTP', 'S3', 'Redis', 'PostgreSQL', 'MongoDB'];

const LLM_PROVIDERS = ['OpenAI', 'Anthropic', 'Google', 'Azure OpenAI', 'AWS Bedrock', 'Cohere', 'Mistral', 'Groq', 'Ollama'];
const LLM_MODELS: Record<string, string[]> = {
  'OpenAI': ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo', 'o1-preview', 'o1-mini'],
  'Anthropic': ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5'],
  'Google': ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash'],
  'Azure OpenAI': ['gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  'AWS Bedrock': ['claude-3.5-sonnet', 'llama-3', 'titan'],
  'Cohere': ['command-r-plus', 'command-r'],
  'Mistral': ['mistral-large', 'mistral-medium', 'mistral-small'],
  'Groq': ['llama-3-70b', 'mixtral-8x7b'],
  'Ollama': ['llama3', 'codellama', 'mistral'],
};

const ENVIRONMENTS = ['LOCAL', 'DEV', 'QA', 'STG', 'PRD'];
const AUTH_TYPES = ['NONE', 'BEARER', 'API_KEY', 'BASIC', 'OAUTH2', 'CUSTOM'];
const AUTH_LABELS: Record<string, string> = { NONE: 'Nenhum', BEARER: 'Bearer Token', API_KEY: 'API Key', BASIC: 'Basic Auth', OAUTH2: 'OAuth 2.0', CUSTOM: 'Custom' };
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];

const INPUT = 'w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';
const SELECT = 'w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';
const LABEL = 'text-slate-300 text-xs font-semibold mb-1 block';
const HINT = 'text-muted text-[10px] mt-1';
const JSON_AREA = 'w-full min-h-[100px] rounded-lg border border-slate-600/40 bg-[#151926] px-3 py-2.5 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 resize-y transition-colors';

/* ─── Drawer Component ───────────────────────────────────────── */

function EditDrawer({
  resourceKey,
  onClose,
  onSaved,
}: {
  resourceKey: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const detailQ = useQuery({ queryKey: ['drawerDetail', resourceKey], queryFn: () => getResource(resourceKey) });
  const versionsQ = useQuery({ queryKey: ['drawerVersions', resourceKey], queryFn: () => listResourceVersions(resourceKey) });

  // Form state
  const [name, setName] = useState('');
  const [rType, setRType] = useState('HTTP_API');
  const [subtype, setSubtype] = useState('');
  const [llmProvider, setLlmProvider] = useState('OpenAI');
  const [llmModel, setLlmModel] = useState('gpt-4o');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [httpMethod, setHttpMethod] = useState('POST');
  const [authType, setAuthType] = useState('NONE');
  const [authRef, setAuthRef] = useState('');
  const [connectionJson, setConnectionJson] = useState('{}');
  const [configJson, setConfigJson] = useState('{}');
  const [metadataJson, setMetadataJson] = useState('{}');
  const [tags, setTags] = useState('');
  const [env, setEnv] = useState('PRD');
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [activeVersionStatus, setActiveVersionStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // Init form from data
  useEffect(() => {
    if (!detailQ.data || initialized) return;
    const r = detailQ.data.resource;
    setName(r.name || '');
    setRType(r.type || 'HTTP_API');
    setTags((r.tags || []).join(', '));

    const subtypeTag = (r.tags || []).find((t: string) => t.startsWith('subtype:'));
    if (subtypeTag) setSubtype(subtypeTag.replace('subtype:', ''));

    const versions = versionsQ.data?.items || [];
    const active: VersionRow | undefined = versions.find((v: VersionRow) => v.status === 'ACTIVE') || versions[0];
    if (active) {
      setActiveVersionId(active.id);
      setActiveVersionStatus(active.status || null);
      setEnv(active.env || 'PRD');
      setEndpointUrl(active.endpointUrl || '');
      setAuthType(active.authType || 'NONE');
      setAuthRef(active.authRef || '');
      setConnectionJson(JSON.stringify(active.connection || {}, null, 2));

      const conn = active.connection || {};
      if (conn.provider) setLlmProvider(String(conn.provider));
      if (conn.model) setLlmModel(String(conn.model));
      if (conn.httpMethod) setHttpMethod(String(conn.httpMethod));

      const config: Record<string, unknown> = {};
      if (active.retry && Object.keys(active.retry).length) config.retry = active.retry;
      if (active.circuitBreaker && Object.keys(active.circuitBreaker).length) config.circuitBreaker = active.circuitBreaker;
      if (active.rateLimit && Object.keys(active.rateLimit).length) config.rateLimit = active.rateLimit;
      config.timeoutMs = active.timeoutMs ?? 15000;
      setConfigJson(JSON.stringify(config, null, 2));

      const meta: Record<string, unknown> = {};
      if (active.costModel && Object.keys(active.costModel).length) meta.costModel = active.costModel;
      if (active.compliance && Object.keys(active.compliance).length) meta.compliance = active.compliance;
      if (active.observability && Object.keys(active.observability).length) meta.observability = active.observability;
      if (active.healthcheck && Object.keys(active.healthcheck).length) meta.healthcheck = active.healthcheck;
      if (active.notes) {
        try { Object.assign(meta, JSON.parse(active.notes)); } catch { meta.notes = active.notes; }
      }
      setMetadataJson(JSON.stringify(meta, null, 2));
    }
    setInitialized(true);
  }, [detailQ.data, versionsQ.data, initialized]);

  // Save mutations
  const saveMutation = useMutation({
    mutationFn: async () => {
      const tagsArr = tags ? tags.split(',').map((v) => v.trim()).filter(Boolean) : [];
      if (subtype && !tagsArr.some((t) => t.startsWith('subtype:'))) tagsArr.push(`subtype:${subtype}`);

      await updateResource(resourceKey, {
        name,
        tags: tagsArr,
        isSensitive: false,
        dataClass: 'INTERNAL',
      });

      let conn: Record<string, unknown> = {};
      try { conn = JSON.parse(connectionJson || '{}'); } catch { /* keep empty */ }
      if (rType === 'LLM_PROVIDER') {
        conn.provider = llmProvider;
        conn.model = llmModel;
      }
      conn.httpMethod = httpMethod;

      let config: Record<string, unknown> = {};
      try { config = JSON.parse(configJson || '{}'); } catch { /* keep empty */ }

      let meta: Record<string, unknown> = {};
      try { meta = JSON.parse(metadataJson || '{}'); } catch { /* keep empty */ }

      const versionPayload = {
        endpointUrl,
        authType,
        authRef: authRef || null,
        timeoutMs: Number(config.timeoutMs || 15000),
        connection: conn,
        retry: config.retry || {},
        circuitBreaker: config.circuitBreaker || {},
        rateLimit: config.rateLimit || {},
        costModel: meta.costModel || {},
        compliance: meta.compliance || {},
        observability: meta.observability || {},
        healthcheck: meta.healthcheck || {},
        notes: JSON.stringify(meta),
      };

      if (activeVersionId && activeVersionStatus === 'DRAFT') {
        // Update existing DRAFT version
        await updateResourceVersion(resourceKey, activeVersionId, versionPayload);
      } else {
        // Create new version (bumps from existing or starts at 1.0.0)
        const versions = versionsQ.data?.items || [];
        const latestVersion = versions[0]?.version || '0.0.0';
        const parts = latestVersion.split('.').map(Number);
        const nextVersion = `${parts[0] || 1}.${(parts[1] || 0) + 1}.0`;
        await createResourceVersion(resourceKey, { ...versionPayload, env, version: versions.length ? nextVersion : '1.0.0' });
      }
    },
    onSuccess: () => onSaved(),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!activeVersionId) return;
      return publishResourceVersion(resourceKey, activeVersionId);
    },
    onSuccess: () => {
      versionsQ.refetch();
      detailQ.refetch();
    },
  });

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (!endpointUrl) throw new Error('Endpoint/URL não definido');
      const headers: Record<string, string> = {};
      if (authType === 'BEARER' && authRef) headers['Authorization'] = `Bearer ${authRef}`;
      if (authType === 'API_KEY' && authRef) headers['x-api-key'] = authRef;
      const res = await fetch(endpointUrl, { method: httpMethod === 'POST' ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(10000) });
      setTestResult({ ok: res.ok, msg: `Status: ${res.status} ${res.statusText}` });
    } catch (err) {
      setTestResult({ ok: false, msg: (err as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const copyId = () => {
    const id = detailQ.data?.resource?.id;
    if (id) { navigator.clipboard.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  const versionStatus = activeVersionStatus;
  const loading = detailQ.isLoading || versionsQ.isLoading;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />

      {/* Drawer */}
      <div className="fixed top-0 right-0 h-full w-full max-w-md z-50 bg-surface-raised border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-slate-100">Editar Resource</h2>
          <button onClick={onClose} className="text-muted hover:text-slate-200 text-lg leading-none transition-colors">&times;</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {loading ? (
            <p className="text-muted text-sm animate-pulse text-center py-10">Carregando...</p>
          ) : (
            <>
              {/* Resource ID */}
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>Resource ID:</span>
                <span className="font-mono text-slate-300">{detailQ.data?.resource?.id}</span>
                <button onClick={copyId} className="ml-auto px-2 py-0.5 rounded border border-border text-[10px] text-muted hover:text-slate-200 transition-colors">
                  {copied ? 'Copiado!' : 'Copiar'}
                </button>
              </div>

              {/* Nome + Tipo */}
              <div className="grid gap-3 grid-cols-[1fr_1fr]">
                <div>
                  <label className={LABEL}>Nome do Resource *</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>Tipo</label>
                  <select value={rType} onChange={(e) => setRType(e.target.value)} className={SELECT}>
                    {RESOURCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
              </div>

              {/* Subtipo */}
              <div>
                <label className={LABEL}>Subtipo</label>
                <select value={subtype} onChange={(e) => setSubtype(e.target.value)} className={SELECT}>
                  <option value="">— Selecione —</option>
                  {SUBTYPES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* LLM Config */}
              {rType === 'LLM_PROVIDER' && (
                <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-accent-light font-semibold">
                    <span className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center text-[10px]">&#9881;</span>
                    Configuração LLM (opcional)
                  </div>
                  <div className="grid gap-3 grid-cols-2">
                    <div>
                      <label className={LABEL}>Provedor</label>
                      <select value={llmProvider} onChange={(e) => { setLlmProvider(e.target.value); setLlmModel((LLM_MODELS[e.target.value] || [])[0] || ''); }} className={SELECT}>
                        {LLM_PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL}>Modelo</label>
                      <select value={llmModel} onChange={(e) => setLlmModel(e.target.value)} className={SELECT}>
                        {(LLM_MODELS[llmProvider] || []).map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <p className={HINT}>Configure se este recurso for uma API de LLM. Provedor e modelo serão usados em Agents e Assistants.</p>
                </div>
              )}

              {/* Endpoint + Method */}
              <div className="grid gap-3 grid-cols-[1fr_120px]">
                <div>
                  <label className={LABEL}>Endpoint/URL *</label>
                  <input value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} placeholder="https://api.example.com/v1/..." className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>Método HTTP</label>
                  <select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value)} className={SELECT}>
                    {HTTP_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <p className={HINT}>Método usado para testar a conexão</p>
                </div>
              </div>

              {/* Auth */}
              <div>
                <label className={LABEL}>Modo de Autenticação</label>
                <select value={authType} onChange={(e) => setAuthType(e.target.value)} className={SELECT}>
                  {AUTH_TYPES.map((a) => <option key={a} value={a}>{AUTH_LABELS[a]}</option>)}
                </select>
              </div>

              {authType !== 'NONE' && (
                <div className="rounded-lg border border-slate-600/30 bg-surface p-4 space-y-2">
                  <label className={LABEL}>
                    {authType === 'BEARER' ? 'Bearer Token' : authType === 'API_KEY' ? 'API Key' : authType === 'BASIC' ? 'Credentials' : 'Auth Reference'}
                  </label>
                  <input type="password" value={authRef} onChange={(e) => setAuthRef(e.target.value)} placeholder="••••••••••••••••••••••••" className={INPUT} />
                  <p className={HINT}>
                    {authType === 'BEARER' && 'Header: Authorization: Bearer [token]'}
                    {authType === 'API_KEY' && 'Header: x-api-key'}
                    {authType === 'BASIC' && 'Formato: user:password'}
                  </p>
                </div>
              )}

              {/* Connection JSON */}
              <div>
                <label className={LABEL}>Connection (JSON)</label>
                <textarea value={connectionJson} onChange={(e) => setConnectionJson(e.target.value)} className={JSON_AREA} />
                <p className={HINT}>Informe host/porta/usuario/senha/database ou uma connectionString</p>
              </div>

              {/* Configuration JSON */}
              <div>
                <label className={LABEL}>Configuration (JSON)</label>
                <textarea value={configJson} onChange={(e) => setConfigJson(e.target.value)} className={JSON_AREA} />
                <p className={HINT}>Parâmetros de runtime ou defaults utilizados pela função</p>
              </div>

              {/* Metadata JSON */}
              <div>
                <label className={LABEL}>Metadata (JSON)</label>
                <textarea value={metadataJson} onChange={(e) => setMetadataJson(e.target.value)} className={JSON_AREA} />
                <p className={HINT}>Documente caminho do script, handler e links úteis</p>
              </div>

              {/* Tags + Ambiente */}
              <div className="grid gap-3 grid-cols-[1fr_140px]">
                <div>
                  <label className={LABEL}>Tags</label>
                  <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="tag1, tag2, tag3" className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>Ambiente</label>
                  <select value={env} onChange={(e) => setEnv(e.target.value)} className={SELECT}>
                    {ENVIRONMENTS.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </div>
              </div>

              {/* Test Connection */}
              <div className="flex items-center gap-3">
                <button
                  onClick={handleTest}
                  disabled={testing || !endpointUrl}
                  className="px-4 py-2 rounded-lg border border-slate-600/40 text-xs text-slate-200 font-semibold hover:bg-surface-hover transition-colors disabled:opacity-40"
                >
                  {testing ? 'Testando...' : 'Testar Conexão'}
                </button>
                {testResult && (
                  <span className={`text-xs ${testResult.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {testResult.ok ? '✓' : '✗'} {testResult.msg}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {!loading && (
          <div className="px-5 py-4 border-t border-border space-y-2">
            {saveMutation.isError && <p className="text-rose-400 text-xs">{(saveMutation.error as Error).message}</p>}
            <div className="flex items-center gap-3">
              <button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                className="flex-1 px-4 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Salvando...' : 'Salvar Alterações'}
              </button>
              {activeVersionId && versionStatus === 'DRAFT' && (
                <button
                  onClick={() => publishMutation.mutate()}
                  disabled={publishMutation.isPending}
                  className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {publishMutation.isPending ? 'Publicando...' : 'Publicar'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/* ─── Main Page ──────────────────────────────────────────────── */

export default function ResourcesPage() {
  const [q, setQ] = useState('');
  const [filterType, setFilterType] = useState('');
  const [owner, setOwner] = useState('');
  const [tag, setTag] = useState('');
  const [drawerKey, setDrawerKey] = useState<string | null>(null);

  const [form, setForm] = useState({
    resourceKey: '',
    name: '',
    type: 'HTTP_API',
    ownerTeam: '',
    description: '',
    tags: '',
    isSensitive: false,
    dataClass: 'INTERNAL',
  });

  const queryKey = useMemo(() => ['resourceList', q, filterType, owner, tag], [q, filterType, owner, tag]);
  const query = useQuery({
    queryKey,
    queryFn: () => listResources({ q, type: filterType || undefined, owner: owner || undefined, tag: tag || undefined }),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      return createResource({
        resourceKey: form.resourceKey,
        name: form.name,
        type: form.type,
        ownerTeam: form.ownerTeam,
        description: form.description || null,
        tags: form.tags ? form.tags.split(',').map((v) => v.trim()).filter(Boolean) : [],
        isSensitive: form.isSensitive,
        dataClass: form.dataClass,
      });
    },
    onSuccess: () => {
      setForm({ resourceKey: '', name: '', type: 'HTTP_API', ownerTeam: '', description: '', tags: '', isSensitive: false, dataClass: 'INTERNAL' });
      query.refetch();
    },
  });

  const openDrawer = (key: string) => setDrawerKey(key);
  const closeDrawer = () => setDrawerKey(null);
  const handleSaved = () => {
    closeDrawer();
    query.refetch();
  };

  return (
    <section className="space-y-5">
      <PageHeader title="Resources" description="Cadastro e listagem de recursos do Resource Registry" />

      {/* Filters */}
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold text-slate-100">Filtros</p>
        <div className="mt-3 grid gap-2 md:grid-cols-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome/key" className={INPUT} />
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={SELECT}>
            <option value="">Todos os tipos</option>
            {typeValues.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Owner" className={INPUT} />
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Tag" className={INPUT} />
        </div>
      </div>

      {/* Create */}
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold text-slate-100">Novo Resource</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input value={form.resourceKey} onChange={(e) => setForm((s) => ({ ...s, resourceKey: e.target.value }))} placeholder="resourceKey" className={INPUT} />
          <input value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} placeholder="name" className={INPUT} />
          <input value={form.ownerTeam} onChange={(e) => setForm((s) => ({ ...s, ownerTeam: e.target.value }))} placeholder="ownerTeam" className={INPUT} />
          <select value={form.type} onChange={(e) => setForm((s) => ({ ...s, type: e.target.value }))} className={SELECT}>
            {RESOURCE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <input value={form.dataClass} onChange={(e) => setForm((s) => ({ ...s, dataClass: e.target.value }))} placeholder="dataClass" className={INPUT} />
          <input value={form.tags} onChange={(e) => setForm((s) => ({ ...s, tags: e.target.value }))} placeholder="tags (csv)" className={INPUT} />
          <input value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} placeholder="description" className={`${INPUT} md:col-span-2`} />
          <label className="flex items-center gap-2 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 cursor-pointer">
            <input type="checkbox" checked={form.isSensitive} onChange={(e) => setForm((s) => ({ ...s, isSensitive: e.target.checked }))} className="accent-accent w-4 h-4" />
            Sensitive
          </label>
        </div>
        {createMutation.isError && <p className="mt-2 text-sm text-rose-300">{(createMutation.error as Error).message}</p>}
        <button
          onClick={() => createMutation.mutate()}
          disabled={createMutation.isPending}
          className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {createMutation.isPending ? 'Criando...' : 'Criar'}
        </button>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        {query.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Carregando recursos...</p>
        ) : query.isError ? (
          <p className="text-rose-300 text-sm py-4 text-center">{(query.error as Error).message}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Key</th>
                <th className="pb-2 px-2">Name</th>
                <th className="pb-2 px-2">Type</th>
                <th className="pb-2 px-2">Owner</th>
                <th className="pb-2 px-2">Tags</th>
                <th className="pb-2 px-2">Status</th>
                <th className="pb-2 px-2"></th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.items || []).map((resource: ResourceRow) => (
                <tr key={resource.id} className="border-t border-border hover:bg-surface-hover/30 transition-colors">
                  <td className="py-3 px-2 font-medium">
                    <button onClick={() => openDrawer(resource.resourceKey)} className="text-accent-light hover:underline text-left">
                      {resource.resourceKey}
                    </button>
                  </td>
                  <td className="py-3 px-2 text-slate-300">{resource.name}</td>
                  <td className="py-3 px-2">
                    <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-xs font-medium">{resource.type}</span>
                  </td>
                  <td className="py-3 px-2 text-slate-300">{resource.ownerTeam}</td>
                  <td className="py-3 px-2 text-xs text-muted">{(resource.tags || []).join(', ') || '—'}</td>
                  <td className="py-3 px-2"><StatusBadge value={resource.status} /></td>
                  <td className="py-3 px-2">
                    <button
                      onClick={() => openDrawer(resource.resourceKey)}
                      className="px-2.5 py-1 rounded text-xs font-semibold bg-slate-500/20 text-slate-300 hover:bg-slate-500/30 transition-colors"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {(query.data?.items || []).length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-muted text-sm">Nenhum recurso encontrado.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Drawer */}
      {drawerKey && (
        <EditDrawer resourceKey={drawerKey} onClose={closeDrawer} onSaved={handleSaved} />
      )}
    </section>
  );
}
