'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponents, fetchUIComponent, createUIComponent, createUIComponentVersion, deleteUIComponent, fetchCapabilityCatalog, fetchCapabilityOutputSchema, generateUIComponent, updateUIComponentVersion, addUIComponentAction, addUIComponentBinding } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksUIComponents } from '@/components/how-it-works-content';

const PROXY = '/api/proxy';
const CATEGORIES = ['FORM', 'TABLE', 'KPI_DASHBOARD', 'DETAIL_VIEW', 'WIZARD', 'CONFIRMATION', 'SUMMARY', 'CHAT_CARD', 'CUSTOM'];

const CATEGORY_META: Record<string, { icon: string; label: string; desc: string }> = {
  FORM: { icon: '📝', label: 'Form', desc: 'Formulario de entrada de dados' },
  TABLE: { icon: '📊', label: 'Table', desc: 'Tabela de dados com colunas e linhas' },
  KPI_DASHBOARD: { icon: '📈', label: 'KPI Dashboard', desc: 'Painel de indicadores e metricas' },
  DETAIL_VIEW: { icon: '🔍', label: 'Detail View', desc: 'Visualizacao detalhada de um registro' },
  WIZARD: { icon: '🧙', label: 'Wizard', desc: 'Fluxo passo-a-passo guiado' },
  CONFIRMATION: { icon: '✅', label: 'Confirmation', desc: 'Tela de confirmacao de acao' },
  SUMMARY: { icon: '📋', label: 'Summary', desc: 'Resumo consolidado de informacoes' },
  CHAT_CARD: { icon: '💬', label: 'Chat Card', desc: 'Card inline no chat do agente' },
  CUSTOM: { icon: '⚙️', label: 'Custom', desc: 'Componente personalizado' },
};

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

type ModalAction = {
  type: 'delete' | 'deprecate';
  componentId: string;
  componentCode: string;
};

const ACTION_CONFIG = {
  delete: {
    title: 'Excluir Componente',
    description: 'O componente sera removido permanentemente.',
    confirmLabel: 'Excluir',
    icon: '!',
    iconBg: 'bg-rose-500/15 text-rose-400',
    confirmBg: 'bg-rose-600 hover:bg-rose-500',
    message: (code: string) => <>Deseja excluir <span className="font-mono text-rose-300 font-semibold">{code}</span>?</>,
  },
  deprecate: {
    title: 'Desativar Componente',
    description: 'Todas as versoes ativas serao desativadas.',
    confirmLabel: 'Desativar',
    icon: '!',
    iconBg: 'bg-amber-500/15 text-amber-400',
    confirmBg: 'bg-amber-600 hover:bg-amber-500',
    message: (code: string) => <>Deseja desativar todas as versoes ativas de <span className="font-mono text-amber-300 font-semibold">{code}</span>?</>,
  },
};

