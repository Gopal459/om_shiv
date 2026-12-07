import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit,
  ImagePlus,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';

interface FacilityRow {
  id: number;
  slug: string;
  label: string;
  image_url: string;
  icon_key: string;
  is_active: number;
  sort_order: number;
}

const ICON_OPTIONS = [
  { value: 'file-signature', label: 'Document / Rent Agreement' },
  { value: 'compass', label: 'Compass / Vastu' },
  { value: 'ruler', label: 'Ruler / Architects' },
  { value: 'palette', label: 'Palette / Interior' },
  { value: 'hard-hat', label: 'Hard Hat / Contractor' },
  { value: 'zap', label: 'Electric / Electrician' },
  { value: 'wrench', label: 'Wrench / Plumber' },
  { value: 'hammer', label: 'Hammer / Carpenter' },
  { value: 'paint-bucket', label: 'Paint / Painter' },
  { value: 'sparkles', label: 'Sparkles / Cleaning' },
];

export const FacilitiesManager: React.FC = () => {
  const [items, setItems] = useState<FacilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FacilityRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [label, setLabel] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [iconKey, setIconKey] = useState('sparkles');
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(1);

  const getHeaders = (json = true) => {
    const token = localStorage.getItem('access_token');
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const loadFacilities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/admin/facilities', { headers: getHeaders(false) });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFacilities();
  }, [loadFacilities]);

  const openCreate = () => {
    setEditing(null);
    setLabel('');
    setImageUrl('');
    setIconKey('sparkles');
    setSortOrder(items.length + 1);
    setIsActive(1);
    setModalOpen(true);
  };

  const openEdit = (row: FacilityRow) => {
    setEditing(row);
    setLabel(row.label);
    setImageUrl(row.image_url || '');
    setIconKey(row.icon_key || 'sparkles');
    setSortOrder(row.sort_order || 0);
    setIsActive(row.is_active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const url = editing ? `/v1/admin/facilities/${editing.id}` : '/v1/admin/facilities';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(true),
        body: JSON.stringify({
          label: label.trim(),
          image_url: imageUrl.trim() || null,
          icon_key: iconKey,
          is_active: isActive,
          sort_order: sortOrder,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to save facility');
      setBanner({
        type: 'success',
        text: editing ? 'Facility updated successfully!' : 'Facility added successfully!',
      });
      setModalOpen(false);
      await loadFacilities();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (row: FacilityRow) => {
    const next = row.is_active === 1 ? 0 : 1;
    try {
      const res = await fetch(`/v1/admin/facilities/${row.id}/status`, {
        method: 'PATCH',
        headers: getHeaders(true),
        body: JSON.stringify({ is_active: next }),
      });
      if (!res.ok) throw new Error('Status update failed');
      loadFacilities();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async (row: FacilityRow) => {
    if (!window.confirm(`Delete facility "${row.label}"?`)) return;
    try {
      const res = await fetch(`/v1/admin/facilities/${row.id}`, {
        method: 'DELETE',
        headers: getHeaders(false),
      });
      if (!res.ok) throw new Error('Delete failed');
      setBanner({ type: 'success', text: 'Facility deleted.' });
      loadFacilities();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/v1/admin/facilities/upload-image', {
        method: 'POST',
        headers: getHeaders(false),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Image upload failed');
      setImageUrl(data.url);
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
            <Wrench className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Information / Homepage CMS
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Facilities for Property ({items.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage property services &amp; upload custom icons/images shown on AlwarMap.com homepage.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadFacilities}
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
            Add Facility
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {items.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No facilities found. Click <strong>Add Facility</strong> to create one.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-4">Order</th>
                  <th className="p-4">Image / Icon</th>
                  <th className="p-4">Facility Name</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="p-4 font-mono font-bold text-slate-500">#{f.sort_order}</td>
                    <td className="p-4">
                      {f.image_url ? (
                        <img
                          src={f.image_url}
                          alt={f.label}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="font-bold text-slate-900 dark:text-white">{f.label}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{f.slug}</div>
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(f)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                          f.is_active === 1
                            ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {f.is_active === 1 ? 'Active (Live)' : 'Hidden'}
                      </button>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(f)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-blue-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(f)}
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
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editing ? 'Edit Facility' : 'Add Property Facility'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Facility Name *</label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Rent Agreement"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Fallback Icon</label>
                <select
                  value={iconKey}
                  onChange={(e) => setIconKey(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {ICON_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Display Order</label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            {/* Image Upload Option */}
            <div className="space-y-2">
              <label className="block text-xs font-bold">Facility Image / Icon Upload</label>
              {imageUrl && (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200">
                  <img src={imageUrl} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    Remove Image
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Or paste image URL..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <label className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Uploading...' : 'Upload Image'}
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                </label>
              </div>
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
                {saving ? 'Saving...' : editing ? 'Update Facility' : 'Save Facility'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default FacilitiesManager;
