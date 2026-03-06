'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { listTasks, getTask, getStats } from '@/lib/a2a-api';

type TaskRow = {
  id: string;
  context_id: string;
  domain_code: string;
  status: string;
  title: string;
  mcp_session_id: string;
  created_at: string;
  updated_at: string;
};

type TaskDetail = TaskRow & {
  mcp_app_id: string;
  messages_json: Array<{ role: string; parts: Array<{ type: string; text?: string }> }>;
  artifacts_json: unknown[];
  metadata_json: Record<string, unknown>;
  remote_agent_url: string;
};

const CARD = 'rounded-2xl border border-border bg-surface-raised p-5 shadow-soft';
const INPUT = 'w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 transition-colors';
const SELECT = 'rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/60 transition-colors';

const STATUS_COLORS: Record<string, string> = {
  completed: 'bg-emerald-500/20 text-emerald-300',
  working: 'bg-amber-500/20 text-amber-300',
  failed: 'bg-rose-500/20 text-rose-300',
  canceled: 'bg-slate-500/20 text-slate-400',
  rejected: 'bg-rose-500/20 text-rose-400',
  'input-required': 'bg-blue-500/20 text-blue-300',
};

function formatDate(iso: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function A2ATasksPage() {
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const limit = 30;

  const queryKey = useMemo(() => ['a2a-tasks', domain, status, page], [domain, status, page]);
  const tasksQ = useQuery({
    queryKey,
    queryFn: () => listTasks({ domain: domain || undefined, status: status || undefined, limit, offset: page * limit }),
  });

  const statsQ = useQuery({
    queryKey: ['a2a-stats'],
    queryFn: getStats,
  });

  const detailQ = useQuery({
    queryKey: ['a2a-task-detail', selectedTaskId],
    queryFn: () => getTask(selectedTaskId!),
    enabled: !!selectedTaskId,
    gcTime: 0,
  });

  const tasks: TaskRow[] = tasksQ.data?.items || [];
  const total: number = tasksQ.data?.total || 0;
  const stats = statsQ.data;

  // Extract unique domains from stats for filter
  const domains: string[] = (stats?.byDomain || []).map((d: { domain_code: string }) => d.domain_code);

  return (
    <section className="space-y-5 max-w-full overflow-hidden">
      <PageHeader
        title="A2A Tasks"
        description="Monitoramento de tarefas A2A — tasks criadas via protocolo Agent-to-Agent."
      />

      {/* Stats bar */}
      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={CARD}>
            <span className="text-muted text-[10px] uppercase tracking-wider">Total de Tasks</span>
            <p className="text-2xl font-bold text-slate-100 mt-1">{stats.total}</p>
          </div>
          {(stats.byStatus || []).slice(0, 3).map((s: { status: string; count: number }) => (
            <div key={s.status} className={CARD}>
              <span className="text-muted text-[10px] uppercase tracking-wider">{s.status}</span>
              <p className="text-2xl font-bold text-slate-100 mt-1">{s.count}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className={CARD}>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[150px]">
            <label className="text-slate-300 text-xs font-semibold mb-1 block">Domínio</label>
            <select value={domain} onChange={(e) => { setDomain(e.target.value); setPage(0); }} className={SELECT + ' w-full'}>
              <option value="">Todos</option>
              {domains.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[150px]">
            <label className="text-slate-300 text-xs font-semibold mb-1 block">Status</label>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className={SELECT + ' w-full'}>
              <option value="">Todos</option>
              <option value="completed">Completed</option>
              <option value="working">Working</option>
              <option value="input-required">Input Required</option>
              <option value="failed">Failed</option>
              <option value="canceled">Canceled</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="text-xs text-muted self-end pb-2">
            {total} task{total !== 1 ? 's' : ''}
          </div>
        </div>
      </div>

      {/* Tasks table */}
      <div className={CARD + ' overflow-x-auto'}>
        {tasksQ.isLoading ? (
          <p className="text-muted text-sm animate-pulse text-center py-6">Carregando tasks...</p>
        ) : tasksQ.isError ? (
          <p className="text-rose-300 text-sm text-center py-6">{(tasksQ.error as Error).message}</p>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-[0.15em] text-muted">
                <tr>
                  <th className="pb-2 px-2">Task ID</th>
                  <th className="pb-2 px-2">Domínio</th>
                  <th className="pb-2 px-2">Status</th>
                  <th className="pb-2 px-2">Título</th>
                  <th className="pb-2 px-2 hidden lg:table-cell">Session</th>
                  <th className="pb-2 px-2">Criado</th>
                  <th className="pb-2 px-2">Atualizado</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="border-t border-border hover:bg-surface-hover/30 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-2 font-mono text-xs text-accent-light">{t.id.slice(0, 8)}...</td>
                    <td className="py-2.5 px-2">
                      <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-medium">
                        {t.domain_code}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[t.status] || 'bg-slate-600/30 text-slate-400'}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-300 max-w-xs truncate">{t.title || '—'}</td>
                    <td className="py-2.5 px-2 font-mono text-xs text-muted hidden lg:table-cell">{t.mcp_session_id?.slice(0, 8) || '—'}</td>
                    <td className="py-2.5 px-2 text-muted text-xs">{formatDate(t.created_at)}</td>
                    <td className="py-2.5 px-2 text-muted text-xs">{formatDate(t.updated_at)}</td>
                  </tr>
                ))}
                {tasks.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted text-sm">Nenhuma task encontrada.</td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Pagination */}
            {total > limit && (
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
                <button
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className="px-3 py-1.5 rounded text-xs font-semibold text-muted hover:text-slate-200 disabled:opacity-30 transition-colors"
                >
                  &larr; Anterior
                </button>
                <span className="text-xs text-muted">
                  Página {page + 1} de {Math.ceil(total / limit)}
                </span>
                <button
                  onClick={() => setPage(page + 1)}
                  disabled={(page + 1) * limit >= total}
                  className="px-3 py-1.5 rounded text-xs font-semibold text-muted hover:text-slate-200 disabled:opacity-30 transition-colors"
                >
                  Próxima &rarr;
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Task detail drawer */}
      {selectedTaskId && (
        <>
          <div className="fixed inset-0 bg-black/50 z-40" onClick={() => setSelectedTaskId(null)} />
          <div className="fixed top-0 right-0 h-full w-full max-w-lg z-50 bg-surface-raised border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h2 className="text-base font-semibold text-slate-100">Task Detail</h2>
              <button onClick={() => setSelectedTaskId(null)} className="text-muted hover:text-slate-200 text-lg leading-none transition-colors">
                &times;
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              {detailQ.isLoading && (
                <p className="text-muted text-sm animate-pulse text-center py-10">Carregando...</p>
              )}

              {detailQ.isError && (
                <p className="text-rose-300 text-sm text-center py-6">{(detailQ.error as Error).message}</p>
              )}

              {detailQ.data?.task && (() => {
                const task: TaskDetail = detailQ.data.task;
                return (
                  <>
                    {/* Metadata */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-muted">Task ID</span>
                          <p className="font-mono text-slate-200 break-all">{task.id}</p>
                        </div>
                        <div>
                          <span className="text-muted">Status</span>
                          <p>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[task.status] || 'bg-slate-600/30 text-slate-400'}`}>
                              {task.status}
                            </span>
                          </p>
                        </div>
                        <div>
                          <span className="text-muted">Domínio</span>
                          <p className="text-slate-200">{task.domain_code}</p>
                        </div>
                        <div>
                          <span className="text-muted">MCP Session</span>
                          <p className="font-mono text-slate-200 text-[10px]">{task.mcp_session_id || '—'}</p>
                        </div>
                        <div>
                          <span className="text-muted">Criado</span>
                          <p className="text-slate-200">{formatDate(task.created_at)}</p>
                        </div>
                        <div>
                          <span className="text-muted">Atualizado</span>
                          <p className="text-slate-200">{formatDate(task.updated_at)}</p>
                        </div>
                      </div>
                      {task.title && (
                        <div>
                          <span className="text-muted text-xs">Título</span>
                          <p className="text-sm text-slate-200">{task.title}</p>
                        </div>
                      )}
                    </div>

                    {/* Messages */}
                    {task.messages_json && task.messages_json.length > 0 && (
                      <div>
                        <span className="text-muted text-[10px] uppercase tracking-wider block mb-2">
                          Mensagens ({task.messages_json.length})
                        </span>
                        <div className="space-y-2 max-h-80 overflow-y-auto">
                          {task.messages_json.map((msg, i) => (
                            <div
                              key={i}
                              className={`rounded-lg p-3 text-xs ${
                                msg.role === 'user'
                                  ? 'bg-accent/10 border border-accent/20'
                                  : 'bg-surface border border-border'
                              }`}
                            >
                              <span className={`text-[10px] uppercase font-semibold ${
                                msg.role === 'user' ? 'text-accent-light' : 'text-emerald-400'
                              }`}>
                                {msg.role}
                              </span>
                              {(msg.parts || []).map((part, j) => (
                                <div key={j} className="mt-1">
                                  {part.type === 'text' && (
                                    <p className="text-slate-300 whitespace-pre-wrap">{part.text}</p>
                                  )}
                                  {part.type === 'data' && (
                                    <pre className="text-slate-400 bg-[#0d1117] rounded p-2 mt-1 overflow-x-auto">
                                      {JSON.stringify(part, null, 2)}
                                    </pre>
                                  )}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Artifacts */}
                    {task.artifacts_json && task.artifacts_json.length > 0 && (
                      <div>
                        <span className="text-muted text-[10px] uppercase tracking-wider block mb-2">
                          Artifacts ({task.artifacts_json.length})
                        </span>
                        <pre className="rounded-lg bg-[#0d1117] p-3 text-xs text-slate-300 overflow-x-auto max-h-60">
                          {JSON.stringify(task.artifacts_json, null, 2)}
                        </pre>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
