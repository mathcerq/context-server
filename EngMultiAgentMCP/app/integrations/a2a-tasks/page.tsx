'use client';

import { useState, useMemo, useCallback } from 'react';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { listTasks, getTask, getStats, listAgents, getAgentCard, testAgent } from '@/lib/a2a-api';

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

type Agent = {
  domainCode: string;
  name: string;
  description: string;
  url: string;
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
};

const CARD = 'rounded-2xl border border-border bg-surface-raised p-5 shadow-soft';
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

/* ─── New Task Wizard ──────────────────────────────────────────────────── */

type WizardStep = 'agent' | 'skill' | 'message' | 'sending' | 'result';

function NewTaskWizard({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [step, setStep] = useState<WizardStep>('agent');
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loadingCard, setLoadingCard] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const agentsQ = useQuery({
    queryKey: ['wizard-a2a-agents'],
    queryFn: listAgents,
  });

  const agents: Agent[] = agentsQ.data?.agents || [];

  const handleSelectAgent = useCallback(async (agent: Agent) => {
    setSelectedAgent(agent);
    setLoadingCard(true);
    setSkills([]);
    try {
      const data = await getAgentCard(agent.domainCode);
      setSkills(data.card?.skills || []);
    } catch {
      setSkills([]);
    }
    setLoadingCard(false);
    setStep('skill');
  }, []);

  const handleSelectSkill = useCallback((skill: Skill | null) => {
    setSelectedSkill(skill);
    if (skill) {
      setMessage(`${skill.description}`);
    } else {
      setMessage('');
    }
    setStep('message');
  }, []);

  const handleSend = useCallback(async () => {
    if (!selectedAgent || !message.trim()) return;
    setStep('sending');
    setError(null);
    try {
      const data = await testAgent(selectedAgent.domainCode, message.trim());
      setResult(data.task);
      setStep('result');
      onCreated();
    } catch (err) {
      setError((err as Error).message);
      setStep('message');
    }
  }, [selectedAgent, message, onCreated]);

  const stepIndex = { agent: 0, skill: 1, message: 2, sending: 2, result: 3 };
  const steps = [
    { key: 'agent', label: 'Agente' },
    { key: 'skill', label: 'Skill' },
    { key: 'message', label: 'Mensagem' },
    { key: 'result', label: 'Resultado' },
  ];

  return (
    <>
      <div className="fixed inset-0 bg-black/60 z-40" onClick={onClose} />
      <div className="fixed inset-4 sm:inset-8 lg:inset-y-12 lg:inset-x-24 z-50 bg-surface-raised border border-border rounded-2xl shadow-2xl flex flex-col animate-in fade-in duration-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Nova A2A Task</h2>
            <p className="text-xs text-muted mt-0.5">Crie uma task enviando uma mensagem para um agente A2A</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-slate-200 text-xl leading-none transition-colors px-2">
            &times;
          </button>
        </div>

        {/* Stepper */}
        <div className="px-6 py-3 border-b border-border/50">
          <div className="flex items-center gap-2">
            {steps.map((s, i) => (
              <div key={s.key} className="flex items-center gap-2">
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  i <= stepIndex[step]
                    ? 'bg-accent/20 text-accent-light'
                    : 'bg-slate-700/30 text-slate-500'
                }`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    i < stepIndex[step]
                      ? 'bg-accent text-white'
                      : i === stepIndex[step]
                        ? 'bg-accent/40 text-accent-light border border-accent/60'
                        : 'bg-slate-600/40 text-slate-500'
                  }`}>
                    {i < stepIndex[step] ? '✓' : i + 1}
                  </span>
                  <span className="hidden sm:inline">{s.label}</span>
                </div>
                {i < steps.length - 1 && (
                  <div className={`w-8 h-px ${i < stepIndex[step] ? 'bg-accent/40' : 'bg-slate-700/40'}`} />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* Step 1: Select Agent */}
          {step === 'agent' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1">Selecione o Agente</h3>
                <p className="text-xs text-muted">Escolha o agente A2A que vai executar a task. Cada dominio expoe um agente com skills proprias.</p>
              </div>

              {agentsQ.isLoading && (
                <div className="flex items-center justify-center py-12">
                  <div className="w-6 h-6 border-2 border-accent/40 border-t-accent rounded-full animate-spin" />
                  <span className="ml-3 text-sm text-muted">Carregando agentes...</span>
                </div>
              )}

              {agentsQ.isError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                  <p className="text-sm text-rose-300">Erro ao carregar agentes: {(agentsQ.error as Error).message}</p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {agents.map((agent) => (
                  <button
                    key={agent.domainCode}
                    onClick={() => handleSelectAgent(agent)}
                    className={`${CARD} text-left transition-all hover:border-accent/50 hover:shadow-md group`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-2xl">📡</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-100 group-hover:text-accent-light transition-colors truncate">
                          {agent.name}
                        </p>
                        <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-mono">
                          {agent.domainCode}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-muted line-clamp-2 mb-3">{agent.description || 'Sem descricao'}</p>
                    <div className="flex items-center gap-3 text-[10px] text-muted">
                      <span>Tasks: <span className="text-slate-300">{agent.tasks.total || 0}</span></span>
                      {(agent.tasks.completed || 0) > 0 && (
                        <span className="text-emerald-400">{agent.tasks.completed} ok</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>

              {agents.length === 0 && !agentsQ.isLoading && !agentsQ.isError && (
                <div className="text-center py-12">
                  <p className="text-muted text-sm">Nenhum agente A2A encontrado.</p>
                  <p className="text-muted text-xs mt-1">Configure dominios ativos com capabilities para expor agentes.</p>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Select Skill */}
          {step === 'skill' && selectedAgent && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1">
                  Selecione a Skill — <span className="text-accent-light">{selectedAgent.name}</span>
                </h3>
                <p className="text-xs text-muted">Escolha qual skill (capability) o agente deve executar, ou envie uma mensagem livre.</p>
              </div>

              {loadingCard && (
                <div className="flex items-center justify-center py-12">
                  <div className="w-6 h-6 border-2 border-accent/40 border-t-accent rounded-full animate-spin" />
                  <span className="ml-3 text-sm text-muted">Carregando skills do agente...</span>
                </div>
              )}

              {!loadingCard && (
                <div className="space-y-3">
                  {/* Free message option */}
                  <button
                    onClick={() => handleSelectSkill(null)}
                    className={`${CARD} w-full text-left transition-all hover:border-accent/50 hover:shadow-md group`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">💬</span>
                      <div>
                        <p className="text-sm font-semibold text-slate-100 group-hover:text-accent-light transition-colors">
                          Mensagem Livre
                        </p>
                        <p className="text-xs text-muted">Envie qualquer mensagem ao agente sem selecionar uma skill especifica</p>
                      </div>
                    </div>
                  </button>

                  {/* Skills */}
                  {skills.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {skills.map((skill) => (
                        <button
                          key={skill.id}
                          onClick={() => handleSelectSkill(skill)}
                          className={`${CARD} text-left transition-all hover:border-accent/50 hover:shadow-md group`}
                        >
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-lg">⚡</span>
                            <p className="text-sm font-semibold text-slate-100 group-hover:text-accent-light transition-colors">
                              {skill.name}
                            </p>
                          </div>
                          <p className="text-xs text-muted line-clamp-2 mb-2">{skill.description}</p>
                          <div className="flex gap-1.5 flex-wrap">
                            {(skill.tags || []).map((tag) => (
                              <span key={tag} className="px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-400 text-[10px]">
                                {tag}
                              </span>
                            ))}
                          </div>
                          <p className="mt-2 text-[10px] text-muted font-mono">{skill.id}</p>
                        </button>
                      ))}
                    </div>
                  )}

                  {skills.length === 0 && (
                    <div className="text-center py-6">
                      <p className="text-muted text-xs">Nenhuma skill registrada neste agente. Use mensagem livre.</p>
                    </div>
                  )}
                </div>
              )}

              {/* Back */}
              <button
                onClick={() => { setStep('agent'); setSelectedAgent(null); }}
                className="text-xs text-muted hover:text-slate-200 transition-colors"
              >
                &larr; Voltar para agentes
              </button>
            </div>
          )}

          {/* Step 3: Compose Message */}
          {(step === 'message' || step === 'sending') && selectedAgent && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1">Compose a Mensagem</h3>
                <p className="text-xs text-muted">
                  Agente: <span className="text-accent-light">{selectedAgent.name}</span>
                  {selectedSkill && (
                    <> — Skill: <span className="text-accent-light">{selectedSkill.name}</span></>
                  )}
                </p>
              </div>

              {/* Context summary */}
              <div className="rounded-lg border border-slate-600/30 bg-slate-800/30 px-4 py-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted">Dominio</span>
                    <p className="text-slate-200 font-mono">{selectedAgent.domainCode}</p>
                  </div>
                  <div>
                    <span className="text-muted">Agente</span>
                    <p className="text-slate-200">{selectedAgent.name}</p>
                  </div>
                  {selectedSkill && (
                    <>
                      <div>
                        <span className="text-muted">Skill</span>
                        <p className="text-slate-200">{selectedSkill.name}</p>
                      </div>
                      <div>
                        <span className="text-muted">Capability</span>
                        <p className="text-slate-200 font-mono text-[10px]">{selectedSkill.id}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                  <p className="text-sm text-rose-300">{error}</p>
                </div>
              )}

              <div>
                <label className="text-xs text-muted uppercase tracking-wider block mb-1.5">Mensagem para o agente</label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Descreva o que voce quer que o agente faca..."
                  rows={5}
                  disabled={step === 'sending'}
                  className="w-full rounded-lg border border-slate-600/40 bg-surface-hover px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 transition-colors resize-y disabled:opacity-50"
                />
              </div>

              {selectedSkill && (
                <div className="rounded-lg border border-slate-600/20 bg-slate-800/20 px-4 py-3">
                  <span className="text-[10px] text-muted uppercase tracking-wider">Sugestao</span>
                  <p className="text-xs text-slate-400 mt-1">
                    Descreva sua solicitacao em linguagem natural. O agente vai interpretar e executar a skill <span className="text-accent-light">{selectedSkill.name}</span> automaticamente.
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={() => { setStep('skill'); setSelectedSkill(null); setMessage(''); setError(null); }}
                  disabled={step === 'sending'}
                  className="text-xs text-muted hover:text-slate-200 transition-colors disabled:opacity-30"
                >
                  &larr; Voltar para skills
                </button>
                <button
                  onClick={handleSend}
                  disabled={step === 'sending' || !message.trim()}
                  className="px-6 py-2.5 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 disabled:opacity-40 transition-colors flex items-center gap-2"
                >
                  {step === 'sending' ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    'Enviar Task'
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Result */}
          {step === 'result' && result && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1">Task Criada</h3>
                <p className="text-xs text-muted">A task foi enviada ao agente e processada com sucesso.</p>
              </div>

              <div className={`rounded-xl border p-5 space-y-4 ${
                result.status === 'completed' ? 'border-emerald-500/30 bg-emerald-500/5' :
                result.status === 'failed' ? 'border-rose-500/30 bg-rose-500/5' :
                'border-amber-500/30 bg-amber-500/5'
              }`}>
                {/* Status header */}
                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${STATUS_COLORS[result.status] || 'bg-slate-600/30 text-slate-400'}`}>
                    {result.status}
                  </span>
                  {result.title && (
                    <span className="text-sm text-slate-200">{result.title}</span>
                  )}
                </div>

                {/* Task metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-muted">Task ID</span>
                    <p className="font-mono text-slate-200 text-[10px] break-all">{result.id}</p>
                  </div>
                  <div>
                    <span className="text-muted">Dominio</span>
                    <p className="text-slate-200">{result.domain_code}</p>
                  </div>
                  <div>
                    <span className="text-muted">Session</span>
                    <p className="font-mono text-slate-200 text-[10px]">{result.mcp_session_id?.slice(0, 12) || '—'}</p>
                  </div>
                  <div>
                    <span className="text-muted">Criado</span>
                    <p className="text-slate-200">{formatDate(result.created_at)}</p>
                  </div>
                </div>

                {/* Messages */}
                {result.messages_json && result.messages_json.length > 0 && (
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider block mb-2">
                      Conversa ({result.messages_json.length} mensagens)
                    </span>
                    <div className="space-y-2">
                      {result.messages_json.map((msg: any, i: number) => (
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
                          {(msg.parts || []).map((part: any, j: number) => (
                            <div key={j} className="mt-1">
                              {part.type === 'text' && (
                                <p className="text-slate-300 whitespace-pre-wrap">{part.text}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Artifacts */}
                {result.artifacts_json && result.artifacts_json.length > 0 && (
                  <details>
                    <summary className="text-[10px] text-muted uppercase tracking-wider cursor-pointer hover:text-slate-300">
                      Artifacts ({result.artifacts_json.length})
                    </summary>
                    <pre className="mt-2 rounded-lg bg-[#0d1117] p-3 text-xs text-slate-300 overflow-x-auto max-h-60">
                      {JSON.stringify(result.artifacts_json, null, 2)}
                    </pre>
                  </details>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => {
                    setStep('agent');
                    setSelectedAgent(null);
                    setSelectedSkill(null);
                    setMessage('');
                    setResult(null);
                    setError(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-600/40 text-sm text-slate-300 hover:text-slate-100 hover:border-slate-500 transition-colors"
                >
                  Criar outra Task
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 transition-colors"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ─── A2A Tasks Page ───────────────────────────────────────────────────── */

export default function A2ATasksPage() {
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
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

  const domains: string[] = (stats?.byDomain || []).map((d: { domain_code: string }) => d.domain_code);

  const handleTaskCreated = useCallback(() => {
    tasksQ.refetch();
    statsQ.refetch();
  }, [tasksQ, statsQ]);

  return (
    <section className="space-y-5 max-w-full overflow-hidden">
      <PageHeader
        title="A2A Tasks"
        description="Monitoramento de tarefas A2A — tasks criadas via protocolo Agent-to-Agent."
        actions={
          <button
            onClick={() => setShowWizard(true)}
            className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 transition-colors flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="shrink-0">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Nova Task
          </button>
        }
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

      {/* New Task Wizard */}
      {showWizard && (
        <NewTaskWizard
          onClose={() => setShowWizard(false)}
          onCreated={handleTaskCreated}
        />
      )}
    </section>
  );
}
