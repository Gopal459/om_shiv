import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';

interface GuideSource {
  id: number;
  code: string;
  category_no: number;
  category_name: string;
  name: string;
  department: string;
  url: string;
  mode: 'MONITOR_A' | 'ONE_TIME_B' | 'LIVE_LINK_C' | 'MANUAL_D';
  frequency: string;
  parser_type: string;
  is_priority_phase1: boolean;
  is_active: boolean;
  health_status: string;
  last_checked_at: string | null;
  last_error: string | null;
}

interface GuideDoc {
  id: number;
  title: string;
  filename: string;
  category: string;
  department: string | null;
  subject: string | null;
  issue_date: string | null;
  effective_date: string | null;
  source_url: string | null;
  rule_status: 'PENDING_APPROVAL' | 'ACTIVE' | 'SUPERSEDED' | 'REJECTED';
  ocr_used: boolean;
  chunk_count: number;
  raw_extracted_text?: string;
  created_at: string | null;
}

interface UnansweredQuery {
  id: number;
  query_text: string;
  detected_language: string;
  reason: string;
  user_name: string | null;
  user_phone: string | null;
  status: 'OPEN' | 'ANSWERED' | 'DISMISSED';
  team_notes: string | null;
  created_at: string | null;
}

type TabKey = 'approvals' | 'sources' | 'digest' | 'unanswered';

