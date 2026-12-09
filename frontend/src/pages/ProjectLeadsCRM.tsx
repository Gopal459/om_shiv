import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Download,
  History,
  Lock,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserCheck,
} from 'lucide-react';
import { getStoredUser, isSuperAdmin } from '../utils/permissions';

interface ProjectLeadItem {
  id: number;
  lead_code: string;
  project_id: number;
  project_name: string;
  assigned_builder_id?: number;
  assigned_user_id?: number;
  contact_name: string;
  phone_code: string;
  contact_mobile: string;
  contact_email?: string;
  source: string;
  lead_status: number;
  lead_open: number;
  disqualified_reason?: string;
  followup_at?: string;
  deal_at?: string;
  registry_at?: string;
  notes?: string;
  created_at?: string;
}

const TABS = [
  { key: 'new', label: 'New Leads' },
  { key: 'today', label: 'Today Leads' },
  { key: 'in_progress', label: 'In-Progress' },
  { key: 'disqualified', label: 'Disqualified' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'missing', label: 'Missing' },
  { key: 'all', label: 'All Leads' },
];

const STATUS_LABELS: Record<number, string> = {
  0: 'New',
  1: 'In-Progress',
  2: 'Disqualified',
  4: 'Qualified',
  5: 'Opportunity Converted',
};

