'use client';

import { useState } from 'react';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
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

const CARD = 'rounded-2xl border border-border bg-surface-raised p-5 shadow-soft';

const STATUS_COLORS: Record<string, string> = {
  completed: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  working: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  failed: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  canceled: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  rejected: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  'input-required': 'bg-blue-500/20 text-blue-300 border-blue-500/30',
};

export default function A2AAgentsPage() {
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);

  // Test state
  const [testDomain, setTestDomain] = useState<string | null>(null);
  const [testMessage, setTestMessage] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const runTest = async () => {
    if (!testDomain || !testMessage.trim()) return;
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    try {
      const result = await testAgent(testDomain, testMessage.trim());
      setTestResult(result.task);
    } catch (err) {
      setTestError((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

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

  return (
    <section className="space-y-5 max-w-full overflow-hidden">
      <PageHeader
        title="A2A Agents"
        description="Agentes A2A disponíveis na plataforma. Cada domínio expõe um agente com skills derivadas das capabilities ativas."
      />

      {/* Stats summary */}
      {agents.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {agents.map((a) => (
            <button
              key={a.domainCode}
              onClick={() => setSelectedDomain(selectedDomain === a.domainCode ? null : a.domainCode)}
              className={`${CARD} text-left transition-all hover:border-accent/40 ${
                selectedDomain === a.domainCode ? 'border-accent/60 ring-1 ring-accent/30' : ''
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-slate-100">{a.name}</span>
                <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-mono">
                  {a.domainCode}
                </span>
              </div>
              <p className="text-xs text-muted line-clamp-2 mb-3">{a.description || 'Sem descrição'}</p>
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
          <p className="text-muted text-sm text-center py-6">Nenhum agente A2A encontrado. Configure domínios ativos para expor agentes.</p>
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
            return (
              <div className="space-y-4">
                {/* Card metadata */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider">Nome</span>
                    <p className="text-sm text-slate-200">{card.name}</p>
                  </div>
                  <div>
                    <span className="text-muted text-[10px] uppercase tracking-wider">Versão</span>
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
                        {key}: {val ? 'sim' : 'não'}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Security */}
                <div>
                  <span className="text-muted text-[10px] uppercase tracking-wider block mb-1">Autenticação</span>
                  <div className="flex gap-2 flex-wrap">
                    {Object.keys(card.securitySchemes || {}).map((scheme) => (
                      <span key={scheme} className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-[10px] font-medium">
                        {scheme}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Skills table */}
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
                            <th className="pb-2 px-2">Descrição</th>
                            <th className="pb-2 px-2 hidden lg:table-cell">Tags</th>
                          </tr>
                        </thead>
                        <tbody>
                          {card.skills.map((skill) => (
                            <tr key={skill.id} className="border-t border-border">
                              <td className="py-2 px-2 font-mono text-xs text-accent-light">{skill.id}</td>
                              <td className="py-2 px-2 text-slate-300">{skill.name}</td>
                              <td className="py-2 px-2 text-muted text-xs max-w-xs truncate">{skill.description}</td>
                              <td className="py-2 px-2 text-muted text-xs hidden lg:table-cell">
                                {(skill.tags || []).join(', ') || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-muted text-xs">Nenhuma skill registrada. Ative capabilities no domínio.</p>
                  )}
                </div>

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

      {/* Testar Agent */}
      {agents.length > 0 && (
        <div className={CARD}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Testar Agent A2A
            </h3>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr_auto] gap-3 items-end">
              <div>
                <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">Dominio</label>
                <select
                  value={testDomain || ''}
                  onChange={e => { setTestDomain(e.target.value || null); setTestResult(null); setTestError(null); }}
                  className="w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/60"
                >
                  <option value="">Selecione...</option>
                  {agents.map(a => (
                    <option key={a.domainCode} value={a.domainCode}>{a.name} ({a.domainCode})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">Mensagem</label>
                <input
                  value={testMessage}
                  onChange={e => setTestMessage(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !testing) runTest(); }}
                  placeholder="Ex: Quais servicos voce oferece?"
                  className="w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60"
                />
              </div>
              <button
                onClick={runTest}
                disabled={testing || !testDomain || !testMessage.trim()}
                className="px-5 py-2 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent/80 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {testing ? 'Enviando...' : 'Enviar'}
              </button>
            </div>

            {testing && (
              <div className="flex items-center gap-2 py-4">
                <div className="w-4 h-4 border-2 border-accent/40 border-t-accent rounded-full animate-spin" />
                <span className="text-sm text-muted">Aguardando resposta do agente {testDomain}...</span>
              </div>
            )}

            {testError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                <p className="text-sm text-rose-300">{testError}</p>
              </div>
            )}

            {testResult && (
              <div className={`rounded-xl border p-4 space-y-3 ${STATUS_COLORS[testResult.status] || 'border-slate-500/30 bg-slate-500/10'}`}>
                {/* Status header */}
                <div className="flex items-center gap-3">
                  <span className={`px-2.5 py-1 rounded text-xs font-bold uppercase ${STATUS_COLORS[testResult.status] || 'bg-slate-600/30 text-slate-400'}`}>
                    {testResult.status}
                  </span>
                  {testResult.title && (
                    <span className="text-sm text-slate-200">{testResult.title}</span>
                  )}
                  <span className="ml-auto text-[10px] text-muted font-mono">{testResult.id?.slice(0, 8)}...</span>
                </div>

                {/* Messages */}
                {testResult.messages_json && testResult.messages_json.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] text-muted uppercase tracking-wider">Mensagens</span>
                    {testResult.messages_json.map((msg: any, i: number) => (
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
                )}

                {/* Artifacts */}
                {testResult.artifacts_json && testResult.artifacts_json.length > 0 && (
                  <details>
                    <summary className="text-[10px] text-muted uppercase tracking-wider cursor-pointer hover:text-slate-300">
                      Artifacts ({testResult.artifacts_json.length})
                    </summary>
                    <pre className="mt-2 rounded-lg bg-[#0d1117] p-3 text-xs text-slate-300 overflow-x-auto max-h-60">
                      {JSON.stringify(testResult.artifacts_json, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
