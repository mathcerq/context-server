'use client';

import { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge } from 'reactflow';
import 'reactflow/dist/style.css';
import { apiGet, apiPost, apiPut } from '@/lib/api';

const STAGE_TYPES = ['START', 'NORMAL', 'END'];

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function createDefaultGraph() {
  return {
    journey: { domain: 'Billing', productKey: 'InternetFibra', version: '1.0.0' },
    startStageKey: '',
    stages: [],
    transitions: []
  };
}

function buildNodes(graph) {
  const stages = Array.isArray(graph?.stages) ? graph.stages : [];
  return stages.map((stage, index) => ({
    id: stage.stageKey,
    position: stage.uiPosition || { x: 80 + (index % 3) * 280, y: 60 + Math.floor(index / 3) * 180 },
    data: {
      label: (
        <div>
          <p className="font-semibold text-slate-900">{stage.stageName || stage.stageKey}</p>
          <p className="text-xs text-slate-500">{stage.stageType || 'NORMAL'} · {(stage.capabilities || []).length} capabilities</p>
        </div>
      )
    },
    style: {
      borderRadius: 14,
      border: '1px solid #cbd5e1',
      background: '#ffffff',
      minWidth: 220,
      padding: 8
    }
  }));
}

function buildEdges(graph) {
  const transitions = Array.isArray(graph?.transitions) ? graph.transitions : [];
  return transitions.map((transition, index) => ({
    id: `edge-${transition.from}-${transition.to}-${index}`,
    source: transition.from,
    target: transition.to,
    label: transition?.condition?.op ? transition.condition.op : undefined,
    animated: false,
    style: { stroke: '#0f172a' }
  }));
}

