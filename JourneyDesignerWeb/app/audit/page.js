import { apiGet } from '@/lib/api';

export default async function AuditPage() {
  let data = [];
  let error = null;

  try {
    const response = await apiGet('/journeys');
    data = response.items || [];
  } catch (err) {
    error = err.message;
  }

  return (
    <section className="space-y-5">
      <div className="card">
        <h2 className="text-2xl font-semibold">Audit Explorer (MVP)</h2>
        <p className="mt-1 text-sm text-slate-600">Visao inicial de entidades de jornada. Evolucao: tabela real de journey_audit_events.</p>
      </div>

      {error ? <div className="card border border-rose-200 text-rose-700">{error}</div> : null}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-[0.2em] text-slate-500">
            <tr>
              <th className="pb-2">Journey</th>
              <th className="pb-2">Domain</th>
              <th className="pb-2">Product</th>
              <th className="pb-2">Owner</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.id} className="border-b border-slate-100">
                <td className="py-3 font-medium">{row.name}</td>
                <td className="py-3">{row.domain}</td>
                <td className="py-3">{row.product_key}</td>
                <td className="py-3">{row.owner_team}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
