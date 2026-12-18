import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Edit3,
  Eye,
  FileText,
  Power,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface RegisteredWebsiteUser {
  id: number;
  user_uid: string;
  name: string;
  mobile: string | null;
  email: string | null;
  city: string | null;
  gender: string | null;
  user_role: string;
  provider: string;
  is_active: boolean;
  property_count: number;
  lead_count: number;
  created_at: string | null;
}

interface UserActivityData {
  user: {
    id: number;
    user_uid: string;
    name: string;
    mobile: string | null;
    email: string | null;
    user_role: string;
  };
  properties: {
    property_id: number;
    propertyid_no: string;
    title: string;
    location: string;
    expected_price: number;
    status: string;
  }[];
  leads: {
    lead_id: string;
    source: string;
    lead_type: string;
    stage: string;
    preferred_locality: string | null;
    created_at: string | null;
  }[];
}

const SELLER_ROLES = new Set(['OWNER', 'AGENT', 'BUILDER']);
const isSellerUser = (u: RegisteredWebsiteUser) =>
  SELLER_ROLES.has((u.user_role || '').toUpperCase()) || u.property_count > 0;

const ROLE_OPTIONS = [
  { id: '', label: 'All Roles' },
  { id: 'SELLER_GROUP', label: 'Sellers' },
  { id: 'BUYER_GROUP', label: 'Buyers' },
  { id: 'BUYER', label: 'Buyer' },
  { id: 'TENANT', label: 'Tenant' },
  { id: 'OWNER', label: 'Owner' },
  { id: 'AGENT', label: 'Agent' },
  { id: 'BUILDER', label: 'Builder' },
];

