'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import {
  fetchMcpApp, fetchMcpSessions, fetchMcpSession, processMcpMessage, executeMcpAction, updateMcpApp, fetchSessionMemory, fetchCustomerMemory,
  createMcpSessionV2, sendMcpMessageV2, executeMcpActionV2, fetchMcpSessionStateV2,
  fetchLlmResources, fetchCapabilityCatalog
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

/* ─── Types ────────────────────────────────────────────────────────────────── */

interface McpMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  meta?: {
    intent?: { intent: string; confidence: number };
    capabilities?: { key: string; status: string }[];
    capability?: any;
  };
}

interface McpResponse {
  sessionId: string;
  message: string;
  intent: { intent: string; product: string; entities: any; confidence: number } | null;
  journey: { journeyId: string; journeyName: string; currentStage: string; stageName: string; stageType: string } | null;
  capabilities: { capabilityKey: string; status: string; duration_ms?: number; output?: any; error?: string }[];
  actions: { label: string; capability: string | null }[];
  transitions: { to: string; description: string; priority?: number; conditionPass?: boolean }[];
  memory?: { turnCount: number; customerMemoryItems: number; journeyStagesVisited: number } | null;
}

interface MemoryData {
  conversational: any[];
  journeyState: any[];
  operationalEvents: any[];
  customerMemory: {
    learnedFacts: Record<string, any>;
    preferences: Record<string, any>;
    riskFlags: Record<string, any>;
    interactionNotes: any[];
  };
}

// V2 types
interface V2UIAction {
  action_key: string;
  label: string;
  style: 'primary' | 'secondary' | 'danger';
  capability_code: string | null;
  requires_confirmation: boolean;
  input_schema: Record<string, any>;
}

interface V2UIBlock {
  component: string;
  version: string;
  schema: Record<string, any>;
  contract: { sections: any[] };
  data: Record<string, any>;
  actions: V2UIAction[];
  resolver_score: number;
}

interface V2JourneyState {
  journey_code: string;
  journey_version: string | null;
  stage_code: string;
  stage_name?: string;
  stage_type?: string;
  transitions?: { to: string; description: string }[];
}

interface V2Response {
  session_id: string;
  chat_message: string;
  ui: V2UIBlock | null;
  journey_state: V2JourneyState | null;
  debug: {
    intent: any;
    capabilities_executed: string[];
    tools_called: string[];
    ui_resolver_score: number;
  };
}

interface V2Event {
  id: string;
  session_id: string;
  event_type: string;
  event_data: Record<string, any>;
  duration_ms: number | null;
  created_at: string;
}

/* ─── Main Page ────────────────────────────────────────────────────────────── */

