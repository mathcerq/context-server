'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';

interface Journey {
  journey_id?: string;
  name?: string;
  domain?: string;
  status?: string;
  [key: string]: unknown;
}

interface DomainCard {
  name: string;
  label: string;
  count: number;
  journeys: Journey[];
}

const STATIC_DOMAINS = [
  { name: 'Vendas', label: 'Vendas' },
  { name: 'Suporte', label: 'Suporte' },
  { name: 'Atendimento', label: 'Atendimento' },
  { name: 'Cobranca', label: 'Cobrança' },
  { name: 'Onboarding', label: 'Onboarding' },
];

const DOMAIN_ICONS: Record<string, string> = {
  Vendas: '💼',
  Suporte: '🛠',
  Atendimento: '🎧',
  Cobranca: '📋',
  Onboarding: '🚀',
};

const DOMAIN_COLORS: Record<string, string> = {
  Vendas: 'border-cyan-500/30 bg-cyan-500/5',
  Suporte: 'border-amber-500/30 bg-amber-500/5',
  Atendimento: 'border-violet-500/30 bg-violet-500/5',
  Cobranca: 'border-rose-500/30 bg-rose-500/5',
  Onboarding: 'border-emerald-500/30 bg-emerald-500/5',
};

const DOMAIN_BADGE_COLORS: Record<string, string> = {
  Vendas: 'bg-cyan-500/20 text-cyan-300',
  Suporte: 'bg-amber-500/20 text-amber-300',
  Atendimento: 'bg-violet-500/20 text-violet-300',
  Cobranca: 'bg-rose-500/20 text-rose-300',
  Onboarding: 'bg-emerald-500/20 text-emerald-300',
};

export default function DomainsPage() {
  const [domains, setDomains] = useState<DomainCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);

      let journeys: Journey[] = [];

      try {
        const res = await fetch('/api/proxy/journey/api/journeys');
        if (res.ok) {
          const data = await res.json();
          journeys = Array.isArray(data) ? data : data.journeys ?? [];
        }
      } catch {
        // Silently fall back to static data
      }

      // Build domain cards — always include all static domains
      const cards: DomainCard[] = STATIC_DOMAINS.map((d) => {
        const matched = journeys.filter(
          (j) => j.domain?.toLowerCase() === d.name.toLowerCase(),
        );
        return { name: d.name, label: d.label, count: matched.length, journeys: matched };
      });

      // Detect any extra domains from API not in static list
      const extraDomains = new Set<string>();
      journeys.forEach((j) => {
        if (j.domain) {
          const known = STATIC_DOMAINS.some(
            (d) => d.name.toLowerCase() === j.domain!.toLowerCase(),
          );
          if (!known) extraDomains.add(j.domain);
        }
      });

      extraDomains.forEach((domainName) => {
        const matched = journeys.filter(
          (j) => j.domain?.toLowerCase() === domainName.toLowerCase(),
        );
        cards.push({ name: domainName, label: domainName, count: matched.length, journeys: matched });
      });

      setDomains(cards);
      setLoading(false);
    };

    load();
  }, []);

  const selectedDomain = selected ? domains.find((d) => d.name === selected) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Domains"
        description="Browse all taxonomy domains and the journeys registered under each one."
      />

      {error && (
        <div className="card p-4 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm animate-pulse">Loading domains…</p>
        </div>
      ) : (
        <>
          {/* Domain Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {domains.map((domain) => {
              const colorBorder = DOMAIN_COLORS[domain.name] ?? 'border-border bg-surface-raised/30';
              const badgeColor = DOMAIN_BADGE_COLORS[domain.name] ?? 'bg-accent/20 text-accent-light';
              const icon = DOMAIN_ICONS[domain.name] ?? '📁';
              const isSelected = selected === domain.name;

              return (
                <button
                  key={domain.name}
                  onClick={() => setSelected(isSelected ? null : domain.name)}
                  className={`card p-5 text-left w-full border transition-all hover:border-accent/40 hover:bg-surface-raised/60 ${colorBorder} ${isSelected ? 'ring-1 ring-accent/50' : ''}`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className="text-2xl" role="img" aria-label={domain.label}>
                      {icon}
                    </span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${badgeColor}`}>
                      {domain.count} {domain.count === 1 ? 'journey' : 'journeys'}
                    </span>
                  </div>
                  <h3 className="text-slate-100 font-semibold text-base">{domain.label}</h3>
                  <p className="text-muted text-xs mt-1">
                    {domain.count === 0
                      ? 'No journeys registered yet.'
                      : `Click to see ${domain.count} registered ${domain.count === 1 ? 'journey' : 'journeys'}.`}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Journey List for Selected Domain */}
          {selectedDomain && (
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-slate-100 font-semibold">
                  Journeys in{' '}
                  <span className="text-accent-light">{selectedDomain.label}</span>
                </h3>
                <button
                  onClick={() => setSelected(null)}
                  className="text-muted text-sm hover:text-slate-300 transition-colors"
                >
                  Close
                </button>
              </div>

              {selectedDomain.journeys.length === 0 ? (
                <p className="text-muted text-sm">No journeys are registered under this domain yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 px-3 text-muted font-medium text-xs uppercase tracking-wide">Name</th>
                        <th className="text-left py-2 px-3 text-muted font-medium text-xs uppercase tracking-wide">ID</th>
                        <th className="text-left py-2 px-3 text-muted font-medium text-xs uppercase tracking-wide">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selectedDomain.journeys.map((j, i) => (
                        <tr key={j.journey_id ?? i} className="hover:bg-surface-raised/40 transition-colors">
                          <td className="py-2.5 px-3 text-slate-200">{j.name ?? '—'}</td>
                          <td className="py-2.5 px-3 text-muted font-mono text-xs">{j.journey_id ?? '—'}</td>
                          <td className="py-2.5 px-3">
                            {j.status && (
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                j.status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-500/20 text-slate-400'
                              }`}>
                                {j.status}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
