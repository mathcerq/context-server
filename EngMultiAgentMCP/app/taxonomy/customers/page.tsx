'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

interface Customer {
  customer_id: string;
  cpf: string;
  full_name: string;
  birth_date: string | null;
  gender: string | null;
  marital_status: string | null;
  segment: string;
  lifetime_value: number;
  churn_score: number;
  risk_level: string;
  address_cep: string | null;
  address_state: string | null;
  address_city: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  created_at: string;
  updated_at: string;
}

interface CustomerForm {
  cpf: string;
  fullName: string;
  birthDate: string;
  gender: string;
  maritalStatus: string;
  segment: string;
  addressCep: string;
  addressState: string;
  addressCity: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
}

const emptyForm: CustomerForm = {
  cpf: '', fullName: '', birthDate: '', gender: '', maritalStatus: '',
  segment: 'STANDARD', addressCep: '', addressState: '', addressCity: '',
  addressStreet: '', addressNumber: '', addressComplement: ''
};

const GENDERS = [{ value: '', label: 'Gênero' }, { value: 'M', label: 'Masculino' }, { value: 'F', label: 'Feminino' }, { value: 'O', label: 'Outro' }];
const MARITAL = [
  { value: '', label: 'Estado Civil' }, { value: 'SOLTEIRO', label: 'Solteiro(a)' },
  { value: 'CASADO', label: 'Casado(a)' }, { value: 'DIVORCIADO', label: 'Divorciado(a)' },
  { value: 'VIUVO', label: 'Viúvo(a)' }, { value: 'UNIAO_ESTAVEL', label: 'União Estável' }
];
const SEGMENTS = ['STANDARD', 'SILVER', 'GOLD', 'PLATINUM'];
const STATES = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

const INPUT_CLS = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50';
const SELECT_CLS = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent/50';

