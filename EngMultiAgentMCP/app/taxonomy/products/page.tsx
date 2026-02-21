'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageHeader } from '@/components/page-header';

interface Product {
  product_key?: string;
  productKey?: string;
  name?: string;
  domain?: string;
  description?: string;
  display_name?: string;
  displayName?: string;
  owner_team?: string;
  ownerTeam?: string;
  is_active?: boolean;
  active?: boolean;
  [key: string]: unknown;
}

interface ProductForm {
  productKey: string;
  name: string;
  domain: string;
  ownerTeam: string;
  description: string;
}

const FALLBACK_DOMAINS = ['Vendas', 'Suporte', 'Atendimento', 'Cobranca', 'Onboarding'];

function getKey(p: Product) {
  return p.product_key ?? p.productKey ?? '';
}
function getName(p: Product) {
  return p.name ?? p.display_name ?? p.displayName ?? '';
}
function getOwnerTeam(p: Product) {
  return p.owner_team ?? p.ownerTeam ?? '';
}
function getDescription(p: Product) {
  return (p.description as string) ?? '';
}
function isActive(p: Product) {
  return (p.is_active ?? p.active) !== false;
}

const INPUT_CLS = 'w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm';
const SELECT_CLS = 'w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm';

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [domains, setDomains] = useState<string[]>(FALLBACK_DOMAINS);

  useEffect(() => {
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => {
        const names = (d.items || []).filter((dom: any) => dom.isActive).map((dom: any) => dom.name);
        if (names.length > 0) setDomains(names);
      })
      .catch(() => {});
  }, []);

  // Create form
  const emptyForm: ProductForm = { productKey: '', name: '', domain: '', ownerTeam: '', description: '' };
  const [form, setForm] = useState<ProductForm>(emptyForm);

  // Edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Omit<ProductForm, 'productKey'>>({ name: '', domain: '', ownerTeam: '', description: '' });
  const [saving, setSaving] = useState(false);

  const loadProducts = useCallback(async () => {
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
  }, []);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  const handleFormChange = (key: keyof ProductForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.productKey.trim() || !form.name.trim() || !form.ownerTeam.trim()) {
      setFormError('Product Key, Name and Owner Team are required.');
      return;
    }
    setCreating(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/proxy/journey/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? data?.message ?? `Failed: ${res.status}`);
      setSuccessMsg(`Product "${form.name}" created.`);
      setForm(emptyForm);
      setShowCreate(false);
      await loadProducts();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  // Edit
  const startEdit = (p: Product) => {
    setEditingKey(getKey(p));
    setEditForm({
      name: getName(p),
      domain: p.domain ?? domains[0] ?? '',
      ownerTeam: getOwnerTeam(p),
      description: getDescription(p),
    });
    setFormError(null);
    setSuccessMsg(null);
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setFormError(null);
  };

  const saveEdit = async () => {
    if (!editingKey) return;
    if (!editForm.name.trim() || !editForm.ownerTeam.trim()) {
      setFormError('Name and Owner Team are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/proxy/journey/api/products/${encodeURIComponent(editingKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? data?.message ?? `Failed: ${res.status}`);
      setSuccessMsg(`Product "${editForm.name}" updated.`);
      setEditingKey(null);
      await loadProducts();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Delete (inactive only)
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const deleteProduct = async (p: Product) => {
    const key = getKey(p);
    setDeleting(true);
    try {
      const res = await fetch(`/api/proxy/journey/api/products/${encodeURIComponent(key)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message ?? `Failed: ${res.status}`);
      }
      setSuccessMsg(`Product "${getName(p)}" deleted.`);
      setConfirmDeleteKey(null);
      await loadProducts();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  // Toggle active/inactive (soft delete)
  const toggleActive = async (p: Product) => {
    const key = getKey(p);
    const newActive = !isActive(p);
    try {
      const res = await fetch(`/api/proxy/journey/api/products/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: newActive }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message ?? `Failed: ${res.status}`);
      }
      setSuccessMsg(`Product "${getName(p)}" ${newActive ? 'activated' : 'deactivated'}.`);
      await loadProducts();
    } catch (err) {
      setFormError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Products" description="Manage the product catalog used across journeys and capabilities." />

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
          <button onClick={loadProducts} disabled={loading} className="px-3 py-1.5 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 disabled:opacity-50 transition-colors">
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            onClick={() => { setShowCreate((v) => !v); setFormError(null); setSuccessMsg(null); }}
            className="px-4 py-1.5 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {showCreate ? 'Cancel' : '+ Create Product'}
          </button>
        </div>
      </div>

      {/* Messages */}
      {successMsg && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{successMsg}</p>
        </div>
      )}
      {formError && !showCreate && !editingKey && (
        <div className="card p-3 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{formError}</p>
        </div>
      )}

      {/* Create Form */}
      {showCreate && (
        <div className="card p-5">
          <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-4">New Product</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5">Product Key <span className="text-rose-400">*</span></label>
                <input type="text" value={form.productKey} onChange={(e) => handleFormChange('productKey', e.target.value)} placeholder="e.g. CREDIT_CARD_GOLD" className={INPUT_CLS} required />
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5">Name <span className="text-rose-400">*</span></label>
                <input type="text" value={form.name} onChange={(e) => handleFormChange('name', e.target.value)} placeholder="e.g. TIM Ultrafibra 600" className={INPUT_CLS} required />
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5">Domain <span className="text-rose-400">*</span></label>
                <select value={form.domain} onChange={(e) => handleFormChange('domain', e.target.value)} className={SELECT_CLS}>
                  <option value="">Selecione o domínio...</option>
                  {domains.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 text-sm font-medium mb-1.5">Owner Team <span className="text-rose-400">*</span></label>
                <input type="text" value={form.ownerTeam} onChange={(e) => handleFormChange('ownerTeam', e.target.value)} placeholder="e.g. platform-team" className={INPUT_CLS} required />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 text-sm font-medium mb-1.5">Description</label>
              <input type="text" value={form.description} onChange={(e) => handleFormChange('description', e.target.value)} placeholder="Optional description" className={INPUT_CLS} />
            </div>
            {formError && showCreate && <p className="text-rose-300 text-sm">{formError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={creating} className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity">
                {creating ? 'Creating…' : 'Create'}
              </button>
              <button type="button" onClick={() => { setShowCreate(false); setFormError(null); }} className="px-4 py-2 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 transition-colors">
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
          <button onClick={() => setShowCreate(true)} className="mt-3 text-accent-light text-sm hover:underline">Create the first product</button>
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
                  <th className="text-right px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.map((product, i) => {
                  const key = getKey(product);
                  const editing = editingKey === key;

                  if (editing) {
                    return (
                      <tr key={key + i} className="bg-surface-raised/30">
                        <td className="px-4 py-3">
                          <span className="font-mono text-slate-200 text-xs">{key}</span>
                        </td>
                        <td className="px-4 py-2">
                          <input type="text" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} className={INPUT_CLS} />
                        </td>
                        <td className="px-4 py-2">
                          <select value={editForm.domain} onChange={(e) => setEditForm((f) => ({ ...f, domain: e.target.value }))} className={SELECT_CLS}>
                            {domains.map((d) => <option key={d} value={d}>{d}</option>)}
                          </select>
                        </td>
                        <td className="px-4 py-2">
                          <input type="text" value={editForm.ownerTeam} onChange={(e) => setEditForm((f) => ({ ...f, ownerTeam: e.target.value }))} className={INPUT_CLS} />
                        </td>
                        <td className="px-4 py-3 text-muted text-xs">—</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button onClick={saveEdit} disabled={saving} className="px-3 py-1 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity">
                              {saving ? 'Saving…' : 'Save'}
                            </button>
                            <button onClick={cancelEdit} className="px-3 py-1 rounded-md bg-surface-raised text-slate-300 text-xs border border-border hover:text-slate-100 transition-colors">
                              Cancel
                            </button>
                          </div>
                          {formError && editingKey === key && <p className="text-rose-300 text-xs mt-1">{formError}</p>}
                        </td>
                      </tr>
                    );
                  }

                  const active = isActive(product);
                  return (
                    <tr key={key + i} className={`hover:bg-surface-raised/50 transition-colors ${!active ? 'opacity-50' : ''}`}>
                      <td className="px-4 py-3">
                        <span className="font-mono text-slate-200 text-sm">{key || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{getName(product) || '—'}</td>
                      <td className="px-4 py-3">
                        {product.domain ? (
                          <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-xs font-medium">{product.domain}</span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{getOwnerTeam(product) || '—'}</td>
                      <td className="px-4 py-3">
                        {active ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => startEdit(product)}
                            className="px-3 py-1 rounded-md bg-surface-raised text-slate-300 text-xs border border-border hover:text-slate-100 hover:border-accent/50 transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => toggleActive(product)}
                            className={`px-3 py-1 rounded-md text-xs border transition-colors ${
                              active
                                ? 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20'
                                : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                            }`}
                          >
                            {active ? 'Deactivate' : 'Activate'}
                          </button>
                          {!active && (
                            confirmDeleteKey === key ? (
                              <span className="inline-flex gap-1">
                                <button
                                  onClick={() => deleteProduct(product)}
                                  disabled={deleting}
                                  className="px-3 py-1 rounded-md bg-rose-600 text-white text-xs font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
                                >
                                  Confirm
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-3 py-1 rounded-md bg-surface-raised text-slate-300 text-xs border border-border hover:text-slate-100 transition-colors"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteKey(key)}
                                className="px-3 py-1 rounded-md bg-rose-500/10 text-rose-300 text-xs border border-rose-500/30 hover:bg-rose-500/20 transition-colors"
                              >
                                Delete
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
