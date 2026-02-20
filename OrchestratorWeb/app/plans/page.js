'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchPlans } from '@/lib/api';

export default function PlansPage() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchPlans({ page: 1, pageSize: 100 });
        setPlans(response.items || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <section className="space-y-5">
      <div className="card flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold">Execution Plans</h2>
          <p className="mt-1 text-sm text-slate-600">Acompanhe status e abra detalhes de cada plano.</p>
        </div>
        <span className="rounded-xl bg-cyan-100 px-3 py-1 text-sm font-semibold text-cyan-800">{plans.length} plans</span>
      </div>

      {loading ? <div className="card">Loading plans...</div> : null}
      {error ? <div className="card border-rose-200 bg-rose-50 text-rose-700">{error}</div> : null}

      {!loading && !error ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-slate-500">
              <tr>
                <th className="pb-2">Intent</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Requested By</th>
                <th className="pb-2">Created</th>
                <th className="pb-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.plan_id} className="border-t border-slate-200">
                  <td className="py-3">
                    <p className="font-medium">{plan.intent}</p>
                    <p className="text-xs text-slate-500">{plan.plan_id}</p>
                  </td>
                  <td className="py-3">{plan.status}</td>
                  <td className="py-3">{plan.requested_by || '-'}</td>
                  <td className="py-3">{plan.created_at ? new Date(plan.created_at).toLocaleString() : '-'}</td>
                  <td className="py-3">
                    <Link href={`/plans/${plan.plan_id}`} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-semibold text-white">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
