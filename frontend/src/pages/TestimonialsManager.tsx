import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit,
  Plus,
  Quote,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface TestimonialRow {
  id: number;
  name: string;
  role: string;
  location: string;
  quote: string;
  rating: number;
  avatar_url: string;
  is_active: number;
  sort_order: number;
}

export const TestimonialsManager: React.FC = () => {
  const [items, setItems] = useState<TestimonialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TestimonialRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('Home Buyer');
  const [location, setLocation] = useState('Alwar');
  const [quote, setQuote] = useState('');
  const [rating, setRating] = useState(5);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(1);

  const getHeaders = (json = true) => {
    const token = localStorage.getItem('access_token');
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const loadTestimonials = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/testimonials', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTestimonials();
  }, [loadTestimonials]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setRole('Home Buyer');
    setLocation('Alwar');
    setQuote('');
    setRating(5);
    setAvatarUrl('');
    setSortOrder(items.length + 1);
    setIsActive(1);
    setModalOpen(true);
  };

  const openEdit = (row: TestimonialRow) => {
    setEditing(row);
    setName(row.name);
    setRole(row.role);
    setLocation(row.location);
    setQuote(row.quote);
    setRating(row.rating);
    setAvatarUrl(row.avatar_url || '');
    setSortOrder(row.sort_order || 0);
    setIsActive(row.is_active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const url = editing ? `/v1/admin/testimonials/${editing.id}` : '/v1/admin/testimonials';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(true),
        body: JSON.stringify({
          name: name.trim(),
          role: role.trim(),
          location: location.trim(),
          quote: quote.trim(),
          rating,
          avatar_url: avatarUrl.trim() || null,
          is_active: isActive,
          sort_order: sortOrder,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to save testimonial');
      setBanner({
        type: 'success',
        text: editing ? 'Testimonial updated successfully!' : 'Testimonial added successfully!',
      });
      setModalOpen(false);
      await loadTestimonials();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (row: TestimonialRow) => {
    const next = row.is_active === 1 ? 0 : 1;
    try {
      const res = await fetch(`/v1/admin/testimonials/${row.id}/status`, {
        method: 'PATCH',
        headers: getHeaders(true),
        body: JSON.stringify({ is_active: next }),
      });
      if (!res.ok) throw new Error('Status update failed');
      loadTestimonials();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async (row: TestimonialRow) => {
    if (!window.confirm(`Delete testimonial from "${row.name}"?`)) return;
    try {
      const res = await fetch(`/v1/admin/testimonials/${row.id}`, {
        method: 'DELETE',
        headers: getHeaders(false),
      });
      if (!res.ok) throw new Error('Delete failed');
      setBanner({ type: 'success', text: 'Testimonial deleted.' });
      loadTestimonials();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/v1/admin/testimonials/upload-avatar', {
        method: 'POST',
        headers: getHeaders(false),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Avatar upload failed');
      setAvatarUrl(data.url);
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#291BB0] to-indigo-600 text-white flex items-center justify-center shadow-md">
            <Quote className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Information / Homepage CMS
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Customer Testimonials ({items.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add, edit, reorder, or hide customer reviews displayed on AlwarMap.com homepage.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTestimonials}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-[#F04B42] hover:bg-[#d93b32] text-white text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Testimonial
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {items.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No testimonials found. Click <strong>Add Testimonial</strong> to create one.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-4">Order</th>
                  <th className="p-4">Customer</th>
                  <th className="p-4">Quote</th>
                  <th className="p-4">Rating</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="p-4 font-mono font-bold text-slate-500">#{t.sort_order}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        {t.avatar_url ? (
                          <img
                            src={t.avatar_url}
                            alt={t.name}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-extrabold flex items-center justify-center">
                            {t.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{t.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {t.role} • {t.location}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-4 max-w-md text-slate-600 dark:text-slate-300">{t.quote}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: t.rating }).map((_, idx) => (
                          <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                        ))}
                      </div>
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(t)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                          t.is_active === 1
                            ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {t.is_active === 1 ? 'Active (Live)' : 'Hidden'}
                      </button>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-blue-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 cursor-pointer"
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

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 max-w-lg w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editing ? 'Edit Testimonial' : 'Add New Testimonial'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer Name *"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role (e.g. Home Buyer) *"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location (e.g. Scheme No. 3, Alwar) *"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value={5}>5 Stars</option>
                  <option value={4}>4 Stars</option>
                  <option value={3}>3 Stars</option>
                  <option value={2}>2 Stars</option>
                  <option value={1}>1 Star</option>
                </select>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                  placeholder="Order"
                  className="w-20 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <textarea
              rows={3}
              required
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              placeholder="Customer review / quote *"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="Avatar Image URL (optional)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload'}
                <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#291BB0] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editing ? 'Update Testimonial' : 'Save Testimonial'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default TestimonialsManager;
