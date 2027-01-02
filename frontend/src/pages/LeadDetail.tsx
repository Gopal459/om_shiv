import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Phone,
  Clock,
  Sliders,
  Shuffle,
  Home,
  Share2,
  History,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  X,
  Calendar,
  MessageSquare,
  MapPin,
  Tag,
  DollarSign,
  User,
  Users,
  Flame,
  Sun,
  Snowflake,
  Copy,
  ExternalLink,
  Send,
  Building,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  FileText,
  Check,
  PhoneCall,
  Bot,
} from 'lucide-react';
import { getStoredUser, hasPermission } from '../utils/permissions';

interface LeadDetailProps {
  leadId: string;
  onBack: () => void;
}

const STAGE_OPTIONS = [
  { value: 'NEW', label: 'New Intake', statusNum: 0, stageNum: 1 },
  { value: 'CONNECTED', label: 'In Progress', statusNum: 1, stageNum: 1 },
  { value: 'SITE_VISIT', label: 'Site Visit / Inspection', statusNum: 1, stageNum: 2 },
  { value: 'RESITE_VISIT', label: 'Re-Site Visit', statusNum: 1, stageNum: 3, buyOnly: true },
  { value: 'QUALIFIED', label: 'Qualified Deals', statusNum: 4, stageNum: 2 },
  { value: 'CONVERTED', label: 'Deal Closed / Won', statusNum: 5, stageNum: 4 },
  { value: 'DEAD', label: 'Dead', statusNum: 2, stageNum: 1 },
];

const DEAD_REASON_PRESETS = [
  'Budget Mismatch',
  'Not Interested',
  'Bought Elsewhere',
  'Wrong / Fake Number',
  'Not Reachable',
  'Duplicate Lead',
];

