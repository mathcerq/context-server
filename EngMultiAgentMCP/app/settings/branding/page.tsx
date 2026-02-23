'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { Upload } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { useAppContext } from '@/components/app-context';

interface BrandingConfig {
  eoiwTitle: string;
  eoiwLogoUrl: string;
  governanceTitle: string;
  governanceLogoUrl: string;
  headerColor: string;
  headerBorderColor: string;
}

const COLOR_PRESETS = [
  { label: 'Emerald', color: '#10b981', border: '#059669' },
  { label: 'Blue', color: '#3b82f6', border: '#2563eb' },
  { label: 'Purple', color: '#8b5cf6', border: '#7c3aed' },
  { label: 'Orange', color: '#f97316', border: '#ea580c' },
  { label: 'Rose', color: '#f43f5e', border: '#e11d48' },
  { label: 'Cyan', color: '#06b6d4', border: '#0891b2' },
];

export default function BrandingSettingsPage() {
  const { refreshBranding } = useAppContext();
  const [config, setConfig] = useState<BrandingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const eoiwFileRef = useRef<HTMLInputElement>(null);
  const govFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/branding')
      .then((r) => r.json())
      .then((data) => { setConfig(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/branding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!res.ok) throw new Error('Failed to save');
      const updated = await res.json();
      setConfig(updated);
      await refreshBranding();
      setStatus({ ok: true, text: 'Configuração salva com sucesso!' });
      setTimeout(() => setStatus(null), 4000);
    } catch {
      setStatus({ ok: false, text: 'Erro ao salvar configuração.' });
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (preset: typeof COLOR_PRESETS[number]) => {
    if (!config) return;
    setConfig({ ...config, headerColor: preset.color, headerBorderColor: preset.border });
  };

  const update = (key: keyof BrandingConfig, value: string) => {
    if (!config) return;
    setConfig({ ...config, [key]: value });
  };

  const handleUpload = async (file: File, field: 'eoiwLogoUrl' | 'governanceLogoUrl') => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/api/branding/upload', { method: 'POST', body: formData });
      if (!res.ok) throw new Error('Upload failed');
      const { url } = await res.json();
      update(field, url);
    } catch {
      setStatus({ ok: false, text: 'Erro ao fazer upload do logo.' });
    }
  };

  if (loading) {
    return (
      <section className="space-y-5">
        <PageHeader title="Branding & Aparência" description="Configurações de marca e identidade visual" />
        <div className="text-muted text-sm">Carregando...</div>
      </section>
    );
  }

  if (!config) {
    return (
      <section className="space-y-5">
        <PageHeader title="Branding & Aparência" description="Configurações de marca e identidade visual" />
        <div className="text-rose-400 text-sm">Erro ao carregar configurações.</div>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Branding & Aparência" description="Configurações de marca e identidade visual para white-label" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* EOIW Settings */}
        <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            EOIW (Workspace)
          </h3>

          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Título</label>
            <input
              value={config.eoiwTitle}
              onChange={(e) => update('eoiwTitle', e.target.value)}
              className="w-full mt-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Logo</label>
            <div className="flex items-center gap-2 mt-1">
              <input
                value={config.eoiwLogoUrl}
                onChange={(e) => update('eoiwLogoUrl', e.target.value)}
                placeholder="URL ou faça upload"
                className="flex-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              />
              <input ref={eoiwFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleUpload(e.target.files[0], 'eoiwLogoUrl'); }} />
              <button onClick={() => eoiwFileRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm text-muted hover:text-foreground transition">
                <Upload size={14} /> Upload
              </button>
            </div>
          </div>

          {config.eoiwLogoUrl && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-surface border border-border">
              <span className="text-xs text-muted">Preview:</span>
              <Image src={config.eoiwLogoUrl} alt="EOIW logo" width={80} height={32} className="brightness-0 invert" unoptimized />
            </div>
          )}
        </div>

        {/* Governance Settings */}
        <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            Governance (Console)
          </h3>

          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Título</label>
            <input
              value={config.governanceTitle}
              onChange={(e) => update('governanceTitle', e.target.value)}
              className="w-full mt-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Logo</label>
            <div className="flex items-center gap-2 mt-1">
              <input
                value={config.governanceLogoUrl}
                onChange={(e) => update('governanceLogoUrl', e.target.value)}
                placeholder="URL ou faça upload"
                className="flex-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent"
              />
              <input ref={govFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleUpload(e.target.files[0], 'governanceLogoUrl'); }} />
              <button onClick={() => govFileRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm text-muted hover:text-foreground transition">
                <Upload size={14} /> Upload
              </button>
            </div>
          </div>

          {config.governanceLogoUrl && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-surface border border-border">
              <span className="text-xs text-muted">Preview:</span>
              <Image src={config.governanceLogoUrl} alt="Governance logo" width={80} height={32} className="brightness-0 invert" unoptimized />
            </div>
          )}
        </div>
      </div>

      {/* Colors */}
      <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Cores do Cabeçalho (EOIW)</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Cor Principal</label>
            <div className="flex items-center gap-2 mt-1">
              <input
                type="color"
                value={config.headerColor}
                onChange={(e) => update('headerColor', e.target.value)}
                className="w-10 h-10 rounded-lg border border-border cursor-pointer bg-transparent"
              />
              <input
                value={config.headerColor}
                onChange={(e) => update('headerColor', e.target.value)}
                className="flex-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-muted uppercase tracking-wider">Cor da Borda</label>
            <div className="flex items-center gap-2 mt-1">
              <input
                type="color"
                value={config.headerBorderColor}
                onChange={(e) => update('headerBorderColor', e.target.value)}
                className="w-10 h-10 rounded-lg border border-border cursor-pointer bg-transparent"
              />
              <input
                value={config.headerBorderColor}
                onChange={(e) => update('headerBorderColor', e.target.value)}
                className="flex-1 rounded-lg px-3 py-2 bg-surface text-foreground border border-border text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
          </div>
        </div>

        {/* Presets */}
        <div>
          <label className="text-xs text-muted uppercase tracking-wider mb-2 block">Presets Rápidos</label>
          <div className="flex flex-wrap gap-2">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => applyPreset(preset)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border hover:bg-surface-hover transition-colors text-xs text-muted hover:text-foreground"
              >
                <span className="w-4 h-4 rounded-full border border-white/20" style={{ background: preset.color }} />
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live preview */}
        <div>
          <label className="text-xs text-muted uppercase tracking-wider mb-2 block">Preview do Cabeçalho</label>
          <div
            className="h-12 rounded-xl flex items-center px-4 gap-3 text-white text-sm font-semibold shadow-lg"
            style={{ background: config.headerColor, borderBottom: `3px solid ${config.headerBorderColor}` }}
          >
            <span className="opacity-80">⬡</span>
            {config.eoiwTitle}
          </div>
        </div>
      </div>

      {/* Save */}
      <div className="flex items-center justify-between">
        <div>
          {status && (
            <span className={`text-sm ${status.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
              {status.text}
            </span>
          )}
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 shadow-glow"
        >
          {saving ? 'Salvando...' : 'Salvar Configuração'}
        </button>
      </div>
    </section>
  );
}
