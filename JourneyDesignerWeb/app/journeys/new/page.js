'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet, apiPost } from '@/lib/api';

const initialForm = {
  name: '',
  domain: '',
  productKey: '',
  ownerTeam: '',
  description: ''
};

export default function NewJourneyPage() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadProducts() {
      setLoadingProducts(true);
      try {
        const response = await apiGet('/products?activeOnly=true');
        setProducts(response.items || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingProducts(false);
      }
    }
    loadProducts();
  }, []);

  const selectedProduct = useMemo(
    () => products.find((product) => product.product_key === form.productKey) || null,
    [products, form.productKey]
  );

  function onChange(event) {
    const { name, value } = event.target;
    if (name === 'productKey') {
      const product = products.find((item) => item.product_key === value);
      setForm((prev) => ({
        ...prev,
        productKey: value,
        domain: product ? product.domain : prev.domain
      }));
      return;
    }
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const journey = await apiPost('/journeys', form);
      router.push(`/journeys/${journey.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="card">
        <Link href="/journeys" className="text-sm font-semibold text-slate-600 hover:text-ink">
          ← Voltar para Journeys
        </Link>
        <h2 className="mt-2 text-2xl font-semibold">Nova Journey</h2>
        <p className="mt-1 text-sm text-slate-600">Selecione um produto cadastrado para vincular esta jornada.</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <input
            name="name"
            value={form.name}
            onChange={onChange}
            placeholder="Nome da Journey"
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

        <div className="grid gap-3 md:grid-cols-2">
          <select
            name="productKey"
            value={form.productKey}
            onChange={onChange}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
            disabled={loadingProducts}
          >
            <option value="">{loadingProducts ? 'Carregando produtos...' : 'Selecione um produto'}</option>
            {products.map((product) => (
              <option key={product.id} value={product.product_key}>
                {product.name} ({product.product_key})
              </option>
            ))}
          </select>

          <input
            name="domain"
            value={form.domain}
            onChange={onChange}
            placeholder="Dominio"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
        </div>

        <textarea
          name="description"
          value={form.description}
          onChange={onChange}
          placeholder="Descricao da Journey"
          className="min-h-24 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />

        {selectedProduct ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            Produto selecionado: <strong>{selectedProduct.name}</strong> | Dominio: <strong>{selectedProduct.domain}</strong>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {submitting ? 'Salvando...' : 'Criar Journey'}
        </button>
      </form>

      {error ? <div className="card border border-rose-200 text-rose-700">{error}</div> : null}
    </section>
  );
}
