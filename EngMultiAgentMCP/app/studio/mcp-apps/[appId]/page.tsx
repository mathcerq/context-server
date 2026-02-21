'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchMcpApp, fetchMcpSessions, fetchMcpSession, processMcpMessage, executeMcpAction, updateMcpApp, fetchSessionMemory, fetchCustomerMemory } from '@/lib/api';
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

/* ─── Main Page ────────────────────────────────────────────────────────────── */

export default function McpAppConsolePage({ params }: { params: { appId: string } }) {
  const appQuery = useQuery({ queryKey: ['mcpApp', params.appId], queryFn: () => fetchMcpApp(params.appId) });
  const sessionsQuery = useQuery({ queryKey: ['mcpSessions', params.appId], queryFn: () => fetchMcpSessions(params.appId) });

  const [tab, setTab] = useState<'console' | 'config'>('console');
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

  // Load session history when selecting existing session
  const loadSession = useCallback(async (sid: string) => {
    try {
      const s = await fetchMcpSession(params.appId, sid);
      setSessionId(sid);
      setCpfInput(s.customer_cpf || '');
      setMessages(s.history_json || []);
      if (s.current_stage_key) {
        setJourneyState({ journeyId: s.current_journey_id, journeyName: '', currentStage: s.current_stage_key, stageName: s.current_stage_key, stageType: 'NORMAL' });
      }
      // Load memory for this session
      try {
        const mem = await fetchSessionMemory(params.appId, sid);
        setMemoryData(mem);
      } catch {}
    } catch {
      // ignore
    }
  }, [params.appId]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;

    const userMsg: McpMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const response: McpResponse = await processMcpMessage(params.appId, {
        message: text,
        sessionId: sessionId || undefined,
        customerCpf: cpfInput || undefined,
      });

      // Update session
      if (response.sessionId && !sessionId) setSessionId(response.sessionId);

      // Update journey state
      if (response.journey) setJourneyState(response.journey);

      // Store capabilities, actions, transitions, memory
      setLastCapabilities(response.capabilities || []);
      setLastActions(response.actions || []);
      setLastTransitions(response.transitions || []);
      if (response.memory) setMemoryMeta(response.memory);

      // Refresh memory data
      const sid = response.sessionId || sessionId;
      if (sid) {
        fetchSessionMemory(params.appId, sid).then(setMemoryData).catch(() => {});
      }

      // Add assistant message
      const assistantMsg: McpMessage = {
        role: 'assistant',
        content: response.message,
        meta: {
          intent: response.intent || undefined,
          capabilities: response.capabilities?.map(c => ({ key: c.capabilityKey, status: c.status })),
        },
      };
      setMessages(prev => [...prev, assistantMsg]);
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
      const result = await executeMcpAction(params.appId, sessionId, { capabilityKey });
      const cap = result.capability;
      setMessages(prev => [...prev, {
        role: 'system',
        content: `Ação executada: ${cap.capabilityKey} → ${cap.status}${cap.duration_ms ? ` (${cap.duration_ms}ms)` : ''}`,
        meta: { capability: cap },
      }]);
      if (cap.status === 'SUCCEEDED') {
        setLastCapabilities(prev => [...prev, cap]);
      }
    } catch (err) {
      setMessages(prev => [...prev, { role: 'system', content: `Erro na ação: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  const handleNewSession = () => {
    setSessionId(null);
    setMessages([]);
    setCpfInput('');
    setJourneyState(null);
    setLastCapabilities([]);
    setLastActions([]);
    setLastTransitions([]);
    setExpandedCaps(new Set());
    setMemoryData(null);
    setMemoryMeta(null);
  };

  if (appQuery.isLoading) return <div className="card p-6">Loading...</div>;
  if (appQuery.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load app.</div>;

  const app = appQuery.data;
  const sessions = sessionsQuery.data?.items || [];

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/studio/mcp-apps" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; MCP Apps</Link>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold">{app.name}</h2>
          <StatusBadge value={app.status} />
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
      ) : (
        <div className="flex gap-4" style={{ height: 'calc(100vh - 200px)' }}>
          {/* Left: Chat */}
          <div className="flex-1 flex flex-col card overflow-hidden">
            {/* Chat header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide">MCP Console</span>
                {sessionId && <span className="text-[10px] text-muted font-mono">Session: {sessionId.slice(0, 8)}</span>}
              </div>
              <div className="flex items-center gap-2">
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
                  className="text-xs px-2 py-1 rounded bg-surface-hover text-muted hover:text-slate-100 transition-colors">
                  Nova Sessão
                </button>
              </div>
            </div>

            {/* CPF input bar */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-border bg-surface">
              <span className="text-xs text-muted">CPF:</span>
              <input
                value={cpfInput}
                onChange={(e) => setCpfInput(e.target.value)}
                placeholder="123.456.789-01"
                className="flex-1 text-xs rounded px-2 py-1 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60"
              />
            </div>

            {/* Messages */}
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

              {/* Action buttons */}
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

            {/* Input */}
            <div className="flex items-center gap-2 px-4 py-3 border-t border-border">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                placeholder="Descreva o problema do cliente..."
                disabled={sending}
                className="flex-1 rounded-lg px-3 py-2 bg-surface-hover text-sm text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 disabled:opacity-50"
              />
              <button onClick={handleSend} disabled={!input.trim() || sending}
                className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                Enviar
              </button>
            </div>
          </div>

          {/* Right: Journey + Memory Panel */}
          <div className="w-80 flex flex-col gap-0 overflow-hidden">
            {/* Tab switcher */}
            <div className="flex border-b border-border bg-surface-raised rounded-t-2xl">
              <button onClick={() => setRightTab('journey')}
                className={`flex-1 px-3 py-2 text-xs font-semibold transition-colors ${rightTab === 'journey' ? 'text-white border-b-2 border-accent' : 'text-muted hover:text-slate-200'}`}>
                Journey
              </button>
              <button onClick={() => setRightTab('memory')}
                className={`flex-1 px-3 py-2 text-xs font-semibold transition-colors relative ${rightTab === 'memory' ? 'text-white border-b-2 border-accent' : 'text-muted hover:text-slate-200'}`}>
                Memory
                {memoryMeta && memoryMeta.customerMemoryItems > 0 && (
                  <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-cyan-400" />
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 p-2 pt-3">
              {rightTab === 'journey' ? (
                <>
                  {/* Journey info */}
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
                    ) : (
                      <p className="text-xs text-muted">Nenhuma jornada ativa.</p>
                    )}
                  </div>

                  {/* Capabilities executed */}
                  <div className="card p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide mb-3">Capabilities</h3>
                    {lastCapabilities.length === 0 ? (
                      <p className="text-xs text-muted">Nenhuma capability executada.</p>
                    ) : (
                      <div className="space-y-2">
                        {lastCapabilities.map((cap, i) => (
                          <div key={i} className="rounded-lg bg-surface-hover px-3 py-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-medium">{cap.capabilityKey}</span>
                              <span className={`text-[10px] font-semibold ${cap.status === 'SUCCEEDED' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {cap.status}
                              </span>
                            </div>
                            {cap.duration_ms && <span className="text-muted text-[10px]">{cap.duration_ms}ms</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Transitions */}
                  {lastTransitions.length > 0 && (
                    <div className="card p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide mb-3">Transitions</h3>
                      <div className="space-y-1">
                        {lastTransitions.map((t, i) => (
                          <div key={i} className="flex items-center gap-2 text-xs">
                            <span className="text-muted">&rarr;</span>
                            <span className="font-mono">{t.to}</span>
                            {t.conditionPass !== undefined && (
                              <span className={`text-[10px] ${t.conditionPass ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {t.conditionPass ? 'pass' : 'fail'}
                              </span>
                            )}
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
      )}
    </section>
  );
}

/* ─── Message Bubble ───────────────────────────────────────────────────────── */

function MessageBubble({ msg, index, expandedCaps, setExpandedCaps }: {
  msg: McpMessage;
  index: number;
  expandedCaps: Set<number>;
  setExpandedCaps: React.Dispatch<React.SetStateAction<Set<number>>>;
}) {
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
      <div className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${
        isUser
          ? 'bg-cyan-600/20 border border-cyan-500/30 text-cyan-100'
          : 'bg-surface-hover border border-border text-slate-200'
      }`}>
        <p className="whitespace-pre-wrap">{msg.content}</p>

        {/* Intent badge */}
        {msg.meta?.intent && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/20 text-accent-light font-mono">
              {msg.meta.intent.intent}
            </span>
            <span className="text-[10px] text-muted">
              {(msg.meta.intent.confidence * 100).toFixed(0)}%
            </span>
          </div>
        )}

        {/* Capability badges */}
        {msg.meta?.capabilities && msg.meta.capabilities.length > 0 && (
          <div className="mt-2 space-y-1">
            <button
              onClick={() => {
                setExpandedCaps(prev => {
                  const next = new Set(prev);
                  next.has(index) ? next.delete(index) : next.add(index);
                  return next;
                });
              }}
              className="text-[10px] text-muted hover:text-slate-300 transition-colors"
            >
              {expandedCaps.has(index) ? '▼' : '▶'} {msg.meta.capabilities.length} capability(ies)
            </button>
            {expandedCaps.has(index) && (
              <div className="flex flex-wrap gap-1.5">
                {msg.meta.capabilities.map((c, ci) => (
                  <span key={ci} className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                    c.status === 'SUCCEEDED' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}>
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
    return (
      <div className="card p-4">
        <p className="text-xs text-muted text-center py-4">Envie uma mensagem para ativar o Memory Layer.</p>
      </div>
    );
  }

  const customerMem = memory?.customerMemory;
  const factsCount = customerMem ? Object.keys(customerMem.learnedFacts || {}).length : 0;
  const flagsCount = customerMem ? Object.keys(customerMem.riskFlags || {}).length : 0;
  const prefsCount = customerMem ? Object.keys(customerMem.preferences || {}).length : 0;

  return (
    <div className="space-y-3">
      {/* Summary stats */}
      {meta && (
        <div className="card p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-lg font-bold text-cyan-400">{meta.turnCount || 0}</p>
              <p className="text-[10px] text-muted uppercase">Turnos</p>
            </div>
            <div>
              <p className="text-lg font-bold text-violet-400">{meta.journeyStagesVisited || 0}</p>
              <p className="text-[10px] text-muted uppercase">Stages</p>
            </div>
            <div>
              <p className="text-lg font-bold text-amber-400">{meta.customerMemoryItems || 0}</p>
              <p className="text-[10px] text-muted uppercase">Fatos</p>
            </div>
          </div>
        </div>
      )}

      {/* Customer Memory */}
      <div className="card overflow-hidden">
        <button onClick={() => toggle('customer')}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Customer Memory</span>
          <span className="text-muted">{expandedSection === 'customer' ? '▼' : '▶'} {factsCount + flagsCount + prefsCount}</span>
        </button>
        {expandedSection === 'customer' && customerMem && (
          <div className="px-4 pb-3 space-y-2">
            {factsCount === 0 && flagsCount === 0 && prefsCount === 0 ? (
              <p className="text-[10px] text-muted">Nenhuma memória de cliente ainda.</p>
            ) : (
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

      {/* Journey History */}
      <div className="card overflow-hidden">
        <button onClick={() => toggle('journey')}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Journey History</span>
          <span className="text-muted">{expandedSection === 'journey' ? '▼' : '▶'} {memory?.journeyState?.length || 0}</span>
        </button>
        {expandedSection === 'journey' && memory?.journeyState && (
          <div className="px-4 pb-3 space-y-1.5">
            {memory.journeyState.length === 0 ? (
              <p className="text-[10px] text-muted">Nenhuma transicao de jornada.</p>
            ) : (
              memory.journeyState.map((state: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                  <span className="font-mono text-[10px] font-medium">{state.stage_key}</span>
                  <span className="text-muted text-[10px]">
                    {state.stage_name || state.stage_type}
                  </span>
                  {state.capabilities_executed?.length > 0 && (
                    <span className="text-[10px] text-emerald-400 ml-auto">{state.capabilities_executed.length} caps</span>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Operational Events */}
      <div className="card overflow-hidden">
        <button onClick={() => toggle('events')}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wide hover:bg-surface-hover transition-colors">
          <span>Events</span>
          <span className="text-muted">{expandedSection === 'events' ? '▼' : '▶'} {memory?.operationalEvents?.length || 0}</span>
        </button>
        {expandedSection === 'events' && memory?.operationalEvents && (
          <div className="px-4 pb-3 space-y-1 max-h-60 overflow-y-auto">
            {memory.operationalEvents.length === 0 ? (
              <p className="text-[10px] text-muted">Nenhum evento registrado.</p>
            ) : (
              memory.operationalEvents.slice(-30).reverse().map((evt: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-[10px] py-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    evt.event_type.includes('failed') ? 'bg-rose-500' :
                    evt.event_type.includes('llm') ? 'bg-violet-500' :
                    evt.event_type.includes('capability') ? 'bg-emerald-500' : 'bg-slate-500'
                  }`} />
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

function ConfigTab({ app, onUpdate }: { app: any; onUpdate: () => void }) {
  const [form, setForm] = useState({
    name: app.name || '',
    description: app.description || '',
    domain: app.domain || '',
    product_key: app.product_key || '',
    llm_resource_key: app.llm_resource_key || '',
    system_prompt: app.system_prompt || '',
    status: app.status || 'DRAFT',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await updateMcpApp(app.id, form);
      onUpdate();
      setMsg({ ok: true, text: 'Saved!' });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card p-6 max-w-2xl space-y-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide">App Configuration</h3>

      {msg && (
        <div className={`rounded-lg px-4 py-2 text-sm ${msg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
          {msg.text}
        </div>
      )}

      <div className="space-y-3">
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
            <input value={form.domain} onChange={(e) => setForm(f => ({ ...f, domain: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
          </div>
          <div>
            <label className="text-xs text-muted uppercase tracking-wide">Product Key</label>
            <input value={form.product_key} onChange={(e) => setForm(f => ({ ...f, product_key: e.target.value }))}
              className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
          </div>
        </div>
        <div>
          <label className="text-xs text-muted uppercase tracking-wide">LLM Resource Key</label>
          <input value={form.llm_resource_key} onChange={(e) => setForm(f => ({ ...f, llm_resource_key: e.target.value }))}
            className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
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
        <div>
          <label className="text-xs text-muted uppercase tracking-wide">System Prompt</label>
          <textarea value={form.system_prompt} onChange={(e) => setForm(f => ({ ...f, system_prompt: e.target.value }))} rows={8}
            placeholder="Custom intent classification prompt..."
            className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button onClick={handleSave} disabled={saving}
          className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>
    </div>
  );
}
