'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponent, fetchUIComponentVersion, createUIComponentVersion, publishUIComponentVersion, deprecateUIComponentVersion, deleteUIComponent, updateUIComponent, simulateUIComponent, generateUIComponent, updateUIComponentVersion, addUIComponentAction, addUIComponentBinding, fetchMcpApps, fetchComponentAppLinks, linkComponentApp, unlinkComponentApp, fetchCapabilityOutputSchema } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { UIPreviewRenderer } from '@/components/ui-preview-renderer';

const API_PROXY = '/api/proxy';

export default function UIComponentDetailPage({ params }: { params: { componentId: string } }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ['uiComponentDetail', params.componentId], queryFn: () => fetchUIComponent(params.componentId) });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Edit component state
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', category: '', domain: '', owner_team: '', description: '', capability_key: '' });
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [linkedApps, setLinkedApps] = useState<any[]>([]);
  const [allApps, setAllApps] = useState<any[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkingAppId, setLinkingAppId] = useState('');

  // Test with real capability data
  const [testVersionId, setTestVersionId] = useState<string | null>(null);
  const [testCapSchema, setTestCapSchema] = useState<any>(null);
  const [testInputs, setTestInputs] = useState<Record<string, string>>({});
  const [testExecuting, setTestExecuting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [testPreviewData, setTestPreviewData] = useState<{ schema: any; contract: any; data: any } | null>(null);

  useEffect(() => {
    fetch(`${API_PROXY}/registry/capabilities?page=1&pageSize=100`)
      .then(r => r.json())
      .then(d => setCapabilities(d.items || []))
      .catch(() => {});
  }, []);

  const loadLinkedApps = async () => {
    setAppsLoading(true);
    try {
      const data = await fetchComponentAppLinks(params.componentId);
      setLinkedApps(data.items || []);
    } catch { /* ignore */ }
    finally { setAppsLoading(false); }
  };

  useEffect(() => {
    if (!query.data?.component) return;
    loadLinkedApps();
    fetchMcpApps()
      .then((data: any) => setAllApps(data.items || data || []))
      .catch(() => {});
  }, [query.data?.component]);

  const handleLinkApp = async () => {
    if (!linkingAppId) return;
    setActionLoading('link');
    try {
      await linkComponentApp(params.componentId, linkingAppId);
      await loadLinkedApps();
      setShowLinkModal(false);
      setLinkingAppId('');
      setActionMsg({ ok: true, text: 'App vinculado com sucesso.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally { setActionLoading(null); }
  };

  const handleUnlinkApp = async (appId: string) => {
    setActionLoading(`unlink-${appId}`);
    try {
      await unlinkComponentApp(params.componentId, appId);
      await loadLinkedApps();
      setActionMsg({ ok: true, text: 'App desvinculado.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally { setActionLoading(null); }
  };

  const startEdit = () => {
    const c = query.data?.component;
    if (!c) return;
    setEditForm({ name: c.name || '', category: c.category || '', domain: c.domain || '', owner_team: c.owner_team || '', description: c.description || '', capability_key: c.capability_key || '' });
    setEditing(true);
    setActionMsg(null);
  };

  const handleSaveEdit = async () => {
    setActionLoading('edit');
    setActionMsg(null);
    try {
      await updateUIComponent(params.componentId, editForm);
      query.refetch();
      setEditing(false);
      setActionMsg({ ok: true, text: 'Component updated.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  // Preview state
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{ schema: any; contract: any; mock_data: any } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [selectedLlm, setSelectedLlm] = useState('');

  // AI Generate Wizard state
  type WizardStep = 'config' | 'sections' | 'interactions' | 'generating' | 'preview';
  interface WizardSection {
    type: string; title: string; chartType?: string; dataKey?: string; xKey?: string; yKey?: string;
    choiceType?: string; optionsKey?: string; valueKey?: string; fields?: string[];
  }
  const [genTargetVersionId, setGenTargetVersionId] = useState<string | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingGenerated, setSavingGenerated] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<WizardStep>('config');
  const [selectedGenLlm, setSelectedGenLlm] = useState('');
  const [generatedData, setGeneratedData] = useState<{ schema_json: any; ui_contract_json: any; actions: any[]; bindings: any[] } | null>(null);
  const [capabilitySchema, setCapabilitySchema] = useState<{ outputSchema: any; inputSchema: any } | null>(null);
  const [capSchemaLoading, setCapSchemaLoading] = useState(false);
  const [wizardSections, setWizardSections] = useState<WizardSection[]>([]);
  const [wizardGenActions, setWizardGenActions] = useState(true);
  const [wizardGenBindings, setWizardGenBindings] = useState(true);
  const [addingSectionType, setAddingSectionType] = useState('');
  const [addingSectionTitle, setAddingSectionTitle] = useState('');
  const [addingSectionConfig, setAddingSectionConfig] = useState<Partial<WizardSection>>({});

  const handleCreateVersion = async () => {
    setActionLoading('create');
    setActionMsg(null);
    try {
      await createUIComponentVersion(params.componentId);
      query.refetch();
      setActionMsg({ ok: true, text: 'New DRAFT version created.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handlePublish = async (versionId: string) => {
    setActionLoading(`publish-${versionId}`);
    setActionMsg(null);
    try {
      await publishUIComponentVersion(params.componentId, versionId);
      query.refetch();
      setActionMsg({ ok: true, text: 'Version published!' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeprecate = async (versionId: string) => {
    setActionLoading(`deprecate-${versionId}`);
    setActionMsg(null);
    try {
      await deprecateUIComponentVersion(params.componentId, versionId);
      query.refetch();
      setActionMsg({ ok: true, text: 'Version deprecated.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    setActionLoading('delete');
    setActionMsg(null);
    try {
      await deleteUIComponent(params.componentId);
      router.push('/studio/ui-components');
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
      setShowDeleteConfirm(false);
    } finally {
      setActionLoading(null);
    }
  };

  const openPreview = async (versionId: string) => {
    setPreviewVersionId(versionId);
    setPreviewData(null);
    setPreviewError(null);
    setPreviewLoading(true);

    // Load LLM resources if not loaded
    if (llmResources.length === 0) {
      try {
        const res = await fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`);
        const d = await res.json();
        const items = d.items || [];
        setLlmResources(items);
        if (items.length > 0) setSelectedLlm(items[0].resourceKey || items[0].resource_key || '');
      } catch { /* ignore */ }
    }

    // Fetch version data
    try {
      const vData = await fetchUIComponentVersion(params.componentId, versionId);
      const schema = vData.schema_json || {};
      const contract = vData.ui_contract_json || { sections: [] };
      const fields = Object.keys(schema.properties || {});

      if (fields.length === 0) {
        setPreviewError('Nenhum campo definido no Schema. Abra o Editor e defina campos primeiro.');
        setPreviewLoading(false);
        return;
      }

      // Try to simulate with first LLM
      const llmKey = selectedLlm || llmResources[0]?.resourceKey || llmResources[0]?.resource_key;
      if (llmKey) {
        try {
          const result = await simulateUIComponent({
            schema_json: schema,
            contract_json: contract,
            llm_resource_key: llmKey,
            context: `Preview do componente ${query.data?.component?.name || ''}`,
          });
          setPreviewData(result);
        } catch {
          // LLM failed, generate basic mock data from schema
          const mockData: Record<string, any> = {};
          for (const [key, def] of Object.entries(schema.properties || {} as Record<string, any>)) {
            const d = def as any;
            if (d.type === 'string') mockData[key] = `Exemplo de ${key}`;
            else if (d.type === 'number' || d.type === 'integer') mockData[key] = 42;
            else if (d.type === 'boolean') mockData[key] = true;
            else if (d.type === 'array') mockData[key] = [];
            else mockData[key] = null;
          }
          setPreviewData({ schema, contract, mock_data: mockData });
        }
      } else {
        // No LLM, generate basic mock data
        const mockData: Record<string, any> = {};
        for (const [key, def] of Object.entries(schema.properties || {} as Record<string, any>)) {
          const d = def as any;
          if (d.type === 'string') mockData[key] = `Exemplo de ${key}`;
          else if (d.type === 'number' || d.type === 'integer') mockData[key] = 42;
          else if (d.type === 'boolean') mockData[key] = true;
          else if (d.type === 'array') mockData[key] = [];
          else mockData[key] = null;
        }
        setPreviewData({ schema, contract, mock_data: mockData });
      }
    } catch (err) {
      setPreviewError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  // ── Test with real capability data ──
  const openTest = async (versionId: string) => {
    setTestVersionId(versionId);
    setTestResult(null);
    setTestPreviewData(null);
    setTestInputs({});
    setTestCapSchema(null);

    try {
      const schemas = await fetchCapabilityOutputSchema(component.capability_key);
      setTestCapSchema(schemas.inputSchema);
      const fields: Record<string, string> = {};
      if (schemas.inputSchema?.properties) {
        for (const key of Object.keys(schemas.inputSchema.properties)) fields[key] = '';
      }
      setTestInputs(fields);
    } catch {
      setTestCapSchema(null);
    }
  };

  const executeTest = async () => {
    if (!testVersionId) return;
    setTestExecuting(true);
    setTestResult(null);
    setTestPreviewData(null);

    try {
      const inputJson: Record<string, any> = {};
      for (const [k, v] of Object.entries(testInputs)) {
        if (v.trim()) inputJson[k] = v.trim();
      }

      const res = await fetch(`${API_PROXY}/registry/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        body: JSON.stringify({
          capability_key: component.capability_key,
          invocation_source: 'ui_test_console',
          input_json: inputJson,
          requested_by: 'eng-portal',
        }),
      });
      const data = await res.json();
      setTestResult(data);

      if (data.status === 'SUCCEEDED' && data.output_json) {
        const vData = await fetchUIComponentVersion(params.componentId, testVersionId);
        setTestPreviewData({
          schema: vData.schema_json || {},
          contract: vData.ui_contract_json || { sections: [] },
          data: data.output_json,
        });
      }
    } catch (err: any) {
      setTestResult({ status: 'ERROR', error_message: err.message });
    } finally {
      setTestExecuting(false);
    }
  };

  // ── AI Generate handlers ──
  const loadLlmResources = async () => {
    if (llmResources.length > 0) return;
    try {
      const res = await fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`);
      const d = await res.json();
      const items = d.items || [];
      setLlmResources(items);
      const first = items[0]?.resourceKey || items[0]?.resource_key || '';
      if (first) { setSelectedLlm(first); setSelectedGenLlm(first); }
    } catch { /* ignore */ }
  };

  const openGenerateModal = async (versionId: string) => {
    setGenTargetVersionId(versionId);
    setShowGenerate(true);
    setGenerating(false);
    setGenError(null);
    setWizardStep('config');
    setGeneratedData(null);
    setWizardSections([]);
    setWizardGenActions(true);
    setWizardGenBindings(true);
    setAddingSectionType('');
    setAddingSectionTitle('');
    setAddingSectionConfig({});
    loadLlmResources();

    // Load capability output schema
    const capKey = query.data?.component?.capability_key;
    if (capKey && !capabilitySchema) {
      setCapSchemaLoading(true);
      try {
        const schema = await fetchCapabilityOutputSchema(capKey);
        setCapabilitySchema(schema);
      } catch { /* ignore */ }
      finally { setCapSchemaLoading(false); }
    }
  };

  // Helper: extract fields from schema organized by type
  const getSchemaFields = (schema: any) => {
    if (!schema?.properties) return { simple: [] as string[], arrays: [] as string[], objects: [] as string[] };
    const simple: string[] = [];
    const arrays: string[] = [];
    const objects: string[] = [];
    for (const [key, def] of Object.entries(schema.properties as Record<string, any>)) {
      if (def.type === 'array') arrays.push(key);
      else if (def.type === 'object') objects.push(key);
      else simple.push(key);
    }
    return { simple, arrays, objects };
  };

  // Helper: get sub-fields from an array item schema
  const getArrayItemFields = (schema: any, arrayKey: string): string[] => {
    const prop = schema?.properties?.[arrayKey];
    if (!prop?.items?.properties) return [];
    return Object.keys(prop.items.properties);
  };

  const handleAddWizardSection = () => {
    if (!addingSectionType || !addingSectionTitle) return;
    const section: WizardSection = { type: addingSectionType, title: addingSectionTitle };
    if (addingSectionType === 'CHART') {
      section.chartType = addingSectionConfig.chartType || 'bar';
      section.dataKey = addingSectionConfig.dataKey;
      section.xKey = addingSectionConfig.xKey;
      section.yKey = addingSectionConfig.yKey;
    } else if (addingSectionType === 'CHOICE') {
      section.choiceType = addingSectionConfig.choiceType || 'radio';
      section.optionsKey = addingSectionConfig.optionsKey;
      section.valueKey = addingSectionConfig.valueKey;
    } else if (addingSectionType === 'CONFIRMATION') {
      section.valueKey = addingSectionConfig.valueKey;
    } else {
      section.fields = addingSectionConfig.fields || [];
    }
    setWizardSections(prev => [...prev, section]);
    setAddingSectionType('');
    setAddingSectionTitle('');
    setAddingSectionConfig({});
  };

  const handleRemoveWizardSection = (index: number) => {
    setWizardSections(prev => prev.filter((_, i) => i !== index));
  };

  const handleMoveSection = (index: number, dir: -1 | 1) => {
    setWizardSections(prev => {
      const arr = [...prev];
      const newIdx = index + dir;
      if (newIdx < 0 || newIdx >= arr.length) return arr;
      [arr[index], arr[newIdx]] = [arr[newIdx], arr[index]];
      return arr;
    });
  };

  const handleGenerate = async () => {
    if (!selectedGenLlm) return;
    setWizardStep('generating');
    setGenerating(true);
    setGenError(null);
    try {
      const wizardConfig = wizardSections.length > 0 ? {
        sections: wizardSections,
        generateActions: wizardGenActions,
        generateBindings: wizardGenBindings,
      } : undefined;
      const result = await generateUIComponent({
        componentId: params.componentId,
        llmResourceKey: selectedGenLlm,
        wizardConfig,
      });
      setGeneratedData(result);
      setWizardStep('preview');
    } catch (err) {
      setGenError((err as Error).message);
      setWizardStep('interactions');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveGenerated = async () => {
    if (!generatedData || !genTargetVersionId) return;
    setSavingGenerated(true);
    setGenError(null);
    try {
      await updateUIComponentVersion(params.componentId, genTargetVersionId, {
        schemaJson: generatedData.schema_json,
        uiContractJson: generatedData.ui_contract_json,
        notes: 'Generated by AI',
      });
      for (const action of generatedData.actions) {
        try {
          await addUIComponentAction(params.componentId, genTargetVersionId, {
            actionKey: action.actionKey, label: action.label,
            capabilityKey: action.capabilityKey || query.data?.component?.capability_key || '',
            style: action.style || 'primary', confirmationRequired: action.confirmationRequired || false,
            displayOrder: action.displayOrder || 10,
          });
        } catch { /* skip duplicate actions */ }
      }
      for (const binding of generatedData.bindings) {
        try {
          await addUIComponentBinding(params.componentId, genTargetVersionId, {
            domainCode: binding.domainCode || query.data?.component?.domain || '',
            capabilityCode: binding.capabilityCode || query.data?.component?.capability_key || '',
            priority: binding.priority || 0, productKey: binding.productKey,
          });
        } catch { /* skip duplicate bindings */ }
      }
      setShowGenerate(false);
      query.refetch();
      setActionMsg({ ok: true, text: 'Component generated by AI! Opening editor...' });
      setTimeout(() => { router.push(`/studio/ui-components/${params.componentId}/editor?versionId=${genTargetVersionId}`); }, 500);
    } catch (err) {
      setGenError((err as Error).message);
    } finally {
      setSavingGenerated(false);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading component...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load component.</div>;

  const { component, versions } = query.data!;
  const hasActive = versions.some((v: any) => v.status === 'ACTIVE');

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/studio/ui-components" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; UI Components</Link>
      </div>

      <PageHeader title={component.name} description={`${component.component_code} / ${component.category}`} />

      {/* Component info */}
      <div className="card p-5">
        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Name</label>
                <input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Category</label>
                <input value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Domain</label>
                <input value={editForm.domain} onChange={e => setEditForm(f => ({ ...f, domain: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Owner Team</label>
                <input value={editForm.owner_team} onChange={e => setEditForm(f => ({ ...f, owner_team: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Capability</label>
                <select value={editForm.capability_key} onChange={e => setEditForm(f => ({ ...f, capability_key: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
                  <option value="">Nenhuma</option>
                  {capabilities.map((c: any) => (
                    <option key={c.capability_key} value={c.capability_key}>
                      {c.capability_key} — {c.display_name || c.description?.slice(0, 60)}
                    </option>
                  ))}
                  {editForm.capability_key && !capabilities.some((c: any) => c.capability_key === editForm.capability_key) && (
                    <option value={editForm.capability_key}>{editForm.capability_key}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="text-muted text-xs uppercase tracking-wide block mb-1">Description</label>
                <input value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditing(false)}
                className="px-3 py-1.5 rounded-md bg-surface-hover text-muted text-xs hover:text-slate-100 transition-colors">Cancel</button>
              <button onClick={handleSaveEdit} disabled={actionLoading === 'edit'}
                className="px-4 py-1.5 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {actionLoading === 'edit' ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between">
            <div className="grid grid-cols-3 gap-4 text-sm flex-1">
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Code</span>
                <p className="font-mono font-medium mt-1">{component.component_code}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Category</span>
                <p className="font-medium mt-1">{component.category}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Domain</span>
                <p className="font-medium mt-1">{component.domain}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Owner</span>
                <p className="font-medium mt-1">{component.owner_team}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Capability</span>
                <p className="font-mono font-medium mt-1 text-cyan-400">{component.capability_key || '—'}</p>
              </div>
              <div>
                <span className="text-muted text-xs uppercase tracking-wide">Description</span>
                <p className="font-medium mt-1 text-muted">{component.description || '—'}</p>
              </div>
            </div>
            <button onClick={startEdit}
              className="ml-4 px-3 py-1.5 rounded-md bg-surface-hover text-slate-300 text-xs border border-border hover:text-slate-100 hover:border-accent/50 transition-colors shrink-0">
              Edit
            </button>
          </div>
        )}
      </div>

      {/* Related Apps */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide">Apps Relacionados</h3>
          <button onClick={() => { setShowLinkModal(true); setLinkingAppId(''); }}
            className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
            + Vincular App
          </button>
        </div>
        {appsLoading ? (
          <p className="text-muted text-sm">Carregando apps...</p>
        ) : linkedApps.length === 0 ? (
          <p className="text-muted text-sm">Nenhum app vinculado a este componente.</p>
        ) : (
          <div className="space-y-2">
            {linkedApps.map((app: any) => (
              <div key={app.app_id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-slate-200">{app.name}</span>
                  <StatusBadge value={app.status} />
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-hover text-muted">{app.domain}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-hover text-muted">{app.product_key}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/studio/mcp-apps/${app.app_id}`}
                    className="px-3 py-1.5 rounded-md bg-surface-hover text-slate-300 text-xs border border-border hover:text-slate-100 hover:border-accent/50 transition-colors">
                    Abrir App &rarr;
                  </Link>
                  <button onClick={() => handleUnlinkApp(app.app_id)}
                    disabled={actionLoading === `unlink-${app.app_id}`}
                    className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 disabled:opacity-40 transition-colors">
                    {actionLoading === `unlink-${app.app_id}` ? '...' : 'Remover'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Link App Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowLinkModal(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Vincular App</h2>
            <p className="text-sm text-muted">Selecione um MCP App para vincular a este componente.</p>
            <select value={linkingAppId} onChange={e => setLinkingAppId(e.target.value)}
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
              <option value="">Selecione um app...</option>
              {allApps
                .filter(a => !linkedApps.some(la => la.app_id === a.id))
                .map((a: any) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.domain || a.product_key || '—'})</option>
                ))}
            </select>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowLinkModal(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
              <button onClick={handleLinkApp} disabled={!linkingAppId || actionLoading === 'link'}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {actionLoading === 'link' ? 'Vinculando...' : 'Vincular'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback */}
      {actionMsg && (
        <div className={`rounded-lg px-4 py-2 text-sm ${actionMsg.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'}`}>
          {actionMsg.text}
        </div>
      )}

      {/* Versions */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide">Versions</h3>
          <button onClick={handleCreateVersion} disabled={actionLoading === 'create'}
            className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            {actionLoading === 'create' ? 'Creating...' : '+ New Version'}
          </button>
        </div>

        {versions.length === 0 ? (
          <p className="text-muted text-sm">No versions yet. Create the first one to start editing.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v: any) => (
              <div key={v.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold">v{v.version}</span>
                  <StatusBadge value={v.status} />
                  {v.published_at && (
                    <span className="text-muted text-[10px]">pub. {new Date(v.published_at).toLocaleDateString('pt-BR')}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {/* Preview button - always available */}
                  <button onClick={() => openPreview(v.id)}
                    className="px-3 py-1.5 rounded-md bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 transition-colors">
                    Preview
                  </button>

                  {/* Test with real capability data */}
                  {component.capability_key && (
                    <button onClick={() => openTest(v.id)}
                      className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 transition-colors">
                      Testar
                    </button>
                  )}

                  {v.status === 'DRAFT' && (
                    <>
                      {component.capability_key && (
                        <button onClick={() => openGenerateModal(v.id)}
                          className="px-3 py-1.5 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-fuchsia-500 transition-all shadow-sm">
                          Generate with AI
                        </button>
                      )}
                      <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition-colors">
                        Open Editor
                      </Link>
                      <button onClick={() => handlePublish(v.id)} disabled={actionLoading === `publish-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                        {actionLoading === `publish-${v.id}` ? '...' : 'Publish'}
                      </button>
                    </>
                  )}
                  {v.status === 'ACTIVE' && (
                    <>
                      <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors">
                        View
                      </Link>
                      <button onClick={() => handleDeprecate(v.id)} disabled={actionLoading === `deprecate-${v.id}`}
                        className="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-amber-500 transition-colors">
                        {actionLoading === `deprecate-${v.id}` ? '...' : 'Deprecate'}
                      </button>
                    </>
                  )}
                  {v.status === 'DEPRECATED' && (
                    <Link href={`/studio/ui-components/${params.componentId}/editor?versionId=${v.id}`}
                      className="px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-semibold hover:bg-slate-500 transition-colors">
                      View
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete */}
      {!hasActive && (
        <div className="flex justify-end">
          <button onClick={() => setShowDeleteConfirm(true)}
            className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 transition-colors">
            Delete Component
          </button>
        </div>
      )}

      {/* Delete Confirm */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Delete Component?</h2>
            <p className="text-sm text-muted">
              Are you sure you want to delete <strong className="text-slate-200">{component.name}</strong>? This cannot be undone.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancel</button>
              <button onClick={handleDelete} disabled={actionLoading === 'delete'}
                className="px-4 py-2 rounded-md bg-rose-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-rose-500 transition-colors">
                {actionLoading === 'delete' ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Generate Wizard Modal */}
      {showGenerate && (() => {
        const WIZARD_STEPS: { key: WizardStep; label: string }[] = [
          { key: 'config', label: 'Dados' },
          { key: 'sections', label: 'Seções' },
          { key: 'interactions', label: 'Ações' },
          { key: 'generating', label: 'Gerar' },
          { key: 'preview', label: 'Preview' },
        ];
        const stepIdx = WIZARD_STEPS.findIndex(s => s.key === wizardStep);
        const schemaFields = capabilitySchema ? getSchemaFields(capabilitySchema.outputSchema) : { simple: [], arrays: [], objects: [] };
        const allFields = [...schemaFields.simple, ...schemaFields.arrays, ...schemaFields.objects];
        const SECTION_TYPES = ['HEADER', 'KPI', 'TABLE', 'DETAIL', 'FORM', 'CHART', 'CHOICE', 'CONFIRMATION'];
        const TYPE_COLORS: Record<string, string> = {
          HEADER: 'bg-blue-500/20 text-blue-300', KPI: 'bg-emerald-500/20 text-emerald-300',
          TABLE: 'bg-violet-500/20 text-violet-300', DETAIL: 'bg-slate-500/20 text-slate-300',
          FORM: 'bg-amber-500/20 text-amber-300', CHART: 'bg-cyan-500/20 text-cyan-300',
          CHOICE: 'bg-fuchsia-500/20 text-fuchsia-300', CONFIRMATION: 'bg-rose-500/20 text-rose-300',
        };

        return (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowGenerate(false)}>
            <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              {/* Header + Stepper */}
              <div className="px-6 py-4 border-b border-border">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-semibold text-slate-100">Gerar com IA</h2>
                  <button onClick={() => setShowGenerate(false)} className="text-muted hover:text-slate-200 text-lg">&times;</button>
                </div>
                <div className="flex items-center gap-1">
                  {WIZARD_STEPS.map((s, i) => (
                    <div key={s.key} className="flex items-center gap-1 flex-1">
                      <div className={`flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-bold shrink-0 ${
                        i < stepIdx ? 'bg-emerald-500/30 text-emerald-300' :
                        i === stepIdx ? 'bg-accent/30 text-cyan-300 ring-1 ring-accent/50' :
                        'bg-surface-hover text-muted'
                      }`}>
                        {i < stepIdx ? '\u2713' : i + 1}
                      </div>
                      <span className={`text-[10px] truncate ${i === stepIdx ? 'text-cyan-300 font-medium' : 'text-muted'}`}>{s.label}</span>
                      {i < WIZARD_STEPS.length - 1 && <div className={`flex-1 h-px ${i < stepIdx ? 'bg-emerald-500/30' : 'bg-border'}`} />}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 space-y-4">
                {/* ─── Step 1: Config ─── */}
                {wizardStep === 'config' && (
                  <>
                    <div className="rounded-lg bg-surface-hover p-4 space-y-2">
                      <p className="text-sm"><span className="text-muted">Componente:</span> <span className="font-medium">{component.name}</span></p>
                      <p className="text-sm"><span className="text-muted">Categoria:</span> <span className="font-medium">{component.category}</span></p>
                      <p className="text-sm"><span className="text-muted">Capability:</span> <span className="font-mono text-cyan-400">{component.capability_key}</span></p>
                      {component.description && <p className="text-sm"><span className="text-muted">Descrição:</span> <span className="text-slate-300">{component.description}</span></p>}
                    </div>

                    <div>
                      <label className="text-xs text-muted uppercase block mb-1">LLM Resource *</label>
                      <select value={selectedGenLlm} onChange={e => setSelectedGenLlm(e.target.value)}
                        className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm focus:outline-none focus:ring-1 focus:ring-accent">
                        <option value="">Selecione um LLM...</option>
                        {llmResources.filter((r: any) => r.status === 'ACTIVE').map((r: any) => (
                          <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>
                            {r.name || r.display_name || r.resourceKey || r.resource_key}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Capability Output Fields */}
                    <div>
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Campos Disponíveis (Output da Capability)</h4>
                      {capSchemaLoading ? (
                        <p className="text-xs text-muted">Carregando schema...</p>
                      ) : capabilitySchema ? (
                        <div className="space-y-2">
                          {schemaFields.simple.length > 0 && (
                            <div>
                              <span className="text-[10px] text-muted uppercase">Campos Simples</span>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {schemaFields.simple.map(f => {
                                  const def = capabilitySchema.outputSchema.properties[f];
                                  return (
                                    <span key={f} className="text-xs px-2 py-1 rounded-md bg-surface-hover border border-slate-600/30">
                                      <span className="font-mono">{f}</span>
                                      <span className="text-muted ml-1">({def?.type || '?'})</span>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {schemaFields.arrays.length > 0 && (
                            <div>
                              <span className="text-[10px] text-muted uppercase">Arrays (para Charts / Choices)</span>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {schemaFields.arrays.map(f => (
                                  <span key={f} className="text-xs px-2 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                                    <span className="mr-1">\u2630</span>
                                    <span className="font-mono">{f}</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {schemaFields.objects.length > 0 && (
                            <div>
                              <span className="text-[10px] text-muted uppercase">Objetos</span>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {schemaFields.objects.map(f => (
                                  <span key={f} className="text-xs px-2 py-1 rounded-md bg-violet-500/10 border border-violet-500/30 text-violet-300">
                                    <span className="font-mono">{f}</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-amber-400">Não foi possível carregar o schema da capability.</p>
                      )}
                    </div>

                    <div className="flex gap-2 justify-end pt-2">
                      <button onClick={() => setShowGenerate(false)}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
                      <button onClick={() => setWizardStep('sections')} disabled={!selectedGenLlm}
                        className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                        Próximo &rarr;
                      </button>
                    </div>
                  </>
                )}

                {/* ─── Step 2: Sections Builder ─── */}
                {wizardStep === 'sections' && (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-muted uppercase">Seções do Layout ({wizardSections.length})</h4>
                      </div>

                      {wizardSections.length === 0 && (
                        <p className="text-xs text-muted py-4 text-center">Nenhuma seção adicionada. Adicione seções abaixo ou deixe vazio para a IA decidir automaticamente.</p>
                      )}

                      {/* Existing sections */}
                      {wizardSections.map((s, i) => (
                        <div key={i} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${TYPE_COLORS[s.type] || 'bg-slate-500/20 text-slate-300'}`}>{s.type}</span>
                          <span className="text-sm flex-1">{s.title}</span>
                          {s.type === 'CHART' && <span className="text-[10px] text-muted">{s.chartType} | {s.dataKey}</span>}
                          {s.type === 'CHOICE' && <span className="text-[10px] text-muted">{s.choiceType} | {s.optionsKey}</span>}
                          {s.type === 'CONFIRMATION' && <span className="text-[10px] text-muted">key: {s.valueKey}</span>}
                          {s.fields && s.fields.length > 0 && <span className="text-[10px] text-muted">{s.fields.length} campos</span>}
                          <div className="flex items-center gap-1 ml-2">
                            <button onClick={() => handleMoveSection(i, -1)} disabled={i === 0}
                              className="text-muted hover:text-slate-200 text-xs disabled:opacity-30">&uarr;</button>
                            <button onClick={() => handleMoveSection(i, 1)} disabled={i === wizardSections.length - 1}
                              className="text-muted hover:text-slate-200 text-xs disabled:opacity-30">&darr;</button>
                            <button onClick={() => handleRemoveWizardSection(i)}
                              className="text-rose-400 hover:text-rose-300 text-xs ml-1">&times;</button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add Section Form */}
                    <div className="rounded-lg border border-dashed border-border p-4 space-y-3">
                      <h4 className="text-xs font-semibold text-slate-300">+ Adicionar Seção</h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Tipo</label>
                          <select value={addingSectionType} onChange={e => { setAddingSectionType(e.target.value); setAddingSectionConfig({}); }}
                            className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                            <option value="">Selecione...</option>
                            {SECTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Título</label>
                          <input value={addingSectionTitle} onChange={e => setAddingSectionTitle(e.target.value)}
                            placeholder="Ex: Resumo do Cliente"
                            className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                        </div>
                      </div>

                      {/* CHART config */}
                      {addingSectionType === 'CHART' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Tipo Gráfico</label>
                            <select value={addingSectionConfig.chartType || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, chartType: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione...</option>
                              {['bar', 'line', 'pie', 'donut', 'sparkline'].map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Data Key (array)</label>
                            <select value={addingSectionConfig.dataKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, dataKey: e.target.value, xKey: '', yKey: '' }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione array...</option>
                              {schemaFields.arrays.map(f => <option key={f} value={f}>{f}</option>)}
                            </select>
                          </div>
                          {addingSectionConfig.dataKey && (
                            <>
                              <div>
                                <label className="text-[10px] text-muted uppercase block mb-1">X Key (eixo X)</label>
                                <select value={addingSectionConfig.xKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, xKey: e.target.value }))}
                                  className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                                  <option value="">Selecione...</option>
                                  {getArrayItemFields(capabilitySchema?.outputSchema, addingSectionConfig.dataKey!).map(f => <option key={f} value={f}>{f}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="text-[10px] text-muted uppercase block mb-1">Y Key (valor)</label>
                                <select value={addingSectionConfig.yKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, yKey: e.target.value }))}
                                  className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                                  <option value="">Selecione...</option>
                                  {getArrayItemFields(capabilitySchema?.outputSchema, addingSectionConfig.dataKey!).map(f => <option key={f} value={f}>{f}</option>)}
                                </select>
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      {/* CHOICE config */}
                      {addingSectionType === 'CHOICE' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Tipo Seleção</label>
                            <select value={addingSectionConfig.choiceType || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, choiceType: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione...</option>
                              <option value="radio">Radio (simples)</option>
                              <option value="card">Card (com detalhes)</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Options Key (array)</label>
                            <select value={addingSectionConfig.optionsKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, optionsKey: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione array...</option>
                              {schemaFields.arrays.map(f => <option key={f} value={f}>{f}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Value Key (resultado)</label>
                            <input value={addingSectionConfig.valueKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, valueKey: e.target.value }))}
                              placeholder="Ex: selected_option"
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                          </div>
                        </div>
                      )}

                      {/* CONFIRMATION config */}
                      {addingSectionType === 'CONFIRMATION' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Value Key (resultado)</label>
                            <input value={addingSectionConfig.valueKey || ''} onChange={e => setAddingSectionConfig(c => ({ ...c, valueKey: e.target.value }))}
                              placeholder="Ex: approved"
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                          </div>
                        </div>
                      )}

                      {/* Simple section fields (multi-select) */}
                      {addingSectionType && !['CHART', 'CHOICE', 'CONFIRMATION'].includes(addingSectionType) && allFields.length > 0 && (
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Campos (opcional — deixe vazio para IA decidir)</label>
                          <div className="flex flex-wrap gap-1.5">
                            {allFields.map(f => {
                              const selected = (addingSectionConfig.fields || []).includes(f);
                              return (
                                <button key={f} onClick={() => {
                                  setAddingSectionConfig(c => {
                                    const cur = c.fields || [];
                                    return { ...c, fields: selected ? cur.filter(x => x !== f) : [...cur, f] };
                                  });
                                }}
                                  className={`text-xs px-2 py-1 rounded-md border transition-colors ${selected ? 'bg-accent/20 border-accent/50 text-cyan-300' : 'bg-surface-hover border-slate-600/30 text-muted hover:text-slate-200'}`}>
                                  {f}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button onClick={handleAddWizardSection} disabled={!addingSectionType || !addingSectionTitle}
                        className="px-3 py-1.5 rounded-md bg-accent/20 border border-accent/30 text-cyan-300 text-xs font-semibold disabled:opacity-30 hover:bg-accent/30 transition-colors">
                        Adicionar
                      </button>
                    </div>

                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizardStep('config')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">&larr; Voltar</button>
                      <button onClick={() => setWizardStep('interactions')}
                        className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity">
                        Próximo &rarr;
                      </button>
                    </div>
                  </>
                )}

                {/* ─── Step 3: Interactions ─── */}
                {wizardStep === 'interactions' && (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">Gerar Ações automaticamente</p>
                          <p className="text-[10px] text-muted">Submit, cancel, navegação etc.</p>
                        </div>
                        <button onClick={() => setWizardGenActions(!wizardGenActions)}
                          className={`w-10 h-5 rounded-full transition-colors relative ${wizardGenActions ? 'bg-accent' : 'bg-surface-hover border border-border'}`}>
                          <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${wizardGenActions ? 'left-5' : 'left-0.5'}`} />
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">Gerar Bindings automaticamente</p>
                          <p className="text-[10px] text-muted">Vinculação domain/capability</p>
                        </div>
                        <button onClick={() => setWizardGenBindings(!wizardGenBindings)}
                          className={`w-10 h-5 rounded-full transition-colors relative ${wizardGenBindings ? 'bg-accent' : 'bg-surface-hover border border-border'}`}>
                          <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${wizardGenBindings ? 'left-5' : 'left-0.5'}`} />
                        </button>
                      </div>
                    </div>

                    {/* Summary */}
                    <div className="rounded-lg bg-surface-hover p-4 space-y-2">
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Resumo da Geração</h4>
                      <div className="flex gap-3">
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-cyan-400">{wizardSections.length || 'Auto'}</p>
                          <p className="text-[10px] text-muted">Seções</p>
                        </div>
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-violet-400">{wizardSections.filter(s => ['CHART', 'CHOICE', 'CONFIRMATION'].includes(s.type)).length}</p>
                          <p className="text-[10px] text-muted">Interativas</p>
                        </div>
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-emerald-400">{wizardGenActions ? 'Sim' : 'Não'}</p>
                          <p className="text-[10px] text-muted">Ações</p>
                        </div>
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-amber-400">{wizardGenBindings ? 'Sim' : 'Não'}</p>
                          <p className="text-[10px] text-muted">Bindings</p>
                        </div>
                      </div>
                      {wizardSections.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {wizardSections.map((s, i) => (
                            <span key={i} className={`text-[10px] px-2 py-0.5 rounded-full ${TYPE_COLORS[s.type] || 'bg-slate-500/20 text-slate-300'}`}>
                              {s.type}: {s.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {genError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{genError}</div>}

                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizardStep('sections')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">&larr; Voltar</button>
                      <button onClick={handleGenerate} disabled={generating}
                        className="px-4 py-2 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-sm font-semibold disabled:opacity-40 hover:from-violet-500 hover:to-fuchsia-500 transition-all">
                        Gerar com IA &rarr;
                      </button>
                    </div>
                  </>
                )}

                {/* ─── Step 4: Generating ─── */}
                {wizardStep === 'generating' && (
                  <div className="flex flex-col items-center justify-center py-16 gap-4">
                    <div className="w-10 h-10 border-3 border-accent border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm text-muted">Gerando UI Component com IA...</p>
                    <p className="text-[10px] text-muted">
                      {wizardSections.length > 0 ? `${wizardSections.length} seções configuradas` : 'Modo automático'}
                    </p>
                  </div>
                )}

                {/* ─── Step 5: Preview ─── */}
                {wizardStep === 'preview' && generatedData && (
                  <>
                    <div className="flex gap-4">
                      {[
                        { n: Object.keys(generatedData.schema_json.properties || {}).length, label: 'Schema Fields', color: 'text-cyan-400' },
                        { n: (generatedData.ui_contract_json.sections || []).length, label: 'Sections', color: 'text-violet-400' },
                        { n: generatedData.actions.length, label: 'Actions', color: 'text-emerald-400' },
                        { n: generatedData.bindings.length, label: 'Bindings', color: 'text-amber-400' },
                      ].map(s => (
                        <div key={s.label} className="text-center px-4 py-2 rounded-lg bg-surface-hover flex-1">
                          <p className={`text-lg font-bold ${s.color}`}>{s.n}</p>
                          <p className="text-[10px] text-muted">{s.label}</p>
                        </div>
                      ))}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Schema Fields</h4>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(generatedData.schema_json.properties || {}).map(([key, def]: [string, any]) => (
                          <span key={key} className="text-xs px-2 py-1 rounded-md bg-surface-hover border border-slate-600/30">
                            <span className="font-mono">{key}</span>
                            <span className="text-muted ml-1">({def.type || '?'})</span>
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Layout Sections</h4>
                      <div className="space-y-1">
                        {(generatedData.ui_contract_json.sections || []).map((s: any, i: number) => (
                          <div key={i} className="flex items-center gap-2 text-xs">
                            <span className={`px-2 py-0.5 rounded-full ${TYPE_COLORS[s.type] || 'bg-slate-500/20 text-slate-300'}`}>{s.type}</span>
                            <span>{s.title}</span>
                            {s.chart_type && <span className="text-muted">({s.chart_type})</span>}
                            {s.choice_type && <span className="text-muted">({s.choice_type})</span>}
                            {(s.fields || []).length > 0 && <span className="text-muted">({(s.fields || []).length} fields)</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                    {generatedData.actions.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-muted uppercase mb-2">Actions</h4>
                        <div className="space-y-1">
                          {generatedData.actions.map((a: any, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-xs">
                              <span className="font-mono text-slate-300">{a.actionKey}</span>
                              <span className="font-medium">{a.label}</span>
                              <span className={`px-2 py-0.5 rounded-full ${a.style === 'danger' ? 'bg-rose-500/20 text-rose-300' : a.style === 'secondary' ? 'bg-slate-500/20 text-slate-300' : 'bg-accent/20 text-cyan-300'}`}>{a.style}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <details>
                      <summary className="text-xs text-muted cursor-pointer hover:text-slate-300">Ver JSON completo</summary>
                      <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                        {JSON.stringify(generatedData, null, 2)}
                      </pre>
                    </details>
                    {genError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{genError}</div>}
                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizardStep('sections')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">&larr; Voltar ao Wizard</button>
                      <div className="flex gap-2">
                        <button onClick={() => { setGeneratedData(null); setWizardStep('interactions'); }}
                          className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Regenerar</button>
                        <button onClick={handleSaveGenerated} disabled={savingGenerated}
                          className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                          {savingGenerated ? 'Salvando...' : 'Aplicar & Abrir Editor'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Preview Modal */}
      {previewVersionId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => { setPreviewVersionId(null); setPreviewData(null); }}>
          <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold text-slate-100">Preview</h2>
                <span className="text-xs text-muted font-mono">{component.component_code}</span>
              </div>
              <button onClick={() => { setPreviewVersionId(null); setPreviewData(null); }}
                className="text-muted hover:text-slate-200 text-lg transition-colors">&times;</button>
            </div>

            <div className="p-6">
              {previewLoading && (
                <div className="flex items-center justify-center py-16">
                  <div className="flex items-center gap-3 text-muted">
                    <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm">Gerando preview com dados simulados...</span>
                  </div>
                </div>
              )}

              {previewError && (
                <div className="rounded-lg px-4 py-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
                  {previewError}
                </div>
              )}

              {previewData && (
                <div className="space-y-6">
                  <UIPreviewRenderer
                    component={component.component_code}
                    version={versions.find((v: any) => v.id === previewVersionId)?.version || '1.0.0'}
                    schema={previewData.schema}
                    contract={previewData.contract}
                    data={previewData.mock_data}
                    actions={[]}
                  />

                  <details className="group">
                    <summary className="text-xs text-muted cursor-pointer hover:text-slate-300 transition-colors">
                      Ver dados simulados (JSON)
                    </summary>
                    <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                      {JSON.stringify(previewData.mock_data, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Test with Real Data Modal */}
      {testVersionId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => { setTestVersionId(null); setTestResult(null); setTestPreviewData(null); }}>
          <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold text-slate-100">Testar Componente</h2>
                <span className="text-xs text-muted font-mono">{component.component_code}</span>
              </div>
              <button onClick={() => { setTestVersionId(null); setTestResult(null); setTestPreviewData(null); }}
                className="text-muted hover:text-slate-200 text-lg transition-colors">&times;</button>
            </div>

            <div className="p-6 space-y-5">
              {/* Capability info */}
              <div className="rounded-lg bg-surface-hover px-4 py-3">
                <p className="text-xs text-muted">Capability vinculada</p>
                <p className="font-mono text-sm text-cyan-400 mt-0.5">{component.capability_key}</p>
              </div>

              {/* Input form */}
              {testCapSchema?.properties && Object.keys(testCapSchema.properties).length > 0 ? (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-muted uppercase">Dados de Entrada</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {Object.entries(testInputs).map(([key, val]) => {
                      const prop = testCapSchema?.properties?.[key] || {};
                      const isRequired = (testCapSchema?.required || []).includes(key);
                      return (
                        <div key={key}>
                          <label className="text-[10px] text-muted uppercase tracking-wide block mb-1">
                            {key} <span className="text-slate-500">({prop.type || '?'})</span>
                            {isRequired && <span className="text-rose-400 ml-0.5">*</span>}
                          </label>
                          {prop.description && <p className="text-[9px] text-slate-500 mb-1">{prop.description}</p>}
                          <input
                            value={val}
                            onChange={e => setTestInputs(prev => ({ ...prev, [key]: e.target.value }))}
                            placeholder={prop.example || prop.default || ''}
                            className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <button onClick={executeTest} disabled={testExecuting}
                    className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors flex items-center gap-2">
                    {testExecuting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Executando...
                      </>
                    ) : (
                      <>&#9654; Executar</>
                    )}
                  </button>
                </div>
              ) : testCapSchema === null && testVersionId ? (
                <div className="rounded-lg px-4 py-3 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
                  Nao foi possivel carregar o schema de entrada da capability.
                </div>
              ) : (
                <div className="rounded-lg px-4 py-3 bg-slate-500/10 border border-slate-500/30 text-slate-400 text-sm">
                  Capability sem parametros de entrada. Clique Executar para testar.
                  <button onClick={executeTest} disabled={testExecuting}
                    className="mt-2 px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors block">
                    {testExecuting ? 'Executando...' : '\u25B6 Executar'}
                  </button>
                </div>
              )}

              {/* Execution result */}
              {testResult && (
                <div className="space-y-4">
                  <div className={`rounded-lg px-4 py-3 flex items-center gap-3 ${
                    testResult.status === 'SUCCEEDED'
                      ? 'bg-emerald-500/10 border border-emerald-500/30'
                      : 'bg-rose-500/10 border border-rose-500/30'
                  }`}>
                    <span className={`text-lg ${testResult.status === 'SUCCEEDED' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {testResult.status === 'SUCCEEDED' ? '\u2713' : '\u2717'}
                    </span>
                    <div className="flex-1">
                      <p className={`text-sm font-semibold ${testResult.status === 'SUCCEEDED' ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {testResult.status === 'SUCCEEDED' ? 'Capability executada com sucesso' : testResult.status || 'Erro'}
                      </p>
                      {testResult.error_message && (
                        <p className="text-xs text-rose-400 mt-0.5">{testResult.error_message}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted">
                      {testResult.duration_ms != null && <span>{testResult.duration_ms}ms</span>}
                      {testResult.execution_id && (
                        <Link href={`/tech/executions/${testResult.execution_id}`}
                          className="text-cyan-400 hover:text-cyan-300 underline" target="_blank">
                          {testResult.execution_id.slice(0, 8)}...
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* UI Preview with real data */}
                  {testPreviewData && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold text-muted uppercase">Componente Renderizado (dados reais)</h4>
                      <UIPreviewRenderer
                        component={component.component_code}
                        version={versions.find((v: any) => v.id === testVersionId)?.version || '1'}
                        schema={testPreviewData.schema}
                        contract={testPreviewData.contract}
                        data={testPreviewData.data}
                        actions={[]}
                      />
                    </div>
                  )}

                  {/* Raw output */}
                  <details className="group">
                    <summary className="text-xs text-muted cursor-pointer hover:text-slate-300 transition-colors">
                      Ver output_json bruto
                    </summary>
                    <pre className="mt-2 p-3 rounded-lg bg-surface-hover text-xs font-mono overflow-auto max-h-48 border border-slate-600/30">
                      {JSON.stringify(testResult.output_json || testResult, null, 2)}
                    </pre>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