export const RegisteredUsersHub: React.FC = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<RegisteredWebsiteUser[]>([]);
  const [total, setTotal] = useState(0);
  const [roleCounts, setRoleCounts] = useState<Record<string, number>>({});
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<RegisteredWebsiteUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editRole, setEditRole] = useState('BUYER');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // View Properties & Leads modal state
  const [activityData, setActivityData] = useState<UserActivityData | null>(null);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (roleFilter && roleFilter !== 'SELLER_GROUP' && roleFilter !== 'BUYER_GROUP') {
        qs.set('role', roleFilter);
      }
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/v1/admin/website-users?${qs.toString()}`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(`Failed to load registered users (HTTP ${res.status})`);
      const data = await res.json();
      let fetched: RegisteredWebsiteUser[] = Array.isArray(data?.items) ? data.items : [];
      if (roleFilter === 'SELLER_GROUP') {
        fetched = fetched.filter(isSellerUser);
      } else if (roleFilter === 'BUYER_GROUP') {
        fetched = fetched.filter((u) => !isSellerUser(u));
      }
      setItems(fetched);
      setTotal(Number(data?.total || 0));
      setRoleCounts(data?.role_counts || {});
    } catch (err: any) {
      setError(err?.message || 'Unable to load registered users.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadUsers();
    }, 200);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const handleToggleStatus = async (u: RegisteredWebsiteUser) => {
    setActionMsg(null);
    try {
      const res = await fetch(`/v1/admin/website-users/${u.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      if (!res.ok) throw new Error(`Status update failed (HTTP ${res.status})`);
      setActionMsg(`User "${u.name}" marked ${!u.is_active ? 'Active' : 'Inactive'}.`);
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Could not update status.');
    }
  };

  const openEditModal = (u: RegisteredWebsiteUser) => {
    setEditingUser(u);
    setEditName(u.name || '');
    setEditEmail(u.email || '');
    setEditCity(u.city || 'Alwar, Rajasthan');
    setEditRole(u.user_role || 'BUYER');
    setEditActive(Boolean(u.is_active));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEdit(true);
    setActionMsg(null);
    try {
      const res = await fetch(`/v1/admin/website-users/${editingUser.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim(),
          city: editCity.trim(),
          user_role: editRole,
          is_active: editActive,
        }),
      });
      if (!res.ok) throw new Error(`Update failed (HTTP ${res.status})`);
      setEditingUser(null);
      setActionMsg(`User "${editName}" updated successfully.`);
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Could not update user.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteUser = async (u: RegisteredWebsiteUser) => {
    if (!window.confirm(`Delete registered user "${u.name}" (${u.user_uid})?`)) return;
    setActionMsg(null);
    try {
      const res = await fetch(`/v1/admin/website-users/${u.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(`Delete failed (HTTP ${res.status})`);
      setActionMsg(`User "${u.name}" deleted.`);
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Could not delete user.');
    }
  };

  const handleViewActivity = async (u: RegisteredWebsiteUser) => {
    setLoadingActivity(true);
    setActivityData(null);
    try {
      const res = await fetch(`/v1/admin/website-users/${u.id}/activity`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(`Failed to fetch user activity (HTTP ${res.status})`);
      setActivityData(await res.json());
    } catch (err: any) {
      setError(err?.message || 'Could not load user activity.');
    } finally {
      setLoadingActivity(false);
    }
  };

  const buyersTenants = (roleCounts.BUYER || 0) + (roleCounts.TENANT || 0);
  const sellersCount = (roleCounts.OWNER || 0) + (roleCounts.AGENT || 0) + (roleCounts.BUILDER || 0);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#CE0000]/10 text-[#CE0000] text-[11px] font-extrabold uppercase tracking-wider">
            <Users className="w-3.5 h-3.5" />
            Customer Hub
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            Propira Registered Users Directory
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live registered buyers, tenants, property owners, agents, and builders with submitted properties &amp; leads.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Live KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Total Registered Users</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Buyers &amp; Tenants</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{buyersTenants}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Owners / Agents / Builders</div>
          <div className="text-2xl font-black text-[#CE0000] mt-1">{sellersCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Matching Filter</div>
          <div className="text-2xl font-black text-indigo-600 mt-1">{items.length}</div>
        </div>
      </div>

      {actionMsg && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {actionMsg}
        </div>
      )}

      {/* Filter Bar + Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, mobile, email, user ID, city..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#CE0000]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ROLE_OPTIONS.map((r) => (
              <button
                key={r.id || 'all'}
                type="button"
                onClick={() => setRoleFilter(r.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  roleFilter === r.id
                    ? 'bg-[#CE0000] border-[#CE0000] text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="m-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">User ID</th>
                <th className="py-3 px-4">Name &amp; Contact</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Properties / Leads</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                    Loading registered users...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                    No registered website users found.
                  </td>
                </tr>
              ) : (
                items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {u.user_uid}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{u.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {u.mobile || '—'} {u.email ? `• ${u.email}` : ''}
                      </div>
                      <div className="text-[10px] text-slate-400">{u.city || 'Alwar, Rajasthan'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-extrabold">
                        {u.user_role}
                      </span>
                      <span
                        className={`ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isSellerUser(u)
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isSellerUser(u) ? 'Seller' : 'Buyer'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleViewActivity(u)}
                        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1 text-[#CE0000]">
                          <Building2 className="w-3 h-3" /> {u.property_count} Prop
                        </span>
                        <span className="text-slate-400">|</span>
                        <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                          <FileText className="w-3 h-3" /> {u.lead_count} Leads
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(u)}
                        title="Click to toggle Active / Inactive"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold cursor-pointer ${
                          u.is_active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{u.is_active ? 'Active' : 'Inactive'}</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleViewActivity(u)}
                          title="View Properties & Leads"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          title="Edit User"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-600 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteUser(u)}
                          title="Delete User"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Edit User ({editingUser.user_uid})
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Name</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email</label>
              <input
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">City</label>
                <input
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="BUYER">Buyer</option>
                  <option value="TENANT">Tenant</option>
                  <option value="OWNER">Owner</option>
                  <option value="AGENT">Agent</option>
                  <option value="BUILDER">Builder</option>
                </select>
              </div>
            </div>
            <label className="flex items-center justify-between pt-1 cursor-pointer">
              <span className="font-bold text-slate-700 dark:text-slate-300">Account Active</span>
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="w-4 h-4 accent-[#CE0000]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-[#CE0000] text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View User Properties & Leads Modal */}
      {(loadingActivity || activityData) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {activityData ? `${activityData.user.name} (${activityData.user.user_uid})` : 'Loading...'}
                </h3>
                {activityData && (
                  <p className="text-[11px] text-slate-500">
                    {activityData.user.user_role} • {activityData.user.mobile || activityData.user.email}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivityData(null);
                  setLoadingActivity(false);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingActivity ? (
              <div className="py-10 text-center text-slate-400 font-semibold">
                Loading submitted properties &amp; leads...
              </div>
            ) : activityData ? (
              <>
                <div className="space-y-2">
                  <h4 className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#CE0000]" />
                    Submitted Properties ({activityData.properties.length})
                  </h4>
                  {activityData.properties.length === 0 ? (
                    <p className="text-slate-400 italic">No properties submitted yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {activityData.properties.map((p) => (
                        <div
                          key={p.property_id}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {p.title} ({p.propertyid_no})
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {p.location} • ₹{p.expected_price.toLocaleString('en-IN')} • {p.status}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/properties/edit/${p.property_id}`)}
                            className="px-3 py-1.5 rounded-lg bg-[#CE0000]/10 text-[#CE0000] font-bold hover:bg-[#CE0000] hover:text-white transition cursor-pointer shrink-0"
                          >
                            Open Property
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    Submitted Leads ({activityData.leads.length})
                  </h4>
                  {activityData.leads.length === 0 ? (
                    <p className="text-slate-400 italic">No leads submitted yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {activityData.leads.map((l) => (
                        <div
                          key={l.lead_id}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {l.lead_id} • {l.lead_type} ({l.stage})
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              Source: {l.source} {l.preferred_locality ? `• ${l.preferred_locality}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/leads/${l.lead_id}`)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-600 hover:text-white transition cursor-pointer shrink-0"
                          >
                            Open Lead
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};

export default RegisteredUsersHub;
