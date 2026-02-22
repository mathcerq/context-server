'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import {
  fetchUIComponent, fetchUIComponentVersion, updateUIComponentVersion,
  fetchUIComponentActions, addUIComponentAction, deleteUIComponentAction,
  fetchUIComponentBindings, addUIComponentBinding, deleteUIComponentBinding,
  autoSaveUIComponentDraft, fetchCapabilityCatalog, resolveUIComponent,
  simulateUIComponent,
} from '@/lib/api';
import { UIPreviewRenderer } from '@/components/ui-preview-renderer';

const API_PROXY = '/api/proxy';
const SECTION_TYPES = ['HEADER', 'TABLE', 'KPI', 'FORM', 'DETAIL', 'ACTION_BAR', 'CUSTOM'];
const TABS = ['Identity', 'Schema', 'Layout', 'Actions', 'Bindings', 'Simulate'] as const;
type Tab = typeof TABS[number];

export default function UIComponentEditorPage({ params }: { params: { componentId: string } }) {
  const searchParams = useSearchParams();
  const versionId = searchParams.get('versionId') || '';
  const { componentId } = params;

  const compQuery = useQuery({ queryKey: ['uiCompEditor', componentId], queryFn: () => fetchUIComponent(componentId) });
  const verQuery = useQuery({ queryKey: ['uiCompVersion', componentId, versionId], queryFn: () => fetchUIComponentVersion(componentId, versionId), enabled: !!versionId });
  const actionsQuery = useQuery({ queryKey: ['uiCompActions', componentId, versionId], queryFn: () => fetchUIComponentActions(componentId, versionId), enabled: !!versionId });
  const bindingsQuery = useQuery({ queryKey: ['uiCompBindings', componentId, versionId], queryFn: () => fetchUIComponentBindings(componentId, versionId), enabled: !!versionId });

  const [activeTab, setActiveTab] = useState<Tab>('Identity');
  const [schemaText, setSchemaText] = useState('{}');
  const [contractSections, setContractSections] = useState<any[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [capabilities, setCapabilities] = useState<any[]>([]);

  // Action form
  const [showAddAction, setShowAddAction] = useState(false);
  const [actionForm, setActionForm] = useState({ actionKey: '', label: '', capabilityKey: '', confirmationRequired: false, style: 'primary' });
  const [addingAction, setAddingAction] = useState(false);

  // Binding form
  const [showAddBinding, setShowAddBinding] = useState(false);
  const [bindingForm, setBindingForm] = useState({ tenantId: '', domainCode: '', productKey: '', journeyCode: '', stageCode: '', capabilityCode: '', priority: '0' });
  const [addingBinding, setAddingBinding] = useState(false);

  // Resolve test
  const [resolveParams, setResolveParams] = useState({ tenant_id: '', domain_code: '', product_key: '', journey_code: '', stage_code: '', capability_code: '' });
  const [resolveResult, setResolveResult] = useState<any>(null);
  const [resolving, setResolving] = useState(false);

  // Simulate tab
  const [simLlmKey, setSimLlmKey] = useState('');
  const [simContext, setSimContext] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<{ mock_data: any; schema: any; contract: any } | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [llmResources, setLlmResources] = useState<any[]>([]);

  // Section editor
  const [showAddSection, setShowAddSection] = useState(false);
  const [sectionForm, setSectionForm] = useState({ type: 'DETAIL', title: '' });

  useEffect(() => {
    fetchCapabilityCatalog().then(d => setCapabilities(d.items || [])).catch(() => {});
    fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`)
      .then(r => r.json())
      .then(d => setLlmResources(d.items || []))
      .catch(() => {});
  }, []);

  // Sync version data to local state
  useEffect(() => {
    if (verQuery.data) {
      const v = verQuery.data;
      setSchemaText(JSON.stringify(v.schema_json || {}, null, 2));
      setContractSections(v.ui_contract_json?.sections || []);
      setNotes(v.notes || '');
    }
  }, [verQuery.data]);

  const isDraft = verQuery.data?.status === 'DRAFT';
  const component = compQuery.data?.component;
  const version = verQuery.data;

  // Auto-save draft every 30s
  const autoSaveTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!isDraft || !versionId) return;
    autoSaveTimer.current = setInterval(() => {
      try {
        const schema = JSON.parse(schemaText);
        autoSaveUIComponentDraft(componentId, versionId, { schemaJson: schema, uiContractJson: { sections: contractSections }, notes }).catch(() => {});
      } catch { /* invalid JSON, skip */ }
    }, 30000);
    return () => { if (autoSaveTimer.current) clearInterval(autoSaveTimer.current); };
  }, [isDraft, versionId, schemaText, contractSections, notes, componentId]);

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const schemaJson = JSON.parse(schemaText);
      const uiContractJson = { sections: contractSections };
      await updateUIComponentVersion(componentId, versionId, { schemaJson, uiContractJson, notes });
      verQuery.refetch();
      setSaveMsg({ ok: true, text: 'Saved!' });
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAction = async () => {
    if (!actionForm.actionKey || !actionForm.label || !actionForm.capabilityKey) return;
    setAddingAction(true);
    try {
      await addUIComponentAction(componentId, versionId, actionForm);
      actionsQuery.refetch();
      setShowAddAction(false);
      setActionForm({ actionKey: '', label: '', capabilityKey: '', confirmationRequired: false, style: 'primary' });
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAddingAction(false);
    }
  };

  const handleDeleteAction = async (actionId: string) => {
    try {
      await deleteUIComponentAction(componentId, versionId, actionId);
      actionsQuery.refetch();
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    }
  };

  const handleAddBinding = async () => {
    setAddingBinding(true);
    try {
      await addUIComponentBinding(componentId, versionId, {
        ...bindingForm,
        tenantId: bindingForm.tenantId || undefined,
        domainCode: bindingForm.domainCode || undefined,
        productKey: bindingForm.productKey || undefined,
        journeyCode: bindingForm.journeyCode || undefined,
        stageCode: bindingForm.stageCode || undefined,
        capabilityCode: bindingForm.capabilityCode || undefined,
        priority: Number(bindingForm.priority) || 0,
      });
      bindingsQuery.refetch();
      setShowAddBinding(false);
      setBindingForm({ tenantId: '', domainCode: '', productKey: '', journeyCode: '', stageCode: '', capabilityCode: '', priority: '0' });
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
    } catch (err) {
      setSaveMsg({ ok: false, text: (err as Error).message });
    }
  };

  const handleResolve = async () => {
    setResolving(true);
    setResolveResult(null);
    try {
      const result = await resolveUIComponent(resolveParams);
      setResolveResult(result);
    } catch (err) {
      setResolveResult({ error: (err as Error).message });
    } finally {
      setResolving(false);
    }
  };

  const handleSimulate = async () => {
    setSimulating(true);
    setSimError(null);
    setSimResult(null);
    try {
      const schemaJson = JSON.parse(schemaText);
      const contractJson = { sections: contractSections };
      const result = await simulateUIComponent({
        schema_json: schemaJson,
        contract_json: contractJson,
        llm_resource_key: simLlmKey,
        context: simContext || undefined,
      });
      setSimResult(result);
    } catch (err) {
      setSimError((err as Error).message);
    } finally {
      setSimulating(false);
    }
  };

  const handleAddSection = () => {
    if (!sectionForm.title) return;
    setContractSections(prev => [...prev, { type: sectionForm.type, title: sectionForm.title, fields: [], config: {} }]);
    setShowAddSection(false);
    setSectionForm({ type: 'DETAIL', title: '' });
  };

  const handleRemoveSection = (idx: number) => {
    setContractSections(prev => prev.filter((_, i) => i !== idx));
  };

  const handleToggleSectionField = (sectionIdx: number, fieldKey: string) => {
    setContractSections(prev => prev.map((s, i) => {
      if (i !== sectionIdx) return s;
      const fields = s.fields || [];
      const exists = fields.some((f: any) => (typeof f === 'string' ? f : f.key) === fieldKey);
      return { ...s, fields: exists ? fields.filter((f: any) => (typeof f === 'string' ? f : f.key) !== fieldKey) : [...fields, fieldKey] };
    }));
  };

  // Extract schema fields
  let schemaFields: string[] = [];
  try {
    const parsed = JSON.parse(schemaText);
    schemaFields = Object.keys(parsed.properties || {});
  } catch { /* invalid JSON */ }

  if (compQuery.isLoading || verQuery.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading editor...</div>;
  if (!component || !version) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Component or version not found.</div>;

  const actions = actionsQuery.data?.items || [];
  const bindings = bindingsQuery.data?.items || [];

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/studio/ui-components/${componentId}`} className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; {component.name}</Link>
          <span className="font-mono text-sm text-muted">v{version.version}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            version.status === 'DRAFT' ? 'bg-amber-500/20 text-amber-300' :
            version.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300' :
            'bg-slate-500/20 text-slate-400'
          }`}>{version.status}</span>
          {!isDraft && <span className="text-xs text-muted italic">(read-only)</span>}
        </div>
        {isDraft && (
          <button onClick={handleSave} disabled={saving}
            className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            {saving ? 'Saving...' : 'Save'}
          </button>
        )}
      </div>

      {saveMsg && (
        <div className={`rounded-lg px-3 py-2 text-xs ${saveMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
          {saveMsg.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border pb-0">
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors rounded-t-lg ${
              activeTab === tab ? 'bg-surface-raised text-foreground border border-border border-b-transparent' : 'text-muted hover:text-slate-200'
            }`}>
            {tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="card p-5 min-h-[400px]">

        {/* ── Tab: Identity ── */}
        {activeTab === 'Identity' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div><span className="text-muted text-xs uppercase">Code</span><p className="font-mono mt-1">{component.component_code}</p></div>
              <div><span className="text-muted text-xs uppercase">Category</span><p className="mt-1">{component.category}</p></div>
              <div><span className="text-muted text-xs uppercase">Domain</span><p className="mt-1">{component.domain}</p></div>
              <div><span className="text-muted text-xs uppercase">Owner</span><p className="mt-1">{component.owner_team}</p></div>
              <div><span className="text-muted text-xs uppercase">Version</span><p className="mt-1">v{version.version} ({version.status})</p></div>
              <div><span className="text-muted text-xs uppercase">Created</span><p className="mt-1">{new Date(version.created_at).toLocaleDateString('pt-BR')}</p></div>
            </div>
            <div>
              <label className="text-xs text-muted uppercase block mb-1">Notes</label>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} disabled={!isDraft} rows={3}
                className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 disabled:opacity-60" />
            </div>
          </div>
        )}

        {/* ── Tab: Schema ── */}
        {activeTab === 'Schema' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">JSON Schema</h4>
              {schemaFields.length > 0 && (
                <span className="text-xs text-muted">{schemaFields.length} field{schemaFields.length !== 1 ? 's' : ''} defined</span>
              )}
            </div>
            <textarea value={schemaText} onChange={e => setSchemaText(e.target.value)} disabled={!isDraft}
              rows={16} spellCheck={false}
              className="w-full rounded-md px-3 py-2 bg-surface-hover text-xs font-mono border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 disabled:opacity-60" />
            {schemaFields.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted uppercase mb-2">Extracted Fields</h4>
                <div className="flex flex-wrap gap-2">
                  {schemaFields.map(f => {
                    let parsed: any = {};
                    try { parsed = JSON.parse(schemaText); } catch {}
                    const type = parsed.properties?.[f]?.type || '?';
                    const required = (parsed.required || []).includes(f);
                    return (
                      <span key={f} className="text-xs px-2 py-1 rounded-md bg-surface-hover border border-slate-600/30">
                        <span className="font-mono">{f}</span>
                        <span className="text-muted ml-1">({type})</span>
                        {required && <span className="text-rose-400 ml-1">*</span>}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Layout ── */}
        {activeTab === 'Layout' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">UI Contract — Sections</h4>
              {isDraft && (
                <button onClick={() => setShowAddSection(true)} className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
                  + Add Section
                </button>
              )}
            </div>

            {contractSections.length === 0 ? (
              <p className="text-muted text-sm">No sections defined. Add sections to build the layout.</p>
            ) : (
              <div className="space-y-3">
                {contractSections.map((section, idx) => (
                  <div key={idx} className="rounded-xl border border-border p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300">{section.type}</span>
                        <span className="font-medium text-sm">{section.title}</span>
                        <span className="text-xs text-muted">({(section.fields || []).length} fields)</span>
                      </div>
                      {isDraft && (
                        <button onClick={() => handleRemoveSection(idx)} className="text-rose-400 text-xs hover:text-rose-300">Remove</button>
                      )}
                    </div>
                    {schemaFields.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {schemaFields.map(field => {
                          const selected = (section.fields || []).some((f: any) => (typeof f === 'string' ? f : f.key) === field);
                          return (
                            <button key={field} onClick={() => isDraft && handleToggleSectionField(idx, field)} disabled={!isDraft}
                              className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                                selected ? 'bg-accent/20 border-accent/40 text-accent-light' : 'bg-surface-hover border-slate-600/30 text-muted hover:border-slate-500'
                              } disabled:cursor-default`}>
                              {field}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {schemaFields.length === 0 && (
                      <p className="text-xs text-muted">Define schema fields first to map them here.</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Add Section Modal */}
            {showAddSection && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAddSection(false)}>
                <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
                  <h2 className="text-lg font-semibold text-slate-100">Add Section</h2>
                  <div>
                    <label className="text-xs text-muted block mb-1">Type</label>
                    <select value={sectionForm.type} onChange={e => setSectionForm(f => ({ ...f, type: e.target.value }))}
                      className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none">
                      {SECTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-muted block mb-1">Title *</label>
                    <input value={sectionForm.title} onChange={e => setSectionForm(f => ({ ...f, title: e.target.value }))}
                      className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setShowAddSection(false)} className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm">Cancel</button>
                    <button onClick={handleAddSection} disabled={!sectionForm.title}
                      className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40">Add</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Actions ── */}
        {activeTab === 'Actions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Actions ({actions.length})</h4>
              {isDraft && (
                <button onClick={() => setShowAddAction(true)} className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
                  + Add Action
                </button>
              )}
            </div>

            {actions.length === 0 ? (
              <p className="text-muted text-sm">No actions defined.</p>
            ) : (
              <div className="space-y-2">
                {actions.map((a: any) => (
                  <div key={a.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs">{a.action_key}</span>
                      <span className="font-medium text-sm">{a.label}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-accent/20 text-accent-light">{a.capability_key}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        a.style === 'danger' ? 'bg-rose-500/20 text-rose-300' :
                        a.style === 'secondary' ? 'bg-slate-500/20 text-slate-400' :
                        'bg-emerald-500/20 text-emerald-300'
                      }`}>{a.style}</span>
                      {a.confirmation_required && <span className="text-xs text-amber-300">confirm</span>}
                    </div>
                    {isDraft && (
                      <button onClick={() => handleDeleteAction(a.id)} className="text-rose-400 text-xs hover:text-rose-300">Delete</button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Add Action Modal */}
            {showAddAction && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAddAction(false)}>
                <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
                  <h2 className="text-lg font-semibold text-slate-100">Add Action</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted block mb-1">Action Key *</label>
                      <input value={actionForm.actionKey} onChange={e => setActionForm(f => ({ ...f, actionKey: e.target.value }))}
                        placeholder="e.g. generate-invoice"
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                    </div>
                    <div>
                      <label className="text-xs text-muted block mb-1">Label *</label>
                      <input value={actionForm.label} onChange={e => setActionForm(f => ({ ...f, label: e.target.value }))}
                        placeholder="e.g. Generate Invoice"
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                    </div>
                    <div className="col-span-2">
                      <label className="text-xs text-muted block mb-1">Capability Key *</label>
                      <input list="cap-list" value={actionForm.capabilityKey} onChange={e => setActionForm(f => ({ ...f, capabilityKey: e.target.value }))}
                        placeholder="Search capability..."
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                      <datalist id="cap-list">
                        {capabilities.map((c: any) => <option key={c.capability_key} value={c.capability_key}>{c.display_name}</option>)}
                      </datalist>
                    </div>
                    <div>
                      <label className="text-xs text-muted block mb-1">Style</label>
                      <select value={actionForm.style} onChange={e => setActionForm(f => ({ ...f, style: e.target.value }))}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none">
                        <option value="primary">Primary</option>
                        <option value="secondary">Secondary</option>
                        <option value="danger">Danger</option>
                      </select>
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={actionForm.confirmationRequired} onChange={e => setActionForm(f => ({ ...f, confirmationRequired: e.target.checked }))} />
                        Confirmation Required
                      </label>
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setShowAddAction(false)} className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm">Cancel</button>
                    <button onClick={handleAddAction} disabled={addingAction || !actionForm.actionKey || !actionForm.label || !actionForm.capabilityKey}
                      className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40">
                      {addingAction ? 'Adding...' : 'Add'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Bindings ── */}
        {activeTab === 'Bindings' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Bindings ({bindings.length})</h4>
              <button onClick={() => setShowAddBinding(true)} className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
                + Add Binding
              </button>
            </div>

            {bindings.length === 0 ? (
              <p className="text-muted text-sm">No bindings defined. Add bindings so the resolver can find this component.</p>
            ) : (
              <div className="space-y-2">
                {bindings.map((b: any) => (
                  <div key={b.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      {b.tenant_id && <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">tenant:{b.tenant_id}</span>}
                      {b.domain_code && <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300">domain:{b.domain_code}</span>}
                      {b.product_key && <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">product:{b.product_key}</span>}
                      {b.journey_code && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">journey:{b.journey_code}</span>}
                      {b.stage_code && <span className="text-xs px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">stage:{b.stage_code}</span>}
                      {b.capability_code && <span className="text-xs px-2 py-0.5 rounded-full bg-accent/20 text-accent-light">cap:{b.capability_code}</span>}
                      {!b.tenant_id && !b.domain_code && !b.product_key && !b.journey_code && !b.stage_code && !b.capability_code && (
                        <span className="text-xs text-muted italic">Global wildcard (matches everything)</span>
                      )}
                      <span className="text-xs text-muted">priority:{b.priority}</span>
                    </div>
                    <button onClick={() => handleDeleteBinding(b.id)} className="text-rose-400 text-xs hover:text-rose-300">Delete</button>
                  </div>
                ))}
              </div>
            )}

            {/* Test Resolve */}
            <div className="border-t border-border pt-4 mt-4">
              <h4 className="text-sm font-semibold mb-3">Test Resolve</h4>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(resolveParams).map(([key, val]) => (
                  <div key={key}>
                    <label className="text-xs text-muted block mb-1">{key}</label>
                    <input value={val} onChange={e => setResolveParams(p => ({ ...p, [key]: e.target.value }))}
                      className="w-full rounded-md px-2 py-1.5 bg-surface-hover text-xs border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                  </div>
                ))}
              </div>
              <button onClick={handleResolve} disabled={resolving}
                className="mt-2 px-4 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-cyan-500 transition-colors">
                {resolving ? 'Resolving...' : 'Resolve'}
              </button>
              {resolveResult && (
                <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                  {JSON.stringify(resolveResult, null, 2)}
                </pre>
              )}
            </div>

            {/* Add Binding Modal */}
            {showAddBinding && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAddBinding(false)}>
                <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
                  <h2 className="text-lg font-semibold text-slate-100">Add Binding</h2>
                  <p className="text-xs text-muted">Leave fields empty for wildcard matching. More specific bindings score higher.</p>
                  <div className="grid grid-cols-2 gap-3">
                    {(['tenantId', 'domainCode', 'productKey', 'journeyCode', 'stageCode', 'capabilityCode'] as const).map(field => (
                      <div key={field}>
                        <label className="text-xs text-muted block mb-1">{field.replace(/([A-Z])/g, ' $1').trim()}</label>
                        <input value={bindingForm[field]} onChange={e => setBindingForm(f => ({ ...f, [field]: e.target.value }))}
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                      </div>
                    ))}
                    <div>
                      <label className="text-xs text-muted block mb-1">Priority</label>
                      <input type="number" value={bindingForm.priority} onChange={e => setBindingForm(f => ({ ...f, priority: e.target.value }))}
                        className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setShowAddBinding(false)} className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm">Cancel</button>
                    <button onClick={handleAddBinding} disabled={addingBinding}
                      className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40">
                      {addingBinding ? 'Adding...' : 'Add'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Simulate ── */}
        {activeTab === 'Simulate' && (
          <div className="space-y-4">
            <h4 className="text-sm font-semibold">LLM Simulator</h4>
            <p className="text-xs text-muted">Generate realistic mock data using an LLM and preview how the component renders.</p>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="text-xs text-muted uppercase block mb-1">LLM Resource *</label>
                <select value={simLlmKey} onChange={e => setSimLlmKey(e.target.value)}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60">
                  <option value="">Select LLM resource...</option>
                  {llmResources.map((r: any) => (
                    <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>
                      {r.name || r.display_name || r.resourceKey || r.resource_key}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted uppercase block mb-1">Context / Description</label>
                <textarea value={simContext} onChange={e => setSimContext(e.target.value)} rows={2}
                  placeholder="e.g. Simulate a billing dashboard for a telecom customer with overdue invoices"
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-sm border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
            </div>

            <button onClick={handleSimulate} disabled={simulating || !simLlmKey || schemaFields.length === 0}
              className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
              {simulating ? 'Generating...' : 'Generate Mock Data'}
            </button>

            {schemaFields.length === 0 && (
              <p className="text-xs text-amber-300">Define a valid JSON Schema in the Schema tab first.</p>
            )}

            {simError && (
              <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{simError}</div>
            )}

            {simResult && (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-muted uppercase mb-2">Preview</h4>
                  <UIPreviewRenderer
                    component={component.component_code}
                    version={version.version}
                    schema={simResult.schema}
                    contract={simResult.contract}
                    data={simResult.mock_data}
                    actions={actions.map((a: any) => ({ label: a.label, style: a.style, requires_confirmation: a.confirmation_required }))}
                  />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-muted uppercase mb-2">Raw Mock Data</h4>
                  <pre className="p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-64 border border-slate-600/30">
                    {JSON.stringify(simResult.mock_data, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