export default function DesignerClient({ journeyId, versionId }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [meta, setMeta] = useState({ version: '-', status: '-', notes: '' });
  const [graph, setGraph] = useState(createDefaultGraph());
  const [selectedStageKey, setSelectedStageKey] = useState('');
  const [newStageName, setNewStageName] = useState('');
  const [newCapabilityKey, setNewCapabilityKey] = useState('');
  const [validateResult, setValidateResult] = useState(null);
  const [busyAction, setBusyAction] = useState('');

  const nodes = useMemo(() => buildNodes(graph), [graph]);
  const edges = useMemo(() => buildEdges(graph), [graph]);

  const selectedStage = useMemo(
    () => (graph.stages || []).find((stage) => stage.stageKey === selectedStageKey) || null,
    [graph, selectedStageKey]
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const version = await apiGet(`/journeys/${journeyId}/versions/${versionId}`);
        if (cancelled) return;

        const loadedGraph = version.graph_json || createDefaultGraph();
        setMeta({
          version: version.version || '-',
          status: version.status || '-',
          notes: version.notes || ''
        });
        setGraph(loadedGraph);
        setSelectedStageKey(loadedGraph.startStageKey || loadedGraph.stages?.[0]?.stageKey || '');
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to load version');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [journeyId, versionId]);

  function updateStage(stageKey, updater) {
    setGraph((previous) => ({
      ...previous,
      stages: (previous.stages || []).map((stage) => {
        if (stage.stageKey !== stageKey) return stage;
        return updater(stage);
      })
    }));
  }

  function createStage() {
    const base = slugify(newStageName) || `stage_${Date.now()}`;
    const unique = (graph.stages || []).some((stage) => stage.stageKey === base)
      ? `${base}_${Date.now()}`
      : base;

    const createdStage = {
      stageKey: unique,
      stageName: newStageName || unique,
      stageType: (graph.stages || []).length === 0 ? 'START' : 'NORMAL',
      capabilities: [],
      entryRules: [],
      exitRules: []
    };

    setGraph((previous) => {
      const previousStages = previous.stages || [];
      return {
        ...previous,
        startStageKey: previous.startStageKey || createdStage.stageKey,
        stages: [...previousStages, createdStage]
      };
    });
    setSelectedStageKey(createdStage.stageKey);
    setNewStageName('');
  }

  function deleteSelectedStage() {
    if (!selectedStage) return;
    const removing = selectedStage.stageKey;

    setGraph((previous) => {
      const nextStages = (previous.stages || []).filter((stage) => stage.stageKey !== removing);
      const nextTransitions = (previous.transitions || []).filter(
        (transition) => transition.from !== removing && transition.to !== removing
      );
      const nextStart = previous.startStageKey === removing ? nextStages[0]?.stageKey || '' : previous.startStageKey;

      return {
        ...previous,
        startStageKey: nextStart,
        stages: nextStages,
        transitions: nextTransitions
      };
    });

    setSelectedStageKey('');
  }

  function addCapability() {
    if (!selectedStage || !newCapabilityKey.trim()) return;
    const capabilityKey = newCapabilityKey.trim();

    updateStage(selectedStage.stageKey, (stage) => ({
      ...stage,
      capabilities: [
        ...(stage.capabilities || []),
        {
          capabilityKey,
          selector: 'active',
          required: true,
          orderIndex: ((stage.capabilities || []).length + 1) * 10,
          gate: { type: 'ALWAYS' },
          inputMapping: [],
          fallback: { onFail: 'STOP' }
        }
      ]
    }));

    setNewCapabilityKey('');
  }

  function removeCapability(index) {
    if (!selectedStage) return;
    updateStage(selectedStage.stageKey, (stage) => ({
      ...stage,
      capabilities: (stage.capabilities || []).filter((_, idx) => idx !== index)
    }));
  }

  async function saveDraft() {
    setBusyAction('save');
    try {
      const payload = { graphJson: graph, notes: meta.notes || null };
      const updated = await apiPut(`/journeys/${journeyId}/versions/${versionId}`, payload);
      setMeta((previous) => ({ ...previous, status: updated.status || previous.status }));
      setValidateResult({ ok: true, message: 'Draft salvo com sucesso.' });
    } catch (err) {
      setValidateResult({ ok: false, message: err.message || 'Falha ao salvar draft.' });
    } finally {
      setBusyAction('');
    }
  }

  async function validateVersion() {
    setBusyAction('validate');
    try {
      const result = await apiPost(`/journeys/${journeyId}/versions/${versionId}/validate`, {});
      setValidateResult(result);
    } catch (err) {
      setValidateResult({ ok: false, message: err.message || 'Falha na validacao.' });
    } finally {
      setBusyAction('');
    }
  }

  async function publishVersion() {
    setBusyAction('publish');
    try {
      const published = await apiPost(`/journeys/${journeyId}/versions/${versionId}/publish`, {});
      setMeta((previous) => ({ ...previous, status: published.status || 'ACTIVE' }));
      setValidateResult({ ok: true, message: 'Versao publicada com sucesso.' });
    } catch (err) {
      setValidateResult({ ok: false, message: err.message || 'Falha ao publicar.' });
    } finally {
      setBusyAction('');
    }
  }

  if (loading) return <div className="card">Carregando designer...</div>;
  if (error) return <div className="card border border-rose-300 text-rose-700">{error}</div>;

  return (
    <section className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Journey Designer Canvas</h2>
          <p className="mt-1 text-sm text-slate-600">Versao {meta.version} · {meta.status}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={saveDraft}
            disabled={Boolean(busyAction)}
            className="rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            onClick={validateVersion}
            disabled={Boolean(busyAction)}
            className="rounded-lg bg-slate-200 px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            {busyAction === 'validate' ? 'Validating...' : 'Validate'}
          </button>
          <button
            onClick={publishVersion}
            disabled={Boolean(busyAction)}
            className="rounded-lg bg-citrus px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busyAction === 'publish' ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newStageName}
              onChange={(event) => setNewStageName(event.target.value)}
              className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Novo stage (nome)"
            />
            <button onClick={createStage} className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white">
              Add Stage
            </button>
            <button
              onClick={deleteSelectedStage}
              disabled={!selectedStage}
              className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Delete Selected
            </button>
          </div>

          <div className="h-[560px] rounded-xl border border-slate-200 bg-white">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              fitView
              onNodeClick={(_, node) => setSelectedStageKey(node.id)}
              onConnect={(connection) => {
                const edge = addEdge({ ...connection, id: `edge-${Date.now()}` }, edges);
                const nextTransitions = edge.map((item, index) => ({
                  from: item.source,
                  to: item.target,
                  priority: index + 1,
                  condition: null
                }));
                setGraph((previous) => ({ ...previous, transitions: nextTransitions }));
              }}
              onNodeDragStop={(_, node) => {
                updateStage(node.id, (stage) => ({
                  ...stage,
                  uiPosition: node.position
                }));
              }}
              onEdgesDelete={(deletedEdges) => {
                const removeIds = new Set(deletedEdges.map((edge) => edge.id));
                const kept = edges.filter((edge) => !removeIds.has(edge.id));
                const nextTransitions = kept.map((item, index) => ({
                  from: item.source,
                  to: item.target,
                  priority: index + 1,
                  condition: null
                }));
                setGraph((previous) => ({ ...previous, transitions: nextTransitions }));
              }}
            >
              <MiniMap pannable zoomable />
              <Controls />
              <Background gap={14} size={1} />
            </ReactFlow>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card space-y-3">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Inspector</p>
            {!selectedStage ? (
              <p className="text-sm text-slate-600">Selecione um stage no canvas.</p>
            ) : (
              <>
                <div>
                  <label className="text-xs text-slate-500">Stage Name</label>
                  <input
                    value={selectedStage.stageName || ''}
                    onChange={(event) => updateStage(selectedStage.stageKey, (stage) => ({ ...stage, stageName: event.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-500">Stage Type</label>
                  <select
                    value={selectedStage.stageType || 'NORMAL'}
                    onChange={(event) => {
                      const nextType = event.target.value;
                      updateStage(selectedStage.stageKey, (stage) => ({ ...stage, stageType: nextType }));
                      if (nextType === 'START') {
                        setGraph((previous) => ({ ...previous, startStageKey: selectedStage.stageKey }));
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {STAGE_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-semibold">Capabilities</p>
                    <span className="text-xs text-slate-500">{(selectedStage.capabilities || []).length}</span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={newCapabilityKey}
                      onChange={(event) => setNewCapabilityKey(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                      placeholder="capabilityKey"
                    />
                    <button onClick={addCapability} className="rounded-lg bg-ink px-2 py-2 text-xs text-white">Add</button>
                  </div>

                  <div className="mt-2 space-y-2">
                    {(selectedStage.capabilities || []).map((capability, index) => (
                      <div key={`${capability.capabilityKey}-${index}`} className="flex items-center justify-between rounded-md bg-slate-100 px-2 py-1 text-xs">
                        <span>{capability.capabilityKey}</span>
                        <button onClick={() => removeCapability(index)} className="text-rose-700">remove</button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="card">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Validation</p>
            {validateResult ? (
              <pre className="mt-2 overflow-x-auto text-xs text-slate-700">{JSON.stringify(validateResult, null, 2)}</pre>
            ) : (
              <p className="mt-2 text-sm text-slate-600">Execute validate para ver feedback de grafo/capabilities.</p>
            )}
          </div>

          <div className="card">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Graph JSON</p>
            <pre className="mt-2 max-h-[320px] overflow-auto text-xs text-slate-700">{JSON.stringify(graph, null, 2)}</pre>
          </div>
        </div>
      </div>
    </section>
  );
}