export const ProjectLeadsCRM: React.FC = () => {
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [leads, setLeads] = useState<ProjectLeadItem[]>([]);
  const [selected, setSelected] = useState<ProjectLeadItem | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Action inputs
  const [followupDt, setFollowupDt] = useState('');
  const [nextStatus, setNextStatus] = useState<number>(1);
  const [disqReason, setDisqReason] = useState('');
  const [dealDt, setDealDt] = useState('');
  const [registryDt, setRegistryDt] = useState('');
  const [transferUserId, setTransferUserId] = useState<number>(0);

  // Manual Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [cProjectId, setCProjectId] = useState<number>(0);
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cEmail, setCEmail] = useState('');

  const getHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/v1/projects/leads/list?${qs.toString()}`, { headers: getHeaders() });
      if (res.ok) {
        const data = await res.json();
        const items: ProjectLeadItem[] = data.items || [];
        setLeads(items);
        setSelected((prev) =>
          prev ? items.find((x) => x.id === prev.id) || items[0] || null : items[0] || null
        );
      }
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    Promise.all([
      fetch('/v1/projects', { headers: getHeaders() }).then((r) => (r.ok ? r.json() : { items: [] })),
      fetch('/v1/projects/builders', { headers: getHeaders() }).then((r) => (r.ok ? r.json() : [])),
    ]).then(([pData, sData]) => {
      setProjects(pData.items || []);
      if (pData.items?.[0]) setCProjectId(pData.items[0].project_id);
      if (Array.isArray(sData)) {
        setStaff(sData);
        if (sData[0]) setTransferUserId(sData[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selected) {
      setHistory([]);
      return;
    }
    fetch(`/v1/projects/leads/${selected.id}/history`, { headers: getHeaders() })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setHistory(d.items || []));
  }, [selected]);

  const isLocked = selected ? selected.lead_open === 0 || selected.lead_status === 5 : false;

  const runAction = async (url: string, body: any, msg: string) => {
    setBanner(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Action failed');
      setBanner({ type: 'success', text: msg });
      await fetchLeads();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {banner && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Top Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Project Leads CRM ({leads.length})
          </h1>
          <p className="text-xs text-slate-500">
            Manage PP00x buyer leads, follow-ups, builder assignment &amp; deal/registry qualification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin(getStoredUser()) && (
            <a
              href="/v1/projects/leads/export"
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Lead
          </button>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                tab === t.key
                  ? 'bg-[#CE0000] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PP00x, name, mobile..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <button type="button" onClick={fetchLeads} className="p-2 rounded-xl border border-slate-200 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Split Screen */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
          {leads.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No project leads in this tab.</div>
          ) : (
            leads.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelected(l)}
                className={`w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer ${
                  selected?.id === l.id ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-4 border-[#CE0000]' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-extrabold text-[#CE0000]">{l.lead_code}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                    {STATUS_LABELS[l.lead_status] || 'New'}
                  </span>
                </div>
                <div className="font-bold text-sm text-slate-900 dark:text-white mt-1">{l.contact_name}</div>
                <div className="text-xs text-slate-500 mt-0.5">{l.project_name}</div>
                <div className="text-[11px] font-mono text-slate-400 mt-1 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {l.contact_mobile}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right Detail & Actions */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          {!selected ? (
            <div className="py-20 text-center text-xs text-slate-400">Select a lead to view details &amp; actions.</div>
          ) : (
            <>
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <span className="font-mono text-xs font-extrabold text-[#E11D2E]">{selected.lead_code}</span>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{selected.contact_name}</h2>
                  <p className="text-xs text-slate-500">
                    {selected.project_name} • {selected.contact_mobile} {selected.contact_email ? `• ${selected.contact_email}` : ''}
                  </p>
                </div>
                {isLocked && (
                  <button
                    type="button"
                    onClick={() => runAction(`/v1/projects/leads/${selected.id}/reopen`, {}, 'Lead reopened!')}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reopen Lead
                  </button>
                )}
              </div>

              {isLocked && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  This lead is closed or converted to opportunity. Reopen to perform actions.
                </div>
              )}

              {/* Reschedule Follow-up */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                <label className="text-xs font-bold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" /> Reschedule Follow-up
                </label>
                <div className="flex gap-2">
                  <input
                    type="datetime-local"
                    disabled={isLocked}
                    value={followupDt}
                    onChange={(e) => setFollowupDt(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    disabled={isLocked || !followupDt}
                    onClick={() =>
                      runAction(
                        `/v1/projects/leads/${selected.id}/reschedule`,
                        { followup_at: new Date(followupDt).toISOString() },
                        'Follow-up rescheduled.'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>

              {/* Change Status */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                <label className="text-xs font-bold block">Change Lead Status</label>
                <div className="flex flex-wrap gap-2">
                  <select
                    disabled={isLocked}
                    value={nextStatus}
                    onChange={(e) => setNextStatus(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                  >
                    <option value={1}>In-Progress (1)</option>
                    <option value={2}>Disqualified (2)</option>
                    <option value={4}>Qualified (4)</option>
                    <option value={5}>Convert to Opportunity (5)</option>
                  </select>
                  {nextStatus === 2 && (
                    <input
                      type="text"
                      placeholder="Disqualification reason *"
                      value={disqReason}
                      onChange={(e) => setDisqReason(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white dark:bg-slate-900"
                    />
                  )}
                  {nextStatus === 4 && (
                    <>
                      <input
                        type="datetime-local"
                        value={dealDt}
                        onChange={(e) => setDealDt(e.target.value)}
                        title="Deal Date/Time"
                        className="px-2 py-2 rounded-xl border border-slate-200 text-xs bg-white dark:bg-slate-900"
                      />
                      <input
                        type="datetime-local"
                        value={registryDt}
                        onChange={(e) => setRegistryDt(e.target.value)}
                        title="Future Registry Date/Time"
                        className="px-2 py-2 rounded-xl border border-slate-200 text-xs bg-white dark:bg-slate-900"
                      />
                    </>
                  )}
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      runAction(
                        `/v1/projects/leads/${selected.id}/status`,
                        {
                          lead_status: nextStatus,
                          disqualified_reason: nextStatus === 2 ? disqReason : undefined,
                          deal_at: nextStatus === 4 && dealDt ? new Date(dealDt).toISOString() : undefined,
                          registry_at: nextStatus === 4 && registryDt ? new Date(registryDt).toISOString() : undefined,
                        },
                        'Lead status updated.'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-[#E11D2E] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    Update Status
                  </button>
                </div>
              </div>

              {/* Call Transfer */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                <label className="text-xs font-bold flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600" /> Call Transfer
                </label>
                <div className="flex gap-2">
                  <select
                    disabled={isLocked}
                    value={transferUserId}
                    onChange={(e) => setTransferUserId(Number(e.target.value))}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white dark:bg-slate-900"
                  >
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.employee_id})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isLocked || !transferUserId}
                    onClick={() =>
                      runAction(
                        `/v1/projects/leads/${selected.id}/transfer`,
                        { assigned_user_id: transferUserId },
                        'Lead transferred.'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    Transfer
                  </button>
                </div>
              </div>

              {/* Activity History */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Activity History ({history.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {history.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span className="font-bold text-indigo-600">{h.action_type}</span>
                        <span>{h.created_at ? new Date(h.created_at).toLocaleString('en-IN') : ''}</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 mt-0.5">{h.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Lead Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await runAction(
                '/v1/projects/leads',
                {
                  project_id: cProjectId,
                  contact_name: cName,
                  contact_mobile: cMobile,
                  contact_email: cEmail || null,
                },
                'Project lead created!'
              );
              setShowCreate(false);
              setCName('');
              setCMobile('');
              setCEmail('');
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-md w-full space-y-3"
          >
            <h3 className="text-base font-bold">Create Project Lead</h3>
            <select
              value={cProjectId}
              onChange={(e) => setCProjectId(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            >
              {projects.map((p) => (
                <option key={p.project_id} value={p.project_id}>
                  {p.project_name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Contact Name *"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="tel"
              required
              maxLength={10}
              value={cMobile}
              onChange={(e) => setCMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-Digit Mobile *"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="email"
              value={cEmail}
              onChange={(e) => setCEmail(e.target.value)}
              placeholder="Email (optional)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold">
                Save Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default ProjectLeadsCRM;
