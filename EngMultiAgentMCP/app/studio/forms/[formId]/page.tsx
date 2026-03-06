'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import {
  fetchUIComponent, updateUIComponentVersion, createUIComponentVersion,
  fetchUIComponentActions, addUIComponentAction, deleteUIComponentAction,
  fetchUIComponentBindings, addUIComponentBinding, deleteUIComponentBinding,
  fetchCapabilityCatalog,
} from '@/lib/api';
import {
  ChevronLeft, Save, GripVertical, Trash2, Plus, Settings, X,
  Type, Hash, Mail, Phone, Calendar, CalendarClock, CheckSquare,
  CircleDot, ChevronDown, ToggleLeft, EyeOff, AlignLeft, ListFilter,
  Zap, Link2,
} from 'lucide-react';

/* ═══ Types ═══ */

interface FormField {
  id: string;
  type: string;
  key: string;
  label: string;
  required: boolean;
  placeholder: string;
  options: string[];       // for select/radio
  validation?: string;     // regex pattern
  data_source?: string;    // capability key for composite
  default_value?: string;
  section?: string;        // section group
}

const FIELD_TYPES = [
  { type: 'section', label: 'Seção', icon: ListFilter, color: 'text-slate-400' },
  { type: 'text', label: 'Texto', icon: Type, color: 'text-blue-400' },
  { type: 'textarea', label: 'Texto Longo', icon: AlignLeft, color: 'text-blue-300' },
  { type: 'number', label: 'Número', icon: Hash, color: 'text-emerald-400' },
  { type: 'email', label: 'Email', icon: Mail, color: 'text-cyan-400' },
  { type: 'phone', label: 'Telefone', icon: Phone, color: 'text-green-400' },
  { type: 'date', label: 'Data', icon: Calendar, color: 'text-amber-400' },
  { type: 'datetime', label: 'Data e Hora', icon: CalendarClock, color: 'text-amber-300' },
  { type: 'checkbox', label: 'Checkbox', icon: CheckSquare, color: 'text-violet-400' },
  { type: 'radio', label: 'Seleção Única', icon: CircleDot, color: 'text-pink-400' },
  { type: 'select', label: 'Seleção', icon: ChevronDown, color: 'text-indigo-400' },
  { type: 'toggle', label: 'Toggle', icon: ToggleLeft, color: 'text-teal-400' },
  { type: 'hidden', label: 'Oculto', icon: EyeOff, color: 'text-slate-500' },
];

