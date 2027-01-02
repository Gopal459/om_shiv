import React, { useEffect, useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Rocket,
  PlusCircle,
  FileSpreadsheet,
  Kanban,
  Table as TableIcon,
  Users,
  Layers,
  Search,
  RefreshCw,
  Clock,
  Flame,
  CheckCircle2,
  Filter,
  X,
  AlertCircle,
} from 'lucide-react';
import { LeadKanbanBoard, KanbanLeadItem } from '../components/leads/LeadKanbanBoard';
import { LeadTableView } from '../components/leads/LeadTableView';
import { GroupedLeadsView, CustomerGroup } from '../components/leads/GroupedLeadsView';
import { CreateLeadModal } from '../components/leads/CreateLeadModal';
import { ImportLeadModal } from '../components/leads/ImportLeadModal';
import { getStoredUser, hasPermission } from '../utils/permissions';

interface MyWorkProps {
  onSelectLead: (leadId: string) => void;
}

export const MyWork: React.FC<MyWorkProps> = ({ onSelectLead }) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Parse URL search params
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const urlType = searchParams.get('type') || 'all';
  const urlAction = searchParams.get('action');

  // UI States
  const [viewMode, setViewMode] = useState<'KANBAN' | 'TABLE' | 'GROUPED'>('KANBAN');
  const [activeType, setActiveType] = useState<string>(urlType.toUpperCase());
  const [isCreateOpen, setIsCreateOpen] = useState(urlAction === 'create');
  const [isImportOpen, setIsImportOpen] = useState(urlAction === 'import');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Grouped view state
  const [groupedData, setGroupedData] = useState<CustomerGroup[]>([]);
  const [groupedLoading, setGroupedLoading] = useState(false);
  const [groupSearch, setGroupSearch] = useState('');

  // Dead Remark Modal state (for Kanban drag/drop or quick-advance into Dead column)
  const [deadModal, setDeadModal] = useState<{
    leadId: string;
    leadName?: string;
  } | null>(null);
  const [deadRemark, setDeadRemark] = useState('');
  const [deadError, setDeadError] = useState('');
  const [deadSubmitting, setDeadSubmitting] = useState(false);

  // Kanban Data State
  const [boardData, setBoardData] = useState<{
    new: KanbanLeadItem[];
    in_progress: KanbanLeadItem[];
    site_visit: KanbanLeadItem[];
    qualified: KanbanLeadItem[];
    converted: KanbanLeadItem[];
    disqualified: KanbanLeadItem[];
  }>({
    new: [],
    in_progress: [],
    site_visit: [],
    qualified: [],
    converted: [],
    disqualified: [],
  });

  // Unfiltered board used only for the tab counts, so counts stay stable
  // across the Buy / Rent / PG filters.
  const [countBoardData, setCountBoardData] = useState<{
    new: KanbanLeadItem[];
    in_progress: KanbanLeadItem[];
    site_visit: KanbanLeadItem[];
    qualified: KanbanLeadItem[];
    converted: KanbanLeadItem[];
    disqualified: KanbanLeadItem[];
  }>({
    new: [],
    in_progress: [],
    site_visit: [],
    qualified: [],
    converted: [],
    disqualified: [],
  });

  // Sync state if URL query params change
  useEffect(() => {
    if (urlType) {
      setActiveType(urlType.toUpperCase());
    }
    if (urlAction === 'create') setIsCreateOpen(true);
    if (urlAction === 'import') setIsImportOpen(true);
  }, [urlType, urlAction]);

  const fetchKanbanData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const token = localStorage.getItem('access_token');
      const paramType = activeType.toLowerCase();
      const query = paramType !== 'all' ? `?type=${paramType}` : '';

      const res = await fetch(`/v1/leads/kanban${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (res.ok) {
        const data = await res.json();
        setBoardData(data);
      }
    } catch (err) {
      console.error('Failed to load leads kanban', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchKanbanCounts = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/leads/kanban', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setCountBoardData(data);
      }
    } catch (err) {
      console.error('Failed to load lead counts', err);
    }
  };

  useEffect(() => {
    fetchKanbanCounts();
  }, []);

  useEffect(() => {
    fetchKanbanData();
  }, [activeType]);

  const fetchGroupedData = async () => {
    setGroupedLoading(true);
    try {
      const token = localStorage.getItem('access_token');
      const paramType = activeType.toLowerCase();
      const query = new URLSearchParams({ limit: '200' });
      if (paramType !== 'all') query.set('type', paramType);

      const res = await fetch(`/v1/leads/grouped?${query.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (res.ok) {
        const data = await res.json();
        setGroupedData(data.items || []);
      } else {
        setGroupedData([]);
      }
    } catch (err) {
      console.error('Failed to load grouped customer requests', err);
      setGroupedData([]);
    } finally {
      setGroupedLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'GROUPED') {
      fetchGroupedData();
    }
  }, [viewMode, activeType]);

  const handleStageChange = async (
    leadId: string,
    newStatus: number,
    newStage?: number,
    toColumnKey?: string
  ) => {
    // Moving to Dead / Disqualified requires a mandatory remark
    if (newStatus === 2 || toColumnKey === 'disqualified') {
      const allCards = [
        ...boardData.new,
        ...boardData.in_progress,
        ...boardData.site_visit,
        ...boardData.qualified,
        ...boardData.converted,
        ...boardData.disqualified,
      ];
      const match = allCards.find((c) => c.lead_unique_id === leadId);
      setDeadRemark('');
      setDeadError('');
      setDeadModal({ leadId, leadName: match?.contact_name });
      return;
    }

    // Optimistic UI update: instantly move the lead into the target column
    const previousBoard = { ...boardData };
    if (toColumnKey) {
      setBoardData((prev: any) => {
        let movedCard: any = null;
        const nextBoard: any = {};
        for (const k of Object.keys(prev)) {
          const found = prev[k].find((item: any) => item.lead_unique_id === leadId);
          if (found) {
            movedCard = { ...found, lead_status: newStatus, stage: newStage ?? 1 };
            nextBoard[k] = prev[k].filter((item: any) => item.lead_unique_id !== leadId);
          } else {
            nextBoard[k] = prev[k];
          }
        }
        if (movedCard && nextBoard[toColumnKey]) {
          nextBoard[toColumnKey] = [movedCard, ...nextBoard[toColumnKey]];
        }
        return nextBoard;
      });
    }

    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/leads/${leadId}/stage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lead_status: newStatus,
          stage: newStage ?? 1,
        }),
      });

      if (res.ok) {
        // Silently re-sync to get official state from server
        fetchKanbanData(true);
        fetchKanbanCounts();
      } else {
        const errData = await res.json().catch(() => null);
        setBoardData(previousBoard);
        window.alert(errData?.detail || `Failed to update stage (HTTP ${res.status})`);
      }
    } catch (err: any) {
      console.error('Failed to advance stage', err);
      setBoardData(previousBoard);
      window.alert(err?.message || 'Network error while updating stage');
    }
  };

  const handleConfirmDeadFromBoard = async () => {
    if (!deadModal) return;
    if (!deadRemark.trim()) {
      setDeadError('Dead mark karne ke liye remark / reason dalna compulsory hai.');
      return;
    }
    setDeadSubmitting(true);
    setDeadError('');
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/leads/${deadModal.leadId}/stage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lead_status: 2,
          stage: 'DEAD',
          remark: deadRemark.trim(),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.detail || `Failed to mark lead as Dead (HTTP ${res.status})`);
      }
      setDeadModal(null);
      setDeadRemark('');
      fetchKanbanData(true);
      fetchKanbanCounts();
      if (viewMode === 'GROUPED') fetchGroupedData();
    } catch (err: any) {
      setDeadError(err?.message || 'Failed to mark lead as Dead');
    } finally {
      setDeadSubmitting(false);
    }
  };

  // Flatten leads for table view
  const allLeadsList = useMemo(() => {
    return [
      ...boardData.new,
      ...boardData.in_progress,
      ...boardData.site_visit,
      ...boardData.qualified,
      ...boardData.converted,
      ...boardData.disqualified,
    ];
  }, [boardData]);

  // Flatten the unfiltered board for stable tab counts
  const countsList = useMemo(() => {
    return [
      ...countBoardData.new,
      ...countBoardData.in_progress,
      ...countBoardData.site_visit,
      ...countBoardData.qualified,
      ...countBoardData.converted,
      ...countBoardData.disqualified,
    ];
  }, [countBoardData]);

  const handleTypeTabChange = (type: string) => {
    setActiveType(type);
    navigate(`/leads?type=${type.toLowerCase()}`, { replace: true });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Header & Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2 rounded-xl bg-[#CE0000]/10 text-[#CE0000] dark:text-indigo-300 border border-[#CE0000]/20">
              <Rocket className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-display font-black text-slate-900 dark:text-white tracking-tight">
              Enterprise Leads Command Center
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            6-way inbound lead routing, interactive Kanban pipeline, 3-hour SLA tracking, and bulk import
          </p>
        </div>

        {/* Action Buttons & View Mode Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Mode Switcher */}
          <div className="p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center">
            <button
              type="button"
              onClick={() => setViewMode('KANBAN')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'KANBAN'
                  ? 'bg-white dark:bg-slate-900 text-[#CE0000] dark:text-indigo-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'TABLE'
                  ? 'bg-white dark:bg-slate-900 text-[#CE0000] dark:text-indigo-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('GROUPED')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                viewMode === 'GROUPED'
                  ? 'bg-white dark:bg-slate-900 text-[#CE0000] dark:text-indigo-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Customer Groups</span>
            </button>
          </div>

          {/* Quick Refresh */}
          <button
            onClick={() => {
              fetchKanbanData(true);
              fetchKanbanCounts();
              if (viewMode === 'GROUPED') fetchGroupedData();
            }}
            disabled={refreshing || groupedLoading}
            title="Refresh Leads"
            className="p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-[#CE0000] transition-colors shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing || groupedLoading ? 'animate-spin text-[#CE0000]' : ''}`} />
          </button>

          {/* Bulk Import & Create Lead */}
          {hasPermission(getStoredUser(), 'leads', 'create') && (
            <>
              <button
                onClick={() => setIsImportOpen(true)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all shadow-xs"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#CE0000] dark:text-indigo-400" />
                <span>Import Leads</span>
              </button>

              <button
                onClick={() => setIsCreateOpen(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold transition-all shadow-md shadow-[#CE0000]/25 active:scale-95"
              >
                <PlusCircle className="w-4 h-4 text-[#E11D2E]" />
                <span>+ Create Lead</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Property Type Filter Tabs (Buy, Rent, PG) */}
      <div className="flex items-center justify-between gap-3 overflow-x-auto pb-1">
        <div className="flex items-center gap-2">
          {[
            { id: 'ALL', label: 'All Inflows', count: countsList.length },
            { id: 'BUY', label: 'Buyer', count: countsList.filter((l) => l.lead_type === 'BUY').length },
            { id: 'RENT', label: 'Rental Inquiries', count: countsList.filter((l) => l.lead_type === 'RENT').length },
            { id: 'PG', label: 'Paying Guest (PG)', count: countsList.filter((l) => l.lead_type === 'PG').length },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleTypeTabChange(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all border ${
                activeType === tab.id
                  ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-sm shadow-[#CE0000]/20'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-[#CE0000]/40'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  activeType === tab.id
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* 3-Hour SLA Escalation Indicator */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 text-xs font-bold">
          <Clock className="w-3.5 h-3.5 animate-pulse" />
          <span>3-Hour SLA Rule Active</span>
        </div>
      </div>

      {/* View Content (Kanban / Table / Customer Groups) */}
      {viewMode === 'KANBAN' ? (
        <>
          {/* Mobile stacked card list (360px friendly, no horizontal Kanban scroll) */}
          <div className="md:hidden space-y-3">
            {allLeadsList.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                {loading ? 'Loading leads...' : 'No leads in this view.'}
              </div>
            ) : (
              allLeadsList.map((lead) => (
                <div
                  key={lead.lead_unique_id || lead.leads_id}
                  onClick={() => onSelectLead(lead.lead_unique_id || String(lead.leads_id))}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">{lead.contact_name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{lead.mobile || '—'} · {lead.lead_unique_id}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {lead.status_label}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                    {lead.requirement_title || lead.property_address}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-400">{lead.assigned_to_name || 'Unassigned'}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLead(lead.lead_unique_id || String(lead.leads_id));
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold"
                    >
                      Open Lead
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          {/* Desktop Kanban Board */}
          <div className="hidden md:block">
            <LeadKanbanBoard
              boardData={boardData}
              onSelectLead={onSelectLead}
              onStageChange={handleStageChange}
              loading={loading}
            />
          </div>
        </>
      ) : viewMode === 'TABLE' ? (
        <LeadTableView
          leads={allLeadsList}
          onSelectLead={onSelectLead}
          loading={loading}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-lg">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                placeholder="Search customer by name, mobile, property code or locality..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20"
              />
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#CE0000]/10 text-[#CE0000] dark:text-indigo-300 border border-[#CE0000]/20 text-[11px] font-bold">
              <Layers className="w-3.5 h-3.5" />
              <span>{groupedData.length} customer groups</span>
            </div>
          </div>

          <GroupedLeadsView
            groups={groupedData}
            loading={groupedLoading}
            searchTerm={groupSearch}
            onSelectLead={onSelectLead}
          />
        </div>
      )}

      {/* Inflow Modals */}
      <CreateLeadModal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          if (urlAction === 'create') navigate('/leads', { replace: true });
        }}
        onCreated={() => {
          fetchKanbanData(true);
          fetchKanbanCounts();
          if (viewMode === 'GROUPED') fetchGroupedData();
        }}
        defaultType={activeType !== 'ALL' ? activeType : 'BUY'}
      />

      <ImportLeadModal
        isOpen={isImportOpen}
        onClose={() => {
          setIsImportOpen(false);
          if (urlAction === 'import') navigate('/leads', { replace: true });
        }}
        onImported={() => {
          fetchKanbanData(true);
          fetchKanbanCounts();
        }}
      />

      {/* Mark Lead as Dead Remark Modal (Kanban Drag / Quick Advance) */}
      {deadModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deadSubmitting && setDeadModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500" />
                Mark Lead as Dead {deadModal.leadName ? `— ${deadModal.leadName}` : ''}
              </h3>
              <button
                type="button"
                disabled={deadSubmitting}
                onClick={() => setDeadModal(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Dead mark karne ke baad ye lead salesperson ki active list se hat jayegi (Super Admin / Manager record dekh sakte hain).
            </p>

            {deadError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
                {deadError}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {[
                'Budget Mismatch',
                'Not Interested',
                'Bought Elsewhere',
                'Wrong / Fake Number',
                'Not Reachable',
                'Duplicate Lead',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setDeadRemark(preset);
                    setDeadError('');
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                    deadRemark.trim().toLowerCase() === preset.toLowerCase()
                      ? 'bg-[#CE0000] text-white border-[#CE0000]'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Dead Remark / Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={deadRemark}
                onChange={(e) => {
                  setDeadRemark(e.target.value);
                  if (deadError) setDeadError('');
                }}
                placeholder="Lead dead karne ka reason likhein..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/30"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={deadSubmitting}
                onClick={() => setDeadModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deadSubmitting || !deadRemark.trim()}
                onClick={handleConfirmDeadFromBoard}
                className="px-5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {deadSubmitting ? 'Marking Dead...' : 'Confirm Mark as Dead'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyWork;
