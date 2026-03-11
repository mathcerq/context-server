'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { listAgents, getAgentCard, testAgent } from '@/lib/a2a-api';

type Agent = {
  domainCode: string;
  name: string;
  description: string;
  url: string;
  cardUrl: string;
  tasks: Record<string, number>;
};

type Skill = {
  id: string;
  name: string;
  description: string;
  tags: string[];
};

type AgentCard = {
  name: string;
  description: string;
  url: string;
  version: string;
  capabilities: Record<string, boolean>;
  skills: Skill[];
  securitySchemes: Record<string, unknown>;
};

type ChatMessage = {
  role: 'user' | 'agent' | 'system';
  text: string;
  timestamp: Date;
  taskId?: string;
  status?: string;
};

const CARD = 'rounded-2xl border border-border bg-surface-raised p-5 shadow-soft';

const STATUS_COLORS: Record<string, string> = {
  completed: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  working: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  failed: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  canceled: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  rejected: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  'input-required': 'bg-blue-500/20 text-blue-300 border-blue-500/30',
};

/* ─── Test Chat Drawer ─────────────────────────────────────────────────── */

function TestDrawer({
  agent,
  initialSkill,
  onClose,
}: {
  agent: Agent;
  initialSkill?: Skill | null;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Focus input on open
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Add welcome message on mount
  useEffect(() => {
    const welcomeLines = [
      `Conectado ao agente **${agent.name}** (${agent.domainCode}).`,
      initialSkill
        ? `Skill selecionada: **${initialSkill.name}** — ${initialSkill.description}`
        : 'Envie uma mensagem para testar o agente.',
    ];
    setMessages([{
      role: 'system',
      text: welcomeLines.join('\n'),
      timestamp: new Date(),
    }]);
    if (initialSkill) {
      setInput(initialSkill.description);
    }
  }, [agent, initialSkill]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = { role: 'user', text, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const result = await testAgent(agent.domainCode, text);
      const task = result.task;

      // Extract agent response from messages_json
      const agentMessages = (task.messages_json || []).filter((m: any) => m.role === 'agent');
      const agentText = agentMessages
        .flatMap((m: any) => (m.parts || []).filter((p: any) => p.type === 'text').map((p: any) => p.text))
        .join('\n\n') || '(sem resposta textual)';

      const agentMsg: ChatMessage = {
        role: 'agent',
        text: agentText,
        timestamp: new Date(),
        taskId: task.id,
        status: task.status,
      };
      setMessages(prev => [...prev, agentMsg]);
    } catch (err) {
      setMessages(prev => [...prev, {
        role: 'system',
        text: `Erro: ${(err as Error).message}`,
        timestamp: new Date(),
      }]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }, [input, sending, agent.domainCode]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      <div className="fixed top-0 right-0 h-full w-full max-w-xl z-50 bg-surface-raised border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
              <span className="text-lg">📡</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 truncate">Testar — {agent.name}</h2>
              <p className="text-[10px] text-muted font-mono">{agent.domainCode}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-slate-200 text-xl leading-none transition-colors px-2 shrink-0">
            &times;
          </button>
        </div>

        {/* Chat messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                msg.role === 'user'
                  ? 'bg-accent/20 border border-accent/30 text-slate-100'
                  : msg.role === 'system'
                    ? 'bg-slate-700/30 border border-slate-600/30 text-slate-400 text-xs'
                    : 'bg-surface border border-border text-slate-200'
              }`}>
                {/* Role label */}
                {msg.role !== 'user' && (
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`text-[10px] uppercase font-semibold ${
                      msg.role === 'agent' ? 'text-emerald-400' : 'text-slate-500'
                    }`}>
                      {msg.role === 'agent' ? agent.name : 'sistema'}
                    </span>
                    {msg.status && (
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${STATUS_COLORS[msg.status] || 'bg-slate-600/30 text-slate-400'}`}>
                        {msg.status}
                      </span>
                    )}
                  </div>
                )}

                {/* Text */}
                <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                {/* Footer */}
                <div className="flex items-center justify-between mt-2 gap-3">
                  <span className="text-[9px] text-muted">
                    {msg.timestamp.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  {msg.taskId && (
                    <span className="text-[9px] text-muted font-mono">
                      task: {msg.taskId.slice(0, 8)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Typing indicator */}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-surface border border-border rounded-xl px-4 py-3 flex items-center gap-2">
                <div className="flex gap-1">
                  <div className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:0ms]" />
                  <div className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:150ms]" />
                  <div className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:300ms]" />
                </div>
                <span className="text-xs text-muted ml-1">Processando...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="px-5 py-4 border-t border-border">
          <div className="flex gap-2 items-end">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Envie uma mensagem ao agente..."
              rows={2}
              disabled={sending}
              className="flex-1 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 transition-colors resize-none disabled:opacity-50"
            />
            <button
              onClick={handleSend}
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 disabled:opacity-40 transition-colors shrink-0"
            >
              {sending ? (
                <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M14 2L7 9M14 2L9.5 14L7 9M14 2L2 6.5L7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          </div>
          <p className="text-[10px] text-muted mt-1.5">Enter para enviar, Shift+Enter para nova linha</p>
        </div>
      </div>
    </>
  );
}

/* ─── A2A Agents Page ──────────────────────────────────────────────────── */

export default function A2AAgentsPage() {
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [testTarget, setTestTarget] = useState<{ agent: Agent; skill?: Skill | null } | null>(null);

  const agentsQ = useQuery({
    queryKey: ['a2a-agents'],
    queryFn: listAgents,
  });

  const cardQ = useQuery({
    queryKey: ['a2a-card', selectedDomain],
    queryFn: () => getAgentCard(selectedDomain!),
    enabled: !!selectedDomain,
    gcTime: 0,
  });

  const agents: Agent[] = agentsQ.data?.agents || [];

  const openTest = useCallback((agent: Agent, skill?: Skill | null) => {
    setTestTarget({ agent, skill });
  }, []);

  return (
    <section className="space-y-5 max-w-full overflow-hidden">
      <PageHeader
        title="A2A Agents"
        description="Agentes A2A disponíveis na plataforma. Cada domínio expõe um agente com skills derivadas das capabilities ativas."
      />

      {/* Agent cards */}
      {agents.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {agents.map((a) => (
            <div
              key={a.domainCode}
              className={`${CARD} transition-all ${
                selectedDomain === a.domainCode ? 'border-accent/60 ring-1 ring-accent/30' : ''
              }`}
            >
              <button
                onClick={() => setSelectedDomain(selectedDomain === a.domainCode ? null : a.domainCode)}
                className="w-full text-left"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-slate-100">{a.name}</span>
                  <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-mono">
                    {a.domainCode}
                  </span>
                </div>
                <p className="text-xs text-muted line-clamp-2 mb-3">{a.description || 'Sem descricao'}</p>
                <div className="flex items-center gap-3 text-[10px]">
                  <span className="text-muted">
                    Tasks: <span className="text-slate-300 font-medium">{a.tasks.total || 0}</span>
                  </span>
                  {(a.tasks.completed || 0) > 0 && (
                    <span className="text-emerald-400">{a.tasks.completed} completed</span>
                  )}
                  {(a.tasks.working || 0) > 0 && (
                    <span className="text-amber-400">{a.tasks.working} working</span>
                  )}
                  {(a.tasks.failed || 0) > 0 && (
                    <span className="text-rose-400">{a.tasks.failed} failed</span>
                  )}
                </div>
              </button>
              {/* Quick test button */}
              <button
                onClick={() => openTest(a)}
                className="mt-3 w-full px-3 py-1.5 rounded-lg border border-accent/30 bg-accent/10 text-accent-light text-xs font-medium hover:bg-accent/20 transition-colors flex items-center justify-center gap-1.5"
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M14 2L7 9M14 2L9.5 14L7 9M14 2L2 6.5L7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Testar
              </button>
            </div>
          ))}
        </div>
      )}

      {agentsQ.isLoading && (
        <div className={CARD}>
          <p className="text-muted text-sm animate-pulse text-center py-6">Carregando agentes...</p>
        </div>
      )}

      {agentsQ.isError && (
        <div className={CARD}>
          <p className="text-rose-300 text-sm text-center py-6">
            Erro ao carregar agentes: {(agentsQ.error as Error).message}
          </p>
        </div>
      )}

      {agents.length === 0 && !agentsQ.isLoading && !agentsQ.isError && (
        <div className={CARD}>
          <p className="text-muted text-sm text-center py-6">Nenhum agente A2A encontrado. Configure dominios ativos para expor agentes.</p>
        </div>
      )}

      {/* Agent Card detail */}
      {selectedDomain && (
        <div className={CARD}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Agent Card — {selectedDomain}
            </h3>
            <button
              onClick={() => setSelectedDomain(null)}
              className="text-muted hover:text-slate-200 text-lg leading-none"
            >
              &times;
            </button>
          </div>

          {cardQ.isLoading && (
            <p className="text-muted text-sm animate-pulse py-4">Carregando Agent Card...</p>
          )}

          {cardQ.isError && (
            <p className="text-rose-300 text-sm py-4">Erro: {(cardQ.error as Error).message}</p>
          )}

          {cardQ.data?.card && (() => {
            const card: AgentCard = cardQ.data.card;
            const agentForTest = agents.find(a => a.domainCode === selectedDomain);
            return (
              <div className="space-y-4">
                {/* Card metadata */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider">Nome</span>
                    <p className="text-sm text-slate-200">{card.name}</p>
                  </div>
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider">Versao</span>
                    <p className="text-sm text-slate-200">{card.version}</p>
                  </div>
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider">URL</span>
                    <p className="text-sm text-slate-200 font-mono text-xs break-all">{card.url}</p>
                  </div>
                </div>

                {/* Capabilities */}
                <div>
                  <span className="text-muted text-[10px] uppercase tracking-wider block mb-1">Capacidades</span>
                  <div className="flex gap-2 flex-wrap">
                    {Object.entries(card.capabilities || {}).map(([key, val]) => (
                      <span
                        key={key}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          val ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-600/30 text-slate-500'
                        }`}
                      >
                        {key}: {val ? 'sim' : 'nao'}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Security */}
                <div>
                  <span className="text-muted text-[10px] uppercase tracking-wider block mb-1">Autenticacao</span>
                  <div className="flex gap-2 flex-wrap">
                    {Object.keys(card.securitySchemes || {}).map((scheme) => (
                      <span key={scheme} className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-medium">
                        {scheme}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Skills table with test buttons */}
                <div>
                  <span className="text-muted text-[10px] uppercase tracking-wider block mb-2">
                    Skills ({card.skills?.length || 0})
                  </span>
                  {card.skills && card.skills.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-left text-xs uppercase tracking-[0.15em] text-muted">
                          <tr>
                            <th className="pb-2 px-2">ID (capability_key)</th>
                            <th className="pb-2 px-2">Nome</th>
                            <th className="pb-2 px-2">Descricao</th>
                            <th className="pb-2 px-2 hidden lg:table-cell">Tags</th>
                            <th className="pb-2 px-2 text-right">Acao</th>
                          </tr>
                        </thead>
                        <tbody>
                          {card.skills.map((skill) => (
                            <tr key={skill.id} className="border-t border-border group hover:bg-surface-hover/20 transition-colors">
                              <td className="py-2.5 px-2 font-mono text-xs text-accent-light">{skill.id}</td>
                              <td className="py-2.5 px-2 text-slate-300">{skill.name}</td>
                              <td className="py-2.5 px-2 text-muted text-xs max-w-xs truncate">{skill.description}</td>
                              <td className="py-2.5 px-2 text-muted text-xs hidden lg:table-cell">
                                {(skill.tags || []).join(', ') || '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                {agentForTest && (
                                  <button
                                    onClick={() => openTest(agentForTest, skill)}
                                    className="px-3 py-1 rounded-md bg-accent/10 border border-accent/30 text-accent-light text-[10px] font-semibold hover:bg-accent/20 transition-colors opacity-60 group-hover:opacity-100"
                                  >
                                    Testar
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-muted text-xs">Nenhuma skill registrada. Ative capabilities no dominio.</p>
                  )}
                </div>

                {/* Test agent button */}
                {agentForTest && (
                  <button
                    onClick={() => openTest(agentForTest)}
                    className="w-full py-2.5 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 transition-colors flex items-center justify-center gap-2"
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M14 2L7 9M14 2L9.5 14L7 9M14 2L2 6.5L7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Testar {card.name} (mensagem livre)
                  </button>
                )}

                {/* Raw JSON */}
                <details className="group">
                  <summary className="text-muted text-[10px] uppercase tracking-wider cursor-pointer hover:text-slate-300 transition-colors">
                    JSON Completo
                  </summary>
                  <pre className="mt-2 rounded-lg bg-[#0d1117] p-3 text-xs text-slate-300 overflow-x-auto max-h-80">
                    {JSON.stringify(card, null, 2)}
                  </pre>
                </details>
              </div>
            );
          })()}
        </div>
      )}

      {/* Test Chat Drawer */}
      {testTarget && (
        <TestDrawer
          agent={testTarget.agent}
          initialSkill={testTarget.skill}
          onClose={() => setTestTarget(null)}
        />
      )}
    </section>
  );
}