const MODE_LABELS: Record<string, { label: string; cls: string }> = {
  MONITOR_A: { label: 'A: Monitor', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  ONE_TIME_B: { label: 'B: One-Time', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  LIVE_LINK_C: { label: 'C: Live Link', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  MANUAL_D: { label: 'D: Manual / CAPTCHA', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
};

export const PropiraGuideManager: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('approvals');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Approvals state
  const [docStatusFilter, setDocStatusFilter] = useState<string>('PENDING_APPROVAL');
  const [docs, setDocs] = useState<GuideDoc[]>([]);
  const [activeDocsForSupersede, setActiveDocsForSupersede] = useState<GuideDoc[]>([]);
  const [docCounts, setDocCounts] = useState({ PENDING_APPROVAL: 0, ACTIVE: 0, SUPERSEDED: 0, REJECTED: 0 });
  const [editingDoc, setEditingDoc] = useState<GuideDoc | null>(null);
  const [approveForm, setApproveForm] = useState({
    title: '',
    department: '',
    subject: '',
    issue_date: '',
    effective_date: '',
    supersedes_document_id: '',
    edited_text: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Sources state
  const [sources, setSources] = useState<GuideSource[]>([]);
  const [modeFilter, setModeFilter] = useState<string>('ALL');
  const [healthFilter, setHealthFilter] = useState<string>('ALL');
  const [crawlingCode, setCrawlingCode] = useState<string | null>(null);

  // Digest state
  const [digestText, setDigestText] = useState<string>('');
  const [digestTime, setDigestTime] = useState<string | null>(null);

  // Unanswered state
  const [unanswered, setUnanswered] = useState<UnansweredQuery[]>([]);

  const getHeaders = (json = true) => {
    const token = localStorage.getItem('access_token');
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const [res, activeRes] = await Promise.all([
        fetch(`/v1/admin/guide/approvals?rule_status=${docStatusFilter}`, { headers: getHeaders(false) }),
        fetch(`/v1/admin/guide/approvals?rule_status=ACTIVE`, { headers: getHeaders(false) }),
      ]);
      if (res.ok) {
        const data = await res.json();
        setDocs(data.items || []);
        if (data.counts) setDocCounts(data.counts);
      }
      if (activeRes.ok) {
        const activeData = await activeRes.json();
        setActiveDocsForSupersede(activeData.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [docStatusFilter]);

  const loadSources = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/guide/sources', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setSources(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDigest = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/guide/digest/latest', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setDigestText(data.morning_digest_text || '');
        setDigestTime(data.generated_at || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUnanswered = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/guide/unanswered?status=ALL', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setUnanswered(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'approvals') void loadApprovals();
    else if (activeTab === 'sources') void loadSources();
    else if (activeTab === 'digest') void loadDigest();
    else if (activeTab === 'unanswered') void loadUnanswered();
  }, [activeTab, loadApprovals, loadSources, loadDigest, loadUnanswered]);

  const openApproveModal = (doc: GuideDoc) => {
    setEditingDoc(doc);
    setApproveForm({
      title: doc.title || '',
      department: doc.department || doc.category || '',
      subject: doc.subject || doc.title || '',
      issue_date: doc.issue_date || '',
      effective_date: doc.effective_date || '',
      supersedes_document_id: '',
      edited_text: doc.raw_extracted_text || '',
    });
  };

  const handleApproveDoc = async () => {
    if (!editingDoc) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch(`/v1/admin/guide/approvals/${editingDoc.id}/approve`, {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({
          title: approveForm.title,
          department: approveForm.department,
          subject: approveForm.subject,
          issue_date: approveForm.issue_date || null,
          effective_date: approveForm.effective_date || null,
          supersedes_document_id: approveForm.supersedes_document_id
            ? Number(approveForm.supersedes_document_id)
            : null,
          edited_text: approveForm.edited_text,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Approval failed');
      }
      setBanner({ type: 'success', text: `Approved & published "${approveForm.title}" to Propira Property Guide.` });
      setEditingDoc(null);
      await loadApprovals();
    } catch (e: unknown) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Approval error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectDoc = async (docId: number) => {
    const res = await fetch(`/v1/admin/guide/approvals/${docId}/reject`, {
      method: 'POST',
      headers: getHeaders(false),
    });
    if (res.ok) {
      setBanner({ type: 'success', text: 'Document rejected.' });
      await loadApprovals();
    }
  };

  const handleMarkSuperseded = async (docId: number) => {
    const res = await fetch(`/v1/admin/guide/documents/${docId}/supersede`, {
      method: 'POST',
      headers: getHeaders(false),
    });
    if (res.ok) {
      setBanner({ type: 'success', text: 'Rule marked as SUPERSEDED (पुराना). It will no longer appear in user answers.' });
      await loadApprovals();
    }
  };

  const toggleSourceActive = async (src: GuideSource) => {
    const res = await fetch(`/v1/admin/guide/sources/${src.id}`, {
      method: 'PATCH',
      headers: getHeaders(true),
      body: JSON.stringify({ is_active: !src.is_active }),
    });
    if (res.ok) {
      setSources((prev) => prev.map((s) => (s.id === src.id ? { ...s, is_active: !s.is_active } : s)));
    }
  };

  const triggerCrawl = async (sourceCodes?: string[]) => {
    const key = sourceCodes ? sourceCodes[0] : 'ALL_ACTIVE';
    setCrawlingCode(key);
    setBanner(null);
    try {
      const res = await fetch('/v1/admin/guide/crawl/run', {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({ source_codes: sourceCodes || null, force: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Crawl failed');
      setBanner({
        type: 'success',
        text: `Crawl complete (${data.mode}): Checked ${data.sources_checked} source(s), found ${data.new_items_found} new item(s), ${data.skipped_duplicates} duplicates.`,
      });
      await loadSources();
    } catch (e: unknown) {
      setBanner({ type: 'error', text: e instanceof Error ? e.message : 'Crawl error' });
    } finally {
      setCrawlingCode(null);
    }
  };

  const generateDigestNow = async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/guide/digest/generate', {
        method: 'POST',
        headers: getHeaders(false),
      });
      if (res.ok) {
        const data = await res.json();
        setDigestText(data.morning_digest_text || '');
        setDigestTime(data.generated_at || null);
        setBanner({ type: 'success', text: 'Fresh Morning Summary generated.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const markQueryStatus = async (id: number, statusVal: 'ANSWERED' | 'DISMISSED') => {
    const res = await fetch(`/v1/admin/guide/unanswered/${id}`, {
      method: 'PATCH',
      headers: getHeaders(true),
      body: JSON.stringify({ status: statusVal }),
    });
    if (res.ok) {
      await loadUnanswered();
    }
  };

  const filteredSources = sources.filter((s) => {
    if (modeFilter !== 'ALL' && s.mode !== modeFilter) return false;
    if (healthFilter === 'NEEDS_CHECK' && s.health_status === 'OK') return false;
    if (healthFilter === 'PHASE1' && !s.is_priority_phase1) return false;
    return true;
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-[#CE0000]" />
            Propira Property Guide — Collector &amp; Approval Center
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Agent #16 monitors official Rajasthan government portals (UDH, Revenue, ePanjiyan, RERA, Courts), runs Hindi+English OCR, and stages new rules for team approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void triggerCrawl()}
            disabled={crawlingCode !== null}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#CE0000] text-white text-sm font-semibold hover:bg-[#b00000] disabled:opacity-50"
          >
            {crawlingCode === 'ALL_ACTIVE' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Run Active Crawlers
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-lg text-sm font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'approvals', label: `Approval Queue (${docCounts.PENDING_APPROVAL})`, icon: ShieldCheck },
          { key: 'sources', label: `Data Sources (${sources.length || 58})`, icon: Globe },
          { key: 'digest', label: 'Daily Morning Summary', icon: Sparkles },
          { key: 'unanswered', label: 'Unanswered Queries', icon: HelpCircle },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key as TabKey)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === key
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: APPROVAL QUEUE */}
      {activeTab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['PENDING_APPROVAL', 'ACTIVE', 'SUPERSEDED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setDocStatusFilter(st)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                  docStatusFilter === st
                    ? 'bg-[#CE0000] text-white border-[#CE0000]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st.replace('_', ' ')} ({docCounts[st] ?? 0})
              </button>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-slate-500">Loading documents...</div>
            ) : docs.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No documents in <span className="font-semibold">{docStatusFilter}</span> status.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {docs.map((doc) => (
                  <div key={doc.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="w-4 h-4 text-[#CE0000]" />
                        <span className="font-semibold text-slate-900">{doc.title}</span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {doc.department || doc.category}
                        </span>
                        {doc.ocr_used && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                            Hindi OCR
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                        <span>Issue Date: {doc.issue_date || 'Not detected'}</span>
                        <span>Chunks: {doc.chunk_count}</span>
                        {doc.source_url && (
                          <a
                            href={doc.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            Official Source <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {doc.rule_status === 'PENDING_APPROVAL' && (
                        <>
                          <button
                            onClick={() => openApproveModal(doc)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Review &amp; Approve
                          </button>
                          <button
                            onClick={() => void handleRejectDoc(doc.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                      {doc.rule_status === 'ACTIVE' && (
                        <button
                          onClick={() => void handleMarkSuperseded(doc.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50"
                        >
                          Mark Old (पुराना)
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DATA SOURCES (ALL 58) */}
      {activeTab === 'sources' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'MONITOR_A', 'ONE_TIME_B', 'LIVE_LINK_C', 'MANUAL_D'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setModeFilter(m)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                  modeFilter === m
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {m === 'ALL' ? 'All Modes' : MODE_LABELS[m]?.label || m}
              </button>
            ))}
            <button
              onClick={() => setHealthFilter(healthFilter === 'PHASE1' ? 'ALL' : 'PHASE1')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                healthFilter === 'PHASE1'
                  ? 'bg-[#CE0000] text-white border-[#CE0000]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Phase 1 Priority
            </button>
            <button
              onClick={() => setHealthFilter(healthFilter === 'NEEDS_CHECK' ? 'ALL' : 'NEEDS_CHECK')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                healthFilter === 'NEEDS_CHECK'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-amber-800 border-amber-200'
              }`}
            >
              Team Check Required
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">Source / Department</th>
                  <th className="px-4 py-3 font-bold">Mode &amp; Freq</th>
                  <th className="px-4 py-3 font-bold">Health</th>
                  <th className="px-4 py-3 font-bold">Active</th>
                  <th className="px-4 py-3 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSources.map((src) => {
                  const badge = MODE_LABELS[src.mode];
                  return (
                    <tr key={src.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{src.name}</div>
                        <div className="text-slate-500">
                          {src.department} •{' '}
                          <a href={src.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">
                            {src.url.slice(0, 55)}
                            {src.url.length > 55 ? '...' : ''}
                          </a>
                        </div>
                        {src.last_error && (
                          <div className="text-amber-700 mt-0.5 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> {src.last_error}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded border font-semibold ${badge?.cls || ''}`}>
                          {badge?.label || src.mode}
                        </span>
                        <div className="text-slate-400 mt-0.5">{src.frequency}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-bold ${
                            src.health_status === 'OK' ? 'text-emerald-600' : 'text-amber-700'
                          }`}
                        >
                          {src.health_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => void toggleSourceActive(src)}
                          className={`px-2.5 py-1 rounded-full font-bold ${
                            src.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {src.is_active ? 'Enabled' : 'Paused'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {(src.mode === 'MONITOR_A' || src.mode === 'ONE_TIME_B') && (
                          <button
                            onClick={() => void triggerCrawl([src.code])}
                            disabled={crawlingCode !== null}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700 disabled:opacity-50"
                          >
                            {crawlingCode === src.code ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            Check Now
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DAILY MORNING SUMMARY */}
      {activeTab === 'digest' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Daily Morning Summary</h2>
              {digestTime && (
                <p className="text-xs text-slate-500">Generated at: {new Date(digestTime).toLocaleString()}</p>
              )}
            </div>
            <button
              onClick={() => void generateDigestNow()}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generate Fresh Summary
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg p-4 text-slate-800 leading-relaxed">
            {digestText || 'No digest generated yet.'}
          </pre>
        </div>
      )}

      {/* TAB 4: UNANSWERED QUERIES */}
      {activeTab === 'unanswered' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {unanswered.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              No unanswered user queries in the team queue.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {unanswered.map((q) => (
                <div key={q.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">{q.query_text}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Reason: <span className="font-semibold">{q.reason}</span>
                      {q.user_name ? ` • User: ${q.user_name}` : ''}
                      {q.user_phone ? ` (${q.user_phone})` : ''}
                      {q.created_at ? ` • ${new Date(q.created_at).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold ${
                        q.status === 'OPEN' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {q.status}
                    </span>
                    {q.status === 'OPEN' && (
                      <button
                        onClick={() => void markQueryStatus(q.id, 'ANSWERED')}
                        className="px-3 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Mark Answered
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* APPROVE MODAL */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Review &amp; Approve Rule for Live Guide</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Title</label>
                <input
                  value={approveForm.title}
                  onChange={(e) => setApproveForm({ ...approveForm, title: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Department (विभाग)</label>
                <input
                  value={approveForm.department}
                  onChange={(e) => setApproveForm({ ...approveForm, department: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Issue Date (जारी तारीख)</label>
                <input
                  type="date"
                  value={approveForm.issue_date}
                  onChange={(e) => setApproveForm({ ...approveForm, issue_date: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Effective Date (लागू तारीख)</label>
                <input
                  type="date"
                  value={approveForm.effective_date}
                  onChange={(e) => setApproveForm({ ...approveForm, effective_date: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Supersedes Older Rule? (पुराना नियम mark करें — delete नहीं होगा)
              </label>
              <select
                value={approveForm.supersedes_document_id}
                onChange={(e) => setApproveForm({ ...approveForm, supersedes_document_id: e.target.value })}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">None (New Rule)</option>
                {activeDocsForSupersede.map((ad) => (
                  <option key={ad.id} value={ad.id}>
                    #{ad.id} — {ad.title} ({ad.department || ad.category})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Extracted Text (Hindi / English)</label>
              <textarea
                rows={7}
                value={approveForm.edited_text}
                onChange={(e) => setApproveForm({ ...approveForm, edited_text: e.target.value })}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingDoc(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleApproveDoc()}
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Publishing...' : 'Approve & Publish to Live Guide'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PropiraGuideManager;
