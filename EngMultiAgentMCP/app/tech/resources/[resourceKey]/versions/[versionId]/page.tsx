'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { getResourceVersion, publishResourceVersion, updateResourceVersion, validateResourceVersion } from '@/lib/resource-registry-api';

export default function ResourceVersionEditorPage({ params }: { params: { resourceKey: string; versionId: string } }) {
  const resourceKey = decodeURIComponent(params.resourceKey);
  const versionId = decodeURIComponent(params.versionId);

  const query = useQuery({ queryKey: ['resourceVersion', resourceKey, versionId], queryFn: () => getResourceVersion(resourceKey, versionId) });

  const [form, setForm] = useState({
    endpointUrl: '',
    authType: 'NONE',
    authRef: '',
    timeoutMs: '3000',
    connection: '{}',
    retry: '{"maxRetries":2,"backoffMs":200,"jitter":true}',
    circuitBreaker: '{"enabled":true,"failureThreshold":5,"resetMs":10000}',
    rateLimit: '{"enabled":false,"rps":0}',
    costModel: '{"unit":"PER_CALL","price":0,"currency":"BRL"}',
    compliance: '{"lgpd":true,"pii":false,"dataResidency":"BR"}',
    observability: '{"otel":true,"logLevel":"INFO","traceSampleRate":0.1}',
    healthcheck: '{"enabled":true,"type":"HTTP","path":"/health","intervalSec":30}',
    notes: ''
  });

  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!query.data || initialized) return;
    setForm({
      endpointUrl: query.data.endpointUrl || '',
      authType: query.data.authType || 'NONE',
      authRef: query.data.authRef || '',
      timeoutMs: String(query.data.timeoutMs ?? 3000),
      connection: JSON.stringify(query.data.connection || {}, null, 2),
      retry: JSON.stringify(query.data.retry || {}, null, 2),
      circuitBreaker: JSON.stringify(query.data.circuitBreaker || {}, null, 2),
      rateLimit: JSON.stringify(query.data.rateLimit || {}, null, 2),
      costModel: JSON.stringify(query.data.costModel || {}, null, 2),
      compliance: JSON.stringify(query.data.compliance || {}, null, 2),
      observability: JSON.stringify(query.data.observability || {}, null, 2),
      healthcheck: JSON.stringify(query.data.healthcheck || {}, null, 2),
      notes: query.data.notes || ''
    });
    setInitialized(true);
  }, [query.data, initialized]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      return updateResourceVersion(resourceKey, versionId, {
        endpointUrl: form.endpointUrl || null,
        authType: form.authType,
        authRef: form.authRef || null,
        timeoutMs: Number(form.timeoutMs || '3000'),
        connection: JSON.parse(form.connection || '{}'),
        retry: JSON.parse(form.retry || '{}'),
        circuitBreaker: JSON.parse(form.circuitBreaker || '{}'),
        rateLimit: JSON.parse(form.rateLimit || '{}'),
        costModel: JSON.parse(form.costModel || '{}'),
        compliance: JSON.parse(form.compliance || '{}'),
        observability: JSON.parse(form.observability || '{}'),
        healthcheck: JSON.parse(form.healthcheck || '{}'),
        notes: form.notes || null
      });
    },
    onSuccess: () => {
      setInitialized(false);
      query.refetch();
    }
  });

  const validateMutation = useMutation({
    mutationFn: async () => validateResourceVersion(resourceKey, versionId)
  });

  const publishMutation = useMutation({
    mutationFn: async () => publishResourceVersion(resourceKey, versionId),
    onSuccess: () => {
      setInitialized(false);
      query.refetch();
    }
  });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading version...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load version.</div>;

  const version = query.data;

  return (
    <section className="space-y-5">
      <Link href={`/tech/resources/${encodeURIComponent(resourceKey)}`} className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; {resourceKey}</Link>
      <PageHeader title={`Version Editor: ${resourceKey}`} description={`Version ${version.version} / ${version.env}`} />

      <div className="card p-4 text-sm">
        <p><strong>Status:</strong> <StatusBadge value={version.status} /></p>
        <p><strong>Created by:</strong> {version.createdBy}</p>
      </div>

      <div className="card p-4">
        <div className="grid gap-2 md:grid-cols-2">
          <input value={form.endpointUrl} onChange={(e) => setForm((s) => ({ ...s, endpointUrl: e.target.value }))} placeholder="endpointUrl" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.timeoutMs} onChange={(e) => setForm((s) => ({ ...s, timeoutMs: e.target.value }))} placeholder="timeoutMs" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.authType} onChange={(e) => setForm((s) => ({ ...s, authType: e.target.value }))} placeholder="authType" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.authRef} onChange={(e) => setForm((s) => ({ ...s, authRef: e.target.value }))} placeholder="authRef (secret ref)" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <textarea value={form.connection} onChange={(e) => setForm((s) => ({ ...s, connection: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="connection JSON" />
          <textarea value={form.retry} onChange={(e) => setForm((s) => ({ ...s, retry: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="retry JSON" />
          <textarea value={form.circuitBreaker} onChange={(e) => setForm((s) => ({ ...s, circuitBreaker: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="circuitBreaker JSON" />
          <textarea value={form.rateLimit} onChange={(e) => setForm((s) => ({ ...s, rateLimit: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="rateLimit JSON" />
          <textarea value={form.costModel} onChange={(e) => setForm((s) => ({ ...s, costModel: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="costModel JSON" />
          <textarea value={form.compliance} onChange={(e) => setForm((s) => ({ ...s, compliance: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="compliance JSON" />
          <textarea value={form.observability} onChange={(e) => setForm((s) => ({ ...s, observability: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="observability JSON" />
          <textarea value={form.healthcheck} onChange={(e) => setForm((s) => ({ ...s, healthcheck: e.target.value }))} className="min-h-28 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="healthcheck JSON" />
        </div>

        <textarea value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} className="mt-3 min-h-20 w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" placeholder="notes" />

        <div className="mt-3 flex gap-2">
          <button onClick={() => saveMutation.mutate()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity">Save Draft</button>
          <button onClick={() => validateMutation.mutate()} className="rounded-lg bg-sky-700 px-4 py-2 text-sm text-white">Validate</button>
          <button onClick={() => publishMutation.mutate()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm text-white">Publish</button>
        </div>

        {saveMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(saveMutation.error as Error).message}</p> : null}
        {validateMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(validateMutation.error as Error).message}</p> : null}
        {publishMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(publishMutation.error as Error).message}</p> : null}

        {validateMutation.data ? (
          <pre className="mt-3 rounded-lg bg-slate-900 p-3 text-xs text-slate-100 overflow-auto">{JSON.stringify(validateMutation.data, null, 2)}</pre>
        ) : null}
      </div>
    </section>
  );
}
