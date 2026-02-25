'use client';

import { useState } from 'react';
import { ChevronDown, Package, Receipt, AlertTriangle } from 'lucide-react';
import type { CustomerDetail } from '@/lib/types';

function Section({ title, icon: Icon, children, defaultOpen = true }: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-700/40 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-white transition"
      >
        <span className="flex items-center gap-2"><Icon size={13} />{title}</span>
        <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-3">{children}</div>}
    </div>
  );
}

interface CustomerPanelProps {
  customer: CustomerDetail | null | undefined;
  customerName?: string | null;
  customerId?: string | null;
  customerCpf?: string | null;
}

export function CustomerPanel({ customer, customerName, customerId, customerCpf }: CustomerPanelProps) {
  if (!customer && !customerName) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <p className="text-xs text-muted text-center">Cliente não identificado.</p>
      </div>
    );
  }

  if (!customer && customerName) {
    return (
      <div className="overflow-y-auto flex-1">
        <Section title="Produtos" icon={Package} defaultOpen>
          <p className="text-xs text-muted">Dados detalhados indisponiveis.</p>
        </Section>
      </div>
    );
  }

  const cust = customer!;
  const overdueInvoices = cust.invoices?.filter(i => i.status === 'OVERDUE' || i.status === 'LATE') || [];

  return (
    <div className="overflow-y-auto flex-1">
      <Section title="Produtos" icon={Package} defaultOpen>
        {cust.products.length === 0 ? (
          <p className="text-xs text-muted">Nenhum produto ativo.</p>
        ) : (
          <div className="space-y-2">
            {cust.products.map((p) => (
              <div key={p.product_id} className="rounded-lg bg-surface px-3 py-2 border border-border">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">{p.product_name}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                    p.status === 'ACTIVE' ? 'bg-emerald-900/40 text-emerald-400' : 'bg-slate-700/40 text-slate-400'
                  }`}>{p.status}</span>
                </div>
                {p.monthly_value && (
                  <p className="text-[10px] text-muted mt-0.5">R$ {Number(p.monthly_value).toFixed(2)}/mês</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Financeiro" icon={Receipt} defaultOpen={false}>
        {cust.invoices.length === 0 ? (
          <p className="text-xs text-muted">Sem faturas recentes.</p>
        ) : (
          <div className="space-y-1.5">
            {overdueInvoices.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-rose-400 mb-2">
                <AlertTriangle size={12} />
                <span>{overdueInvoices.length} fatura(s) em atraso</span>
              </div>
            )}
            {cust.invoices.map((inv) => (
              <div key={inv.invoice_id} className="flex items-center justify-between rounded-lg bg-surface px-3 py-1.5 border border-border">
                <span className="text-xs text-slate-300">{String(inv.reference_month).padStart(2, '0')}/{inv.reference_year}</span>
                <span className="text-xs font-mono text-slate-200">R$ {Number(inv.total_amount).toFixed(2)}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                  inv.status === 'PAID' ? 'bg-emerald-900/40 text-emerald-400'
                  : inv.status === 'OVERDUE' || inv.status === 'LATE' ? 'bg-rose-900/40 text-rose-400'
                  : 'bg-amber-900/40 text-amber-400'
                }`}>{inv.status}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Tickets" icon={AlertTriangle} defaultOpen={false}>
        {cust.tickets.length === 0 ? (
          <p className="text-xs text-muted">Sem tickets abertos.</p>
        ) : (
          <div className="space-y-1.5">
            {cust.tickets.map((t) => (
              <div key={t.ticket_id} className="rounded-lg bg-surface px-3 py-2 border border-border">
                <p className="text-xs text-slate-200">{t.subject}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-muted">{t.type}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                    t.status === 'OPEN' ? 'bg-emerald-900/40 text-emerald-400'
                    : t.status === 'IN_PROGRESS' ? 'bg-amber-900/40 text-amber-400'
                    : 'bg-slate-700/40 text-slate-400'
                  }`}>{t.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