export default function McpAppConsolePage({ params }: { params: { appId: string } }) {
  const appQuery = useQuery({ queryKey: ['mcpApp', params.appId], queryFn: () => fetchMcpApp(params.appId) });
  const sessionsQuery = useQuery({ queryKey: ['mcpSessions', params.appId], queryFn: () => fetchMcpSessions(params.appId) });

  const [tab, setTab] = useState<'console' | 'config'>('console');

  if (appQuery.isLoading) return <div className="card p-6">Loading...</div>;
  if (appQuery.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load app.</div>;

  const app = appQuery.data;
  const sessions = sessionsQuery.data?.items || [];
  const isV2 = app.app_version === 'v2';

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/studio/mcp-apps" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; MCP Apps</Link>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold">{app.name}</h2>
          <StatusBadge value={app.status} />
          {isV2 && <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 border border-cyan-500/20 px-1.5 py-0.5 rounded">V2</span>}
          <span className="text-xs text-muted">{app.domain} / {app.product_key}</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTab('console')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${tab === 'console' ? 'bg-accent text-white' : 'bg-surface-raised text-muted hover:text-slate-200'}`}>
            Console
          </button>
          <button onClick={() => setTab('config')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${tab === 'config' ? 'bg-accent text-white' : 'bg-surface-raised text-muted hover:text-slate-200'}`}>
            Config
          </button>
        </div>
      </div>

      {tab === 'config' ? (
        <ConfigTab app={app} onUpdate={() => appQuery.refetch()} />
      ) : isV2 ? (
        <ConsoleV2 app={app} sessions={sessions} appId={params.appId} />
      ) : (
        <ConsoleV1 app={app} sessions={sessions} appId={params.appId} />
      )}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   V2 Console: Journey Sidebar + Dynamic Panel + Chat + Observability
   ═══════════════════════════════════════════════════════════════════════════════ */

function ConsoleV2({ app, sessions, appId }: { app: any; sessions: any[]; appId: string }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<McpMessage[]>([]);
  const [input, setInput] = useState('');
  const [cpfInput, setCpfInput] = useState('');
  const [sending, setSending] = useState(false);
  const [journeyState, setJourneyState] = useState<V2JourneyState | null>(null);
  const [uiBlock, setUiBlock] = useState<V2UIBlock | null>(null);
  const [debugInfo, setDebugInfo] = useState<V2Response['debug'] | null>(null);
  const [events, setEvents] = useState<V2Event[]>([]);
  const [showObservability, setShowObservability] = useState(false);
  const [confirmAction, setConfirmAction] = useState<V2UIAction | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Load session state for existing sessions
  const loadSession = useCallback(async (sid: string) => {
    try {
      const s = await fetchMcpSession(appId, sid);
      setSessionId(sid);
      setCpfInput(s.customer_cpf || '');
      setMessages(s.history_json || []);
      if (s.last_ui_json) setUiBlock(s.last_ui_json);
      if (s.journey_code) setJourneyState({ journey_code: s.journey_code, journey_version: s.journey_version, stage_code: s.current_stage_key });
      // Load events
      try {
        const state = await fetchMcpSessionStateV2(appId, sid);
        setEvents(state.events || []);
      } catch {}
    } catch {}
  }, [appId]);

  const handleNewSession = () => {
    setSessionId(null);
    setMessages([]);
    setCpfInput('');
    setJourneyState(null);
    setUiBlock(null);
    setDebugInfo(null);
    setEvents([]);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setMessages(prev => [...prev, { role: 'user', content: text }]);
    setInput('');
    setSending(true);

    try {
      // Create session if needed
      let sid = sessionId;
      if (!sid) {
        const sessionRes = await createMcpSessionV2(appId, { customer_cpf: cpfInput || undefined, channel: 'web' });
        sid = sessionRes.session_id;
        setSessionId(sid);
      }

      const response: V2Response = await sendMcpMessageV2(appId, sid!, { message: text, customerCpf: cpfInput || undefined });

      if (response.journey_state) setJourneyState(response.journey_state);
      if (response.ui) setUiBlock(response.ui);
      if (response.debug) setDebugInfo(response.debug);

      setMessages(prev => [...prev, {
        role: 'assistant',
        content: response.chat_message,
        meta: {
          intent: response.debug?.intent || undefined,
          capabilities: response.debug?.capabilities_executed?.map(k => ({ key: k, status: 'SUCCEEDED' })),
        },
      }]);

      // Refresh events
      try {
        const state = await fetchMcpSessionStateV2(appId, sid!);
        setEvents(state.events || []);
      } catch {}
    } catch (err) {
      setMessages(prev => [...prev, { role: 'system', content: `Erro: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  const handleActionClick = async (action: V2UIAction) => {
    if (action.requires_confirmation) {
      setConfirmAction(action);
      return;
    }
    await executeAction(action);
  };

  const executeAction = async (action: V2UIAction) => {
    if (!sessionId) return;
    setConfirmAction(null);
    setSending(true);
    try {
      const response: V2Response = await executeMcpActionV2(appId, sessionId, action.action_key);
      if (response.journey_state) setJourneyState(response.journey_state);
      if (response.ui) setUiBlock(response.ui);
      if (response.debug) setDebugInfo(response.debug);
      setMessages(prev => [...prev, { role: 'system', content: response.chat_message }]);
      // Refresh events
      try {
        const state = await fetchMcpSessionStateV2(appId, sessionId);
        setEvents(state.events || []);
      } catch {}
    } catch (err) {
      setMessages(prev => [...prev, { role: 'system', content: `Erro na ação: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 200px)' }}>
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-surface-raised rounded-t-2xl">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide">V2 Console</span>
          {sessionId && <span className="text-[10px] text-muted font-mono">Session: {sessionId.slice(0, 8)}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">CPF:</span>
          <input
            value={cpfInput} onChange={(e) => setCpfInput(e.target.value)}
            placeholder="123.456.789-01"
            className="text-xs rounded px-2 py-1 bg-surface-hover text-slate-100 border border-slate-600/40 w-36 focus:outline-none focus:ring-1 focus:ring-accent/60"
          />
          {sessions.length > 0 && (
            <select
              value={sessionId || ''}
              onChange={(e) => e.target.value ? loadSession(e.target.value) : handleNewSession()}
              className="text-xs rounded px-2 py-1 bg-surface-hover text-slate-100 border border-slate-600/40"
            >
              <option value="">Nova sessão</option>
              {sessions.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.customer_cpf || 'Sem CPF'} — {new Date(s.updated_at).toLocaleString('pt-BR')}
                </option>
              ))}
            </select>
          )}
          <button onClick={handleNewSession}
            className="text-xs px-3 py-1.5 rounded-md bg-accent text-white font-semibold hover:opacity-90 transition-opacity">
            Nova Sessão
          </button>
        </div>
      </div>

      {/* Main 3-panel layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Journey Sidebar */}
        <div className="w-60 border-r border-border bg-surface overflow-y-auto p-3 space-y-3 shrink-0">
          <JourneySidebar journeyState={journeyState} debug={debugInfo} />
        </div>

        {/* Center: Dynamic Panel Area */}
        <div className="flex-1 overflow-y-auto p-4">
          <DynamicPanelArea uiBlock={uiBlock} onAction={handleActionClick} sending={sending} />
          {/* Confirm dialog */}
          {confirmAction && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
              <div className="card p-6 max-w-sm space-y-4">
                <h3 className="text-sm font-semibold">Confirmar Ação</h3>
                <p className="text-xs text-muted">Deseja executar <strong className="text-slate-200">{confirmAction.label}</strong>?</p>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setConfirmAction(null)} className="px-3 py-1.5 rounded text-xs bg-surface-hover text-muted hover:text-slate-100">Cancelar</button>
                  <button onClick={() => executeAction(confirmAction)} className="px-3 py-1.5 rounded text-xs bg-accent text-white font-semibold hover:opacity-90">Confirmar</button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Chat Panel */}
        <div className="w-80 border-l border-border flex flex-col bg-surface shrink-0">
          <div className="px-3 py-2 border-b border-border text-xs font-semibold uppercase tracking-wide">Chat</div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
            {messages.length === 0 && (
              <div className="text-center text-muted text-xs py-6">
                <p>Inicie uma conversa.</p>
                <p className="mt-1 text-[10px]">Informe o CPF e descreva o problema do cliente.</p>
              </div>
            )}
            {messages.map((msg, i) => (
              <ChatBubble key={i} msg={msg} />
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-surface-hover rounded-lg px-3 py-1.5 flex gap-1">
                  <span className="w-1.5 h-1.5 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-accent rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-accent rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 px-3 py-2 border-t border-border">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
              placeholder="Mensagem..."
              disabled={sending}
              className="flex-1 rounded-lg px-2 py-1.5 bg-surface-hover text-xs text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-50"
            />
            <button onClick={handleSend} disabled={!input.trim() || sending}
              className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
              Enviar
            </button>
          </div>
        </div>
      </div>

      {/* Bottom: Observability bar */}
      <div className="border-t border-border bg-surface-raised">
        <button onClick={() => setShowObservability(!showObservability)}
          className="w-full flex items-center justify-between px-4 py-1.5 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Observability ({events.length} events)</span>
          <span className="text-muted">{showObservability ? '▼' : '▲'}</span>
        </button>
        {showObservability && (
          <div className="px-4 pb-3 max-h-48 overflow-y-auto">
            <EventTimeline events={events} />
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Journey Sidebar ─────────────────────────────────────────────────────── */

function JourneySidebar({ journeyState, debug }: { journeyState: V2JourneyState | null; debug: V2Response['debug'] | null }) {
  if (!journeyState) {
    return (
      <div className="text-center text-muted text-xs py-8">
        <p>Nenhuma jornada ativa.</p>
        <p className="mt-1 text-[10px]">Envie uma mensagem para iniciar.</p>
      </div>
    );
  }

  return (
    <>
      {/* Current Stage */}
      <div>
        <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Stage Atual</h4>
        <div className="rounded-lg bg-accent/10 border border-accent/30 px-3 py-2">
          <p className="text-xs font-semibold text-accent-light">{journeyState.stage_name || journeyState.stage_code}</p>
          {journeyState.stage_type && (
            <span className="text-[10px] text-muted">{journeyState.stage_type}</span>
          )}
        </div>
      </div>

      {/* Journey Info */}
      <div>
        <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Journey</h4>
        <div className="space-y-1 text-xs">
          <div className="flex justify-between rounded-lg bg-surface-hover px-2 py-1.5">
            <span className="text-muted">Code</span>
            <span className="font-mono text-[10px]">{journeyState.journey_code}</span>
          </div>
          {journeyState.journey_version && (
            <div className="flex justify-between rounded-lg bg-surface-hover px-2 py-1.5">
              <span className="text-muted">Version</span>
              <span className="font-mono text-[10px]">{journeyState.journey_version}</span>
            </div>
          )}
        </div>
      </div>

      {/* Capabilities */}
      {debug?.capabilities_executed && debug.capabilities_executed.length > 0 && (
        <div>
          <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Capabilities</h4>
          <div className="space-y-1">
            {debug.capabilities_executed.map((cap, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-surface-hover px-2 py-1.5 text-[10px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-mono truncate">{cap}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tools Called */}
      {debug?.tools_called && debug.tools_called.length > 0 && (
        <div>
          <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Tools</h4>
          <div className="space-y-1">
            {debug.tools_called.map((tool, i) => (
              <div key={i} className="rounded-lg bg-surface-hover px-2 py-1 text-[10px] font-mono text-muted">{typeof tool === 'string' ? tool : JSON.stringify(tool)}</div>
            ))}
          </div>
        </div>
      )}

      {/* Transitions */}
      {journeyState.transitions && journeyState.transitions.length > 0 && (
        <div>
          <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Transições</h4>
          <div className="space-y-1">
            {journeyState.transitions.map((t, i) => (
              <div key={i} className="flex items-center gap-2 text-[10px]">
                <span className="text-muted">&rarr;</span>
                <span className="font-mono">{t.to}</span>
                {t.description && t.description !== t.to && <span className="text-muted truncate">({t.description})</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Intent */}
      {debug?.intent && (
        <div>
          <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted mb-2">Intent</h4>
          <div className="rounded-lg bg-surface-hover px-2 py-1.5 text-[10px]">
            <span className="font-mono text-accent-light">{debug.intent.intent}</span>
            <span className="text-muted ml-2">{((debug.intent.confidence || 0) * 100).toFixed(0)}%</span>
          </div>
        </div>
      )}

      {/* UI Score */}
      {debug?.ui_resolver_score !== undefined && debug.ui_resolver_score > 0 && (
        <div className="text-[10px] text-muted">
          UI Score: <span className="font-mono text-cyan-400">{debug.ui_resolver_score}</span>
        </div>
      )}
    </>
  );
}

/* ─── Dynamic Panel Area ──────────────────────────────────────────────────── */

function DynamicPanelArea({ uiBlock, onAction, sending }: { uiBlock: V2UIBlock | null; onAction: (a: V2UIAction) => void; sending: boolean }) {
  if (!uiBlock) {
    return (
      <div className="flex items-center justify-center h-full text-muted text-sm">
        <div className="text-center space-y-2">
          <div className="text-4xl opacity-30">📊</div>
          <p>Envie uma mensagem para ver o painel dinâmico.</p>
          <p className="text-[10px]">O componente UI será resolvido automaticamente.</p>
        </div>
      </div>
    );
  }

  // ClarifyPanel
  if (uiBlock.component === 'ClarifyPanel') {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="card p-8 max-w-md text-center space-y-3">
          <div className="text-3xl">🤔</div>
          <p className="text-sm text-slate-200">{uiBlock.data?.message || 'Não entendi. Pode reformular?'}</p>
          <p className="text-xs text-muted">Tente descrever o problema de outra forma.</p>
        </div>
      </div>
    );
  }

  // GenericFallbackPanel
  if (uiBlock.component === 'GenericFallbackPanel') {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Raw Data</span>
          <span className="text-[10px] text-muted">(nenhum componente UI específico)</span>
        </div>
        <pre className="rounded-xl bg-surface-hover border border-border p-4 text-xs font-mono text-slate-300 overflow-auto max-h-[60vh]">
          {JSON.stringify(uiBlock.data, null, 2)}
        </pre>
        {uiBlock.actions.length > 0 && <ActionBar actions={uiBlock.actions} onAction={onAction} sending={sending} />}
      </div>
    );
  }

  // Generic Component Renderer
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs font-semibold uppercase tracking-wide">{uiBlock.component}</span>
        <span className="text-[10px] text-muted">v{uiBlock.version}</span>
        {uiBlock.resolver_score > 0 && <span className="text-[10px] text-cyan-400 font-mono">score: {uiBlock.resolver_score}</span>}
      </div>

      <GenericComponentRenderer contract={uiBlock.contract} data={uiBlock.data} schema={uiBlock.schema} />

      {uiBlock.actions.length > 0 && <ActionBar actions={uiBlock.actions} onAction={onAction} sending={sending} />}
    </div>
  );
}

/* ─── Generic Component Renderer ──────────────────────────────────────────── */

function GenericComponentRenderer({ contract, data, schema }: { contract: { sections: any[] }; data: Record<string, any>; schema: Record<string, any> }) {
  const sections = contract?.sections || [];

  // Flatten capability outputs: if data has nested capability keys, merge them
  const flatData: Record<string, any> = {};
  for (const [key, val] of Object.entries(data || {})) {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      // Capability output - spread its fields
      for (const [k, v] of Object.entries(val)) {
        flatData[k] = v;
      }
      flatData[key] = val; // Also keep the nested version
    } else {
      flatData[key] = val;
    }
  }

  if (sections.length === 0) {
    // No contract defined - render all data
    return (
      <div className="space-y-3">
        {Object.entries(flatData).map(([key, val]) => (
          <div key={key} className="card p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{key}</span>
            {typeof val === 'object' ? (
              <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(val, null, 2)}</pre>
            ) : (
              <p className="mt-1 text-sm text-slate-200">{String(val)}</p>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {sections.map((section: any, si: number) => {
        const type = (section.type || section.layout || 'DETAIL').toUpperCase();
        const rawFields = section.fields || [];
        const fields = rawFields.map((f: any) => typeof f === 'string' ? { key: f, label: f.split('.').pop() } : f);
        const title = section.title || section.label;

        if (type === 'HEADER') {
          return (
            <div key={si} className="card p-4">
              {title && <h3 className="text-sm font-semibold mb-3">{title}</h3>}
              <div className="grid grid-cols-2 gap-2">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="flex justify-between items-center rounded-lg bg-surface-hover px-3 py-2">
                    <span className="text-xs text-muted">{f.label || f.key}</span>
                    <span className="text-xs font-semibold">{resolveField(flatData, f.key)}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'KPI') {
          return (
            <div key={si} className="card p-4">
              {title && <h3 className="text-sm font-semibold mb-3">{title}</h3>}
              <div className="grid grid-cols-3 gap-3">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="text-center rounded-lg bg-surface-hover px-3 py-3">
                    <p className="text-lg font-bold text-cyan-400">{resolveField(flatData, f.key) ?? '—'}</p>
                    <p className="text-[10px] text-muted uppercase mt-1">{f.label || f.key}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'TABLE') {
          const rows = resolveTableData(flatData, fields, section.data_key);
          return (
            <div key={si} className="card overflow-hidden">
              {title && <h3 className="text-sm font-semibold px-4 py-3 border-b border-border">{title}</h3>}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-surface-hover">
                      {fields.map((f: any, fi: number) => (
                        <th key={fi} className="text-left px-4 py-2 text-muted font-semibold uppercase tracking-wide text-[10px]">{f.label || f.key}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row: any, ri: number) => (
                      <tr key={ri} className="border-t border-border hover:bg-surface-hover/50">
                        {fields.map((f: any, fi: number) => (
                          <td key={fi} className="px-4 py-2 text-slate-200">{typeof row[f.key] === 'object' ? JSON.stringify(row[f.key]) : String(row[f.key] ?? '—')}</td>
                        ))}
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr><td colSpan={fields.length} className="px-4 py-4 text-center text-muted">Sem dados.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        if (type === 'DETAIL') {
          return (
            <div key={si} className="card p-4">
              {title && <h3 className="text-sm font-semibold mb-3">{title}</h3>}
              <div className="space-y-2">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="flex justify-between items-start rounded-lg bg-surface-hover px-3 py-2">
                    <span className="text-xs text-muted shrink-0">{f.label || f.key}</span>
                    <span className="text-xs text-slate-200 text-right ml-3 font-mono">{formatValue(resolveField(flatData, f.key))}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'FORM') {
          return (
            <div key={si} className="card p-4">
              {title && <h3 className="text-sm font-semibold mb-3">{title}</h3>}
              <div className="space-y-3">
                {fields.map((f: any, fi: number) => (
                  <div key={fi}>
                    <label className="text-[10px] text-muted uppercase tracking-wide">{f.label || f.key}</label>
                    <input
                      defaultValue={resolveField(flatData, f.key) ?? ''}
                      placeholder={f.placeholder || ''}
                      className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        }

        // Default: raw JSON for unknown section types
        return (
          <div key={si} className="card p-4">
            <span className="text-[10px] text-muted uppercase">{type}</span>
            <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(section, null, 2)}</pre>
          </div>
        );
      })}
    </div>
  );
}

function resolveField(data: Record<string, any>, key: string): any {
  if (!key) return undefined;
  // Support dot-notation: "customer.name"
  const parts = key.split('.');
  let val: any = data;
  for (const p of parts) {
    if (val == null) return undefined;
    val = val[p];
  }
  return val;
}

function resolveTableData(data: Record<string, any>, fields: any[], dataKey?: string): any[] {
  // Find array data
  if (dataKey && data[dataKey] && Array.isArray(data[dataKey])) return data[dataKey];
  // Search for first array in data
  for (const val of Object.values(data)) {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') return val;
    if (typeof val === 'object' && val !== null) {
      for (const inner of Object.values(val)) {
        if (Array.isArray(inner) && inner.length > 0 && typeof inner[0] === 'object') return inner;
      }
    }
  }
  return [];
}

function formatValue(val: any): string {
  if (val === undefined || val === null) return '—';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

/* ─── Action Bar ──────────────────────────────────────────────────────────── */

function ActionBar({ actions, onAction, sending }: { actions: V2UIAction[]; onAction: (a: V2UIAction) => void; sending: boolean }) {
  const styleMap: Record<string, string> = {
    primary: 'bg-accent text-white hover:opacity-90',
    secondary: 'bg-surface-hover text-slate-200 border border-slate-600/40 hover:bg-slate-600/40',
    danger: 'bg-rose-600/20 border border-rose-500/30 text-rose-300 hover:bg-rose-600/30',
  };

  return (
    <div className="flex flex-wrap gap-2 pt-2">
      {actions.map((action, i) => (
        <button
          key={i}
          onClick={() => onAction(action)}
          disabled={sending}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${styleMap[action.style] || styleMap.secondary}`}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

/* ─── Chat Bubble (compact for V2) ────────────────────────────────────────── */

function ChatBubble({ msg }: { msg: McpMessage }) {
  if (msg.role === 'system') {
    return (
      <div className="flex justify-center">
        <span className="text-[10px] text-muted bg-surface-hover px-2 py-0.5 rounded-full">{msg.content}</span>
      </div>
    );
  }
  const isUser = msg.role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[90%] rounded-lg px-3 py-1.5 text-xs ${
        isUser
          ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-100'
          : 'bg-surface-hover border border-border text-slate-200'
      }`}>
        <p className="whitespace-pre-wrap">{msg.content}</p>
        {msg.meta?.intent && (
          <div className="mt-1 flex items-center gap-1.5">
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-accent/20 text-accent-light font-mono">{msg.meta.intent.intent}</span>
            <span className="text-[9px] text-muted">{((msg.meta.intent.confidence || 0) * 100).toFixed(0)}%</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Event Timeline (Observability) ──────────────────────────────────────── */

function EventTimeline({ events }: { events: V2Event[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-muted text-center py-4">Nenhum evento registrado nesta sessão.</p>;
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
    <div className="flex flex-wrap gap-1.5">
      {events.map((evt) => (
        <div key={evt.id} className="flex items-center gap-1.5 rounded-lg bg-surface-hover px-2 py-1 text-[10px]">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${typeColors[evt.event_type] || 'bg-slate-500'}`} />
          <span className="font-mono text-muted">{evt.event_type}</span>
          {evt.duration_ms && <span className="text-slate-500">{evt.duration_ms}ms</span>}
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   V1 Console (backward compatibility)
   ═══════════════════════════════════════════════════════════════════════════════ */

function ConsoleV1({ app, sessions, appId }: { app: any; sessions: any[]; appId: string }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<McpMessage[]>([]);
  const [input, setInput] = useState('');
  const [cpfInput, setCpfInput] = useState('');
  const [sending, setSending] = useState(false);
  const [journeyState, setJourneyState] = useState<McpResponse['journey']>(null);
  const [lastCapabilities, setLastCapabilities] = useState<McpResponse['capabilities']>([]);
  const [lastActions, setLastActions] = useState<McpResponse['actions']>([]);
  const [lastTransitions, setLastTransitions] = useState<McpResponse['transitions']>([]);
  const [expandedCaps, setExpandedCaps] = useState<Set<number>>(new Set());
  const [memoryData, setMemoryData] = useState<MemoryData | null>(null);
  const [memoryMeta, setMemoryMeta] = useState<McpResponse['memory']>(null);
  const [rightTab, setRightTab] = useState<'journey' | 'memory'>('journey');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const loadSession = useCallback(async (sid: string) => {
    try {
      const s = await fetchMcpSession(appId, sid);
      setSessionId(sid);
      setCpfInput(s.customer_cpf || '');
      setMessages(s.history_json || []);
      if (s.current_stage_key) {
        setJourneyState({ journeyId: s.current_journey_id, journeyName: '', currentStage: s.current_stage_key, stageName: s.current_stage_key, stageType: 'NORMAL' });
      }
      try { setMemoryData(await fetchSessionMemory(appId, sid)); } catch {}
    } catch {}
  }, [appId]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setMessages(prev => [...prev, { role: 'user', content: text }]);
    setInput('');
    setSending(true);
    try {
      const response: McpResponse = await processMcpMessage(appId, { message: text, sessionId: sessionId || undefined, customerCpf: cpfInput || undefined });
      if (response.sessionId && !sessionId) setSessionId(response.sessionId);
      if (response.journey) setJourneyState(response.journey);
      setLastCapabilities(response.capabilities || []);
      setLastActions(response.actions || []);
      setLastTransitions(response.transitions || []);
      if (response.memory) setMemoryMeta(response.memory);
      const sid = response.sessionId || sessionId;
      if (sid) fetchSessionMemory(appId, sid).then(setMemoryData).catch(() => {});
      setMessages(prev => [...prev, { role: 'assistant', content: response.message, meta: { intent: response.intent || undefined, capabilities: response.capabilities?.map(c => ({ key: c.capabilityKey, status: c.status })) } }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'system', content: `Erro: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  const handleAction = async (capabilityKey: string) => {
    if (!sessionId || !capabilityKey) return;
    setSending(true);
    try {
      const result = await executeMcpAction(appId, sessionId, { capabilityKey });
      const cap = result.capability;
      setMessages(prev => [...prev, { role: 'system', content: `Ação executada: ${cap.capabilityKey} → ${cap.status}${cap.duration_ms ? ` (${cap.duration_ms}ms)` : ''}`, meta: { capability: cap } }]);
      if (cap.status === 'SUCCEEDED') setLastCapabilities(prev => [...prev, cap]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'system', content: `Erro na ação: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  const handleNewSession = () => {
    setSessionId(null); setMessages([]); setCpfInput(''); setJourneyState(null);
    setLastCapabilities([]); setLastActions([]); setLastTransitions([]);
    setExpandedCaps(new Set()); setMemoryData(null); setMemoryMeta(null);
  };

  return (
    <div className="flex gap-4" style={{ height: 'calc(100vh - 200px)' }}>
      <div className="flex-1 flex flex-col card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide">MCP Console</span>
            {sessionId && <span className="text-[10px] text-muted font-mono">Session: {sessionId.slice(0, 8)}</span>}
          </div>
          <div className="flex items-center gap-2">
            {sessions.length > 0 && (
              <select value={sessionId || ''} onChange={(e) => e.target.value ? loadSession(e.target.value) : handleNewSession()}
                className="text-xs rounded px-2 py-1 bg-surface-hover text-slate-100 border border-slate-600/40">
                <option value="">Nova sessão</option>
                {sessions.map((s: any) => (
                  <option key={s.id} value={s.id}>{s.customer_cpf || 'Sem CPF'} — {new Date(s.updated_at).toLocaleString('pt-BR')}</option>
                ))}
              </select>
            )}
            <button onClick={handleNewSession} className="text-xs px-3 py-1.5 rounded-md bg-accent text-white font-semibold hover:opacity-90 transition-opacity">Nova Sessão</button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 border-b border-border bg-surface">
          <span className="text-xs text-muted">CPF:</span>
          <input value={cpfInput} onChange={(e) => setCpfInput(e.target.value)} placeholder="123.456.789-01"
            className="flex-1 text-xs rounded px-2 py-1 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {messages.length === 0 && (
            <div className="text-center text-muted text-sm py-8">
              <p className="mb-2">Inicie uma conversa.</p>
              <p className="text-xs">Informe o CPF e descreva o problema do cliente.</p>
            </div>
          )}
          {messages.map((msg, i) => (
            <MessageBubble key={i} msg={msg} index={i} expandedCaps={expandedCaps} setExpandedCaps={setExpandedCaps} />
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-surface-hover rounded-xl px-4 py-2 flex gap-1">
                <span className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 bg-accent rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          {lastActions.length > 0 && !sending && (
            <div className="flex flex-wrap gap-2 pt-1">
              {lastActions.map((action, i) => (
                <button key={i} onClick={() => action.capability ? handleAction(action.capability) : null}
                  disabled={sending || !action.capability}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 text-xs font-semibold hover:bg-cyan-600/30 disabled:opacity-40 transition-colors">
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-4 py-3 border-t border-border">
          <input value={input} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder="Descreva o problema do cliente..." disabled={sending}
            className="flex-1 rounded-lg px-3 py-2 bg-surface-hover text-sm text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 disabled:opacity-50" />
          <button onClick={handleSend} disabled={!input.trim() || sending}
            className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            Enviar
          </button>
        </div>
      </div>

      <div className="w-80 flex flex-col gap-0 overflow-hidden">
        <div className="flex border-b border-border bg-surface-raised rounded-t-2xl">
          <button onClick={() => setRightTab('journey')}
            className={`flex-1 px-3 py-2 text-xs font-semibold transition-colors ${rightTab === 'journey' ? 'text-white border-b-2 border-accent' : 'text-muted hover:text-slate-200'}`}>
            Journey
          </button>
          <button onClick={() => setRightTab('memory')}
            className={`flex-1 px-3 py-2 text-xs font-semibold transition-colors relative ${rightTab === 'memory' ? 'text-white border-b-2 border-accent' : 'text-muted hover:text-slate-200'}`}>
            Memory
            {memoryMeta && memoryMeta.customerMemoryItems > 0 && <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-cyan-400" />}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto space-y-4 p-2 pt-3">
          {rightTab === 'journey' ? (
            <>
              <div className="card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide mb-3">Journey State</h3>
                {journeyState ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="font-semibold">{journeyState.journeyName || 'Journey'}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-surface-hover px-3 py-2">
                      <span className="text-muted">Stage</span>
                      <span className="font-mono font-semibold">{journeyState.stageName || journeyState.currentStage}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-surface-hover px-3 py-2">
                      <span className="text-muted">Type</span>
                      <StatusBadge value={journeyState.stageType} />
                    </div>
                  </div>
                ) : <p className="text-xs text-muted">Nenhuma jornada ativa.</p>}
              </div>
              <div className="card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide mb-3">Capabilities</h3>
                {lastCapabilities.length === 0 ? <p className="text-xs text-muted">Nenhuma capability executada.</p> : (
                  <div className="space-y-2">
                    {lastCapabilities.map((cap, i) => (
                      <div key={i} className="rounded-lg bg-surface-hover px-3 py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-medium">{cap.capabilityKey}</span>
                          <span className={`text-[10px] font-semibold ${cap.status === 'SUCCEEDED' ? 'text-emerald-400' : 'text-rose-400'}`}>{cap.status}</span>
                        </div>
                        {cap.duration_ms && <span className="text-muted text-[10px]">{cap.duration_ms}ms</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {lastTransitions.length > 0 && (
                <div className="card p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide mb-3">Transitions</h3>
                  <div className="space-y-1">
                    {lastTransitions.map((t, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <span className="text-muted">&rarr;</span>
                        <span className="font-mono">{t.to}</span>
                        {t.conditionPass !== undefined && <span className={`text-[10px] ${t.conditionPass ? 'text-emerald-400' : 'text-rose-400'}`}>{t.conditionPass ? 'pass' : 'fail'}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <MemoryPanel memory={memoryData} meta={memoryMeta} />
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── V1 Message Bubble ───────────────────────────────────────────────────── */

function MessageBubble({ msg, index, expandedCaps, setExpandedCaps }: { msg: McpMessage; index: number; expandedCaps: Set<number>; setExpandedCaps: React.Dispatch<React.SetStateAction<Set<number>>> }) {
  if (msg.role === 'system') {
    return (
      <div className="flex justify-center">
        <span className="text-[10px] text-muted bg-surface-hover px-3 py-1 rounded-full">{msg.content}</span>
      </div>
    );
  }
  const isUser = msg.role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${isUser ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-100' : 'bg-surface-hover border border-border text-slate-200'}`}>
        <p className="whitespace-pre-wrap">{msg.content}</p>
        {msg.meta?.intent && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/20 text-accent-light font-mono">{msg.meta.intent.intent}</span>
            <span className="text-[10px] text-muted">{(msg.meta.intent.confidence * 100).toFixed(0)}%</span>
          </div>
        )}
        {msg.meta?.capabilities && msg.meta.capabilities.length > 0 && (
          <div className="mt-2 space-y-1">
            <button onClick={() => { setExpandedCaps(prev => { const next = new Set(prev); next.has(index) ? next.delete(index) : next.add(index); return next; }); }} className="text-[10px] text-muted hover:text-slate-300 transition-colors">
              {expandedCaps.has(index) ? '▼' : '▶'} {msg.meta.capabilities.length} capability(ies)
            </button>
            {expandedCaps.has(index) && (
              <div className="flex flex-wrap gap-1.5">
                {msg.meta.capabilities.map((c, ci) => (
                  <span key={ci} className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${c.status === 'SUCCEEDED' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                    {c.key} {c.status === 'SUCCEEDED' ? '✓' : '✗'}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Memory Panel ─────────────────────────────────────────────────────────── */

function MemoryPanel({ memory, meta }: { memory: MemoryData | null; meta: McpResponse['memory'] }) {
  const [expandedSection, setExpandedSection] = useState<string | null>('customer');
  const toggle = (section: string) => setExpandedSection(prev => prev === section ? null : section);

  if (!memory && !meta) {
    return <div className="card p-4"><p className="text-xs text-muted text-center py-4">Envie uma mensagem para ativar o Memory Layer.</p></div>;
  }

  const customerMem = memory?.customerMemory;
  const factsCount = customerMem ? Object.keys(customerMem.learnedFacts || {}).length : 0;
  const flagsCount = customerMem ? Object.keys(customerMem.riskFlags || {}).length : 0;
  const prefsCount = customerMem ? Object.keys(customerMem.preferences || {}).length : 0;

  return (
    <div className="space-y-3">
      {meta && (
        <div className="card p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div><p className="text-lg font-bold text-cyan-400">{meta.turnCount || 0}</p><p className="text-[10px] text-muted uppercase">Turnos</p></div>
            <div><p className="text-lg font-bold text-violet-400">{meta.journeyStagesVisited || 0}</p><p className="text-[10px] text-muted uppercase">Stages</p></div>
            <div><p className="text-lg font-bold text-amber-400">{meta.customerMemoryItems || 0}</p><p className="text-[10px] text-muted uppercase">Fatos</p></div>
          </div>
        </div>
      )}
      <div className="card overflow-hidden">
        <button onClick={() => toggle('customer')} className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Customer Memory</span>
          <span className="text-muted">{expandedSection === 'customer' ? '▼' : '▶'} {factsCount + flagsCount + prefsCount}</span>
        </button>
        {expandedSection === 'customer' && customerMem && (
          <div className="px-4 pb-3 space-y-2">
            {factsCount === 0 && flagsCount === 0 && prefsCount === 0 ? <p className="text-[10px] text-muted">Nenhuma memória de cliente ainda.</p> : (
              <>
                {Object.entries(customerMem.learnedFacts || {}).map(([key, val]) => (
                  <div key={key} className="rounded-lg bg-surface-hover px-3 py-1.5 text-xs">
                    <span className="text-cyan-400 font-mono text-[10px]">{key}</span>
                    <p className="text-slate-300 mt-0.5">{typeof val === 'object' ? JSON.stringify(val) : String(val)}</p>
                  </div>
                ))}
                {Object.entries(customerMem.riskFlags || {}).map(([key, val]) => (
                  <div key={key} className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-1.5 text-xs">
                    <span className="text-rose-400 font-mono text-[10px]">{key}</span>
                    <p className="text-slate-300 mt-0.5">{typeof val === 'object' ? JSON.stringify(val) : String(val)}</p>
                  </div>
                ))}
                {Object.entries(customerMem.preferences || {}).map(([key, val]) => (
                  <div key={key} className="rounded-lg bg-violet-500/10 border border-violet-500/20 px-3 py-1.5 text-xs">
                    <span className="text-violet-400 font-mono text-[10px]">{key}</span>
                    <p className="text-slate-300 mt-0.5">{typeof val === 'object' ? JSON.stringify(val) : String(val)}</p>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
      <div className="card overflow-hidden">
        <button onClick={() => toggle('journey')} className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Journey History</span>
          <span className="text-muted">{expandedSection === 'journey' ? '▼' : '▶'} {memory?.journeyState?.length || 0}</span>
        </button>
        {expandedSection === 'journey' && memory?.journeyState && (
          <div className="px-4 pb-3 space-y-1.5">
            {memory.journeyState.length === 0 ? <p className="text-[10px] text-muted">Nenhuma transição de jornada.</p> : (
              memory.journeyState.map((state: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                  <span className="font-mono text-[10px] font-medium">{state.stage_key}</span>
                  <span className="text-muted text-[10px]">{state.stage_name || state.stage_type}</span>
                  {state.capabilities_executed?.length > 0 && <span className="text-[10px] text-emerald-400 ml-auto">{state.capabilities_executed.length} caps</span>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
      <div className="card overflow-hidden">
        <button onClick={() => toggle('events')} className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Events</span>
          <span className="text-muted">{expandedSection === 'events' ? '▼' : '▶'} {memory?.operationalEvents?.length || 0}</span>
        </button>
        {expandedSection === 'events' && memory?.operationalEvents && (
          <div className="px-4 pb-3 space-y-1 max-h-60 overflow-y-auto">
            {memory.operationalEvents.length === 0 ? <p className="text-[10px] text-muted">Nenhum evento registrado.</p> : (
              memory.operationalEvents.slice(-30).reverse().map((evt: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-[10px] py-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${evt.event_type.includes('failed') ? 'bg-rose-500' : evt.event_type.includes('llm') ? 'bg-violet-500' : evt.event_type.includes('capability') ? 'bg-emerald-500' : 'bg-slate-500'}`} />
                  <span className="font-mono text-muted">{evt.event_type}</span>
                  {evt.duration_ms && <span className="text-slate-500 ml-auto">{evt.duration_ms}ms</span>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Config Tab ───────────────────────────────────────────────────────────── */

const API_CONFIG_PROXY = '/api/proxy';

function ConfigTab({ app, onUpdate }: { app: any; onUpdate: () => void }) {
  const [form, setForm] = useState({
    name: app.name || '',
    description: app.description || '',
    domain: app.domain || '',
    product_key: app.product_key || '',
    llm_resource_key: app.llm_resource_key || '',
    system_prompt: app.system_prompt || '',
    status: app.status || 'DRAFT',
    app_version: app.app_version || 'v1',
    intent_prompt_template: app.intent_prompt_template || '',
    default_domain_code: app.default_domain_code || '',
    intent_confidence_threshold: app.intent_confidence_threshold ?? 0.4,
    fallback_journey_code: app.fallback_journey_code || '',
    ui_theme: app.ui_theme || 'default',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Load dropdowns
  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [capabilities, setCapabilities] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${API_CONFIG_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`)
      .then(r => r.json()).then(d => setLlmResources(d.items || [])).catch(() => {});
    fetch('/api/domains')
      .then(r => r.json()).then(d => setDomains((d.items || []).filter((dom: any) => dom.isActive).map((dom: any) => dom.name))).catch(() => {});
    fetch(`${API_CONFIG_PROXY}/journey/api/products`)
      .then(r => r.json()).then(d => setProducts(d.items || d || [])).catch(() => {});
    fetchCapabilityCatalog()
      .then(d => setCapabilities(d.items || [])).catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await updateMcpApp(app.id, form);
      onUpdate();
      setMsg({ ok: true, text: 'Configuração salva!' });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const filteredCaps = capabilities.filter((c: any) =>
    !form.domain || c.domain?.toLowerCase() === form.domain.toLowerCase()
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Main Config */}
      <div className="lg:col-span-2 card p-6 space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide">Configuração do App</h3>

        {msg && (
          <div className={`rounded-lg px-4 py-2 text-sm ${msg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
            {msg.text}
          </div>
        )}

        <div className="space-y-3">
          {/* App Version Toggle */}
          <div>
            <label className="text-xs text-muted uppercase tracking-wide">App Version</label>
            <div className="flex gap-2 mt-1">
              {['v1', 'v2'].map(v => (
                <button key={v} onClick={() => setForm(f => ({ ...f, app_version: v }))}
                  className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${form.app_version === v ? 'bg-accent text-white' : 'bg-surface-hover text-muted hover:text-slate-200 border border-slate-600/40'}`}>
                  {v.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-muted uppercase tracking-wide">Name</label>
            <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
          </div>
          <div>
            <label className="text-xs text-muted uppercase tracking-wide">Description</label>
            <input value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Domain</label>
              <select value={form.domain} onChange={(e) => setForm(f => ({ ...f, domain: e.target.value, default_domain_code: e.target.value }))}
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                <option value="">Selecione...</option>
                {domains.map(d => <option key={d} value={d}>{d}</option>)}
                {form.domain && !domains.includes(form.domain) && <option value={form.domain}>{form.domain}</option>}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">Product Key</label>
              <select value={form.product_key} onChange={(e) => setForm(f => ({ ...f, product_key: e.target.value }))}
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                <option value="">Selecione...</option>
                {(form.domain ? products.filter((p: any) => p.domain === form.domain || p.domain_code === form.domain) : products).map((p: any) => (
                  <option key={p.product_key || p.code} value={p.product_key || p.code}>{p.name || p.product_key || p.code}</option>
                ))}
                {form.product_key && !(form.domain ? products.filter((p: any) => p.domain === form.domain || p.domain_code === form.domain) : products).some((p: any) => (p.product_key || p.code) === form.product_key) && (
                  <option value={form.product_key}>{form.product_key}</option>
                )}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted uppercase tracking-wide">LLM Resource</label>
            <select value={form.llm_resource_key} onChange={(e) => setForm(f => ({ ...f, llm_resource_key: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
              <option value="">Selecione...</option>
              {llmResources.map((r: any) => (
                <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>{r.name || r.display_name || r.resourceKey || r.resource_key}</option>
              ))}
              {form.llm_resource_key && !llmResources.some((r: any) => (r.resourceKey || r.resource_key) === form.llm_resource_key) && (
                <option value={form.llm_resource_key}>{form.llm_resource_key}</option>
              )}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted uppercase tracking-wide">Status</label>
            <select value={form.status} onChange={(e) => setForm(f => ({ ...f, status: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
              <option value="DRAFT">DRAFT</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          {/* V1 fields: System Prompt */}
          {form.app_version === 'v1' && (
            <div>
              <label className="text-xs text-muted uppercase tracking-wide">System Prompt</label>
              <textarea value={form.system_prompt} onChange={(e) => setForm(f => ({ ...f, system_prompt: e.target.value }))} rows={8}
                placeholder="Custom intent classification prompt..."
                className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>
          )}

          {/* V2 fields */}
          {form.app_version === 'v2' && (
            <>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Intent Prompt Template</label>
                <textarea value={form.intent_prompt_template} onChange={(e) => setForm(f => ({ ...f, intent_prompt_template: e.target.value }))} rows={8}
                  placeholder="Você é um classificador de intenções. Responda em formato json com os campos: intent, confidence, entities..."
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
                <p className="text-[10px] text-amber-400/70 mt-1">O prompt deve conter a palavra &quot;json&quot; para funcionar com OpenAI response_format.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Default Domain Code</label>
                  <input value={form.default_domain_code} onChange={(e) => setForm(f => ({ ...f, default_domain_code: e.target.value }))}
                    placeholder="telecom"
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Intent Confidence Threshold</label>
                  <input type="number" step="0.05" min="0" max="1" value={form.intent_confidence_threshold}
                    onChange={(e) => setForm(f => ({ ...f, intent_confidence_threshold: parseFloat(e.target.value) || 0.4 }))}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Fallback Journey Code</label>
                  <input value={form.fallback_journey_code} onChange={(e) => setForm(f => ({ ...f, fallback_journey_code: e.target.value }))}
                    placeholder="generic_support"
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">UI Theme</label>
                  <input value={form.ui_theme} onChange={(e) => setForm(f => ({ ...f, ui_theme: e.target.value }))}
                    placeholder="default"
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <button onClick={handleSave} disabled={saving}
            className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            {saving ? 'Salvando...' : 'Salvar Configuração'}
          </button>
        </div>
      </div>

      {/* Capabilities Sidebar */}
      <div className="space-y-4">
        <div className="card p-5 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Capabilities Disponíveis</h4>
          <p className="text-[10px] text-slate-500">
            Capabilities do domínio <strong className="text-slate-300">{form.domain || '—'}</strong>. Para vincular a um App, adicione em uma Journey no Editor.
          </p>
          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {filteredCaps.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">Nenhuma capability{form.domain ? ` no domínio ${form.domain}` : ''}.</p>
            ) : (
              filteredCaps.map((cap: any) => (
                <div key={cap.capability_key} className="px-3 py-2 rounded-lg bg-surface-hover border border-slate-700/30 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200 truncate">{cap.display_name || cap.capability_key}</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded ${cap.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
                      {cap.status}
                    </span>
                  </div>
                  <p className="text-slate-500 font-mono text-[10px] mt-0.5 truncate">{cap.capability_key}</p>
                </div>
              ))
            )}
          </div>
          <Link href="/tech/capabilities" className="block text-center text-xs text-accent-light hover:text-white transition-colors pt-1">
            Ver todas as capabilities →
          </Link>
        </div>

        <div className="card p-5 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Journeys Vinculadas</h4>
          <p className="text-[10px] text-slate-500">
            Journeys do produto <strong className="text-slate-300">{form.product_key || '—'}</strong> serão executadas neste App.
          </p>
          <Link href="/studio/journeys" className="block text-center text-xs text-accent-light hover:text-white transition-colors">
            Ir para Journey Designer →
          </Link>
        </div>
      </div>
    </div>
  );
}
