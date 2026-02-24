'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import {
  fetchKnowledgeBase, updateKnowledgeBase, deleteKnowledgeBase,
  uploadKBDocument, indexKBDocument, indexAllKBDocuments, deleteKBDocument,
  searchKnowledgeBase, fetchLlmResources, fetchKBDocument,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-slate-500/20 text-slate-400',
  ACTIVE: 'bg-emerald-500/20 text-emerald-400',
  ARCHIVED: 'bg-amber-500/20 text-amber-400',
};

const DOC_STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-500/20 text-amber-400',
  INDEXED: 'bg-emerald-500/20 text-emerald-400',
  FAILED: 'bg-rose-500/20 text-rose-400',
};

export default function KnowledgeBaseDetailPage() {
  const { kbId } = useParams<{ kbId: string }>();
  const router = useRouter();

  const query = useQuery({
    queryKey: ['kbDetail', kbId],
    queryFn: () => fetchKnowledgeBase(kbId),
  });

  // Upload document state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadTab, setUploadTab] = useState<'text' | 'file'>('text');
  const [docTitle, setDocTitle] = useState('');
  const [docContent, setDocContent] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Indexing state
  const [indexingDoc, setIndexingDoc] = useState<string | null>(null);
  const [indexingAll, setIndexingAll] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[] | null>(null);

  // Edit state
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  // Delete state
  const [showDeleteKB, setShowDeleteKB] = useState(false);
  const [deletingKB, setDeletingKB] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<string | null>(null);

  // Document viewer state
  const [viewDoc, setViewDoc] = useState<any | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  const kb = query.data;
  const documents = query.data?.documents || [];
  const stats = query.data?.stats;

  const handleUpload = async () => {
    if (!docTitle.trim()) return;
    setUploading(true);
    setUploadError(null);
    try {
      if (uploadTab === 'text') {
        if (!docContent.trim()) return;
        await uploadKBDocument(kbId, { title: docTitle.trim(), content: docContent.trim(), source_type: 'MANUAL' });
      } else {
        if (!docFile) return;
        const text = await docFile.text();
        const sourceType = docFile.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'TXT';
        await uploadKBDocument(kbId, { title: docTitle.trim(), content: text, source_type: sourceType });
      }
      query.refetch();
      setShowUpload(false);
      setDocTitle('');
      setDocContent('');
      setDocFile(null);
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleIndex = async (docId: string) => {
    setIndexingDoc(docId);
    try {
      await indexKBDocument(kbId, docId);
      query.refetch();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setIndexingDoc(null);
    }
  };

  const handleIndexAll = async () => {
    setIndexingAll(true);
    try {
      await indexAllKBDocuments(kbId);
      query.refetch();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setIndexingAll(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await searchKnowledgeBase(kbId, searchQuery.trim(), 5);
      setSearchResults(res.results || []);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const handleEdit = async () => {
    setSaving(true);
    try {
      await updateKnowledgeBase(kbId, editForm);
      query.refetch();
      setShowEdit(false);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKB = async () => {
    setDeletingKB(true);
    try {
      await deleteKnowledgeBase(kbId);
      router.push('/studio/knowledge-bases');
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setDeletingKB(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    setDeletingDoc(docId);
    try {
      await deleteKBDocument(kbId, docId);
      query.refetch();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setDeletingDoc(null);
    }
  };

  const openEdit = () => {
    if (!kb) return;
    setEditForm({ name: kb.name, description: kb.description || '', domain: kb.domain || '', status: kb.status });
    setShowEdit(true);
  };

  const handleViewDoc = async (docId: string) => {
    setLoadingDoc(true);
    try {
      const doc = await fetchKBDocument(kbId, docId);
      setViewDoc(doc);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setLoadingDoc(false);
    }
  };

  if (query.isLoading) return <div className="card p-6 text-center text-muted text-sm">Carregando...</div>;
  if (query.isError || !kb) return <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Knowledge base nao encontrada.</div>;

  const pendingCount = stats?.PENDING || 0;
  const indexedCount = stats?.INDEXED || 0;
  const failedCount = stats?.FAILED || 0;

  return (
    <section className="space-y-5">
      <PageHeader
        title={kb.name}
        description={kb.description || 'Knowledge Base'}
        actions={
          <div className="flex items-center gap-2">
            <Link href="/studio/knowledge-bases" className="px-3 py-1.5 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border hover:bg-surface-raised/80 transition-colors">
              Voltar
            </Link>
            <button onClick={openEdit} className="px-3 py-1.5 rounded-lg bg-slate-600/30 text-slate-300 text-xs font-semibold hover:bg-slate-600/50 transition-colors">
              Editar
            </button>
            <button onClick={() => setShowDeleteKB(true)} className="px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 transition-colors">
              Excluir
            </button>
          </div>
        }
      />

      {/* Info Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4">
          <p className="text-xs text-muted uppercase tracking-wide">Status</p>
          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold mt-1 inline-block ${STATUS_COLORS[kb.status] || STATUS_COLORS.DRAFT}`}>{kb.status}</span>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted uppercase tracking-wide">Dominio</p>
          <p className="text-sm text-slate-100 mt-1">{kb.domain || '—'}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted uppercase tracking-wide">Modelo</p>
          <p className="text-sm text-cyan-400 font-mono mt-1">{kb.embedding_model}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted uppercase tracking-wide">Chunk</p>
          <p className="text-sm text-slate-100 mt-1">{kb.chunk_size} tokens / {kb.chunk_overlap} overlap</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-emerald-400">{indexedCount}</p>
          <p className="text-xs text-muted">Indexados</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-amber-400">{pendingCount}</p>
          <p className="text-xs text-muted">Pendentes</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-rose-400">{failedCount}</p>
          <p className="text-xs text-muted">Falhas</p>
        </div>
      </div>

      {/* Semantic Search */}
      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-200">Busca Semantica</h3>
        <div className="flex gap-2">
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
            placeholder="Ex: como resetar modem..."
            className="flex-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
          />
          <button onClick={handleSearch} disabled={searching || !searchQuery.trim()}
            className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
            {searching ? 'Buscando...' : 'Buscar'}
          </button>
        </div>
        {searchResults && (
          <div className="space-y-2 mt-3">
            {searchResults.length === 0 ? (
              <p className="text-xs text-muted">Nenhum resultado encontrado.</p>
            ) : (
              searchResults.map((r: any, i: number) => (
                <div key={i} className="rounded-lg bg-surface p-3 border border-border">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-accent-light">{r.title}</span>
                    <span className="text-[10px] font-mono text-emerald-400">
                      {(r.similarity * 100).toFixed(1)}% similar
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">{r.chunk_content}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Documents */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">Documentos ({documents.length})</h3>
          <div className="flex gap-2">
            {pendingCount > 0 && (
              <button onClick={handleIndexAll} disabled={indexingAll}
                className="px-3 py-1.5 rounded-md bg-emerald-600/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/40 disabled:opacity-40 transition-colors">
                {indexingAll ? 'Indexando...' : `Indexar Todos (${pendingCount})`}
              </button>
            )}
            <button onClick={() => setShowUpload(true)}
              className="px-3 py-1.5 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity">
              + Documento
            </button>
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="p-6 text-center text-muted text-sm">Nenhum documento adicionado.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Titulo</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Chunks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Criado</th>
                <th className="px-4 py-3 text-right">Acoes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {documents.map((doc: any) => {
                const isIndexing = indexingDoc === doc.id;
                const isDeleting = deletingDoc === doc.id;
                return (
                  <tr key={doc.id} className="hover:bg-surface-hover/50 transition-colors">
                    <td className="px-4 py-3 font-medium">
                      <button onClick={() => handleViewDoc(doc.id)} disabled={loadingDoc}
                        className="text-accent-light hover:underline text-left">
                        {doc.title}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted text-xs">{doc.source_type || 'MANUAL'}</td>
                    <td className="px-4 py-3 text-center">{doc.total_chunks}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${DOC_STATUS_COLORS[doc.status] || DOC_STATUS_COLORS.PENDING}`}>
                        {doc.status}
                      </span>
                      {doc.error_message && <p className="text-[10px] text-rose-400 mt-0.5 truncate max-w-xs">{doc.error_message}</p>}
                    </td>
                    <td className="px-4 py-3 text-muted text-xs">{new Date(doc.created_at).toLocaleDateString('pt-BR')}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {doc.status === 'PENDING' && (
                          <button onClick={() => handleIndex(doc.id)} disabled={isIndexing}
                            className="px-2.5 py-1 rounded-md bg-emerald-600/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/40 disabled:opacity-40 transition-colors">
                            {isIndexing ? 'Indexando...' : 'Indexar'}
                          </button>
                        )}
                        {doc.status === 'FAILED' && (
                          <button onClick={() => handleIndex(doc.id)} disabled={isIndexing}
                            className="px-2.5 py-1 rounded-md bg-amber-600/20 text-amber-300 text-xs font-semibold hover:bg-amber-600/40 disabled:opacity-40 transition-colors">
                            {isIndexing ? 'Reindexando...' : 'Reindexar'}
                          </button>
                        )}
                        <button onClick={() => handleDeleteDoc(doc.id)} disabled={isDeleting}
                          className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors">
                          {isDeleting ? '...' : 'Excluir'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Upload Document Modal */}
      {showUpload && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setShowUpload(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-xl space-y-5" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-slate-100">Adicionar Documento</h2>

            {uploadError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{uploadError}</div>}

            <div>
              <label className="text-xs text-muted block mb-1">Titulo *</label>
              <input value={docTitle} onChange={e => setDocTitle(e.target.value)}
                placeholder="Ex: FAQ Suporte Fibra"
                className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
            </div>

            {/* Tabs */}
            <div className="flex gap-1 border-b border-border">
              <button onClick={() => setUploadTab('text')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition ${uploadTab === 'text' ? 'border-accent text-accent-light' : 'border-transparent text-muted hover:text-slate-300'}`}>
                Texto
              </button>
              <button onClick={() => setUploadTab('file')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition ${uploadTab === 'file' ? 'border-accent text-accent-light' : 'border-transparent text-muted hover:text-slate-300'}`}>
                Arquivo
              </button>
            </div>

            {uploadTab === 'text' ? (
              <div>
                <label className="text-xs text-muted block mb-1">Conteudo *</label>
                <textarea value={docContent} onChange={e => setDocContent(e.target.value)}
                  rows={8} placeholder="Cole o conteudo do documento aqui..."
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60 resize-y font-mono" />
              </div>
            ) : (
              <div>
                <label className="text-xs text-muted block mb-1">Arquivo (TXT) *</label>
                <input type="file" accept=".txt,.text,.md,.csv" onChange={e => setDocFile(e.target.files?.[0] || null)}
                  className="w-full text-sm text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-accent/20 file:text-accent-light hover:file:bg-accent/30" />
                {docFile && <p className="text-xs text-muted mt-1">{docFile.name} ({(docFile.size / 1024).toFixed(1)} KB)</p>}
              </div>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowUpload(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleUpload}
                disabled={uploading || !docTitle.trim() || (uploadTab === 'text' ? !docContent.trim() : !docFile)}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {uploading ? 'Enviando...' : 'Adicionar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit KB Modal */}
      {showEdit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setShowEdit(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Editar Knowledge Base</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted block mb-1">Nome</label>
                <input value={editForm.name || ''} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Descricao</label>
                <textarea value={editForm.description || ''} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
                  rows={2} className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none resize-y" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Status</label>
                <select value={editForm.status || 'DRAFT'} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowEdit(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleEdit} disabled={saving}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Viewer Modal */}
      {viewDoc && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setViewDoc(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-3xl space-y-4 max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-100 truncate">{viewDoc.title}</h2>
              <button onClick={() => setViewDoc(null)} className="text-muted hover:text-slate-300 text-lg leading-none">&times;</button>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted">
              <span className={`px-2 py-0.5 rounded-full font-semibold ${DOC_STATUS_COLORS[viewDoc.status] || DOC_STATUS_COLORS.PENDING}`}>{viewDoc.status}</span>
              <span>Tipo: {viewDoc.source_type || 'MANUAL'}</span>
              <span>Chunks: {viewDoc.total_chunks}</span>
              <span>Tokens: ~{viewDoc.token_count}</span>
            </div>

            <div className="flex-1 overflow-y-auto rounded-lg bg-surface border border-border p-4">
              <pre className="text-sm text-slate-300 whitespace-pre-wrap font-mono leading-relaxed">
                {viewDoc.original_content || viewDoc.chunk_content || '(sem conteudo)'}
              </pre>
            </div>

            {viewDoc.chunks && viewDoc.chunks.length > 1 && (
              <details className="text-xs">
                <summary className="text-muted cursor-pointer hover:text-slate-300 font-semibold">
                  Ver {viewDoc.chunks.length} chunks individuais
                </summary>
                <div className="mt-2 space-y-2 max-h-60 overflow-y-auto">
                  {viewDoc.chunks.map((c: any) => (
                    <div key={c.id} className="rounded-lg bg-surface border border-border p-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-muted">Chunk {c.chunk_index + 1}/{viewDoc.total_chunks}</span>
                        <span className={`px-1.5 py-0.5 rounded-full font-semibold ${DOC_STATUS_COLORS[c.status] || DOC_STATUS_COLORS.PENDING}`}>{c.status}</span>
                      </div>
                      <p className="text-slate-400 whitespace-pre-wrap font-mono">{c.chunk_content}</p>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className="flex justify-end pt-2">
              <button onClick={() => setViewDoc(null)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Fechar</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete KB Confirmation */}
      {showDeleteKB && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowDeleteKB(false)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-10 h-10 rounded-full text-lg bg-rose-500/15 text-rose-400">!</span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">Excluir Knowledge Base</h3>
                <p className="text-muted text-xs mt-0.5">Esta acao nao pode ser desfeita.</p>
              </div>
            </div>
            <p className="text-slate-300 text-sm">
              Deseja excluir <span className="font-semibold text-rose-300">{kb.name}</span> e todos os seus documentos?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button onClick={() => setShowDeleteKB(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold border border-border">Cancelar</button>
              <button onClick={handleDeleteKB} disabled={deletingKB}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold disabled:opacity-40 transition-colors">
                {deletingKB ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
