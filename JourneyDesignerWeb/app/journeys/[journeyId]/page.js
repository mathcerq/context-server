import Link from 'next/link';
import { apiGet } from '@/lib/api';

export default async function JourneyDetailPage({ params }) {
  const { journeyId } = params;

  let journey;
  let versions = [];
  let error = null;

  try {
    [journey, { items: versions = [] }] = await Promise.all([
      apiGet(`/journeys/${journeyId}`),
      apiGet(`/journeys/${journeyId}/versions`)
    ]);
  } catch (err) {
    error = err.message;
  }

  if (error) return <div className="card border border-rose-200 text-rose-700">{error}</div>;

  return (
    <section className="space-y-5">
      <div className="card">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{journey.domain}</p>
        <h2 className="mt-2 text-3xl font-semibold">{journey.name}</h2>
        <p className="mt-2 text-slate-600">{journey.description || 'Sem descricao'}</p>
        <div className="mt-4 flex gap-3 text-sm">
          <span className="rounded-lg bg-slate-100 px-2 py-1">
            Product: {journey.product_name || journey.product_key}
          </span>
          <span className="rounded-lg bg-slate-100 px-2 py-1">Owner: {journey.owner_team}</span>
        </div>
      </div>

      <div className="card">
        <h3 className="text-xl font-semibold">Versions</h3>
        <div className="mt-4 space-y-3">
          {versions.map((version) => (
            <div key={version.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-lg font-semibold">v{version.version}</p>
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{version.status}</p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/journeys/${journeyId}/versions/${version.id}/designer`}
                    className="rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white"
                  >
                    Designer
                  </Link>
                  <Link
                    href={`/journeys/${journeyId}/versions/${version.id}/simulate`}
                    className="rounded-lg bg-mint px-3 py-2 text-sm font-medium text-white"
                  >
                    Simulate
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