async function fetchCustomers(q: string) {
  const params = new URLSearchParams({ limit: '100' });
  if (q) params.set('q', q);
  const res = await fetch(`/api/proxy/context/api/customers?${params}`, { cache: 'no-store' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to fetch customers');
  return body;
}

function formatCpf(cpf: string) {
  const d = cpf.replace(/\D/g, '');
  if (d.length !== 11) return cpf;
  return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}`;
}

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('pt-BR');
}

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<CustomerForm>(emptyForm);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const customers = useQuery({
    queryKey: ['customers', search],
    queryFn: () => fetchCustomers(search)
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/proxy/context/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to create customer');
      return body;
    },
    onSuccess: () => {
      setForm(emptyForm);
      setShowCreate(false);
      setSuccessMsg('Cliente cadastrado com sucesso.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: CustomerForm }) => {
      const res = await fetch(`/api/proxy/context/api/customers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to update customer');
      return body;
    },
    onSuccess: () => {
      setEditingId(null);
      setSuccessMsg('Cliente atualizado.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/proxy/context/api/customers/${id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to delete customer');
      return body;
    },
    onSuccess: () => {
      setConfirmDeleteId(null);
      setSuccessMsg('Cliente excluído.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    }
  });

  function startEdit(c: Customer) {
    setEditingId(c.customer_id);
    setExpandedId(null);
    setEditForm({
      cpf: c.cpf,
      fullName: c.full_name,
      birthDate: c.birth_date ? c.birth_date.split('T')[0] : '',
      gender: c.gender || '',
      maritalStatus: c.marital_status || '',
      segment: c.segment,
      addressCep: c.address_cep || '',
      addressState: c.address_state || '',
      addressCity: c.address_city || '',
      addressStreet: c.address_street || '',
      addressNumber: c.address_number || '',
      addressComplement: c.address_complement || ''
    });
  }

  const items: Customer[] = customers.data?.items || [];
  const total: number = customers.data?.total || 0;

  return (
    <section className="space-y-5">
      <PageHeader title="Clientes" description="Cadastro e consulta de clientes" />

      {successMsg && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{successMsg}</p>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou CPF…"
            className={`${INPUT_CLS} max-w-sm`}
          />
          {!customers.isLoading && (
            <span className="text-xs text-muted whitespace-nowrap">{total} cliente{total !== 1 ? 's' : ''}</span>
          )}
        </div>
        <button
          onClick={() => { setShowCreate(!showCreate); setSuccessMsg(null); }}
          className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          {showCreate ? 'Cancelar' : '+ Novo Cliente'}
        </button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="text-lg font-semibold text-slate-100 mb-3">Novo Cliente</h3>
          <div className="grid gap-2 md:grid-cols-3">
            <input value={form.cpf} onChange={(e) => setForm(s => ({ ...s, cpf: e.target.value }))} placeholder="CPF (somente números)" className={INPUT_CLS} />
            <input value={form.fullName} onChange={(e) => setForm(s => ({ ...s, fullName: e.target.value }))} placeholder="Nome completo" className={`${INPUT_CLS} md:col-span-2`} />
            <input type="date" value={form.birthDate} onChange={(e) => setForm(s => ({ ...s, birthDate: e.target.value }))} className={INPUT_CLS} />
            <select value={form.gender} onChange={(e) => setForm(s => ({ ...s, gender: e.target.value }))} className={SELECT_CLS}>
              {GENDERS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
            <select value={form.maritalStatus} onChange={(e) => setForm(s => ({ ...s, maritalStatus: e.target.value }))} className={SELECT_CLS}>
              {MARITAL.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            <select value={form.segment} onChange={(e) => setForm(s => ({ ...s, segment: e.target.value }))} className={SELECT_CLS}>
              {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input value={form.addressCep} onChange={(e) => setForm(s => ({ ...s, addressCep: e.target.value }))} placeholder="CEP" className={INPUT_CLS} />
            <select value={form.addressState} onChange={(e) => setForm(s => ({ ...s, addressState: e.target.value }))} className={SELECT_CLS}>
              <option value="">UF</option>
              {STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input value={form.addressCity} onChange={(e) => setForm(s => ({ ...s, addressCity: e.target.value }))} placeholder="Cidade" className={INPUT_CLS} />
            <input value={form.addressStreet} onChange={(e) => setForm(s => ({ ...s, addressStreet: e.target.value }))} placeholder="Rua" className={`${INPUT_CLS} md:col-span-2`} />
            <div className="grid grid-cols-2 gap-2">
              <input value={form.addressNumber} onChange={(e) => setForm(s => ({ ...s, addressNumber: e.target.value }))} placeholder="Número" className={INPUT_CLS} />
              <input value={form.addressComplement} onChange={(e) => setForm(s => ({ ...s, addressComplement: e.target.value }))} placeholder="Complemento" className={INPUT_CLS} />
            </div>
          </div>
          {createMutation.isError && <p className="mt-2 text-sm text-rose-300">{(createMutation.error as Error).message}</p>}
          <button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending || !form.cpf || !form.fullName}
            className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {createMutation.isPending ? 'Cadastrando…' : 'Cadastrar'}
          </button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        {customers.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Carregando clientes…</p>
        ) : customers.isError ? (
          <p className="text-rose-300 text-sm py-4 text-center">{(customers.error as Error).message}</p>
        ) : items.length === 0 ? (
          <p className="text-muted text-sm py-4 text-center">Nenhum cliente encontrado.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Nome</th>
                <th className="pb-2 px-2">CPF</th>
                <th className="pb-2 px-2">Segmento</th>
                <th className="pb-2 px-2">Risco</th>
                <th className="pb-2 px-2">Cidade/UF</th>
                <th className="pb-2 px-2">Cadastro</th>
                <th className="pb-2 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c: Customer) => {
                const isExpanded = expandedId === c.customer_id;
                const isEditing = editingId === c.customer_id;

                return (
                  <tr key={c.customer_id} className="border-t border-border hover:bg-surface-raised/50 transition-colors align-top">
                    {isEditing ? (
                      <>
                        <td className="py-2 px-2" colSpan={7}>
                          <div className="grid gap-2 md:grid-cols-3 mb-2">
                            <input value={editForm.fullName} onChange={(e) => setEditForm(s => ({ ...s, fullName: e.target.value }))} placeholder="Nome" className={INPUT_CLS} />
                            <input type="date" value={editForm.birthDate} onChange={(e) => setEditForm(s => ({ ...s, birthDate: e.target.value }))} className={INPUT_CLS} />
                            <select value={editForm.gender} onChange={(e) => setEditForm(s => ({ ...s, gender: e.target.value }))} className={SELECT_CLS}>
                              {GENDERS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                            </select>
                            <select value={editForm.maritalStatus} onChange={(e) => setEditForm(s => ({ ...s, maritalStatus: e.target.value }))} className={SELECT_CLS}>
                              {MARITAL.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                            <select value={editForm.segment} onChange={(e) => setEditForm(s => ({ ...s, segment: e.target.value }))} className={SELECT_CLS}>
                              {SEGMENTS.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                            <input value={editForm.addressCep} onChange={(e) => setEditForm(s => ({ ...s, addressCep: e.target.value }))} placeholder="CEP" className={INPUT_CLS} />
                            <select value={editForm.addressState} onChange={(e) => setEditForm(s => ({ ...s, addressState: e.target.value }))} className={SELECT_CLS}>
                              <option value="">UF</option>
                              {STATES.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                            <input value={editForm.addressCity} onChange={(e) => setEditForm(s => ({ ...s, addressCity: e.target.value }))} placeholder="Cidade" className={INPUT_CLS} />
                            <input value={editForm.addressStreet} onChange={(e) => setEditForm(s => ({ ...s, addressStreet: e.target.value }))} placeholder="Rua" className={INPUT_CLS} />
                            <input value={editForm.addressNumber} onChange={(e) => setEditForm(s => ({ ...s, addressNumber: e.target.value }))} placeholder="Número" className={INPUT_CLS} />
                            <input value={editForm.addressComplement} onChange={(e) => setEditForm(s => ({ ...s, addressComplement: e.target.value }))} placeholder="Complemento" className={INPUT_CLS} />
                          </div>
                          {updateMutation.isError && <p className="text-sm text-rose-300 mb-2">{(updateMutation.error as Error).message}</p>}
                          <div className="flex gap-2">
                            <button onClick={() => updateMutation.mutate({ id: c.customer_id, data: editForm })} disabled={updateMutation.isPending} className="rounded bg-emerald-600 px-3 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50">Salvar</button>
                            <button onClick={() => setEditingId(null)} className="rounded bg-surface px-3 py-1 text-xs text-muted border border-border hover:text-slate-200">Cancelar</button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-2">
                          <button onClick={() => setExpandedId(isExpanded ? null : c.customer_id)} className="font-medium text-slate-100 hover:text-accent-light text-left">
                            {c.full_name}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 text-xs text-slate-400 space-y-1">
                              <p>Nascimento: {formatDate(c.birth_date)}</p>
                              <p>Gênero: {c.gender === 'M' ? 'Masculino' : c.gender === 'F' ? 'Feminino' : c.gender || '—'}</p>
                              <p>Estado Civil: {c.marital_status?.replace('_', ' ') || '—'}</p>
                              {c.address_street && (
                                <p>Endereço: {c.address_street}, {c.address_number}{c.address_complement ? ` - ${c.address_complement}` : ''} — {c.address_city}/{c.address_state} — CEP {c.address_cep}</p>
                              )}
                              <p>Valor Lifetime: R$ {Number(c.lifetime_value).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                              <p>Churn Score: {(c.churn_score * 100).toFixed(0)}%</p>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 font-mono text-xs text-slate-300">{formatCpf(c.cpf)}</td>
                        <td className="py-3 px-2"><StatusBadge value={c.segment} /></td>
                        <td className="py-3 px-2"><StatusBadge value={c.risk_level} /></td>
                        <td className="py-3 px-2 text-slate-400 text-xs">{c.address_city && c.address_state ? `${c.address_city}/${c.address_state}` : '—'}</td>
                        <td className="py-3 px-2 text-slate-400 text-xs">{formatDate(c.created_at)}</td>
                        <td className="py-3 px-2 text-right space-x-1">
                          <button onClick={() => startEdit(c)} className="rounded bg-accent/20 px-2 py-1 text-xs text-accent-light hover:bg-accent/30">Editar</button>
                          {confirmDeleteId === c.customer_id ? (
                            <span className="inline-flex gap-1">
                              <button onClick={() => deleteMutation.mutate(c.customer_id)} disabled={deleteMutation.isPending} className="rounded bg-rose-600 px-2 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50">Confirmar</button>
                              <button onClick={() => setConfirmDeleteId(null)} className="rounded bg-surface px-2 py-1 text-xs text-muted border border-border hover:text-slate-200">Não</button>
                            </span>
                          ) : (
                            <button onClick={() => setConfirmDeleteId(c.customer_id)} className="rounded bg-rose-500/20 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/30">Excluir</button>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {deleteMutation.isError && <p className="mt-2 text-sm text-rose-300">{(deleteMutation.error as Error).message}</p>}
      </div>
    </section>
  );
}
