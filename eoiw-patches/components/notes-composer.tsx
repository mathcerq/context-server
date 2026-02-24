'use client';

import { useState, useEffect, useCallback } from 'react';
import { Send, StickyNote, Tag, Loader2 } from 'lucide-react';
import { API_PROXY } from '@/lib/api';

interface Note {
  id: string;
  content: string;
  category: string;
  createdAt: string;
}

interface NotesComposerProps {
  sessionId: string;
}

const categories = [
  { key: 'general', label: 'Geral' },
  { key: 'action_taken', label: 'Acao Tomada' },
  { key: 'follow_up', label: 'Follow-up' },
  { key: 'escalation', label: 'Escalacao' },
];

function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function NotesComposer({ sessionId }: NotesComposerProps) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState('');
  const [category, setCategory] = useState('general');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}/notes`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setNotes(data.items || []);
      }
    } catch {}
    setLoading(false);
  }, [sessionId]);

  useEffect(() => { loadNotes(); }, [loadNotes]);

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text.trim(), category }),
      });
      if (res.ok) {
        setText('');
        loadNotes();
      }
    } catch {}
    setSending(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const categoryColors: Record<string, string> = {
    general: 'bg-slate-700 text-slate-300',
    action_taken: 'bg-emerald-900/50 text-emerald-400',
    follow_up: 'bg-amber-900/50 text-amber-400',
    escalation: 'bg-rose-900/50 text-rose-400',
  };

  return (
    <div className="flex flex-col h-full">
      {/* Notes list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {loading && notes.length === 0 && (
          <p className="text-[10px] text-muted text-center py-3">Carregando notas...</p>
        )}
        {!loading && notes.length === 0 && (
          <p className="text-[10px] text-muted text-center py-3">Nenhuma nota adicionada.</p>
        )}
        {notes.map((note) => (
          <div key={note.id} className="rounded-lg bg-surface px-2.5 py-2 border border-border">
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[8px] px-1.5 py-0.5 rounded font-semibold uppercase ${categoryColors[note.category] || categoryColors.general}`}>
                {categories.find(c => c.key === note.category)?.label || note.category}
              </span>
              <span className="text-[9px] text-muted font-mono">{formatTime(note.createdAt)}</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">{note.content}</p>
          </div>
        ))}
      </div>

      {/* Composer */}
      <div className="border-t border-border p-2 space-y-1.5">
        {/* Category selector */}
        <div className="flex gap-1">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setCategory(cat.key)}
              className={`px-2 py-0.5 rounded text-[9px] font-semibold transition ${
                category === cat.key
                  ? 'bg-accent/20 text-accent-light'
                  : 'text-muted hover:text-slate-300'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Input */}
        <div className="flex gap-1.5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Adicionar nota..."
            rows={1}
            className="flex-1 bg-surface border border-border rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-muted resize-none focus:outline-none focus:border-accent/50"
          />
          <button
            onClick={handleSend}
            disabled={!text.trim() || sending}
            className="shrink-0 w-8 h-8 rounded-lg bg-accent/20 text-accent hover:bg-accent/30 flex items-center justify-center transition disabled:opacity-30"
          >
            {sending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
          </button>
        </div>
      </div>
    </div>
  );
}
