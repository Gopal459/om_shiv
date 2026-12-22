import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit,
  ExternalLink,
  ImagePlus,
  Megaphone,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface AdBannerRow {
  id: number;
  title: string;
  image_url: string;
  redirect_url: string;
  open_in_new_tab: number;
  is_active: number;
  sort_order: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export const AdBannersManager: React.FC = () => {
  const [items, setItems] = useState<AdBannerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdBannerRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [redirectUrl, setRedirectUrl] = useState('');
  const [openInNewTab, setOpenInNewTab] = useState(1);
  const [sortOrder, setSortOrder] = useState(1);
  const [isActive, setIsActive] = useState(1);

  const getHeaders = (json = true) => {
    const token = localStorage.getItem('access_token');
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const loadBanners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/ad-banners', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBanners();
  }, [loadBanners]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setImageUrl('');
    setRedirectUrl('');
    setOpenInNewTab(1);
    setSortOrder(items.length + 1);
    setIsActive(1);
    setModalOpen(true);
  };

  const openEdit = (row: AdBannerRow) => {
    setEditing(row);
    setTitle(row.title);
    setImageUrl(row.image_url || '');
    setRedirectUrl(row.redirect_url || '');
    setOpenInNewTab(row.open_in_new_tab ?? 1);
    setSortOrder(row.sort_order || 0);
    setIsActive(row.is_active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setNotice({ type: 'error', text: 'Please enter a banner title.' });
      return;
    }
    if (!imageUrl.trim()) {
      setNotice({ type: 'error', text: 'Please upload a banner image or provide an image URL.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const url = editing ? `/v1/admin/ad-banners/${editing.id}` : '/v1/admin/ad-banners';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(true),
        body: JSON.stringify({
          title: title.trim(),
          image_url: imageUrl.trim(),
          redirect_url: redirectUrl.trim() || null,
          open_in_new_tab: openInNewTab,
          is_active: isActive,
          sort_order: sortOrder,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to save advertising banner');
      setNotice({
        type: 'success',
        text: editing
          ? 'Advertising banner updated successfully!'
          : 'Advertising banner added successfully!',
      });
      setModalOpen(false);
      await loadBanners();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (row: AdBannerRow) => {
    const next = row.is_active === 1 ? 0 : 1;
    try {
      const res = await fetch(`/v1/admin/ad-banners/${row.id}/status`, {
        method: 'PATCH',
        headers: getHeaders(true),
        body: JSON.stringify({ is_active: next }),
      });
      if (!res.ok) throw new Error('Status update failed');
      loadBanners();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async (row: AdBannerRow) => {
    if (!window.confirm(`Delete advertising banner "${row.title}"?`)) return;
    try {
      const res = await fetch(`/v1/admin/ad-banners/${row.id}`, {
        method: 'DELETE',
        headers: getHeaders(false),
      });
      if (!res.ok) throw new Error('Delete failed');
      setNotice({ type: 'success', text: 'Advertising banner deleted.' });
      loadBanners();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/v1/admin/ad-banners/upload-image', {
        method: 'POST',
        headers: getHeaders(false),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Image upload failed');
      setImageUrl(data.url);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setUploading(false);
    }
  };

  const activeCount = items.filter((i) => i.is_active === 1).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#CE0000] to-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
            <Megaphone className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Information / Homepage Advertising
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Advertising Banners ({items.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage promotional &amp; advertising banners shown 2 per row below the main search on Propira.com ({activeCount} active).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadBanners}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-[#E11D2E] hover:bg-[#B80000] text-white text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Ad Banner
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {items.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No advertising banners added yet. Click <strong>Add Ad Banner</strong> to publish banners on the homepage (2 per row).
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-4">Order</th>
                  <th className="p-4">Banner Preview</th>
                  <th className="p-4">Title &amp; Link</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="p-4 font-bold text-slate-500">#{row.sort_order}</td>
                    <td className="p-4">
                      <div className="w-44 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                        {row.image_url ? (
                          <img
                            src={row.image_url}
                            alt={row.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImagePlus className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="font-bold text-slate-900 dark:text-white text-sm">
                        {row.title}
                      </div>
                      {row.redirect_url ? (
                        <a
                          href={row.redirect_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline mt-0.5 max-w-xs truncate"
                        >
                          <span className="truncate">{row.redirect_url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">No click link</span>
                      )}
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(row)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                          row.is_active === 1
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {row.is_active === 1 ? 'Active' : 'Hidden'}
                      </button>
                    </td>
                    <td className="p-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Edit"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {editing ? 'Update Advertising Banner' : 'Add Advertising Banner'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Displayed 2 per row below the homepage search bar. Recommended size: 1200 × 380 px (landscape).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Banner Title / Advertiser Name *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Neemrana Prime Plots Offer"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E11D2E]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Banner Image *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Upload image or paste image URL"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E11D2E]/30"
                  />
                  <label className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageUpload}
                      disabled={uploading}
                    />
                  </label>
                </div>
                {imageUrl && (
                  <div className="mt-2.5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 aspect-[16/5]">
                    <img
                      src={imageUrl}
                      alt={title || 'Banner preview'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Click Redirect URL (Optional)
                </label>
                <input
                  type="text"
                  value={redirectUrl}
                  onChange={(e) => setRedirectUrl(e.target.value)}
                  placeholder="https://example.com or /projects/alwar-greens"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E11D2E]/30"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Status
                  </label>
                  <select
                    value={isActive}
                    onChange={(e) => setIsActive(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                  >
                    <option value={1}>Active (Live)</option>
                    <option value={0}>Hidden</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Link Target
                  </label>
                  <select
                    value={openInNewTab}
                    onChange={(e) => setOpenInNewTab(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                  >
                    <option value={1}>New Tab</option>
                    <option value={0}>Same Tab</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-5 py-2.5 rounded-xl bg-[#E11D2E] hover:bg-[#B80000] disabled:opacity-60 text-white text-xs font-extrabold shadow-md cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Update Banner' : 'Publish Banner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdBannersManager;
