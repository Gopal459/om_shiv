import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { RichTextEditor } from '../components/RichTextEditor';

interface WebsitePageItem {
  id: number;
  slug: string;
  badge: string;
  title: string;
  highlight: string;
  subtitle: string;
  meta_line: string;
  content_html: string;
  is_active: number;
  updated_by: string;
  updated_at: string | null;
}

const SLUG_LABELS: Record<string, string> = {
  about: 'About Us',
  'terms-of-use': 'Terms of Use',
  'privacy-policy': 'Privacy Policy',
  disclaimer: 'Disclaimer',
  grievance: 'Grievance Officer',
  'deal-verification': 'Deal Verification',
};

export const WebsitePagesManager: React.FC = () => {
  const [pages, setPages] = useState<WebsitePageItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [badge, setBadge] = useState('');
  const [title, setTitle] = useState('');
  const [highlight, setHighlight] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [metaLine, setMetaLine] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [isActive, setIsActive] = useState<number>(1);

  // New page modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newTitle, setNewTitle] = useState('');

  const selectPage = (item: WebsitePageItem) => {
    setSelectedSlug(item.slug);
    setBadge(item.badge || '');
    setTitle(item.title || '');
    setHighlight(item.highlight || '');
    setSubtitle(item.subtitle || '');
    setMetaLine(item.meta_line || '');
    setContentHtml(item.content_html || '');
    setIsActive(item.is_active ?? 1);
    setToast(null);
  };

  const fetchPages = async (keepSlug?: string) => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/pages');
      if (!res.ok) throw new Error('Failed to load website pages');
      const data = await res.json();
      const items: WebsitePageItem[] = data.items || [];
      setPages(items);
      if (items.length > 0) {
        const target =
          (keepSlug && items.find((p) => p.slug === keepSlug)) ||
          (selectedSlug && items.find((p) => p.slug === selectedSlug)) ||
          items[0];
        selectPage(target);
      }
    } catch (err: any) {
      setToast({ type: 'error', text: err?.message || 'Unable to load pages' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setSaving(true);
    setToast(null);
    try {
      const token = localStorage.getItem('omshiv_token') || localStorage.getItem('token');
      const res = await fetch(`/v1/admin/pages/${encodeURIComponent(selectedSlug)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          badge: badge.trim() || 'Information',
          title: title.trim(),
          highlight: highlight.trim() || null,
          subtitle: subtitle.trim() || null,
          meta_line: metaLine.trim() || null,
          content_html: contentHtml,
          is_active: isActive,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.detail || 'Failed to save page changes');
      }
      const updated: WebsitePageItem = await res.json();
      setPages((prev) => prev.map((p) => (p.slug === updated.slug ? updated : p)));
      setToast({
        type: 'success',
        text: `"${SLUG_LABELS[updated.slug] || updated.title}" updated and published live.`,
      });
    } catch (err: any) {
      setToast({ type: 'error', text: err?.message || 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomPage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = newSlug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleanSlug || !newTitle.trim()) return;

    setSaving(true);
    try {
      const token = localStorage.getItem('omshiv_token') || localStorage.getItem('token');
      const res = await fetch(`/v1/admin/pages/${encodeURIComponent(cleanSlug)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          badge: 'Information',
          title: newTitle.trim(),
          highlight: '',
          subtitle: '',
          meta_line: 'Propira Global Private Limited | www.propira.com',
          content_html: `<h2>${newTitle.trim()}</h2><p>Add your page content here.</p>`,
          is_active: 1,
        }),
      });
      if (!res.ok) throw new Error('Could not create page');
      setShowNewModal(false);
      setNewSlug('');
      setNewTitle('');
      await fetchPages(cleanSlug);
      setToast({ type: 'success', text: `Page /${cleanSlug} created.` });
    } catch (err: any) {
      setToast({ type: 'error', text: err?.message || 'Create failed' });
    } finally {
      setSaving(false);
    }
  };

  const currentPage = pages.find((p) => p.slug === selectedSlug);
  const websiteOrigin =
    (import.meta as any).env?.VITE_WEBSITE_URL || 'http://localhost:3000';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#CE0000] mb-1">
            <Info className="w-3.5 h-3.5" />
            Information / Website Content CMS
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-black text-slate-900 dark:text-white">
            Website Pages &amp; Legal Content
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Update About Us, Terms of Use, Privacy Policy, Disclaimer, Grievance Officer &amp; Deal
            Verification directly without code changes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchPages(selectedSlug)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Page
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#CE0000]" />
          Loading website pages...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Page Selector Sidebar */}
          <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm space-y-1">
            <div className="px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Select Page ({pages.length})
            </div>
            {pages.map((p) => {
              const active = p.slug === selectedSlug;
              return (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => selectPage(p)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#CE0000] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 shrink-0 opacity-85" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {SLUG_LABELS[p.slug] || p.title}
                      </div>
                      <div
                        className={`text-[10px] truncate ${
                          active ? 'text-white/80' : 'text-slate-400'
                        }`}
                      >
                        /{p.slug}
                      </div>
                    </div>
                  </div>
                  {p.is_active === 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                      Hidden
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Editor Panel */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-9 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
          >
            {currentPage && (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#CE0000]/10 text-[#CE0000] flex items-center justify-center">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      /{currentPage.slug}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {currentPage.updated_at
                        ? `Last updated: ${new Date(currentPage.updated_at).toLocaleString()} (${
                            currentPage.updated_by || 'Admin'
                          })`
                        : 'Seeded default content'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive === 1}
                      onChange={(e) => setIsActive(e.target.checked ? 1 : 0)}
                      className="rounded border-slate-300 text-[#CE0000] focus:ring-[#CE0000]"
                    />
                    Published
                  </label>

                  <a
                    href={`${websiteOrigin}/${currentPage.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#CE0000] hover:border-[#CE0000]/40 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    View Live
                  </a>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Badge Label
                </label>
                <input
                  type="text"
                  required
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Page Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Title Highlight (Red)
                </label>
                <input
                  type="text"
                  value={highlight}
                  onChange={(e) => setHighlight(e.target.value)}
                  placeholder="Optional accent word"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Hero Subtitle
                </label>
                <textarea
                  rows={2}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Meta / Effective Date Line
                </label>
                <textarea
                  rows={2}
                  value={metaLine}
                  onChange={(e) => setMetaLine(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Page Content (Visual / HTML / Preview)
              </label>
              <RichTextEditor
                value={contentHtml}
                onChange={setContentHtml}
                placeholder="Edit page content here..."
                minHeight="420px"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold shadow-md shadow-[#CE0000]/20 transition-all disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? 'Saving...' : 'Save & Publish Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Page Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomPage}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Add New Information Page
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                URL Slug (e.g. partner-terms)
              </label>
              <input
                type="text"
                required
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="e.g. partner-terms"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Page Title
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Partner Terms"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold"
              >
                Create Page
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default WebsitePagesManager;