export const LeadDetail: React.FC<LeadDetailProps> = ({ leadId, onBack }) => {
  const navigate = useNavigate();
  const [lead, setLead] = useState<any>(null);
  const [customerGroup, setCustomerGroup] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [success, setSuccess] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // Quick Action Modal states
  const [activeModal, setActiveModal] = useState<
    'CALL' | 'FOLLOWUP' | 'STATUS' | 'ASSIGN' | 'PROPERTY' | 'SHARE' | 'HISTORY' | null
  >(null);

  // Form states for modals & quick inline log
  type CallBudgetUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
  const CALL_BUDGET_MULTIPLIER: Record<CallBudgetUnit, number> = {
    Crore: 10000000,
    Lakh: 100000,
    Thousand: 1000,
    Rupees: 1,
  };
  const [actionType, setActionType] = useState('CALL');
  const [outcome, setOutcome] = useState('Connected');
  const [selectedStage, setSelectedStage] = useState('CONNECTED');
  const [temperature, setTemperature] = useState<'HOT' | 'WARM' | 'COLD'>('HOT');
  const [followUpDate, setFollowUpDate] = useState('');
  const [callBudgetInput, setCallBudgetInput] = useState('');
  const [callBudgetUnit, setCallBudgetUnit] = useState<CallBudgetUnit>('Lakh');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const computedCallBudgetRupees = (() => {
    const num = parseFloat(callBudgetInput);
    if (!callBudgetInput.trim() || !Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * CALL_BUDGET_MULTIPLIER[callBudgetUnit]);
  })();

  const formattedCallBudgetPreview = (() => {
    if (computedCallBudgetRupees <= 0) return '';
    if (computedCallBudgetRupees >= 10000000) {
      return `₹ ${Number((computedCallBudgetRupees / 10000000).toFixed(2))} Crore`;
    }
    if (computedCallBudgetRupees >= 100000) {
      return `₹ ${Number((computedCallBudgetRupees / 100000).toFixed(2))} Lakh`;
    }
    return `₹ ${computedCallBudgetRupees.toLocaleString('en-IN')}`;
  })();

  // Reassignment state
  const [selectedAssignee, setSelectedAssignee] = useState('');
  const [assignRemark, setAssignRemark] = useState('');
  const [pendingDeadStage, setPendingDeadStage] = useState(false);
  const [deadRemark, setDeadRemark] = useState('');
  const [assignees, setAssignees] = useState<
    { employee_id: string; name: string; role_name?: string | null; role_code?: string | null }[]
  >([]);

  // Inline quick note state
  const [inlineNote, setInlineNote] = useState('');
  const [inlineActionType, setInlineActionType] = useState('NOTE');

  // AI Assistant & Consent state
  const [aiLogs, setAiLogs] = useState<any[]>([]);
  const [consentChannels, setConsentChannels] = useState<Record<string, any>>({});
  const [togglingConsent, setTogglingConsent] = useState(false);

  // Helper to generate a sensible future follow-up default (Tomorrow 10:00 AM)
  const getDefaultFollowUpDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    // Format to YYYY-MM-DDTHH:mm
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const setPresetDate = (type: '2hours' | 'tomorrow' | '2days' | 'nextweek') => {
    const d = new Date();
    if (type === '2hours') {
      d.setHours(d.getHours() + 2);
    } else if (type === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(10, 0, 0, 0);
    } else if (type === '2days') {
      d.setDate(d.getDate() + 2);
      d.setHours(10, 0, 0, 0);
    } else if (type === 'nextweek') {
      d.setDate(d.getDate() + 7);
      d.setHours(10, 0, 0, 0);
    }
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    setFollowUpDate(`${year}-${month}-${day}T${hours}:${minutes}`);
    setError('');
  };

  const openActionModal = (type: 'CALL' | 'FOLLOWUP' | 'STATUS' | 'ASSIGN' | 'PROPERTY' | 'SHARE' | 'HISTORY') => {
    setError('');
    setSuccess('');
    setActiveModal(type);

    if (type === 'CALL') {
      setActionType('CALL');
      setOutcome('Connected');
      if (!followUpDate) setFollowUpDate(getDefaultFollowUpDate());
      const existingBudget = Number(lead?.deal_final_price || 0);
      const isBuyLead = (lead?.lead_type || 'BUY').toUpperCase() === 'BUY';
      if (existingBudget >= 10000000) {
        setCallBudgetUnit('Crore');
        setCallBudgetInput(String(Number((existingBudget / 10000000).toFixed(4))));
      } else if (existingBudget >= 100000) {
        setCallBudgetUnit('Lakh');
        setCallBudgetInput(String(Number((existingBudget / 100000).toFixed(4))));
      } else if (existingBudget >= 1000 && existingBudget % 100 === 0) {
        setCallBudgetUnit('Thousand');
        setCallBudgetInput(String(Number((existingBudget / 1000).toFixed(2))));
      } else if (existingBudget > 0) {
        setCallBudgetUnit('Rupees');
        setCallBudgetInput(String(Math.round(existingBudget)));
      } else {
        setCallBudgetUnit(isBuyLead ? 'Lakh' : 'Thousand');
        setCallBudgetInput('');
      }
    } else if (type === 'FOLLOWUP') {
      setActionType('FOLLOW_UP');
      if (!followUpDate) setFollowUpDate(getDefaultFollowUpDate());
    } else if (type === 'ASSIGN') {
      setSelectedAssignee(lead?.assigned_to || '');
      setAssignRemark('');
    } else if (type === 'STATUS') {
      setPendingDeadStage(false);
      setDeadRemark('');
    }
  };

  const fetchLead = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setAccessDenied(false);
    setError('');
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/leads/${leadId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setLead(data);
        const normalizedStage = ['DEAD', 'LOST', 'DISQUALIFIED'].includes(String(data.stage || '').toUpperCase())
          ? 'DEAD'
          : data.stage || 'NEW';
        setSelectedStage(normalizedStage);
        if (data.temperature) setTemperature(data.temperature);
        if (data.assigned_to) setSelectedAssignee(data.assigned_to);

        if (assignees.length === 0) {
          fetch('/v1/leads/assignees', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          })
            .then((r) => (r.ok ? r.json() : []))
            .then((list) => {
              if (Array.isArray(list)) setAssignees(list);
            })
            .catch(() => {});
        }

        // Fetch AI execution history and consent status for this lead
        try {
          const authHdr: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
          const [logsRes, consentRes] = await Promise.all([
            fetch(`/v1/ai/logs?lead_id=${encodeURIComponent(leadId)}&limit=10`, { headers: authHdr }),
            data.mobile
              ? fetch(`/v1/ai/consent/${encodeURIComponent(data.mobile)}`, { headers: authHdr })
              : Promise.resolve(null),
          ]);
          if (logsRes.ok) {
            const lData = await logsRes.json();
            setAiLogs(lData.logs || []);
          }
          if (consentRes && consentRes.ok) {
            const cData = await consentRes.json();
            setConsentChannels(cData.channels || {});
          }
        } catch {
          // Non-blocking AI panel enrichment
        }
      } else if (res.status === 403) {
        setAccessDenied(true);
        setError("You don't have access to this lead");
      } else {
        setError('Lead profile not found in database');
      }
    } catch (err: any) {
      setError('Failed to load lead details from API');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLead();
  }, [leadId]);

  useEffect(() => {
    const mobile = lead?.mobile;
    if (!mobile) {
      setCustomerGroup(null);
      return;
    }
    let active = true;
    const token = localStorage.getItem('access_token');
    fetch(`/v1/leads/grouped/${encodeURIComponent(mobile)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active) setCustomerGroup(data);
      })
      .catch(() => {
        if (active) setCustomerGroup(null);
      });
    return () => {
      active = false;
    };
  }, [lead?.mobile]);

  const handleToggleConsent = async (channel: 'WHATSAPP' | 'VOICE', currentlyOptedIn: boolean) => {
    if (!lead?.mobile) return;
    setTogglingConsent(true);
    try {
      const token = localStorage.getItem('access_token');
      const endpoint = currentlyOptedIn ? '/v1/ai/consent/opt-out' : '/v1/ai/consent/opt-in';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          mobile: lead.mobile,
          channel,
          reason: currentlyOptedIn ? 'Staff toggled opt-out on LeadDetail' : 'Staff toggled opt-in on LeadDetail',
        }),
      });
      if (res.ok) {
        await fetchLead();
      }
    } finally {
      setTogglingConsent(false);
    }
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return 'Not Specified';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return dateStr;
    }
  };

  const handleCopyId = (idToCopy: string) => {
    navigator.clipboard.writeText(idToCopy);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleLogAction = async (e?: React.FormEvent, isInline = false) => {
    if (e) e.preventDefault();
    setError('');
    setSuccess('');

    // Client-side validation: ensure follow-up date is in the future
    if (followUpDate && !isInline) {
      const selectedTime = new Date(followUpDate).getTime();
      const minAllowed = Date.now() - 2 * 60 * 1000; // 2 min grace window
      if (selectedTime < minAllowed) {
        setError('Please select a future date & time for the follow-up (e.g. Tomorrow at 10:00 AM)');
        return;
      }
    }

    setSubmitting(true);

    try {
      const token = localStorage.getItem('access_token');
      const payload: any = isInline
        ? {
            action_type: inlineActionType,
            outcome: 'Note Added',
            note: inlineNote,
            temperature,
          }
        : {
            action_type: actionType,
            outcome,
            note: note || `Logged ${actionType} interaction`,
            temperature,
            follow_up_date: followUpDate ? new Date(followUpDate).toISOString() : null,
            ...(activeModal === 'CALL' && computedCallBudgetRupees > 0
              ? { deal_final_price: computedCallBudgetRupees }
              : {}),
          };

      const res = await fetch(`/v1/leads/${leadId}/log-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.detail || `Failed to record interaction (HTTP ${res.status})`);
      }

      setSuccess('Interaction recorded and lead profile updated successfully!');
      setActiveModal(null);
      setNote('');
      if (isInline) setInlineNote('');
      fetchLead(true);
    } catch (err: any) {
      setError(err.message || 'Error updating lead');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStagePatch = async (newStageVal: string, customRemark?: string) => {
    const isDeadChoice = ['DEAD', 'LOST', 'DISQUALIFIED'].includes(newStageVal.toUpperCase());
    if (isDeadChoice && !(customRemark || '').trim()) {
      setError('Dead mark karne ke liye remark / reason dalna compulsory hai.');
      return;
    }
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const targetOption = STAGE_OPTIONS.find((s) => s.value === newStageVal) || STAGE_OPTIONS[0];
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/leads/${leadId}/stage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lead_status: targetOption.statusNum,
          stage: targetOption.value,
          remark: (customRemark || '').trim() || `Stage changed to ${targetOption.label}`,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.detail || 'Could not update the stage. Please try again.');
      }

      const respData = await res.json().catch(() => null);
      setActiveModal(null);
      setPendingDeadStage(false);
      setDeadRemark('');
      if (respData?.removed_from_queue) {
        onBack();
        return;
      }
      setSuccess(`Pipeline stage updated to ${targetOption.label}!`);
      fetchLead(true);
    } catch (err: any) {
      setError(err.message || 'Error updating stage');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/leads/${leadId}/assign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          assigned_to: selectedAssignee,
          remark: assignRemark || `Transferred lead to ${selectedAssignee || 'Propira Central Desk'}`,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.detail || `Failed to transfer lead (HTTP ${res.status})`);
      }
      setSuccess(`Lead transferred to ${selectedAssignee || 'Propira Central Desk'} successfully!`);
      setActiveModal(null);
      setAssignRemark('');
      fetchLead(true);
    } catch (err: any) {
      setError(err.message || 'Error transferring lead');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3 font-sans">
        <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Loading dynamic lead profile from database...
        </p>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4 max-w-md mx-auto my-12 shadow-sm font-sans">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {accessDenied ? "You don't have access to this lead" : 'Lead Record Not Found'}
          </h3>
          <p className="text-xs text-slate-500">
            {accessDenied
              ? 'This lead is outside your assigned scope.'
              : `The lead dossier #${leadId} does not exist or has been archived.`}
          </p>
        </div>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all"
        >
          Return to Leads Queue
        </button>
      </div>
    );
  }

  // Pure dynamic values from API / DB (no hardcoded static placeholders)
  const customerName = lead.full_name || lead.contact_name || 'Valued Client';
  const leadUid = (lead.lead_id && !String(lead.lead_id).startsWith('LEAD-')) ? lead.lead_id : (lead.lead_unique_id || leadId);
  const otherCustomerRequests = (customerGroup?.requests || []).filter(
    (request: any) => !(request.lead_id && request.lead_id === leadUid)
  );
  const phone = lead.mobile ? lead.mobile.replace(/\D/g, '').slice(-10) : '';
  const displayPhone = phone ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : 'Not Provided';
  const altPhone = lead.alternate_contact_mobile || '';
  const email = lead.email || '';
  const clientAddress = lead.preferred_city || lead.address || '';
  const propertyAddress = lead.indv_property_address || lead.preferred_locality || '';
  const linkedProperty = lead.linked_property || null;
  const propertyCode =
    linkedProperty?.propertyid_no ||
    lead.property_idno ||
    lead.related_listing_id ||
    (lead.property_id > 0 ? `PROP-${lead.property_id}` : '');
  const isPropertyLinked = Boolean(propertyCode || linkedProperty);
  const formatLinkedPrice = (val?: number | null) => {
    const p = Number(val || 0);
    if (!p || p <= 0) return 'Price on Request';
    if (p >= 10_000_000) return `₹ ${Number((p / 10_000_000).toFixed(2))} Crore`;
    if (p >= 100_000) return `₹ ${Number((p / 100_000).toFixed(2))} Lakh`;
    return `₹ ${p.toLocaleString('en-IN')}`;
  };
  const dealPrice = Number(lead.deal_final_price || 0);
  const formattedDealPrice =
    dealPrice >= 10_000_000
      ? `₹ ${Number((dealPrice / 10_000_000).toFixed(2))} Crore`
      : dealPrice >= 100_000
      ? `₹ ${Number((dealPrice / 100_000).toFixed(2))} Lakh`
      : dealPrice > 0
      ? `₹ ${dealPrice.toLocaleString('en-IN')}`
      : 'Negotiable / Open';
  const leadType = (lead.lead_type || 'BUY').toUpperCase();
  const isSellLead = leadType === 'SELL' || leadType === 'SELLER' || leadType === 'OWNER';
  const rawCustomerType = (lead.customer_type || '').toUpperCase();
  const customerTypeLabel =
    rawCustomerType === 'BROKER' || lead.dealer_have === 1
      ? 'Broker / Dealer'
      : rawCustomerType === 'INVESTOR'
      ? 'Investor'
      : 'Direct User';
  const sourceName = lead.lead_source_name || lead.source || 'Website Inbound';
  const assignedDesk = lead.assigned_to_name || (lead.assigned_to ? `Staff (${lead.assigned_to})` : 'Propira Central Desk');
  const supervisorRemark = lead.lead_remark || (lead.activities && lead.activities[0]?.note) || '';
  const currentStage = lead.stage || 'NEW';
  const leadTemp = lead.temperature || 'WARM';

  // Customer initials
  const initials = customerName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n: string) => n[0].toUpperCase())
    .join('') || 'LD';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16 animate-fade-in font-sans">
      {/* 1. TOP BREADCRUMB & UTILITY BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold transition-all shadow-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Leads Queue</span>
          </button>
          <span className="text-slate-400 dark:text-slate-600">/</span>
          <span className="text-slate-500 dark:text-slate-400 font-medium">{leadType} Pipeline</span>
          <span className="text-slate-400 dark:text-slate-600">/</span>
          <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
            {leadUid}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchLead(true)}
            disabled={refreshing}
            title="Refresh from DB"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-500' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Live Sync'}</span>
          </button>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Database Active
          </span>
        </div>
      </div>

      {/* DEAD LEAD REASON BANNER (visible to Super Admin / Managers) */}
      {(lead?.lead_status_num === 2 ||
        ['DEAD', 'LOST', 'DISQUALIFIED'].includes(String(lead?.stage || '').toUpperCase())) && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-extrabold uppercase tracking-wider text-[11px]">
              Dead Lead — Removed From Salesperson Queue
            </div>
            <p className="font-semibold">
              Dead Remark: {lead?.lost_reason || lead?.lead_remark || 'No remark recorded'}
            </p>
          </div>
        </div>
      )}

      {/* MOBILE QUICK ACTIONS (360px+ above-the-fold touch targets) */}
      {(hasPermission(getStoredUser(), 'leads', 'call_log') ||
        hasPermission(getStoredUser(), 'leads', 'edit_stage') ||
        hasPermission(getStoredUser(), 'leads', 'reassign') ||
        hasPermission(getStoredUser(), 'leads', 'follow_up')) && (
        <div className="md:hidden sticky top-0 z-20 grid grid-cols-4 gap-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          {hasPermission(getStoredUser(), 'leads', 'call_log') && (
            <button
              type="button"
              onClick={() => openActionModal('CALL')}
              className="min-h-[44px] flex flex-col items-center justify-center rounded-xl bg-emerald-600 text-white text-[11px] font-bold px-2 py-1.5"
            >
              Call / Log
            </button>
          )}
          {hasPermission(getStoredUser(), 'leads', 'edit_stage') && (
            <button
              type="button"
              onClick={() => openActionModal('STATUS')}
              className="min-h-[44px] flex flex-col items-center justify-center rounded-xl bg-indigo-600 text-white text-[11px] font-bold px-2 py-1.5"
            >
              Stage
            </button>
          )}
          {hasPermission(getStoredUser(), 'leads', 'reassign') && (
            <button
              type="button"
              onClick={() => openActionModal('ASSIGN')}
              className="min-h-[44px] flex flex-col items-center justify-center rounded-xl bg-amber-600 text-white text-[11px] font-bold px-2 py-1.5"
            >
              Transfer
            </button>
          )}
          {hasPermission(getStoredUser(), 'leads', 'follow_up') && (
            <button
              type="button"
              onClick={() => openActionModal('FOLLOWUP')}
              className="min-h-[44px] flex flex-col items-center justify-center rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-[11px] font-bold px-2 py-1.5"
            >
              Follow-up
            </button>
          )}
        </div>
      )}

      {/* 1-TAP WHATSAPP TEMPLATES (hidden if phone is masked) */}
      {!lead?.mobile_masked && lead?.mobile && (
        <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
          <span className="font-bold text-emerald-700 dark:text-emerald-400">WhatsApp Quick Send:</span>
          {[
            { label: 'Intro', text: `Hi ${customerName}, thank you for contacting Propira regarding your property requirement. When is a good time to connect?` },
            { label: 'Site Visit', text: `Hi ${customerName}, confirming your Propira site visit schedule. Please reply to confirm your preferred slot.` },
            { label: 'Follow-up', text: `Hi ${customerName}, following up on your property inquiry (${leadUid}) with Propira. Let us know if you need more options.` },
          ].map((tpl) => (
            <a
              key={tpl.label}
              href={`https://wa.me/${String(lead.mobile).replace(/\D/g, '')}?text=${encodeURIComponent(tpl.text)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800"
            >
              {tpl.label}
            </a>
          ))}
        </div>
      )}

      {/* FEEDBACK ALERTS */}
      {success && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{success}</span>
          </div>
          <button onClick={() => setSuccess('')} className="hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. MODERN EXECUTIVE HERO CARD */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-2xl border border-slate-800">
        {/* Subtle Ambient Decorative Glows */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-72 h-72 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          {/* Left: Avatar + Title & Badges */}
          <div className="flex items-start gap-4 sm:gap-5">
            <div className="relative">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center font-black text-xl sm:text-2xl text-white shadow-lg shadow-emerald-900/40 border border-white/20">
                {initials}
              </div>
              <div
                title="Verified Inbound Lead"
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-400 border-2 border-slate-900 flex items-center justify-center text-slate-950"
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-white">
                  {customerName}
                </h1>
                <button
                  type="button"
                  onClick={() => handleCopyId(leadUid)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-mono text-emerald-300 font-bold transition-colors cursor-pointer"
                  title="Click to copy Lead ID"
                >
                  <span>{leadUid}</span>
                  {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 opacity-60" />}
                </button>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 font-medium flex items-center gap-2 flex-wrap">
                <span>Looking for:</span>
                <span className="font-bold text-white">
                  {propertyAddress ? `${propertyAddress}` : `${leadType} Property In Alwar`}
                </span>
                <span className="text-slate-500">•</span>
                <span className="text-emerald-400 font-semibold">{formattedDealPrice}</span>
              </p>

              {/* Tag Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {/* Lead Type Pill */}
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase tracking-wider ${
                    leadType === 'BUY'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : leadType === 'RENT'
                      ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                      : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  }`}
                >
                  {leadType === 'BUY' ? 'BUYER' : leadType} Requirement
                </span>

                {/* Source Channel Pill */}
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-white/10 border border-white/10 text-slate-200 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-emerald-400" />
                  <span>{sourceName}</span>
                </span>

                {/* Customer Type Status */}
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-white/10 border border-white/10 text-slate-300">
                  {customerTypeLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Real-time Indicators & Temperature */}
          <div className="flex flex-row lg:flex-col items-start lg:items-end justify-between w-full lg:w-auto gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/10">
            {/* Temperature Badge */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Priority:</span>
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black shadow-md ${
                  leadTemp === 'HOT'
                    ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white animate-pulse'
                    : leadTemp === 'WARM'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-400 text-slate-950 font-bold'
                    : 'bg-slate-800 text-sky-300 border border-sky-400/30'
                }`}
              >
                {leadTemp === 'HOT' ? (
                  <Flame className="w-3.5 h-3.5 fill-current" />
                ) : leadTemp === 'WARM' ? (
                  <Sun className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Snowflake className="w-3.5 h-3.5" />
                )}
                <span>{leadTemp} LEAD</span>
              </div>
            </div>

            {/* Pipeline Stage Badge */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Stage:</span>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-600/90 text-white border border-blue-400/30 shadow-xs">
                {currentStage.replace(/_/g, ' ')}
              </span>
            </div>

            {/* SLA Status Pill */}
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {lead.is_untouched
                  ? '3h SLA Escalation Watch: Untouched'
                  : lead.follow_up_date
                  ? `Next follow-up: ${formatDate(lead.follow_up_date)}`
                  : 'SLA Status: Normal'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. DOCKED MODERN QUICK ACTION DOCK */}
        <div className="mt-7 pt-5 border-t border-white/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center justify-between">
            <span>Quick Telephonic & Pipeline Actions</span>
            <span className="text-emerald-400 lowercase text-[11px] font-normal font-mono">1-click interactions</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
            {/* 1. Call */}
            {hasPermission(getStoredUser(), 'leads', 'call_log') && (
              <button
                type="button"
                onClick={() => openActionModal('CALL')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs shadow-md shadow-[#CE0000]/30 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Phone className="w-4 h-4 transition-transform group-hover:rotate-12" />
                <span>Call / Log</span>
              </button>
            )}

            {/* 2. WhatsApp Direct */}
            {hasPermission(getStoredUser(), 'leads', 'whatsapp') && (
              <button
                type="button"
                onClick={() => openActionModal('SHARE')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs shadow-md shadow-[#CE0000]/30 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 transition-transform group-hover:scale-110" />
                <span>WhatsApp</span>
              </button>
            )}

            {/* 3. Follow-up */}
            {hasPermission(getStoredUser(), 'leads', 'follow_up') && (
              <button
                type="button"
                onClick={() => openActionModal('FOLLOWUP')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-[#E11D2E] hover:bg-[#B80000] text-white font-bold text-xs shadow-md shadow-[#E11D2E]/30 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Clock className="w-4 h-4 transition-transform group-hover:scale-110" />
                <span>Follow-up</span>
              </button>
            )}

            {/* 4. Stage Switcher */}
            {hasPermission(getStoredUser(), 'leads', 'edit_stage') && (
              <button
                type="button"
                onClick={() => openActionModal('STATUS')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md shadow-amber-950/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Sliders className="w-4 h-4 transition-transform group-hover:rotate-45" />
                <span>Set Stage</span>
              </button>
            )}

            {/* 5. Transfer */}
            {hasPermission(getStoredUser(), 'leads', 'reassign') && (
              <button
                type="button"
                onClick={() => openActionModal('ASSIGN')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md shadow-purple-950/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Shuffle className="w-4 h-4 transition-transform group-hover:scale-110" />
                <span>Transfer</span>
              </button>
            )}

            {/* 6. Property */}
            {hasPermission(getStoredUser(), 'leads', 'link_property') && (
              <button
                type="button"
                onClick={() => openActionModal('PROPERTY')}
                className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-950/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <Home className="w-4 h-4 transition-transform group-hover:scale-110" />
                <span>Property</span>
              </button>
            )}

            {/* 7. Convert to Property (Sell leads only) */}
            {isSellLead &&
              (isPropertyLinked ? (
                <button
                  type="button"
                  onClick={() =>
                    linkedProperty?.property_id
                      ? navigate(`/properties/${linkedProperty.property_id}/edit`)
                      : navigate('/properties')
                  }
                  className="group flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-950/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  title={`Linked Inventory: ${linkedProperty?.title || propertyCode}`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{propertyCode}</span>
                </button>
              ) : (
                hasPermission(getStoredUser(), 'leads', 'convert_inquiries') && (
                  <button
                    type="button"
                    onClick={() => navigate(`/properties/create?fromLead=${encodeURIComponent(leadUid)}`)}
                    className="group flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs shadow-md shadow-[#CE0000]/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  >
                    <Building className="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
                    <span className="truncate">Convert Property</span>
                  </button>
                )
              ))}

            {/* 7b. Convert / View Opportunity (Buy leads only) */}
            {!isSellLead &&
              (lead.opportunity_converted === 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      lead.opportunity_id
                        ? `/opportunities?id=${lead.opportunity_id}`
                        : '/opportunities'
                    )
                  }
                  className="group flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-950/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  title="View Linked Opportunity"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">View Opportunity</span>
                </button>
              ) : (
                lead.lead_status_num !== 2 &&
                lead.lead_status_num !== 5 &&
                hasPermission(getStoredUser(), 'leads', 'convert_inquiries') && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/opportunities?fromLead=${encodeURIComponent(leadUid)}`)
                    }
                    className="group flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[#E11D2E] hover:bg-[#d93d35] text-white font-bold text-xs shadow-md shadow-[#E11D2E]/40 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                    title="Convert Lead to Opportunity"
                  >
                    <Sparkles className="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
                    <span className="truncate">Convert to Opportunity</span>
                  </button>
                )
              ))}

            {/* 8. History */}
            <button
              type="button"
              onClick={() => openActionModal('HISTORY')}
              className="group flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs border border-white/10 shadow-md transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              <History className="w-4 h-4 transition-transform group-hover:-rotate-45" />
              <span>History ({lead.activities?.length || 0})</span>
            </button>
          </div>
        </div>
      </div>

      {/* OTHER REQUESTS BY SAME CUSTOMER */}
      {otherCustomerRequests.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Other Requests by this Customer
                </h3>
                <p className="text-[11px] text-slate-400">
                  Same mobile number &middot; {customerGroup?.request_count || otherCustomerRequests.length + 1} total requests
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#CE0000]/10 text-[#CE0000] dark:text-indigo-300 text-[11px] font-bold">
              {displayPhone}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {otherCustomerRequests.map((request: any) => (
              <div
                key={`${request.source}-${request.request_id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {request.source === 'LEAD' ? 'Lead' : request.source === 'CALLBACK' ? 'Callback' : 'Website Inquiry'}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {request.request_id}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    {request.status_label || 'New'}
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <Building className="w-3.5 h-3.5 text-sky-500 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {request.property_code || 'General requirement'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {request.property_title || request.property_locality || 'No property linked'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Clock className="w-3 h-3" />
                    {request.follow_up_date
                      ? formatDate(request.follow_up_date)
                      : 'No follow-up'}
                  </span>
                  {request.lead_id ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/leads/${encodeURIComponent(request.lead_id)}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-[10px] font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open Request
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic">Not converted yet</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. THREE-COLUMN MODERN EXECUTIVE DOSSIER */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* CARD 1: CLIENT & CONTACT DOSSIER */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between space-y-5 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="space-y-4">
            {/* Header Pill */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Client & Contact
                  </h3>
                  <span className="text-[10px] text-slate-400">Direct buyer dossier</span>
                </div>
              </div>

              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {customerTypeLabel}
              </span>
            </div>

            {/* Fields */}
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Full Name</span>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5 text-sm">{customerName}</p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Primary Mobile</span>
                <div className="flex items-center justify-between mt-0.5">
                  <a
                    href={`tel:${phone}`}
                    className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                  >
                    <Phone className="w-3.5 h-3.5 text-blue-500" />
                    <span>{displayPhone}</span>
                  </a>
                  {phone && (
                    <a
                      href={`https://wa.me/91${phone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Alternate Contact</span>
                <p className="font-mono font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {altPhone ? altPhone : <span className="text-slate-400 italic">None Provided</span>}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Email Address</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {email ? (
                    <a href={`mailto:${email}`} className="text-blue-600 dark:text-blue-400 hover:underline">
                      {email}
                    </a>
                  ) : (
                    <span className="text-slate-400 italic">None Provided</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Location / City</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  <span>{clientAddress || <span className="text-slate-400 italic">Not Specified</span>}</span>
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Referral Info</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-1.5">
                  {lead.reference_relation_by && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                      {lead.reference_relation_by}
                    </span>
                  )}
                  {lead.refer_by_name || lead.refer_by_mobile ? (
                    <span>
                      {lead.refer_by_name || 'Reference'} {lead.refer_by_mobile ? `(${lead.refer_by_mobile})` : ''}
                    </span>
                  ) : !lead.reference_relation_by ? (
                    <span className="text-slate-400 italic">Direct Organic Inbound</span>
                  ) : null}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => openActionModal('CALL')}
              className="w-full py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5 text-indigo-500" />
              <span>Initiate Call Log</span>
            </button>
          </div>
        </div>

        {/* CARD 2: PROPERTY & DEAL ECONOMICS */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between space-y-5 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="space-y-4">
            {/* Header Pill */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Building className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Property & Economics
                  </h3>
                  <span className="text-[10px] text-slate-400">Inventory match details</span>
                </div>
              </div>

              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                {leadType}
              </span>
            </div>

            {/* Fields */}
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Property Code / ID</span>
                <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {propertyCode ? (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400">
                      {propertyCode}
                    </span>
                  ) : (
                    <span className="text-slate-400 italic">Unassigned Listing</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Inventory Category</span>
                <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                  {linkedProperty
                    ? `${linkedProperty.category_label} • ${linkedProperty.subcat_label}`
                    : leadType === 'RENT'
                    ? 'Residential Rental Flat'
                    : leadType === 'PG'
                    ? 'Paying Guest Accommodation'
                    : 'Residential Apartment / Villa'}
                </p>
              </div>

              {linkedProperty && (
                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-gradient-to-br from-rose-50/70 via-white to-slate-50 dark:from-slate-800/90 dark:via-slate-900 dark:to-slate-900 border border-rose-200/80 dark:border-slate-700 shadow-xs space-y-3">
                  <div className="flex items-start gap-3">
                    {linkedProperty.thumbnail ? (
                      <img
                        src={linkedProperty.thumbnail}
                        alt={linkedProperty.title}
                        className="w-20 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                        <Building className="w-6 h-6 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#CE0000]/10 text-[#CE0000] dark:text-rose-300 border border-[#CE0000]/20">
                          Enquired Inventory
                        </span>
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {linkedProperty.propertyid_no}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            linkedProperty.status_label === 'Live'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : linkedProperty.status_label === 'Sold'
                              ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {linkedProperty.status_label}
                        </span>
                      </div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                        {linkedProperty.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                          {formatLinkedPrice(linkedProperty.expected_price)}
                        </span>
                        {linkedProperty.area && (
                          <span>
                            • {linkedProperty.area} {linkedProperty.area_unit_label}
                          </span>
                        )}
                        {linkedProperty.plot_front && linkedProperty.plot_depth && (
                          <span>
                            • Size: {linkedProperty.plot_front} × {linkedProperty.plot_depth} ft
                          </span>
                        )}
                        {linkedProperty.location && <span>• {linkedProperty.location}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openActionModal('PROPERTY')}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>Full Dossier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/properties/${linkedProperty.property_id}/edit`)}
                      className="px-3 py-1.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Building className="w-3.5 h-3.5" />
                      <span>Open in CRM</span>
                    </button>
                    {linkedProperty.public_url && (
                      <a
                        href={linkedProperty.public_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#CE0000]" />
                        <span>Open on Website</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Locality / Address</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {propertyAddress || <span className="text-slate-400 italic">Open to Location Recommendations</span>}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Final Deal / Budget Price</span>
                <p className="font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 text-sm">
                  {formattedDealPrice}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Registry / Deal Date</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {lead.registry_date || lead.deal_date ? (
                    formatDate(lead.registry_date || lead.deal_date)
                  ) : (
                    <span className="text-slate-400 italic">Pending Deal Finalization</span>
                  )}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Opportunity Conversion</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {lead.opportunity_converted === 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          lead.opportunity_id
                            ? `/opportunities?id=${lead.opportunity_id}`
                            : '/opportunities'
                        )
                      }
                      className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      View Opportunity
                    </button>
                  ) : (
                    <span className="text-slate-500">In Active Sales Funnel</span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <button
              onClick={() => openActionModal('PROPERTY')}
              className="flex-1 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-sky-500" />
              <span>Property Dossier</span>
            </button>
            {isSellLead ? (
              isPropertyLinked ? (
                <button
                  onClick={() =>
                    linkedProperty?.property_id
                      ? navigate(`/properties/${linkedProperty.property_id}/edit`)
                      : navigate('/properties')
                  }
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>View Inventory</span>
                </button>
              ) : (
                <button
                  onClick={() => navigate(`/properties/create?fromLead=${encodeURIComponent(leadUid)}`)}
                  className="flex-1 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Building className="w-3.5 h-3.5" />
                  <span>Convert to Property</span>
                </button>
              )
            ) : lead.opportunity_converted === 1 ? (
              <button
                onClick={() =>
                  navigate(
                    lead.opportunity_id
                      ? `/opportunities?id=${lead.opportunity_id}`
                      : '/opportunities'
                  )
                }
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>View Opportunity</span>
              </button>
            ) : (
              lead.lead_status_num !== 2 &&
              lead.lead_status_num !== 5 && (
                <button
                  onClick={() => navigate(`/opportunities?fromLead=${encodeURIComponent(leadUid)}`)}
                  className="flex-1 py-2 rounded-xl bg-[#E11D2E] hover:bg-[#d93d35] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Convert to Opportunity</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* CARD 3: OPERATIONS & AUDIT TIMESTAMPS */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between space-y-5 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="space-y-4">
            {/* Header Pill */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Operations & SLA
                  </h3>
                  <span className="text-[10px] text-slate-400">Assignment & timestamps</span>
                </div>
              </div>

              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                Active Desk
              </span>
            </div>

            {/* Fields */}
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Assigned Desk / Staff</span>
                <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{assignedDesk}</span>
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Lead Acquisition Source</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {sourceName}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Next Scheduled Follow-up</span>
                <p className="font-bold text-rose-600 dark:text-rose-400 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-rose-500" />
                  <span>{formatDate(lead.follow_up_date)}</span>
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Inflow / Intake Date</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {formatDate(lead.created_at)}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Last Interaction / Updated</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                  {formatDate(lead.updated_at || lead.last_contacted_at)}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Latest Calling Remark</span>
                <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 italic">
                  {supervisorRemark ? `"${supervisorRemark}"` : <span className="text-slate-400">No remarks logged yet</span>}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => openActionModal('FOLLOWUP')}
              className="w-full py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-rose-500" />
              <span>Reschedule Follow-up</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4B. AI ASSISTANT & TRAI CONSENT INSIGHTS */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-emerald-500" />
              <span>AI Assistant, Consent & Execution History</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              TRAI opt-in/opt-out controls and recent automated AI actions for this lead.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['WHATSAPP', 'VOICE'] as const).map((ch) => {
              const optedIn = Boolean(consentChannels[ch]?.is_opted_in);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={togglingConsent}
                  onClick={() => handleToggleConsent(ch, optedIn)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    optedIn
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {ch}: {optedIn ? 'Opted-In' : 'Opted-Out'}
                </button>
              );
            })}
          </div>
        </div>

        {aiLogs.length > 0 ? (
          <div className="space-y-2">
            {aiLogs.slice(0, 5).map((log: any) => (
              <div
                key={log.id}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{log.agent_name}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-700">
                      {log.status}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">{log.mode}</span>
                  </div>
                  {log.output_response && (
                    <div className="text-slate-600 dark:text-slate-400">{log.output_response}</div>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {formatDate(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-400">
            No AI agent runs recorded for this lead yet.
          </div>
        )}
      </div>

      {/* 5. INTERACTIVE ACTIVITY TIMELINE & INLINE QUICK NOTE */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-500" />
              <span>Live Interaction Ledger & Audit Trail</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Comprehensive log of calls, stage transitions, site visits, and telecaller remarks.
            </p>
          </div>

          <button
            onClick={() => openActionModal('CALL')}
            className="px-3.5 py-1.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Log Call Event</span>
          </button>
        </div>

        {/* Timeline Items */}
        <div className="space-y-4">
          {lead.activities && lead.activities.length > 0 ? (
            lead.activities.map((act: any, idx: number) => (
              <div
                key={act.id || idx}
                className="relative pl-6 sm:pl-8 pb-4 border-l-2 border-slate-100 dark:border-slate-800 last:border-l-0"
              >
                {/* Node Dot */}
                <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-white dark:bg-slate-900 border-2 border-emerald-500 flex items-center justify-center">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
                        {act.action_type}
                      </span>
                      {act.outcome && (
                        <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                          {act.outcome}
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] font-mono text-slate-400">
                      {formatDate(act.created_at)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                    {act.note || 'No notes specified.'}
                  </p>

                  <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-200/40 dark:border-slate-700/40">
                    <span>Logged by: {act.logged_by || act.performed_by || 'Staff'}</span>
                    {act.stage_after && (
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        Stage: {act.stage_after}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 font-medium">
              No previous activities recorded. Use the action bar or quick note input below to record the first contact.
            </div>
          )}
        </div>

        {/* Inline Quick Note Submission */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-emerald-500" />
            <span>Add Quick Internal Note</span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={inlineNote}
              onChange={(e) => setInlineNote(e.target.value)}
              placeholder="Type client remarks, follow-up summary, or customer preference..."
              className="flex-1 px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              disabled={submitting || !inlineNote.trim()}
              onClick={() => handleLogAction(undefined, true)}
              className="px-5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Posting...' : 'Post Note'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 6. MODALS FOR THE 7 QUICK ACTIONS */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fade-in font-sans">
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-6 space-y-4">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>
                  {activeModal === 'CALL'
                    ? 'Log Telephonic Call'
                    : activeModal === 'FOLLOWUP'
                    ? 'Schedule Follow-Up Date & Time'
                    : activeModal === 'STATUS'
                    ? 'Update Lead Pipeline Stage'
                    : activeModal === 'ASSIGN'
                    ? 'Transfer Lead to Staff / Franchisee'
                    : activeModal === 'PROPERTY'
                    ? 'Linked Property Dossier'
                    : activeModal === 'SHARE'
                    ? 'Direct WhatsApp Outreach'
                    : 'Interaction History Ledger'}
                </span>
              </h3>
              <button
                onClick={() => setActiveModal(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Modal Body Content */}
            {activeModal === 'STATUS' ? (
              pendingDeadStage ? (
                <div className="space-y-4 text-xs">
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                    <div className="font-bold">Mark Lead as Dead — Remark Required</div>
                    <p className="text-[11px] mt-0.5 opacity-90">
                      Dead mark karne ke baad ye lead salesperson ki active list se hat jayegi (Super Admin / Manager record dekh sakte hain).
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Quick Reason
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DEAD_REASON_PRESETS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setDeadRemark(reason)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                            deadRemark.trim().toLowerCase() === reason.toLowerCase()
                              ? 'bg-[#CE0000] text-white border-[#CE0000]'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-300'
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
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
                        if (error) setError('');
                      }}
                      placeholder="Lead dead kyu hui uska clear reason likhein (e.g. Customer ne kahin aur plot le liya / Budget match nahi hua)..."
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setPendingDeadStage(false);
                        setError('');
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !deadRemark.trim()}
                      onClick={() => handleStagePatch('DEAD', deadRemark)}
                      className="px-5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {submitting ? 'Marking Dead...' : 'Confirm Mark as Dead'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <p className="text-slate-600 dark:text-slate-400">
                    Select new stage for <strong className="text-slate-900 dark:text-white">{customerName}</strong>:
                  </p>
                  <div className="space-y-2">
                    {STAGE_OPTIONS.filter((st) => !st.buyOnly || leadType === 'BUY').map((st) => (
                      <button
                        key={st.value}
                        type="button"
                        onClick={() => {
                          if (st.value === 'DEAD') {
                            setError('');
                            setDeadRemark(lead?.lost_reason || '');
                            setPendingDeadStage(true);
                          } else {
                            handleStagePatch(st.value);
                          }
                        }}
                        disabled={submitting}
                        className={`w-full p-3 rounded-2xl border text-left font-bold transition-all flex items-center justify-between cursor-pointer ${
                          selectedStage === st.value
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : st.value === 'DEAD'
                            ? 'border-rose-200 dark:border-rose-900/60 hover:border-rose-400 bg-rose-50/40 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{st.label}</span>
                        {selectedStage === st.value && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : activeModal === 'SHARE' ? (
              <div className="space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-300">
                  Send property recommendation and inquiry confirmation directly to customer mobile on WhatsApp:
                </p>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {`Hello ${customerName}, this is Propira regarding your inquiry for ${
                    propertyAddress || `${leadType} Property`
                  }. We have selected verified properties matching your budget (${formattedDealPrice}).`}
                </div>
                {phone ? (
                  <div className="space-y-2">
                    <a
                      href={`https://wa.me/91${phone}?text=${encodeURIComponent(
                        `Hello ${customerName}, this is Propira regarding your inquiry for ${
                          propertyAddress || `${leadType} Property`
                        }. We have selected verified properties matching your budget (${formattedDealPrice}).`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-3 rounded-2xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-[#CE0000]/25 transition-all cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Launch WhatsApp Web / App</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = `Hello ${customerName}, this is Propira regarding your inquiry for ${
                          propertyAddress || `${leadType} Property`
                        }. We have selected verified properties matching your budget (${formattedDealPrice}).`;
                        navigator.clipboard.writeText(msg);
                        setCopiedMessage(true);
                        setTimeout(() => setCopiedMessage(false), 2000);
                      }}
                      className="w-full py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedMessage ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                      <span>{copiedMessage ? 'Message Copied!' : 'Copy Message Text'}</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-rose-500 font-bold">No valid mobile number available for WhatsApp outreach.</p>
                )}
              </div>
            ) : activeModal === 'PROPERTY' ? (
              <div className="space-y-4 text-xs">
                {linkedProperty ? (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 overflow-hidden">
                    {linkedProperty.thumbnail && (
                      <div className="relative h-44 w-full bg-slate-900">
                        <img
                          src={linkedProperty.thumbnail}
                          alt={linkedProperty.title}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/75 text-white font-mono text-[11px] font-bold">
                          {linkedProperty.propertyid_no}
                        </span>
                        <span
                          className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            linkedProperty.status_label === 'Live'
                              ? 'bg-emerald-600 text-white'
                              : linkedProperty.status_label === 'Sold'
                              ? 'bg-purple-600 text-white'
                              : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {linkedProperty.status_label}
                        </span>
                      </div>
                    )}
                    <div className="p-4 space-y-3">
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          {linkedProperty.category_label} • {linkedProperty.subcat_label} ({linkedProperty.property_type_label})
                        </span>
                        <p className="font-extrabold text-slate-900 dark:text-white text-base mt-0.5">
                          {linkedProperty.title}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{linkedProperty.location}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase">Listing Price</span>
                          <p className="font-extrabold text-emerald-600 dark:text-emerald-400 text-sm">
                            {formatLinkedPrice(linkedProperty.expected_price)}
                          </p>
                        </div>
                        {linkedProperty.area && (
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Total Area</span>
                            <p className="font-bold text-slate-800 dark:text-slate-200">
                              {linkedProperty.area} {linkedProperty.area_unit_label}
                            </p>
                          </div>
                        )}
                        {linkedProperty.plot_front && linkedProperty.plot_depth && (
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Plot Size</span>
                            <p className="font-bold text-slate-800 dark:text-slate-200">
                              {linkedProperty.plot_front} × {linkedProperty.plot_depth} ft
                            </p>
                          </div>
                        )}
                        {linkedProperty.facing_label && (
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Facing</span>
                            <p className="font-bold text-slate-800 dark:text-slate-200">
                              {linkedProperty.facing_label}
                            </p>
                          </div>
                        )}
                        {linkedProperty.width_facing_road && (
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Road Width</span>
                            <p className="font-bold text-slate-800 dark:text-slate-200">
                              {linkedProperty.width_facing_road} ft
                            </p>
                          </div>
                        )}
                        {(linkedProperty.owner_name || linkedProperty.owner_mobile) && (
                          <div className="col-span-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70">
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Inventory Owner</span>
                            <p className="font-bold text-slate-800 dark:text-slate-200">
                              {linkedProperty.owner_name || 'Owner'}
                              {linkedProperty.owner_mobile ? (
                                <span className="ml-2 font-mono text-slate-500 dark:text-slate-400">
                                  ({linkedProperty.owner_mobile})
                                </span>
                              ) : null}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Inventory Reference</span>
                    <p className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                      {propertyCode || 'Unassigned / Direct Inbound Inquiry'}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 font-medium">
                      {propertyAddress || 'Customer has not linked a specific inventory code; general requirement in Alwar.'}
                    </p>
                    <div className="pt-2 flex items-center gap-3">
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">{formattedDealPrice}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium">{leadType} Mode</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                  >
                    Close
                  </button>
                  {linkedProperty?.public_url && (
                    <a
                      href={linkedProperty.public_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#CE0000]" />
                      <span>Open on Website</span>
                    </a>
                  )}
                  {isPropertyLinked ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        navigate(
                          linkedProperty?.property_id
                            ? `/properties/${linkedProperty.property_id}/edit`
                            : '/properties'
                        );
                      }}
                      className="px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Building className="w-3.5 h-3.5" />
                      <span>{linkedProperty?.property_id ? 'Open in CRM' : 'Open Inventory Hub'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        navigate(`/properties/create?fromLead=${encodeURIComponent(leadUid)}`);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Building className="w-3.5 h-3.5" />
                      <span>Convert Lead → New Inventory</span>
                    </button>
                  )}
                </div>
              </div>
            ) : activeModal === 'ASSIGN' ? (
              <form onSubmit={handleAssignSubmit} className="space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-300">
                  Transfer lead to dedicated franchisee or sales telecaller desk:
                </p>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Select Sales Rep / Franchisee
                  </label>
                  <select
                    value={selectedAssignee}
                    onChange={(e) => setSelectedAssignee(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="">Propira Central Desk (Unassigned)</option>
                    {assignees.map((emp) => (
                      <option key={emp.employee_id} value={emp.employee_id}>
                        {emp.name} ({emp.role_name || emp.role_code || emp.employee_id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Transfer Note / Reason (Optional)
                  </label>
                  <input
                    type="text"
                    value={assignRemark}
                    onChange={(e) => setAssignRemark(e.target.value)}
                    placeholder="Enter reason for transfer / instructions..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold cursor-pointer transition-colors"
                  >
                    {submitting ? 'Transferring...' : 'Confirm Transfer'}
                  </button>
                </div>
              </form>
            ) : activeModal === 'HISTORY' ? (
              <div className="space-y-3 max-h-96 overflow-y-auto custom-scrollbar text-xs">
                {lead.activities && lead.activities.length > 0 ? (
                  lead.activities.map((act: any) => (
                    <div
                      key={act.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white uppercase">{act.action_type}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{formatDate(act.created_at)}</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 font-medium">{act.note || 'No notes logged.'}</p>
                      <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                        <span>Outcome: {act.outcome || 'N/A'}</span>
                        <span>Logged by: {act.logged_by || 'Staff'}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 text-center py-6">No previous interactions logged.</p>
                )}
              </div>
            ) : (
              /* CALL & FOLLOWUP FORM */
              <form onSubmit={(e) => handleLogAction(e, false)} className="space-y-4 text-xs">
                {activeModal === 'CALL' && (
                  <>
                    {/* 1-Click Dial Banner */}
                    {phone && (
                      <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <PhoneCall className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <div>
                            <span className="text-[10px] font-bold text-slate-500 uppercase">Customer Number</span>
                            <p className="font-mono font-bold text-indigo-900 dark:text-indigo-200 text-xs">{displayPhone}</p>
                          </div>
                        </div>
                        <a
                          href={`tel:${phone}`}
                          className="px-3 py-1.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs shadow-xs transition-colors"
                        >
                          Dial Now
                        </a>
                      </div>
                    )}

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Call Discussion Outcome
                      </label>
                      <select
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="Connected">Connected & Spoke with Customer</option>
                        <option value="Site Visit Planned">Site Visit Planned</option>
                        <option value="Ringing">Ringing / Unanswered</option>
                        <option value="Call Back Later">Call Back Later / Busy</option>
                        <option value="Not Interested">Not Interested / Dead</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Customer Budget (Optional)
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <span className="absolute left-3 top-2.5 text-xs font-bold text-rose-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={callBudgetInput}
                            onChange={(e) => setCallBudgetInput(e.target.value)}
                            placeholder={
                              callBudgetUnit === 'Lakh'
                                ? 'e.g. 45'
                                : callBudgetUnit === 'Crore'
                                ? 'e.g. 3 or 0.45'
                                : callBudgetUnit === 'Thousand'
                                ? 'e.g. 15'
                                : 'e.g. 4500000'
                            }
                            className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                          />
                        </div>
                        <select
                          value={callBudgetUnit}
                          onChange={(e) => setCallBudgetUnit(e.target.value as CallBudgetUnit)}
                          className="px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                        >
                          <option value="Lakh">Lakh</option>
                          <option value="Crore">Crore</option>
                          <option value="Thousand">Thousand</option>
                          <option value="Rupees">₹ Exact</option>
                        </select>
                      </div>
                      {computedCallBudgetRupees > 0 ? (
                        <p className="mt-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          {formattedCallBudgetPreview}{' '}
                          <span className="font-mono font-medium text-slate-400">
                            (₹ {computedCallBudgetRupees.toLocaleString('en-IN')})
                          </span>
                        </p>
                      ) : (
                        <p className="mt-1 text-[10.5px] text-slate-400">
                          e.g. 45 + Lakh = ₹ 45 Lakh, 3 + Crore = ₹ 3 Crore
                        </p>
                      )}
                    </div>
                  </>
                )}

                {/* Follow-up Date Time with Quick Preset Chips */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Scheduled Follow-up Date & Time
                    </label>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Future Datetime</span>
                  </div>

                  {/* 1-Click Preset Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    <span className="text-[10px] font-bold text-slate-400">Presets:</span>
                    <button
                      type="button"
                      onClick={() => setPresetDate('2hours')}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      +2 Hours
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetDate('tomorrow')}
                      className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                    >
                      Tomorrow 10 AM
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetDate('2days')}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      In 2 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetDate('nextweek')}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      Next Week
                    </button>
                  </div>

                  <input
                    type="datetime-local"
                    value={followUpDate}
                    min={new Date(Date.now() - 60000).toISOString().slice(0, 16)}
                    onChange={(e) => {
                      setFollowUpDate(e.target.value);
                      setError('');
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Lead Priority / Temperature
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setTemperature('HOT')}
                      className={`py-2 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        temperature === 'HOT'
                          ? 'bg-[#E11D2E] text-white border-[#E11D2E] shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>Hot</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemperature('WARM')}
                      className={`py-2 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        temperature === 'WARM'
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Warm</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemperature('COLD')}
                      className={`py-2 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        temperature === 'COLD'
                          ? 'bg-sky-500 text-white border-sky-500 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Snowflake className="w-3.5 h-3.5" />
                      <span>Cold</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Interaction Remarks & Notes
                  </label>
                  <textarea
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Enter discussion details, customer preference, budget revision..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold transition-colors shadow-xs cursor-pointer"
                  >
                    {submitting ? 'Saving...' : 'Save & Record Action'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LeadDetail;
