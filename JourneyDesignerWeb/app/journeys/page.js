import Link from 'next/link';
import { apiGet } from '@/lib/api';

export default async function JourneysPage() {
  let journeys = [];
  let error = null;

  try {
    const response = await apiGet('/journeys');
    journeys = response.items || [];
  } catch (err) {
    error = err.message;
  }

  return (
    <section className="space-y-5">
      <div className="card flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold">Journey Catalog</h2>
          <p className="mt-1 text-sm text-slate-600">Filtre por dominio/produto e avance para versoes e designer.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-spark/10 px-3 py-1 text-sm font-semibold text-spark">{journeys.length} journeys</span>
          <Link href="/journeys/new" className="rounded-xl bg-ink px-3 py-2 text-sm font-semibold text-white">
            Nova Journey
          </Link>
        </div>
      </div>

      {error ? <div className="card border border-rose-200 text-rose-700">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {journeys.map((journey) => (
          <Link key={journey.id} href={`/journeys/${journey.id}`} className="card transition hover:-translate-y-1 hover:shadow-xl">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{journey.domain}</p>
            <h3 className="mt-2 text-xl font-semibold">{journey.name}</h3>
            <p className="mt-2 text-sm text-slate-600">{journey.description || 'Sem descricao'}</p>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>{journey.product_name || journey.product_key}</span>
              <span>{journey.owner_team}</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
