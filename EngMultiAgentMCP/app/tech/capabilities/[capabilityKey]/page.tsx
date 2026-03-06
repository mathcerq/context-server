'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapability } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { JsonEditor } from '@/components/json-editor';
import { Cog, ArrowRight, Database, Code2, ChevronDown, ChevronUp, X, Play, CheckCircle2, XCircle, Loader2, Save, Shield } from 'lucide-react';

const PROXY = '/api/proxy';

function JsonSchemaTable({ schema, title }: { schema: any; title: string }) {
  if (!schema || !schema.properties) return <p className="text-muted text-xs">Nenhum schema definido.</p>;
  const required = schema.required || [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-left">
            <th className="pb-2 pr-4 text-muted uppercase tracking-wide font-semibold">Campo</th>
            <th className="pb-2 pr-4 text-muted uppercase tracking-wide font-semibold">Tipo</th>
            <th className="pb-2 pr-4 text-muted uppercase tracking-wide font-semibold">Obrig.</th>
            <th className="pb-2 text-muted uppercase tracking-wide font-semibold">Descricao</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(schema.properties).map(([key, prop]: [string, any]) => (
            <tr key={key} className="border-b border-border/50">
              <td className="py-2 pr-4 font-mono text-cyan-400">{key}</td>
              <td className="py-2 pr-4 text-slate-300">{prop.type || 'object'}</td>
              <td className="py-2 pr-4">{required.includes(key) ? <span className="text-amber-400">sim</span> : <span className="text-slate-500">nao</span>}</td>
              <td className="py-2 text-slate-400">{prop.description || renderNestedProps(prop)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderNestedProps(prop: any): string {
  if (prop.type === 'object' && prop.properties) {
    return Object.entries(prop.properties).map(([k, v]: [string, any]) => `${k}: ${v.type || 'any'}`).join(', ');
  }
  if (prop.enum) return `enum: ${prop.enum.join(' | ')}`;
  return '-';
}

/** Infer a JSON Schema from a sample data object */
function inferJsonSchema(data: any): any {
  if (data === null || data === undefined) return { type: 'string' };
  if (Array.isArray(data)) {
    return {
      type: 'array',
      items: data.length > 0 ? inferJsonSchema(data[0]) : {},
    };
  }
  if (typeof data === 'object') {
    const properties: Record<string, any> = {};
    const required: string[] = [];
    for (const [key, val] of Object.entries(data)) {
      properties[key] = inferJsonSchema(val);
      // Add a description hint based on the key name
      if (typeof val === 'string') {
        properties[key].description = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      }
      required.push(key);
    }
    return { type: 'object', properties, required };
  }
  if (typeof data === 'number') return Number.isInteger(data) ? { type: 'integer' } : { type: 'number' };
  if (typeof data === 'boolean') return { type: 'boolean' };
  return { type: 'string' };
}

export default function CapabilityDetailPage({ params }: { params: { capabilityKey: string } }) {
  const query = useQuery({ queryKey: ['capabilityDetail', params.capabilityKey], queryFn: () => fetchCapability(params.capabilityKey) });
  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ display_name: '', description: '', domain: '', owner_team: '' });
  const [domains, setDomains] = useState<{ name: string; label: string }[]>([]);
  const [showCode, setShowCode] = useState(false);
  const [expandedVersions, setExpandedVersions] = useState<Set<string>>(new Set());

  // Validation / test state
  const [showValidation, setShowValidation] = useState(false);
  const [validationInputs, setValidationInputs] = useState<Record<string, string>>({});
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState<any>(null);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectMsg, setAutoDetectMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Auth config state
  const [showAuthEditor, setShowAuthEditor] = useState(false);
  const [authForm, setAuthForm] = useState<{ type: string; token: string; username: string; password: string; headerName: string; headerValue: string }>({ type: 'none', token: '', username: '', password: '', headerName: '', headerValue: '' });
  const [savingAuth, setSavingAuth] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/domains?active=true')
      .then(r => r.json())
      .then(d => {
        const items = d.items || [];
        setDomains(items.map((i: any) => ({ name: i.name?.toLowerCase() || i.name, label: i.label || i.name })));
      })
      .catch(() => {});
  }, []);

  // Auto-expand first version
  useEffect(() => {
    const versions = query.data?.versions || [];
    if (versions.length > 0 && expandedVersions.size === 0) {
      setExpandedVersions(new Set([versions[0].capability_version_id]));
    }
  }, [query.data?.versions]);

  const updateCapabilityStatus = async (status: string) => {
    setUpdating(true);
    try {
      // When reverting to DRAFT, also unpublish the active version
      if (status === 'DRAFT' && activeVersion) {
        await fetch(
          `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(activeVersion.version)}/unpublish`,
          { method: 'POST', headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' } }
        );
      }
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

  const toggleVersion = (versionId: string) => {
    setExpandedVersions(prev => {
      const next = new Set(prev);
      if (next.has(versionId)) next.delete(versionId);
      else next.add(versionId);
      return next;
    });
  };

  const openValidation = () => {
    const schema = activeVersion?.input_schema_json;
    const fields: Record<string, string> = {};
    if (schema?.properties) {
      for (const key of Object.keys(schema.properties)) fields[key] = '';
    }
    setValidationInputs(fields);
    setExecResult(null);
    setShowValidation(true);
  };

  const executeValidation = async () => {
    setExecuting(true);
    setExecResult(null);
    try {
      const inputJson: Record<string, any> = {};
      for (const [k, v] of Object.entries(validationInputs)) {
        if (v.trim()) inputJson[k] = v.trim();
      }
      const res = await fetch(`${PROXY}/registry/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        body: JSON.stringify({
          capability_key: params.capabilityKey,
          invocation_source: 'ui_test_console',
          input_json: inputJson,
          requested_by: 'eng-portal',
        }),
      });
      const data = await res.json();
      setExecResult(data);

      // Auto-sync output_schema: if execution succeeded and output has data,
      // compare real fields vs current schema — update if different
      if (data?.output_json && data.status !== 'ERROR') {
        try {
          const raw = data.output_json;
          const sampleData = raw.body || raw.data || raw.result || raw;
          if (sampleData && typeof sampleData === 'object' && !Array.isArray(sampleData)) {
            const realKeys = new Set(Object.keys(sampleData));
            const currentSchema = activeVersion?.output_schema_json;
            const currentKeys = new Set(Object.keys(currentSchema?.properties || {}));
            // Check if schemas differ (different keys)
            const keysMatch = realKeys.size === currentKeys.size && [...realKeys].every(k => currentKeys.has(k));
            if (!keysMatch && realKeys.size > 0) {
              const generatedSchema = inferJsonSchema(sampleData);
              const versions = query.data?.versions || [];
              const av = versions.find((v: any) => v.status === 'DRAFT') || versions.find((v: any) => v.status === 'ACTIVE') || versions[0];
              if (av) {
                // Unpublish if ACTIVE before patching
                if (av.status === 'ACTIVE') {
                  await fetch(
                    `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}/unpublish`,
                    { method: 'POST', headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' } }
                  );
                }
                await fetch(
                  `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}`,
                  {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
                    body: JSON.stringify({ output_schema_json: generatedSchema }),
                  }
                );
                // Re-publish after patching
                await fetch(
                  `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}/publish`,
                  { method: 'POST', headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' } }
                );
                setAutoDetectMsg({ ok: true, text: `Output Schema sincronizado automaticamente (${realKeys.size} campos reais detectados)` });
                query.refetch();
              }
            }
          }
        } catch { /* silent — manual button still available */ }
      }
    } catch (err: any) {
      setExecResult({ status: 'ERROR', error_message: err.message });
    } finally {
      setExecuting(false);
    }
  };

  const autoDetectOutputSchema = async () => {
    if (!execResult?.output_json) return;
    setAutoDetecting(true);
    setAutoDetectMsg(null);
    try {
      // Extract the actual data (may be nested in body/data/result)
      const raw = execResult.output_json;
      const sampleData = raw.body || raw.data || raw.result || raw;
      const generatedSchema = inferJsonSchema(sampleData);

      // Check if active version is DRAFT — only DRAFT can be edited
      const versions = query.data?.versions || [];
      const av = versions.find((v: any) => v.status === 'ACTIVE') || versions[0];
      if (!av) throw new Error('Nenhuma versao encontrada');

      // Unpublish if ACTIVE before patching, then re-publish after
      const wasActive = av.status === 'ACTIVE';
      if (wasActive) {
        await fetch(
          `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}/unpublish`,
          { method: 'POST', headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' } }
        );
      }

      // PATCH the version with the new output_schema
      const res = await fetch(
        `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
          body: JSON.stringify({ output_schema_json: generatedSchema }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }

      // Re-publish if it was active
      if (wasActive) {
        await fetch(
          `${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(av.version)}/publish`,
          { method: 'POST', headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' } }
        );
      }
      setAutoDetectMsg({ ok: true, text: `Output Schema atualizado com ${Object.keys(generatedSchema.properties || {}).length} campos!` });
      query.refetch();
    } catch (err) {
      setAutoDetectMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAutoDetecting(false);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capability...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capability detail.</div>;

  const capability = query.data?.capability;
  const versions = query.data?.versions || [];
  const currentStatus = capability?.status || 'DRAFT';
  const activeVersion = versions.find((v: any) => v.status === 'ACTIVE') || versions[0];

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
                <option value="">Selecione um dominio</option>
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
                <button
                  onClick={startEditing}
                  disabled={updating}
                  className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 disabled:opacity-40 transition-colors"
                >
                  Editar
                </button>
                {currentStatus === 'DRAFT' && (
                  <button
                    onClick={() => updateCapabilityStatus('ACTIVE')}
                    disabled={updating}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                  >
                    Ativar
                  </button>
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

      {/* Funcionamento — How it works */}
      {activeVersion && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Cog size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Funcionamento</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Tipo de Execucao</span>
              <p className="text-slate-100 font-mono mt-1">{activeVersion.execution_type || 'HTTP'}</p>
            </div>
            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Servico</span>
              <p className="text-slate-100 font-mono mt-1">{activeVersion.execution_config_json?.service || '-'}</p>
            </div>
            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Endpoint</span>
              <div className="flex items-center gap-2 mt-1">
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  activeVersion.execution_config_json?.method === 'GET' ? 'bg-emerald-500/20 text-emerald-400' :
                  activeVersion.execution_config_json?.method === 'POST' ? 'bg-blue-500/20 text-blue-400' :
                  activeVersion.execution_config_json?.method === 'PUT' ? 'bg-amber-500/20 text-amber-400' :
                  activeVersion.execution_config_json?.method === 'DELETE' ? 'bg-rose-500/20 text-rose-400' :
                  'bg-slate-500/20 text-slate-400'
                }`}>
                  {activeVersion.execution_config_json?.method || 'GET'}
                </span>
                <span className="text-cyan-400 font-mono text-xs">{activeVersion.execution_config_json?.endpoint || '-'}</span>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Autenticacao</span>
              <div className="flex items-center gap-2 mt-1">
                <Shield size={13} className={activeVersion.execution_config_json?.auth?.type ? 'text-emerald-400' : 'text-slate-600'} />
                <span className={`font-mono text-xs ${activeVersion.execution_config_json?.auth?.type ? 'text-emerald-300' : 'text-slate-500'}`}>
                  {activeVersion.execution_config_json?.auth?.type
                    ? activeVersion.execution_config_json.auth.type === 'bearer' ? 'Bearer Token'
                      : activeVersion.execution_config_json.auth.type === 'basic' ? 'Basic Auth'
                      : activeVersion.execution_config_json.auth.type === 'api-key' ? `API Key (${activeVersion.execution_config_json.auth.headerName || '?'})`
                      : activeVersion.execution_config_json.auth.type
                    : 'Nenhuma'}
                </span>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-600/40 bg-[#111827] px-4 py-3">
            <span className="text-slate-400 text-[10px] uppercase tracking-wide font-semibold">Fluxo</span>
            <div className="flex items-center gap-2 mt-2 text-xs">
              <span className="bg-cyan-500/20 text-cyan-300 px-2 py-1 rounded-md font-mono font-semibold">input</span>
              <ArrowRight size={12} className="text-slate-400" />
              <span className="bg-violet-500/20 text-violet-300 px-2 py-1 rounded-md font-mono font-semibold">{activeVersion.execution_type || 'HTTP'}</span>
              <ArrowRight size={12} className="text-slate-400" />
              <span className="bg-emerald-500/20 text-emerald-300 px-2 py-1 rounded-md font-mono font-semibold">{activeVersion.execution_config_json?.method} {activeVersion.execution_config_json?.endpoint}</span>
              <ArrowRight size={12} className="text-slate-400" />
              <span className="bg-amber-500/20 text-amber-300 px-2 py-1 rounded-md font-mono font-semibold">output</span>
            </div>
          </div>
        </div>
      )}

      {/* Autenticacao */}
      {activeVersion && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Autenticacao</h3>
              {activeVersion.execution_config_json?.auth?.type && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-medium">
                  {activeVersion.execution_config_json.auth.type}
                </span>
              )}
            </div>
            {!showAuthEditor && (
              <button
                onClick={() => {
                  const auth = activeVersion.execution_config_json?.auth || {};
                  setAuthForm({
                    type: auth.type || 'none',
                    token: auth.token || '',
                    username: auth.username || '',
                    password: auth.password || '',
                    headerName: auth.headerName || '',
                    headerValue: auth.headerValue || '',
                  });
                  setAuthMsg(null);
                  setShowAuthEditor(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 transition-colors"
              >
                <Shield size={13} />
                Configurar
              </button>
            )}
          </div>

          {!showAuthEditor && !activeVersion.execution_config_json?.auth?.type && (
            <p className="text-xs text-slate-500">Nenhuma autenticacao configurada. Requests serao feitos sem credenciais.</p>
          )}

          {!showAuthEditor && activeVersion.execution_config_json?.auth?.type && (() => {
            const auth = activeVersion.execution_config_json.auth;
            return (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wide">Tipo</span>
                    <p className="text-emerald-300 font-mono mt-0.5">
                      {auth.type === 'bearer' ? 'Bearer Token' : auth.type === 'basic' ? 'Basic Auth' : auth.type === 'api-key' ? 'API Key' : auth.type}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wide">Credencial</span>
                    <p className="text-slate-300 font-mono mt-0.5 text-xs">
                      {auth.type === 'bearer' ? `${auth.token?.slice(0, 12)}${'*'.repeat(8)}` :
                       auth.type === 'basic' ? `${auth.username} / ****` :
                       auth.type === 'api-key' ? `${auth.headerName}: ${auth.headerValue?.slice(0, 8)}****` : '-'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          {showAuthEditor && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface/50 p-4 space-y-3">
                <div>
                  <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Tipo de Autenticacao</label>
                  <select
                    value={authForm.type}
                    onChange={e => setAuthForm(prev => ({ ...prev, type: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                  >
                    <option value="none">Nenhuma</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="basic">Basic Auth (usuario:senha)</option>
                    <option value="api-key">API Key (header customizado)</option>
                  </select>
                </div>

                {authForm.type === 'bearer' && (
                  <div>
                    <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Token</label>
                    <input
                      type="password"
                      value={authForm.token}
                      onChange={e => setAuthForm(prev => ({ ...prev, token: e.target.value }))}
                      placeholder="eyJhbGciOiJIUzI1NiIs..."
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Sera enviado como: Authorization: Bearer &lt;token&gt;</p>
                  </div>
                )}

                {authForm.type === 'basic' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Usuario</label>
                      <input
                        value={authForm.username}
                        onChange={e => setAuthForm(prev => ({ ...prev, username: e.target.value }))}
                        placeholder="username"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Senha</label>
                      <input
                        type="password"
                        value={authForm.password}
                        onChange={e => setAuthForm(prev => ({ ...prev, password: e.target.value }))}
                        placeholder="password"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                      />
                    </div>
                    <p className="col-span-2 text-[10px] text-slate-500">Sera enviado como: Authorization: Basic base64(usuario:senha)</p>
                  </div>
                )}

                {authForm.type === 'api-key' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Nome do Header</label>
                      <input
                        value={authForm.headerName}
                        onChange={e => setAuthForm(prev => ({ ...prev, headerName: e.target.value }))}
                        placeholder="X-API-Key"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted uppercase tracking-wide font-semibold block mb-1">Valor</label>
                      <input
                        type="password"
                        value={authForm.headerValue}
                        onChange={e => setAuthForm(prev => ({ ...prev, headerValue: e.target.value }))}
                        placeholder="sk-..."
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                      />
                    </div>
                    <p className="col-span-2 text-[10px] text-slate-500">Sera enviado como header customizado na request</p>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    setSavingAuth(true);
                    setAuthMsg(null);
                    try {
                      const existingConfig = activeVersion.execution_config_json || {};
                      let authPayload: Record<string, string> | undefined;
                      if (authForm.type === 'bearer') authPayload = { type: 'bearer', token: authForm.token };
                      else if (authForm.type === 'basic') authPayload = { type: 'basic', username: authForm.username, password: authForm.password };
                      else if (authForm.type === 'api-key') authPayload = { type: 'api-key', headerName: authForm.headerName, headerValue: authForm.headerValue };

                      const newConfig = { ...existingConfig };
                      if (authPayload) newConfig.auth = authPayload;
                      else delete newConfig.auth;

                      const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(params.capabilityKey)}/versions/${encodeURIComponent(activeVersion.version)}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
                        body: JSON.stringify({ execution_config_json: newConfig }),
                      });
                      if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(err.message || `HTTP ${res.status}`);
                      }
                      setAuthMsg({ ok: true, text: 'Autenticacao salva!' });
                      setShowAuthEditor(false);
                      query.refetch();
                    } catch (err) {
                      setAuthMsg({ ok: false, text: (err as Error).message });
                    } finally {
                      setSavingAuth(false);
                    }
                  }}
                  disabled={savingAuth}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-500 disabled:opacity-40 transition-colors"
                >
                  {savingAuth ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  {savingAuth ? 'Salvando...' : 'Salvar Auth'}
                </button>
                <button
                  onClick={() => { setShowAuthEditor(false); setAuthMsg(null); }}
                  className="px-4 py-2 rounded-lg bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors"
                >
                  Cancelar
                </button>
              </div>

              {authMsg && (
                <div className={`rounded-lg px-3 py-2 text-xs ${authMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
                  {authMsg.text}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Validar Capability */}
      {activeVersion && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Play size={16} className="text-violet-400" />
              <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Validar Capability</h3>
            </div>
            {!showValidation && (
              <button
                onClick={openValidation}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 transition-colors"
              >
                <Play size={13} />
                Testar Endpoint
              </button>
            )}
          </div>

          {showValidation && (
            <div className="space-y-4">
              {/* Dynamic input fields from schema */}
              <div className="rounded-xl border border-border bg-surface/50 p-4 space-y-3">
                <p className="text-[10px] text-muted uppercase tracking-wide font-semibold">Dados de Entrada</p>
                {Object.keys(validationInputs).length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhum campo de entrada definido no schema.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {Object.entries(validationInputs).map(([key, val]) => {
                      const schema = activeVersion.input_schema_json;
                      const prop = schema?.properties?.[key] || {};
                      const isRequired = (schema?.required || []).includes(key);
                      return (
                        <div key={key}>
                          <label className="text-[10px] text-muted uppercase tracking-wide flex items-center gap-1">
                            <span className="font-mono text-cyan-400">{key}</span>
                            {isRequired && <span className="text-amber-400">*</span>}
                            <span className="text-slate-600 font-normal">({prop.type || 'string'})</span>
                          </label>
                          <input
                            value={val}
                            onChange={e => setValidationInputs(prev => ({ ...prev, [key]: e.target.value }))}
                            placeholder={prop.description || key}
                            className="w-full mt-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-violet-500/60"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={executeValidation}
                  disabled={executing}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500 disabled:opacity-40 transition-colors"
                >
                  {executing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  {executing ? 'Executando...' : 'Executar'}
                </button>
                <button
                  onClick={() => { setShowValidation(false); setExecResult(null); }}
                  className="px-4 py-2 rounded-lg bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors"
                >
                  Fechar
                </button>
              </div>

              {/* Result */}
              {execResult && (
                <div className={`rounded-xl border p-4 space-y-3 ${
                  execResult.status === 'SUCCEEDED'
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-rose-500/30 bg-rose-500/5'
                }`}>
                  <div className="flex items-center gap-2">
                    {execResult.status === 'SUCCEEDED' ? (
                      <CheckCircle2 size={16} className="text-emerald-400" />
                    ) : (
                      <XCircle size={16} className="text-rose-400" />
                    )}
                    <span className={`text-sm font-semibold ${execResult.status === 'SUCCEEDED' ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {execResult.status}
                    </span>
                    {execResult.duration_ms != null && (
                      <span className="text-[10px] text-muted ml-2">{execResult.duration_ms}ms</span>
                    )}
                    {execResult.execution_id && (
                      <Link
                        href={`/tech/capabilities/executions/${execResult.execution_id}`}
                        className="ml-auto text-[10px] text-violet-400 hover:text-violet-300 transition-colors"
                      >
                        Ver execucao &rarr;
                      </Link>
                    )}
                  </div>

                  {execResult.error_message && (
                    <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2">
                      <p className="text-xs text-rose-300 font-mono">{execResult.error_message}</p>
                      {execResult.error_code && (
                        <p className="text-[10px] text-rose-400 mt-1">Code: {execResult.error_code}</p>
                      )}
                    </div>
                  )}

                  {execResult.output_json && (
                    <div className="space-y-3">
                      <p className="text-[10px] text-muted uppercase tracking-wide font-semibold mb-1">Output</p>
                      <pre className="rounded-lg bg-[#0d0f1a] border border-border p-3 text-[10px] font-mono text-slate-300 overflow-auto max-h-60">
                        {JSON.stringify(execResult.output_json, null, 2)}
                      </pre>

                      {/* Auto-detect output schema button */}
                      {execResult.status === 'SUCCEEDED' && (
                        <div className="flex items-center gap-3">
                          <button
                            onClick={autoDetectOutputSchema}
                            disabled={autoDetecting}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 disabled:opacity-40 transition-colors"
                          >
                            <Database size={13} />
                            {autoDetecting ? 'Gerando...' : 'Atualizar Output Schema'}
                          </button>
                          <span className="text-[10px] text-slate-500">Gera schema automaticamente a partir deste resultado</span>
                        </div>
                      )}
                      {autoDetectMsg && (
                        <div className={`rounded-lg px-3 py-2 text-xs ${autoDetectMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>
                          {autoDetectMsg.text}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Dados de Entrada + Saida */}
      {activeVersion && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Dados de Entrada (Input) */}
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Dados de Entrada</h3>
            </div>
            <JsonSchemaTable schema={activeVersion.input_schema_json} title="Input" />
            {activeVersion.input_schema_json && (
              <details className="group">
                <summary className="text-[10px] text-muted uppercase tracking-wide cursor-pointer hover:text-slate-300 transition-colors">
                  Ver JSON Schema
                </summary>
                <pre className="mt-2 rounded-lg bg-[#0d0f1a] border border-border p-3 text-[10px] font-mono text-slate-400 overflow-auto max-h-40">
                  {JSON.stringify(activeVersion.input_schema_json, null, 2)}
                </pre>
              </details>
            )}
          </div>

          {/* Saida (Output) */}
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Saida</h3>
            </div>
            <JsonSchemaTable schema={activeVersion.output_schema_json} title="Output" />
            {activeVersion.output_schema_json && (
              <details className="group">
                <summary className="text-[10px] text-muted uppercase tracking-wide cursor-pointer hover:text-slate-300 transition-colors">
                  Ver JSON Schema
                </summary>
                <pre className="mt-2 rounded-lg bg-[#0d0f1a] border border-border p-3 text-[10px] font-mono text-slate-400 overflow-auto max-h-40">
                  {JSON.stringify(activeVersion.output_schema_json, null, 2)}
                </pre>
              </details>
            )}
          </div>
        </div>
      )}

      {/* Versions — expanded with full details */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Versoes</h3>
          <button
            onClick={() => setShowCode(!showCode)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-violet-500/40 bg-violet-500/10 text-violet-300 text-xs font-semibold hover:bg-violet-500/20 transition-colors"
          >
            <Code2 size={13} />
            Ver Codigo
          </button>
        </div>
        {versions.length === 0 ? (
          <p className="text-muted text-sm">Nenhuma versao registrada.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v: any) => {
              const isExpanded = expandedVersions.has(v.capability_version_id);
              return (
                <div key={v.capability_version_id} className="rounded-xl border border-border overflow-hidden">
                  <div
                    className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-surface-hover/50 transition-colors"
                    onClick={() => toggleVersion(v.capability_version_id)}
                  >
                    <div className="flex items-center gap-3">
                      {isExpanded ? <ChevronUp size={14} className="text-muted" /> : <ChevronDown size={14} className="text-muted" />}
                      <span className="text-slate-100 font-mono text-sm font-semibold">v{v.version}</span>
                      <StatusBadge value={v.status} />
                      {v.execution_type && <span className="text-[10px] text-slate-500 bg-slate-800 px-2 py-0.5 rounded">{v.execution_type}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      {v.status === 'DRAFT' && (
                        <button
                          onClick={(e) => { e.stopPropagation(); publishVersion(v.version); }}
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

                  {isExpanded && (
                    <div className="border-t border-border bg-surface/50 px-4 py-4 space-y-3">
                      {/* Execution config */}
                      <div className="grid grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide">Tipo</span>
                          <p className="text-slate-200 font-mono mt-0.5">{v.execution_type || '-'}</p>
                        </div>
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide">Servico</span>
                          <p className="text-slate-200 font-mono mt-0.5">{v.execution_config_json?.service || '-'}</p>
                        </div>
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide">Endpoint</span>
                          <p className="text-cyan-400 font-mono mt-0.5">{v.execution_config_json?.method} {v.execution_config_json?.endpoint || '-'}</p>
                        </div>
                      </div>

                      {/* Input / Output schemas inline */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Input Schema</span>
                          {v.input_schema_json ? (
                            <pre className="mt-1 rounded-lg bg-[#0d0f1a] border border-border p-2 text-[10px] font-mono text-slate-400 overflow-auto max-h-32">
                              {JSON.stringify(v.input_schema_json, null, 2)}
                            </pre>
                          ) : <p className="text-slate-500 text-[10px] mt-1">Nao definido</p>}
                        </div>
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide font-semibold">Output Schema</span>
                          {v.output_schema_json ? (
                            <pre className="mt-1 rounded-lg bg-[#0d0f1a] border border-border p-2 text-[10px] font-mono text-slate-400 overflow-auto max-h-32">
                              {JSON.stringify(v.output_schema_json, null, 2)}
                            </pre>
                          ) : <p className="text-slate-500 text-[10px] mt-1">Nao definido</p>}
                        </div>
                      </div>

                      {v.change_log && (
                        <div>
                          <span className="text-muted text-[10px] uppercase tracking-wide">Changelog</span>
                          <p className="text-slate-300 text-xs mt-0.5">{v.change_log}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Code Modal with Monaco Editor */}
      {showCode && activeVersion && (
        <CodeEditorModal
          version={activeVersion}
          capabilityKey={params.capabilityKey}
          onClose={() => setShowCode(false)}
          onSaved={() => query.refetch()}
        />
      )}
    </section>
  );
}

// ─── Code Editor Modal ──────────────────────────────────────────────────────

function CodeEditorModal({ version, capabilityKey, onClose, onSaved }: {
  version: any;
  capabilityKey: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isDraft = version.status === 'DRAFT';
  const [execConfigText, setExecConfigText] = useState(JSON.stringify(version.execution_config_json || {}, null, 2));
  const [inputSchemaText, setInputSchemaText] = useState(JSON.stringify(version.input_schema_json || {}, null, 2));
  const [outputSchemaText, setOutputSchemaText] = useState(JSON.stringify(version.output_schema_json || {}, null, 2));
  const [policyText, setPolicyText] = useState(JSON.stringify(version.policy_bundle_json || {}, null, 2));
  const [aiMetaText, setAiMetaText] = useState(JSON.stringify(version.ai_metadata_json || {}, null, 2));
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const hasPolicy = version.policy_bundle_json && Object.keys(version.policy_bundle_json).length > 0;
  const hasAiMeta = version.ai_metadata_json && Object.keys(version.ai_metadata_json).length > 0;

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const body: Record<string, any> = {
        execution_config_json: JSON.parse(execConfigText),
        input_schema_json: JSON.parse(inputSchemaText),
        output_schema_json: JSON.parse(outputSchemaText),
      };
      if (hasPolicy || policyText !== '{}') body.policy_bundle_json = JSON.parse(policyText);
      if (hasAiMeta || aiMetaText !== '{}') body.ai_metadata_json = JSON.parse(aiMetaText);

      const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(capabilityKey)}/versions/${encodeURIComponent(version.version)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      setSaveMsg({ ok: true, text: 'Salvo!' });
      onSaved();
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-5xl mx-4 max-h-[90vh] flex flex-col rounded-2xl border border-border bg-surface-raised shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Code2 size={16} className="text-violet-400" />
            <h3 className="text-sm font-semibold text-white uppercase tracking-wide">Codigo da Capability</h3>
            <span className="text-[10px] text-muted font-mono">v{version.version}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full ${
              isDraft ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
            }`}>{version.status}</span>
            {!isDraft && <span className="text-[10px] text-muted italic">(read-only)</span>}
          </div>
          <div className="flex items-center gap-2">
            {isDraft && (
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 disabled:opacity-40 transition-colors"
              >
                <Save size={13} />
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            )}
            <button onClick={onClose} className="text-muted hover:text-white transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Save message */}
        {saveMsg && (
          <div className={`mx-6 mt-3 rounded-lg px-3 py-2 text-xs ${saveMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
            {saveMsg.text}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-auto p-6 space-y-5">
          {/* Execution Config */}
          <div>
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">Configuracao de Execucao</h4>
            <JsonEditor value={execConfigText} onChange={setExecConfigText} readOnly={!isDraft} height="120px" />
          </div>

          {/* Input Schema */}
          <div>
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">Input Schema</h4>
            <JsonEditor value={inputSchemaText} onChange={setInputSchemaText} readOnly={!isDraft} height="250px" />
          </div>

          {/* Output Schema */}
          <div>
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">Output Schema</h4>
            <JsonEditor value={outputSchemaText} onChange={setOutputSchemaText} readOnly={!isDraft} height="300px" />
          </div>

          {/* Policy Bundle */}
          {(hasPolicy || isDraft) && (
            <div>
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">Policy Bundle</h4>
              <JsonEditor value={policyText} onChange={setPolicyText} readOnly={!isDraft} height="150px" />
            </div>
          )}

          {/* AI Metadata */}
          {(hasAiMeta || isDraft) && (
            <div>
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">AI Metadata</h4>
              <JsonEditor value={aiMetaText} onChange={setAiMetaText} readOnly={!isDraft} height="150px" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
