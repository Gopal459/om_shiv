import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, hasSubmenuAccess } from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatRelativeDate,
  safeList,
  sanitizePhone,
} from '../../utils/formatters';
import { RootStackParamList } from '../../navigation/types';
import {
  ActionSheetModal,
  ActionSheetOption,
  EmptyState,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  ScreenHeader,
  DARK_BRAND_BG,
  StatCard,
  StatusBadge,
  StatusTone,
} from '../../components/ui';
import {
  AlertCircleIcon,
  LayersIcon,
  MessageSquareIcon,
  PhoneIcon,
  UserOutlineIcon,
} from '../../components/CrmIcons';
import {
  CalendarIcon,
  ClockIcon,
  LockIcon,
  RotateCcwIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'ProjectLeads'>;
type LeadTab =
  | 'all'
  | 'new'
  | 'today'
  | 'in_progress'
  | 'qualified'
  | 'disqualified'
  | 'missing';

interface ProjectLeadItem {
  id: number;
  lead_code: string;
  project_id: number;
  project_name: string;
  assigned_builder_id?: number | null;
  assigned_user_id?: number | null;
  contact_name: string;
  phone_code?: string | null;
  contact_mobile: string;
  contact_email?: string | null;
  source?: string | null;
  lead_status: number;
  lead_open: number;
  disqualified_reason?: string | null;
  followup_at?: string | null;
  deal_at?: string | null;
  registry_at?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

interface ProjectOption {
  project_id: number;
  project_name: string;
  builder_id?: number | null;
  builder_name?: string | null;
}

interface StaffOption {
  id: number;
  employee_id: string;
  name: string;
  mobile?: string | null;
}

interface LeadHistoryItem {
  id: number;
  action_type: string;
  note?: string | null;
  actor_name?: string | null;
  created_at?: string | null;
}

const LEAD_TABS: Array<{ key: LeadTab; label: string }> = [
  { key: 'all', label: 'All Leads' },
  { key: 'new', label: 'New' },
  { key: 'today', label: 'Today' },
  { key: 'in_progress', label: 'In-Progress' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'disqualified', label: 'Disqualified' },
  { key: 'missing', label: 'Missing' },
];

const STATUS_META: Record<number, { label: string; tone: StatusTone }> = {
  0: { label: 'New', tone: 'info' },
  1: { label: 'In-Progress', tone: 'warning' },
  2: { label: 'Disqualified', tone: 'danger' },
  4: { label: 'Qualified', tone: 'success' },
  5: { label: 'Converted', tone: 'purple' },
};

const NEXT_STATUS_OPTIONS: Array<{ value: number; label: string; hint: string }> = [
  { value: 1, label: 'In-Progress', hint: 'Active follow-up' },
  { value: 2, label: 'Disqualified', hint: 'Requires reason; closes lead' },
  { value: 4, label: 'Qualified', hint: 'Requires Deal & future Registry date' },
  { value: 5, label: 'Convert to Opportunity', hint: 'Locks lead as converted' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toTimeInput(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseLocalDateTimeIso(dateStr: string, timeStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  if (!/^\d{2}:\d{2}$/.test(timeStr.trim())) return null;
  const parsed = new Date(`${dateStr.trim()}T${timeStr.trim()}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function extractApiError(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = anyErr?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg;
  }
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) return anyErr.message;
  return fallback;
}

export const ProjectLeadsScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canAccessModule = hasPermission(user, 'projects');
  const canViewLeads = hasSubmenuAccess(user, 'projects', 'menu_leads', [
    'manage_leads',
    'view',
  ]);
  const canManageLeads = hasPermission(user, 'projects', 'manage_leads');
  const canCreate = hasPermission(user, 'projects', 'create') || canManageLeads;

  const [tab, setTab] = useState<LeadTab>('all');
  const [filterMode, setFilterMode] = useState<'project' | 'builder'>('project');
  const [selectedProjectKey, setSelectedProjectKey] = useState<string>('all');
  const [selectedBuilderKey, setSelectedBuilderKey] = useState<string>('all');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [leads, setLeads] = useState<ProjectLeadItem[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Selected lead & action sheet
  const [selectedLead, setSelectedLead] = useState<ProjectLeadItem | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<LeadHistoryItem[]>([]);

  // Secondary modals
  const [notesOpen, setNotesOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rsDate, setRsDate] = useState('');
  const [rsTime, setRsTime] = useState('');
  const [rsNote, setRsNote] = useState('');

  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<number>(1);
  const [disqReason, setDisqReason] = useState('');
  const [dealDate, setDealDate] = useState('');
  const [dealTime, setDealTime] = useState('');
  const [regDate, setRegDate] = useState('');
  const [regTime, setRegTime] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferUserId, setTransferUserId] = useState<number>(0);
  const [transferNote, setTransferNote] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [cProjectId, setCProjectId] = useState<number>(0);
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cNotes, setCNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Lifecycle refs
  const listRequestIdRef = useRef(0);
  const historyRequestIdRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const metaLoadedRef = useRef(false);
  const isFirstFocusRef = useRef(true);
  const sheetTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (sheetTransitionTimerRef.current) {
        clearTimeout(sheetTransitionTimerRef.current);
      }
    };
  }, []);

  const scheduleAfterSheetClose = useCallback((fn: () => void) => {
    if (sheetTransitionTimerRef.current) {
      clearTimeout(sheetTransitionTimerRef.current);
    }
    sheetTransitionTimerRef.current = setTimeout(() => {
      sheetTransitionTimerRef.current = null;
      fn();
    }, 220);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchMeta = useCallback(async () => {
    if (!canAccessModule || !canViewLeads) return;
    try {
      const [pRes, sRes] = await Promise.all([
        apiClient.get(ADMIN_ENDPOINTS.PROJECTS.LIST),
        apiClient.get(ADMIN_ENDPOINTS.PROJECTS.BUILDERS),
      ]);
      const pList = safeList<ProjectOption>(pRes.data, ['items', 'projects', 'data']);
      const sList = safeList<StaffOption>(sRes.data);
      setProjects(pList);
      if (pList[0]) {
        setCProjectId((prev) => prev || pList[0].project_id);
      }
      setStaff(sList.filter((s) => s && s.id));
      if (sList[0]) {
        setTransferUserId((prev) => prev || sList[0].id);
      }
      metaLoadedRef.current = true;
    } catch {
      // Non-fatal
    }
  }, [canAccessModule, canViewLeads]);

  const fetchLeads = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessModule || !canViewLeads) {
        setLoading(false);
        return;
      }

      const reqId = ++listRequestIdRef.current;
      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedOnceRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string> = { tab };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }
        const res = await apiClient.get(ADMIN_ENDPOINTS.PROJECTS.LEADS_LIST, { params });
        if (reqId !== listRequestIdRef.current) return;

        const items = safeList<ProjectLeadItem>(res.data, ['items', 'leads', 'data']);
        setLeads(items);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (reqId !== listRequestIdRef.current) return;
        setError(extractApiError(err, 'Unable to load project leads. Pull down to retry.'));
      } finally {
        if (reqId === listRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canAccessModule, canViewLeads, tab, debouncedSearch]
  );

  useEffect(() => {
    if (!canAccessModule || !canViewLeads) {
      setLoading(false);
      return;
    }
    if (!metaLoadedRef.current) {
      fetchMeta();
    }
  }, [canAccessModule, canViewLeads, fetchMeta]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const fetchLeadsRef = useRef(fetchLeads);
  fetchLeadsRef.current = fetchLeads;

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      fetchLeadsRef.current({ silent: true });
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchLeads({ isRefresh: true });
  }, [fetchLeads]);

  const staffMap = useMemo(() => {
    const map = new Map<number, StaffOption>();
    for (const s of staff) {
      map.set(s.id, s);
    }
    return map;
  }, [staff]);

  const projectMap = useMemo(() => {
    const map = new Map<number, ProjectOption>();
    for (const p of projects) {
      map.set(p.project_id, p);
    }
    return map;
  }, [projects]);

  const projectFilterChips = useMemo<FilterChipItem<string>[]>(() => {
    const countsByProj = new Map<number, { name: string; count: number }>();
    for (const p of projects) {
      countsByProj.set(p.project_id, { name: p.project_name, count: 0 });
    }
    for (const l of leads) {
      const existing = countsByProj.get(l.project_id);
      if (existing) {
        existing.count += 1;
      } else {
        countsByProj.set(l.project_id, { name: l.project_name, count: 1 });
      }
    }
    const chips: FilterChipItem<string>[] = [
      { key: 'all', label: 'All Projects', count: leads.length },
    ];
    countsByProj.forEach((info, pid) => {
      chips.push({
        key: String(pid),
        label: info.name,
        count: info.count,
      });
    });
    return chips;
  }, [projects, leads]);

  const builderFilterChips = useMemo<FilterChipItem<string>[]>(() => {
    const countsByBuilder = new Map<number, { name: string; count: number }>();
    for (const l of leads) {
      const bId =
        l.assigned_builder_id ?? projectMap.get(l.project_id)?.builder_id ?? null;
      if (!bId) continue;
      const label =
        staffMap.get(bId)?.name ||
        projectMap.get(l.project_id)?.builder_name ||
        `Builder #${bId}`;
      const existing = countsByBuilder.get(bId);
      if (existing) {
        existing.count += 1;
      } else {
        countsByBuilder.set(bId, { name: label, count: 1 });
      }
    }
    const chips: FilterChipItem<string>[] = [
      { key: 'all', label: 'All Builders', count: leads.length },
    ];
    countsByBuilder.forEach((info, bId) => {
      chips.push({
        key: String(bId),
        label: info.name,
        count: info.count,
      });
    });
    return chips;
  }, [leads, projectMap, staffMap]);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (filterMode === 'project' && selectedProjectKey !== 'all') {
        if (String(l.project_id) !== selectedProjectKey) return false;
      }
      if (filterMode === 'builder' && selectedBuilderKey !== 'all') {
        const bId =
          l.assigned_builder_id ?? projectMap.get(l.project_id)?.builder_id ?? null;
        if (String(bId || '') !== selectedBuilderKey) return false;
      }
      return true;
    });
  }, [leads, filterMode, selectedProjectKey, selectedBuilderKey, projectMap]);

  const stats = useMemo(() => {
    const open = filteredLeads.filter((l) => l.lead_open === 1 && l.lead_status !== 5).length;
    const qualified = filteredLeads.filter(
      (l) => l.lead_status === 4 || l.lead_status === 5
    ).length;
    const locked = filteredLeads.filter(
      (l) => l.lead_open === 0 || l.lead_status === 5
    ).length;
    return {
      total: filteredLeads.length,
      open,
      qualified,
      locked,
    };
  }, [filteredLeads]);

  const tabChips = useMemo<FilterChipItem<LeadTab>[]>(
    () =>
      LEAD_TABS.map((t) => ({
        key: t.key,
        label: t.label,
        count: t.key === tab ? leads.length : undefined,
      })),
    [tab, leads.length]
  );

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleCallLead = useCallback((lead: ProjectLeadItem) => {
    if (!isDialablePhone(lead.contact_mobile)) {
      Alert.alert(
        'Phone Unavailable',
        'Contact mobile is masked or incomplete and cannot be dialed.'
      );
      return;
    }
    const url = buildTelUrl(lead.contact_mobile);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Cannot Open Dialer', `Please dial ${lead.contact_mobile} manually.`);
    });
  }, []);

  const handleWhatsAppLead = useCallback((lead: ProjectLeadItem) => {
    if (!isDialablePhone(lead.contact_mobile)) {
      Alert.alert(
        'WhatsApp Unavailable',
        'Contact mobile is masked or incomplete and cannot open WhatsApp.'
      );
      return;
    }
    const text = `Hi ${lead.contact_name}, following up from Propira regarding ${lead.project_name} (${lead.lead_code}).`;
    const url = buildWhatsAppUrl(lead.contact_mobile, text);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
    });
  }, []);

  const openHistoryModal = useCallback(async (lead: ProjectLeadItem) => {
    setSelectedLead(lead);
    setHistoryItems([]);
    setHistoryLoading(true);
    setHistoryOpen(true);

    const reqId = ++historyRequestIdRef.current;
    try {
      const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_HISTORY.replace(
        ':id',
        String(lead.id)
      );
      const res = await apiClient.get(endpoint);
      if (reqId !== historyRequestIdRef.current) return;
      setHistoryItems(safeList<LeadHistoryItem>(res.data, ['items', 'history', 'data']));
    } catch {
      if (reqId !== historyRequestIdRef.current) return;
      setHistoryItems([]);
    } finally {
      if (reqId === historyRequestIdRef.current) {
        setHistoryLoading(false);
      }
    }
  }, []);

  const openNotesModal = useCallback((lead: ProjectLeadItem) => {
    setSelectedLead(lead);
    setEditName(lead.contact_name || '');
    setEditEmail(lead.contact_email || '');
    setEditNotes(lead.notes || '');
    setModalError(null);
    setNotesOpen(true);
  }, []);

  const handleSaveNotes = useCallback(async () => {
    if (!selectedLead || !canManageLeads) return;
    if (editName.trim().length < 2) {
      setModalError('Contact name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_UPDATE.replace(
        ':id',
        String(selectedLead.id)
      );
      await apiClient.put(endpoint, {
        contact_name: editName.trim(),
        contact_email: editEmail.trim() || null,
        notes: editNotes.trim(),
      });
      setNotesOpen(false);
      setBanner({ type: 'success', text: `Updated notes for ${selectedLead.lead_code}.` });
      await fetchLeads({ silent: true });
    } catch (err) {
      setModalError(extractApiError(err, 'Failed to update lead notes.'));
    } finally {
      setSubmitting(false);
    }
  }, [selectedLead, canManageLeads, editName, editEmail, editNotes, fetchLeads]);

  const openRescheduleModal = useCallback((lead: ProjectLeadItem) => {
    const base = new Date(Date.now() + 60 * 60 * 1000);
    setSelectedLead(lead);
    setRsDate(toDateInput(base));
    setRsTime(toTimeInput(base));
    setRsNote('');
    setModalError(null);
    setRescheduleOpen(true);
  }, []);

  const applyFollowupPreset = useCallback((hoursAhead: number, fixedHour?: number) => {
    const target = new Date(Date.now() + hoursAhead * 3_600_000);
    if (typeof fixedHour === 'number') {
      target.setHours(fixedHour, 0, 0, 0);
    }
    setRsDate(toDateInput(target));
    setRsTime(toTimeInput(target));
  }, []);

  const handleSaveReschedule = useCallback(async () => {
    if (!selectedLead || !canManageLeads) return;
    const iso = parseLocalDateTimeIso(rsDate, rsTime);
    if (!iso) {
      setModalError('Please enter valid YYYY-MM-DD date and HH:mm time.');
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_RESCHEDULE.replace(
        ':id',
        String(selectedLead.id)
      );
      await apiClient.post(endpoint, {
        followup_at: iso,
        note: rsNote.trim() || undefined,
      });
      setRescheduleOpen(false);
      setBanner({
        type: 'success',
        text: `Follow-up rescheduled for ${selectedLead.lead_code}.`,
      });
      await fetchLeads({ silent: true });
    } catch (err) {
      setModalError(extractApiError(err, 'Failed to reschedule follow-up.'));
    } finally {
      setSubmitting(false);
    }
  }, [selectedLead, canManageLeads, rsDate, rsTime, rsNote, fetchLeads]);

  const openStatusModal = useCallback((lead: ProjectLeadItem) => {
    const now = new Date();
    const futureReg = new Date(Date.now() + 7 * 86_400_000);
    setSelectedLead(lead);
    setNextStatus(lead.lead_status === 0 ? 1 : lead.lead_status);
    setDisqReason(lead.disqualified_reason || '');
    setDealDate(toDateInput(now));
    setDealTime(toTimeInput(now));
    setRegDate(toDateInput(futureReg));
    setRegTime('11:00');
    setStatusNote('');
    setModalError(null);
    setStatusOpen(true);
  }, []);

  const handleSaveStatus = useCallback(async () => {
    if (!selectedLead || !canManageLeads) return;
    setModalError(null);

    const payload: Record<string, unknown> = {
      lead_status: nextStatus,
      note: statusNote.trim() || undefined,
    };

    if (nextStatus === 2) {
      if (!disqReason.trim()) {
        setModalError('Disqualification reason is mandatory.');
        return;
      }
      payload.disqualified_reason = disqReason.trim();
    } else if (nextStatus === 4) {
      const dealIso = parseLocalDateTimeIso(dealDate, dealTime);
      const regIso = parseLocalDateTimeIso(regDate, regTime);
      if (!dealIso || !regIso) {
        setModalError('Valid Deal and Registry date/time (YYYY-MM-DD & HH:mm) are required.');
        return;
      }
      if (new Date(regIso).getTime() <= Date.now()) {
        setModalError('Registry Date/Time must be strictly in the future.');
        return;
      }
      payload.deal_at = dealIso;
      payload.registry_at = regIso;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_STATUS.replace(
        ':id',
        String(selectedLead.id)
      );
      await apiClient.post(endpoint, payload);
      setStatusOpen(false);
      setBanner({
        type: 'success',
        text: `Status updated for ${selectedLead.lead_code}.`,
      });
      await fetchLeads({ silent: true });
    } catch (err) {
      setModalError(extractApiError(err, 'Failed to update lead status.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedLead,
    canManageLeads,
    nextStatus,
    statusNote,
    disqReason,
    dealDate,
    dealTime,
    regDate,
    regTime,
    fetchLeads,
  ]);

  const openTransferModal = useCallback(
    (lead: ProjectLeadItem) => {
      setSelectedLead(lead);
      setTransferUserId(lead.assigned_user_id || staff[0]?.id || 0);
      setTransferNote('');
      setModalError(null);
      setTransferOpen(true);
    },
    [staff]
  );

  const handleSaveTransfer = useCallback(async () => {
    if (!selectedLead || !canManageLeads) return;
    if (!transferUserId) {
      setModalError('Please select a staff member to transfer to.');
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_TRANSFER.replace(
        ':id',
        String(selectedLead.id)
      );
      await apiClient.post(endpoint, {
        assigned_user_id: transferUserId,
        note: transferNote.trim() || undefined,
      });
      setTransferOpen(false);
      setBanner({
        type: 'success',
        text: `Transferred ${selectedLead.lead_code} to staff #${transferUserId}.`,
      });
      await fetchLeads({ silent: true });
    } catch (err) {
      setModalError(extractApiError(err, 'Failed to transfer lead.'));
    } finally {
      setSubmitting(false);
    }
  }, [selectedLead, canManageLeads, transferUserId, transferNote, fetchLeads]);

  const handleReopenLead = useCallback(
    async (lead: ProjectLeadItem) => {
      if (!canManageLeads) return;
      setSubmitting(true);
      setBanner(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.PROJECTS.LEADS_REOPEN.replace(
          ':id',
          String(lead.id)
        );
        await apiClient.post(endpoint, {});
        setBanner({ type: 'success', text: `Lead ${lead.lead_code} reopened.` });
        await fetchLeads({ silent: true });
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractApiError(err, 'Failed to reopen lead.'),
        });
      } finally {
        setSubmitting(false);
      }
    },
    [canManageLeads, fetchLeads]
  );

  const openCreateLeadModal = useCallback(() => {
    if (!canCreate) return;
    setCProjectId(projects[0]?.project_id || 0);
    setCName('');
    setCMobile('');
    setCEmail('');
    setCNotes('');
    setModalError(null);
    setCreateOpen(true);
  }, [canCreate, projects]);

  const handleCreateLead = useCallback(async () => {
    if (!canCreate) return;
    setModalError(null);
    if (!cProjectId) {
      setModalError('Please select a project.');
      return;
    }
    if (cName.trim().length < 2) {
      setModalError('Contact name must be at least 2 characters.');
      return;
    }
    const digits = sanitizePhone(cMobile);
    if (!/^[0-9]{10}$/.test(digits)) {
      setModalError('Contact mobile must be an exact 10-digit number.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.PROJECTS.LEADS_CREATE, {
        project_id: cProjectId,
        contact_name: cName.trim(),
        contact_mobile: digits,
        contact_email: cEmail.trim() || null,
        notes: cNotes.trim() || null,
      });
      setCreateOpen(false);
      setBanner({ type: 'success', text: 'Project lead created.' });
      await fetchLeads({ silent: true });
    } catch (err) {
      setModalError(extractApiError(err, 'Failed to create project lead.'));
    } finally {
      setSubmitting(false);
    }
  }, [canCreate, cProjectId, cName, cMobile, cEmail, cNotes, fetchLeads]);

  const actionOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedLead) return [];
    const isLocked = selectedLead.lead_open === 0 || selectedLead.lead_status === 5;
    const opts: ActionSheetOption[] = [];

    if (canManageLeads && isDialablePhone(selectedLead.contact_mobile)) {
      opts.push({
        key: 'call',
        label: 'Call Contact',
        subtitle: `${selectedLead.phone_code || '+91'} ${selectedLead.contact_mobile}`,
        icon: <PhoneIcon size={18} color={colors.success} />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => handleCallLead(target));
        },
      });
      opts.push({
        key: 'whatsapp',
        label: 'WhatsApp Contact',
        subtitle: 'Send project follow-up message',
        icon: <MessageSquareIcon size={18} color="#15803D" />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => handleWhatsAppLead(target));
        },
      });
    }

    if (canManageLeads && isLocked) {
      opts.push({
        key: 'reopen',
        label: 'Reopen Lead',
        subtitle: 'Unlock closed or converted lead for edits',
        icon: <RotateCcwIcon size={18} color="#B45309" />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => handleReopenLead(target));
        },
      });
    }

    if (canManageLeads && !isLocked) {
      opts.push({
        key: 'status',
        label: 'Update Status',
        subtitle: 'In-Progress, Disqualified, Qualified or Convert',
        icon: <LayersIcon size={18} color={colors.primary} />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => openStatusModal(target));
        },
      });
      opts.push({
        key: 'reschedule',
        label: 'Reschedule Follow-up',
        subtitle: 'Set next callback date and time',
        icon: <CalendarIcon size={18} color="#2563EB" />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => openRescheduleModal(target));
        },
      });
      opts.push({
        key: 'notes',
        label: 'Edit Contact & Notes',
        subtitle: 'Update buyer notes or email address',
        icon: <UserOutlineIcon size={18} color={colors.textPrimary} />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => openNotesModal(target));
        },
      });
      opts.push({
        key: 'transfer',
        label: 'Transfer Lead',
        subtitle: 'Assign to another staff member or builder',
        icon: <UserOutlineIcon size={18} color="#6D28D9" />,
        onPress: () => {
          const target = selectedLead;
          setActionsOpen(false);
          scheduleAfterSheetClose(() => openTransferModal(target));
        },
      });
    }

    opts.push({
      key: 'history',
      label: 'View Activity History',
      subtitle: 'Audit trail of calls, status changes & transfers',
      icon: <ClockIcon size={18} color={colors.textSecondary} />,
      onPress: () => {
        const target = selectedLead;
        setActionsOpen(false);
        scheduleAfterSheetClose(() => openHistoryModal(target));
      },
    });

    return opts;
  }, [
    selectedLead,
    canManageLeads,
    scheduleAfterSheetClose,
    handleCallLead,
    handleWhatsAppLead,
    handleReopenLead,
    openStatusModal,
    openRescheduleModal,
    openNotesModal,
    openTransferModal,
    openHistoryModal,
  ]);

  const renderLeadCard = useCallback(
    ({ item }: { item: ProjectLeadItem }) => {
      const meta = STATUS_META[item.lead_status] || { label: 'New', tone: 'info' as StatusTone };
      const isLocked = item.lead_open === 0 || item.lead_status === 5;
      const dialable = isDialablePhone(item.contact_mobile);
      const assigneeName = item.assigned_user_id
        ? staffMap.get(item.assigned_user_id)?.name || `Staff #${item.assigned_user_id}`
        : null;

      return (
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => {
            setSelectedLead(item);
            setActionsOpen(true);
          }}
          style={styles.card}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.codeRow}>
              <Text style={styles.leadCode}>{item.lead_code}</Text>
              {isLocked ? (
                <View style={styles.lockPill}>
                  <LockIcon size={11} color="#B45309" />
                  <Text style={styles.lockPillText}>Locked</Text>
                </View>
              ) : null}
            </View>
            <StatusBadge label={meta.label} tone={meta.tone} size="sm" />
          </View>

          <Text style={styles.contactName} numberOfLines={1}>
            {item.contact_name}
          </Text>
          <Text style={styles.projectName} numberOfLines={1}>
            {item.project_name}
          </Text>

          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <PhoneIcon size={13} color={colors.textSecondary} />
              <Text style={styles.metaText}>
                {item.phone_code || '+91'} {item.contact_mobile || '—'}
                {item.source ? ` • ${item.source}` : ''}
              </Text>
            </View>

            {item.followup_at ? (
              <View style={styles.metaRow}>
                <CalendarIcon size={13} color={colors.primary} />
                <Text style={styles.metaText}>
                  Follow-up: {formatRelativeDate(item.followup_at)}
                </Text>
              </View>
            ) : null}

            {assigneeName ? (
              <View style={styles.metaRow}>
                <UserOutlineIcon size={13} color={colors.textSecondary} />
                <Text style={styles.metaText}>Assigned: {assigneeName}</Text>
              </View>
            ) : null}

            {item.notes || item.disqualified_reason ? (
              <Text style={styles.notesPreview} numberOfLines={2}>
                {item.disqualified_reason
                  ? `Reason: ${item.disqualified_reason}`
                  : item.notes}
              </Text>
            ) : null}
          </View>

          <View style={styles.cardFooter}>
            <Text style={styles.createdText}>{formatRelativeDate(item.created_at)}</Text>

            <View style={styles.cardActions}>
              {canManageLeads && dialable ? (
                <>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => handleCallLead(item)}
                    style={[styles.commBtn, styles.callBtn]}
                  >
                    <PhoneIcon size={13} color={colors.success} />
                    <Text style={styles.callBtnText}>Call</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => handleWhatsAppLead(item)}
                    style={[styles.commBtn, styles.waBtn]}
                  >
                    <MessageSquareIcon size={13} color="#15803D" />
                    <Text style={styles.waBtnText}>WA</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() => {
                  setSelectedLead(item);
                  setActionsOpen(true);
                }}
                style={styles.manageBtn}
              >
                <Text style={styles.manageBtnText}>
                  {canManageLeads ? 'Manage' : 'History'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      );
    },
    [staffMap, canManageLeads, handleCallLead, handleWhatsAppLead]
  );

  if (!canAccessModule || !canViewLeads) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Project Leads"
          subtitle="Builder enquiries & follow-ups"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view Project Leads CRM."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
      <ScreenHeader
        variant="darkBrand"
        overlapBottomPad={24}
        title="Project Leads"
        subtitle={`${filteredLeads.length} leads • PP00x pipeline`}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          canCreate ? (
            <TouchableOpacity
              activeOpacity={0.84}
              onPress={openCreateLeadModal}
              style={styles.headerAddBtn}
            >
              <Text style={styles.headerAddText}>+ New</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <View style={styles.bodySheet}>
      {banner ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setBanner(null)}
          style={[
            styles.banner,
            banner.type === 'success' ? styles.bannerSuccess : styles.bannerError,
          ]}
        >
          <Text
            style={[
              styles.bannerText,
              banner.type === 'success' ? styles.bannerTextSuccess : styles.bannerTextError,
            ]}
          >
            {banner.text}
          </Text>
          <Text style={styles.bannerDismiss}>Dismiss</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.controlsWrap}>
        <View style={styles.statsRow}>
          <StatCard
            label="Leads"
            value={stats.total}
            subtitle={`${stats.open} open`}
            accentColor={colors.primary}
            style={styles.statItem}
          />
          <StatCard
            label="Qualified"
            value={stats.qualified}
            subtitle="Deals & converted"
            accentColor={colors.success}
            style={styles.statItem}
          />
          <StatCard
            label="Locked"
            value={stats.locked}
            subtitle="Closed / converted"
            accentColor="#1E1E1E"
            style={styles.statItem}
          />
        </View>

        <FilterChipBar
          items={tabChips}
          selectedKey={tab}
          onSelect={setTab}
          contentContainerStyle={styles.chipContent}
        />

        {/* Project / Builder Filter Chips */}
        <View style={styles.subFilterRow}>
          <View style={styles.filterModeSwitch}>
            <TouchableOpacity
              onPress={() => setFilterMode('project')}
              style={[
                styles.modeBtn,
                filterMode === 'project' && styles.modeBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  filterMode === 'project' && styles.modeBtnTextActive,
                ]}
              >
                Project
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setFilterMode('builder')}
              style={[
                styles.modeBtn,
                filterMode === 'builder' && styles.modeBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  filterMode === 'builder' && styles.modeBtnTextActive,
                ]}
              >
                Builder
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.subFilterChipsWrap}>
            {filterMode === 'project' ? (
              <FilterChipBar
                items={projectFilterChips}
                selectedKey={selectedProjectKey}
                onSelect={setSelectedProjectKey}
                contentContainerStyle={styles.subChipContent}
              />
            ) : (
              <FilterChipBar
                items={builderFilterChips}
                selectedKey={selectedBuilderKey}
                onSelect={setSelectedBuilderKey}
                contentContainerStyle={styles.subChipContent}
              />
            )}
          </View>
        </View>

        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder="Search PP00x, contact name, mobile, project..."
          style={styles.searchBar}
        />
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <AlertCircleIcon size={18} color="#B91C1C" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading project leads...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredLeads}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLeadCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Project Leads"
              description={
                debouncedSearch ||
                selectedProjectKey !== 'all' ||
                selectedBuilderKey !== 'all'
                  ? 'Try clearing your search or project/builder filter.'
                  : 'Project leads in this tab will appear here.'
              }
              actionLabel={canCreate ? 'Create Project Lead' : undefined}
              onAction={canCreate ? openCreateLeadModal : undefined}
            />
          }
        />
      )}
      </View>

      {/* Main Actions Sheet */}
      <ActionSheetModal
        visible={actionsOpen}
        onClose={() => setActionsOpen(false)}
        title={
          selectedLead
            ? `${selectedLead.lead_code} • ${selectedLead.contact_name}`
            : 'Lead Actions'
        }
        subtitle={selectedLead?.project_name}
        options={actionOptions}
      />

      {/* Activity History Modal */}
      <ActionSheetModal
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={selectedLead ? `History • ${selectedLead.lead_code}` : 'Activity History'}
        subtitle={selectedLead?.contact_name}
      >
        <View style={styles.modalBody}>
          {historyLoading ? (
            <View style={styles.inlineLoader}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.inlineLoaderText}>Loading activity log...</Text>
            </View>
          ) : historyItems.length === 0 ? (
            <Text style={styles.emptyHistoryText}>No activity recorded yet.</Text>
          ) : (
            historyItems.map((h) => (
              <View key={h.id} style={styles.historyCard}>
                <View style={styles.historyHeader}>
                  <Text style={styles.historyAction}>{h.action_type}</Text>
                  <Text style={styles.historyDate}>
                    {formatRelativeDate(h.created_at)}
                  </Text>
                </View>
                {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
                {h.actor_name ? (
                  <Text style={styles.historyActor}>By {h.actor_name}</Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      </ActionSheetModal>

      {/* Edit Notes & Contact Modal */}
      <ActionSheetModal
        visible={notesOpen}
        onClose={() => {
          if (!submitting) setNotesOpen(false);
        }}
        title={selectedLead ? `Update ${selectedLead.lead_code}` : 'Update Lead'}
        subtitle={selectedLead?.project_name}
      >
        <View style={styles.modalBody}>
          {modalError ? (
            <View style={styles.modalErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.modalErrorText}>{modalError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Contact Name *</Text>
          <TextInput
            value={editName}
            onChangeText={setEditName}
            placeholder="Contact name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput
            value={editEmail}
            onChangeText={setEditEmail}
            placeholder="email@example.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Notes</Text>
          <TextInput
            value={editNotes}
            onChangeText={setEditNotes}
            placeholder="Add follow-up notes or buyer preferences..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={4}
            style={[styles.input, styles.textArea]}
          />

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={submitting}
              onPress={() => setNotesOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={submitting}
              onPress={handleSaveNotes}
              style={[styles.saveBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>Save Notes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* Reschedule Follow-up Modal */}
      <ActionSheetModal
        visible={rescheduleOpen}
        onClose={() => {
          if (!submitting) setRescheduleOpen(false);
        }}
        title="Reschedule Follow-up"
        subtitle={
          selectedLead ? `${selectedLead.lead_code} • ${selectedLead.contact_name}` : undefined
        }
      >
        <View style={styles.modalBody}>
          {modalError ? (
            <View style={styles.modalErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.modalErrorText}>{modalError}</Text>
            </View>
          ) : null}

          <View style={styles.presetRow}>
            <TouchableOpacity
              onPress={() => applyFollowupPreset(1)}
              style={styles.presetChip}
            >
              <Text style={styles.presetChipText}>+1 Hour</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => applyFollowupPreset(24, 11)}
              style={styles.presetChip}
            >
              <Text style={styles.presetChipText}>Tomorrow 11 AM</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => applyFollowupPreset(72, 11)}
              style={styles.presetChip}
            >
              <Text style={styles.presetChipText}>+3 Days</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
              <TextInput
                value={rsDate}
                onChangeText={setRsDate}
                placeholder="2027-01-10"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Time (HH:mm) *</Text>
              <TextInput
                value={rsTime}
                onChangeText={setRsTime}
                placeholder="11:30"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Note (optional)</Text>
          <TextInput
            value={rsNote}
            onChangeText={setRsNote}
            placeholder="Reason for reschedule..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={submitting}
              onPress={() => setRescheduleOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={submitting}
              onPress={handleSaveReschedule}
              style={[styles.saveBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>Save Follow-up</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* Update Status Modal */}
      <ActionSheetModal
        visible={statusOpen}
        onClose={() => {
          if (!submitting) setStatusOpen(false);
        }}
        title="Update Lead Status"
        subtitle={
          selectedLead ? `${selectedLead.lead_code} • ${selectedLead.contact_name}` : undefined
        }
      >
        <View style={styles.modalBody}>
          {modalError ? (
            <View style={styles.modalErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.modalErrorText}>{modalError}</Text>
            </View>
          ) : null}

          <View style={styles.statusChoices}>
            {NEXT_STATUS_OPTIONS.map((opt) => {
              const active = nextStatus === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  activeOpacity={0.8}
                  onPress={() => setNextStatus(opt.value)}
                  style={[styles.statusChoiceCard, active && styles.statusChoiceActive]}
                >
                  <Text
                    style={[
                      styles.statusChoiceLabel,
                      active && styles.statusChoiceLabelActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[
                      styles.statusChoiceHint,
                      active && styles.statusChoiceHintActive,
                    ]}
                  >
                    {opt.hint}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {nextStatus === 2 ? (
            <>
              <Text style={styles.fieldLabel}>Disqualification Reason *</Text>
              <TextInput
                value={disqReason}
                onChangeText={setDisqReason}
                placeholder="Budget mismatch, not interested..."
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          ) : null}

          {nextStatus === 4 ? (
            <>
              <View style={styles.twoColRow}>
                <View style={styles.colHalf}>
                  <Text style={styles.fieldLabel}>Deal Date *</Text>
                  <TextInput
                    value={dealDate}
                    onChangeText={setDealDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={styles.colHalf}>
                  <Text style={styles.fieldLabel}>Deal Time *</Text>
                  <TextInput
                    value={dealTime}
                    onChangeText={setDealTime}
                    placeholder="HH:mm"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>
              <View style={styles.twoColRow}>
                <View style={styles.colHalf}>
                  <Text style={styles.fieldLabel}>Future Registry Date *</Text>
                  <TextInput
                    value={regDate}
                    onChangeText={setRegDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={styles.colHalf}>
                  <Text style={styles.fieldLabel}>Registry Time *</Text>
                  <TextInput
                    value={regTime}
                    onChangeText={setRegTime}
                    placeholder="HH:mm"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Remark / Note (optional)</Text>
          <TextInput
            value={statusNote}
            onChangeText={setStatusNote}
            placeholder="Status change note..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={submitting}
              onPress={() => setStatusOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={submitting}
              onPress={handleSaveStatus}
              style={[styles.saveBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>Update Status</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* Transfer Lead Modal */}
      <ActionSheetModal
        visible={transferOpen}
        onClose={() => {
          if (!submitting) setTransferOpen(false);
        }}
        title="Transfer Project Lead"
        subtitle={
          selectedLead ? `${selectedLead.lead_code} • ${selectedLead.contact_name}` : undefined
        }
      >
        <View style={styles.modalBody}>
          {modalError ? (
            <View style={styles.modalErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.modalErrorText}>{modalError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Select Staff / Builder *</Text>
          <View style={styles.staffList}>
            {staff.map((s) => {
              const active = transferUserId === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => setTransferUserId(s.id)}
                  style={[styles.staffOption, active && styles.staffOptionActive]}
                >
                  <Text style={[styles.staffName, active && styles.staffNameActive]}>
                    {s.name}
                  </Text>
                  <Text style={[styles.staffEmpId, active && styles.staffEmpIdActive]}>
                    {s.employee_id}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Transfer Note (optional)</Text>
          <TextInput
            value={transferNote}
            onChangeText={setTransferNote}
            placeholder="Reason for transfer..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={submitting}
              onPress={() => setTransferOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={submitting}
              onPress={handleSaveTransfer}
              style={[styles.saveBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>Transfer Lead</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* Create Lead Modal */}
      <ActionSheetModal
        visible={createOpen}
        onClose={() => {
          if (!submitting) setCreateOpen(false);
        }}
        title="Create Project Lead"
        subtitle="Creates a PP00x buyer lead and auto-assigns builder"
      >
        <View style={styles.modalBody}>
          {modalError ? (
            <View style={styles.modalErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.modalErrorText}>{modalError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Project *</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalPills}
          >
            {projects.map((p) => {
              const active = cProjectId === p.project_id;
              return (
                <TouchableOpacity
                  key={p.project_id}
                  onPress={() => setCProjectId(p.project_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {p.project_name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.fieldLabel}>Contact Name *</Text>
          <TextInput
            value={cName}
            onChangeText={setCName}
            placeholder="Full name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>10-Digit Mobile *</Text>
          <TextInput
            value={cMobile}
            onChangeText={(txt) => setCMobile(sanitizePhone(txt).slice(0, 10))}
            placeholder="9876543210"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            maxLength={10}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Email (optional)</Text>
          <TextInput
            value={cEmail}
            onChangeText={setCEmail}
            placeholder="email@example.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Notes (optional)</Text>
          <TextInput
            value={cNotes}
            onChangeText={setCNotes}
            placeholder="Buyer requirements..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={submitting}
              onPress={() => setCreateOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={submitting}
              onPress={handleCreateLead}
              style={[styles.saveBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>Save Lead</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerAddBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: '#D7191F',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 4,
  },
  headerAddText: {
    color: colors.textWhite,
    fontSize: 13,
    fontWeight: '800',
  },
  bodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  bannerError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    marginRight: 8,
  },
  bannerTextSuccess: {
    color: '#15803D',
  },
  bannerTextError: {
    color: '#B91C1C',
  },
  bannerDismiss: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
  controlsWrap: {
    paddingTop: 12,
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
  },
  statItem: {
    flex: 1,
  },
  chipContent: {
    paddingHorizontal: 16,
    paddingVertical: 2,
  },
  subFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    gap: 6,
  },
  filterModeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 2,
  },
  modeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modeBtnActive: {
    backgroundColor: colors.accent,
  },
  modeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeBtnTextActive: {
    color: colors.textWhite,
  },
  subFilterChipsWrap: {
    flex: 1,
  },
  subChipContent: {
    paddingLeft: 2,
    paddingRight: 16,
    paddingVertical: 2,
  },
  searchBar: {
    marginHorizontal: 16,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: {
    color: colors.textWhite,
    fontSize: 11,
    fontWeight: '700',
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 12,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
    ...shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  leadCode: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  lockPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
  },
  contactName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  projectName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  metaList: {
    gap: 4,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  notesPreview: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  createdText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  commBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  callBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  callBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  waBtn: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  waBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  manageBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  manageBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  modalBody: {
    gap: 10,
    paddingBottom: 16,
  },
  inlineLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  inlineLoaderText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  emptyHistoryText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 20,
  },
  historyCard: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyAction: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  historyDate: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  historyNote: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  historyActor: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  modalErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: -4,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 8,
  },
  colHalf: {
    flex: 1,
    gap: 6,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  statusChoices: {
    gap: 8,
  },
  statusChoiceCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  statusChoiceActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  statusChoiceLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  statusChoiceLabelActive: {
    color: colors.textWhite,
  },
  statusChoiceHint: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 2,
  },
  statusChoiceHintActive: {
    color: 'rgba(255,255,255,0.85)',
  },
  staffList: {
    gap: 6,
  },
  staffOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  staffOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  staffName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  staffNameActive: {
    color: colors.textWhite,
  },
  staffEmpId: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  staffEmpIdActive: {
    color: 'rgba(255,255,255,0.85)',
  },
  horizontalPills: {
    gap: 6,
    paddingVertical: 2,
  },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  miniChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  miniChipTextActive: {
    color: colors.textWhite,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textWhite,
  },
  disabledBtn: {
    opacity: 0.6,
  },
});

export default ProjectLeadsScreen;
