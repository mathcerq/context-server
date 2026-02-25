'use client';

import { useState, useEffect, useCallback, useMemo, useRef, type DragEvent } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import ReactFlow, {
  ReactFlowProvider,
  Controls,
  MiniMap,
  Background,
  Handle,
  Position,
  MarkerType,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
} from 'reactflow';
import 'reactflow/dist/style.css';

import { fetchJourney, fetchJourneyVersion, updateJourneyVersion, validateJourneyVersion, publishJourneyVersion, fetchCapabilityCatalog, deleteJourney } from '@/lib/api';
import { StatusBadge } from '@/components/status-badge';

/* ─── Types ────────────────────────────────────────────────────────────────── */

interface StageCapability {
  capabilityKey: string;
  selector: string;
  required: boolean;
  orderIndex: number;
  gate: { type: 'ALWAYS' | 'CONDITION' | 'MANUAL_APPROVAL'; condition?: unknown };
  inputMapping: unknown[];
}

interface GraphStage {
  stageKey: string;
  stageName: string;
  stageType: 'START' | 'NORMAL' | 'END' | 'DECISION';
  description: string;
  entryRules: Record<string, unknown>;
  exitRules: Record<string, unknown>;
  uiPosition: { x: number; y: number };
  capabilities: StageCapability[];
  llmAssist?: boolean;
  promptTemplate?: string;
  executionType?: string;
}

interface GraphTransition {
  from: string;
  to: string;
  priority: number;
  condition: Record<string, unknown>;
  description: string;
}

interface GraphJson {
  startStageKey: string;
  stages: GraphStage[];
  transitions: GraphTransition[];
}

interface CatalogCapability {
  capability_key: string;
  display_name: string;
  description: string;
  domain: string;
  status: string;
}

type StageType = 'START' | 'NORMAL' | 'END' | 'DECISION';

/* ─── Conversion ───────────────────────────────────────────────────────────── */

function graphToFlow(graph: GraphJson): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = (graph.stages || []).map((s) => ({
    id: s.stageKey,
    type: 'stage',
    position: s.uiPosition || { x: 250, y: 0 },
    data: { ...s },
  }));

  const edges: Edge[] = (graph.transitions || []).map((t) => ({
    id: `${t.from}->${t.to}`,
    source: t.from,
    target: t.to,
    label: t.description || '',
    data: { priority: t.priority, condition: t.condition, description: t.description },
    style: { stroke: '#6366f1', strokeWidth: 2 },
    animated: !!(t.condition && Object.keys(t.condition).length > 0),
    markerEnd: { type: MarkerType.ArrowClosed, color: '#6366f1' },
    labelStyle: { fill: '#94a3b8', fontSize: 11 },
    labelBgStyle: { fill: '#141627', fillOpacity: 0.9 },
    labelBgPadding: [6, 4] as [number, number],
    labelBgBorderRadius: 4,
  }));

  return { nodes, edges };
}

function flowToGraph(nodes: Node[], edges: Edge[]): GraphJson {
  const startNode = nodes.find((n) => n.data.stageType === 'START');
  return {
    startStageKey: startNode?.id || 'start',
    stages: nodes.map((n) => ({
      stageKey: n.id,
      stageName: n.data.stageName,
      stageType: n.data.stageType,
      description: n.data.description || '',
      entryRules: n.data.entryRules || {},
      exitRules: n.data.exitRules || {},
      uiPosition: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      capabilities: n.data.capabilities || [],
      llmAssist: n.data.llmAssist || false,
      promptTemplate: n.data.promptTemplate || '',
      executionType: n.data.executionType || 'automatic',
    })),
    transitions: edges.map((e, i) => ({
      from: e.source,
      to: e.target,
      priority: e.data?.priority ?? i,
      condition: e.data?.condition || {},
      description: e.data?.description || '',
    })),
  };
}

/* ─── StageNode ────────────────────────────────────────────────────────────── */

const TYPE_STYLES: Record<string, { border: string; bg: string; icon: string; color: string; glow: string }> = {
  START: { border: 'border-emerald-500/60', bg: 'bg-emerald-500/10', icon: '▶', color: 'text-emerald-400', glow: 'shadow-emerald-500/20' },
  NORMAL: { border: 'border-indigo-500/60', bg: 'bg-[#141627]', icon: '◆', color: 'text-indigo-400', glow: 'shadow-indigo-500/20' },
  END: { border: 'border-rose-500/60', bg: 'bg-rose-500/10', icon: '■', color: 'text-rose-400', glow: 'shadow-rose-500/20' },
  DECISION: { border: 'border-amber-500/60', bg: 'bg-amber-500/10', icon: '◇', color: 'text-amber-400', glow: 'shadow-amber-500/20' },
};

