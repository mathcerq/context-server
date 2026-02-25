'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { HowItWorksTools } from '@/components/how-it-works-content';
import { SERVICES, type ServiceDef, type Endpoint } from '@/lib/api-catalog';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface ToolRow {
  tool_id: string;
  name: string;
  display_name: string;
  description: string;
  api_service: string;
  api_method: string;
  api_path: string;
  input_schema: Record<string, unknown>;
  output_description: string | null;
  required_roles: string[];
  status: 'DRAFT' | 'ACTIVE' | 'DEPRECATED';
  generated_by: string | null;
  created_at: string;
}

interface LLMResource {
  id: string;
  resourceKey: string;
  name: string;
  type: string;
  status: string;
}

/* ─── Constants ─────────────────────────────────────────────────────────────── */

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-amber-500/20 text-amber-300',
  ACTIVE: 'bg-emerald-500/20 text-emerald-300',
  DEPRECATED: 'bg-slate-500/20 text-slate-400',
};

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

const TABS = ['Tools', 'Chat', 'Generate Tools'] as const;
type Tab = typeof TABS[number];

/* ─── API helpers ───────────────────────────────────────────────────────────── */

const PROXY = '/api/proxy';

async function fetchTools(): Promise<ToolRow[]> {
  const res = await fetch(`${PROXY}/context/api/tools`);
  if (!res.ok) return [];
  return res.json();
}

async function fetchLLMResources(): Promise<LLMResource[]> {
  try {
    const res = await fetch(`${PROXY}/resource/api/resources?type=LLM_PROVIDER`, { headers: { 'x-role': 'admin' } });
    if (!res.ok) return [];
    const data = await res.json();
    return data.items || data || [];
  } catch { return []; }
}

async function deleteToolApi(toolId: string) {
  return fetch(`${PROXY}/context/api/tools/${toolId}`, { method: 'DELETE' });
}

