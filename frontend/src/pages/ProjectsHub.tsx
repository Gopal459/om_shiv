import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Edit,
  Eye,
  Inbox,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getStoredUser, hasPermission } from '../utils/permissions';

interface ProjectRow {
  project_id: number;
  segment: number;
  segment_label: string;
  project_name: string;
  project_slug: string;
  rera_number?: string;
  builder_name: string;
  builder_mobile: string;
  city: string;
  location: string;
  category: string;
  property_type: string;
  price_from: number;
  price_to: number;
  no_of_bhk: number;
  total_units: number;
  reference_images: string[];
  is_active: number;
  created_at?: string;
}

interface ProjectEnquiryRow {
  id: number;
  project_id: number;
  project_name: string;
  contact_name: string;
  phone_code: string;
  contact_mobile: string;
  contact_email?: string;
  created_at?: string;
}

const formatINR = (val: number) => {
  if (!val) return '₹ 0';
  if (val >= 10000000) return `₹ ${(val / 10000000).toFixed(2)} Cr`;
  if (val >= 100000) return `₹ ${(val / 100000).toFixed(2)} L`;
  return `₹ ${val.toLocaleString('en-IN')}`;
};

export const ProjectsHub: React.FC<{ initialMode?: 'projects' | 'enquiries' }> = ({
  initialMode = 'projects',
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('view') as 'projects' | 'enquiries') || initialMode;

  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [enquiries, setEnquiries] = useState<ProjectEnquiryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const pQs = new URLSearchParams();
      if (segmentFilter) pQs.set('segment', segmentFilter);
      if (search.trim()) pQs.set('search', search.trim());

      const eQs = new URLSearchParams();
      if (dateFrom) eQs.set('date_from', dateFrom);
      if (dateTo) eQs.set('date_to', dateTo);
      if (search.trim()) eQs.set('search', search.trim());

      const [pRes, eRes] = await Promise.all([
        fetch(`/v1/projects?${pQs.toString()}`, { headers }),
        fetch(`/v1/projects/enquiries/list?${eQs.toString()}`, { headers }),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        setProjects(pd.items || []);
      }
      if (eRes.ok) {
        const ed = await eRes.json();
        setEnquiries(ed.items || []);
      }
    } catch {
      setBanner({ type: 'error', text: 'Failed to load projects data.' });
    } finally {
      setLoading(false);
    }
  }, [segmentFilter, search, dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleStatus = async (proj: ProjectRow) => {
    const next = proj.is_active === 1 ? 0 : 1;
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/projects/${proj.project_id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ is_active: next }),
      });
      if (!res.ok) throw new Error('Failed to update project status');
      setBanner({
        type: 'success',
        text: `${proj.project_name} is now ${next === 1 ? 'LIVE on website' : 'Hidden / Inactive'}.`,
      });
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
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

      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#CE0000] to-indigo-600 text-white flex items-center justify-center shadow-md">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Real Estate Projects &amp; Townships
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Projects Management ({projects.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage Top &amp; Trending builder townships, dynamic BHK floor plans, brochures, and buyer enquiries.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/projects/leads')}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            Project Leads CRM
          </button>
          {hasPermission(getStoredUser(), 'projects', 'create') && (
            <button
              type="button"
              onClick={() => navigate('/projects/new')}
              className="px-4 py-2.5 rounded-xl bg-[#E11D2E] hover:bg-[#B80000] text-white text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Project
            </button>
          )}
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSearchParams({ view: 'projects' })}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'projects'
                  ? 'bg-[#CE0000] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              All Projects ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setSearchParams({ view: 'enquiries' })}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'enquiries'
                  ? 'bg-[#CE0000] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              Project Enquiries ({enquiries.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search project, RERA, location..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            {activeTab === 'projects' ? (
              <select
                value={segmentFilter}
                onChange={(e) => setSegmentFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="">All Segments</option>
                <option value="1">Top Project</option>
                <option value="2">Trending Project</option>
              </select>
            ) : (
              <>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </>
            )}

            <button
              type="button"
              onClick={loadData}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Projects Table */}
        {activeTab === 'projects' && (
          <div className="overflow-x-auto">
            {projects.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No projects created yet. Click <strong>Add Project</strong> to create your first township/project.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Project</th>
                    <th className="p-3">Segment &amp; Category</th>
                    <th className="p-3">Builder</th>
                    <th className="p-3">Location</th>
                    <th className="p-3">Price Range &amp; BHK</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {projects.map((p) => (
                    <tr key={p.project_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          {p.reference_images?.[0] && (
                            <img
                              src={p.reference_images[0]}
                              alt={p.project_name}
                              className="w-12 h-9 rounded-lg object-cover border border-slate-200"
                            />
                          )}
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{p.project_name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {p.rera_number || p.project_slug}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.segment === 2
                              ? 'bg-rose-500/10 text-rose-600'
                              : 'bg-indigo-500/10 text-indigo-600'
                          }`}
                        >
                          {p.segment === 2 ? <TrendingUp className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                          {p.segment_label}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {p.category} • {p.property_type}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{p.builder_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {p.builder_mobile}
                        </div>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-rose-500" />
                          {p.location}, {p.city}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatINR(p.price_from)} – {formatINR(p.price_to)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.no_of_bhk} Floor Plans • {p.total_units} Units
                        </div>
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(p)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                            p.is_active === 1
                              ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {p.is_active === 1 ? 'Active (Live)' : 'Inactive'}
                        </button>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {hasPermission(getStoredUser(), 'projects', 'create') && (
                            <button
                              type="button"
                              onClick={() => navigate(`/projects/${p.project_id}/edit`)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-blue-600 cursor-pointer"
                              title="Edit Project"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <a
                            href={`http://127.0.0.1:3001/projects/${p.project_slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-slate-600"
                            title="View on Website"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Enquiries Table */}
        {activeTab === 'enquiries' && (
          <div className="overflow-x-auto">
            {enquiries.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No project enquiries found for the selected filter.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">Project</th>
                    <th className="p-3">Contact Name</th>
                    <th className="p-3">Mobile</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Date / Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {enquiries.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3 font-mono font-bold text-slate-500">#{e.id}</td>
                      <td className="p-3 font-bold text-slate-900 dark:text-white">{e.project_name}</td>
                      <td className="p-3 font-semibold">{e.contact_name}</td>
                      <td className="p-3 font-mono">
                        {e.phone_code} {e.contact_mobile}
                      </td>
                      <td className="p-3 text-slate-500">{e.contact_email || '—'}</td>
                      <td className="p-3 text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {e.created_at ? new Date(e.created_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ProjectsHub;
