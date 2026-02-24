'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchKnowledgeBases, createKnowledgeBase, deleteKnowledgeBase, fetchLlmResources } from '@/lib/api';
import { PageHeader } from '@/components/page-header';

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-slate-500/20 text-slate-400',
  ACTIVE: 'bg-emerald-500/20 text-emerald-400',
  ARCHIVED: 'bg-amber-500/20 text-amber-400',
};

export default function KnowledgeBasesPage() {
  const [filterDomain, setFilterDomain] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['kbList', filterDomain, filterStatus, search],
    queryFn: () => fetchKnowledgeBases({
      domain: filterDomain || undefined,
      status: filterStatus || undefined,
      q: search || undefined,
    }),
  });

  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [domains, setDomains] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '', description: '', domain: '', llm_resource_key: '',
    embedding_model: 'text-embedding-3-small', chunk_size: 500, chunk_overlap: 50,
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  useEffect(() => {
    fetchLlmResources().then(d => setLlmResources(d.items || [])).catch(() => {});
    fetch('/api/domains').then(r => r.json()).then(d => setDomains(Array.isArray(d) ? d : (d.items || []))).catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!createForm.name || !createForm.llm_resource_key) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createKnowledgeBase(createForm);
      query.refetch();
      setShowCreate(false);
      setCreateForm({ name: '', description: '', domain: '', llm_resource_key: '', embedding_model: 'text-embedding-3-small', chunk_size: 500, chunk_overlap: 50 });
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteKnowledgeBase(deleteTarget.id);
      query.refetch();
      setDeleteTarget(null);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const items = query.data?.items || [];

  return (
    <section className="space-y-5">
      <PageHeader title="Knowledge Bases" description="Bases de conhecimento com vetorizacao via pgvector para busca semantica" />

      {/* Toolbar */}
      <div className="card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
            {items.length} base{items.length !== 1 ? 's' : ''}
          </span>
          <input
            placeholder="Buscar..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-accent/60"
          />
          <select value={filterDomain} onChange={e => setFilterDomain(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">Todos Dominios</option>
            {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">Todos Status</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowHowItWorks(true)}
            className="px-4 py-2 rounded-md bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30 transition-colors"
          >
            How it Works
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            + Nova Base
          </button>
        </div>
      </div>

      {/* Table */}
      {query.isLoading ? (
        <div className="card p-6 text-center text-muted text-sm">Carregando...</div>
      ) : query.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Erro ao carregar knowledge bases.</div>
      ) : items.length === 0 ? (
        <div className="card p-6 text-center text-muted text-sm">Nenhuma knowledge base criada. Crie a primeira.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Dominio</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Documentos</th>
                <th className="px-4 py-3">Modelo</th>
                <th className="px-4 py-3">Criado</th>
                <th className="px-4 py-3 text-right">Acoes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((kb: any) => (
                <tr key={kb.id} className="hover:bg-surface-hover/50 transition-colors">
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/studio/knowledge-bases/${kb.id}`} className="text-accent-light hover:underline">{kb.name}</Link>
                    {kb.description && <p className="text-xs text-muted mt-0.5 truncate max-w-xs">{kb.description}</p>}
                  </td>
                  <td className="px-4 py-3 text-muted">{kb.domain || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${STATUS_COLORS[kb.status] || STATUS_COLORS.DRAFT}`}>
                      {kb.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">{kb.document_count || 0}</td>
                  <td className="px-4 py-3 font-mono text-xs text-cyan-400">{kb.embedding_model}</td>
                  <td className="px-4 py-3 text-muted text-xs">{new Date(kb.created_at).toLocaleDateString('pt-BR')}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link href={`/studio/knowledge-bases/${kb.id}`}
                        className="px-2.5 py-1 rounded-md bg-slate-600/30 text-slate-300 text-xs font-semibold hover:bg-slate-600/50 transition-colors">
                        Abrir
                      </Link>
                      <button
                        onClick={() => setDeleteTarget({ id: kb.id, name: kb.name })}
                        className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 transition-colors">
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-xl space-y-5" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-slate-100">Nova Knowledge Base</h2>

            {createError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{createError}</div>}

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Nome *</label>
                <input value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Ex: Suporte Fibra"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Descricao</label>
                <textarea value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                  rows={2} placeholder="Descricao da base de conhecimento..."
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60 resize-y" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Dominio</label>
                <select value={createForm.domain} onChange={e => setCreateForm(f => ({ ...f, domain: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  <option value="">Nenhum</option>
                  {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Recurso LLM *</label>
                <select value={createForm.llm_resource_key} onChange={e => setCreateForm(f => ({ ...f, llm_resource_key: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  <option value="">Selecionar...</option>
                  {llmResources.map((r: any) => (
                    <option key={r.resource_key} value={r.resource_key}>{r.resource_key} — {r.display_name || r.description?.slice(0, 40)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Modelo Embedding</label>
                <input value={createForm.embedding_model} onChange={e => setCreateForm(f => ({ ...f, embedding_model: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-xs text-muted block mb-1">Chunk Size</label>
                  <input type="number" value={createForm.chunk_size} onChange={e => setCreateForm(f => ({ ...f, chunk_size: Number(e.target.value) }))}
                    className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
                </div>
                <div className="flex-1">
                  <label className="text-xs text-muted block mb-1">Overlap</label>
                  <input type="number" value={createForm.chunk_overlap} onChange={e => setCreateForm(f => ({ ...f, chunk_overlap: Number(e.target.value) }))}
                    className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none" />
                </div>
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors">Cancelar</button>
              <button onClick={handleCreate} disabled={creating || !createForm.name || !createForm.llm_resource_key}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* How it Works Modal */}
      {showHowItWorks && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setShowHowItWorks(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-7 py-5 border-b border-border sticky top-0 bg-surface-raised z-10">
              <div>
                <h2 className="text-xl font-semibold text-slate-100">How it Works</h2>
                <p className="text-xs text-muted mt-1">Como funciona o sistema de Knowledge Base com RAG</p>
              </div>
              <button onClick={() => setShowHowItWorks(false)} className="text-muted hover:text-slate-200 text-2xl transition-colors">&times;</button>
            </div>

            <div className="px-7 py-6 space-y-6 text-sm text-slate-300 leading-relaxed">
              {/* Overview */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Visao Geral</h3>
                <p>
                  O sistema de Knowledge Base utiliza <strong className="text-cyan-400">RAG (Retrieval-Augmented Generation)</strong> para
                  permitir que agentes de IA acessem conhecimento especializado. Documentos sao carregados, fragmentados em chunks,
                  vetorizados e armazenados no PostgreSQL com a extensao <strong className="text-cyan-400">pgvector</strong> para busca por similaridade semantica.
                </p>
              </div>

              {/* Architecture Diagram */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Arquitetura</h3>
                <pre className="bg-[#0a0c16] border border-border rounded-xl px-5 py-4 text-[11px] leading-relaxed font-mono text-cyan-300 whitespace-pre overflow-x-auto">{`
  ┌────────────────────────────────────────────────────────────┐
  │                    Studio (Frontend)                       │
  │  ┌─────────┐  ┌──────────────┐  ┌──────────────────────┐  │
  │  │ Criar KB│  │Upload Docs   │  │ Buscar (Search)      │  │
  │  └────┬────┘  └──────┬───────┘  └──────────┬───────────┘  │
  └───────┼──────────────┼─────────────────────┼──────────────┘
          │              │                     │
          ▼              ▼                     ▼
  ┌────────────────────────────────────────────────────────────┐
  │                 Context Server (Backend)                    │
  │                                                            │
  │  POST /knowledge-bases     POST /documents    POST /search │
  │       │                         │                  │       │
  │       ▼                         ▼                  ▼       │
  │  ┌─────────┐            ┌─────────────┐    ┌───────────┐  │
  │  │ Cria KB │            │ Chunking    │    │ Embedding │  │
  │  │ no DB   │            │ (split text)│    │ da query  │  │
  │  └─────────┘            └──────┬──────┘    └─────┬─────┘  │
  │                                │                 │         │
  │                         ┌──────▼──────┐          │         │
  │                         │ Embedding   │          │         │
  │                         │ via LLM API │          │         │
  │                         │ (OpenAI)    │          │         │
  │                         └──────┬──────┘          │         │
  │                                │                 │         │
  │                                ▼                 ▼         │
  │                     ┌─────────────────────────────────┐    │
  │                     │  PostgreSQL + pgvector           │    │
  │                     │                                 │    │
  │                     │  kb_documents (original_content) │    │
  │                     │  kb_chunks (chunk + embedding)   │    │
  │                     │                                 │    │
  │                     │  SELECT por cosine similarity:   │    │
  │                     │  1 - (embedding <=> query_vec)   │    │
  │                     └─────────────────────────────────┘    │
  └────────────────────────────────────────────────────────────┘`}
                </pre>
              </div>

              {/* Pipeline Steps */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Pipeline de Ingestao</h3>
                <div className="space-y-3">
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-accent/20 text-accent-light flex items-center justify-center text-xs font-bold">1</span>
                    <div>
                      <p className="font-semibold text-slate-100">Upload do Documento</p>
                      <p className="text-muted">O usuario faz upload de um arquivo (.txt, .md, .pdf, .csv) ou cola texto diretamente. O conteudo original e armazenado na tabela <code className="text-cyan-400 bg-surface-hover px-1 rounded">kb_documents</code>.</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-accent/20 text-accent-light flex items-center justify-center text-xs font-bold">2</span>
                    <div>
                      <p className="font-semibold text-slate-100">Chunking (Fragmentacao)</p>
                      <p className="text-muted">O texto e dividido em fragmentos menores (chunks) com tamanho configuravel (padrao: 500 caracteres) e sobreposicao (overlap: 50 caracteres). A sobreposicao garante que contexto nao se perca nas bordas dos chunks.</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-accent/20 text-accent-light flex items-center justify-center text-xs font-bold">3</span>
                    <div>
                      <p className="font-semibold text-slate-100">Embedding (Vetorizacao)</p>
                      <p className="text-muted">Cada chunk e enviado para o modelo de embedding configurado (ex: <code className="text-cyan-400 bg-surface-hover px-1 rounded">text-embedding-3-small</code>) que retorna um vetor numerico de 1536 dimensoes representando o significado semantico do texto.</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-accent/20 text-accent-light flex items-center justify-center text-xs font-bold">4</span>
                    <div>
                      <p className="font-semibold text-slate-100">Armazenamento</p>
                      <p className="text-muted">Os chunks e seus vetores sao armazenados na tabela <code className="text-cyan-400 bg-surface-hover px-1 rounded">kb_chunks</code> usando a extensao pgvector do PostgreSQL, que suporta indices especializados para busca vetorial eficiente.</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Search / RAG */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Busca Semantica (RAG Retrieve)</h3>
                <div className="space-y-3">
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-violet-500/20 text-violet-300 flex items-center justify-center text-xs font-bold">1</span>
                    <div>
                      <p className="font-semibold text-slate-100">Query do Agente</p>
                      <p className="text-muted">O agente MCP ou usuario envia uma pergunta/consulta para <code className="text-cyan-400 bg-surface-hover px-1 rounded">POST /api/knowledge-bases/:kbId/search</code> com o campo <code className="text-cyan-400 bg-surface-hover px-1 rounded">query</code>.</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-violet-500/20 text-violet-300 flex items-center justify-center text-xs font-bold">2</span>
                    <div>
                      <p className="font-semibold text-slate-100">Embedding da Query</p>
                      <p className="text-muted">A pergunta e convertida em vetor usando o mesmo modelo de embedding da KB.</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-violet-500/20 text-violet-300 flex items-center justify-center text-xs font-bold">3</span>
                    <div>
                      <p className="font-semibold text-slate-100">Busca por Similaridade</p>
                      <p className="text-muted">O PostgreSQL calcula a <strong className="text-slate-100">distancia cosseno</strong> entre o vetor da query e todos os chunks armazenados, retornando os Top-K mais similares (padrao: 5).</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-violet-500/20 text-violet-300 flex items-center justify-center text-xs font-bold">4</span>
                    <div>
                      <p className="font-semibold text-slate-100">Contexto para IA</p>
                      <p className="text-muted">Os chunks retornados sao injetados como contexto no prompt do LLM, permitindo que a IA responda com base em conhecimento especifico da KB — e nao apenas do seu treinamento geral.</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* MCP Tool Integration */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Integracao com MCP (Tool)</h3>
                <p>Para usar a KB como ferramenta do agente MCP, registre uma capability com a seguinte configuracao:</p>
                <pre className="bg-[#0a0c16] border border-border rounded-xl px-5 py-4 text-[11px] leading-relaxed font-mono text-emerald-300 whitespace-pre overflow-x-auto mt-2">{`
  Tool: kb_search
  Endpoint: POST /api/knowledge-bases/{kbId}/search
  Body: { "query": "pergunta do cliente", "top_k": 5 }

  Resposta:
  {
    "results": [
      {
        "chunk_content": "Texto do trecho relevante...",
        "document_title": "Manual de Suporte",
        "similarity": 0.89
      },
      ...
    ]
  }`}
                </pre>
                <p className="text-muted mt-2">
                  O agente MCP automaticamente usa os resultados como contexto para formular respostas mais precisas e fundamentadas.
                </p>
              </div>

              {/* Configuration Tips */}
              <div>
                <h3 className="text-base font-semibold text-slate-100 mb-2">Configuracao Recomendada</h3>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-surface-hover/50 text-left">
                        <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">Parametro</th>
                        <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">Padrao</th>
                        <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">Recomendacao</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      <tr><td className="px-4 py-2.5 font-mono text-cyan-400">chunk_size</td><td className="px-4 py-2.5">500</td><td className="px-4 py-2.5 text-muted">300-800. Menor = mais preciso. Maior = mais contexto por chunk.</td></tr>
                      <tr><td className="px-4 py-2.5 font-mono text-cyan-400">chunk_overlap</td><td className="px-4 py-2.5">50</td><td className="px-4 py-2.5 text-muted">10-20% do chunk_size. Evita perder contexto nas bordas.</td></tr>
                      <tr><td className="px-4 py-2.5 font-mono text-cyan-400">embedding_model</td><td className="px-4 py-2.5">text-embedding-3-small</td><td className="px-4 py-2.5 text-muted">Bom custo-beneficio. Use text-embedding-3-large para maior precisao.</td></tr>
                      <tr><td className="px-4 py-2.5 font-mono text-cyan-400">top_k</td><td className="px-4 py-2.5">5</td><td className="px-4 py-2.5 text-muted">3-10. Mais resultados = mais contexto mas mais tokens consumidos.</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-10 h-10 rounded-full text-lg bg-rose-500/15 text-rose-400">!</span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">Excluir Knowledge Base</h3>
                <p className="text-muted text-xs mt-0.5">Todos os documentos serao removidos permanentemente.</p>
              </div>
            </div>
            <p className="text-slate-300 text-sm">
              Deseja excluir <span className="font-semibold text-rose-300">{deleteTarget.name}</span>?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleDelete} disabled={deleting}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold disabled:opacity-40 transition-colors">
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