async function updateToolStatus(toolId: string, status: string) {
  return fetch(`${PROXY}/context/api/tools/${toolId}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
}

/* ─── Tab 1: Tools List ─────────────────────────────────────────────────────── */

function ToolsTab({ tools, loading, onRefresh }: { tools: ToolRow[]; loading: boolean; onRefresh: () => void }) {
  const router = useRouter();

  const handleDelete = async (e: React.MouseEvent, toolId: string) => {
    e.stopPropagation();
    await deleteToolApi(toolId);
    onRefresh();
  };

  const handleStatusChange = async (e: React.MouseEvent, toolId: string, status: string) => {
    e.stopPropagation();
    await updateToolStatus(toolId, status);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">Tools</h3>
          <span className="text-muted text-xs">{tools.length} tools</span>
        </div>

        {loading ? (
          <div className="card p-8 text-center text-muted text-sm">Carregando tools...</div>
        ) : tools.length === 0 ? (
          <div className="card p-8 text-center text-muted text-sm">
            Nenhuma tool gerada ainda. Use a aba &quot;Generate Tools&quot; para criar tools a partir do catálogo de APIs.
          </div>
        ) : (
          <div className="space-y-3">
            {tools.map((tool) => (
              <div
                key={tool.tool_id}
                onClick={() => router.push(`/tech/tools/${tool.tool_id}`)}
                className="card overflow-hidden p-0 cursor-pointer hover:border-accent/40 transition-colors"
              >
                <div className="px-5 py-4 flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-slate-100 font-mono text-sm font-semibold">{tool.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_COLORS[tool.status]}`}>{tool.status}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${METHOD_COLORS[tool.api_method] ?? 'bg-slate-500/20 text-slate-300'}`}>{tool.api_method}</span>
                      <span className="text-muted text-xs font-mono">{tool.api_path}</span>
                    </div>
                    <p className="text-muted text-xs mt-1">{tool.display_name} — {tool.api_service}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {tool.status === 'DRAFT' && (
                      <button onClick={(e) => handleStatusChange(e, tool.tool_id, 'ACTIVE')} className="px-3 py-1.5 rounded text-xs font-semibold bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 transition-colors">
                        Ativar
                      </button>
                    )}
                    {tool.status === 'ACTIVE' && (
                      <button onClick={(e) => handleStatusChange(e, tool.tool_id, 'DEPRECATED')} className="px-3 py-1.5 rounded text-xs font-semibold bg-slate-500/20 text-slate-300 hover:bg-slate-500/30 transition-colors">
                        Depreciar
                      </button>
                    )}
                    <button onClick={(e) => handleDelete(e, tool.tool_id)} className="px-3 py-1.5 rounded text-xs font-semibold bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 transition-colors">
                      Excluir
                    </button>
                    <span className="text-muted text-xs">›</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 2: Generate Tools ─────────────────────────────────────────────────── */

interface SelectedEndpoint {
  service: string;
  method: string;
  path: string;
  description: string;
}

function GenerateToolsTab({ llmResources, onRefresh }: { llmResources: LLMResource[]; onRefresh: () => void }) {
  const [selectedLLM, setSelectedLLM] = useState('');
  const [selectedEndpoints, setSelectedEndpoints] = useState<SelectedEndpoint[]>([]);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ generated: unknown[]; saved: unknown[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filter only services with real API endpoints (not health-only)
  const apiServices = SERVICES.filter(s => s.endpoints.some(e => e.path !== '/health' && !e.path.startsWith('/health')));

  const toggleEndpoint = (svc: ServiceDef, ep: Endpoint) => {
    const key = `${svc.name}:${ep.method}:${ep.path}`;
    setSelectedEndpoints(prev => {
      const exists = prev.find(s => `${s.service}:${s.method}:${s.path}` === key);
      if (exists) return prev.filter(s => `${s.service}:${s.method}:${s.path}` !== key);
      return [...prev, { service: svc.name, method: ep.method, path: ep.path, description: ep.description }];
    });
  };

  const toggleService = (svc: ServiceDef) => {
    const svcEndpoints = svc.endpoints.filter(e => e.path !== '/health');
    const allSelected = svcEndpoints.every(ep =>
      selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path)
    );
    if (allSelected) {
      setSelectedEndpoints(prev => prev.filter(s => s.service !== svc.name));
    } else {
      const newOnes = svcEndpoints.filter(ep =>
        !selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path)
      ).map(ep => ({ service: svc.name, method: ep.method, path: ep.path, description: ep.description }));
      setSelectedEndpoints(prev => [...prev, ...newOnes]);
    }
  };

  const isEndpointSelected = (svc: ServiceDef, ep: Endpoint) =>
    selectedEndpoints.some(s => s.service === svc.name && s.method === ep.method && s.path === ep.path);

  const handleGenerate = async () => {
    if (!selectedLLM || selectedEndpoints.length === 0) return;
    setGenerating(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`${PROXY}/context/api/tools/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoints: selectedEndpoints, llmResourceKey: selectedLLM }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ? `${data.message}: ${data.error}` : (data.message || 'Generation failed'));
      setResult(data);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Select LLM */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">1</span>
          <h3 className="text-slate-200 text-sm font-semibold">Selecionar LLM</h3>
        </div>
        {llmResources.length === 0 ? (
          <p className="text-muted text-xs">Nenhum recurso LLM_PROVIDER cadastrado. Cadastre um em <span className="font-mono">Tech &gt; Resources</span> com tipo LLM_PROVIDER.</p>
        ) : (
          <select
            value={selectedLLM}
            onChange={(e) => setSelectedLLM(e.target.value)}
            className="rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors text-sm w-full max-w-md"
          >
            <option value="">Selecionar recurso LLM...</option>
            {llmResources.map(r => (
              <option key={r.resourceKey} value={r.resourceKey}>{r.name} ({r.resourceKey})</option>
            ))}
          </select>
        )}
      </div>

      {/* Step 2: Select API Endpoints */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">2</span>
            <h3 className="text-slate-200 text-sm font-semibold">Selecionar API Endpoints</h3>
          </div>
          <span className="text-muted text-xs">{selectedEndpoints.length} selecionados</span>
        </div>

        <div className="space-y-3 max-h-[500px] overflow-y-auto">
          {apiServices.map(svc => {
            const eps = svc.endpoints.filter(e => e.path !== '/health');
            const allSelected = eps.every(ep => isEndpointSelected(svc, ep));
            const someSelected = eps.some(ep => isEndpointSelected(svc, ep));

            return (
              <div key={svc.name} className="rounded-md border border-slate-600/40 bg-surface-hover overflow-hidden">
                <button
                  onClick={() => toggleService(svc)}
                  className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-surface-raised/40 transition-colors"
                >
                  <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${
                    allSelected ? 'bg-accent border-accent text-white' : someSelected ? 'bg-accent/30 border-accent text-accent' : 'border-border'
                  }`}>
                    {allSelected ? '✓' : someSelected ? '—' : ''}
                  </span>
                  <span className="text-slate-200 text-sm font-semibold">{svc.name}</span>
                  <span className="text-muted text-xs">{eps.length} endpoints</span>
                </button>
                <div className="border-t border-border divide-y divide-border">
                  {eps.map((ep, i) => {
                    const selected = isEndpointSelected(svc, ep);
                    return (
                      <button
                        key={i}
                        onClick={() => toggleEndpoint(svc, ep)}
                        className={`w-full text-left px-4 py-2 flex items-center gap-3 text-xs transition-colors ${selected ? 'bg-accent/5' : 'hover:bg-surface-raised/30'}`}
                      >
                        <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] ${selected ? 'bg-accent border-accent text-white' : 'border-border'}`}>
                          {selected ? '✓' : ''}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded font-bold font-mono min-w-[40px] text-center text-[10px] ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>{ep.method}</span>
                        <span className="text-slate-300 font-mono flex-1 min-w-0 truncate">{ep.path}</span>
                        <span className="text-muted hidden sm:block truncate max-w-[200px]">{ep.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 3: Generate */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-accent/20 text-accent text-xs font-bold flex items-center justify-center">3</span>
          <h3 className="text-slate-200 text-sm font-semibold">Gerar Tools com IA</h3>
        </div>

        <button
          onClick={handleGenerate}
          disabled={generating || !selectedLLM || selectedEndpoints.length === 0}
          className="px-5 py-2.5 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
        >
          {generating ? 'Gerando...' : `Gerar ${selectedEndpoints.length} Tool(s)`}
        </button>

        {error && <p className="text-rose-300 text-xs">{error}</p>}

        {result && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-emerald-300 text-xs font-semibold">Geradas com sucesso!</span>
              <span className="text-muted text-xs">{(result.saved as unknown[]).length} tools salvas</span>
            </div>
            <pre className="text-xs text-slate-200 bg-surface-hover rounded p-3 border border-slate-600/40 overflow-x-auto max-h-60 overflow-y-auto whitespace-pre-wrap">
              {JSON.stringify(result.generated, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Tab 3: Chat (MCP Test) ───────────────────────────────────────────────── */

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  action?: 'execute' | 'ask' | 'chat' | 'no_tool';
  toolCall?: {
    toolName: string;
    displayName?: string;
    method?: string;
    path?: string;
    parameters?: Record<string, unknown>;
    result?: Record<string, unknown> | unknown[];
    status?: number;
  };
}

function ChatTab({ llmResources }: { llmResources: LLMResource[] }) {
  const [selectedLLM, setSelectedLLM] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedResults, setExpandedResults] = useState<Set<number>>(new Set());
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const toggleResult = (idx: number) => {
    setExpandedResults(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !selectedLLM || sending) return;

    const userMsg: ChatMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const history = messages.map(m => ({ role: m.role, content: m.content }));
      const res = await fetch(`${PROXY}/context/api/tools/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, llmResourceKey: selectedLLM, history }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || data.message || 'Erro no chat');

      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: data.summary || 'Sem resposta.',
        action: data.action || 'chat',
      };

      if (data.action === 'execute' && data.toolName) {
        assistantMsg.toolCall = {
          toolName: data.toolName,
          displayName: data.displayName,
          method: data.method,
          path: data.path,
          parameters: data.parameters,
          result: data.result,
          status: data.status,
        };
      }

      setMessages(prev => {
        setExpandedResults(p => new Set([...p, prev.length + 1]));
        return [...prev, assistantMsg];
      });
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: `Erro: ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 280px)', minHeight: '400px' }}>
      {/* Header bar */}
      <div className="flex items-center gap-4 mb-4 p-3 rounded-lg bg-slate-800/60 border border-slate-700/50">
        <div className="flex items-center gap-2">
          <span className="text-lg">🤖</span>
          <span className="text-slate-200 text-sm font-semibold">MCP Tools Chat</span>
        </div>
        <div className="h-5 w-px bg-slate-600" />
        {llmResources.length === 0 ? (
          <span className="text-rose-400 text-xs">Nenhum LLM_PROVIDER cadastrado em Resources.</span>
        ) : (
          <select
            value={selectedLLM}
            onChange={(e) => setSelectedLLM(e.target.value)}
            className="rounded-md px-3 py-1.5 bg-slate-900 text-slate-100 border border-slate-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/60 focus:border-cyan-500/40 text-sm"
          >
            <option value="">Selecionar LLM...</option>
            {llmResources.map(r => (
              <option key={r.resourceKey} value={r.resourceKey}>{r.name}</option>
            ))}
          </select>
        )}
        {selectedLLM && (
          <span className="flex items-center gap-1.5 text-xs text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Conectado
          </span>
        )}
        {messages.length > 0 && (
          <button
            onClick={() => { setMessages([]); setExpandedResults(new Set()); }}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-700/60 border border-slate-600/50 text-slate-400 text-xs hover:text-slate-100 hover:border-slate-500 transition-colors"
          >
            Limpar
          </button>
        )}
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1 mb-4 rounded-lg bg-slate-900/40 border border-slate-700/30 p-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center space-y-5 max-w-lg">
              <div className="space-y-2">
                <p className="text-slate-300 text-base font-medium">Teste suas MCP Tools com linguagem natural</p>
                <p className="text-slate-500 text-xs">Selecione um LLM acima e digite um comando. A IA vai identificar a tool correta e executar.</p>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-slate-500 text-[10px] uppercase tracking-wider font-semibold">Exemplos</span>
                {[
                  { icon: '👤', text: 'Listar o cliente com CPF 123.456.789-01' },
                  { icon: '📋', text: 'Listar todos os clientes' },
                  { icon: '🤖', text: 'Listar todos os assistentes' },
                ].map((ex, i) => (
                  <button
                    key={i}
                    onClick={() => setInput(ex.text)}
                    className="flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-800/80 border border-slate-700/60 text-sm text-slate-300 hover:text-white hover:border-cyan-500/40 hover:bg-slate-800 transition-all text-left"
                  >
                    <span className="text-lg">{ex.icon}</span>
                    <span>{ex.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-xl px-4 py-3 ${
              msg.role === 'user'
                ? 'bg-cyan-600/20 border border-cyan-500/30 text-white'
                : 'bg-slate-800/80 border border-slate-700/60 text-slate-100'
            }`}>
              {/* Source indicator */}
              {msg.role === 'assistant' && msg.toolCall && (
                <div className="flex items-center gap-2 mb-2.5 pb-2.5 border-b border-emerald-500/20 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">TOOL EXECUTED</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${METHOD_COLORS[msg.toolCall.method || 'GET'] ?? 'bg-slate-500/20 text-slate-300'}`}>
                    {msg.toolCall.method}
                  </span>
                  <span className="text-cyan-300 font-mono text-xs font-semibold">{msg.toolCall.toolName}</span>
                  <span className="text-slate-500 text-[10px] font-mono">{msg.toolCall.path}</span>
                  {msg.toolCall.status && (
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${msg.toolCall.status < 300 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {msg.toolCall.status}
                    </span>
                  )}
                </div>
              )}
              {msg.role === 'assistant' && !msg.toolCall && msg.action === 'no_tool' && (
                <div className="flex items-center gap-2 mb-2.5 pb-2.5 border-b border-rose-500/20">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300">SEM TOOL</span>
                  <span className="text-[10px] text-rose-400/60">Nenhuma tool disponível para esta solicitação</span>
                </div>
              )}
              {msg.role === 'assistant' && !msg.toolCall && msg.action === 'ask' && (
                <div className="flex items-center gap-2 mb-2.5 pb-2.5 border-b border-blue-500/20">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300">DADOS NECESSÁRIOS</span>
                  <span className="text-[10px] text-blue-400/60">A tool precisa de mais informações</span>
                </div>
              )}
              {msg.role === 'assistant' && !msg.toolCall && msg.action !== 'no_tool' && msg.action !== 'ask' && (
                <div className="flex items-center gap-2 mb-2.5 pb-2.5 border-b border-amber-500/20">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">LLM ONLY</span>
                  <span className="text-[10px] text-amber-400/60">Nenhuma tool foi executada — resposta gerada pela LLM</span>
                </div>
              )}

              {/* Message text */}
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>

              {/* Tool result (collapsible) */}
              {msg.toolCall?.result && (
                <div className="mt-3">
                  <button
                    onClick={() => toggleResult(idx)}
                    className="flex items-center gap-2 text-xs text-cyan-400 hover:text-cyan-300 transition-colors font-medium"
                  >
                    <span className={`transition-transform text-[10px] ${expandedResults.has(idx) ? 'rotate-90' : ''}`}>▶</span>
                    {expandedResults.has(idx) ? 'Ocultar resultado' : 'Ver resultado JSON'}
                  </button>
                  {expandedResults.has(idx) && (
                    <pre className="mt-2 text-[11px] text-slate-200 bg-slate-950 rounded-lg p-3 border border-slate-700/60 overflow-x-auto max-h-80 overflow-y-auto whitespace-pre-wrap">
                      {JSON.stringify(msg.toolCall.result, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </span>
                <span className="text-slate-400 text-xs">Analisando e executando tool...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Input bar */}
      <div className="flex gap-2 p-3 rounded-lg bg-slate-800/60 border border-slate-700/50">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder={selectedLLM ? 'Ex: Listar todos os clientes...' : 'Selecione um LLM acima para começar'}
          disabled={!selectedLLM || sending}
          className="flex-1 rounded-lg px-4 py-2.5 bg-slate-900 text-white placeholder:text-slate-500 border border-slate-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/60 focus:border-cyan-500/40 transition-all text-sm disabled:opacity-30"
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || !selectedLLM || sending}
          className="px-6 py-2.5 rounded-lg bg-cyan-600 text-white text-sm font-semibold disabled:opacity-30 disabled:bg-slate-600 hover:bg-cyan-500 transition-all"
        >
          {sending ? '...' : 'Enviar'}
        </button>
      </div>
    </div>
  );
}

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function MCPToolsPage() {
  const [tab, setTab] = useState<Tab>('Tools');
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [llmResources, setLLMResources] = useState<LLMResource[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [t, r] = await Promise.all([fetchTools(), fetchLLMResources()]);
    setTools(t);
    setLLMResources(r);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP Tools"
        description="Tools (conectores técnicos de API), geração com IA, e composição em Capabilities de negócio."
        actions={<HowItWorksTools />}
      />

      {/* Stats row */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Tools:</span>{' '}
          <span className="text-slate-200 font-semibold">{tools.length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">Active:</span>{' '}
          <span className="text-emerald-300 font-semibold">{tools.filter(t => t.status === 'ACTIVE').length}</span>
        </div>
        <div className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="text-muted">LLM Resources:</span>{' '}
          <span className="text-slate-200 font-semibold">{llmResources.length}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-surface-raised rounded-md p-1 border border-border w-fit">
        {TABS.map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded text-sm font-semibold transition-colors ${
              tab === t ? 'bg-accent text-white' : 'text-muted hover:text-slate-200'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'Tools' && <ToolsTab tools={tools} loading={loading} onRefresh={loadData} />}
      {tab === 'Chat' && <ChatTab llmResources={llmResources} />}
      {tab === 'Generate Tools' && <GenerateToolsTab llmResources={llmResources} onRefresh={loadData} />}
    </div>
  );
}
