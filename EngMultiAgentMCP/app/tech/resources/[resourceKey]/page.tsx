'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import {
  createResourceVersion,
  getResource,
  listResourceVersions,
  publishResourceVersion,
  updateResource,
  updateResourceVersion,
  validateResourceVersion,
} from '@/lib/resource-registry-api';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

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

/* ─── Constants ─────────────────────────────────────────────────────────────── */

const TYPES = [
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
  { value: 'A2A_AGENT', label: 'A2A Agent' },
];

const LLM_PROVIDERS = ['OpenAI', 'Anthropic', 'Google', 'Azure OpenAI', 'AWS Bedrock', 'Cohere', 'Mistral', 'Groq', 'Ollama'];
const LLM_MODELS: Record<string, string[]> = {
  'OpenAI': ['GPT-4o (Flagship)', 'GPT-4o-mini', 'GPT-4-turbo', 'GPT-3.5-turbo', 'o1-preview', 'o1-mini'],
  'Anthropic': ['Claude 4 Opus', 'Claude 4 Sonnet', 'Claude 3.5 Haiku'],
  'Google': ['Gemini 2.0 Flash', 'Gemini 1.5 Pro', 'Gemini 1.5 Flash'],
  'Azure OpenAI': ['GPT-4o', 'GPT-4-turbo', 'GPT-3.5-turbo'],
  'AWS Bedrock': ['Claude 3.5 Sonnet', 'Llama 3', 'Titan'],
  'Cohere': ['Command R+', 'Command R'],
  'Mistral': ['Mistral Large', 'Mistral Medium', 'Mistral Small'],
  'Groq': ['Llama 3 70B', 'Mixtral 8x7B'],
  'Ollama': ['llama3', 'codellama', 'mistral'],
};

const ENVIRONMENTS = ['LOCAL', 'DEV', 'QA', 'STG', 'PRD'];
const ENV_LABELS: Record<string, string> = { LOCAL: 'Local', DEV: 'Development', QA: 'Quality Assurance', STG: 'Staging', PRD: 'Production' };
const SENSITIVITY = ['Baixa', 'Média', 'Alta'];
const VISIBILITY = ['Público', 'Apenas Project', 'Restrito'];
const AUTH_TYPES = ['NONE', 'API_KEY', 'BASIC', 'OAUTH2_CLIENT_CREDENTIALS', 'JWT', 'MTLS', 'CUSTOM'];
const AUTH_LABELS: Record<string, string> = { NONE: 'Nenhum', API_KEY: 'API Key', BASIC: 'Basic Auth', OAUTH2_CLIENT_CREDENTIALS: 'OAuth 2.0 (Client Credentials)', JWT: 'JWT / Bearer Token', MTLS: 'mTLS', CUSTOM: 'Custom' };
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'];

const INPUT_CLS = 'w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';
const SELECT_CLS = 'w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';
const LABEL_CLS = 'text-slate-300 text-xs font-semibold mb-1 block';
const SUBLABEL_CLS = 'text-muted text-[10px] mt-1';
const SECTION_CLS = 'rounded-2xl border border-border bg-surface-raised p-5 shadow-soft space-y-4';
const JSON_CLS = 'w-full min-h-[120px] rounded-lg border border-slate-600/40 bg-[#151926] px-3 py-2.5 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 resize-y transition-colors';

/* ─── Page ──────────────────────────────────────────────────────────────────── */

