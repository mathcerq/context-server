import Link from 'next/link';
import { apiGet, apiPost } from '@/lib/api';

function summarizeGate(gate) {
  if (!gate || !gate.type) return 'Sempre executa';
  if (gate.type === 'ALWAYS') return 'Sempre executa';
  if (gate.type === 'CONDITION') return 'Executa sob condicao';
  if (gate.type === 'MANUAL_APPROVAL') return 'Requer aprovacao manual';
  return `Gate: ${gate.type}`;
}

function summarizeMapping(inputMapping) {
  const items = Array.isArray(inputMapping) ? inputMapping : [];
  if (items.length === 0) return 'Sem mapeamento de entrada';
  return `${items.length} campo(s) mapeado(s) do contexto`;
}

function summarizeStep(step, index) {
  const gate = summarizeGate(step.gate).toLowerCase();
  const required = step.required ? 'obrigatoria' : 'opcional';
  const selector = step.selector || 'active';
  return `${index + 1}. Executar "${step.capabilityKey}" (${required}), usando selector "${selector}" e regra "${gate}".`;
}

export default async function SimulatePage({ params }) {
  const { journeyId, versionId } = params;

  let version;
  let simulation;
  let error = null;

  try {
    version = await apiGet(`/journeys/${journeyId}/versions/${versionId}`);
    const graph = version.graph_json || {};
    const domain = graph?.journey?.domain || 'Billing';
    const productKey = graph?.journey?.productKey || 'InternetFibra';

    simulation = await apiPost('/journey/simulate', {
      domain,
      productKey,
      actorRole: 'admin',
      channel: 'call-center',
      context: {
        customer: { cpf: '12345678901', customerId: 'sim-001' },
        billing: { overdueDays: 7 }
      }
    });
  } catch (err) {
    error = err.message;
  }

  if (error) return <div className="card border border-rose-200 text-rose-700">{error}</div>;

  const steps = simulation.executionBlueprint?.steps || [];
  const decision = simulation.executionBlueprint?.decisionExplain || {};

  return (
    <section className="space-y-5">
      <div className="card">
        <div className="mb-3">
          <Link
            href={`/journeys/${journeyId}`}
            className="inline-flex items-center rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm font-medium text-slate-300 hover:bg-surface"
          >
            ← Voltar ao Journey
          </Link>
        </div>
        <h2 className="text-2xl font-semibold">Journey Simulate</h2>
        <p className="mt-1 text-sm text-slate-400">Dry-run com contexto mockado para a versao {version.version}.</p>
      </div>

      <div className="card">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">No-Code View</p>
        <h3 className="mt-2 text-xl font-semibold">Resumo da Simulacao</h3>
        <p className="mt-1 text-sm text-slate-400">Leitura funcional para negocio, sem precisar interpretar JSON.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface-raised p-3">
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Etapas selecionadas</p>
            <p className="mt-2 text-2xl font-semibold text-ink">{steps.length}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface-raised p-3">
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Capabilities avaliadas</p>
            <p className="mt-2 text-2xl font-semibold text-ink">{decision.capabilitiesEvaluated || 0}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface-raised p-3">
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Regra de selecao</p>
            <p className="mt-2 text-sm font-semibold text-slate-300">{decision.selectedBy || 'startStageKey'}</p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {steps.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface-raised p-4 text-sm text-slate-400">
              Nenhuma etapa foi selecionada para execucao nesta simulacao.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-border bg-surface-raised p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-muted">Fluxo narrado</p>
                <ol className="mt-2 space-y-2 text-sm text-slate-300">
                  {steps.map((step, index) => (
                    <li key={`summary-${step.capabilityKey}-${index}`}>{summarizeStep(step, index)}</li>
                  ))}
                </ol>
              </div>

              {steps.map((step, index) => (
                <div key={`${step.capabilityKey}-${index}`} className="rounded-xl border border-border bg-surface-raised p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-muted">Etapa {index + 1}</p>
                      <h4 className="mt-1 text-lg font-semibold text-ink">{step.capabilityKey}</h4>
                    </div>
                    <span className="rounded-lg bg-accent/15 px-2 py-1 text-xs font-semibold text-accent-light">
                      selector: {step.selector || 'active'}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 text-sm text-slate-300 md:grid-cols-2">
                    <p><strong>Obrigatoria:</strong> {step.required ? 'Sim' : 'Nao'}</p>
                    <p><strong>Versao resolvida:</strong> {step.resolvedVersion || '-'}</p>
                    <p><strong>Gate:</strong> {summarizeGate(step.gate)}</p>
                    <p><strong>Entrada:</strong> {summarizeMapping(step.inputMapping)}</p>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card">
          <p className="text-xs uppercase tracking-[0.2em] text-muted">Execution Blueprint</p>
          <pre className="mt-3 overflow-x-auto text-xs text-slate-300">{JSON.stringify(simulation.executionBlueprint || {}, null, 2)}</pre>
        </div>
        <div className="card">
          <p className="text-xs uppercase tracking-[0.2em] text-muted">Decision Explain</p>
          <pre className="mt-3 overflow-x-auto text-xs text-slate-300">{JSON.stringify(decision, null, 2)}</pre>
        </div>
      </div>
    </section>
  );
}
