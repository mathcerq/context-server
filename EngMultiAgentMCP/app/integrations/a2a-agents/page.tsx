'use client';

import { useState } from 'react';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { listAgents, getAgentCard } from '@/lib/a2a-api';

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

export default function A2AAgentsPage() {
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);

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
    </section>
  );
}
