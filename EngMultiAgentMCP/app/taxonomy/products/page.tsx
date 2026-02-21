'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';

interface Product {
  product_key?: string;
  productKey?: string;
  name?: string;
  domain?: string;
  display_name?: string;
  displayName?: string;
  owner_team?: string;
  ownerTeam?: string;
  is_active?: boolean;
  active?: boolean;
  [key: string]: unknown;
}

interface CreateProductForm {
  productKey: string;
  name: string;
  domain: string;
  ownerTeam: string;
  description: string;
}

const STATIC_DOMAINS = ['Vendas', 'Suporte', 'Atendimento', 'Cobranca', 'Onboarding'];

function getKey(p: Product) {
  return p.product_key ?? p.productKey ?? '—';
}

function getName(p: Product) {
  return p.name ?? p.display_name ?? p.displayName ?? '—';
}

function getOwnerTeam(p: Product) {
  return p.owner_team ?? p.ownerTeam ?? '—';
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  const [form, setForm] = useState<CreateProductForm>({
    productKey: '',
    name: '',
    domain: STATIC_DOMAINS[0],
    ownerTeam: '',
    description: '',
  });

  const loadProducts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/proxy/journey/api/products');
      if (!res.ok) throw new Error(`Failed to fetch products: ${res.status}`);
      const data = await res.json();
      setProducts(Array.isArray(data) ? data : data.items ?? data.products ?? []);
    } catch (err) {
      setError((err as Error).message);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleFormChange = (key: keyof CreateProductForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.productKey.trim() || !form.name.trim() || !form.ownerTeam.trim()) {
      setCreateError('Product Key, Name and Owner Team are required.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateSuccess(null);

    try {
      const res = await fetch('/api/proxy/journey/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? data?.message ?? `Failed: ${res.status}`);
      }
      setCreateSuccess(`Product "${form.name || form.productKey}" created.`);
      setForm({ productKey: '', name: '', domain: STATIC_DOMAINS[0], ownerTeam: '', description: '' });
      setShowCreate(false);
      await loadProducts();
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Manage the product catalog used across journeys and capabilities."
      />

      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {!loading && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent/20 text-accent-light border border-accent/30">
              {products.length} product{products.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadProducts}
            disabled={loading}
            className="px-3 py-1.5 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            onClick={() => { setShowCreate((v) => !v); setCreateError(null); setCreateSuccess(null); }}
            className="px-4 py-1.5 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {showCreate ? 'Cancel' : '+ Create Product'}
          </button>
        </div>
      </div>

      {/* Success toast */}
      {createSuccess && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{createSuccess}</p>
        </div>
      )}

      {/* Create Form */}
      {showCreate && (
        <div className="card p-5">
          <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-4">New Product</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="productKey">
                  Product Key <span className="text-rose-400">*</span>
                </label>
                <input
                  id="productKey"
                  type="text"
                  value={form.productKey}
                  onChange={(e) => handleFormChange('productKey', e.target.value)}
                  placeholder="e.g. CREDIT_CARD_GOLD"
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="name">
                  Name <span className="text-rose-400">*</span>
                </label>
                <input
                  id="name"
                  type="text"
                  value={form.name}
                  onChange={(e) => handleFormChange('name', e.target.value)}
                  placeholder="e.g. TIM Ultrafibra 600"
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="domain">
                  Domain <span className="text-rose-400">*</span>
                </label>
                <select
                  id="domain"
                  value={form.domain}
                  onChange={(e) => handleFormChange('domain', e.target.value)}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                >
                  {STATIC_DOMAINS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="ownerTeam">
                  Owner Team <span className="text-rose-400">*</span>
                </label>
                <input
                  id="ownerTeam"
                  type="text"
                  value={form.ownerTeam}
                  onChange={(e) => handleFormChange('ownerTeam', e.target.value)}
                  placeholder="e.g. platform-team"
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="description">
                Description
              </label>
              <input
                id="description"
                type="text"
                value={form.description}
                onChange={(e) => handleFormChange('description', e.target.value)}
                placeholder="Optional description"
                className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
              />
            </div>

            {createError && (
              <p className="text-rose-300 text-sm">{createError}</p>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                {creating ? 'Creating…' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => { setShowCreate(false); setCreateError(null); }}
                className="px-4 py-2 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card p-4 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{error}</p>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm animate-pulse">Loading products…</p>
        </div>
      ) : products.length === 0 && !error ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm">No products found.</p>
          <button
            onClick={() => setShowCreate(true)}
            className="mt-3 text-accent-light text-sm hover:underline"
          >
            Create the first product
          </button>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-raised">
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Product Key</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Name</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Domain</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Owner Team</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.map((product, i) => (
                  <tr key={getKey(product) + i} className="hover:bg-surface-raised/50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono text-slate-200 text-sm">{getKey(product)}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{getName(product)}</td>
                    <td className="px-4 py-3">
                      {product.domain ? (
                        <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-xs font-medium">
                          {product.domain}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{getOwnerTeam(product)}</td>
                    <td className="px-4 py-3">
                      {(product.is_active ?? product.active) === true ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          Active
                        </span>
                      ) : (product.is_active ?? product.active) === false ? (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                          Inactive
                        </span>
                      ) : (
                        <span className="text-muted text-xs">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
