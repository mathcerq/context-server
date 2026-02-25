'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2, MessageSquare, LayoutDashboard, Brain, History, Shield, StickyNote, Clock, PanelLeftOpen, PanelLeftClose, PanelRightOpen, PanelRightClose } from 'lucide-react';
import { useQuery, useQueryClient } from '@/hooks/use-query';
import { useAppContext } from '@/components/app-context';
import { useMcpSession } from '@/hooks/use-mcp-session';
import { API_PROXY } from '@/lib/api';
import type { ServiceSession, SessionMessage } from '@/lib/types';
import { SessionTopBar } from '@/components/session-top-bar';
import { CustomerPanel } from '@/components/customer-panel';
import { DynamicUIRenderer } from '@/components/dynamic-ui-renderer';
import { ChatPanel } from '@/components/chat-panel';
import { MemoryFlagsBanner } from '@/components/memory-flags-banner';
import { SessionSummaryCard } from '@/components/session-summary-card';
import { JourneyMiniMap } from '@/components/journey-mini-map';
import { TimelineDrawer } from '@/components/timeline-drawer';
import { NotesComposer } from '@/components/notes-composer';

import type { MemoryFlag } from '@/components/memory-flags-banner';

export default function SessionPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-[70vh]"><Loader2 size={24} className="animate-spin text-accent" /></div>}>
      <SessionContent />
    </Suspense>
  );
}

// ─── Right-side panel tabs ────────────────────────────────────────────────────

type RightTab = 'insights' | 'timeline' | 'notes';

interface MemoryView {
  flags: MemoryFlag[];
  summary: {
    turnCount: number;
    conversationSummary: string | null;
    currentStage: string | null;
    currentStageName: string | null;
    stagesVisited: number;
    lastCapabilities: { capabilityKey: string; status: string; durationMs: number | null }[];
    learnedFacts: Record<string, unknown>;
    preferences: Record<string, unknown>;
  } | null;
  journeyPath: {
    stageKey: string;
    stageName: string;
    stageType: string;
    capabilities: { capabilityKey: string; status: string }[];
    timestamp: string;
  }[];
  lastCapabilities: { capabilityKey: string; status: string; durationMs: number | null }[];
}

function SessionContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, branding } = useAppContext();
  const sessionId = searchParams.get('id');
  const [mcpReady, setMcpReady] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('insights');
  const [memoryView, setMemoryView] = useState<MemoryView | null>(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);

  const mcp = useMcpSession();

  // Fetch EOIW service session (enriched with customer data)
  const { data: session, isLoading } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: async () => {
      if (!sessionId) throw new Error('No session ID');
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load session');
      return res.json() as Promise<ServiceSession>;
    },
    enabled: !!sessionId,
  });

  // Fetch historical messages
  const { data: messagesData } = useQuery({
    queryKey: ['session-messages', sessionId],
    queryFn: async () => {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}/messages`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load messages');
      return res.json() as Promise<{ items: SessionMessage[] }>;
    },
    enabled: !!sessionId,
  });

  const historicalMessages = messagesData?.items || [];

  // Init MCP session once EOIW session is loaded
  useEffect(() => {
    if (!session || !sessionId || mcpReady) return;
    mcp.initSession(sessionId, session.mcp_session_id, session.mcp_app_id).then(() => {
      setMcpReady(true);
    });
  }, [session, sessionId, mcpReady]);

  // Load memory view (re-fetch after each MCP interaction)
  const loadMemoryView = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}/memory-view`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setMemoryView(data);
      }
    } catch {}
  }, [sessionId]);

  useEffect(() => {
    if (mcpReady) loadMemoryView();
  }, [mcpReady, loadMemoryView]);

  // Reload memory after each message exchange
  useEffect(() => {
    if (mcp.chatMessages.length > 0) {
      const timer = setTimeout(loadMemoryView, 1500);
      return () => clearTimeout(timer);
    }
  }, [mcp.chatMessages.length, loadMemoryView]);

  const handleSendMessage = async (text: string) => {
    // Also save to EOIW messages (fire and forget)
    if (sessionId) {
      fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: 'AGENT', content: text }),
      }).catch(() => {});
    }
    await mcp.sendMessage(text, session?.customer?.cpf);
    // Re-fetch session to pick up customer data if CPF was extracted from chat
    queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
  };

  const handleCloseSession = async () => {
    if (!sessionId) return;
    try {
      await fetch(`${API_PROXY}/context/eoiw/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CLOSED' }),
      });
      router.push('/workspace');
    } catch {
      alert('Erro ao encerrar atendimento');
    }
  };

  if (!sessionId) {
    return (
      <section className="flex items-center justify-center h-[70vh]">
        <div className="text-center space-y-3">
          <p className="text-muted">Nenhuma sessao selecionada.</p>
          <button onClick={() => router.push('/workspace')} className="text-sm text-accent hover:underline">
            Voltar para a lista
          </button>
        </div>
      </section>
    );
  }

  if (isLoading || !session) {
    return (
      <section className="flex items-center justify-center h-[70vh]">
        <Loader2 size={24} className="animate-spin text-accent" />
      </section>
    );
  }

  const rightTabs: { key: RightTab; label: string; icon: React.ElementType }[] = [
    { key: 'insights', label: 'Insights', icon: Brain },
    { key: 'timeline', label: 'Timeline', icon: History },
    { key: 'notes', label: 'Notas', icon: StickyNote },
  ];

  return (
    <section className="flex flex-col" style={{ height: 'calc(100vh - 72px)' }}>
      {/* Back button + Top Bar */}
      <div className="space-y-2 px-1 pb-2">
        <button
          onClick={() => router.push('/workspace')}
          className="flex items-center gap-1.5 text-xs text-muted hover:text-white transition"
        >
          <ArrowLeft size={14} />
          Voltar
        </button>
        <SessionTopBar
          session={session}
          sessionId={sessionId}
          agentName={user?.name || 'Agente'}
          journeyState={mcp.journeyState}
          onClose={handleCloseSession}
        />

        {/* Memory Flags Banner — below top bar */}
        {memoryView && memoryView.flags.length > 0 && (
          <MemoryFlagsBanner flags={memoryView.flags} />
        )}
      </div>

      {/* Main content area */}
      <div className="flex flex-1 min-h-0 gap-3 px-1">
        {/* Left Panel: Collapsible — Products/Financeiro/Tickets + Memory */}
        <div className="relative shrink-0 flex">
          {/* Toggle button */}
          <button
            onClick={() => setLeftPanelOpen(!leftPanelOpen)}
            className="absolute -right-3 top-3 z-20 rounded-full p-1 bg-surface-raised border border-border shadow-soft hover:bg-surface-hover transition"
            title={leftPanelOpen ? 'Recolher painel' : 'Expandir painel'}
          >
            {leftPanelOpen ? <PanelLeftClose size={14} className="text-muted" /> : <PanelLeftOpen size={14} className="text-muted" />}
          </button>

          <div
            className={`flex flex-col gap-3 overflow-hidden transition-all duration-300 ease-in-out ${
              leftPanelOpen ? 'w-56 opacity-100' : 'w-0 opacity-0'
            }`}
          >
            {/* Customer Panel — products only */}
            <div className="flex-1 min-h-0 rounded-2xl overflow-hidden flex flex-col shadow-soft" style={{ background: '#1a2744', border: '1px solid rgba(56,189,248,0.25)' }}>
              <CustomerPanel
                customer={session.customer}
                customerName={session.customer_name}
                customerId={session.customer_id}
              />
            </div>

            {/* Session Summary + Journey Map */}
            <div className="space-y-2 shrink-0">
              <SessionSummaryCard summary={memoryView?.summary || null} />
              <JourneyMiniMap
                journeyPath={memoryView?.journeyPath || []}
                currentStage={memoryView?.summary?.currentStage || null}
              />
            </div>
          </div>
        </div>

        {/* Center: Dynamic UI + Chat */}
        <div className="flex flex-col flex-1 min-w-0 gap-3">
          {/* Dynamic UI Panel */}
          <div className="flex-1 min-h-0 rounded-2xl overflow-hidden flex flex-col shadow-soft" style={{ background: '#1a2744', border: '1px solid rgba(56,189,248,0.25)' }}>
            <div className="flex items-center gap-2 px-4 py-2.5" style={{ background: branding?.headerColor || '#10b981', borderBottom: `1px solid ${branding?.headerBorderColor || '#059669'}` }}>
              <LayoutDashboard size={13} className="text-white" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-white/90">Painel Dinamico</span>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <DynamicUIRenderer
                uiBlock={mcp.uiBlock}
                onAction={mcp.executeAction}
                sending={mcp.sending}
              />
            </div>
          </div>

          {/* Chat Panel */}
          <div className="shrink-0 rounded-2xl overflow-hidden flex flex-col shadow-soft" style={{ height: '260px', border: '1px solid rgba(56,189,248,0.25)' }}>
            <div className="flex items-center gap-2 px-4 py-2" style={{ background: branding?.headerColor || '#10b981', borderBottom: `1px solid ${branding?.headerBorderColor || '#059669'}` }}>
              <MessageSquare size={13} className="text-white" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-white/90">Chat do Atendimento</span>
            </div>
            <div className="flex-1 min-h-0" style={{ background: '#f0fdf4' }}>
              <ChatPanel
                mcpMessages={mcp.chatMessages}
                eoiwMessages={historicalMessages}
                onSend={handleSendMessage}
                sending={mcp.sending}
              />
            </div>
          </div>
        </div>

        {/* Right Panel: Collapsible Insights / Timeline / Notes */}
        <div className="relative shrink-0 flex">
          {/* Toggle button */}
          <button
            onClick={() => setRightPanelOpen(!rightPanelOpen)}
            className="absolute -left-3 top-3 z-20 rounded-full p-1 bg-surface-raised border border-border shadow-soft hover:bg-surface-hover transition"
            title={rightPanelOpen ? 'Recolher painel' : 'Expandir painel'}
          >
            {rightPanelOpen ? <PanelRightClose size={14} className="text-muted" /> : <PanelRightOpen size={14} className="text-muted" />}
          </button>

          <div
            className={`rounded-2xl overflow-hidden shadow-soft flex flex-col transition-all duration-300 ease-in-out ${
              rightPanelOpen ? 'w-72 opacity-100' : 'w-0 opacity-0'
            }`}
            style={{ background: '#1a2744', border: rightPanelOpen ? '1px solid rgba(56,189,248,0.25)' : 'none' }}
          >
          {/* Tab header */}
          <div className="flex items-center gap-1 px-3 py-2" style={{ background: branding?.headerColor || '#10b981', borderBottom: `1px solid ${branding?.headerBorderColor || '#059669'}` }}>
            {rightTabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setRightTab(t.key)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold uppercase tracking-wide transition ${
                  rightTab === t.key ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                <t.icon size={11} />
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 min-h-0 overflow-hidden">
            {rightTab === 'insights' && (
              <InsightsContent debugInfo={mcp.debugInfo} events={mcp.events} />
            )}
            {rightTab === 'timeline' && sessionId && (
              <TimelineDrawer sessionId={sessionId} />
            )}
            {rightTab === 'notes' && sessionId && (
              <NotesComposer sessionId={sessionId} />
            )}
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Insights Content (ported from InsightsDrawer) ───────────────────────────

import type { V2Event, V2Response } from '@/lib/types';

function InsightsContent({ debugInfo, events }: { debugInfo: V2Response['debug'] | null; events: V2Event[] }) {
  const [subTab, setSubTab] = useState<'insights' | 'audit'>('insights');

  return (
    <div className="flex flex-col h-full">
      <div className="flex gap-1 px-3 py-1.5 border-b border-border">
        <button
          onClick={() => setSubTab('insights')}
          className={`px-2 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide transition ${
            subTab === 'insights' ? 'bg-accent/20 text-accent-light' : 'text-muted hover:text-slate-300'
          }`}
        >
          Resumo
        </button>
        <button
          onClick={() => setSubTab('audit')}
          className={`px-2 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide transition ${
            subTab === 'audit' ? 'bg-accent/20 text-accent-light' : 'text-muted hover:text-slate-300'
          }`}
        >
          Auditoria
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {subTab === 'insights' ? (
          <InsightsTab debugInfo={debugInfo} />
        ) : (
          <AuditTab events={events} />
        )}
      </div>
    </div>
  );
}

function InsightsTab({ debugInfo }: { debugInfo: V2Response['debug'] | null }) {
  if (!debugInfo) {
    return <p className="text-xs text-muted text-center py-4">Nenhum insight disponivel ainda.</p>;
  }

  return (
    <div className="space-y-4">
      {debugInfo.intent && (
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Intent Detectado</span>
          <div className="rounded-lg bg-surface px-3 py-2 border border-border">
            <span className="text-xs font-semibold text-accent-light">{debugInfo.intent.intent}</span>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex-1 h-1 rounded-full bg-surface-hover overflow-hidden">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(debugInfo.intent.confidence * 100)}%` }} />
              </div>
              <span className="text-[10px] text-muted font-mono">{(debugInfo.intent.confidence * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>
      )}

      {debugInfo.capabilities_executed.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Capabilities Executadas</span>
          <div className="space-y-1">
            {debugInfo.capabilities_executed.map((cap, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-surface px-3 py-1.5 border border-border">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-xs font-mono text-slate-200">{cap}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {debugInfo.tools_called.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Tools Invocadas</span>
          <div className="flex flex-wrap gap-1">
            {debugInfo.tools_called.map((tool, i) => (
              <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-900/40 text-cyan-400 font-mono">{tool}</span>
            ))}
          </div>
        </div>
      )}

      {debugInfo.ui_resolver_score > 0 && (
        <div className="rounded-lg bg-surface px-3 py-2 border border-border">
          <span className="text-[10px] text-muted">UI Resolver Score:</span>
          <span className="ml-2 text-xs font-mono text-cyan-400">{debugInfo.ui_resolver_score}</span>
        </div>
      )}
    </div>
  );
}

function AuditTab({ events }: { events: V2Event[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-muted text-center py-4">Nenhum evento registrado.</p>;
  }

  const typeColors: Record<string, string> = {
    intent_detected: 'bg-violet-500',
    journey_stepped: 'bg-indigo-500',
    capability_started: 'bg-emerald-500',
    tool_invoked: 'bg-emerald-400',
    capability_completed: 'bg-emerald-600',
    ui_resolved: 'bg-cyan-500',
    action_clicked: 'bg-amber-500',
  };

  return (
    <div className="space-y-1">
      {events.map((evt) => (
        <div key={evt.id} className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 border border-border">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${typeColors[evt.event_type] || 'bg-slate-500'}`} />
          <span className="text-[10px] font-mono text-muted flex-1">{evt.event_type}</span>
          {evt.duration_ms && <span className="text-[10px] text-slate-500">{evt.duration_ms}ms</span>}
        </div>
      ))}
    </div>
  );
}