const STAGE_DEFAULTS: Record<StageType, { name: string; description: string }> = {
  START: { name: 'Start', description: '' },
  NORMAL: { name: 'New Stage', description: '' },
  END: { name: 'End', description: '' },
  DECISION: { name: 'Decision', description: '' },
};

function StageNode({ data, selected }: NodeProps) {
  const s = TYPE_STYLES[data.stageType] || TYPE_STYLES.NORMAL;
  const capCount = data.capabilities?.length || 0;

  return (
    <div className={`rounded-xl border-2 ${s.border} ${s.bg} min-w-[160px] shadow-lg transition-all ${selected ? 'ring-2 ring-cyan-400 shadow-cyan-500/20' : ''}`}>
      {data.stageType !== 'START' && <Handle type="target" position={Position.Top} className="!bg-indigo-500 !border-[#0b0d1a]" />}

      <div className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-xs">{s.icon}</span>
          <span className="text-slate-100 text-xs font-semibold truncate max-w-[120px]">{data.stageName}</span>
        </div>
        {data.stageType === 'NORMAL' && (
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-[10px] text-slate-400">{capCount} cap{capCount !== 1 ? 's' : ''}</span>
            {data.llmAssist && <span className="text-[10px] text-amber-300">LLM</span>}
            {data.executionType && <span className="text-[10px] text-slate-500">{data.executionType}</span>}
          </div>
        )}
        {data.stageType === 'DECISION' && (
          <div className="mt-1.5">
            <span className="text-[10px] text-amber-300 font-medium">if / else</span>
          </div>
        )}
      </div>

      {data.stageType !== 'END' && <Handle type="source" position={Position.Bottom} className="!bg-indigo-500 !border-[#0b0d1a]" />}
    </div>
  );
}

/* ─── Stage Palette (left sidebar) ─────────────────────────────────────────── */

function StagePalette({ readOnly }: { readOnly: boolean }) {
  const stageTypes: { type: StageType; label: string }[] = [
    { type: 'START', label: 'Start' },
    { type: 'NORMAL', label: 'Stage' },
    { type: 'DECISION', label: 'Decision' },
    { type: 'END', label: 'End' },
  ];

  const onDragStart = (e: DragEvent, stageType: StageType) => {
    e.dataTransfer.setData('application/reactflow-stage-type', stageType);
    e.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div className="w-[72px] border-r border-slate-700/50 bg-[#0d0f1c] flex flex-col items-center pt-3 pb-4 gap-1">
      <span className="text-[9px] text-slate-500 uppercase tracking-widest font-semibold mb-2">Stages</span>

      {stageTypes.map(({ type, label }) => {
        const s = TYPE_STYLES[type];
        return (
          <div
            key={type}
            draggable={!readOnly}
            onDragStart={(e) => onDragStart(e, type)}
            className={`
              w-14 flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl
              border-2 border-dashed ${s.border} ${s.bg}
              ${readOnly ? 'opacity-40 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing hover:scale-105 hover:shadow-lg'}
              transition-all duration-150 select-none group
              ${!readOnly ? `hover:${s.glow}` : ''}
            `}
          >
            <span className={`text-base ${s.color} group-hover:scale-110 transition-transform`}>{s.icon}</span>
            <span className={`text-[9px] font-semibold ${s.color} uppercase tracking-wide`}>{label}</span>
          </div>
        );
      })}

      <div className="flex-1" />
      <div className="w-10 border-t border-slate-700/30 pt-3 flex flex-col items-center">
        <span className="text-[8px] text-slate-600 text-center leading-tight">Drag to canvas</span>
      </div>
    </div>
  );
}

/* ─── Stage Config Panel (right sidebar) ───────────────────────────────────── */