export default function ResourceDetailPage({ params }: { params: { resourceKey: string } }) {
  const resourceKey = decodeURIComponent(params.resourceKey);

  const detailQuery = useQuery({ queryKey: ['resourceDetail', resourceKey], queryFn: () => getResource(resourceKey) });
  const versionsQuery = useQuery({ queryKey: ['resourceVersions', resourceKey], queryFn: () => listResourceVersions(resourceKey) });

  // Resource-level form
  const [name, setName] = useState('');
  const [type, setType] = useState('HTTP_API');
  const [subtype, setSubtype] = useState('');
  const [ownerTeam, setOwnerTeam] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [dataClass, setDataClass] = useState('Média');
  const [isSensitive, setIsSensitive] = useState(false);
  const [visibility, setVisibility] = useState('Apenas Project');

  // LLM config
  const [llmProvider, setLlmProvider] = useState('OpenAI');
  const [llmModel, setLlmModel] = useState('GPT-4o (Flagship)');

  // Version-level form
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [versionEnv, setVersionEnv] = useState('DEV');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [httpMethod, setHttpMethod] = useState('GET');
  const [authType, setAuthType] = useState('NONE');
  const [authRef, setAuthRef] = useState('');
  const [connectionJson, setConnectionJson] = useState('{\n  "endpoint": ""\n}');
  const [configJson, setConfigJson] = useState('{}');
  const [metadataJson, setMetadataJson] = useState('{}');
  const [timeoutMs, setTimeoutMs] = useState('15000');

  // Test connection
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // Copy ID state
  const [copied, setCopied] = useState(false);

  const [initialized, setInitialized] = useState(false);

  // Initialize form from loaded data
  useEffect(() => {
    if (!detailQuery.data || initialized) return;
    const r = detailQuery.data.resource;
    setName(r.name || '');
    setType(r.type || 'HTTP_API');
    setOwnerTeam(r.ownerTeam || '');
    setDescription(r.description || '');
    setTags((r.tags || []).join(', '));
    setIsSensitive(r.isSensitive || false);

    // Derive subtype/sensitivity/visibility from tags/dataClass
    const subtypeTag = (r.tags || []).find((t: string) => t.startsWith('subtype:'));
    if (subtypeTag) setSubtype(subtypeTag.replace('subtype:', ''));
    const dc = r.dataClass || 'INTERNAL';
    setDataClass(dc === 'CONFIDENTIAL' ? 'Alta' : dc === 'PUBLIC' ? 'Baixa' : 'Média');
    setVisibility(r.isSensitive ? 'Restrito' : 'Apenas Project');

    // Load active version if available
    const versions = versionsQuery.data?.items || [];
    const active = versions.find((v: VersionRow) => v.status === 'ACTIVE') || versions[0];
    if (active) {
      setActiveVersionId(active.id);
      setVersionEnv(active.env || 'DEV');
      setEndpointUrl(active.endpointUrl || '');
      setAuthType(active.authType || 'NONE');
      setAuthRef(active.authRef || '');
      setTimeoutMs(String(active.timeoutMs ?? 15000));
      setConnectionJson(JSON.stringify(active.connection || {}, null, 2));

      // Extract LLM config from connection
      const conn = active.connection || {};
      if (conn.provider) setLlmProvider(String(conn.provider));
      if (conn.model) setLlmModel(String(conn.model));
      if (conn.httpMethod) setHttpMethod(String(conn.httpMethod));

      // Build config from retry/circuitBreaker/rateLimit
      const config: Record<string, unknown> = {};
      if (active.endpointUrl) config.baseUrl = active.endpointUrl.replace(/\/[^/]*$/, '');
      config.timeoutMs = active.timeoutMs ?? 15000;
      if (active.retry && Object.keys(active.retry).length) config.retry = active.retry;
      if (active.circuitBreaker && Object.keys(active.circuitBreaker).length) config.circuitBreaker = active.circuitBreaker;
      if (active.rateLimit && Object.keys(active.rateLimit).length) config.rateLimit = active.rateLimit;
      setConfigJson(JSON.stringify(config, null, 2));

      // Build metadata from costModel/compliance/observability/healthcheck/notes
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
  }, [detailQuery.data, versionsQuery.data, initialized]);

  // Save resource metadata
  const saveResourceMutation = useMutation({
    mutationFn: async () => {
      const tagsArr = tags ? tags.split(',').map(v => v.trim()).filter(Boolean) : [];
      if (subtype && !tagsArr.some(t => t.startsWith('subtype:'))) tagsArr.push(`subtype:${subtype}`);
      return updateResource(resourceKey, {
        name,
        ownerTeam,
        description,
        tags: tagsArr,
        isSensitive: visibility === 'Restrito',
        dataClass: dataClass === 'Alta' ? 'CONFIDENTIAL' : dataClass === 'Baixa' ? 'PUBLIC' : 'INTERNAL',
      });
    },
    onSuccess: () => detailQuery.refetch(),
  });

  // Save version
  const saveVersionMutation = useMutation({
    mutationFn: async () => {
      // Build connection with LLM config if applicable
      let conn: Record<string, unknown> = {};
      try { conn = JSON.parse(connectionJson || '{}'); } catch { /* keep empty */ }
      if (type === 'LLM_PROVIDER') {
        conn.provider = llmProvider;
        conn.model = llmModel;
      }
      conn.httpMethod = httpMethod;

      // Parse config
      let config: Record<string, unknown> = {};
      try { config = JSON.parse(configJson || '{}'); } catch { /* keep empty */ }

      // Parse metadata
      let meta: Record<string, unknown> = {};
      try { meta = JSON.parse(metadataJson || '{}'); } catch { /* keep empty */ }

      const payload = {
        endpointUrl,
        authType,
        authRef: authRef || null,
        timeoutMs: Number(timeoutMs || '15000'),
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

      if (activeVersionId) {
        return updateResourceVersion(resourceKey, activeVersionId, payload);
      } else {
        return createResourceVersion(resourceKey, { ...payload, env: versionEnv, version: '1.0.0' });
      }
    },
    onSuccess: () => {
      versionsQuery.refetch();
      detailQuery.refetch();
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!activeVersionId) return;
      return publishResourceVersion(resourceKey, activeVersionId);
    },
    onSuccess: () => {
      versionsQuery.refetch();
      detailQuery.refetch();
    },
  });

  const handleSaveAll = async () => {
    await saveResourceMutation.mutateAsync();
    await saveVersionMutation.mutateAsync();
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const url = endpointUrl;
      if (!url) throw new Error('Endpoint/URL não definido');
      const headers: Record<string, string> = {};
      if (authType === 'JWT' && authRef) headers['Authorization'] = `Bearer ${authRef}`;
      if (authType === 'API_KEY' && authRef) headers['x-api-key'] = authRef;

      const fetchOpts: RequestInit = { method: httpMethod === 'POST' ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(10000) };

      // For LLM providers, send a minimal chat completions body
      if (type === 'LLM_PROVIDER' && httpMethod === 'POST') {
        let model = 'gpt-4o';
        try { const conn = JSON.parse(connectionJson); if (conn.model) model = conn.model; } catch {}
        headers['Content-Type'] = 'application/json';
        fetchOpts.body = JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 5,
        });
      }

      const res = await fetch(url, fetchOpts);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const content = data?.choices?.[0]?.message?.content;
        setTestResult({ ok: true, message: content ? `Status: ${res.status} OK — "${content}"` : `Status: ${res.status} ${res.statusText}` });
      } else {
        const errText = await res.text().catch(() => '');
        setTestResult({ ok: false, message: `Status: ${res.status} ${res.statusText}${errText ? ` — ${errText.slice(0, 200)}` : ''}` });
      }
    } catch (err) {
      setTestResult({ ok: false, message: (err as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const copyId = () => {
    const id = detailQuery.data?.resource?.id;
    if (id) { navigator.clipboard.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  if (detailQuery.isLoading || versionsQuery.isLoading) {
    return <div className="card p-6 text-center text-muted text-sm animate-pulse">Loading resource...</div>;
  }
  if (detailQuery.isError) {
    return <div className="card p-6 text-center text-rose-300 text-sm">Failed to load resource.</div>;
  }

  const resource = detailQuery.data.resource;
  const versionStatus = versionsQuery.data?.items?.find((v: VersionRow) => v.id === activeVersionId)?.status;

  const anyError = saveResourceMutation.isError || saveVersionMutation.isError;
  const anyErrorMsg = (saveResourceMutation.error as Error)?.message || (saveVersionMutation.error as Error)?.message;

  return (
    <section className="space-y-5">
      <Link href="/tech/resources" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Resources</Link>
      <PageHeader title="Edit Resource" description="" />

      {/* Resource ID */}
      <div className="flex items-center gap-3">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-xs">
          <span className="text-muted">Resource ID</span>{' '}
          <span className="text-slate-200 font-mono">{resource.id}</span>
        </span>
        <button onClick={copyId} className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-xs text-muted hover:text-slate-200 transition-colors">
          {copied ? 'Copiado!' : 'Copy'}
        </button>
        <div className="ml-auto">
          <StatusBadge value={resource.status} />
        </div>
      </div>

      {/* Name + Type */}
      <div className={SECTION_CLS}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLS}>Resource Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Tipo</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className={SELECT_CLS}>
              {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={LABEL_CLS}>Subtipo</label>
          <input value={subtype} onChange={(e) => setSubtype(e.target.value)} placeholder="Ex: LLM, REST, GraphQL..." className={INPUT_CLS} />
        </div>

        {/* LLM Config — conditional */}
        {type === 'LLM_PROVIDER' && (
          <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs text-accent-light font-semibold">
              <span className="w-4 h-4 rounded-full bg-accent/20 flex items-center justify-center text-[10px]">⚙</span>
              Configuração LLM (opcional)
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLS}>Provedor</label>
                <select value={llmProvider} onChange={(e) => { setLlmProvider(e.target.value); setLlmModel((LLM_MODELS[e.target.value] || [])[0] || ''); }} className={SELECT_CLS}>
                  {LLM_PROVIDERS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Modelo</label>
                <select value={llmModel} onChange={(e) => setLlmModel(e.target.value)} className={SELECT_CLS}>
                  {(LLM_MODELS[llmProvider] || []).map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>
            <p className={SUBLABEL_CLS}>Configure se este recurso for uma API de LLM. O provedor e modelo serão usados automaticamente em Agents e Assistants.</p>
          </div>
        )}
      </div>

      {/* Endpoint + Method */}
      <div className={SECTION_CLS}>
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <div>
            <label className={LABEL_CLS}>Endpoint/URL</label>
            <input value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} placeholder="https://api.example.com/v1/..." className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Método HTTP</label>
            <select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value)} className={SELECT_CLS}>
              {HTTP_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <p className={SUBLABEL_CLS}>Método HTTP usado para testar a conexão com o recurso</p>
          </div>
        </div>
        <div>
          <label className={LABEL_CLS}>Project</label>
          <input value={ownerTeam} onChange={(e) => setOwnerTeam(e.target.value)} placeholder="Nome do projeto" className={INPUT_CLS} />
          <p className={SUBLABEL_CLS}>Associe este recurso a um projeto para melhor organização</p>
        </div>
      </div>

      {/* Governança e Segurança */}
      <div className={SECTION_CLS}>
        <h3 className="text-slate-100 text-sm font-semibold">Governança e Segurança</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={LABEL_CLS}>Ambiente</label>
            <select value={versionEnv} onChange={(e) => setVersionEnv(e.target.value)} className={SELECT_CLS}>
              {ENVIRONMENTS.map(e => <option key={e} value={e}>{ENV_LABELS[e] || e}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Sensibilidade</label>
            <select value={dataClass} onChange={(e) => setDataClass(e.target.value)} className={SELECT_CLS}>
              {SENSITIVITY.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <p className={SUBLABEL_CLS}>Nível de sensibilidade dos dados</p>
          </div>
          <div>
            <label className={LABEL_CLS}>Visibilidade</label>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value)} className={SELECT_CLS}>
              {VISIBILITY.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
            <p className={SUBLABEL_CLS}>Quem pode visualizar este recurso</p>
          </div>
        </div>
      </div>

      {/* Autenticação */}
      <div className={SECTION_CLS}>
        <div>
          <label className={LABEL_CLS}>Modo de Autenticação</label>
          <select value={authType} onChange={(e) => setAuthType(e.target.value)} className={SELECT_CLS}>
            {AUTH_TYPES.map(a => <option key={a} value={a}>{AUTH_LABELS[a] || a}</option>)}
          </select>
        </div>

        {authType !== 'NONE' && (
          <div className="rounded-lg border border-slate-600/30 bg-surface-raised p-4 space-y-2">
            <label className={LABEL_CLS}>
              {authType === 'JWT' ? 'Bearer Token' : authType === 'API_KEY' ? 'API Key' : authType === 'BASIC' ? 'Credentials' : 'Auth Reference'}
            </label>
            <input
              type="password"
              value={authRef}
              onChange={(e) => setAuthRef(e.target.value)}
              placeholder="••••••••••••••••••••••••••••••"
              className={INPUT_CLS}
            />
            <p className={SUBLABEL_CLS}>
              {authType === 'JWT' && 'Token será enviado no header: Authorization: Bearer [token]'}
              {authType === 'API_KEY' && 'Key será enviada no header: x-api-key'}
              {authType === 'BASIC' && 'Credenciais no formato user:password'}
            </p>
          </div>
        )}
      </div>

      {/* JSON Editors */}
      <div className={SECTION_CLS}>
        <div>
          <label className={LABEL_CLS}>Connection (JSON)</label>
          <textarea value={connectionJson} onChange={(e) => setConnectionJson(e.target.value)} className={JSON_CLS} />
          <p className={SUBLABEL_CLS}>Informe host/porta/usuario/schema/database ou uma connectionString.</p>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className={SECTION_CLS}>
          <label className={LABEL_CLS}>Configuration (JSON)</label>
          <textarea value={configJson} onChange={(e) => setConfigJson(e.target.value)} className={JSON_CLS} />
          <p className={SUBLABEL_CLS}>Use este campo para parâmetros do runtime ou defaults utilizados pela função.</p>
        </div>
        <div className={SECTION_CLS}>
          <label className={LABEL_CLS}>Metadata (JSON)</label>
          <textarea value={metadataJson} onChange={(e) => setMetadataJson(e.target.value)} className={JSON_CLS} />
          <p className={SUBLABEL_CLS}>Documente caminho do script, handler exportado e links úteis (docs, CLI).</p>
        </div>
      </div>

      {/* Save + Publish */}
      <div className={SECTION_CLS}>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={handleSaveAll}
            disabled={saveResourceMutation.isPending || saveVersionMutation.isPending}
            className="px-5 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {(saveResourceMutation.isPending || saveVersionMutation.isPending) ? 'Salvando...' : 'Salvar Alterações'}
          </button>
          {activeVersionId && versionStatus === 'DRAFT' && (
            <button
              onClick={() => publishMutation.mutate()}
              disabled={publishMutation.isPending}
              className="px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {publishMutation.isPending ? 'Publicando...' : 'Publicar Versão'}
            </button>
          )}
          {!activeVersionId && (
            <span className="text-muted text-xs">Nenhuma versão encontrada — ao salvar, uma versão 1.0.0 será criada automaticamente.</span>
          )}
        </div>
        {anyError && <p className="text-rose-300 text-xs mt-2">{anyErrorMsg}</p>}
        {publishMutation.isError && <p className="text-rose-300 text-xs mt-2">{(publishMutation.error as Error).message}</p>}
      </div>

      {/* Testar Conexão */}
      <div className={SECTION_CLS}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-slate-100 text-sm font-semibold">Testar Conexão</h3>
            <p className={SUBLABEL_CLS}>Verifique se o recurso está acessível</p>
          </div>
          <button
            onClick={handleTestConnection}
            disabled={testing || !endpointUrl}
            className="px-4 py-2 rounded-lg bg-surface border border-border text-sm text-slate-200 font-semibold hover:bg-surface-raised transition-colors disabled:opacity-40"
          >
            {testing ? 'Testando...' : 'Testar Agora'}
          </button>
        </div>
        {testResult && (
          <div className={`rounded-lg p-3 text-sm ${testResult.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
            {testResult.ok ? '✓ ' : '✗ '}{testResult.message}
          </div>
        )}
      </div>
    </section>
  );
}
