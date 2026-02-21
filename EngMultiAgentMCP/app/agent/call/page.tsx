'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { PageHeader } from '@/components/page-header';

/* ─── Types ──────────────────────────────────────────────────────────────────── */

interface CustomerSummary {
  name?: string;
  cpf?: string;
  segment?: string;
  lifecycle_stage?: string;
  risk_score?: number;
  risk_level?: string;
  products?: string[];
  recommended_actions?: string[];
  alerts?: string[];
  timeline?: TimelineEvent[];
}

interface TimelineEvent {
  date?: string;
  event?: string;
  channel?: string;
}

interface TranscriptionResult {
  text: string;
  language: string;
  duration: number;
  processing_time: number;
  segments: { start: number; end: number; text: string }[];
}

interface SavedTranscription {
  id: string;
  cpf: string | null;
  agent_role: string | null;
  text: string;
  language: string | null;
  duration_seconds: number | null;
  created_at: string;
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

async function mcpCall(tool: string, payload: Record<string, unknown>, role: string) {
  const res = await fetch(`/api/proxy/bff/mcp/${tool}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': role },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`${tool} failed`);
  return res.json();
}

/* ─── RiskBadge ──────────────────────────────────────────────────────────────── */

function RiskBadge({ level }: { level?: string }) {
  if (!level) return null;
  const classes: Record<string, string> = {
    HIGH: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
    MEDIUM: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    LOW: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
  };
  const cls = classes[level.toUpperCase()] ?? 'bg-slate-500/20 text-slate-300 border border-slate-500/30';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {level}
    </span>
  );
}

/* ─── AudioRecorder (press-and-hold) ─────────────────────────────────────────── */

function AudioRecorder({
  onTranscription,
  disabled,
}: {
  onTranscription: (result: TranscriptionResult) => void;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startRecording = useCallback(async () => {
    if (disabled || status !== 'idle') return;
    setError(null);
    chunksRef.current = [];
    setElapsed(0);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          window.isSecureContext === false
            ? 'Microfone requer HTTPS. Acesse via https:// ou localhost.'
            : 'Navegador não suporta captura de áudio.'
        );
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }

        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 1000) {
          setStatus('idle');
          return;
        }

        setStatus('transcribing');
        try {
          const form = new FormData();
          form.append('file', blob, 'recording.webm');
          const res = await fetch('/api/proxy/whisper/transcribe', { method: 'POST', body: form });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || data.detail || 'Transcription failed');
          onTranscription(data);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setStatus('idle');
        }
      };

      recorder.start(250);
      setStatus('recording');
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (err) {
      setError((err as Error).message);
      setStatus('idle');
    }
  }, [disabled, status, onTranscription]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  return (
    <div className="flex items-center gap-3">
      <button
        onMouseDown={startRecording}
        onMouseUp={stopRecording}
        onMouseLeave={status === 'recording' ? stopRecording : undefined}
        onTouchStart={startRecording}
        onTouchEnd={stopRecording}
        disabled={disabled || status === 'transcribing'}
        className={`relative flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-all select-none
          ${status === 'recording'
            ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30 scale-105'
            : status === 'transcribing'
              ? 'bg-amber-500/20 text-amber-300 cursor-wait'
              : 'bg-accent/20 text-accent-light hover:bg-accent/30 active:bg-accent/40'
          }
          disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        {status === 'recording' && (
          <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-400 animate-ping" />
        )}
        {/* Mic icon */}
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
        </svg>
        {status === 'idle' && 'Escutar'}
        {status === 'recording' && `Gravando ${formatTime(elapsed)}`}
        {status === 'transcribing' && 'Transcrevendo...'}
      </button>
      {status === 'idle' && !error && (
        <span className="text-muted text-xs">Segure para gravar</span>
      )}
      {error && <span className="text-rose-300 text-xs">{error}</span>}
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────────── */

export default function AgentCallPage() {
  const [cpf, setCpf] = useState('');
  const [role, setRole] = useState<'AGENT' | 'SUPERVISOR' | 'ADMIN'>('AGENT');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<CustomerSummary | null>(null);
  const [riskData, setRiskData] = useState<{ risk_level?: string; risk_score?: number } | null>(null);
  const [actions, setActions] = useState<{ actions?: string[] } | null>(null);

  // Transcription state
  const [transcription, setTranscription] = useState<TranscriptionResult | null>(null);
  const [transcriptionSaved, setTranscriptionSaved] = useState(false);
  const [transcriptionHistory, setTranscriptionHistory] = useState<SavedTranscription[]>([]);

  const handleLoadContext = async () => {
    if (!cpf.trim()) {
      setError('Please enter a CPF.');
      return;
    }
    setLoading(true);
    setError(null);
    setContext(null);
    setRiskData(null);
    setActions(null);

    try {
      const [ctxRes, riskRes, actRes] = await Promise.allSettled([
        mcpCall('getCustomerContext', { cpf }, role),
        mcpCall('getRiskScore', { cpf }, role),
        mcpCall('recommendNextBestAction', { cpf }, role),
      ]);

      if (ctxRes.status === 'fulfilled') setContext(ctxRes.value?.result ?? ctxRes.value);
      if (riskRes.status === 'fulfilled') setRiskData(riskRes.value?.result ?? riskRes.value);
      if (actRes.status === 'fulfilled') setActions(actRes.value?.result ?? actRes.value);

      if (ctxRes.status === 'rejected') {
        setError(`Context fetch failed: ${(ctxRes.reason as Error).message}`);
      }

      // Fetch transcription history for this CPF
      try {
        const histRes = await fetch(`/api/proxy/context/api/transcriptions?cpf=${encodeURIComponent(cpf)}`);
        if (histRes.ok) {
          const histData = await histRes.json();
          setTranscriptionHistory(histData.items || []);
        }
      } catch { /* ignore */ }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleTranscription = useCallback((result: TranscriptionResult) => {
    setTranscription(result);
    setTranscriptionSaved(false);
  }, []);

  const handleUseCpf = () => {
    if (!transcription?.text) return;
    // Extract digits that look like a CPF from the transcribed text
    const digits = transcription.text.replace(/\D/g, '');
    if (digits.length >= 11) {
      const cpfFormatted = `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
      setCpf(cpfFormatted);
    } else {
      setCpf(transcription.text.trim());
    }
  };

  const handleSaveTranscription = async () => {
    if (!transcription?.text) return;
    try {
      const res = await fetch('/api/proxy/context/api/transcriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: cpf || null,
          agentRole: role,
          text: transcription.text,
          language: transcription.language,
          duration: transcription.duration,
        }),
      });
      if (!res.ok) throw new Error('Failed to save');
      setTranscriptionSaved(true);
      // Refresh history if we have a CPF
      if (cpf) {
        const histRes = await fetch(`/api/proxy/context/api/transcriptions?cpf=${encodeURIComponent(cpf)}`);
        if (histRes.ok) {
          const histData = await histRes.json();
          setTranscriptionHistory(histData.items || []);
        }
      }
    } catch { /* ignore */ }
  };

  const riskLevel = riskData?.risk_level ?? context?.risk_level;
  const riskScore = riskData?.risk_score ?? context?.risk_score;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Call Screen"
        description="Load customer context during an active call. All data is fetched in real-time via MCP tools."
      />

      {/* Controls */}
      <div className="card p-4">
        <h2 className="text-slate-100 font-semibold mb-4 text-sm uppercase tracking-wide">Customer Lookup</h2>
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
          <div className="flex-1">
            <label className="block text-slate-300 text-sm mb-1" htmlFor="cpf-input">
              CPF
            </label>
            <input
              id="cpf-input"
              type="text"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              placeholder="000.000.000-00"
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            />
          </div>
          <div>
            <label className="block text-slate-300 text-sm mb-1" htmlFor="role-select">
              Role
            </label>
            <select
              id="role-select"
              value={role}
              onChange={(e) => setRole(e.target.value as 'AGENT' | 'SUPERVISOR' | 'ADMIN')}
              className="rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            >
              <option value="AGENT">AGENT</option>
              <option value="SUPERVISOR">SUPERVISOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <AudioRecorder onTranscription={handleTranscription} disabled={loading} />
          <button
            onClick={handleLoadContext}
            disabled={loading}
            className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
          >
            {loading ? 'Loading...' : 'Load Context'}
          </button>
        </div>

        {error && (
          <p className="mt-3 text-rose-300 text-sm">{error}</p>
        )}
      </div>

      {/* Transcription result */}
      {transcription && (
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-slate-100 font-semibold text-sm uppercase tracking-wide">Transcricao</h2>
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>{transcription.language?.toUpperCase()}</span>
              <span>{transcription.duration?.toFixed(1)}s audio</span>
              <span>{transcription.processing_time?.toFixed(1)}s proc</span>
            </div>
          </div>
          <p className="text-slate-200 text-sm leading-relaxed bg-surface-raised rounded-md p-3">
            {transcription.text || <span className="text-muted italic">Nenhum texto detectado</span>}
          </p>
          {transcription.text && (
            <div className="flex gap-2">
              <button
                onClick={handleUseCpf}
                className="px-3 py-1.5 rounded-md bg-accent/20 text-accent-light text-xs font-medium hover:bg-accent/30 transition-colors"
              >
                Usar como CPF
              </button>
              <button
                onClick={handleSaveTranscription}
                disabled={transcriptionSaved}
                className="px-3 py-1.5 rounded-md bg-emerald-500/20 text-emerald-300 text-xs font-medium hover:bg-emerald-500/30 transition-colors disabled:opacity-50"
              >
                {transcriptionSaved ? 'Salvo' : 'Salvar'}
              </button>
              <button
                onClick={() => { setTranscription(null); setTranscriptionSaved(false); }}
                className="px-3 py-1.5 rounded-md bg-slate-500/20 text-slate-300 text-xs font-medium hover:bg-slate-500/30 transition-colors"
              >
                Limpar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Results */}
      {context && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Customer Summary */}
          <div className="card p-4 lg:col-span-2 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-slate-100 font-semibold text-lg">{context.name ?? 'Unknown Customer'}</h2>
                <p className="text-muted text-sm">CPF: {context.cpf ?? cpf}</p>
              </div>
              {riskLevel && <RiskBadge level={riskLevel} />}
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Segment</p>
                <p className="text-slate-200">{context.segment ?? '—'}</p>
              </div>
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Lifecycle Stage</p>
                <p className="text-slate-200">{context.lifecycle_stage ?? '—'}</p>
              </div>
              {riskScore !== undefined && (
                <div className="bg-surface-raised rounded-md p-3">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1">Risk Score</p>
                  <p className="text-slate-200 font-mono">{riskScore}</p>
                </div>
              )}
            </div>

            {/* Products */}
            {context.products && context.products.length > 0 && (
              <div>
                <h3 className="text-slate-300 text-sm font-semibold mb-2">Products</h3>
                <div className="flex flex-wrap gap-2">
                  {context.products.map((p, i) => (
                    <span key={i} className="px-2.5 py-1 rounded bg-accent/20 text-accent-light text-xs font-medium">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Alerts */}
            {context.alerts && context.alerts.length > 0 && (
              <div>
                <h3 className="text-slate-300 text-sm font-semibold mb-2">Alerts</h3>
                <ul className="space-y-1">
                  {context.alerts.map((alert, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-rose-400 flex-shrink-0" />
                      <span className="text-rose-300">{alert}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sidebar: Recommended Actions + Timeline + Transcriptions */}
          <div className="space-y-4">
            {/* Recommended Actions */}
            <div className="card p-4">
              <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-3">
                Recommended Actions
              </h3>
              {(actions?.actions ?? context.recommended_actions) ? (
                <ul className="space-y-2">
                  {(actions?.actions ?? context.recommended_actions ?? []).map((action, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                      <span className="text-slate-300">{action}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted text-sm">No recommendations available.</p>
              )}
            </div>

            {/* Timeline */}
            {context.timeline && context.timeline.length > 0 && (
              <div className="card p-4">
                <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-3">
                  Recent Timeline
                </h3>
                <ol className="space-y-3">
                  {context.timeline.slice(0, 5).map((event, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <div className="flex flex-col items-center">
                        <span className="w-2 h-2 rounded-full bg-accent mt-1 flex-shrink-0" />
                        {i < (context.timeline?.length ?? 0) - 1 && (
                          <span className="w-px flex-1 bg-border mt-1" />
                        )}
                      </div>
                      <div className="pb-3">
                        <p className="text-slate-200">{event.event}</p>
                        <p className="text-muted text-xs mt-0.5">
                          {event.date} {event.channel ? `· ${event.channel}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Transcription History */}
            {transcriptionHistory.length > 0 && (
              <div className="card p-4">
                <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-3">
                  Transcricoes
                </h3>
                <ol className="space-y-3">
                  {transcriptionHistory.slice(0, 5).map((t) => (
                    <li key={t.id} className="text-sm border-b border-border pb-2 last:border-0 last:pb-0">
                      <p className="text-slate-200 line-clamp-2">{t.text}</p>
                      <p className="text-muted text-xs mt-1">
                        {new Date(t.created_at).toLocaleString('pt-BR')}
                        {t.duration_seconds ? ` · ${t.duration_seconds}s` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {!context && !loading && !error && (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm">Enter a CPF and click <span className="text-slate-300 font-medium">Load Context</span> to begin.</p>
        </div>
      )}
    </div>
  );
}