function generateId() {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function labelToKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/* ═══ Convert fields → schema_json + ui_contract_json ═══ */

function fieldsToSchema(fields: FormField[]): object {
  const properties: Record<string, any> = {};
  const required: string[] = [];

  for (const f of fields) {
    if (f.type === 'section') continue;
    const prop: any = {};
    switch (f.type) {
      case 'text': case 'textarea': case 'email': case 'phone': case 'date': case 'datetime': case 'hidden':
        prop.type = 'string';
        if (f.type === 'email') prop.format = 'email';
        if (f.type === 'date') prop.format = 'date';
        if (f.type === 'datetime') prop.format = 'date-time';
        break;
      case 'number':
        prop.type = 'number';
        break;
      case 'checkbox': case 'toggle':
        prop.type = 'boolean';
        break;
      case 'select': case 'radio':
        prop.type = 'string';
        if (f.options.length > 0) prop.enum = f.options;
        break;
    }
    if (f.validation) prop.pattern = f.validation;
    if (f.placeholder) prop.description = f.placeholder;
    properties[f.key] = prop;
    if (f.required) required.push(f.key);
  }

  return { type: 'object', properties, required };
}

function fieldsToContract(fields: FormField[], formTitle: string, layout: string): object {
  const sections: any[] = [];
  let currentSection: any = { type: 'FORM', title: formTitle, fields: [] };

  for (const f of fields) {
    if (f.type === 'section') {
      if (currentSection.fields.length > 0) sections.push(currentSection);
      currentSection = { type: 'FORM', title: f.label, fields: [], data_source: f.data_source || undefined };
      continue;
    }
    const field: any = {
      key: f.key,
      label: f.label,
      type: f.type,
      required: f.required,
    };
    if (f.placeholder) field.placeholder = f.placeholder;
    if (f.options.length > 0) field.options = f.options;
    if (f.default_value) field.default_value = f.default_value;
    currentSection.fields.push(field);
  }

  if (currentSection.fields.length > 0) sections.push(currentSection);

  return { layout, sections };
}

/* ═══ Page Component ═══ */

export default function FormBuilderPage({ params }: { params: { formId: string } }) {
  const { formId } = params;

  const compQuery = useQuery({ queryKey: ['formBuilder', formId], queryFn: () => fetchUIComponent(formId) });
  const actionsQuery = useQuery({ queryKey: ['formActions', formId], queryFn: async () => {
    const versions = compQuery.data?.versions || [];
    if (versions.length === 0) return { items: [] };
    return fetchUIComponentActions(formId, versions[0].id);
  }, enabled: !!compQuery.data });
  const bindingsQuery = useQuery({ queryKey: ['formBindings', formId], queryFn: async () => {
    const versions = compQuery.data?.versions || [];
    if (versions.length === 0) return { items: [] };
    return fetchUIComponentBindings(formId, versions[0].id);
  }, enabled: !!compQuery.data });

  const [fields, setFields] = useState<FormField[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [layout, setLayout] = useState('stacked');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [capabilities, setCapabilities] = useState<any[]>([]);

  // Actions panel
  const [showActions, setShowActions] = useState(false);
  const [actionForm, setActionForm] = useState({ actionKey: '', label: '', capabilityKey: '', confirmationRequired: false, style: 'primary' });
  const [addingAction, setAddingAction] = useState(false);

  // Bindings panel
  const [showBindings, setShowBindings] = useState(false);
  const [bindingForm, setBindingForm] = useState({ domainCode: '', capabilityCode: '', journeyCode: '', stageCode: '', priority: '0' });
  const [addingBinding, setAddingBinding] = useState(false);

  useEffect(() => {
    fetchCapabilityCatalog().then(d => setCapabilities(d.items || [])).catch(() => {});
  }, []);

  // Load existing fields from version's ui_contract_json
  useEffect(() => {
    if (!compQuery.data) return;
    const versions = compQuery.data.versions || [];
    if (versions.length === 0) return;

    const latest = versions[0];
    const contract = latest.ui_contract_json;
    if (!contract?.sections) return;

    setLayout(contract.layout || 'stacked');

    const loaded: FormField[] = [];
    for (const section of contract.sections) {
      if (contract.sections.length > 1 || section.title !== compQuery.data.component?.name) {
        loaded.push({
          id: generateId(),
          type: 'section',
          key: '',
          label: section.title || 'Seção',
          required: false,
          placeholder: '',
          options: [],
          data_source: section.data_source,
        });
      }
      for (const field of (section.fields || [])) {
        const f = typeof field === 'string' ? { key: field, label: field, type: 'text' } : field;
        loaded.push({
          id: generateId(),
          type: f.type || 'text',
          key: f.key || f.name || '',
          label: f.label || f.key || '',
          required: f.required ?? false,
          placeholder: f.placeholder || '',
          options: f.options || [],
          validation: f.pattern || f.validation,
          data_source: f.data_source,
          default_value: f.default_value,
        });
      }
    }
    if (loaded.length > 0) setFields(loaded);
  }, [compQuery.data]);

  const component = compQuery.data?.component;
  const versions = compQuery.data?.versions || [];
  const latestVersion = versions[0];
  const versionId = latestVersion?.id;
  const isDraft = latestVersion?.status === 'DRAFT';
  const selectedField = fields.find(f => f.id === selectedFieldId) || null;

  const fieldCount = useMemo(() => fields.filter(f => f.type !== 'section').length, [fields]);

  /* ═══ Field operations ═══ */

  const addField = useCallback((type: string) => {
    const fieldType = FIELD_TYPES.find(t => t.type === type);
    const newField: FormField = {
      id: generateId(),
      type,
      key: type === 'section' ? '' : labelToKey(fieldType?.label || type),
      label: fieldType?.label || type,
      required: false,
      placeholder: '',
      options: type === 'select' || type === 'radio' ? ['Opção 1', 'Opção 2'] : [],
    };
    setFields(prev => [...prev, newField]);
    setSelectedFieldId(newField.id);
  }, []);

  const updateField = useCallback((id: string, updates: Partial<FormField>) => {
    setFields(prev => prev.map(f => f.id === id ? { ...f, ...updates } : f));
  }, []);

  const removeField = useCallback((id: string) => {
    setFields(prev => prev.filter(f => f.id !== id));
    if (selectedFieldId === id) setSelectedFieldId(null);
  }, [selectedFieldId]);

  const moveField = useCallback((fromIdx: number, toIdx: number) => {
    setFields(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  /* ═══ Save ═══ */

  const handleSave = async () => {
    if (!versionId) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const schemaJson = fieldsToSchema(fields);
      const uiContractJson = fieldsToContract(fields, component?.name || 'Formulário', layout);
      await updateUIComponentVersion(formId, versionId, { schemaJson, uiContractJson });
      setSaveMsg({ ok: true, text: 'Salvo!' });
      setTimeout(() => setSaveMsg(null), 3000);
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  /* ═══ Actions ═══ */

  const handleAddAction = async () => {
    if (!versionId || !actionForm.actionKey || !actionForm.label || !actionForm.capabilityKey) return;
    setAddingAction(true);
    try {
      await addUIComponentAction(formId, versionId, actionForm);
      actionsQuery.refetch();
      setActionForm({ actionKey: '', label: '', capabilityKey: '', confirmationRequired: false, style: 'primary' });
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAddingAction(false);
    }
  };

  const handleDeleteAction = async (actionId: string) => {
    if (!versionId) return;
    try {
      await deleteUIComponentAction(formId, versionId, actionId);
      actionsQuery.refetch();
    } catch {}
  };

  /* ═══ Bindings ═══ */

  const handleAddBinding = async () => {
    if (!versionId) return;
    setAddingBinding(true);
    try {
      await addUIComponentBinding(formId, versionId, {
        domainCode: bindingForm.domainCode || undefined,
        capabilityCode: bindingForm.capabilityCode || undefined,
        journeyCode: bindingForm.journeyCode || undefined,
        stageCode: bindingForm.stageCode || undefined,
        priority: Number(bindingForm.priority) || 0,
      });
      bindingsQuery.refetch();
      setBindingForm({ domainCode: '', capabilityCode: '', journeyCode: '', stageCode: '', priority: '0' });
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAddingBinding(false);
    }
  };

  const handleDeleteBinding = async (bindingId: string) => {
    try {
      await deleteUIComponentBinding(bindingId);
      bindingsQuery.refetch();
    } catch {}
  };

  /* ═══ Drag & Drop ═══ */

  const handleDragStart = (idx: number) => setDragIdx(idx);
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== idx) {
      moveField(dragIdx, idx);
      setDragIdx(idx);
    }
  };
  const handleDragEnd = () => setDragIdx(null);

  if (compQuery.isLoading) return <div className="card p-6">Carregando...</div>;
  if (!component) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Formulário não encontrado.</div>;

  const actions = actionsQuery.data?.items || [];
  const bindings = bindingsQuery.data?.items || [];

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/studio/forms" className="text-muted hover:text-slate-200 text-sm transition-colors flex items-center gap-1">
            <ChevronLeft size={14} /> Voltar
          </Link>
          <h1 className="text-lg font-bold">{component.name}</h1>
          <span className="text-xs text-muted">Editor de Campos • {fieldCount} campo{fieldCount !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowActions(!showActions)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${showActions ? 'bg-violet-500/20 border-violet-500/40 text-violet-300' : 'bg-surface-hover border-slate-600/40 text-muted hover:text-white'}`}>
            <Zap size={12} className="inline mr-1" /> Ações ({actions.length})
          </button>
          <button onClick={() => setShowBindings(!showBindings)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${showBindings ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300' : 'bg-surface-hover border-slate-600/40 text-muted hover:text-white'}`}>
            <Link2 size={12} className="inline mr-1" /> Bindings ({bindings.length})
          </button>
          {saveMsg && (
            <span className={`text-xs px-2 py-1 rounded ${saveMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{saveMsg.text}</span>
          )}
          <button onClick={handleSave} disabled={saving || !isDraft}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            <Save size={14} /> {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>

      {/* Actions Panel */}
      {showActions && (
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2"><Zap size={14} className="text-violet-400" /> Ações (Botões)</h3>
          {actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.map((a: any) => (
                <div key={a.id} className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-hover border border-slate-600/30 text-xs">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${a.style === 'primary' ? 'bg-accent/20 text-accent-light' : a.style === 'danger' ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-500/20 text-slate-300'}`}>{a.style}</span>
                  <span className="font-medium">{a.label}</span>
                  <span className="text-muted">→ {a.capability_key}</span>
                  {isDraft && <button onClick={() => handleDeleteAction(a.id)} className="text-rose-400 hover:text-rose-300"><X size={12} /></button>}
                </div>
              ))}
            </div>
          )}
          {isDraft && (
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Key</label>
                <input value={actionForm.actionKey} onChange={e => setActionForm(f => ({ ...f, actionKey: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                  placeholder="enviar" className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Label</label>
                <input value={actionForm.label} onChange={e => setActionForm(f => ({ ...f, label: e.target.value }))}
                  placeholder="Enviar" className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Capability</label>
                <select value={actionForm.capabilityKey} onChange={e => setActionForm(f => ({ ...f, capabilityKey: e.target.value }))}
                  className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none">
                  <option value="">Selecione...</option>
                  {capabilities.map((c: any) => <option key={c.key || c.capability_key} value={c.key || c.capability_key}>{c.display_name || c.key || c.capability_key}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-muted uppercase">Estilo</label>
                <select value={actionForm.style} onChange={e => setActionForm(f => ({ ...f, style: e.target.value }))}
                  className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none">
                  <option value="primary">Primary</option>
                  <option value="secondary">Secondary</option>
                  <option value="danger">Danger</option>
                </select>
              </div>
              <button onClick={handleAddAction} disabled={addingAction || !actionForm.actionKey || !actionForm.capabilityKey}
                className="px-3 py-1.5 rounded bg-violet-600 text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90">
                <Plus size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bindings Panel */}
      {showBindings && (
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2"><Link2 size={14} className="text-cyan-400" /> Bindings (Contexto)</h3>
          {bindings.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {bindings.map((b: any) => (
                <div key={b.id} className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-hover border border-slate-600/30 text-xs">
                  {b.domain_code && <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px]">{b.domain_code}</span>}
                  {b.capability_code && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">{b.capability_code}</span>}
                  {b.journey_code && <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[10px]">j:{b.journey_code}</span>}
                  {isDraft && <button onClick={() => handleDeleteBinding(b.id)} className="text-rose-400 hover:text-rose-300"><X size={12} /></button>}
                </div>
              ))}
            </div>
          )}
          {isDraft && (
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Domínio</label>
                <input value={bindingForm.domainCode} onChange={e => setBindingForm(f => ({ ...f, domainCode: e.target.value }))}
                  placeholder="telecom" className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Capability</label>
                <input value={bindingForm.capabilityCode} onChange={e => setBindingForm(f => ({ ...f, capabilityCode: e.target.value }))}
                  placeholder="abrir-chamado" className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-muted uppercase">Journey</label>
                <input value={bindingForm.journeyCode} onChange={e => setBindingForm(f => ({ ...f, journeyCode: e.target.value }))}
                  className="w-full mt-0.5 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60" />
              </div>
              <button onClick={handleAddBinding} disabled={addingBinding}
                className="px-3 py-1.5 rounded bg-cyan-600 text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90">
                <Plus size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3-Panel Layout */}
      <div className="flex gap-4" style={{ minHeight: 'calc(100vh - 240px)' }}>

        {/* Left: Field Palette */}
        <div className="w-52 flex-shrink-0">
          <div className="card p-3 sticky top-4">
            <h3 className="text-xs font-semibold text-muted uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <Plus size={12} /> Adicionar Campo
            </h3>
            <div className="space-y-1">
              {FIELD_TYPES.map(ft => (
                <button key={ft.type} onClick={() => addField(ft.type)} disabled={!isDraft}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left hover:bg-surface-hover transition-colors disabled:opacity-40 disabled:cursor-default">
                  <ft.icon size={15} className={ft.color} />
                  <span>{ft.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center: Canvas */}
        <div className="flex-1 min-w-0">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-semibold text-base">Campos do Formulário</h2>
                <p className="text-xs text-muted mt-0.5">{fieldCount} campo{fieldCount !== 1 ? 's' : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted">Layout:</label>
                <select value={layout} onChange={e => setLayout(e.target.value)} disabled={!isDraft}
                  className="rounded px-2 py-1 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none disabled:opacity-60">
                  <option value="stacked">Empilhado</option>
                  <option value="split-horizontal">Lado a lado</option>
                  <option value="tabs">Abas</option>
                  <option value="grid">Grid</option>
                </select>
              </div>
            </div>

            {fields.length === 0 ? (
              <div className="text-center py-16 text-muted">
                <ClipboardListIcon className="mx-auto mb-3 opacity-30" size={48} />
                <p className="text-sm">Adicione campos usando a paleta à esquerda</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {fields.map((field, idx) => {
                  const ft = FIELD_TYPES.find(t => t.type === field.type);
                  const Icon = ft?.icon || Type;
                  const isSelected = selectedFieldId === field.id;
                  const isSection = field.type === 'section';

                  return (
                    <div
                      key={field.id}
                      draggable={isDraft}
                      onDragStart={() => handleDragStart(idx)}
                      onDragOver={e => handleDragOver(e, idx)}
                      onDragEnd={handleDragEnd}
                      onClick={() => setSelectedFieldId(field.id)}
                      className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all cursor-pointer ${
                        isSection
                          ? 'bg-slate-800/40 border-slate-600/50'
                          : isSelected
                            ? 'bg-accent/5 border-accent/40 shadow-sm shadow-accent/10'
                            : 'bg-surface-hover border-border hover:border-slate-500/60'
                      }`}
                    >
                      {isDraft && (
                        <GripVertical size={14} className="text-slate-600 cursor-grab flex-shrink-0" />
                      )}
                      <Icon size={15} className={ft?.color || 'text-muted'} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`font-medium text-sm ${isSection ? 'uppercase tracking-wide text-xs text-muted' : ''}`}>
                            {field.label}
                          </span>
                          {field.required && !isSection && <span className="text-rose-400 text-xs">*</span>}
                        </div>
                        {!isSection && (
                          <span className="text-[11px] text-muted">{ft?.label}({field.key})</span>
                        )}
                      </div>
                      {isDraft && (
                        <button onClick={e => { e.stopPropagation(); removeField(field.id); }}
                          className="text-slate-600 hover:text-rose-400 transition-colors flex-shrink-0">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Field Config */}
        <div className="w-72 flex-shrink-0">
          <div className="card p-4 sticky top-4">
            {selectedField ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Configuração</h3>
                  <button onClick={() => setSelectedFieldId(null)} className="text-muted hover:text-white"><X size={14} /></button>
                </div>

                {selectedField.type !== 'section' && (
                  <>
                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">Label</label>
                      <input value={selectedField.label} disabled={!isDraft}
                        onChange={e => updateField(selectedField.id, { label: e.target.value, key: labelToKey(e.target.value) })}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-60" />
                    </div>
                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">Key (identificador)</label>
                      <input value={selectedField.key} disabled={!isDraft}
                        onChange={e => updateField(selectedField.id, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 font-mono disabled:opacity-60" />
                    </div>
                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">Placeholder</label>
                      <input value={selectedField.placeholder} disabled={!isDraft}
                        onChange={e => updateField(selectedField.id, { placeholder: e.target.value })}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-60" />
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="checkbox" checked={selectedField.required} disabled={!isDraft}
                          onChange={e => updateField(selectedField.id, { required: e.target.checked })}
                          className="rounded border-slate-600" />
                        Obrigatório
                      </label>
                    </div>
                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">Validação (regex)</label>
                      <input value={selectedField.validation || ''} disabled={!isDraft}
                        onChange={e => updateField(selectedField.id, { validation: e.target.value })}
                        placeholder="^\d{3}\.\d{3}\.\d{3}-\d{2}$"
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 font-mono disabled:opacity-60" />
                    </div>
                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">Valor padrão</label>
                      <input value={selectedField.default_value || ''} disabled={!isDraft}
                        onChange={e => updateField(selectedField.id, { default_value: e.target.value })}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-60" />
                    </div>
                  </>
                )}

                {selectedField.type === 'section' && (
                  <div>
                    <label className="text-xs text-muted uppercase block mb-1">Título da Seção</label>
                    <input value={selectedField.label} disabled={!isDraft}
                      onChange={e => updateField(selectedField.id, { label: e.target.value })}
                      className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-60" />
                  </div>
                )}

                {/* Data Source for sections (composite) */}
                <div>
                  <label className="text-xs text-muted uppercase block mb-1">Data Source (capability)</label>
                  <select value={selectedField.data_source || ''} disabled={!isDraft}
                    onChange={e => updateField(selectedField.id, { data_source: e.target.value || undefined })}
                    className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none disabled:opacity-60">
                    <option value="">Nenhum</option>
                    {capabilities.map((c: any) => (
                      <option key={c.key || c.capability_key} value={c.key || c.capability_key}>
                        {c.display_name || c.key || c.capability_key}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Options editor for select/radio */}
                {(selectedField.type === 'select' || selectedField.type === 'radio') && (
                  <div>
                    <label className="text-xs text-muted uppercase block mb-1">Opções</label>
                    <div className="space-y-1.5">
                      {selectedField.options.map((opt, i) => (
                        <div key={i} className="flex gap-1.5">
                          <input value={opt} disabled={!isDraft}
                            onChange={e => {
                              const next = [...selectedField.options];
                              next[i] = e.target.value;
                              updateField(selectedField.id, { options: next });
                            }}
                            className="flex-1 rounded px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-1 focus:ring-accent/60 disabled:opacity-60" />
                          {isDraft && (
                            <button onClick={() => updateField(selectedField.id, { options: selectedField.options.filter((_, j) => j !== i) })}
                              className="text-rose-400 hover:text-rose-300"><X size={12} /></button>
                          )}
                        </div>
                      ))}
                      {isDraft && (
                        <button onClick={() => updateField(selectedField.id, { options: [...selectedField.options, `Opção ${selectedField.options.length + 1}`] })}
                          className="text-xs text-accent-light hover:text-white flex items-center gap-1">
                          <Plus size={10} /> Adicionar opção
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8">
                <Settings size={32} className="mx-auto mb-3 text-slate-600" />
                <p className="text-sm text-muted">Selecione um campo para editar</p>
                <p className="text-xs text-muted mt-1">Selecione um campo para editar suas configurações</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ClipboardListIcon({ className, size }: { className?: string; size?: number }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width={size || 24} height={size || 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg>;
}
