'use client';

import { useState } from 'react';
import { X, Mic, MicOff, Loader2 } from 'lucide-react';
import type { Channel } from '@/lib/types';
import { API_PROXY } from '@/lib/api';

interface Props {
  agentId: string;
  onCreated: (sessionId?: string) => void;
  onClose: () => void;
}

const CHANNELS: { value: Channel; label: string; icon: string }[] = [
  { value: 'CALL', label: 'Ligacao', icon: '📞' },
  { value: 'CHAT', label: 'Chat', icon: '💬' },
  { value: 'WHATSAPP', label: 'WhatsApp', icon: '📱' },
];

export function CreateSessionDialog({ agentId, onCreated, onClose }: Props) {
  const [channel, setChannel] = useState<Channel>('CALL');
  const [cpf, setCpf] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Whisper mic for CPF
  const [isRecordingCpf, setIsRecordingCpf] = useState(false);
  const [isTranscribingCpf, setIsTranscribingCpf] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);

  const handleToggleCpfMic = async () => {
    if (isRecordingCpf && mediaRecorder) {
      mediaRecorder.stop();
      setIsRecordingCpf(false);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Microfone requer conexão HTTPS. Configure SSL no servidor ou use localhost.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        setIsTranscribingCpf(true);
        try {
          const formData = new FormData();
          formData.append('file', blob, 'audio.webm');
          const res = await fetch(`${API_PROXY}/whisper/transcribe`, { method: 'POST', body: formData });
          if (res.ok) {
            const data = await res.json();
            const digits = (data.text || '').replace(/\D/g, '');
            if (digits.length >= 11) {
              const formatted = `${digits.slice(0,3)}.${digits.slice(3,6)}.${digits.slice(6,9)}-${digits.slice(9,11)}`;
              setCpf(formatted);
            } else if (digits.length > 0) {
              setCpf(digits);
            }
          }
        } catch { /* whisper error, ignore */ }
        finally { setIsTranscribingCpf(false); }
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecordingCpf(true);
    } catch {
      setError('Microfone bloqueado. Verifique permissões do navegador ou use HTTPS.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent_id: agentId,
          customer_cpf: cpf || undefined,
          channel,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.message || 'Falha ao criar atendimento');
        return;
      }

      const body = await res.json().catch(() => ({}));
      onCreated(body.id || body.session_id);
    } catch {
      setError('Erro de rede');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-border bg-surface-raised shadow-soft overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface">
          <div>
            <h2 className="text-lg font-semibold text-white">Novo Atendimento</h2>
            <p className="text-xs text-muted mt-0.5">Inicie uma nova sessao de atendimento</p>
          </div>
          <button type="button" onClick={onClose} className="text-muted hover:text-white transition p-1">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">

          {/* Canal */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-muted uppercase tracking-wide">Canal</label>
            <div className="grid grid-cols-3 gap-3">
              {CHANNELS.map((ch) => (
                <button
                  key={ch.value}
                  type="button"
                  onClick={() => setChannel(ch.value)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition ${
                    channel === ch.value
                      ? 'border-accent bg-accent/15 text-accent-light shadow-sm'
                      : 'border-border text-muted hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <span>{ch.icon}</span>
                  {ch.label}
                </button>
              ))}
            </div>
          </div>

          {/* CPF + Mic */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-muted uppercase tracking-wide">CPF do Cliente</label>
            <div className="flex gap-2">
              <input
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="flex-1 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition"
              />
              <button
                type="button"
                onClick={handleToggleCpfMic}
                disabled={isTranscribingCpf}
                className={`rounded-xl border px-3 py-2.5 transition ${
                  isRecordingCpf
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-400 animate-pulse'
                    : isTranscribingCpf
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-400'
                    : 'border-border text-muted hover:border-slate-500 hover:text-white'
                }`}
                title={isRecordingCpf ? 'Parar gravacao' : 'Gravar CPF por voz'}
              >
                {isTranscribingCpf ? <Loader2 size={16} className="animate-spin" /> : isRecordingCpf ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            </div>
            <p className="text-[10px] text-muted mt-1">Opcional. Informe o CPF ou use o microfone.</p>
          </div>
        </div>

        {/* Footer */}
        {error && (
          <div className="mx-6 mb-3 rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-2 text-sm text-rose-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border bg-surface">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-5 py-2.5 text-sm text-muted hover:text-white transition"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-light transition disabled:opacity-50"
          >
            {submitting ? 'Criando...' : 'Criar Atendimento'}
          </button>
        </div>
      </form>
    </div>
  );
}
