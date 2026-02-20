'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '@/lib/api';

const initialForm = {
  productKey: '',
  name: '',
  domain: '',
  ownerTeam: '',
  description: ''
};

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function loadProducts() {
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet('/products');
      setProducts(response.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProducts();
  }, []);

  async function onSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost('/products', form);
      setForm(initialForm);
      await loadProducts();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function onChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  return (
    <section className="space-y-5">
      <div className="card">
        <h2 className="text-2xl font-semibold">Product Registry</h2>
        <p className="mt-1 text-sm text-slate-600">Cadastre produtos para relacionar no cadastro de jornadas.</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-3">
        <h3 className="text-lg font-semibold">Novo Produto</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <input
            name="productKey"
            value={form.productKey}
            onChange={onChange}
            placeholder="product_key (ex: internet_fibra)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            name="name"
            value={form.name}
            onChange={onChange}
            placeholder="Nome do produto"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            name="domain"
            value={form.domain}
            onChange={onChange}
            placeholder="Dominio (ex: Billing)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            name="ownerTeam"
            value={form.ownerTeam}
            onChange={onChange}
            placeholder="Owner team"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
        </div>
        <textarea
          name="description"
          value={form.description}
          onChange={onChange}
          placeholder="Descricao"
          className="min-h-24 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {submitting ? 'Salvando...' : 'Cadastrar Produto'}
        </button>
      </form>

      {error ? <div className="card border border-rose-200 text-rose-700">{error}</div> : null}

      <div className="card">
        <h3 className="text-lg font-semibold">Produtos</h3>
        {loading ? <p className="mt-3 text-sm text-slate-600">Carregando...</p> : null}
        {!loading && products.length === 0 ? <p className="mt-3 text-sm text-slate-600">Nenhum produto cadastrado.</p> : null}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {products.map((product) => (
            <div key={product.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{product.domain}</p>
              <h4 className="mt-1 text-lg font-semibold">{product.name}</h4>
              <p className="mt-1 text-xs text-slate-500">{product.product_key}</p>
              <p className="mt-2 text-sm text-slate-600">{product.description || 'Sem descricao'}</p>
              <p className="mt-2 text-xs text-slate-500">Owner: {product.owner_team}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
