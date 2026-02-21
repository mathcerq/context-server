'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import {
  createResourceVersion,
  disableResource,
  getResource,
  listResourceVersions,
  publishResourceVersion
} from '@/lib/resource-registry-api';

type VersionRow = {
  id: string;
  version: string;
  env: string;
  status: string;
  authType: string;
  timeoutMs: number;
};

const environments = ['LOCAL', 'DEV', 'QA', 'STG', 'PRD'];

export default function ResourceDetailPage({ params }: { params: { resourceKey: string } }) {
  const resourceKey = decodeURIComponent(params.resourceKey);
  const [newVersion, setNewVersion] = useState({ env: 'DEV', version: '' });

  const detailQuery = useQuery({ queryKey: ['resourceDetail', resourceKey], queryFn: () => getResource(resourceKey) });
  const versionsQuery = useQuery({ queryKey: ['resourceVersions', resourceKey], queryFn: () => listResourceVersions(resourceKey) });

  const createVersionMutation = useMutation({
    mutationFn: async () => createResourceVersion(resourceKey, { env: newVersion.env, version: newVersion.version }),
    onSuccess: () => {
      setNewVersion({ env: 'DEV', version: '' });
      versionsQuery.refetch();
      detailQuery.refetch();
    }
  });

  const publishMutation = useMutation({
    mutationFn: async (versionId: string) => publishResourceVersion(resourceKey, versionId),
    onSuccess: () => {
      versionsQuery.refetch();
      detailQuery.refetch();
    }
  });

  const disableMutation = useMutation({
    mutationFn: async () => disableResource(resourceKey),
    onSuccess: () => {
      versionsQuery.refetch();
      detailQuery.refetch();
    }
  });

  const activeVersions = useMemo(() => detailQuery.data?.activeVersions || {}, [detailQuery.data]);

  if (detailQuery.isLoading || versionsQuery.isLoading) {
    return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading resource...</div>;
  }

  if (detailQuery.isError || versionsQuery.isError) {
    return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load resource.</div>;
  }

  const resource = detailQuery.data.resource;
  const versions = versionsQuery.data?.items || [];

  return (
    <section className="space-y-5">
      <PageHeader title={`Resource: ${resource.resourceKey}`} description={`${resource.name} (${resource.type})`} />

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft text-sm">
        <p><strong>Owner:</strong> {resource.ownerTeam}</p>
        <p><strong>Status:</strong> <StatusBadge value={resource.status} /></p>
        <p><strong>Sensitive:</strong> {resource.isSensitive ? 'yes' : 'no'}</p>
        <p><strong>Tags:</strong> {(resource.tags || []).join(', ') || '-'}</p>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="mb-2 text-sm font-semibold">Active versions by env</p>
        <div className="grid gap-2 md:grid-cols-5 text-sm">
          {environments.map((env) => {
            const row = activeVersions[env];
            return (
              <div key={env} className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{env}</p>
                {row ? <p className="font-medium">{row.version}</p> : <p className="text-muted">-</p>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Create draft version</p>
        <div className="mt-2 flex gap-2">
          <select value={newVersion.env} onChange={(e) => setNewVersion((s) => ({ ...s, env: e.target.value }))} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50">
            {environments.map((env) => (
              <option key={env} value={env}>{env}</option>
            ))}
          </select>
          <input value={newVersion.version} onChange={(e) => setNewVersion((s) => ({ ...s, version: e.target.value }))} placeholder="version (ex: 1.0.0)" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50" />
          <button onClick={() => createVersionMutation.mutate()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity">Create</button>
          <button onClick={() => disableMutation.mutate()} className="rounded-lg bg-rose-600 px-4 py-2 text-sm text-white">Disable Resource</button>
        </div>
        {createVersionMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(createVersionMutation.error as Error).message}</p> : null}
        {disableMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(disableMutation.error as Error).message}</p> : null}
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Version</th>
              <th className="pb-2">Env</th>
              <th className="pb-2">Status</th>
              <th className="pb-2">Auth</th>
              <th className="pb-2">Timeout</th>
              <th className="pb-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((version: VersionRow) => (
              <tr key={version.id} className="border-t border-border">
                <td className="py-3 font-medium">
                  <Link href={`/tech/resources/${encodeURIComponent(resourceKey)}/versions/${version.id}`} className="text-accent-light">
                    {version.version}
                  </Link>
                </td>
                <td className="py-3">{version.env}</td>
                <td className="py-3"><StatusBadge value={version.status} /></td>
                <td className="py-3">{version.authType}</td>
                <td className="py-3">{version.timeoutMs}ms</td>
                <td className="py-3">
                  <button
                    onClick={() => publishMutation.mutate(version.id)}
                    disabled={version.status !== 'DRAFT' || publishMutation.isPending}
                    className="rounded-lg bg-sky-700 px-3 py-1 text-xs text-white disabled:opacity-50"
                  >
                    Publish
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
