import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Database,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getStoredUser, hasPermission } from '../utils/permissions';

interface DocumentRow {
  id: number;
  title: string;
  filename: string;
  file_type: string;
  file_size: number;
  category: string;
  chunk_count: number;
  vector_store: string;
  status: string;
  created_at: string | null;
}

interface VectorMatch {
  chunk_id: number;
  document_id: number;
  document_title: string;
  filename: string;
  category: string;
  chunk_index: number;
  score: number;
  content: string;
}

const CATEGORIES = ['General', 'RERA & Legal', 'Projects & Brochures', 'Pricing & Policies', 'FAQ'];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentsManager: React.FC = () => {
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [matches, setMatches] = useState<VectorMatch[]>([]);

  const getHeaders = (json = true) => {
    const token = localStorage.getItem('access_token');
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/documents', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setDocs(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}:${f.size}:${f.lastModified}`));
      const merged = [...prev];
      for (const f of picked) {
        const key = `${f.name}:${f.size}:${f.lastModified}`;
        if (!existingKeys.has(key)) {
          merged.push(f);
          existingKeys.add(key);
        }
      }
      return merged;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setBanner({
        type: 'error',
        text: 'Please select one or more PDF, TXT, MD, CSV, JSON, or image files.',
      });
      return;
    }

    setUploading(true);
    setBanner(null);
    try {
      const formData = new FormData();
      if (title.trim()) formData.append('title', title.trim());
      formData.append('category', category);

      const isBatch = selectedFiles.length > 1;
      if (isBatch) {
        for (const f of selectedFiles) {
          formData.append('files', f);
        }
      } else {
        formData.append('file', selectedFiles[0]);
      }

      const endpoint = isBatch ? '/v1/documents/upload-batch' : '/v1/documents/upload';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getHeaders(false),
        body: formData,
      });

      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }

      if (!res.ok) {
        const errMsg =
          data?.detail ||
          (rawText && rawText.length < 300 ? rawText : null) ||
          `Upload failed (HTTP ${res.status}).`;
        setBanner({ type: 'error', text: errMsg });
        return;
      }

      if (isBatch) {
        const uploadedCount = data?.total_uploaded ?? data?.uploaded?.length ?? 0;
        const failedList: Array<{ filename: string; error: string }> = data?.failed || [];
        const totalChunks = (data?.uploaded || []).reduce(
          (sum: number, d: any) => sum + (Number(d?.chunk_count) || 0),
          0
        );
        const failNote =
          failedList.length > 0
            ? ` (${failedList.length} failed: ${failedList.map((f) => `${f.filename} - ${f.error}`).join('; ')})`
            : '';
        setBanner({
          type: failedList.length > 0 && uploadedCount === 0 ? 'error' : 'success',
          text: `${uploadedCount} document(s) indexed (${totalChunks} total chunks).${failNote}`,
        });
      } else {
        setBanner({
          type: 'success',
          text: `Document "${data?.document?.title}" indexed into ${data?.document?.vector_store} (${data?.document?.chunk_count} chunks).`,
        });
      }

      setTitle('');
      setSelectedFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDocuments();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message ? `Upload error: ${err.message}` : 'Network error while uploading document.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: DocumentRow) => {
    const res = await fetch(`/v1/documents/${doc.id}`, {
      method: 'DELETE',
      headers: getHeaders(false),
    });
    if (res.ok) {
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setBanner({ type: 'success', text: `Deleted "${doc.title}" from Vector DB.` });
    }
  };

  const handleVectorSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch('/v1/documents/search', {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({ query: searchQuery.trim(), top_k: 5 }),
      });
      if (res.ok) {
        const data = await res.json();
        setMatches(data.matches || []);
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Database className="h-3.5 w-3.5" />
            Knowledge Base
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            Documents &amp; Knowledge Base
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload property brochures, RERA guidelines, and policies for AI search.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDocuments}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Upload + Vector Search Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Form */}
        <form
          onSubmit={handleUpload}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Upload className="h-4 w-4 text-indigo-600" />
            Upload Document to Vector DB
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Document Title (optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Alwar RERA Guidelines"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Files (.pdf, .txt, .md, .csv, .json, .png, .jpg) — Multiple supported
            </label>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-3 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
            />
            {selectedFiles.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span>{selectedFiles.length} file(s) selected</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFiles([])}
                    className="text-red-500 hover:text-red-600 cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {selectedFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${f.size}-${f.lastModified}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {f.name}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          ({formatBytes(f.size)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(idx)}
                        className="text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                        title="Remove file"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={uploading || selectedFiles.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading
              ? `Chunking & Indexing (${selectedFiles.length})...`
              : selectedFiles.length > 1
              ? `Upload & Index (${selectedFiles.length} Files)`
              : 'Upload & Index'}
          </button>
        </form>

        {/* Semantic Vector Search Tester */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500" />
            Test Vector Similarity Search
          </h2>

          <form onSubmit={handleVectorSearch} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ask a question to test retrieved document chunks..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Search
            </button>
          </form>

          <div className="max-h-56 overflow-y-auto space-y-2.5">
            {matches.length === 0 ? (
              <p className="text-xs text-slate-400">
                Run a semantic query to inspect top-ranked chunks stored in the Vector DB.
              </p>
            ) : (
              matches.map((m) => (
                <div
                  key={m.chunk_id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-600 dark:text-indigo-300">
                      {m.document_title} (Chunk #{m.chunk_index + 1})
                    </span>
                    <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Score: {m.score}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 line-clamp-3">{m.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Indexed Documents Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Indexed Documents ({docs.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Document</th>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Size</th>
                <th className="px-5 py-3">Chunks</th>
                <th className="px-5 py-3">Vector Store</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-400">
                    {loading ? 'Loading documents...' : 'No documents uploaded yet.'}
                  </td>
                </tr>
              ) : (
                docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <FileText className="h-4 w-4 text-indigo-500 shrink-0" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{doc.title}</p>
                          <p className="text-xs text-slate-400">{doc.filename}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      {doc.category}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      {formatBytes(doc.file_size)}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {doc.chunk_count}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        {doc.vector_store}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {hasPermission(getStoredUser(), 'settings', 'edit_settings') ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Read Only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default DocumentsManager;