function StageConfigPanel({ node, catalog, onUpdate, onClose, onDelete, readOnly }: {
  node: Node;
  catalog: CatalogCapability[];
  onUpdate: (id: string, data: Record<string, unknown>) => void;
  onClose: () => void;
  onDelete: (id: string) => void;
  readOnly: boolean;
}) {
  const d = node.data;
  const caps: StageCapability[] = d.capabilities || [];

  const update = (partial: Record<string, unknown>) => {
    if (readOnly) return;
    onUpdate(node.id, { ...d, ...partial });
  };

  const updateCap = (idx: number, partial: Partial<StageCapability>) => {
    const next = [...caps];
    next[idx] = { ...next[idx], ...partial };
    update({ capabilities: next });
  };

  const removeCap = (idx: number) => {
    update({ capabilities: caps.filter((_, i) => i !== idx) });
  };

  const moveCap = (idx: number, dir: -1 | 1) => {
    const next = [...caps];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    next.forEach((c, i) => (c.orderIndex = i));
    update({ capabilities: next });
  };

  const addCap = (capKey: string) => {
    const newCap: StageCapability = {
      capabilityKey: capKey,
      selector: 'active',
      required: true,
      orderIndex: caps.length,
      gate: { type: 'ALWAYS' },
      inputMapping: [],
    };
    update({ capabilities: [...caps, newCap] });
  };

  const [showAddCap, setShowAddCap] = useState(false);
  const [capSearch, setCapSearch] = useState('');
  const filteredCatalog = catalog.filter((c) =>
    !caps.some((ec) => ec.capabilityKey === c.capability_key) &&
    (c.display_name.toLowerCase().includes(capSearch.toLowerCase()) || c.capability_key.toLowerCase().includes(capSearch.toLowerCase()))
  );

  return (
    <div className="w-[360px] border-l border-slate-700/50 bg-[#0d0f1c] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-700/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`text-xs ${TYPE_STYLES[d.stageType]?.color}`}>{TYPE_STYLES[d.stageType]?.icon}</span>
          <h3 className="text-sm font-semibold text-slate-200 truncate">{d.stageName}</h3>
          <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${TYPE_STYLES[d.stageType]?.bg} ${TYPE_STYLES[d.stageType]?.color} font-semibold uppercase`}>{d.stageType}</span>
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-200 transition-colors text-lg">&times;</button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Basic info */}
        <div className="space-y-3">
          <div>
            <label className="text-[10px] text-slate-400 uppercase tracking-wider">Stage Name</label>
            <input value={d.stageName} onChange={(e) => update({ stageName: e.target.value })} disabled={readOnly}
              className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-50" />
          </div>

          {d.stageType === 'NORMAL' && (
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wider">Execution Type</label>
              <select value={d.executionType || 'automatic'} onChange={(e) => update({ executionType: e.target.value })} disabled={readOnly}
                className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-50">
                <option value="automatic">Automatic</option>
                <option value="manual">Manual</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </div>
          )}

          <div>
            <label className="text-[10px] text-slate-400 uppercase tracking-wider">Description</label>
            <textarea value={d.description || ''} onChange={(e) => update({ description: e.target.value })} rows={2} disabled={readOnly}
              className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-50" />
          </div>
        </div>

        {/* Capabilities */}
        {d.stageType === 'NORMAL' && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[10px] text-slate-400 uppercase tracking-wider">Capabilities ({caps.length})</label>
              {!readOnly && (
                <button onClick={() => setShowAddCap(!showAddCap)}
                  className="text-cyan-400 text-xs hover:text-cyan-300 transition-colors">
                  {showAddCap ? 'Close' : '+ Add'}
                </button>
              )}
            </div>

            {showAddCap && (
              <div className="mb-3 p-2 rounded-lg bg-slate-800/60 border border-slate-700/50 space-y-2">
                <input value={capSearch} onChange={(e) => setCapSearch(e.target.value)} placeholder="Search capabilities..."
                  className="w-full rounded px-2 py-1.5 bg-slate-900 text-slate-200 border border-slate-700 text-xs focus:outline-none" />
                <div className="max-h-60 overflow-y-auto space-y-1">
                  {filteredCatalog.map((c) => (
                    <button key={c.capability_key} onClick={() => { addCap(c.capability_key); setShowAddCap(false); setCapSearch(''); }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-700/60 text-xs text-slate-200 transition-colors truncate">
                      {c.display_name} <span className="text-slate-500 font-mono">({c.capability_key})</span>
                    </button>
                  ))}
                  {filteredCatalog.length === 0 && <p className="text-slate-500 text-xs text-center py-2">No matching capabilities</p>}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {caps.map((cap, idx) => (
                <div key={`${cap.capabilityKey}-${idx}`} className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-700/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-500 w-4">{idx + 1}.</span>
                      <span className="text-xs text-slate-200 font-mono truncate max-w-[180px]">{cap.capabilityKey}</span>
                    </div>
                    {!readOnly && (
                      <div className="flex items-center gap-1">
                        <button onClick={() => moveCap(idx, -1)} disabled={idx === 0} className="text-slate-500 hover:text-slate-200 text-xs disabled:opacity-30">↑</button>
                        <button onClick={() => moveCap(idx, 1)} disabled={idx === caps.length - 1} className="text-slate-500 hover:text-slate-200 text-xs disabled:opacity-30">↓</button>
                        <button onClick={() => removeCap(idx)} className="text-rose-500 hover:text-rose-300 text-xs ml-1">✕</button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <select value={cap.gate?.type || 'ALWAYS'} onChange={(e) => updateCap(idx, { gate: { type: e.target.value as 'ALWAYS' | 'CONDITION' | 'MANUAL_APPROVAL' } })} disabled={readOnly}
                      className="rounded px-2 py-1 bg-slate-900 text-slate-300 border border-slate-700 text-[10px] focus:outline-none disabled:opacity-50">
                      <option value="ALWAYS">Always</option>
                      <option value="CONDITION">Condition</option>
                      <option value="MANUAL_APPROVAL">Manual Approval</option>
                    </select>
                    <label className="flex items-center gap-1 text-[10px] text-slate-400">
                      <input type="checkbox" checked={cap.required} onChange={(e) => updateCap(idx, { required: e.target.checked })} disabled={readOnly}
                        className="rounded border-slate-600" />
                      Required
                    </label>
                  </div>
                </div>
              ))}
              {caps.length === 0 && <p className="text-slate-500 text-xs text-center py-3">No capabilities. Click + Add above.</p>}
            </div>
          </div>
        )}

        {/* LLM Assist */}
        {d.stageType === 'NORMAL' && (
          <div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={d.llmAssist || false} onChange={(e) => update({ llmAssist: e.target.checked })} disabled={readOnly}
                className="rounded border-slate-600" />
              <span className="text-xs text-slate-200 font-medium">LLM Assist</span>
            </label>
            {d.llmAssist && (
              <textarea
                value={d.promptTemplate || ''}
                onChange={(e) => update({ promptTemplate: e.target.value })}
                placeholder="Prompt template for LLM..."
                rows={3}
                disabled={readOnly}
                className="w-full mt-2 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-50"
              />
            )}
          </div>
        )}

        {/* Decision info */}
        {d.stageType === 'DECISION' && (
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
            <h4 className="text-xs font-semibold text-amber-300 mb-1.5">Conditional Branching</h4>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              This node routes the flow based on context data. Connect multiple outgoing edges and set conditions on each (click an edge to edit).
            </p>
            <p className="text-[10px] text-slate-500 mt-1.5">
              Priority 0 = primary path. Higher priority = fallback. Empty condition = always pass (default branch).
            </p>
          </div>
        )}

        {/* Delete */}
        {!readOnly && (
          <button onClick={() => onDelete(node.id)}
            className="w-full px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 transition-colors">
            Delete Stage
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Transition Config Modal ──────────────────────────────────────────────── */

function TransitionConfigModal({ edge, onUpdate, onDelete, onClose, readOnly }: {
  edge: Edge;
  onUpdate: (id: string, data: Record<string, unknown>) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  readOnly: boolean;
}) {
  const [desc, setDesc] = useState(edge.data?.description || '');
  const [priority, setPriority] = useState(edge.data?.priority ?? 0);
  const [condStr, setCondStr] = useState(JSON.stringify(edge.data?.condition || {}, null, 2));

  const handleSave = () => {
    let condition = {};
    try { condition = JSON.parse(condStr); } catch { /* keep empty */ }
    onUpdate(edge.id, { description: desc, priority, condition });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[#141627] border border-slate-700 rounded-xl p-5 w-96 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-sm font-semibold text-slate-200">Transition: {edge.source} → {edge.target}</h3>

        <div>
          <label className="text-[10px] text-slate-400 uppercase tracking-wider">Description</label>
          <input value={desc} onChange={(e) => setDesc(e.target.value)} disabled={readOnly}
            className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-sm focus:outline-none disabled:opacity-50" />
        </div>

        <div>
          <label className="text-[10px] text-slate-400 uppercase tracking-wider">Priority</label>
          <input type="number" value={priority} onChange={(e) => setPriority(Number(e.target.value))} disabled={readOnly}
            className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-sm focus:outline-none disabled:opacity-50" />
        </div>

        <div>
          <label className="text-[10px] text-slate-400 uppercase tracking-wider">Condition (JSON)</label>
          <textarea value={condStr} onChange={(e) => setCondStr(e.target.value)} rows={4} disabled={readOnly}
            className="w-full mt-1 rounded px-3 py-2 bg-slate-900 text-slate-100 border border-slate-700 text-xs font-mono focus:outline-none disabled:opacity-50" />
        </div>

        <div className="flex gap-2 justify-end">
          {!readOnly && (
            <button onClick={() => { onDelete(edge.id); onClose(); }}
              className="px-3 py-1.5 rounded bg-rose-500/20 text-rose-300 text-xs font-medium hover:bg-rose-500/30 transition-colors">
              Delete
            </button>
          )}
          <button onClick={onClose}
            className="px-3 py-1.5 rounded bg-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-600 transition-colors">
            Cancel
          </button>
          {!readOnly && (
            <button onClick={handleSave}
              className="px-3 py-1.5 rounded bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition-colors">
              Save
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Add Stage Dropdown ───────────────────────────────────────────────────── */

function AddStageDropdown({ onAdd }: { onAdd: (type: StageType) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as HTMLElement)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const items: { type: StageType; label: string }[] = [
    { type: 'START', label: 'Start' },
    { type: 'NORMAL', label: 'Stage' },
    { type: 'DECISION', label: 'Decision' },
    { type: 'END', label: 'End' },
  ];

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)}
        className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 text-xs hover:bg-slate-700 transition-colors flex items-center gap-1.5">
        + Stage
        <svg className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 bg-[#141627] border border-slate-700 rounded-lg shadow-xl overflow-hidden z-30 min-w-[140px]">
          {items.map(({ type, label }) => {
            const s = TYPE_STYLES[type];
            return (
              <button key={type} onClick={() => { onAdd(type); setOpen(false); }}
                className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-slate-800/80 transition-colors text-left">
                <span className={`text-sm ${s.color}`}>{s.icon}</span>
                <span className="text-xs text-slate-200 font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Inner Editor (needs ReactFlowProvider ancestor) ──────────────────────── */

function EditorInner({ journeyId }: { journeyId: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const versionId = searchParams.get('versionId') || '';
  const reactFlowInstance = useReactFlow();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  const nodeTypes = useMemo(() => ({ stage: StageNode }), []);

  // Data
  const [journey, setJourney] = useState<any>(null);
  const [version, setVersion] = useState<any>(null);
  const [catalog, setCatalog] = useState<CatalogCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Flow state
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<Edge | null>(null);

  // Editor state
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [validationResult, setValidationResult] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const readOnly = version?.status !== 'DRAFT' && version?.status !== 'DEPRECATED';

  // Load data
  useEffect(() => {
    if (!versionId) return;
    (async () => {
      setLoading(true);
      try {
        const [jData, vData, capData] = await Promise.all([
          fetchJourney(journeyId),
          fetchJourneyVersion(journeyId, versionId),
          fetchCapabilityCatalog(),
        ]);
        setJourney(jData.journey);
        setVersion(vData);
        setCatalog(capData.items || []);

        const graph: GraphJson = vData.graph_json || { startStageKey: 'start', stages: [], transitions: [] };
        const { nodes: n, edges: e } = graphToFlow(graph);
        setNodes(n);
        setEdges(e);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [journeyId, versionId]);

  // Track dirty
  const initialLoad = useRef(true);
  useEffect(() => {
    if (initialLoad.current) { initialLoad.current = false; return; }
    setDirty(true);
  }, [nodes, edges]);

  // Handlers
  const onConnect = useCallback((connection: Connection) => {
    if (readOnly) return;
    const newEdge: Edge = {
      id: `${connection.source}->${connection.target}`,
      source: connection.source!,
      target: connection.target!,
      data: { priority: 0, condition: {}, description: '' },
      style: { stroke: '#6366f1', strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#6366f1' },
      labelStyle: { fill: '#94a3b8', fontSize: 11 },
    };
    setEdges((eds) => addEdge(newEdge, eds));
  }, [readOnly, setEdges]);

  const handleNodeUpdate = useCallback((id: string, data: Record<string, unknown>) => {
    setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data } : n)));
  }, [setNodes]);

  const handleNodeDelete = useCallback((id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    setSelectedNodeId(null);
  }, [setNodes, setEdges]);

  const handleEdgeUpdate = useCallback((id: string, data: Record<string, unknown>) => {
    setEdges((eds) => eds.map((e) => (e.id === id ? { ...e, data, label: (data.description as string) || '', animated: !!(data.condition && Object.keys(data.condition as object).length > 0) } : e)));
  }, [setEdges]);

  const handleEdgeDelete = useCallback((id: string) => {
    setEdges((eds) => eds.filter((e) => e.id !== id));
    setSelectedEdge(null);
  }, [setEdges]);

  const createStageNode = useCallback((stageType: StageType, position: { x: number; y: number }): Node => {
    const id = `stage_${Date.now()}`;
    const defaults = STAGE_DEFAULTS[stageType];
    return {
      id,
      type: 'stage',
      position,
      data: {
        stageKey: id,
        stageName: defaults.name,
        stageType,
        description: defaults.description,
        entryRules: {},
        exitRules: {},
        capabilities: stageType === 'NORMAL' ? [] : undefined,
        executionType: stageType === 'NORMAL' ? 'automatic' : undefined,
        llmAssist: stageType === 'NORMAL' ? false : undefined,
        promptTemplate: stageType === 'NORMAL' ? '' : undefined,
      },
    };
  }, []);

  const handleAddStageOfType = useCallback((stageType: StageType) => {
    const center = reactFlowInstance.project({ x: window.innerWidth / 2 - 80, y: window.innerHeight / 2 });
    const newNode = createStageNode(stageType, center);
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(newNode.id);
  }, [reactFlowInstance, setNodes, createStageNode]);

  // Drag-and-drop from palette to canvas
  const onDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback((e: DragEvent) => {
    e.preventDefault();
    if (readOnly) return;

    const stageType = e.dataTransfer.getData('application/reactflow-stage-type') as StageType;
    if (!stageType || !['START', 'NORMAL', 'END', 'DECISION'].includes(stageType)) return;

    const bounds = reactFlowWrapper.current?.getBoundingClientRect();
    if (!bounds) return;

    const position = reactFlowInstance.project({
      x: e.clientX - bounds.left,
      y: e.clientY - bounds.top,
    });

    const newNode = createStageNode(stageType, position);
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(newNode.id);
  }, [readOnly, reactFlowInstance, setNodes, createStageNode]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const graphJson = flowToGraph(nodes, edges);
      await updateJourneyVersion(journeyId, versionId, graphJson);
      setDirty(false);
      setStatusMsg({ ok: true, text: 'Saved!' });
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    setValidationResult(null);
    setStatusMsg(null);
    try {
      const result = await validateJourneyVersion(journeyId, versionId);
      setValidationResult(result);
      setStatusMsg({ ok: result.valid !== false, text: result.valid === false ? `${result.errors?.length || 0} error(s)` : 'Valid!' });
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setValidating(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setStatusMsg(null);
    try {
      await publishJourneyVersion(journeyId, versionId);
      const v = await fetchJourneyVersion(journeyId, versionId);
      setVersion(v);
      setStatusMsg({ ok: true, text: 'Published!' });
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteJourney = async () => {
    setDeleting(true);
    try {
      await deleteJourney(journeyId);
      router.push('/studio/journeys');
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  if (loading) return <div className="flex items-center justify-center h-screen text-slate-400">Loading editor...</div>;
  if (error) return <div className="flex items-center justify-center h-screen text-rose-400">{error}</div>;
  if (!version) return <div className="flex items-center justify-center h-screen text-slate-400">Version not found</div>;

  return (
    <div className="-m-6 flex flex-col" style={{ height: '100vh' }}>
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-700/50 bg-[#0d0f1c] z-10">
        <div className="flex items-center gap-3">
          <Link href={`/studio/journeys/${journeyId}`} className="text-slate-500 hover:text-slate-200 text-sm transition-colors">&larr;</Link>
          <span className="text-slate-200 font-semibold text-sm">{journey?.name}</span>
          <span className="text-slate-500 text-xs font-mono">v{version.version}</span>
          <StatusBadge value={version.status} />
          {dirty && <span className="text-amber-300 text-[10px] animate-pulse">Unsaved</span>}
          {statusMsg && (
            <span className={`text-xs ${statusMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{statusMsg.text}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!readOnly && <AddStageDropdown onAdd={handleAddStageOfType} />}
          {!readOnly && (
            <>
              <button onClick={handleSave} disabled={!dirty || saving}
                className="px-4 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold disabled:opacity-30 hover:bg-indigo-500 transition-colors">
                {saving ? '...' : 'Save'}
              </button>
              <button onClick={handleValidate} disabled={dirty || validating}
                className="px-4 py-1.5 rounded-md bg-amber-600 text-white text-xs font-semibold disabled:opacity-30 hover:bg-amber-500 transition-colors">
                {validating ? '...' : 'Validate'}
              </button>
              <button onClick={handlePublish} disabled={dirty || publishing}
                className="px-4 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold disabled:opacity-30 hover:bg-emerald-500 transition-colors">
                {publishing ? '...' : 'Publish'}
              </button>
            </>
          )}
          <button onClick={() => setShowDeleteConfirm(true)}
            className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium hover:bg-rose-500/20 transition-colors">
            Excluir
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Stage palette */}
        <StagePalette readOnly={readOnly} />

        {/* Center: Canvas */}
        <div className="flex-1 border-x border-slate-700/40" ref={reactFlowWrapper}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={readOnly ? undefined : onNodesChange}
            onEdgesChange={readOnly ? undefined : onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => { setSelectedNodeId(node.id); setSelectedEdge(null); }}
            onEdgeClick={(_, edge) => { setSelectedEdge(edge); setSelectedNodeId(null); }}
            onPaneClick={() => { setSelectedNodeId(null); setSelectedEdge(null); }}
            onDragOver={onDragOver}
            onDrop={onDrop}
            nodesDraggable={!readOnly}
            nodesConnectable={!readOnly}
            elementsSelectable={true}
            fitView
            snapToGrid
            snapGrid={[20, 20]}
            minZoom={0.3}
            maxZoom={2}
            style={{ background: '#1a1d2e' }}
          >
            <MiniMap
              nodeStrokeColor="#6366f1"
              nodeColor="#2d3154"
              maskColor="rgba(13, 15, 28, 0.7)"
              position="top-left"
              pannable
              zoomable
              style={{ background: '#141627', border: '1px solid rgba(100, 116, 139, 0.3)', borderRadius: 8, cursor: 'grab' }}
            />
            <Controls
              position="top-left"
              className="!bg-slate-800 !border-slate-600 !shadow-lg [&>button]:!bg-slate-800 [&>button]:!border-slate-600 [&>button]:!text-slate-300 [&>button:hover]:!bg-slate-700"
              style={{ top: 165 }}
            />
            <Background color="#334155" gap={20} size={1.5} />
          </ReactFlow>
        </div>

        {/* Right: Config panel */}
        {selectedNode && (
          <StageConfigPanel
            node={selectedNode}
            catalog={catalog}
            onUpdate={handleNodeUpdate}
            onClose={() => setSelectedNodeId(null)}
            onDelete={handleNodeDelete}
            readOnly={readOnly}
          />
        )}
      </div>

      {/* Transition modal */}
      {selectedEdge && (
        <TransitionConfigModal
          edge={selectedEdge}
          onUpdate={handleEdgeUpdate}
          onDelete={handleEdgeDelete}
          onClose={() => setSelectedEdge(null)}
          readOnly={readOnly}
        />
      )}

      {/* Delete journey confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-[#141627] border border-slate-700 rounded-xl p-5 w-96 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-slate-200">Excluir Jornada</h3>
            <p className="text-xs text-slate-400">Tem certeza que deseja excluir <strong className="text-slate-200">{journey?.name}</strong>? Esta ação não pode ser desfeita.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowDeleteConfirm(false)}
                className="px-3 py-1.5 rounded bg-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-600 transition-colors">
                Cancelar
              </button>
              <button onClick={handleDeleteJourney} disabled={deleting}
                className="px-3 py-1.5 rounded bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 transition-colors disabled:opacity-50">
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page wrapper ─────────────────────────────────────────────────────────── */

export default function JourneyEditorPage({ params }: { params: { journeyId: string } }) {
  return (
    <ReactFlowProvider>
      <EditorInner journeyId={params.journeyId} />
    </ReactFlowProvider>
  );
}