export default function UIComponentsPage() {
  const router = useRouter();
  const [filterDomain, setFilterDomain] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['uiComponentsList', filterDomain, filterCategory, search],
    queryFn: () => fetchUIComponents({ domain: filterDomain || undefined, category: filterCategory || undefined, q: search || undefined }),
  });

  const [domains, setDomains] = useState<any[]>([]);
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalAction | null>(null);

  // ── Wizard state ──
  type WizardStep = 'info' | 'fields' | 'sections' | 'actions' | 'generating' | 'preview';
  interface WizardSection {
    type: string; title: string; chartType?: string; dataKey?: string; xKey?: string; yKey?: string;
    choiceType?: string; optionsKey?: string; valueKey?: string; fields?: string[];
  }
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState<WizardStep>('info');
  const [createForm, setCreateForm] = useState({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '', capabilityKey: '' });
  const [wizError, setWizError] = useState<string | null>(null);
  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [selectedLlm, setSelectedLlm] = useState('');
  const [capSchema, setCapSchema] = useState<{ outputSchema: any; inputSchema: any } | null>(null);
  const [capSchemaLoading, setCapSchemaLoading] = useState(false);
  const [wizSections, setWizSections] = useState<WizardSection[]>([]);
  const [wizGenActions, setWizGenActions] = useState(true);
  const [wizGenBindings, setWizGenBindings] = useState(true);
  const [addType, setAddType] = useState('');
  const [addTitle, setAddTitle] = useState('');
  const [addConfig, setAddConfig] = useState<Partial<WizardSection>>({});
  const [wizGenerating, setWizGenerating] = useState(false);
  const [generatedData, setGeneratedData] = useState<{ schema_json: any; ui_contract_json: any; actions: any[]; bindings: any[] } | null>(null);
  const [createdComponentId, setCreatedComponentId] = useState<string | null>(null);
  const [createdVersionId, setCreatedVersionId] = useState<string | null>(null);
  const [savingGenerated, setSavingGenerated] = useState(false);

  // Form template (reuse existing Form Builder forms)
  const [existingForms, setExistingForms] = useState<any[]>([]);
  const [selectedFormTemplate, setSelectedFormTemplate] = useState<string>(''); // component id
  const [formTemplateData, setFormTemplateData] = useState<{ schema_json: any; ui_contract_json: any; actions: any[]; bindings: any[] } | null>(null);
  const [loadingFormTemplate, setLoadingFormTemplate] = useState(false);

  useEffect(() => {
    fetch('/api/domains').then(r => r.json()).then(d => setDomains(Array.isArray(d) ? d : (d.items || []))).catch(() => {});
    fetchCapabilityCatalog().then(d => setCapabilities(d.items || [])).catch(() => {});
  }, []);

  // Load existing forms when wizard category is FORM
  const loadExistingForms = async () => {
    try {
      const data = await fetchUIComponents({ category: 'FORM' });
      setExistingForms(data.items || []);
    } catch { setExistingForms([]); }
  };

  const loadFormTemplateData = async (formComponentId: string) => {
    if (!formComponentId) { setFormTemplateData(null); return; }
    setLoadingFormTemplate(true);
    try {
      const { versions } = await fetchUIComponent(formComponentId);
      // Pick latest version (prefer ACTIVE, fallback to DRAFT)
      const ver = versions.find((v: any) => v.status === 'ACTIVE') || versions[0];
      if (ver) {
        setFormTemplateData({
          schema_json: ver.schema_json || {},
          ui_contract_json: ver.ui_contract_json || {},
          actions: (ver.actions || []),
          bindings: (ver.bindings || []),
        });
      }
    } catch { setFormTemplateData(null); }
    finally { setLoadingFormTemplate(false); }
  };

  const openWizard = () => {
    setShowWizard(true);
    setWizStep('info');
    setCreateForm({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '', capabilityKey: '' });
    setWizError(null);
    setCapSchema(null);
    setWizSections([]);
    setWizGenActions(true);
    setWizGenBindings(true);
    setAddType(''); setAddTitle(''); setAddConfig({});
    setGeneratedData(null);
    setCreatedComponentId(null);
    setCreatedVersionId(null);
    setSelectedFormTemplate('');
    setFormTemplateData(null);
    // Load LLM resources
    if (llmResources.length === 0) {
      fetch(`${PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`)
        .then(r => r.json())
        .then(d => {
          const items = d.items || [];
          setLlmResources(items);
          const first = items[0]?.resourceKey || items[0]?.resource_key || '';
          if (first) setSelectedLlm(first);
        }).catch(() => {});
    }
  };

  // Load capability output schema when capability is selected
  const loadCapSchema = async (capKey: string) => {
    if (!capKey) { setCapSchema(null); return; }
    setCapSchemaLoading(true);
    try {
      const schema = await fetchCapabilityOutputSchema(capKey);
      setCapSchema(schema);
    } catch { setCapSchema(null); }
    finally { setCapSchemaLoading(false); }
  };

  const getSchemaFields = (schema: any) => {
    if (!schema?.properties) return { simple: [] as string[], arrays: [] as string[], objects: [] as string[] };
    const simple: string[] = [], arrays: string[] = [], objects: string[] = [];
    for (const [key, def] of Object.entries(schema.properties as Record<string, any>)) {
      if (def.type === 'array') arrays.push(key);
      else if (def.type === 'object') objects.push(key);
      else simple.push(key);
    }
    return { simple, arrays, objects };
  };

  const getArrayItemFields = (schema: any, arrayKey: string): string[] => {
    const prop = schema?.properties?.[arrayKey];
    if (!prop?.items?.properties) return [];
    return Object.keys(prop.items.properties);
  };

  const handleAddSection = () => {
    if (!addType || !addTitle) return;
    const section: WizardSection = { type: addType, title: addTitle };
    if (addType === 'CHART') {
      section.chartType = addConfig.chartType || 'bar';
      section.dataKey = addConfig.dataKey; section.xKey = addConfig.xKey; section.yKey = addConfig.yKey;
    } else if (addType === 'CHOICE') {
      section.choiceType = addConfig.choiceType || 'radio';
      section.optionsKey = addConfig.optionsKey; section.valueKey = addConfig.valueKey;
    } else if (addType === 'CONFIRMATION') {
      section.valueKey = addConfig.valueKey;
    } else {
      section.fields = addConfig.fields || [];
    }
    setWizSections(prev => [...prev, section]);
    setAddType(''); setAddTitle(''); setAddConfig({});
  };

  const handleMoveSection = (i: number, dir: -1 | 1) => {
    setWizSections(prev => {
      const arr = [...prev]; const n = i + dir;
      if (n < 0 || n >= arr.length) return arr;
      [arr[i], arr[n]] = [arr[n], arr[i]];
      return arr;
    });
  };

  // Use form template: create component → create version → apply template schema/contract → go to editor
  const handleUseFormTemplate = async () => {
    if (!formTemplateData || !createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam) return;
    setWizGenerating(true);
    setWizError(null);
    try {
      const comp = await createUIComponent(createForm);
      const compId = comp.id || comp.component_id;
      const ver = await createUIComponentVersion(compId);
      const verId = ver.id || ver.version_id;
      // Apply template data
      await updateUIComponentVersion(compId, verId, {
        schemaJson: formTemplateData.schema_json,
        uiContractJson: formTemplateData.ui_contract_json,
        notes: `Criado a partir do formulário template: ${existingForms.find(f => f.id === selectedFormTemplate)?.name || selectedFormTemplate}`,
      });
      // Copy actions from template if available
      for (const action of (formTemplateData.actions || [])) {
        try {
          await addUIComponentAction(compId, verId, {
            actionKey: action.action_key || action.actionKey,
            label: action.label,
            capabilityKey: action.capability_key || action.capabilityKey || createForm.capabilityKey,
            style: action.style || 'primary',
            confirmationRequired: action.confirmation_required || action.confirmationRequired || false,
            displayOrder: action.display_order || action.displayOrder || 10,
          });
        } catch { /* skip */ }
      }
      // Copy bindings with new domain
      try {
        await addUIComponentBinding(compId, verId, {
          domainCode: createForm.domain,
          capabilityCode: createForm.capabilityKey || undefined,
          priority: 0,
        });
      } catch { /* skip */ }
      setShowWizard(false);
      query.refetch();
      router.push(`/studio/ui-components/${compId}/editor?versionId=${verId}`);
    } catch (err) {
      setWizError((err as Error).message);
    } finally {
      setWizGenerating(false);
    }
  };

  // Full wizard generate: create component → create version → generate → save
  const handleWizardGenerate = async () => {
    if (!createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam) return;
    if (!createForm.capabilityKey || !selectedLlm) return;
    setWizStep('generating');
    setWizGenerating(true);
    setWizError(null);

    try {
      // 1. Create component
      const comp = await createUIComponent(createForm);
      const compId = comp.id || comp.component_id;
      setCreatedComponentId(compId);

      // 2. Create DRAFT version
      const ver = await createUIComponentVersion(compId);
      const verId = ver.id || ver.version_id;
      setCreatedVersionId(verId);

      // 3. Generate with AI
      const wizardConfig = wizSections.length > 0 ? {
        sections: wizSections,
        generateActions: wizGenActions,
        generateBindings: wizGenBindings,
      } : undefined;
      const result = await generateUIComponent({
        componentId: compId,
        llmResourceKey: selectedLlm,
        wizardConfig,
      });
      setGeneratedData(result);
      setWizStep('preview');
    } catch (err) {
      setWizError((err as Error).message);
      setWizStep('actions');
    } finally {
      setWizGenerating(false);
    }
  };

  const handleSaveGenerated = async () => {
    if (!generatedData || !createdComponentId || !createdVersionId) return;
    setSavingGenerated(true);
    setWizError(null);
    try {
      await updateUIComponentVersion(createdComponentId, createdVersionId, {
        schemaJson: generatedData.schema_json,
        uiContractJson: generatedData.ui_contract_json,
        notes: 'Generated by AI Wizard',
      });
      for (const action of generatedData.actions) {
        try {
          await addUIComponentAction(createdComponentId, createdVersionId, {
            actionKey: action.actionKey, label: action.label,
            capabilityKey: action.capabilityKey || createForm.capabilityKey,
            style: action.style || 'primary', confirmationRequired: action.confirmationRequired || false,
            displayOrder: action.displayOrder || 10,
          });
        } catch { /* skip duplicates */ }
      }
      for (const binding of generatedData.bindings) {
        try {
          await addUIComponentBinding(createdComponentId, createdVersionId, {
            domainCode: binding.domainCode || createForm.domain,
            capabilityCode: binding.capabilityCode || createForm.capabilityKey,
            priority: binding.priority || 0, productKey: binding.productKey,
          });
        } catch { /* skip duplicates */ }
      }
      setShowWizard(false);
      query.refetch();
      router.push(`/studio/ui-components/${createdComponentId}/editor?versionId=${createdVersionId}`);
    } catch (err) {
      setWizError((err as Error).message);
    } finally {
      setSavingGenerated(false);
    }
  };

  const executeAction = async (action: ModalAction) => {
    setModal(null);
    setBusy(action.componentId);
    try {
      if (action.type === 'delete') {
        await deleteUIComponent(action.componentId);
      } else if (action.type === 'deprecate') {
        // Fetch versions, deprecate all ACTIVE ones
        const versRes = await fetch(`${PROXY}/uicomponents/api/components/${action.componentId}/versions`, {
          headers: { 'x-role': 'admin' },
        });
        if (versRes.ok) {
          const versData = await versRes.json();
          const versions = versData.items || versData || [];
          const activeVersions = versions.filter((v: any) => v.status === 'ACTIVE');
          for (const v of activeVersions) {
            await fetch(`${PROXY}/uicomponents/api/components/${action.componentId}/versions/${v.id}/deprecate`, {
              method: 'POST',
              headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
            });
          }
        }
      }
      query.refetch();
    } catch (err) {
      alert((err as Error).message || 'Erro na operacao');
    } finally {
      setBusy(null);
    }
  };

  const items = query.data?.items || [];
  const config = modal ? ACTION_CONFIG[modal.type] : null;

  return (
    <section className="space-y-5">
      <PageHeader title="UI Components" description="Registry of dynamic UI components for MCP Apps" actions={<HowItWorksUIComponents />} />

      {/* Toolbar */}
      <div className="card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
            {items.length} component{items.length !== 1 ? 's' : ''}
          </span>
          <input
            placeholder="Search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-accent/60"
          />
          <select value={filterDomain} onChange={e => setFilterDomain(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">All Domains</option>
            {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <button
          onClick={openWizard}
          className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold transition-all shadow-sm"
        >
          + New Component
        </button>
      </div>

      {/* Component Cards */}
      {query.isLoading ? (
        <div className="card p-6 text-center text-muted text-sm">Loading...</div>
      ) : query.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Failed to load UI components.</div>
      ) : items.length === 0 ? (
        <div className="card p-6 text-center text-muted text-sm">No UI components yet. Create the first one.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c: any) => {
            const isBusy = busy === c.id;
            const hasActive = Number(c.has_active) > 0;
            const meta = CATEGORY_META[c.category] || CATEGORY_META.CUSTOM;
            return (
              <div key={c.id} className="group rounded-2xl border border-border bg-surface-raised shadow-soft transition-all hover:border-accent/40 hover:shadow-md flex flex-col">
                {/* Card header */}
                <Link href={`/studio/ui-components/${c.id}`} className="block p-5 pb-3">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl">{meta.icon}</span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-100 group-hover:text-accent-light transition-colors truncate">
                          {c.name}
                        </h3>
                        <p className="font-mono text-[10px] text-muted">{c.component_code}</p>
                      </div>
                    </div>
                    {hasActive ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold shrink-0">ACTIVE</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-500 text-[10px] font-semibold shrink-0">DRAFT</span>
                    )}
                  </div>

                  {c.description && (
                    <p className="text-xs text-muted line-clamp-2 mb-3">{c.description}</p>
                  )}

                  {/* Info grid */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs mt-2">
                    <div>
                      <span className="text-muted text-[10px]">Categoria</span>
                      <p className="text-slate-300">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          c.category === 'FORM' ? 'bg-amber-500/20 text-amber-300' :
                          c.category === 'TABLE' ? 'bg-violet-500/20 text-violet-300' :
                          c.category === 'KPI_DASHBOARD' ? 'bg-emerald-500/20 text-emerald-300' :
                          c.category === 'DETAIL_VIEW' ? 'bg-blue-500/20 text-blue-300' :
                          c.category === 'WIZARD' ? 'bg-fuchsia-500/20 text-fuchsia-300' :
                          c.category === 'CHAT_CARD' ? 'bg-cyan-500/20 text-cyan-300' :
                          'bg-slate-500/20 text-slate-400'
                        }`}>{meta.label}</span>
                      </p>
                    </div>
                    <div>
                      <span className="text-muted text-[10px]">Dominio</span>
                      <p className="text-slate-300">{c.domain || '—'}</p>
                    </div>
                    <div>
                      <span className="text-muted text-[10px]">Capability</span>
                      <p className="font-mono text-cyan-400 text-[10px] truncate">{c.capability_key || <span className="text-muted italic">—</span>}</p>
                    </div>
                    <div>
                      <span className="text-muted text-[10px]">Owner</span>
                      <p className="text-slate-400">{c.owner_team || '—'}</p>
                    </div>
                  </div>
                </Link>

                {/* Card footer */}
                <div className="mt-auto px-5 py-3 border-t border-border/50 flex items-center justify-between">
                  <div className="flex items-center gap-3 text-[10px] text-muted">
                    <span>{c.version_count || 0} version{(c.version_count || 0) !== 1 ? 's' : ''}</span>
                    <span>{new Date(c.created_at).toLocaleDateString('pt-BR')}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={(e) => { e.preventDefault(); router.push(`/studio/ui-components/${c.id}`); }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md bg-slate-600/30 text-slate-300 text-[10px] font-semibold hover:bg-slate-600/50 disabled:opacity-40 transition-colors"
                    >
                      Editar
                    </button>
                    {hasActive && (
                      <button
                        onClick={(e) => { e.preventDefault(); setModal({ type: 'deprecate', componentId: c.id, componentCode: c.component_code }); }}
                        disabled={isBusy}
                        className="px-2.5 py-1 rounded-md bg-amber-600/20 text-amber-300 text-[10px] font-semibold hover:bg-amber-600/40 disabled:opacity-40 transition-colors"
                      >
                        Desativar
                      </button>
                    )}
                    {!hasActive && (
                      <button
                        onClick={(e) => { e.preventDefault(); setModal({ type: 'delete', componentId: c.id, componentCode: c.component_code }); }}
                        disabled={isBusy}
                        className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-[10px] font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors"
                      >
                        Excluir
                      </button>
                    )}
                    {isBusy && <span className="text-muted text-[10px] animate-pulse">...</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Creation Wizard Modal */}
      {showWizard && (() => {
        const WIZARD_STEPS: { key: WizardStep; label: string }[] = [
          { key: 'info', label: 'Info' },
          { key: 'fields', label: 'Dados' },
          { key: 'sections', label: 'Seções' },
          { key: 'actions', label: 'Ações' },
          { key: 'generating', label: 'Gerar' },
          { key: 'preview', label: 'Preview' },
        ];
        const stepIdx = WIZARD_STEPS.findIndex(s => s.key === wizStep);
        const schemaFields = capSchema ? getSchemaFields(capSchema.outputSchema) : { simple: [], arrays: [], objects: [] };
        const allFields = [...schemaFields.simple, ...schemaFields.arrays, ...schemaFields.objects];
        const SECTION_TYPES = ['HEADER', 'KPI', 'TABLE', 'DETAIL', 'FORM', 'CHART', 'CHOICE', 'CONFIRMATION'];
        const TC: Record<string, string> = {
          HEADER: 'bg-blue-500/20 text-blue-300', KPI: 'bg-emerald-500/20 text-emerald-300',
          TABLE: 'bg-violet-500/20 text-violet-300', DETAIL: 'bg-slate-500/20 text-slate-300',
          FORM: 'bg-amber-500/20 text-amber-300', CHART: 'bg-cyan-500/20 text-cyan-300',
          CHOICE: 'bg-fuchsia-500/20 text-fuchsia-300', CONFIRMATION: 'bg-rose-500/20 text-rose-300',
        };
        const usingFormTemplate = createForm.category === 'FORM' && !!formTemplateData;
        const infoValid = usingFormTemplate
          ? (createForm.componentCode && createForm.name && createForm.domain && createForm.ownerTeam)
          : (createForm.componentCode && createForm.name && createForm.domain && createForm.ownerTeam && createForm.capabilityKey && selectedLlm);

        return (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-4" onClick={() => { if (wizStep !== 'generating') setShowWizard(false); }}>
            <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              {/* Header + Stepper */}
              <div className="px-6 py-4 border-b border-border">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-semibold text-slate-100">Novo UI Component</h2>
                  {wizStep !== 'generating' && (
                    <button onClick={() => setShowWizard(false)} className="text-muted hover:text-slate-200 text-lg">&times;</button>
                  )}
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
                {wizError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{wizError}</div>}

                {/* ─── Step 1: Basic Info ─── */}
                {wizStep === 'info' && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="col-span-2">
                        <label className="text-xs text-muted block mb-1">Nome *</label>
                        <input value={createForm.name} onChange={e => {
                          const name = e.target.value;
                          setCreateForm(f => ({ ...f, name, componentCode: toSlug(name) }));
                        }}
                          placeholder="Ex: Invoice Detail View"
                          className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                      </div>
                      <div className="col-span-2">
                        <label className="text-xs text-muted block mb-1">Código * <span className="text-muted/60">(auto)</span></label>
                        <input value={createForm.componentCode} onChange={e => setCreateForm(f => ({ ...f, componentCode: e.target.value }))}
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100/70 border border-slate-600/40 text-sm font-mono focus:outline-none" />
                      </div>

                      <div className="col-span-2">
                        <label className="text-xs text-muted block mb-2">Categoria</label>
                        <div className="grid grid-cols-3 gap-2">
                          {CATEGORIES.map(c => {
                            const meta = CATEGORY_META[c];
                            const sel = createForm.category === c;
                            return (
                              <button key={c} type="button" onClick={() => {
                                  setCreateForm(f => ({ ...f, category: c }));
                                  setSelectedFormTemplate(''); setFormTemplateData(null);
                                  if (c === 'FORM') loadExistingForms();
                                }}
                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-all ${
                                  sel ? 'border-accent bg-accent/10 ring-1 ring-accent/40' : 'border-slate-600/30 bg-surface-hover/50 hover:border-slate-500/50'
                                }`}>
                                <span className="text-lg shrink-0">{meta.icon}</span>
                                <div className="min-w-0">
                                  <p className={`text-xs font-semibold ${sel ? 'text-accent-light' : 'text-slate-300'}`}>{meta.label}</p>
                                  <p className="text-[10px] text-muted truncate">{meta.desc}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Form template selector — only when category is FORM */}
                      {createForm.category === 'FORM' && (
                        <div className="col-span-2">
                          <label className="text-xs text-muted block mb-1">Usar formulário existente <span className="text-muted/60">(opcional — criado no Form Builder)</span></label>
                          <select value={selectedFormTemplate} onChange={e => {
                            setSelectedFormTemplate(e.target.value);
                            if (e.target.value) loadFormTemplateData(e.target.value);
                            else setFormTemplateData(null);
                          }}
                            className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                            <option value="">Gerar com IA (padrão)...</option>
                            {existingForms.map((f: any) => (
                              <option key={f.id} value={f.id}>
                                {f.name} ({f.component_code})
                              </option>
                            ))}
                          </select>
                          {loadingFormTemplate && <p className="text-[10px] text-muted mt-1 animate-pulse">Carregando template...</p>}
                          {formTemplateData && (
                            <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-3">
                              <p className="text-xs text-amber-300 font-semibold">Template carregado</p>
                              <p className="text-[10px] text-muted mt-0.5">
                                O schema e layout do formulário serão usados diretamente. As etapas de Dados, Seções e Geração IA serão puladas.
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="text-xs text-muted block mb-1">Domain *</label>
                        <select value={createForm.domain} onChange={e => setCreateForm(f => ({ ...f, domain: e.target.value }))}
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                          <option value="">Selecionar...</option>
                          {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-muted block mb-1">Owner Team *</label>
                        <input value={createForm.ownerTeam} onChange={e => setCreateForm(f => ({ ...f, ownerTeam: e.target.value }))}
                          placeholder="e.g. platform-team"
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
                      </div>

                      <div className="col-span-2">
                        <label className="text-xs text-muted block mb-1">Descrição</label>
                        <textarea value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                          rows={2} placeholder="Descreva o componente..."
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none resize-y" />
                      </div>

                      <div className="col-span-2">
                        <label className="text-xs text-muted block mb-1">Capability {usingFormTemplate ? '' : '*'} {usingFormTemplate ? '(opcional — vincular a uma capability)' : '(gera a UI a partir dos dados desta capability)'}</label>
                        <select value={createForm.capabilityKey} onChange={e => {
                          setCreateForm(f => ({ ...f, capabilityKey: e.target.value }));
                          loadCapSchema(e.target.value);
                        }}
                          className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                          <option value="">Selecione uma capability...</option>
                          {capabilities.map((c: any) => (
                            <option key={c.capability_key} value={c.capability_key}>
                              {c.capability_key} — {c.display_name || c.description?.slice(0, 60)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {!usingFormTemplate && (
                        <div className="col-span-2">
                          <label className="text-xs text-muted block mb-1">LLM Resource *</label>
                          <select value={selectedLlm} onChange={e => setSelectedLlm(e.target.value)}
                            className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                            <option value="">Selecione um LLM...</option>
                            {llmResources.filter((r: any) => r.status === 'ACTIVE').map((r: any) => (
                              <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>
                                {r.name || r.display_name || r.resourceKey || r.resource_key}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 justify-end pt-2">
                      <button onClick={() => setShowWizard(false)}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancelar</button>
                      {usingFormTemplate ? (
                        <button onClick={handleUseFormTemplate} disabled={!infoValid || wizGenerating}
                          className="px-5 py-2 rounded-md bg-gradient-to-r from-amber-600 to-orange-600 text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                          {wizGenerating ? 'Criando...' : 'Usar Template →'}
                        </button>
                      ) : (
                        <button onClick={() => setWizStep('fields')} disabled={!infoValid}
                          className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                          Próximo &rarr;
                        </button>
                      )}
                    </div>
                  </>
                )}

                {/* ─── Step 2: Available Fields ─── */}
                {wizStep === 'fields' && (
                  <>
                    <div className="rounded-lg bg-surface-hover p-4 space-y-2">
                      <p className="text-sm"><span className="text-muted">Capability:</span> <span className="font-mono text-cyan-400">{createForm.capabilityKey}</span></p>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-muted uppercase mb-2">Campos Disponíveis (Output da Capability)</h4>
                      {capSchemaLoading ? (
                        <p className="text-xs text-muted">Carregando schema...</p>
                      ) : capSchema ? (
                        <div className="space-y-2">
                          {schemaFields.simple.length > 0 && (
                            <div>
                              <span className="text-[10px] text-muted uppercase">Campos Simples</span>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {schemaFields.simple.map(f => {
                                  const def = capSchema.outputSchema.properties[f];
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
                        <p className="text-xs text-amber-400">Não foi possível carregar o schema.</p>
                      )}
                    </div>

                    <p className="text-xs text-muted">Esses são os dados que a capability retorna. No próximo passo, você define as seções da UI usando esses campos.</p>

                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizStep('info')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100">&larr; Voltar</button>
                      <button onClick={() => setWizStep('sections')}
                        className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90">Próximo &rarr;</button>
                    </div>
                  </>
                )}

                {/* ─── Step 3: Sections Builder ─── */}
                {wizStep === 'sections' && (
                  <>
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-muted uppercase">Seções do Layout ({wizSections.length})</h4>
                      {wizSections.length === 0 && (
                        <p className="text-xs text-muted py-3 text-center">Nenhuma seção. Adicione abaixo ou deixe vazio para IA decidir.</p>
                      )}
                      {wizSections.map((s, i) => (
                        <div key={i} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${TC[s.type] || 'bg-slate-500/20 text-slate-300'}`}>{s.type}</span>
                          <span className="text-sm flex-1">{s.title}</span>
                          {s.type === 'CHART' && <span className="text-[10px] text-muted">{s.chartType} | {s.dataKey}</span>}
                          {s.type === 'CHOICE' && <span className="text-[10px] text-muted">{s.choiceType} | {s.optionsKey}</span>}
                          {s.type === 'CONFIRMATION' && <span className="text-[10px] text-muted">key: {s.valueKey}</span>}
                          {s.fields && s.fields.length > 0 && <span className="text-[10px] text-muted">{s.fields.length} campos</span>}
                          <div className="flex items-center gap-1 ml-2">
                            <button onClick={() => handleMoveSection(i, -1)} disabled={i === 0} className="text-muted hover:text-slate-200 text-xs disabled:opacity-30">&uarr;</button>
                            <button onClick={() => handleMoveSection(i, 1)} disabled={i === wizSections.length - 1} className="text-muted hover:text-slate-200 text-xs disabled:opacity-30">&darr;</button>
                            <button onClick={() => setWizSections(p => p.filter((_, j) => j !== i))} className="text-rose-400 hover:text-rose-300 text-xs ml-1">&times;</button>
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
                          <select value={addType} onChange={e => { setAddType(e.target.value); setAddConfig({}); }}
                            className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                            <option value="">Selecione...</option>
                            {SECTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Título</label>
                          <input value={addTitle} onChange={e => setAddTitle(e.target.value)}
                            placeholder="Ex: Resumo do Cliente"
                            className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                        </div>
                      </div>

                      {addType === 'CHART' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Tipo Gráfico</label>
                            <select value={addConfig.chartType || ''} onChange={e => setAddConfig(c => ({ ...c, chartType: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione...</option>
                              {['bar', 'line', 'pie', 'donut', 'sparkline'].map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Data Key (array)</label>
                            <select value={addConfig.dataKey || ''} onChange={e => setAddConfig(c => ({ ...c, dataKey: e.target.value, xKey: '', yKey: '' }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione array...</option>
                              {schemaFields.arrays.map(f => <option key={f} value={f}>{f}</option>)}
                            </select>
                          </div>
                          {addConfig.dataKey && (
                            <>
                              <div>
                                <label className="text-[10px] text-muted uppercase block mb-1">X Key</label>
                                <select value={addConfig.xKey || ''} onChange={e => setAddConfig(c => ({ ...c, xKey: e.target.value }))}
                                  className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                                  <option value="">Selecione...</option>
                                  {getArrayItemFields(capSchema?.outputSchema, addConfig.dataKey!).map(f => <option key={f} value={f}>{f}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="text-[10px] text-muted uppercase block mb-1">Y Key</label>
                                <select value={addConfig.yKey || ''} onChange={e => setAddConfig(c => ({ ...c, yKey: e.target.value }))}
                                  className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                                  <option value="">Selecione...</option>
                                  {getArrayItemFields(capSchema?.outputSchema, addConfig.dataKey!).map(f => <option key={f} value={f}>{f}</option>)}
                                </select>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                      {addType === 'CHOICE' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Tipo Seleção</label>
                            <select value={addConfig.choiceType || ''} onChange={e => setAddConfig(c => ({ ...c, choiceType: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione...</option>
                              <option value="radio">Radio</option>
                              <option value="card">Card</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Options Key (array)</label>
                            <select value={addConfig.optionsKey || ''} onChange={e => setAddConfig(c => ({ ...c, optionsKey: e.target.value }))}
                              className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs">
                              <option value="">Selecione...</option>
                              {schemaFields.arrays.map(f => <option key={f} value={f}>{f}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-muted uppercase block mb-1">Value Key</label>
                            <input value={addConfig.valueKey || ''} onChange={e => setAddConfig(c => ({ ...c, valueKey: e.target.value }))}
                              placeholder="selected_option" className="w-full rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                          </div>
                        </div>
                      )}
                      {addType === 'CONFIRMATION' && (
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Value Key</label>
                          <input value={addConfig.valueKey || ''} onChange={e => setAddConfig(c => ({ ...c, valueKey: e.target.value }))}
                            placeholder="approved" className="w-full max-w-xs rounded-md px-2 py-1.5 bg-surface text-slate-200 border border-border text-xs" />
                        </div>
                      )}
                      {addType && !['CHART', 'CHOICE', 'CONFIRMATION'].includes(addType) && allFields.length > 0 && (
                        <div>
                          <label className="text-[10px] text-muted uppercase block mb-1">Campos (opcional)</label>
                          <div className="flex flex-wrap gap-1.5">
                            {allFields.map(f => {
                              const sel = (addConfig.fields || []).includes(f);
                              return (
                                <button key={f} onClick={() => {
                                  setAddConfig(c => {
                                    const cur = c.fields || [];
                                    return { ...c, fields: sel ? cur.filter(x => x !== f) : [...cur, f] };
                                  });
                                }}
                                  className={`text-xs px-2 py-1 rounded-md border transition-colors ${sel ? 'bg-accent/20 border-accent/50 text-cyan-300' : 'bg-surface-hover border-slate-600/30 text-muted hover:text-slate-200'}`}>
                                  {f}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button onClick={handleAddSection} disabled={!addType || !addTitle}
                        className="px-3 py-1.5 rounded-md bg-accent/20 border border-accent/30 text-cyan-300 text-xs font-semibold disabled:opacity-30 hover:bg-accent/30">
                        Adicionar
                      </button>
                    </div>

                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizStep('fields')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100">&larr; Voltar</button>
                      <button onClick={() => setWizStep('actions')}
                        className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90">Próximo &rarr;</button>
                    </div>
                  </>
                )}

                {/* ─── Step 4: Actions/Summary ─── */}
                {wizStep === 'actions' && (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">Gerar Ações automaticamente</p>
                          <p className="text-[10px] text-muted">Submit, cancel, navegação</p>
                        </div>
                        <button onClick={() => setWizGenActions(!wizGenActions)}
                          className={`w-10 h-5 rounded-full transition-colors relative ${wizGenActions ? 'bg-accent' : 'bg-surface-hover border border-border'}`}>
                          <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${wizGenActions ? 'left-5' : 'left-0.5'}`} />
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">Gerar Bindings automaticamente</p>
                          <p className="text-[10px] text-muted">Vinculação domain/capability</p>
                        </div>
                        <button onClick={() => setWizGenBindings(!wizGenBindings)}
                          className={`w-10 h-5 rounded-full transition-colors relative ${wizGenBindings ? 'bg-accent' : 'bg-surface-hover border border-border'}`}>
                          <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${wizGenBindings ? 'left-5' : 'left-0.5'}`} />
                        </button>
                      </div>
                    </div>

                    {/* Summary */}
                    <div className="rounded-lg bg-surface-hover p-4 space-y-3">
                      <h4 className="text-xs font-semibold text-muted uppercase">Resumo</h4>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <p><span className="text-muted">Nome:</span> {createForm.name}</p>
                        <p><span className="text-muted">Categoria:</span> {createForm.category}</p>
                        <p><span className="text-muted">Domain:</span> {createForm.domain}</p>
                        <p><span className="text-muted">Capability:</span> <span className="font-mono text-cyan-400">{createForm.capabilityKey}</span></p>
                      </div>
                      <div className="flex gap-3 pt-2">
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-cyan-400">{wizSections.length || 'Auto'}</p>
                          <p className="text-[10px] text-muted">Seções</p>
                        </div>
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-violet-400">{wizSections.filter(s => ['CHART', 'CHOICE', 'CONFIRMATION'].includes(s.type)).length}</p>
                          <p className="text-[10px] text-muted">Interativas</p>
                        </div>
                        <div className="text-center px-3 py-2 rounded-lg bg-surface flex-1">
                          <p className="text-lg font-bold text-emerald-400">{wizGenActions ? 'Sim' : 'Não'}</p>
                          <p className="text-[10px] text-muted">Ações</p>
                        </div>
                      </div>
                      {wizSections.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {wizSections.map((s, i) => (
                            <span key={i} className={`text-[10px] px-2 py-0.5 rounded-full ${TC[s.type] || 'bg-slate-500/20 text-slate-300'}`}>
                              {s.type}: {s.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => setWizStep('sections')}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100">&larr; Voltar</button>
                      <button onClick={handleWizardGenerate} disabled={wizGenerating}
                        className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 transition-all">
                        Criar & Gerar com IA &rarr;
                      </button>
                    </div>
                  </>
                )}

                {/* ─── Step 5: Generating ─── */}
                {wizStep === 'generating' && (
                  <div className="flex flex-col items-center justify-center py-16 gap-4">
                    <div className="w-10 h-10 border-3 border-accent border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm text-muted">Criando componente e gerando UI com IA...</p>
                    <p className="text-[10px] text-muted">
                      {wizSections.length > 0 ? `${wizSections.length} seções configuradas` : 'Modo automático'}
                    </p>
                  </div>
                )}

                {/* ─── Step 6: Preview ─── */}
                {wizStep === 'preview' && generatedData && (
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
                            <span className={`px-2 py-0.5 rounded-full ${TC[s.type] || 'bg-slate-500/20 text-slate-300'}`}>{s.type}</span>
                            <span>{s.title}</span>
                            {s.chart_type && <span className="text-muted">({s.chart_type})</span>}
                            {s.choice_type && <span className="text-muted">({s.choice_type})</span>}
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
                    <div className="flex gap-2 justify-between pt-2">
                      <button onClick={() => { setGeneratedData(null); setWizStep('actions'); }}
                        className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100">Regenerar</button>
                      <button onClick={handleSaveGenerated} disabled={savingGenerated}
                        className="px-4 py-2 rounded-md bg-emerald-600 text-white text-sm font-semibold disabled:opacity-40 hover:bg-emerald-500 transition-colors">
                        {savingGenerated ? 'Salvando...' : 'Aplicar & Abrir Editor'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmation Modal */}
      {modal && config && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setModal(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className={`flex items-center justify-center w-10 h-10 rounded-full text-lg ${config.iconBg}`}>
                {config.icon}
              </span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">{config.title}</h3>
                <p className="text-muted text-xs mt-0.5">{config.description}</p>
              </div>
            </div>

            <p className="text-slate-300 text-sm">
              {config.message(modal.componentCode)}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setModal(null)}
                className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => executeAction(modal)}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold transition-colors ${config.confirmBg}`}
              >
                {config.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
