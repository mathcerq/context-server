'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, Trash2, Loader2, Search } from 'lucide-react';
import { useAppContext } from '@/components/app-context';
import { API_PROXY } from '@/lib/api';
import type { ServiceSession } from '@/lib/types';
import { SessionListTable } from '@/components/session-list-table';
import { CreateSessionDialog } from '@/components/create-session-dialog';

function FilterSelect({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-slate-200"
      aria-label={label}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function todayStr() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

export default function WorkspacePage() {
  const router = useRouter();
  const { user } = useAppContext();
  const [showCreate, setShowCreate] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  const [channelFilter, setChannelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [dateFilter, setDateFilter] = useState(todayStr());
  const [timeFrom, setTimeFrom] = useState('00:00');
  const [timeTo, setTimeTo] = useState('23:59');

  const [sessions, setSessions] = useState<ServiceSession[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (channelFilter) params.set('channel', channelFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (productFilter) params.set('product_key', productFilter);
      if (dateFilter) {
        params.set('date_from', `${dateFilter}T${timeFrom}:00`);
        params.set('date_to', `${dateFilter}T${timeTo}:59`);
      }
      const qs = params.toString();
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load sessions');
      const data = await res.json() as { items: ServiceSession[]; total: number };
      setSessions(data.items || []);
      setTotal(data.total || 0);
      setHasLoaded(true);
    } catch {
      setSessions([]);
      setTotal(0);
    }
    setIsLoading(false);
  }, [channelFilter, statusFilter, productFilter, dateFilter, timeFrom, timeTo]);

  const products = [...new Set(sessions.map((s) => s.product_key).filter(Boolean))];

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-raised p-5 shadow-soft">
        <div>
          <h2 className="text-2xl font-semibold text-white">Atendimentos</h2>
          <p className="text-sm text-muted">
            {hasLoaded ? `${total} sessoes` : 'Selecione os filtros e clique em Carregar'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCleanup(true)}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/20 transition"
            title="Limpar sessoes antigas"
          >
            <Trash2 size={14} />
            Limpar
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-light transition"
          >
            <Plus size={16} />
            Novo Atendimento
          </button>
        </div>
      </div>

      {/* Filters row */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Date */}
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-slate-200"
        />

        {/* Time range */}
        <div className="flex items-center gap-1">
          <input
            type="time"
            value={timeFrom}
            onChange={(e) => setTimeFrom(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-slate-200 w-[100px]"
          />
          <span className="text-xs text-muted">a</span>
          <input
            type="time"
            value={timeTo}
            onChange={(e) => setTimeTo(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-slate-200 w-[100px]"
          />
        </div>

        <FilterSelect
          label="Canal"
          value={channelFilter}
          onChange={setChannelFilter}
          options={[
            { value: 'CALL', label: 'Ligacao' },
            { value: 'CHAT', label: 'Chat' },
            { value: 'WHATSAPP', label: 'WhatsApp' }
          ]}
        />
        <FilterSelect
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'OPEN', label: 'Aberto' },
            { value: 'ON_HOLD', label: 'Em Espera' },
            { value: 'CLOSED', label: 'Encerrado' }
          ]}
        />
        {products.length > 0 && (
          <FilterSelect
            label="Produto"
            value={productFilter}
            onChange={setProductFilter}
            options={products.map((p) => ({ value: p!, label: p! }))}
          />
        )}

        {/* Load button */}
        <button
          onClick={loadSessions}
          disabled={isLoading}
          className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-sm font-semibold text-white hover:bg-accent-light transition disabled:opacity-40"
        >
          {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          Carregar
        </button>

        {(channelFilter || statusFilter || productFilter) && (
          <button
            onClick={() => { setChannelFilter(''); setStatusFilter(''); setProductFilter(''); }}
            className="text-xs text-muted hover:text-white transition"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Results */}
      {!hasLoaded ? (
        <div className="flex items-center justify-center py-20 rounded-2xl border border-border bg-surface-raised">
          <p className="text-sm text-muted">Clique em <strong>Carregar</strong> para buscar os atendimentos.</p>
        </div>
      ) : (
        <SessionListTable sessions={sessions} />
      )}

      {showCreate && user && (
        <CreateSessionDialog
          agentId={user.id}
          onCreated={(sessionId) => {
            setShowCreate(false);
            if (sessionId) {
              router.push(`/workspace/session?id=${sessionId}`);
            } else {
              loadSessions();
            }
          }}
          onClose={() => setShowCreate(false)}
        />
      )}

      {showCleanup && (
        <CleanupDialog
          onDone={() => { setShowCleanup(false); loadSessions(); }}
          onClose={() => setShowCleanup(false)}
        />
      )}
    </section>
  );
}

// ─── Cleanup Dialog ──────────────────────────────────────────────────────────

function CleanupDialog({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [days, setDays] = useState(7);
  const [step, setStep] = useState<'config' | 'preview' | 'done'>('config');
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const handlePreview = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/cleanup?older_than_days=${days}&dry_run=true`, {
        method: 'DELETE',
      });
      const data = await res.json();
      setPreview(data);
      setStep('preview');
    } catch {
      alert('Erro ao buscar sessoes para limpeza.');
    }
    setLoading(false);
  };

  const handleConfirm = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/cleanup?older_than_days=${days}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      setResult(data);
      setStep('done');
    } catch {
      alert('Erro ao executar limpeza.');
    }
    setLoading(false);
  };

  const dayOptions = [
    { value: 1, label: '1 dia' },
    { value: 3, label: '3 dias' },
    { value: 7, label: '7 dias' },
    { value: 14, label: '14 dias' },
    { value: 30, label: '30 dias' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft max-w-lg w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        {step === 'config' && (
          <>
            <h3 className="text-sm font-semibold text-white mb-1">Limpar Sessoes Antigas</h3>
            <p className="text-xs text-muted mb-4">
              Remove sessoes (e dados associados: mensagens, eventos, memoria) mais antigas que o periodo selecionado.
            </p>

            <div className="space-y-3 mb-5">
              <label className="text-xs text-muted">Remover sessoes com mais de:</label>
              <div className="flex gap-2">
                {dayOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setDays(opt.value)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      days === opt.value
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'bg-surface border border-border text-slate-300 hover:bg-surface-hover'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs border border-border text-slate-300 hover:bg-surface-hover transition"
              >
                Cancelar
              </button>
              <button
                onClick={handlePreview}
                disabled={loading}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition disabled:opacity-40 flex items-center gap-1.5"
              >
                {loading ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Visualizar
              </button>
            </div>
          </>
        )}

        {step === 'preview' && preview && (
          <>
            <h3 className="text-sm font-semibold text-white mb-1">Confirmar Limpeza</h3>

            {preview.would_delete === 0 ? (
              <p className="text-xs text-muted my-4">
                Nenhuma sessao encontrada com mais de {days} dia(s).
              </p>
            ) : (
              <>
                <p className="text-xs text-muted mb-3">
                  <span className="text-rose-300 font-semibold">{preview.would_delete}</span> sessao(oes) serao removidas permanentemente:
                </p>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-surface mb-4">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted text-left">
                        <th className="px-3 py-1.5">Cliente</th>
                        <th className="px-3 py-1.5">Canal</th>
                        <th className="px-3 py-1.5">Status</th>
                        <th className="px-3 py-1.5">Data</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.sessions.map((s: any) => (
                        <tr key={s.id} className="border-b border-border/50">
                          <td className="px-3 py-1.5 text-slate-300">{s.customer_name || '—'}</td>
                          <td className="px-3 py-1.5 text-slate-400">{s.channel}</td>
                          <td className="px-3 py-1.5">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              s.status === 'CLOSED' ? 'bg-slate-700 text-slate-400' :
                              s.status === 'OPEN' ? 'bg-emerald-900/40 text-emerald-400' :
                              'bg-amber-900/40 text-amber-400'
                            }`}>
                              {s.status}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-slate-500 font-mono">
                            {new Date(s.started_at).toLocaleDateString('pt-BR')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-3 py-2 mb-4">
                  <p className="text-[11px] text-rose-300">
                    Essa acao e irreversivel. Mensagens, eventos e dados de memoria associados tambem serao removidos.
                  </p>
                </div>
              </>
            )}

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setStep('config')}
                className="px-4 py-2 rounded-lg text-xs border border-border text-slate-300 hover:bg-surface-hover transition"
              >
                Voltar
              </button>
              {preview.would_delete > 0 && (
                <button
                  onClick={handleConfirm}
                  disabled={loading}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition disabled:opacity-40 flex items-center gap-1.5"
                >
                  {loading ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                  Confirmar Exclusao ({preview.would_delete})
                </button>
              )}
            </div>
          </>
        )}

        {step === 'done' && result && (
          <>
            <h3 className="text-sm font-semibold text-emerald-400 mb-2">Limpeza Concluida</h3>
            <div className="space-y-1.5 mb-4">
              <p className="text-xs text-slate-300">
                <span className="font-semibold">{result.deleted}</span> sessao(oes) EOIW removida(s)
              </p>
              <p className="text-xs text-slate-300">
                <span className="font-semibold">{result.mcp_sessions_deleted}</span> sessao(oes) MCP removida(s)
              </p>
              <p className="text-xs text-muted">Mensagens, eventos e memoria associados foram removidos automaticamente.</p>
            </div>
            <div className="flex justify-end">
              <button
                onClick={onDone}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-accent text-white hover:bg-accent-light transition"
              >
                Fechar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
