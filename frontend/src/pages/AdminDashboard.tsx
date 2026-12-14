import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  FileText,
  Search,
  Users,
  Handshake,
  CheckCircle2,
  Layers,
  ArrowRight,
  TrendingUp,
  Clock,
  AlertTriangle,
  Building2,
  Calendar,
  Sparkles,
  Zap,
  Activity,
  Award,
  PhoneCall,
  MapPin,
  RefreshCw,
  PlusCircle,
  Filter,
  ShieldCheck,
} from 'lucide-react';
import { AdminTab } from '../layouts/AdminLayout';
import { getStoredUser, hasPermission, isSuperAdmin } from '../utils/permissions';

interface AdminDashboardProps {
  onNavigate?: (tab: AdminTab) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    staffCount: 0,
    untouchedCount: 0,
    verificationCount: 0,
    recycleCount: 0,
    totalLeads: 0,
    newLeads: 0,
    openLeads: 0,
    qualifiedLeads: 0,
    convertedLeads: 0,
    totalCalls: 0,
    totalProblems: 0,
  });
  const [opportunityData, setOpportunityData] = useState<Array<{ name: string; value: number; color: string }>>([
    { name: 'New', value: 0, color: '#10b981' },
    { name: 'Open', value: 0, color: '#6366f1' },
    { name: 'All', value: 0, color: '#38bdf8' },
    { name: 'Missing', value: 0, color: '#f97316' },
    { name: 'Qualified', value: 0, color: '#d946ef' },
  ]);
  const [callPerformanceData, setCallPerformanceData] = useState<any[]>([]);
  const [propertyLifecycleData, setPropertyLifecycleData] = useState<any[]>([]);
  const [liveActivities, setLiveActivities] = useState<any[]>([]);
  const [reports, setReports] = useState<any | null>(null);
  const [governance, setGovernance] = useState<any | null>(null);
  const currentUser = getStoredUser();
  const superAdmin = isSuperAdmin(currentUser);
  const hasSalesView = superAdmin || hasPermission(currentUser, 'leads') || hasPermission(currentUser, 'opportunities');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Time-aware dynamic greeting
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  const currentDateString = useMemo(() => {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, []);

  const fetchDashboardData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const token = localStorage.getItem('access_token');
      const headers: Record<string, string> = token
        ? { Authorization: `Bearer ${token}` }
        : {};

      const [dashRes, reportsRes, govRes] = await Promise.all([
        fetch('/v1/admin/dashboard/stats', { headers }).then((r) => (r.ok ? r.json() : null)),
        fetch('/v1/admin/dashboard/reports', { headers }).then((r) => (r.ok ? r.json() : null)),
        superAdmin
          ? fetch('/v1/auth/admin/governance-tracking', { headers }).then((r) =>
              r.ok ? r.json() : null
            )
          : Promise.resolve(null),
      ]);
      if (govRes) setGovernance(govRes);
      if (reportsRes) setReports(reportsRes);

      if (dashRes) {
        const leadsByStage = dashRes.leads_by_stage || {};
        const callPerformance = Array.isArray(dashRes.call_performance) ? dashRes.call_performance : [];
        const callbacksRow = callPerformance.find((r: any) => r.category === 'Callbacks');
        const problemRow = callPerformance.find((r: any) => r.category === 'Problem');
        setStats({
          staffCount: dashRes.staff_count ?? 0,
          untouchedCount: dashRes.untouched_count ?? 0,
          verificationCount: dashRes.verification_pending_count ?? 0,
          recycleCount: dashRes.recycle_count ?? 0,
          totalLeads: dashRes.total_leads ?? 0,
          newLeads: leadsByStage.new ?? 0,
          openLeads: leadsByStage.in_progress ?? 0,
          qualifiedLeads: leadsByStage.qualified ?? 0,
          convertedLeads: leadsByStage.converted ?? 0,
          totalCalls: callbacksRow?.inbound ?? 0,
          totalProblems: problemRow?.inbound ?? 0,
        });
        if (Array.isArray(dashRes.opportunity_breakdown)) {
          setOpportunityData(dashRes.opportunity_breakdown);
        }
        if (Array.isArray(dashRes.call_performance)) {
          setCallPerformanceData(dashRes.call_performance);
        }
        const ps = dashRes.property_summary || {};
        setPropertyLifecycleData([
          { stage: 'New & Assign Property', primary: ps.pending_verification || 0, verified: 0, expired: 0 },
          { stage: 'Verified & Live Property', primary: ps.live || 0, verified: ps.live || 0, expired: 0 },
          { stage: 'Deleted Properties', primary: dashRes.recycle_count || 0, verified: 0, expired: 0 },
          { stage: 'Sold Properties', primary: ps.sold || 0, verified: ps.sold || 0, expired: 0 },
        ]);
        if (Array.isArray(dashRes.recent_activities)) {
          setLiveActivities(
            dashRes.recent_activities.map((a: any) => ({
              id: a.id,
              text: `${a.action_type || 'Activity'} on ${a.lead_id}${a.outcome ? ` — ${a.outcome}` : ''}`,
              source: a.performed_by || 'CRM',
              time: a.created_at ? new Date(a.created_at).toLocaleString('en-IN') : '',
              badge: a.action_type || 'Update',
              alert: false,
            }))
          );
        }
      }
    } catch (err) {
      console.error('Failed to load dashboard stats', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const totalOpportunities = opportunityData
    .filter((curr) => curr.name !== 'All')
    .reduce((acc, curr) => acc + (curr.value || 0), 0);

  return (
    <div className="space-y-8 animate-fade-in">
      {/* 1. OPERATIONAL TODAY FOCUS HEADER (Replaces Marketing Hero) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {greeting} · {currentDateString}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Today&apos;s Operations &amp; Pipeline
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(getStoredUser(), 'leads') && (
              <button
                onClick={() => navigate('/leads')}
                className="px-4 py-2 bg-[#CE0000] hover:bg-[#A60000] text-white rounded-xl text-xs font-bold transition-colors"
              >
                Open Leads
              </button>
            )}
            <button
              onClick={() => fetchDashboardData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-500' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {reports?.today_focus && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500">New Today</div>
              <div className="text-xl font-black text-slate-900 dark:text-white">{reports.today_focus.new_today}</div>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
              <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">Overdue Follow-ups</div>
              <div className="text-xl font-black text-rose-700 dark:text-rose-300">{reports.today_focus.overdue_followups}</div>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Untouched &gt; 3h</div>
              <div className="text-xl font-black text-amber-800 dark:text-amber-300">{reports.today_focus.untouched_over_3h}</div>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Site Visits</div>
              <div className="text-xl font-black text-emerald-800 dark:text-emerald-300">{reports.today_focus.site_visits}</div>
            </div>
          </div>
        )}
      </div>

      {/* 2. 6 VIBRANT GRADIENT KPI CARDS MATCHING SCREENSHOT 1 */}
      {hasSalesView && (
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-rose-500" />
            <span>Real-Time Lead & Opportunity Portfolio</span>
          </h2>
          <span className="text-xs text-slate-400">Live Database Counters</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: New Leads (Purple Gradient) */}
          <div
            onClick={() => navigate('/leads?filter=new')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-fuchsia-600 via-purple-600 to-indigo-700 shadow-lg shadow-purple-900/20 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group"
          >
            {/* Decorative Glass Circle In Overlay */}
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <FileText className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight">{stats.newLeads}</div>
                <div className="text-xs font-semibold text-purple-100">New Leads</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-purple-100 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-purple-200">{stats.newLeads} in pipeline</span>
            </div>
          </div>

          {/* Card 2: Open Leads (Orange Gradient) */}
          <div
            onClick={() => navigate('/leads?filter=open')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-amber-500 via-orange-500 to-red-600 shadow-lg shadow-orange-900/20 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group"
          >
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <Search className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight">{stats.openLeads}</div>
                <div className="text-xs font-semibold text-orange-100">Open Leads</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-orange-100 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-orange-200">{stats.openLeads} in progress</span>
            </div>
          </div>

          {/* Card 3: Missing Leads (Deep Crimson/Brown Gradient) */}
          <div
            onClick={() => navigate('/leads?filter=untouched')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-rose-800 via-stone-800 to-neutral-900 shadow-lg shadow-rose-950/30 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group"
          >
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <Users className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight">{stats.untouchedCount}</div>
                <div className="text-xs font-semibold text-rose-200">Missing Leads</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-rose-200 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-rose-300">{stats.untouchedCount} need attention</span>
            </div>
          </div>

          {/* Card 4: Converted Opportunity (Deep Navy/Blue Gradient) */}
          <div
            onClick={() => navigate('/opportunities')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 shadow-lg shadow-blue-950/40 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group border border-slate-800/80"
          >
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <Handshake className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight text-white">{stats.convertedLeads}</div>
                <div className="text-xs font-semibold text-blue-200">Converted Opportunity</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-blue-200 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-blue-300">{stats.convertedLeads} won</span>
            </div>
          </div>

          {/* Card 5: Qualified Leads (Teal/Cyan Gradient) */}
          <div
            onClick={() => navigate('/leads?filter=qualified')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-700 shadow-lg shadow-teal-900/20 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group"
          >
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <CheckCircle2 className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight">{stats.qualifiedLeads}</div>
                <div className="text-xs font-semibold text-teal-100">Qualified Leads</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-teal-100 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-teal-200">{stats.qualifiedLeads} qualified</span>
            </div>
          </div>

          {/* Card 6: All Leads (Royal Indigo/Blue Gradient) */}
          <div
            onClick={() => navigate('/leads')}
            className="relative overflow-hidden rounded-2xl p-5 text-white bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-700 shadow-lg shadow-indigo-900/20 cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group sm:col-span-2 lg:col-span-3"
          >
            <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full bg-white/10 blur-sm pointer-events-none"></div>
            <div className="flex items-start justify-between relative z-10">
              <div className="p-3 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                <Layers className="w-6 h-6 text-white" />
              </div>
              <div className="text-right">
                <div className="text-3xl font-black tracking-tight">{stats.totalLeads}</div>
                <div className="text-xs font-semibold text-indigo-100">All Intake Leads</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs relative z-10">
              <div className="flex items-center gap-1 font-bold text-indigo-100 group-hover:underline">
                <span>More Info</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
              <span className="font-mono text-[11px] font-bold text-indigo-200">{stats.staffCount} staff · {stats.verificationCount} to verify</span>
            </div>
          </div>
        </div>
      </div>
      )}


      {/* 5. LIVE REPORTS: TEAM PERFORMANCE, SOURCE ROI, LOST REASONS & COMMISSION SLABS */}
      {reports && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.isArray(reports.team_performance) && reports.team_performance.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Team &amp; Agent Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2">Agent</th>
                      <th className="py-2 text-center">New</th>
                      <th className="py-2 text-center">Called</th>
                      <th className="py-2 text-center">Visits</th>
                      <th className="py-2 text-center">Won</th>
                      <th className="py-2 text-center">Untouched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.team_performance.map((row: any) => (
                      <tr key={row.employee_id}>
                        <td className="py-2 font-semibold">{row.name}</td>
                        <td className="py-2 text-center font-mono">{row.new}</td>
                        <td className="py-2 text-center font-mono">{row.called}</td>
                        <td className="py-2 text-center font-mono">{row.visits}</td>
                        <td className="py-2 text-center font-mono text-emerald-600 font-bold">{row.won}</td>
                        <td className="py-2 text-center font-mono text-amber-600">{row.untouched}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Source ROI &amp; Lost Reasons</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 mb-2">Source Split</div>
                {(reports.source_roi || []).slice(0, 6).map((s: any) => (
                  <div key={s.source} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{s.source}</span>
                    <span className="font-mono font-bold">{s.total} ({s.won} won)</span>
                  </div>
                ))}
                {(reports.source_roi || []).length === 0 && <p className="text-slate-400">No leads yet.</p>}
              </div>
              <div>
                <div className="font-semibold text-slate-500 mb-2">Lost Reasons</div>
                {(reports.lost_reasons || []).slice(0, 6).map((lr: any) => (
                  <div key={lr.reason} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{lr.reason}</span>
                    <span className="font-mono font-bold text-rose-600">{lr.count}</span>
                  </div>
                ))}
                {(reports.lost_reasons || []).length === 0 && <p className="text-slate-400">No lost leads recorded.</p>}
              </div>
            </div>
          </div>

          {Array.isArray(reports.commission_slabs) && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3 lg:col-span-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">CP Commission Slabs</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {reports.commission_slabs.map((slab: any) => (
                  <div key={slab.tier} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-bold text-slate-900 dark:text-white">{slab.tier} · {slab.label}</div>
                    <div className="text-slate-500 mt-1">Min Deals: {slab.min_deals}</div>
                    <div className="text-emerald-600 font-bold mt-0.5">{slab.commission_pct}% · Co-Broke {slab.co_broking_pct}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. RECHARTS ANALYTICS: OPPORTUNITY DONUT + CALL HORIZONTAL BARS (Sales / Leads roles only) */}
      {hasSalesView && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* CHART 1: OPPORTUNITY DONUT CHART (Screenshot 1) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Filter className="w-4 h-4 text-purple-500" />
                <span>Opportunity Distribution</span>
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/80">
                {totalOpportunities} Deals
              </span>
            </div>

            <div className="h-60 relative flex items-center justify-center my-3">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.95)',
                      borderRadius: '12px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Pie
                    data={opportunityData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {opportunityData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              {/* Center Donut Ring Label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-black text-slate-900 dark:text-white">
                  {totalOpportunities}
                </span>
                <span className="text-[10px] uppercase font-bold text-slate-400">Total</span>
              </div>
            </div>
          </div>

          {/* Legend Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            {opportunityData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }}></span>
                <span className="text-slate-600 dark:text-slate-400 font-medium truncate">
                  {item.name}: <strong className="text-slate-900 dark:text-white">{item.value}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* CHART 2: CALL PERFORMANCE HORIZONTAL BARS (Screenshot 2) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-blue-500" />
                <span>Call Activity & Escalations</span>
              </h3>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
                  Calls ({stats.totalCalls})
                </span>
                <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold border border-rose-200 dark:border-rose-800">
                  Problem ({stats.totalProblems})
                </span>
              </div>
            </div>

            <div className="h-64 mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={callPerformanceData}
                  margin={{ top: 10, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis type="number" fontSize={11} stroke="#94a3b8" />
                  <YAxis type="category" dataKey="category" fontSize={12} stroke="#94a3b8" width={60} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.95)',
                      borderRadius: '12px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="inbound" name="Inbound" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="connected" name="Connected" fill="#6366f1" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="siteVisit" name="Site Visit" fill="#10b981" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="followUp" name="Follow-Up" fill="#f97316" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="totalCalls" name="Total Activity" fill="#d946ef" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>Telephonic qualification tracking & customer satisfaction score</span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Live CRM Tracking</span>
          </div>
        </div>
      </div>
      )}

      {/* 5. LIVE REPORTS: TEAM PERFORMANCE, SOURCE ROI, LOST REASONS & COMMISSION SLABS */}
      {reports && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.isArray(reports.team_performance) && reports.team_performance.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Team &amp; Agent Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2">Agent</th>
                      <th className="py-2 text-center">New</th>
                      <th className="py-2 text-center">Called</th>
                      <th className="py-2 text-center">Visits</th>
                      <th className="py-2 text-center">Won</th>
                      <th className="py-2 text-center">Untouched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.team_performance.map((row: any) => (
                      <tr key={row.employee_id}>
                        <td className="py-2 font-semibold">{row.name}</td>
                        <td className="py-2 text-center font-mono">{row.new}</td>
                        <td className="py-2 text-center font-mono">{row.called}</td>
                        <td className="py-2 text-center font-mono">{row.visits}</td>
                        <td className="py-2 text-center font-mono text-emerald-600 font-bold">{row.won}</td>
                        <td className="py-2 text-center font-mono text-amber-600">{row.untouched}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Source ROI &amp; Lost Reasons</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 mb-2">Source Split</div>
                {(reports.source_roi || []).slice(0, 6).map((s: any) => (
                  <div key={s.source} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{s.source}</span>
                    <span className="font-mono font-bold">{s.total} ({s.won} won)</span>
                  </div>
                ))}
                {(reports.source_roi || []).length === 0 && <p className="text-slate-400">No leads yet.</p>}
              </div>
              <div>
                <div className="font-semibold text-slate-500 mb-2">Lost Reasons</div>
                {(reports.lost_reasons || []).slice(0, 6).map((lr: any) => (
                  <div key={lr.reason} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{lr.reason}</span>
                    <span className="font-mono font-bold text-rose-600">{lr.count}</span>
                  </div>
                ))}
                {(reports.lost_reasons || []).length === 0 && <p className="text-slate-400">No lost leads recorded.</p>}
              </div>
            </div>
          </div>

          {Array.isArray(reports.commission_slabs) && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3 lg:col-span-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">CP Commission Slabs</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {reports.commission_slabs.map((slab: any) => (
                  <div key={slab.tier} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-bold text-slate-900 dark:text-white">{slab.tier} · {slab.label}</div>
                    <div className="text-slate-500 mt-1">Min Deals: {slab.min_deals}</div>
                    <div className="text-emerald-600 font-bold mt-0.5">{slab.commission_pct}% · Co-Broke {slab.co_broking_pct}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CHART 3: PROPERTY INVENTORY LIFECYCLE (Screenshot 2) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-500" />
              <span>Property Inventory Status & Lifecycle Distribution</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live status tracking across intake, active verification, expired 90/30-day listings, and sold properties.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/properties')}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
            >
              <span>Manage Inventory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="h-72 w-full mt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={propertyLifecycleData}
              margin={{ top: 20, right: 30, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="stage" fontSize={11} stroke="#94a3b8" />
              <YAxis fontSize={11} stroke="#94a3b8" />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(15, 23, 42, 0.95)',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#fff',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
              <Bar dataKey="primary" name="Active Volume" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
              <Bar dataKey="verified" name="Verified & Legal Clear" fill="#6366f1" radius={[6, 6, 0, 0]} />
              <Bar dataKey="expired" name="30/90d Timer Expired" fill="#10b981" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 5. LIVE REPORTS: TEAM PERFORMANCE, SOURCE ROI, LOST REASONS & COMMISSION SLABS */}
      {reports && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.isArray(reports.team_performance) && reports.team_performance.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Team &amp; Agent Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2">Agent</th>
                      <th className="py-2 text-center">New</th>
                      <th className="py-2 text-center">Called</th>
                      <th className="py-2 text-center">Visits</th>
                      <th className="py-2 text-center">Won</th>
                      <th className="py-2 text-center">Untouched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.team_performance.map((row: any) => (
                      <tr key={row.employee_id}>
                        <td className="py-2 font-semibold">{row.name}</td>
                        <td className="py-2 text-center font-mono">{row.new}</td>
                        <td className="py-2 text-center font-mono">{row.called}</td>
                        <td className="py-2 text-center font-mono">{row.visits}</td>
                        <td className="py-2 text-center font-mono text-emerald-600 font-bold">{row.won}</td>
                        <td className="py-2 text-center font-mono text-amber-600">{row.untouched}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Source ROI &amp; Lost Reasons</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 mb-2">Source Split</div>
                {(reports.source_roi || []).slice(0, 6).map((s: any) => (
                  <div key={s.source} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{s.source}</span>
                    <span className="font-mono font-bold">{s.total} ({s.won} won)</span>
                  </div>
                ))}
                {(reports.source_roi || []).length === 0 && <p className="text-slate-400">No leads yet.</p>}
              </div>
              <div>
                <div className="font-semibold text-slate-500 mb-2">Lost Reasons</div>
                {(reports.lost_reasons || []).slice(0, 6).map((lr: any) => (
                  <div key={lr.reason} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{lr.reason}</span>
                    <span className="font-mono font-bold text-rose-600">{lr.count}</span>
                  </div>
                ))}
                {(reports.lost_reasons || []).length === 0 && <p className="text-slate-400">No lost leads recorded.</p>}
              </div>
            </div>
          </div>

          {Array.isArray(reports.commission_slabs) && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3 lg:col-span-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">CP Commission Slabs</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {reports.commission_slabs.map((slab: any) => (
                  <div key={slab.tier} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-bold text-slate-900 dark:text-white">{slab.tier} · {slab.label}</div>
                    <div className="text-slate-500 mt-1">Min Deals: {slab.min_deals}</div>
                    <div className="text-emerald-600 font-bold mt-0.5">{slab.commission_pct}% · Co-Broke {slab.co_broking_pct}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. LIVE SLA & ACTIVITY STREAM */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-500" />
            <span>Live Activity Stream</span>
          </h3>
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
        </div>

        <div className="space-y-3">
          {liveActivities.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No recent CRM activities recorded yet.</p>
          ) : (
            liveActivities.map((act) => (
              <div key={act.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span
                    className={`font-bold px-2 py-0.5 rounded-full ${
                      act.alert
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {act.badge}
                  </span>
                  <span className="text-slate-400">{act.time}</span>
                </div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                  {act.text}
                </p>
              </div>
            ))
          )}
        </div>
      </div>


      {/* 5. LIVE REPORTS: TEAM PERFORMANCE, SOURCE ROI, LOST REASONS & COMMISSION SLABS */}
      {reports && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.isArray(reports.team_performance) && reports.team_performance.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Team &amp; Agent Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2">Agent</th>
                      <th className="py-2 text-center">New</th>
                      <th className="py-2 text-center">Called</th>
                      <th className="py-2 text-center">Visits</th>
                      <th className="py-2 text-center">Won</th>
                      <th className="py-2 text-center">Untouched</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.team_performance.map((row: any) => (
                      <tr key={row.employee_id}>
                        <td className="py-2 font-semibold">{row.name}</td>
                        <td className="py-2 text-center font-mono">{row.new}</td>
                        <td className="py-2 text-center font-mono">{row.called}</td>
                        <td className="py-2 text-center font-mono">{row.visits}</td>
                        <td className="py-2 text-center font-mono text-emerald-600 font-bold">{row.won}</td>
                        <td className="py-2 text-center font-mono text-amber-600">{row.untouched}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Source ROI &amp; Lost Reasons</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 mb-2">Source Split</div>
                {(reports.source_roi || []).slice(0, 6).map((s: any) => (
                  <div key={s.source} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{s.source}</span>
                    <span className="font-mono font-bold">{s.total} ({s.won} won)</span>
                  </div>
                ))}
                {(reports.source_roi || []).length === 0 && <p className="text-slate-400">No leads yet.</p>}
              </div>
              <div>
                <div className="font-semibold text-slate-500 mb-2">Lost Reasons</div>
                {(reports.lost_reasons || []).slice(0, 6).map((lr: any) => (
                  <div key={lr.reason} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate pr-2">{lr.reason}</span>
                    <span className="font-mono font-bold text-rose-600">{lr.count}</span>
                  </div>
                ))}
                {(reports.lost_reasons || []).length === 0 && <p className="text-slate-400">No lost leads recorded.</p>}
              </div>
            </div>
          </div>

          {Array.isArray(reports.commission_slabs) && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3 lg:col-span-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">CP Commission Slabs</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {reports.commission_slabs.map((slab: any) => (
                  <div key={slab.tier} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-bold text-slate-900 dark:text-white">{slab.tier} · {slab.label}</div>
                    <div className="text-slate-500 mt-1">Min Deals: {slab.min_deals}</div>
                    <div className="text-emerald-600 font-bold mt-0.5">{slab.commission_pct}% · Co-Broke {slab.co_broking_pct}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. SUPER ADMIN GOVERNANCE & COMPLIANCE TRACKING (ONLY SUPER_ADMIN) */}
      {superAdmin && governance && (
        <div className="bg-white dark:bg-slate-900 border border-[#CE0000]/25 dark:border-indigo-900/60 rounded-3xl p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#CE0000] dark:text-indigo-400" />
                <span>Super Admin Governance &amp; Compliance Tracking</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live enforcement across all 8 rules: mandatory lead source, first-recorded owner, Admin-only exports, registry-only payouts, and full audit trail.
              </p>
            </div>
            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#CE0000]/10 text-[#CE0000] dark:text-indigo-300 border border-[#CE0000]/20 w-fit">
              SUPER_ADMIN ONLY
            </span>
          </div>

          {/* 5 Summary Rule Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">1. Lead Sources</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {governance.lead_sources?.total_leads ?? 0}
              </div>
              <div className="text-[11px] text-slate-500">
                Explicit UNKNOWN:{' '}
                <span className="font-bold text-amber-600">
                  {governance.lead_sources?.unknown_source_count ?? 0}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">5. First-Recorded Wins</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {governance.attribution?.first_recorded_locked_count ?? 0}
              </div>
              <div className="text-[11px] text-slate-500">
                Repeat overwrites blocked:{' '}
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  {governance.attribution?.repeat_inquiry_blocked_overwrites ?? 0}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">4. Admin Exports Logged</div>
              <div className="text-2xl font-black text-[#CE0000] dark:text-indigo-400">
                {governance.exports?.total_exports ?? 0}
              </div>
              <div className="text-[11px] text-slate-500">
                Admin-only export enforced
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">6-7. Registry Payouts</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {governance.payouts?.settled_count ?? 0}{' '}
                <span className="text-xs font-semibold text-slate-500">
                  (Pending: {governance.payouts?.pending_count ?? 0})
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Unknown creator (₹0):{' '}
                <span className="font-bold text-rose-500">
                  {governance.payouts?.unknown_creator_no_payout_leads ?? 0}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">3 &amp; 8. Recovery &amp; Config</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {(governance.security_and_settings?.recoverable_leads ?? 0) +
                  (governance.security_and_settings?.recoverable_properties ?? 0)}
              </div>
              <div className="text-[11px] text-slate-500">
                Dynamic Settings:{' '}
                <span className="font-bold text-emerald-600">
                  {governance.security_and_settings?.dynamic_settings_count ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* Source Breakdown Pills */}
          {Array.isArray(governance.lead_sources?.breakdown) &&
            governance.lead_sources.breakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase mr-1">
                  Source Breakdown:
                </span>
                {governance.lead_sources.breakdown.map((s: any) => (
                  <span
                    key={s.source}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {s.source}: <strong className="text-[#CE0000] dark:text-indigo-300">{s.count}</strong>
                  </span>
                ))}
              </div>
            )}

          {/* Recent Movements & Export Audit Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                2. Recent Lead Movements (Who / What / When)
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {(governance.movements || []).slice(0, 8).map((m: any) => (
                  <div
                    key={m.id}
                    className="text-[11px] p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#CE0000] dark:text-indigo-300">
                        {m.lead_id}
                      </span>{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        [{m.action_type}]
                      </span>{' '}
                      <span className="text-slate-500 truncate">
                        {m.note || m.outcome || ''}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {m.who}
                    </span>
                  </div>
                ))}
                {(!governance.movements || governance.movements.length === 0) && (
                  <p className="text-xs text-slate-400">No recent movements recorded yet.</p>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                4. Recent Admin Exports &amp; Config Audit Trail
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {(governance.audit_logs || []).slice(0, 8).map((log: any) => (
                  <div
                    key={log.id}
                    className="text-[11px] p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                        {log.key}
                      </span>{' '}
                      <span className="text-slate-500 truncate">
                        {log.reason || 'Updated'}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {log.who}
                    </span>
                  </div>
                ))}
                {(!governance.audit_logs || governance.audit_logs.length === 0) && (
                  <p className="text-xs text-slate-400">No audit entries yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
