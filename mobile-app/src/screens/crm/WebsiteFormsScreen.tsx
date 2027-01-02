import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Linking,
  Alert,
  TextInput,
  Switch,
  StatusBar,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, hasSubmenuAccess } from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatInrPrice,
  formatRelativeDate,
  safeList,
  sanitizePhone,
} from '../../utils/formatters';
import { RootStackParamList } from '../../navigation/types';
import {
  ScreenHeader,
  StatCard,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  StatusBadge,
  StatusTone,
  EmptyState,
  ActionSheetModal,
  ActionSheetOption,
  LinkedInventoryCard,
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  InboxIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  ClockIcon,
  CalendarIcon,
  CheckCircleIcon,
  LockIcon,
  RotateCcwIcon,
  MailIcon,
  FileTextIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type WebsiteFormsNavProp = NativeStackNavigationProp<RootStackParamList>;
type WebsiteFormsRouteProp = RouteProp<RootStackParamList, 'WebsiteForms'>;

type FormMode = 'callbacks' | 'problems' | 'inquiries';
type CallbackTab =
  | 'new'
  | 'today'
  | 'open'
  | 'missing'
  | 'converted'
  | 'all'
  | 'converted_property';
type CallbackSortBy = 'created_date' | 'followup_datetime' | 'name';
type CallbackOrderBy = 'desc' | 'asc';
type ProblemStatus = 'NEW' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED';
type ProblemFilterStatus = 'ALL' | ProblemStatus;
type InquiryStatusFilter = 'all' | 'pending' | 'converted';

interface LinkedPropertySummary {
  property_id: number;
  propertyid_no?: string | null;
  title?: string | null;
  expected_price?: number | null;
  area?: string | number | null;
  area_unit_label?: string | null;
  location?: string | null;
  status_label?: string | null;
}

interface CallbackSummary {
  callback_id: number;
  lead_unique_id?: string | null;
  name: string;
  mobile_number: string;
  phone_code?: string | null;
  message?: string | null;
  property_id?: number | null;
  property_code?: string | null;
  property_title?: string | null;
  linked_property?: LinkedPropertySummary | null;
  assigned_user_id?: string | null;
  assigned_user_name?: string | null;
  lead_status: number;
  status_label?: string | null;
  calls_status: number;
  lead_open: number;
  disqualified_reason: number;
  disqualified_reason_label?: string | null;
  current_update?: string | null;
  last_remark?: string | null;
  followup_datetime?: string | null;
  lead_converted: number;
  converted_lead_id?: string | null;
  created_date?: string | null;
  modified_date?: string | null;
  is_repeat?: boolean;
  repeat_count?: number;
}

interface CallbackRescheduleLogItem {
  id: number;
  old_followup_datetime?: string | null;
  new_followup_datetime: string;
  current_update?: string | null;
  remark?: string | null;
  rescheduled_by?: string | null;
  rescheduled_by_name?: string | null;
  created_at: string;
}

interface CallbackActivityItem {
  id: number;
  action_type: string;
  title: string;
  status_before?: number | null;
  status_after?: number | null;
  remark?: string | null;
  performed_by?: string | null;
  performed_by_name?: string | null;
  created_at: string;
}

interface CallbackDetail extends CallbackSummary {
  reschedule_history?: CallbackRescheduleLogItem[];
  activities?: CallbackActivityItem[];
}

interface DashboardCounts {
  new_calls: number;
  today_calls: number;
  open_calls: number;
  missing_calls: number;
  converted_leads: number;
  all_calls: number;
  converted_property: number;
}

interface AssigneeOption {
  employee_id: string;
  name: string;
  role_name?: string | null;
  role_code?: string | null;
  is_active?: boolean;
}

interface ProblemReportItem {
  id: number;
  inquiry_type?: string | null;
  full_name: string;
  mobile: string;
  email?: string | null;
  details?: Record<string, unknown> | null;
  status: ProblemStatus;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  related_property_code?: string | null;
  property_title?: string | null;
  linked_property?: LinkedPropertySummary | null;
  resolution_remark?: string | null;
  resolved_by?: string | null;
  resolved_by_name?: string | null;
  resolved_at?: string | null;
  is_converted: boolean;
  converted_lead_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface ProblemCounts {
  all: number;
  new: number;
  in_review: number;
  resolved: number;
  rejected: number;
}

interface WebsiteInquiryItem {
  id: number;
  inquiry_type: string;
  full_name: string;
  mobile: string;
  email?: string | null;
  details?: string | Record<string, unknown> | null;
  related_property_code?: string | null;
  linked_property?: LinkedPropertySummary | null;
  is_converted: boolean;
  converted_lead_id?: string | null;
  created_at: string;
}

const MODE_DEFINITIONS: Array<{
  key: FormMode;
  label: string;
  menuKey: string;
}> = [
  { key: 'callbacks', label: 'Callbacks', menuKey: 'menu_callbacks' },
  { key: 'problems', label: 'Problems', menuKey: 'menu_problems' },
  { key: 'inquiries', label: 'Inquiries', menuKey: 'menu_inquiries' },
];

const CALLBACK_TABS: Array<{
  key: CallbackTab;
  label: string;
  countKey: keyof DashboardCounts;
}> = [
  { key: 'new', label: 'New', countKey: 'new_calls' },
  { key: 'today', label: 'Today', countKey: 'today_calls' },
  { key: 'open', label: 'Open', countKey: 'open_calls' },
  { key: 'missing', label: 'Missing', countKey: 'missing_calls' },
  { key: 'converted', label: 'Converted', countKey: 'converted_leads' },
  { key: 'all', label: 'All', countKey: 'all_calls' },
  { key: 'converted_property', label: 'Prop Conv', countKey: 'converted_property' },
];

const PROBLEM_TABS: Array<{
  key: ProblemFilterStatus;
  label: string;
  countKey: keyof ProblemCounts;
}> = [
  { key: 'ALL', label: 'All', countKey: 'all' },
  { key: 'NEW', label: 'New', countKey: 'new' },
  { key: 'IN_REVIEW', label: 'In Review', countKey: 'in_review' },
  { key: 'RESOLVED', label: 'Resolved', countKey: 'resolved' },
  { key: 'REJECTED', label: 'Rejected', countKey: 'rejected' },
];

const INQUIRY_STATUS_TABS: Array<{ key: InquiryStatusFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'converted', label: 'Converted' },
];

const INQUIRY_TYPES: Array<{ key: string; label: string }> = [
  { key: '', label: 'All Types' },
  { key: 'CONTACT', label: 'Contact' },
  { key: 'PROPERTY_LEAD', label: 'Property Lead' },
  { key: 'SERVICE', label: 'Services' },
  { key: 'SERVICE_LOAN', label: 'Home Loan' },
  { key: 'SERVICE_LEGAL', label: 'Legal / RERA' },
  { key: 'SERVICE_FACILITY', label: 'Facilities' },
  { key: 'OWNER_LISTING', label: 'Owner Listing' },
  { key: 'FRANCHISEE_REQUEST', label: 'Franchise' },
  { key: 'NEWSLETTER', label: 'Newsletter' },
];

const CALLBACK_STATUS_META: Record<number, { label: string; tone: StatusTone }> = {
  0: { label: 'New', tone: 'primary' },
  1: { label: 'In Progress', tone: 'info' },
  2: { label: 'Disqualified', tone: 'danger' },
  3: { label: 'Solved', tone: 'success' },
  4: { label: 'Qualified', tone: 'warning' },
  5: { label: 'Converted to Lead', tone: 'purple' },
  6: { label: 'Converted Property', tone: 'success' },
};

const CHANGEABLE_STATUS_CODES: number[] = [0, 1, 2, 3, 4, 6];

const DISQUALIFIED_REASONS: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Inaccurate Data' },
  { id: 2, label: 'Not Interested' },
  { id: 3, label: 'Not Response' },
  { id: 4, label: 'Call Me Later' },
  { id: 5, label: 'Disconnecting Call' },
  { id: 6, label: 'Rejected' },
  { id: 7, label: 'Other' },
];

const CURRENT_UPDATE_OPTIONS: readonly string[] = [
  'Interested',
  'Call Back Later',
  'Site Visit Planned',
  'Price Discussion',
  'Shared Details on WhatsApp',
  'Ringing / Follow-Up',
];

const PROBLEM_STATUS_META: Record<ProblemStatus, { label: string; tone: StatusTone }> = {
  NEW: { label: 'New', tone: 'primary' },
  IN_REVIEW: { label: 'In Review', tone: 'warning' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};

const PROBLEM_LEAD_TYPES: Array<'BUYER' | 'SELLER' | 'TENANT' | 'OWNER'> = [
  'BUYER',
  'SELLER',
  'TENANT',
  'OWNER',
];

const EMPTY_DASHBOARD_COUNTS: DashboardCounts = {
  new_calls: 0,
  today_calls: 0,
  open_calls: 0,
  missing_calls: 0,
  converted_leads: 0,
  all_calls: 0,
  converted_property: 0,
};

const EMPTY_PROBLEM_COUNTS: ProblemCounts = {
  all: 0,
  new: 0,
  in_review: 0,
  resolved: 0,
  rejected: 0,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toTimeStr(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  if (/[xX*]/.test(raw)) return false;
  return sanitizePhone(raw).length >= 10;
}

function formatDisplayPhone(code?: string | null, mobile?: string | null): string {
  const m = (mobile || '').trim();
  if (!m) return '—';
  const c = (code || '+91').trim();
  return c ? `${c}-${m}` : m;
}

function combineDialPhone(code?: string | null, mobile?: string | null): string {
  const m = (mobile || '').trim();
  if (!m) return '';
  if (m.startsWith('+')) return m;
  const c = (code || '+91').trim();
  return `${c}${m}`;
}

function getCallbackStatusMeta(code?: number | null, fallback?: string | null) {
  if (typeof code === 'number' && CALLBACK_STATUS_META[code]) {
    return CALLBACK_STATUS_META[code];
  }
  return { label: fallback || 'Unknown', tone: 'neutral' as StatusTone };
}

function getProblemStatusMeta(status?: string | null) {
  if (status && PROBLEM_STATUS_META[status as ProblemStatus]) {
    return PROBLEM_STATUS_META[status as ProblemStatus];
  }
  return { label: status || 'Unknown', tone: 'neutral' as StatusTone };
}

function isCallbackConverted(item?: CallbackSummary | null): boolean {
  if (!item) return false;
  return item.lead_status === 5 || item.lead_status === 6 || item.lead_converted === 1;
}

function isCallbackLocked(item?: CallbackSummary | null): boolean {
  if (!item) return false;
  return item.lead_open === 0 || isCallbackConverted(item);
}

function canCallbackReopen(item?: CallbackSummary | null): boolean {
  if (!item) return false;
  return (
    item.lead_open === 0 &&
    (item.lead_status === 2 || item.lead_status === 3) &&
    item.lead_converted !== 1
  );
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

function humanizeKey(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseProblemDetails(details?: Record<string, unknown> | null): {
  primaryText: string | null;
  extraEntries: Array<[string, string]>;
} {
  if (!details || typeof details !== 'object') {
    return { primaryText: null, extraEntries: [] };
  }
  const primaryKeys = ['description', 'message', 'problem', 'issue', 'comment'];
  let primaryText: string | null = null;
  let usedKey: string | null = null;

  for (const k of primaryKeys) {
    const val = details[k];
    if (typeof val === 'string' && val.trim()) {
      primaryText = val.trim();
      usedKey = k;
      break;
    }
  }

  const extraEntries = Object.entries(details)
    .filter(([k, v]) => k !== usedKey && v !== null && v !== undefined && String(v).trim() !== '')
    .map(([k, v]) => {
      const formatted =
        typeof v === 'boolean'
          ? v
            ? 'Yes'
            : 'No'
          : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v);
      return [k, formatted] as [string, string];
    });

  return { primaryText, extraEntries };
}

function formatInquiryDetails(details: WebsiteInquiryItem['details']): string | null {
  if (!details) return null;
  if (typeof details === 'string') return details.trim() || null;
  if (typeof details === 'object') {
    const entries = Object.entries(details)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => {
        const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
        return k === 'message' ? val : `${humanizeKey(k)}: ${val}`;
      });
    return entries.length > 0 ? entries.join(' • ') : null;
  }
  return String(details);
}

export const WebsiteFormsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<WebsiteFormsNavProp>();
  const route = useRoute<WebsiteFormsRouteProp>();
  const user = useAuthStore((s) => s.user);

  // Module & granular permissions
  const canAccess = hasPermission(user, 'website_forms');
  const canCallLog =
    hasPermission(user, 'website_forms', 'call_log') ||
    hasPermission(user, 'website_forms', 'manage');
  const canReschedule =
    hasPermission(user, 'website_forms', 'reschedule') ||
    hasPermission(user, 'website_forms', 'manage');
  const canStatusLock =
    hasPermission(user, 'website_forms', 'status_lock') ||
    hasPermission(user, 'website_forms', 'manage');
  const canTransfer =
    hasPermission(user, 'website_forms', 'transfer') ||
    hasPermission(user, 'website_forms', 'manage');
  const canConvert =
    hasPermission(user, 'website_forms', 'convert') ||
    hasPermission(user, 'website_forms', 'manage');
  const canConvertInquiry =
    hasPermission(user, 'website_forms', 'convert_inquiry') ||
    hasPermission(user, 'website_forms', 'convert') ||
    hasPermission(user, 'website_forms', 'manage');
  const canTriageProblem = canStatusLock || canTransfer;

  const visibleModes = useMemo(() => {
    if (!canAccess) return [];
    return MODE_DEFINITIONS.filter((m) =>
      hasSubmenuAccess(user, 'website_forms', m.menuKey, ['view', 'manage'])
    );
  }, [canAccess, user]);

  const [activeMode, setActiveMode] = useState<FormMode>(() => {
    const requested = route.params?.initialTab;
    if (requested && visibleModes.some((m) => m.key === requested)) {
      return requested;
    }
    return visibleModes[0]?.key || 'callbacks';
  });

  useEffect(() => {
    if (visibleModes.length > 0 && !visibleModes.some((m) => m.key === activeMode)) {
      setActiveMode(visibleModes[0].key);
    }
  }, [visibleModes, activeMode]);

  // Shared search & assignees
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);

  // Callbacks state
  const [cbTab, setCbTab] = useState<CallbackTab>('new');
  const [cbSortBy, setCbSortBy] = useState<CallbackSortBy>('created_date');
  const [cbOrderBy, setCbOrderBy] = useState<CallbackOrderBy>('desc');
  const [cbCounts, setCbCounts] = useState<DashboardCounts>(EMPTY_DASHBOARD_COUNTS);
  const [cbItems, setCbItems] = useState<CallbackSummary[]>([]);
  const [cbTotal, setCbTotal] = useState(0);
  const [cbLoading, setCbLoading] = useState(true);
  const [cbRefreshing, setCbRefreshing] = useState(false);
  const [cbError, setCbError] = useState<string | null>(null);

  // Problems state
  const [prStatusFilter, setPrStatusFilter] = useState<ProblemFilterStatus>('ALL');
  const [prCounts, setPrCounts] = useState<ProblemCounts>(EMPTY_PROBLEM_COUNTS);
  const [prItems, setPrItems] = useState<ProblemReportItem[]>([]);
  const [prTotal, setPrTotal] = useState(0);
  const [prLoading, setPrLoading] = useState(false);
  const [prRefreshing, setPrRefreshing] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);

  // Inquiries state
  const [inqStatusFilter, setInqStatusFilter] = useState<InquiryStatusFilter>('all');
  const [inqTypeFilter, setInqTypeFilter] = useState<string>('');
  const [inqItems, setInqItems] = useState<WebsiteInquiryItem[]>([]);
  const [inqLoading, setInqLoading] = useState(false);
  const [inqRefreshing, setInqRefreshing] = useState(false);
  const [inqError, setInqError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  // Selected entities & modals
  const [selectedCb, setSelectedCb] = useState<CallbackSummary | null>(null);
  const [cbDetail, setCbDetail] = useState<CallbackDetail | null>(null);
  const [cbDetailLoading, setCbDetailLoading] = useState(false);
  const [cbActionsOpen, setCbActionsOpen] = useState(false);
  const [cbDetailOpen, setCbDetailOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'reschedule' | 'activities'>('all');

  // Log Call modal
  const [logCallOpen, setLogCallOpen] = useState(false);
  const [logCallRemark, setLogCallRemark] = useState('');
  const [logCallError, setLogCallError] = useState<string | null>(null);

  // Reschedule modal
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rsCurrentUpdate, setRsCurrentUpdate] = useState<string>(CURRENT_UPDATE_OPTIONS[0]);
  const [rsDate, setRsDate] = useState('');
  const [rsTime, setRsTime] = useState('');
  const [rsRemark, setRsRemark] = useState('');
  const [rsError, setRsError] = useState<string | null>(null);

  // Change Status / Lock modal
  const [statusOpen, setStatusOpen] = useState(false);
  const [stStatus, setStStatus] = useState<number>(1);
  const [stReason, setStReason] = useState<number>(1);
  const [stRemark, setStRemark] = useState('');
  const [stCallConnected, setStCallConnected] = useState(false);
  const [stError, setStError] = useState<string | null>(null);

  // Transfer modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [trEmployeeId, setTrEmployeeId] = useState('');
  const [trRemark, setTrRemark] = useState('');
  const [trError, setTrError] = useState<string | null>(null);

  // Convert Callback to Lead modal
  const [convertCbOpen, setConvertCbOpen] = useState(false);
  const [cvCustomerType, setCvCustomerType] = useState<'BUY' | 'RENT' | 'PG'>('BUY');
  const [cvName, setCvName] = useState('');
  const [cvEmail, setCvEmail] = useState('');
  const [cvMobile, setCvMobile] = useState('');
  const [cvAlternateMobile, setCvAlternateMobile] = useState('');
  const [cvAddress, setCvAddress] = useState('');
  const [cvSource, setCvSource] = useState('Website Callback');
  const [cvAssignee, setCvAssignee] = useState('');
  const [cvReferRelation, setCvReferRelation] = useState('');
  const [cvReferName, setCvReferName] = useState('');
  const [cvReferMobile, setCvReferMobile] = useState('');
  const [cvError, setCvError] = useState<string | null>(null);

  // New Callback modal
  const [newCbOpen, setNewCbOpen] = useState(false);
  const [ncName, setNcName] = useState('');
  const [ncPhoneCode, setNcPhoneCode] = useState('+91');
  const [ncMobile, setNcMobile] = useState('');
  const [ncPropertyCode, setNcPropertyCode] = useState('');
  const [ncAssignee, setNcAssignee] = useState('');
  const [ncMessage, setNcMessage] = useState('');
  const [ncError, setNcError] = useState<string | null>(null);

  // Problem Triage & Convert modals
  const [selectedProblem, setSelectedProblem] = useState<ProblemReportItem | null>(null);
  const [problemDetailOpen, setProblemDetailOpen] = useState(false);
  const [prTriageStatus, setPrTriageStatus] = useState<ProblemStatus>('NEW');
  const [prTriageAssignee, setPrTriageAssignee] = useState('');
  const [prTriageRemark, setPrTriageRemark] = useState('');
  const [prTriageError, setPrTriageError] = useState<string | null>(null);

  const [convertProblemOpen, setConvertProblemOpen] = useState(false);
  const [cpLeadType, setCpLeadType] = useState<'BUYER' | 'SELLER' | 'TENANT' | 'OWNER'>('BUYER');
  const [cpAssignee, setCpAssignee] = useState('');
  const [cpBudgetMin, setCpBudgetMin] = useState('');
  const [cpBudgetMax, setCpBudgetMax] = useState('');
  const [cpError, setCpError] = useState<string | null>(null);

  // Inquiry Convert modal
  const [selectedInquiry, setSelectedInquiry] = useState<WebsiteInquiryItem | null>(null);
  const [convertInqOpen, setConvertInqOpen] = useState(false);
  const [ciAssignee, setCiAssignee] = useState('');
  const [ciNotes, setCiNotes] = useState('');
  const [ciError, setCiError] = useState<string | null>(null);

  // Lifecycle & request safety refs
  const assigneesLoadedRef = useRef(false);
  const cbLoadedRef = useRef(false);
  const prLoadedRef = useRef(false);
  const inqLoadedRef = useRef(false);
  const isFirstFocusRef = useRef(true);
  const cbReqIdRef = useRef(0);
  const prReqIdRef = useRef(0);
  const inqReqIdRef = useRef(0);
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

  // ── Data Fetchers ─────────────────────────────────────────────────────────

  const fetchAssignees = useCallback(async () => {
    if (!canAccess) return;
    if (!canTransfer && !canConvert && !canConvertInquiry && !canCallLog && !canTriageProblem) {
      return;
    }
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.ASSIGNEES);
      const list = safeList<AssigneeOption>(res.data);
      setAssignees(list.filter((a) => a && a.employee_id));
      assigneesLoadedRef.current = true;
    } catch {
      // Non-fatal
    }
  }, [canAccess, canTransfer, canConvert, canConvertInquiry, canCallLog, canTriageProblem]);

  const fetchDashboard = useCallback(async () => {
    if (!canAccess) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.DASHBOARD);
      const data = res.data || {};
      setCbCounts({
        new_calls: Number(data.new_calls) || 0,
        today_calls: Number(data.today_calls) || 0,
        open_calls: Number(data.open_calls) || 0,
        missing_calls: Number(data.missing_calls) || 0,
        converted_leads: Number(data.converted_leads) || 0,
        all_calls: Number(data.all_calls) || 0,
        converted_property: Number(data.converted_property) || 0,
      });
    } catch {
      // Non-fatal
    }
  }, [canAccess]);

  const fetchCallbacks = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccess || activeMode !== 'callbacks') return;
      const reqId = ++cbReqIdRef.current;
      if (opts?.isRefresh) setCbRefreshing(true);
      else if (!opts?.silent && !cbLoadedRef.current) setCbLoading(true);
      setCbError(null);

      try {
        const params: Record<string, string | number> = {
          tab: cbTab,
          sort_by: cbSortBy,
          order_by: cbOrderBy,
          limit: 100,
          offset: 0,
        };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }
        const res = await apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.LIST, { params });
        if (reqId !== cbReqIdRef.current) return;

        const fetched = safeList<CallbackSummary>(res.data, ['items', 'callbacks', 'data']);
        setCbItems(fetched);
        setCbTotal(typeof res.data?.total === 'number' ? res.data.total : fetched.length);
        cbLoadedRef.current = true;
      } catch (err) {
        if (reqId !== cbReqIdRef.current) return;
        setCbError(extractApiError(err, 'Unable to load callback requests.'));
      } finally {
        if (reqId === cbReqIdRef.current) {
          setCbLoading(false);
          setCbRefreshing(false);
        }
      }
    },
    [canAccess, activeMode, cbTab, cbSortBy, cbOrderBy, debouncedSearch]
  );

  const fetchCallbackDetail = useCallback(async (callbackId: number) => {
    setCbDetailLoading(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.DETAIL.replace(':id', String(callbackId));
      const res = await apiClient.get(endpoint);
      setCbDetail(res.data as CallbackDetail);
    } catch {
      setCbDetail(null);
    } finally {
      setCbDetailLoading(false);
    }
  }, []);

  const fetchProblems = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccess || activeMode !== 'problems') return;
      const reqId = ++prReqIdRef.current;
      if (opts?.isRefresh) setPrRefreshing(true);
      else if (!opts?.silent && !prLoadedRef.current) setPrLoading(true);
      setPrError(null);

      try {
        const params: Record<string, string | number> = {
          status: prStatusFilter,
          limit: 100,
          offset: 0,
        };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }
        const res = await apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.PROBLEMS_LIST, { params });
        if (reqId !== prReqIdRef.current) return;

        const fetched = safeList<ProblemReportItem>(res.data, ['items', 'problems', 'data']);
        setPrItems(fetched);
        setPrTotal(typeof res.data?.total === 'number' ? res.data.total : fetched.length);
        if (res.data?.counts && typeof res.data.counts === 'object') {
          setPrCounts({
            all: Number(res.data.counts.all) || 0,
            new: Number(res.data.counts.new) || 0,
            in_review: Number(res.data.counts.in_review) || 0,
            resolved: Number(res.data.counts.resolved) || 0,
            rejected: Number(res.data.counts.rejected) || 0,
          });
        }
        prLoadedRef.current = true;
      } catch (err) {
        if (reqId !== prReqIdRef.current) return;
        setPrError(extractApiError(err, 'Unable to load problem reports.'));
      } finally {
        if (reqId === prReqIdRef.current) {
          setPrLoading(false);
          setPrRefreshing(false);
        }
      }
    },
    [canAccess, activeMode, prStatusFilter, debouncedSearch]
  );

  const fetchInquiries = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccess || activeMode !== 'inquiries') return;
      const reqId = ++inqReqIdRef.current;
      if (opts?.isRefresh) setInqRefreshing(true);
      else if (!opts?.silent && !inqLoadedRef.current) setInqLoading(true);
      setInqError(null);

      try {
        const params: Record<string, string | number> = { limit: 100 };
        if (inqStatusFilter === 'pending') params.is_converted = 'false';
        else if (inqStatusFilter === 'converted') params.is_converted = 'true';
        if (inqTypeFilter) params.inquiry_type = inqTypeFilter;

        const res = await apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.INQUIRIES_LIST, { params });
        if (reqId !== inqReqIdRef.current) return;

        const fetched = safeList<WebsiteInquiryItem>(res.data);
        setInqItems(fetched);
        inqLoadedRef.current = true;
      } catch (err) {
        if (reqId !== inqReqIdRef.current) return;
        setInqError(extractApiError(err, 'Unable to load website inquiries.'));
      } finally {
        if (reqId === inqReqIdRef.current) {
          setInqLoading(false);
          setInqRefreshing(false);
        }
      }
    },
    [canAccess, activeMode, inqStatusFilter, inqTypeFilter]
  );

  // Mount-once assignees & dashboard
  useEffect(() => {
    if (!canAccess) {
      setCbLoading(false);
      return;
    }
    if (!assigneesLoadedRef.current) {
      fetchAssignees();
    }
  }, [canAccess, fetchAssignees]);

  useEffect(() => {
    if (!canAccess || activeMode !== 'callbacks') return;
    fetchDashboard();
    fetchCallbacks();
  }, [canAccess, activeMode, fetchDashboard, fetchCallbacks]);

  useEffect(() => {
    if (!canAccess || activeMode !== 'problems') return;
    fetchProblems();
  }, [canAccess, activeMode, fetchProblems]);

  useEffect(() => {
    if (!canAccess || activeMode !== 'inquiries') return;
    fetchInquiries();
  }, [canAccess, activeMode, fetchInquiries]);

  // Stable refs for useFocusEffect
  const activeModeRef = useRef(activeMode);
  const fetchDashboardRef = useRef(fetchDashboard);
  const fetchCallbacksRef = useRef(fetchCallbacks);
  const fetchProblemsRef = useRef(fetchProblems);
  const fetchInquiriesRef = useRef(fetchInquiries);

  activeModeRef.current = activeMode;
  fetchDashboardRef.current = fetchDashboard;
  fetchCallbacksRef.current = fetchCallbacks;
  fetchProblemsRef.current = fetchProblems;
  fetchInquiriesRef.current = fetchInquiries;

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      const mode = activeModeRef.current;
      if (mode === 'callbacks') {
        fetchDashboardRef.current();
        fetchCallbacksRef.current({ silent: true });
      } else if (mode === 'problems') {
        fetchProblemsRef.current({ silent: true });
      } else if (mode === 'inquiries') {
        fetchInquiriesRef.current({ silent: true });
      }
    }, [])
  );

  const handleModeSwitch = useCallback(
    (nextMode: FormMode) => {
      if (nextMode === activeMode) return;
      setSearchInput('');
      setDebouncedSearch('');
      setActiveMode(nextMode);
    },
    [activeMode]
  );

  const refreshActiveMode = useCallback(
    (isRefresh = false) => {
      if (activeMode === 'callbacks') {
        fetchDashboard();
        fetchCallbacks({ isRefresh, silent: !isRefresh });
      } else if (activeMode === 'problems') {
        fetchProblems({ isRefresh, silent: !isRefresh });
      } else {
        fetchInquiries({ isRefresh, silent: !isRefresh });
      }
    },
    [activeMode, fetchDashboard, fetchCallbacks, fetchProblems, fetchInquiries]
  );

  // ── Shared Dial / WhatsApp Helpers ────────────────────────────────────────

  const handleDialPhone = useCallback(async (rawPhone: string, labelForAlert?: string) => {
    if (!isDialablePhone(rawPhone)) {
      Alert.alert(
        'Number Masked or Incomplete',
        'This contact number is masked or shorter than 10 digits and cannot be dialed directly.'
      );
      return false;
    }
    const telUrl = buildTelUrl(rawPhone);
    if (!telUrl) {
      Alert.alert('Invalid Number', 'Unable to format a dialable phone number.');
      return false;
    }
    try {
      await Linking.openURL(telUrl);
      return true;
    } catch {
      Alert.alert('Cannot Open Dialer', `Please dial ${labelForAlert || rawPhone} manually.`);
      return false;
    }
  }, []);

  const handleOpenWhatsApp = useCallback(async (rawPhone: string, greeting: string) => {
    if (!isDialablePhone(rawPhone)) {
      Alert.alert(
        'Number Masked or Incomplete',
        'Cannot open WhatsApp for a masked or incomplete phone number.'
      );
      return;
    }
    const waUrl = buildWhatsAppUrl(rawPhone, greeting);
    if (!waUrl) {
      Alert.alert('Invalid Number', 'This contact does not have a valid WhatsApp number.');
      return;
    }
    try {
      await Linking.openURL(waUrl);
    } catch {
      Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
    }
  }, []);

  // ── Callback Actions ──────────────────────────────────────────────────────

  const handleCallAndLogCallback = useCallback(
    async (item: CallbackSummary, customRemark?: string, launchDialer = true) => {
      if (!canCallLog) return;
      const dialNumber = combineDialPhone(item.phone_code, item.mobile_number);
      const displayNumber = formatDisplayPhone(item.phone_code, item.mobile_number);

      if (launchDialer && !isDialablePhone(item.mobile_number)) {
        Alert.alert(
          'Number Masked or Incomplete',
          'Phone number is masked or shorter than 10 digits. You can still log the call connection manually from Actions.'
        );
        return;
      }

      setSubmitting(true);
      try {
        const endpoint = ADMIN_ENDPOINTS.CALLBACKS.LOG_CALL.replace(
          ':id',
          String(item.callback_id)
        );
        await apiClient.post(endpoint, {
          remark: (customRemark || '').trim() || 'Call logged from Mobile CRM',
        });

        await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
        if (cbDetailOpen && cbDetail?.callback_id === item.callback_id) {
          fetchCallbackDetail(item.callback_id);
        }

        if (launchDialer) {
          await handleDialPhone(dialNumber, displayNumber);
        } else {
          Alert.alert('Call Logged', `Connection logged for ${item.lead_unique_id || item.name}.`);
        }
      } catch (err) {
        Alert.alert('Log Call Failed', extractApiError(err, 'Could not log call connection.'));
      } finally {
        setSubmitting(false);
      }
    },
    [
      canCallLog,
      fetchDashboard,
      fetchCallbacks,
      cbDetailOpen,
      cbDetail?.callback_id,
      fetchCallbackDetail,
      handleDialPhone,
    ]
  );

  const openLogCallModal = useCallback((item: CallbackSummary) => {
    setSelectedCb(item);
    setLogCallRemark('');
    setLogCallError(null);
    setLogCallOpen(true);
  }, []);

  const handleSubmitLogCall = useCallback(async () => {
    if (!selectedCb || !canCallLog) return;
    setLogCallError(null);
    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.LOG_CALL.replace(
        ':id',
        String(selectedCb.callback_id)
      );
      await apiClient.post(endpoint, {
        remark: logCallRemark.trim() || 'Call connection logged from Mobile CRM',
      });
      setLogCallOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
      if (cbDetailOpen && cbDetail?.callback_id === selectedCb.callback_id) {
        fetchCallbackDetail(selectedCb.callback_id);
      }
      Alert.alert('Connection Logged', `Call log saved for ${selectedCb.name}.`);
    } catch (err) {
      setLogCallError(extractApiError(err, 'Failed to log connection.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCb,
    canCallLog,
    logCallRemark,
    fetchDashboard,
    fetchCallbacks,
    cbDetailOpen,
    cbDetail?.callback_id,
    fetchCallbackDetail,
  ]);

  const openRescheduleModal = useCallback((item: CallbackSummary) => {
    const target = new Date(Date.now() + 60 * 60 * 1000);
    setSelectedCb(item);
    setRsCurrentUpdate(
      item.current_update && CURRENT_UPDATE_OPTIONS.includes(item.current_update)
        ? item.current_update
        : CURRENT_UPDATE_OPTIONS[0]
    );
    setRsDate(toDateStr(target));
    setRsTime(toTimeStr(target));
    setRsRemark('');
    setRsError(null);
    setRescheduleOpen(true);
  }, []);

  const applyReschedulePreset = useCallback((preset: '1h' | 'tom_10' | 'tom_16' | '3d') => {
    const d = new Date();
    if (preset === '1h') {
      d.setTime(d.getTime() + 60 * 60 * 1000);
    } else if (preset === 'tom_10') {
      d.setDate(d.getDate() + 1);
      d.setHours(10, 0, 0, 0);
    } else if (preset === 'tom_16') {
      d.setDate(d.getDate() + 1);
      d.setHours(16, 0, 0, 0);
    } else {
      d.setDate(d.getDate() + 3);
      d.setHours(11, 0, 0, 0);
    }
    setRsDate(toDateStr(d));
    setRsTime(toTimeStr(d));
  }, []);

  const handleSubmitReschedule = useCallback(async () => {
    if (!selectedCb || !canReschedule) return;
    setRsError(null);

    if (!rsRemark.trim()) {
      setRsError('Remark is required.');
      return;
    }
    if (!rsDate.trim() || !rsTime.trim()) {
      setRsError('Schedule date (YYYY-MM-DD) and time (HH:MM) are required.');
      return;
    }
    const combined = new Date(`${rsDate.trim()}T${rsTime.trim()}:00`);
    if (Number.isNaN(combined.getTime()) || combined.getTime() <= Date.now()) {
      setRsError('Schedule date & time must be in the future.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.RESCHEDULE.replace(
        ':id',
        String(selectedCb.callback_id)
      );
      await apiClient.post(endpoint, {
        current_update: rsCurrentUpdate,
        remark: rsRemark.trim(),
        followup_datetime: combined.toISOString(),
      });
      setRescheduleOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
      if (cbDetailOpen && cbDetail?.callback_id === selectedCb.callback_id) {
        fetchCallbackDetail(selectedCb.callback_id);
      }
    } catch (err) {
      setRsError(extractApiError(err, 'Failed to reschedule follow-up.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCb,
    canReschedule,
    rsCurrentUpdate,
    rsDate,
    rsTime,
    rsRemark,
    fetchDashboard,
    fetchCallbacks,
    cbDetailOpen,
    cbDetail?.callback_id,
    fetchCallbackDetail,
  ]);

  const openStatusModal = useCallback((item: CallbackSummary) => {
    setSelectedCb(item);
    const safeStatus = item.lead_status === 5 ? 1 : item.lead_status;
    setStStatus(safeStatus);
    setStReason(item.disqualified_reason >= 1 ? item.disqualified_reason : 1);
    setStRemark('');
    setStCallConnected(item.calls_status === 1);
    setStError(null);
    setStatusOpen(true);
  }, []);

  const handleSubmitStatus = useCallback(async () => {
    if (!selectedCb || !canStatusLock) return;
    setStError(null);

    if (!stRemark.trim()) {
      setStError('Remark is required when changing status.');
      return;
    }
    if (stStatus === 2 && (!stReason || stReason < 1 || stReason > 7)) {
      setStError('Please select a disqualification reason.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.STATUS.replace(
        ':id',
        String(selectedCb.callback_id)
      );
      await apiClient.post(endpoint, {
        lead_status: stStatus,
        remark: stRemark.trim(),
        disqualified_reason: stStatus === 2 ? stReason : undefined,
        calls_status: stCallConnected ? 1 : undefined,
      });
      setStatusOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
      if (cbDetailOpen && cbDetail?.callback_id === selectedCb.callback_id) {
        fetchCallbackDetail(selectedCb.callback_id);
      }
    } catch (err) {
      setStError(extractApiError(err, 'Failed to update callback status.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCb,
    canStatusLock,
    stStatus,
    stReason,
    stRemark,
    stCallConnected,
    fetchDashboard,
    fetchCallbacks,
    cbDetailOpen,
    cbDetail?.callback_id,
    fetchCallbackDetail,
  ]);

  const handleReopenCallback = useCallback(
    async (item: CallbackSummary) => {
      if (!canStatusLock || !canCallbackReopen(item)) return;
      setSubmitting(true);
      try {
        const endpoint = ADMIN_ENDPOINTS.CALLBACKS.REOPEN.replace(
          ':id',
          String(item.callback_id)
        );
        await apiClient.post(endpoint, { remark: 'Reopened from Mobile CRM' });
        await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
        if (cbDetailOpen && cbDetail?.callback_id === item.callback_id) {
          fetchCallbackDetail(item.callback_id);
        }
        Alert.alert(
          'Callback Reopened',
          `${item.lead_unique_id || item.name} is now In Progress.`
        );
      } catch (err) {
        Alert.alert('Reopen Failed', extractApiError(err, 'Could not reopen callback.'));
      } finally {
        setSubmitting(false);
      }
    },
    [canStatusLock, fetchDashboard, fetchCallbacks, cbDetailOpen, cbDetail?.callback_id, fetchCallbackDetail]
  );

  const openTransferModal = useCallback(
    (item: CallbackSummary) => {
      setSelectedCb(item);
      const defaultTarget =
        assignees.find((a) => a.employee_id !== item.assigned_user_id)?.employee_id ||
        assignees[0]?.employee_id ||
        '';
      setTrEmployeeId(defaultTarget);
      setTrRemark('');
      setTrError(null);
      setTransferOpen(true);
    },
    [assignees]
  );

  const handleSubmitTransfer = useCallback(async () => {
    if (!selectedCb || !canTransfer) return;
    setTrError(null);

    if (!trEmployeeId) {
      setTrError('Please select an employee.');
      return;
    }
    if (!trRemark.trim()) {
      setTrError('Transfer remark is required.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.TRANSFER.replace(
        ':id',
        String(selectedCb.callback_id)
      );
      await apiClient.post(endpoint, {
        assigned_user_id: trEmployeeId,
        remark: trRemark.trim(),
      });
      setTransferOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
      if (cbDetailOpen && cbDetail?.callback_id === selectedCb.callback_id) {
        fetchCallbackDetail(selectedCb.callback_id);
      }
    } catch (err) {
      setTrError(extractApiError(err, 'Failed to transfer callback.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCb,
    canTransfer,
    trEmployeeId,
    trRemark,
    fetchDashboard,
    fetchCallbacks,
    cbDetailOpen,
    cbDetail?.callback_id,
    fetchCallbackDetail,
  ]);

  const openConvertCbModal = useCallback(
    (item: CallbackSummary) => {
      setSelectedCb(item);
      setCvCustomerType('BUY');
      setCvName(item.name || '');
      setCvEmail('');
      setCvMobile(item.mobile_number || '');
      setCvAlternateMobile('');
      setCvAddress('');
      setCvSource('Website Callback');
      setCvAssignee(item.assigned_user_id || assignees[0]?.employee_id || '');
      setCvReferRelation('');
      setCvReferName('');
      setCvReferMobile('');
      setCvError(null);
      setConvertCbOpen(true);
    },
    [assignees]
  );

  const handleSubmitConvertCb = useCallback(async () => {
    if (!selectedCb || !canConvert) return;
    setCvError(null);

    if (!cvName.trim() || !cvMobile.trim() || !cvAddress.trim() || !cvSource.trim()) {
      setCvError('Customer Type, Name, Mobile, Address, and Source are required.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.CONVERT_TO_LEAD.replace(
        ':id',
        String(selectedCb.callback_id)
      );
      const res = await apiClient.post(endpoint, {
        customer_type: cvCustomerType,
        name: cvName.trim(),
        email: cvEmail.trim() || null,
        mobile: cvMobile.trim(),
        alternate_mobile: cvAlternateMobile.trim() || null,
        address: cvAddress.trim(),
        refer_by_relation: cvReferRelation.trim() || null,
        refer_by_name: cvReferName.trim() || null,
        refer_by_mobile: cvReferMobile.trim() || null,
        source: cvSource.trim() || 'Website Callback',
        assigned_to: cvAssignee || null,
      });

      const createdLeadId = res.data?.lead_id;
      setConvertCbOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
      if (cbDetailOpen && cbDetail?.callback_id === selectedCb.callback_id) {
        fetchCallbackDetail(selectedCb.callback_id);
      }

      if (createdLeadId) {
        Alert.alert('Converted to Lead', `Callback converted to Lead ${createdLeadId}.`, [
          { text: 'Stay Here', style: 'cancel' },
          {
            text: 'Open Lead',
            onPress: () => navigation.navigate('LeadDetail', { leadId: createdLeadId }),
          },
        ]);
      }
    } catch (err) {
      setCvError(extractApiError(err, 'Failed to convert callback to lead.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCb,
    canConvert,
    cvCustomerType,
    cvName,
    cvEmail,
    cvMobile,
    cvAlternateMobile,
    cvAddress,
    cvReferRelation,
    cvReferName,
    cvReferMobile,
    cvSource,
    cvAssignee,
    fetchDashboard,
    fetchCallbacks,
    cbDetailOpen,
    cbDetail?.callback_id,
    fetchCallbackDetail,
    navigation,
  ]);

  const openNewCbModal = useCallback(() => {
    setNcName('');
    setNcPhoneCode('+91');
    setNcMobile('');
    setNcPropertyCode('');
    setNcAssignee('');
    setNcMessage('');
    setNcError(null);
    setNewCbOpen(true);
  }, []);

  const handleSubmitNewCb = useCallback(async () => {
    if (!canCallLog) return;
    setNcError(null);
    if (!ncName.trim() || !ncMobile.trim()) {
      setNcError('Customer name and mobile number are required.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.CALLBACKS.CREATE, {
        name: ncName.trim(),
        phone_code: ncPhoneCode.trim() || '+91',
        mobile_number: ncMobile.trim(),
        property_code: ncPropertyCode.trim() || null,
        assigned_user_id: ncAssignee || null,
        message: ncMessage.trim() || null,
      });
      setNewCbOpen(false);
      await Promise.all([fetchDashboard(), fetchCallbacks({ silent: true })]);
    } catch (err) {
      setNcError(extractApiError(err, 'Failed to create callback.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    canCallLog,
    ncName,
    ncPhoneCode,
    ncMobile,
    ncPropertyCode,
    ncAssignee,
    ncMessage,
    fetchDashboard,
    fetchCallbacks,
  ]);

  const openCbDetailModal = useCallback(
    (item: CallbackSummary) => {
      setSelectedCb(item);
      setCbDetail(item as CallbackDetail);
      setHistoryFilter('all');
      setCbDetailOpen(true);
      fetchCallbackDetail(item.callback_id);
    },
    [fetchCallbackDetail]
  );

  // ── Problem Actions ───────────────────────────────────────────────────────

  const openProblemModal = useCallback((item: ProblemReportItem) => {
    setSelectedProblem(item);
    setPrTriageStatus(item.status || 'NEW');
    setPrTriageAssignee(item.assigned_to || '');
    setPrTriageRemark(item.resolution_remark || '');
    setPrTriageError(null);
    setProblemDetailOpen(true);
  }, []);

  const handleSaveProblemTriage = useCallback(async () => {
    if (!selectedProblem || !canTriageProblem) return;
    setPrTriageError(null);
    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.PROBLEMS_UPDATE.replace(
        ':id',
        String(selectedProblem.id)
      );
      await apiClient.patch(endpoint, {
        status: prTriageStatus,
        assigned_to: prTriageAssignee,
        resolution_remark: prTriageRemark,
      });
      setProblemDetailOpen(false);
      await fetchProblems({ silent: true });
    } catch (err) {
      setPrTriageError(extractApiError(err, 'Failed to save problem triage update.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedProblem,
    canTriageProblem,
    prTriageStatus,
    prTriageAssignee,
    prTriageRemark,
    fetchProblems,
  ]);

  const openConvertProblemModal = useCallback(
    (item: ProblemReportItem) => {
      if (item.is_converted) return;
      setSelectedProblem(item);
      setCpLeadType('BUYER');
      setCpAssignee(item.assigned_to || assignees[0]?.employee_id || '');
      setCpBudgetMin('');
      setCpBudgetMax('');
      setCpError(null);
      setConvertProblemOpen(true);
    },
    [assignees]
  );

  const handleSubmitConvertProblem = useCallback(async () => {
    if (!selectedProblem || !canConvert) return;
    setCpError(null);

    const minVal = cpBudgetMin.trim() ? Number(cpBudgetMin.trim()) : null;
    const maxVal = cpBudgetMax.trim() ? Number(cpBudgetMax.trim()) : null;
    if (minVal !== null && (!Number.isFinite(minVal) || minVal < 0)) {
      setCpError('Minimum budget must be a valid non-negative number.');
      return;
    }
    if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0)) {
      setCpError('Maximum budget must be a valid non-negative number.');
      return;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setCpError('Minimum budget cannot exceed maximum budget.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.PROBLEMS_CONVERT.replace(
        ':id',
        String(selectedProblem.id)
      );
      const res = await apiClient.post(endpoint, {
        assigned_to: cpAssignee || null,
        lead_type: cpLeadType,
        budget_min: minVal,
        budget_max: maxVal,
      });
      const leadId = res.data?.lead_id;
      setConvertProblemOpen(false);
      await fetchProblems({ silent: true });

      if (leadId) {
        Alert.alert('Converted to Lead', `PRB-${selectedProblem.id} converted to Lead ${leadId}.`, [
          { text: 'Stay Here', style: 'cancel' },
          {
            text: 'Open Lead',
            onPress: () => navigation.navigate('LeadDetail', { leadId }),
          },
        ]);
      }
    } catch (err) {
      setCpError(extractApiError(err, 'Failed to convert problem to lead.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedProblem,
    canConvert,
    cpLeadType,
    cpAssignee,
    cpBudgetMin,
    cpBudgetMax,
    fetchProblems,
    navigation,
  ]);

  // ── Inquiry Actions ───────────────────────────────────────────────────────

  const openConvertInquiryModal = useCallback((item: WebsiteInquiryItem) => {
    if (item.is_converted) return;
    setSelectedInquiry(item);
    setCiAssignee('');
    setCiNotes(`Converted from website ${item.inquiry_type} inquiry`);
    setCiError(null);
    setConvertInqOpen(true);
  }, []);

  const handleSubmitConvertInquiry = useCallback(async () => {
    if (!selectedInquiry || !canConvertInquiry) return;
    setCiError(null);
    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.CALLBACKS.INQUIRIES_CONVERT.replace(
        ':id',
        String(selectedInquiry.id)
      );
      const res = await apiClient.post(endpoint, {
        assigned_to: ciAssignee || (assignees[0]?.employee_id ?? null),
        notes: ciNotes.trim() || `Converted from website ${selectedInquiry.inquiry_type} inquiry`,
      });
      const leadId = res.data?.lead_id;
      setConvertInqOpen(false);
      await fetchInquiries({ silent: true });

      if (leadId) {
        Alert.alert(
          'Converted to Lead',
          `"${selectedInquiry.full_name}" converted into Lead ${leadId}.`,
          [
            { text: 'Stay Here', style: 'cancel' },
            {
              text: 'Open Lead',
              onPress: () => navigation.navigate('LeadDetail', { leadId }),
            },
          ]
        );
      }
    } catch (err) {
      setCiError(extractApiError(err, 'Could not convert inquiry to lead.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedInquiry,
    canConvertInquiry,
    ciAssignee,
    ciNotes,
    assignees,
    fetchInquiries,
    navigation,
  ]);

  // ── Derived Lists & Options ───────────────────────────────────────────────

  const cbChipItems = useMemo<FilterChipItem<CallbackTab>[]>(
    () =>
      CALLBACK_TABS.map((t) => ({
        key: t.key,
        label: t.label,
        count: cbCounts[t.countKey] ?? 0,
      })),
    [cbCounts]
  );

  const prChipItems = useMemo<FilterChipItem<ProblemFilterStatus>[]>(
    () =>
      PROBLEM_TABS.map((t) => ({
        key: t.key,
        label: t.label,
        count: prCounts[t.countKey] ?? 0,
      })),
    [prCounts]
  );

  const inqStatusChips = useMemo<FilterChipItem<InquiryStatusFilter>[]>(
    () => INQUIRY_STATUS_TABS.map((t) => ({ key: t.key, label: t.label })),
    []
  );

  const filteredInquiries = useMemo(() => {
    if (!debouncedSearch) return inqItems;
    const q = debouncedSearch.toLowerCase();
    return inqItems.filter((item) => {
      const haystack = [
        item.full_name,
        item.mobile,
        item.email,
        item.inquiry_type,
        item.related_property_code,
        item.linked_property?.title,
        formatInquiryDetails(item.details),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [inqItems, debouncedSearch]);

  const combinedTimeline = useMemo(() => {
    if (!cbDetail) return [];
    const entries: Array<{
      id: string;
      kind: 'reschedule' | 'activity';
      created_at: string;
      title: string;
      remark?: string | null;
      actor?: string | null;
      oldDt?: string | null;
      newDt?: string | null;
      statusBefore?: number | null;
      statusAfter?: number | null;
    }> = [];

    if (historyFilter === 'all' || historyFilter === 'reschedule') {
      for (const r of cbDetail.reschedule_history || []) {
        entries.push({
          id: `rs-${r.id}`,
          kind: 'reschedule',
          created_at: r.created_at,
          title: `Rescheduled${r.current_update ? ` • ${r.current_update}` : ''}`,
          remark: r.remark,
          actor: r.rescheduled_by_name || r.rescheduled_by,
          oldDt: r.old_followup_datetime,
          newDt: r.new_followup_datetime,
        });
      }
    }

    if (historyFilter === 'all' || historyFilter === 'activities') {
      for (const a of cbDetail.activities || []) {
        entries.push({
          id: `act-${a.id}`,
          kind: 'activity',
          created_at: a.created_at,
          title: a.title,
          remark: a.remark,
          actor: a.performed_by_name || a.performed_by,
          statusBefore: a.status_before,
          statusAfter: a.status_after,
        });
      }
    }

    return entries.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [cbDetail, historyFilter]);

  const cbActionOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedCb) return [];
    const locked = isCallbackLocked(selectedCb);
    const converted = isCallbackConverted(selectedCb);
    const reopenable = canCallbackReopen(selectedCb);
    const dialable = isDialablePhone(selectedCb.mobile_number);

    const opts: ActionSheetOption[] = [
      {
        key: 'detail',
        label: 'View Details & History',
        subtitle: 'Full message, linked property & activity timeline',
        icon: <FileTextIcon size={18} color={colors.textPrimary} />,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          scheduleAfterSheetClose(() => openCbDetailModal(item));
        },
      },
    ];

    if (canCallLog) {
      opts.push({
        key: 'call_log',
        label: dialable ? 'Call & Log Connection' : 'Call Unavailable (Masked Number)',
        subtitle: dialable
          ? formatDisplayPhone(selectedCb.phone_code, selectedCb.mobile_number)
          : 'Number is masked or incomplete',
        icon: <PhoneIcon size={18} color={dialable ? colors.success : colors.textMuted} />,
        disabled: !dialable || submitting,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          handleCallAndLogCallback(item, undefined, true);
        },
      });
      opts.push({
        key: 'log_only',
        label: 'Log Connection Note',
        subtitle: 'Record telephonic follow-up without dialing',
        icon: <CheckCircleIcon size={18} color={colors.primary} />,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          scheduleAfterSheetClose(() => openLogCallModal(item));
        },
      });
    }

    if (canReschedule) {
      opts.push({
        key: 'reschedule',
        label: 'Reschedule Follow-up',
        subtitle: locked ? 'Reopen callback to reschedule' : 'Set next follow-up date & update',
        icon: <ClockIcon size={18} color={locked ? colors.textMuted : '#0284C7'} />,
        disabled: locked,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          scheduleAfterSheetClose(() => openRescheduleModal(item));
        },
      });
    }

    if (canStatusLock) {
      if (reopenable) {
        opts.push({
          key: 'reopen',
          label: 'Reopen Callback',
          subtitle: 'Unlock closed callback & move to In Progress',
          icon: <RotateCcwIcon size={18} color={colors.primary} />,
          onPress: () => {
            const item = selectedCb;
            setCbActionsOpen(false);
            handleReopenCallback(item);
          },
        });
      } else {
        opts.push({
          key: 'status_lock',
          label: 'Status Lock / Update',
          subtitle: converted
            ? 'Permanently locked after conversion'
            : 'Change status, disqualify, or lock callback',
          icon: <LockIcon size={18} color={converted ? colors.textMuted : colors.gold} />,
          disabled: converted,
          onPress: () => {
            const item = selectedCb;
            setCbActionsOpen(false);
            scheduleAfterSheetClose(() => openStatusModal(item));
          },
        });
      }
    }

    if (canTransfer) {
      opts.push({
        key: 'transfer',
        label: 'Transfer to Employee',
        subtitle: locked ? 'Reopen callback to transfer' : 'Reassign to another telecaller',
        icon: <UserOutlineIcon size={18} color={locked ? colors.textMuted : colors.review} />,
        disabled: locked,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          scheduleAfterSheetClose(() => openTransferModal(item));
        },
      });
    }

    if (canConvert) {
      opts.push({
        key: 'convert',
        label: 'Convert to Lead',
        subtitle: locked ? 'Locked or already converted' : 'Create a BUY / RENT / PG CRM lead',
        icon: <LayersIcon size={18} color={locked ? colors.textMuted : colors.success} />,
        disabled: locked,
        onPress: () => {
          const item = selectedCb;
          setCbActionsOpen(false);
          scheduleAfterSheetClose(() => openConvertCbModal(item));
        },
      });
    }

    if (selectedCb.converted_lead_id) {
      opts.push({
        key: 'open_lead',
        label: `Open Lead ${selectedCb.converted_lead_id}`,
        subtitle: 'View converted lead record',
        icon: <LayersIcon size={18} color={colors.review} />,
        onPress: () => {
          const leadId = selectedCb.converted_lead_id!;
          setCbActionsOpen(false);
          navigation.navigate('LeadDetail', { leadId });
        },
      });
    }

    if (selectedCb.linked_property?.property_id) {
      opts.push({
        key: 'open_property',
        label: `Open Property ${selectedCb.linked_property.propertyid_no || ''}`.trim(),
        subtitle: selectedCb.linked_property.title || 'View linked property in CRM',
        icon: <InboxIcon size={18} color={colors.primary} />,
        onPress: () => {
          const propId = selectedCb.linked_property!.property_id;
          setCbActionsOpen(false);
          navigation.navigate('PropertyForm', { propertyId: propId, mode: 'edit' });
        },
      });
    }

    return opts;
  }, [
    selectedCb,
    canCallLog,
    canReschedule,
    canStatusLock,
    canTransfer,
    canConvert,
    submitting,
    scheduleAfterSheetClose,
    openCbDetailModal,
    handleCallAndLogCallback,
    openLogCallModal,
    openRescheduleModal,
    handleReopenCallback,
    openStatusModal,
    openTransferModal,
    openConvertCbModal,
    navigation,
  ]);

  // ── Renderers ─────────────────────────────────────────────────────────────

  const renderLinkedPropertyChip = (
    linked?: LinkedPropertySummary | null,
    fallbackCode?: string | null,
    fallbackTitle?: string | null
  ) => {
    if (!linked && !fallbackCode && !fallbackTitle) return null;
    return (
      <TouchableOpacity
        activeOpacity={0.8}
        disabled={!linked?.property_id}
        onPress={() => {
          if (linked?.property_id) {
            navigation.navigate('PropertyForm', {
              propertyId: linked.property_id,
              mode: 'edit',
            });
          }
        }}
        style={styles.propertyChip}
      >
        <View style={styles.propertyChipTop}>
          <Text style={styles.propertyCode}>
            {linked?.propertyid_no || fallbackCode || 'Property'}
          </Text>
          {linked?.expected_price && linked.expected_price > 0 ? (
            <Text style={styles.propertyPrice}>{formatInrPrice(linked.expected_price)}</Text>
          ) : null}
        </View>
        {(linked?.title || fallbackTitle) ? (
          <Text style={styles.propertyTitle} numberOfLines={1}>
            {linked?.title || fallbackTitle}
          </Text>
        ) : null}
        {linked?.location ? (
          <Text style={styles.propertyLoc} numberOfLines={1}>
            {linked.location}
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const renderCallbackCard = ({ item }: { item: CallbackSummary }) => {
    const statusMeta = getCallbackStatusMeta(item.lead_status, item.status_label);
    const webId = item.lead_unique_id || `WEB${item.callback_id}`;
    const locked = isCallbackLocked(item);
    const dialable = isDialablePhone(item.mobile_number);
    const fullPhone = combineDialPhone(item.phone_code, item.mobile_number);

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => openCbDetailModal(item)}
        style={styles.card}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleWrap}>
            <View style={styles.codeRow}>
              <Text style={styles.codeBadge}>{webId}</Text>
              {locked ? (
                <View style={styles.lockTag}>
                  <LockIcon size={11} color={colors.primary} />
                  <Text style={styles.lockTagText}>
                    {isCallbackConverted(item) ? 'Converted' : 'Locked'}
                  </Text>
                </View>
              ) : null}
              {item.is_repeat ? (
                <View style={styles.repeatTag}>
                  <Text style={styles.repeatTagText}>Repeat ×{item.repeat_count || 2}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.name}
            </Text>
          </View>

          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} size="sm" />
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <PhoneIcon size={13} color={colors.textSecondary} />
            <Text style={styles.metaText}>
              {formatDisplayPhone(item.phone_code, item.mobile_number)}
            </Text>
          </View>
          <View
            style={[
              styles.callStatePill,
              item.calls_status === 1 ? styles.callStateYes : styles.callStateNo,
            ]}
          >
            <Text
              style={[
                styles.callStateText,
                item.calls_status === 1 ? styles.callStateYesText : styles.callStateNoText,
              ]}
            >
              {item.calls_status === 1 ? 'Call Connected' : 'Not Called'}
            </Text>
          </View>
        </View>

        {renderLinkedPropertyChip(item.linked_property, item.property_code, item.property_title)}

        {item.last_remark || item.message ? (
          <Text style={styles.snippetText} numberOfLines={2}>
            {item.last_remark || item.message}
          </Text>
        ) : null}

        <View style={styles.cardFooterMeta}>
          <View style={styles.metaItem}>
            <UserOutlineIcon size={13} color={colors.textSecondary} />
            <Text style={styles.footerMetaText} numberOfLines={1}>
              {item.assigned_user_name || item.assigned_user_id || 'Unassigned'}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <CalendarIcon size={12} color={colors.textMuted} />
            <Text style={styles.footerMetaText}>
              {item.followup_datetime
                ? `FU: ${formatRelativeDate(item.followup_datetime)}`
                : formatRelativeDate(item.created_date)}
            </Text>
          </View>
        </View>

        <View style={styles.cardActions}>
          {canCallLog ? (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable || submitting}
              onPress={() => handleCallAndLogCallback(item, undefined, true)}
              style={[styles.actionBtnPrimary, !dialable && styles.actionBtnDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.textWhite : colors.textMuted} />
              <Text
                style={[styles.actionBtnPrimaryText, !dialable && styles.actionBtnDisabledText]}
              >
                {dialable ? 'Call & Log' : 'Masked'}
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={!dialable}
            onPress={() =>
              handleOpenWhatsApp(
                fullPhone,
                `Hi ${item.name || 'there'}, reaching out from Propira regarding your callback request (${webId}).`
              )
            }
            style={[styles.actionBtnWa, !dialable && styles.actionBtnDisabled]}
          >
            <MessageSquareIcon size={14} color={dialable ? colors.success : colors.textMuted} />
            <Text style={[styles.actionBtnWaText, !dialable && styles.actionBtnDisabledText]}>
              WhatsApp
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setSelectedCb(item);
              setCbActionsOpen(true);
            }}
            style={styles.actionBtnOutline}
          >
            <Text style={styles.actionBtnOutlineText}>Actions</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderProblemCard = ({ item }: { item: ProblemReportItem }) => {
    const statusMeta = getProblemStatusMeta(item.status);
    const dialable = isDialablePhone(item.mobile);
    const parsed = parseProblemDetails(item.details);

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => openProblemModal(item)}
        style={styles.card}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleWrap}>
            <View style={styles.codeRow}>
              <Text style={styles.codeBadge}>PRB-{item.id}</Text>
              {item.is_converted && item.converted_lead_id ? (
                <View style={styles.convertedTag}>
                  <Text style={styles.convertedTagText}>Lead {item.converted_lead_id}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.full_name}
            </Text>
          </View>

          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} size="sm" />
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <PhoneIcon size={13} color={colors.textSecondary} />
            <Text style={styles.metaText}>{item.mobile || '—'}</Text>
          </View>
          {item.email ? (
            <View style={styles.metaItem}>
              <MailIcon size={13} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.email}
              </Text>
            </View>
          ) : null}
        </View>

        {renderLinkedPropertyChip(
          item.linked_property,
          item.related_property_code,
          item.property_title
        )}

        {parsed.primaryText ? (
          <Text style={styles.snippetText} numberOfLines={2}>
            {parsed.primaryText}
          </Text>
        ) : null}

        <View style={styles.cardFooterMeta}>
          <View style={styles.metaItem}>
            <UserOutlineIcon size={13} color={colors.textSecondary} />
            <Text style={styles.footerMetaText} numberOfLines={1}>
              {item.assigned_to_name || item.assigned_to || 'Unassigned'}
            </Text>
          </View>
          <Text style={styles.footerMetaText}>{formatRelativeDate(item.created_at)}</Text>
        </View>

        <View style={styles.cardActions}>
          {canCallLog ? (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => handleDialPhone(item.mobile, item.mobile)}
              style={[styles.actionBtnOutline, !dialable && styles.actionBtnDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text
                style={[styles.actionBtnOutlineText, !dialable && styles.actionBtnDisabledText]}
              >
                {dialable ? 'Call' : 'Masked'}
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => openProblemModal(item)}
            style={styles.actionBtnOutline}
          >
            <Text style={styles.actionBtnOutlineText}>
              {canTriageProblem ? 'Triage' : 'Details'}
            </Text>
          </TouchableOpacity>

          {item.is_converted && item.converted_lead_id ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() =>
                navigation.navigate('LeadDetail', { leadId: item.converted_lead_id! })
              }
              style={styles.actionBtnPrimary}
            >
              <Text style={styles.actionBtnPrimaryText}>Open Lead</Text>
            </TouchableOpacity>
          ) : canConvert ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openConvertProblemModal(item)}
              style={styles.actionBtnPrimary}
            >
              <Text style={styles.actionBtnPrimaryText}>Convert Lead</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const renderInquiryCard = ({ item }: { item: WebsiteInquiryItem }) => {
    const dialable = isDialablePhone(item.mobile);
    const detailText = formatInquiryDetails(item.details);

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleWrap}>
            <View style={styles.codeRow}>
              <Text style={styles.codeBadge}>{item.inquiry_type}</Text>
              <Text style={styles.footerMetaText}>{formatRelativeDate(item.created_at)}</Text>
            </View>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.full_name}
            </Text>
          </View>

          <StatusBadge
            label={item.is_converted ? 'Converted' : 'Pending'}
            tone={item.is_converted ? 'success' : 'warning'}
            size="sm"
          />
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <PhoneIcon size={13} color={colors.textSecondary} />
            <Text style={styles.metaText}>{item.mobile || '—'}</Text>
          </View>
          {item.email ? (
            <View style={styles.metaItem}>
              <MailIcon size={13} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.email}
              </Text>
            </View>
          ) : null}
        </View>

        {renderLinkedPropertyChip(item.linked_property, item.related_property_code, null)}

        {detailText ? (
          <Text style={styles.snippetText} numberOfLines={3}>
            {detailText}
          </Text>
        ) : null}

        <View style={styles.cardActions}>
          {canCallLog ? (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => handleDialPhone(item.mobile, item.mobile)}
              style={[styles.actionBtnOutline, !dialable && styles.actionBtnDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text
                style={[styles.actionBtnOutlineText, !dialable && styles.actionBtnDisabledText]}
              >
                {dialable ? 'Call' : 'Masked'}
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={!dialable}
            onPress={() =>
              handleOpenWhatsApp(
                item.mobile,
                `Hi ${item.full_name || 'there'}, reaching out from Propira regarding your ${item.inquiry_type} inquiry.`
              )
            }
            style={[styles.actionBtnWa, !dialable && styles.actionBtnDisabled]}
          >
            <MessageSquareIcon size={14} color={dialable ? colors.success : colors.textMuted} />
            <Text style={[styles.actionBtnWaText, !dialable && styles.actionBtnDisabledText]}>
              WhatsApp
            </Text>
          </TouchableOpacity>

          {item.is_converted && item.converted_lead_id ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() =>
                navigation.navigate('LeadDetail', { leadId: item.converted_lead_id! })
              }
              style={styles.actionBtnPrimary}
            >
              <Text style={styles.actionBtnPrimaryText}>
                Lead {item.converted_lead_id}
              </Text>
            </TouchableOpacity>
          ) : canConvertInquiry ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openConvertInquiryModal(item)}
              style={styles.actionBtnPrimary}
            >
              <Text style={styles.actionBtnPrimaryText}>Convert Lead</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  // ── Restricted View ───────────────────────────────────────────────────────

  if (!canAccess || visibleModes.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Website Forms"
          subtitle="Inbound CRM"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view Website Forms. Contact your administrator if you need access."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  const headerSubtitle =
    activeMode === 'callbacks'
      ? `${cbTotal} callbacks`
      : activeMode === 'problems'
      ? `${prTotal} problem reports`
      : `${filteredInquiries.length} inquiries`;

  const activeError =
    activeMode === 'callbacks' ? cbError : activeMode === 'problems' ? prError : inqError;

  const isLoadingList =
    activeMode === 'callbacks'
      ? cbLoading && cbItems.length === 0
      : activeMode === 'problems'
      ? prLoading && prItems.length === 0
      : inqLoading && inqItems.length === 0;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="Website Forms"
        subtitle={headerSubtitle}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          activeMode === 'callbacks' && canCallLog ? (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={openNewCbModal}
              style={styles.headerAddBtn}
            >
              <Text style={styles.headerAddBtnText}>+ New</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => refreshActiveMode(true)}
              style={styles.headerIconBtn}
              accessibilityLabel="Refresh"
            >
              <RotateCcwIcon size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          )
        }
      />

      {/* Mode Segmented Switcher */}
      <View style={styles.modeBarWrap}>
        <View style={styles.modeBar}>
          {visibleModes.map((m) => {
            const selected = m.key === activeMode;
            return (
              <TouchableOpacity
                key={m.key}
                activeOpacity={0.85}
                onPress={() => handleModeSwitch(m.key)}
                style={[styles.modePill, selected && styles.modePillActive]}
              >
                <Text style={[styles.modePillText, selected && styles.modePillTextActive]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Dashboard Counters */}
      {activeMode === 'callbacks' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.statsScroll}
          contentContainerStyle={styles.statsRow}
        >
          <StatCard
            label="New Calls"
            value={cbCounts.new_calls}
            accentColor={colors.primary}
            onPress={() => setCbTab('new')}
            style={styles.statCard}
          />
          <StatCard
            label="Today Calls"
            value={cbCounts.today_calls}
            accentColor="#0284C7"
            onPress={() => setCbTab('today')}
            style={styles.statCard}
          />
          <StatCard
            label="Open Calls"
            value={cbCounts.open_calls}
            accentColor={colors.success}
            onPress={() => setCbTab('open')}
            style={styles.statCard}
          />
          <StatCard
            label="Missing"
            value={cbCounts.missing_calls}
            accentColor={colors.gold}
            onPress={() => setCbTab('missing')}
            style={styles.statCard}
          />
          <StatCard
            label="Converted"
            value={cbCounts.converted_leads}
            accentColor={colors.review}
            onPress={() => setCbTab('converted')}
            style={styles.statCard}
          />
        </ScrollView>
      ) : null}

      {activeMode === 'problems' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.statsScroll}
          contentContainerStyle={styles.statsRow}
        >
          <StatCard
            label="All Issues"
            value={prCounts.all}
            accentColor={colors.accent}
            onPress={() => setPrStatusFilter('ALL')}
            style={styles.statCard}
          />
          <StatCard
            label="New"
            value={prCounts.new}
            accentColor={colors.primary}
            onPress={() => setPrStatusFilter('NEW')}
            style={styles.statCard}
          />
          <StatCard
            label="In Review"
            value={prCounts.in_review}
            accentColor={colors.gold}
            onPress={() => setPrStatusFilter('IN_REVIEW')}
            style={styles.statCard}
          />
          <StatCard
            label="Resolved"
            value={prCounts.resolved}
            accentColor={colors.success}
            onPress={() => setPrStatusFilter('RESOLVED')}
            style={styles.statCard}
          />
        </ScrollView>
      ) : null}

      {/* Filter Chips */}
      {activeMode === 'callbacks' ? (
        <FilterChipBar items={cbChipItems} selectedKey={cbTab} onSelect={setCbTab} />
      ) : activeMode === 'problems' ? (
        <FilterChipBar
          items={prChipItems}
          selectedKey={prStatusFilter}
          onSelect={setPrStatusFilter}
        />
      ) : (
        <View>
          <FilterChipBar
            items={inqStatusChips}
            selectedKey={inqStatusFilter}
            onSelect={setInqStatusFilter}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.typeChipsScroll}
            contentContainerStyle={styles.typeChipsRow}
          >
            {INQUIRY_TYPES.map((t) => {
              const active = inqTypeFilter === t.key;
              return (
                <TouchableOpacity
                  key={t.key || 'all'}
                  activeOpacity={0.8}
                  onPress={() => setInqTypeFilter(t.key)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Search + Sort Bar */}
      <View style={styles.searchSection}>
        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={
            activeMode === 'callbacks'
              ? 'Search name, mobile, WEB ID, property...'
              : activeMode === 'problems'
              ? 'Search reporter, mobile, property code...'
              : 'Search name, mobile, email, property...'
          }
        />

        {activeMode === 'callbacks' ? (
          <View style={styles.sortRow}>
            <View style={styles.sortPills}>
              {(
                [
                  { key: 'created_date', label: 'Created' },
                  { key: 'followup_datetime', label: 'Follow-up' },
                  { key: 'name', label: 'Name' },
                ] as const
              ).map((s) => {
                const active = cbSortBy === s.key;
                return (
                  <TouchableOpacity
                    key={s.key}
                    activeOpacity={0.8}
                    onPress={() => setCbSortBy(s.key)}
                    style={[styles.sortChip, active && styles.sortChipActive]}
                  >
                    <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setCbOrderBy((o) => (o === 'desc' ? 'asc' : 'desc'))}
              style={styles.orderBtn}
            >
              <Text style={styles.orderBtnText}>
                {cbOrderBy === 'desc' ? 'Newest ↓' : 'Oldest ↑'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {activeError ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorBannerText}>{activeError}</Text>
          <TouchableOpacity onPress={() => refreshActiveMode(true)}>
            <Text style={styles.retryLink}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Content List */}
      {isLoadingList ? (
        <View style={styles.centerLoader}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading {activeMode}...</Text>
        </View>
      ) : activeMode === 'callbacks' ? (
        <FlatList
          data={cbItems}
          keyExtractor={(item) => String(item.callback_id)}
          renderItem={renderCallbackCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={cbRefreshing}
              onRefresh={() => refreshActiveMode(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Callbacks Found"
              description={
                debouncedSearch
                  ? 'No callback requests match your search.'
                  : 'There are no callback requests in this tab right now.'
              }
              actionLabel={debouncedSearch ? 'Clear Search' : 'Refresh'}
              onAction={() => {
                if (debouncedSearch) setSearchInput('');
                else refreshActiveMode(true);
              }}
            />
          }
        />
      ) : activeMode === 'problems' ? (
        <FlatList
          data={prItems}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderProblemCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={prRefreshing}
              onRefresh={() => refreshActiveMode(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Problem Reports"
              description="No reported issues match the current filter."
              actionLabel="Refresh"
              onAction={() => refreshActiveMode(true)}
            />
          }
        />
      ) : (
        <FlatList
          data={filteredInquiries}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderInquiryCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={inqRefreshing}
              onRefresh={() => refreshActiveMode(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Inquiries Found"
              description="No website inquiries match the selected status or type."
              actionLabel="Refresh"
              onAction={() => refreshActiveMode(true)}
            />
          }
        />
      )}

      {/* ── Callback Action Sheet ──────────────────────────────────────────── */}
      <ActionSheetModal
        visible={cbActionsOpen}
        onClose={() => setCbActionsOpen(false)}
        title={selectedCb?.name || 'Callback Actions'}
        subtitle={
          selectedCb
            ? `${selectedCb.lead_unique_id || `WEB${selectedCb.callback_id}`} • ${formatDisplayPhone(
                selectedCb.phone_code,
                selectedCb.mobile_number
              )}`
            : undefined
        }
        options={cbActionOptions}
      />

      {/* ── Callback Detail & History Sheet ────────────────────────────────── */}
      <ActionSheetModal
        visible={cbDetailOpen}
        onClose={() => setCbDetailOpen(false)}
        title={cbDetail?.name || 'Callback Details'}
        subtitle={
          cbDetail
            ? `${cbDetail.lead_unique_id || `WEB${cbDetail.callback_id}`} • ${
                getCallbackStatusMeta(cbDetail.lead_status, cbDetail.status_label).label
              }`
            : undefined
        }
      >
        {cbDetail ? (
          <View style={styles.sheetBody}>
            {cbDetailLoading ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 8 }} />
            ) : null}

            <View style={styles.detailCard}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Mobile</Text>
                <Text style={styles.detailValue}>
                  {formatDisplayPhone(cbDetail.phone_code, cbDetail.mobile_number)}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Assignee</Text>
                <Text style={styles.detailValue}>
                  {cbDetail.assigned_user_name || cbDetail.assigned_user_id || 'Unassigned'}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Current Update</Text>
                <Text style={styles.detailValue}>{cbDetail.current_update || '—'}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Follow-up</Text>
                <Text style={styles.detailValue}>
                  {cbDetail.followup_datetime
                    ? formatRelativeDate(cbDetail.followup_datetime)
                    : 'Not scheduled'}
                </Text>
              </View>
              {cbDetail.disqualified_reason ? (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Disqualified</Text>
                  <Text style={styles.detailValue}>
                    {cbDetail.disqualified_reason_label ||
                      DISQUALIFIED_REASONS.find((r) => r.id === cbDetail.disqualified_reason)
                        ?.label ||
                      `Reason #${cbDetail.disqualified_reason}`}
                  </Text>
                </View>
              ) : null}
              {cbDetail.converted_lead_id ? (
                <TouchableOpacity
                  onPress={() => {
                    const leadId = cbDetail.converted_lead_id!;
                    setCbDetailOpen(false);
                    navigation.navigate('LeadDetail', { leadId });
                  }}
                  style={styles.detailRow}
                >
                  <Text style={styles.detailLabel}>Converted Lead</Text>
                  <Text style={[styles.detailValue, { color: colors.primary }]}>
                    {cbDetail.converted_lead_id} →
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {cbDetail.linked_property ? (
              <LinkedInventoryCard
                property={cbDetail.linked_property}
                onOpenInCrm={(propId) => {
                  setCbDetailOpen(false);
                  navigation.navigate('PropertyForm', { propertyId: propId, mode: 'edit' });
                }}
              />
            ) : null}

            {renderLinkedPropertyChip(
              cbDetail.linked_property,
              cbDetail.property_code,
              cbDetail.property_title
            )}

            <View style={styles.noteBox}>
              <Text style={styles.noteBoxTitle}>Latest Remark / Message</Text>
              <Text style={styles.noteBoxText}>
                {cbDetail.last_remark || cbDetail.message || 'No remark or message recorded.'}
              </Text>
            </View>

            {/* Quick action buttons inside detail */}
            <View style={styles.detailActionsGrid}>
              {canCallLog ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    const item = cbDetail;
                    setCbDetailOpen(false);
                    scheduleAfterSheetClose(() => openLogCallModal(item));
                  }}
                  style={styles.detailQuickBtn}
                >
                  <Text style={styles.detailQuickBtnText}>Log Call</Text>
                </TouchableOpacity>
              ) : null}
              {canReschedule && !isCallbackLocked(cbDetail) ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    const item = cbDetail;
                    setCbDetailOpen(false);
                    scheduleAfterSheetClose(() => openRescheduleModal(item));
                  }}
                  style={styles.detailQuickBtn}
                >
                  <Text style={styles.detailQuickBtnText}>Reschedule</Text>
                </TouchableOpacity>
              ) : null}
              {canTransfer && !isCallbackLocked(cbDetail) ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    const item = cbDetail;
                    setCbDetailOpen(false);
                    scheduleAfterSheetClose(() => openTransferModal(item));
                  }}
                  style={styles.detailQuickBtn}
                >
                  <Text style={styles.detailQuickBtnText}>Transfer</Text>
                </TouchableOpacity>
              ) : null}
              {canStatusLock ? (
                canCallbackReopen(cbDetail) ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => handleReopenCallback(cbDetail)}
                    style={[styles.detailQuickBtn, { borderColor: colors.primary }]}
                  >
                    <Text style={[styles.detailQuickBtnText, { color: colors.primary }]}>
                      Reopen
                    </Text>
                  </TouchableOpacity>
                ) : !isCallbackConverted(cbDetail) ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      const item = cbDetail;
                      setCbDetailOpen(false);
                      scheduleAfterSheetClose(() => openStatusModal(item));
                    }}
                    style={styles.detailQuickBtn}
                  >
                    <Text style={styles.detailQuickBtnText}>Status Lock</Text>
                  </TouchableOpacity>
                ) : null
              ) : null}
              {canConvert && !isCallbackLocked(cbDetail) ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    const item = cbDetail;
                    setCbDetailOpen(false);
                    scheduleAfterSheetClose(() => openConvertCbModal(item));
                  }}
                  style={[styles.detailQuickBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                >
                  <Text style={[styles.detailQuickBtnText, { color: colors.textWhite }]}>
                    Convert Lead
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Timeline Section */}
            <Text style={styles.sectionLabel}>Activity & Reschedule Timeline</Text>
            <View style={styles.timelineFilterRow}>
              {(
                [
                  { id: 'all', label: 'All' },
                  {
                    id: 'reschedule',
                    label: `Reschedules (${cbDetail.reschedule_history?.length || 0})`,
                  },
                  { id: 'activities', label: `Activities (${cbDetail.activities?.length || 0})` },
                ] as const
              ).map((tf) => {
                const active = historyFilter === tf.id;
                return (
                  <TouchableOpacity
                    key={tf.id}
                    onPress={() => setHistoryFilter(tf.id)}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                  >
                    <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                      {tf.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {combinedTimeline.length === 0 ? (
              <Text style={styles.emptyTimelineText}>No timeline entries recorded yet.</Text>
            ) : (
              combinedTimeline.map((entry) => (
                <View key={entry.id} style={styles.timelineItem}>
                  <View style={styles.timelineTop}>
                    <Text style={styles.timelineTitle}>{entry.title}</Text>
                    <Text style={styles.timelineTime}>
                      {formatRelativeDate(entry.created_at)}
                    </Text>
                  </View>
                  {entry.kind === 'reschedule' && entry.newDt ? (
                    <Text style={styles.timelineSub}>
                      {entry.oldDt ? formatRelativeDate(entry.oldDt) : 'Unscheduled'} →{' '}
                      {formatRelativeDate(entry.newDt)}
                    </Text>
                  ) : null}
                  {entry.remark ? (
                    <Text style={styles.timelineRemark}>{entry.remark}</Text>
                  ) : null}
                  {entry.actor ? (
                    <Text style={styles.timelineActor}>By {entry.actor}</Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}
      </ActionSheetModal>

      {/* ── Log Connection Modal ───────────────────────────────────────────── */}
      <ActionSheetModal
        visible={logCallOpen}
        onClose={() => setLogCallOpen(false)}
        title="Log Call Connection"
        subtitle={selectedCb?.name}
      >
        <View style={styles.formWrap}>
          {logCallError ? <Text style={styles.formError}>{logCallError}</Text> : null}
          <Text style={styles.fieldLabel}>Call Remark</Text>
          <TextInput
            value={logCallRemark}
            onChangeText={setLogCallRemark}
            placeholder="e.g. Spoke with visitor, shared property details..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitLogCall}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Saving...' : 'Save Call Log'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Reschedule Modal ───────────────────────────────────────────────── */}
      <ActionSheetModal
        visible={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        title="Reschedule Follow-up"
        subtitle={selectedCb?.name}
      >
        <View style={styles.formWrap}>
          {rsError ? <Text style={styles.formError}>{rsError}</Text> : null}

          <Text style={styles.fieldLabel}>Current Update</Text>
          <View style={styles.chipGrid}>
            {CURRENT_UPDATE_OPTIONS.map((opt) => {
              const active = rsCurrentUpdate === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  onPress={() => setRsCurrentUpdate(opt)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {opt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Quick Schedule</Text>
          <View style={styles.chipGrid}>
            {(
              [
                { key: '1h', label: '+1 Hour' },
                { key: 'tom_10', label: 'Tomorrow 10 AM' },
                { key: 'tom_16', label: 'Tomorrow 4 PM' },
                { key: '3d', label: '+3 Days' },
              ] as const
            ).map((p) => (
              <TouchableOpacity
                key={p.key}
                onPress={() => applyReschedulePreset(p.key)}
                style={styles.miniChip}
              >
                <Text style={styles.miniChipText}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
              <TextInput
                value={rsDate}
                onChangeText={setRsDate}
                placeholder="2027-01-15"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Time (HH:MM) *</Text>
              <TextInput
                value={rsTime}
                onChangeText={setRsTime}
                placeholder="14:30"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Remark *</Text>
          <TextInput
            value={rsRemark}
            onChangeText={setRsRemark}
            placeholder="Discussion notes & next step..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitReschedule}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Saving...' : 'Save Follow-up'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Status Lock / Update Modal ─────────────────────────────────────── */}
      <ActionSheetModal
        visible={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Status Lock / Update"
        subtitle={selectedCb?.name}
      >
        <View style={styles.formWrap}>
          {stError ? <Text style={styles.formError}>{stError}</Text> : null}

          <Text style={styles.fieldLabel}>Select Status *</Text>
          <View style={styles.chipGrid}>
            {CHANGEABLE_STATUS_CODES.map((code) => {
              const active = stStatus === code;
              const meta = getCallbackStatusMeta(code);
              return (
                <TouchableOpacity
                  key={code}
                  onPress={() => setStStatus(code)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {meta.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {stStatus === 2 || stStatus === 3 || stStatus === 6 ? (
            <Text style={styles.warningNote}>
              {stStatus === 6
                ? 'Converted Property permanently locks this callback.'
                : 'This status closes and locks the callback until reopened.'}
            </Text>
          ) : null}

          {stStatus === 2 ? (
            <>
              <Text style={styles.fieldLabel}>Disqualification Reason *</Text>
              <View style={styles.chipGrid}>
                {DISQUALIFIED_REASONS.map((r) => {
                  const active = stReason === r.id;
                  return (
                    <TouchableOpacity
                      key={r.id}
                      onPress={() => setStReason(r.id)}
                      style={[styles.miniChip, active && styles.miniChipActive]}
                    >
                      <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Mark call as connected</Text>
            <Switch
              value={stCallConnected}
              onValueChange={setStCallConnected}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={stCallConnected ? colors.primary : '#F8FAFC'}
            />
          </View>

          <Text style={styles.fieldLabel}>Remark *</Text>
          <TextInput
            value={stRemark}
            onChangeText={setStRemark}
            placeholder="Reason for status update..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitStatus}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Updating...' : 'Update Status'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Transfer Callback Modal ────────────────────────────────────────── */}
      <ActionSheetModal
        visible={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer to Employee"
        subtitle={selectedCb?.name}
      >
        <View style={styles.formWrap}>
          {trError ? <Text style={styles.formError}>{trError}</Text> : null}

          <Text style={styles.fieldLabel}>Select Assignee *</Text>
          <View style={styles.chipGrid}>
            {assignees.map((emp) => {
              const active = trEmployeeId === emp.employee_id;
              return (
                <TouchableOpacity
                  key={emp.employee_id}
                  onPress={() => setTrEmployeeId(emp.employee_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {emp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Handoff Remark *</Text>
          <TextInput
            value={trRemark}
            onChangeText={setTrRemark}
            placeholder="Notes for receiving employee..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitTransfer}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Transferring...' : 'Transfer Callback'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Convert Callback to Lead Modal ─────────────────────────────────── */}
      <ActionSheetModal
        visible={convertCbOpen}
        onClose={() => setConvertCbOpen(false)}
        title="Convert Callback to Lead"
        subtitle={selectedCb?.lead_unique_id || selectedCb?.name}
      >
        <View style={styles.formWrap}>
          {cvError ? <Text style={styles.formError}>{cvError}</Text> : null}

          <Text style={styles.fieldLabel}>Customer Type *</Text>
          <View style={styles.chipGrid}>
            {(['BUY', 'RENT', 'PG'] as const).map((ct) => {
              const active = cvCustomerType === ct;
              return (
                <TouchableOpacity
                  key={ct}
                  onPress={() => setCvCustomerType(ct)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {ct}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Name *</Text>
          <TextInput value={cvName} onChangeText={setCvName} style={styles.input} />

          <Text style={styles.fieldLabel}>Mobile *</Text>
          <TextInput
            value={cvMobile}
            onChangeText={setCvMobile}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Address / Preferred Locality *</Text>
          <TextInput
            value={cvAddress}
            onChangeText={setCvAddress}
            placeholder="e.g. Scheme No. 2, Alwar"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                value={cvEmail}
                onChangeText={setCvEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Alternate Mobile</Text>
              <TextInput
                value={cvAlternateMobile}
                onChangeText={setCvAlternateMobile}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Source *</Text>
          <TextInput value={cvSource} onChangeText={setCvSource} style={styles.input} />

          <Text style={styles.fieldLabel}>Assignee</Text>
          <View style={styles.chipGrid}>
            {assignees.map((emp) => {
              const active = cvAssignee === emp.employee_id;
              return (
                <TouchableOpacity
                  key={emp.employee_id}
                  onPress={() => setCvAssignee(emp.employee_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {emp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Refer By (Optional)</Text>
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <TextInput
                value={cvReferRelation}
                onChangeText={setCvReferRelation}
                placeholder="Relation"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <TextInput
                value={cvReferName}
                onChangeText={setCvReferName}
                placeholder="Referrer Name"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>
          <TextInput
            value={cvReferMobile}
            onChangeText={setCvReferMobile}
            placeholder="Referrer Mobile"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitConvertCb}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Converting...' : 'Convert to Lead'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── New Callback Modal ─────────────────────────────────────────────── */}
      <ActionSheetModal
        visible={newCbOpen}
        onClose={() => setNewCbOpen(false)}
        title="New Callback Request"
        subtitle="Create an inbound callback entry"
      >
        <View style={styles.formWrap}>
          {ncError ? <Text style={styles.formError}>{ncError}</Text> : null}

          <Text style={styles.fieldLabel}>Customer Name *</Text>
          <TextInput
            value={ncName}
            onChangeText={setNcName}
            placeholder="Full name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoCol}>
            <View style={{ width: 82 }}>
              <Text style={styles.fieldLabel}>Code</Text>
              <TextInput
                value={ncPhoneCode}
                onChangeText={setNcPhoneCode}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Mobile Number *</Text>
              <TextInput
                value={ncMobile}
                onChangeText={setNcMobile}
                placeholder="9876543210"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Property Code (Optional)</Text>
          <TextInput
            value={ncPropertyCode}
            onChangeText={setNcPropertyCode}
            placeholder="e.g. OP-2026-00001"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Assign Telecaller</Text>
          <View style={styles.chipGrid}>
            <TouchableOpacity
              onPress={() => setNcAssignee('')}
              style={[styles.miniChip, ncAssignee === '' && styles.miniChipActive]}
            >
              <Text style={[styles.miniChipText, ncAssignee === '' && styles.miniChipTextActive]}>
                Auto Round-Robin
              </Text>
            </TouchableOpacity>
            {assignees.map((emp) => {
              const active = ncAssignee === emp.employee_id;
              return (
                <TouchableOpacity
                  key={emp.employee_id}
                  onPress={() => setNcAssignee(emp.employee_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {emp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Message / Inquiry Note</Text>
          <TextInput
            value={ncMessage}
            onChangeText={setNcMessage}
            placeholder="Optional visitor message..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitNewCb}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Creating...' : 'Create Callback'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Problem Detail & Triage Modal ──────────────────────────────────── */}
      <ActionSheetModal
        visible={problemDetailOpen}
        onClose={() => setProblemDetailOpen(false)}
        title={selectedProblem ? `PRB-${selectedProblem.id}` : 'Problem Report'}
        subtitle={selectedProblem?.full_name}
      >
        {selectedProblem ? (
          <View style={styles.sheetBody}>
            {(() => {
              const parsed = parseProblemDetails(selectedProblem.details);
              return (
                <>
                  <View style={styles.noteBox}>
                    <Text style={styles.noteBoxTitle}>Problem Description</Text>
                    <Text style={styles.noteBoxText}>
                      {parsed.primaryText || 'No description provided by reporter.'}
                    </Text>
                  </View>

                  {parsed.extraEntries.length > 0 ? (
                    <View style={styles.detailCard}>
                      {parsed.extraEntries.map(([k, v]) => (
                        <View key={k} style={styles.detailRow}>
                          <Text style={styles.detailLabel}>{humanizeKey(k)}</Text>
                          <Text style={styles.detailValue}>{v}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              );
            })()}

            {renderLinkedPropertyChip(
              selectedProblem.linked_property,
              selectedProblem.related_property_code,
              selectedProblem.property_title
            )}

            {canTriageProblem ? (
              <View style={styles.formWrap}>
                {prTriageError ? <Text style={styles.formError}>{prTriageError}</Text> : null}

                <Text style={styles.fieldLabel}>Triage Status</Text>
                <View style={styles.chipGrid}>
                  {(['NEW', 'IN_REVIEW', 'RESOLVED', 'REJECTED'] as const).map((st) => {
                    const active = prTriageStatus === st;
                    return (
                      <TouchableOpacity
                        key={st}
                        onPress={() => setPrTriageStatus(st)}
                        style={[styles.miniChip, active && styles.miniChipActive]}
                      >
                        <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                          {getProblemStatusMeta(st).label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Assigned Staff</Text>
                <View style={styles.chipGrid}>
                  <TouchableOpacity
                    onPress={() => setPrTriageAssignee('')}
                    style={[styles.miniChip, prTriageAssignee === '' && styles.miniChipActive]}
                  >
                    <Text
                      style={[
                        styles.miniChipText,
                        prTriageAssignee === '' && styles.miniChipTextActive,
                      ]}
                    >
                      Unassigned
                    </Text>
                  </TouchableOpacity>
                  {assignees.map((emp) => {
                    const active = prTriageAssignee === emp.employee_id;
                    return (
                      <TouchableOpacity
                        key={emp.employee_id}
                        onPress={() => setPrTriageAssignee(emp.employee_id)}
                        style={[styles.miniChip, active && styles.miniChipActive]}
                      >
                        <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                          {emp.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Resolution Remark</Text>
                <TextInput
                  value={prTriageRemark}
                  onChangeText={setPrTriageRemark}
                  placeholder="Verification findings or resolution notes..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={3}
                  style={[styles.input, styles.textArea]}
                />

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={submitting}
                  onPress={handleSaveProblemTriage}
                  style={styles.submitBtn}
                >
                  <Text style={styles.submitBtnText}>
                    {submitting ? 'Saving...' : 'Save Triage Update'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {canConvert && !selectedProblem.is_converted ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  const item = selectedProblem;
                  setProblemDetailOpen(false);
                  scheduleAfterSheetClose(() => openConvertProblemModal(item));
                }}
                style={[styles.actionBtnOutline, { marginTop: 4 }]}
              >
                <Text style={styles.actionBtnOutlineText}>Convert Problem to Lead</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </ActionSheetModal>

      {/* ── Convert Problem to Lead Modal ──────────────────────────────────── */}
      <ActionSheetModal
        visible={convertProblemOpen}
        onClose={() => setConvertProblemOpen(false)}
        title="Convert Problem to Lead"
        subtitle={
          selectedProblem ? `PRB-${selectedProblem.id} • ${selectedProblem.full_name}` : undefined
        }
      >
        <View style={styles.formWrap}>
          {cpError ? <Text style={styles.formError}>{cpError}</Text> : null}

          <Text style={styles.fieldLabel}>Lead Type *</Text>
          <View style={styles.chipGrid}>
            {PROBLEM_LEAD_TYPES.map((lt) => {
              const active = cpLeadType === lt;
              return (
                <TouchableOpacity
                  key={lt}
                  onPress={() => setCpLeadType(lt)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {lt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Assign Lead To</Text>
          <View style={styles.chipGrid}>
            <TouchableOpacity
              onPress={() => setCpAssignee('')}
              style={[styles.miniChip, cpAssignee === '' && styles.miniChipActive]}
            >
              <Text style={[styles.miniChipText, cpAssignee === '' && styles.miniChipTextActive]}>
                Default
              </Text>
            </TouchableOpacity>
            {assignees.map((emp) => {
              const active = cpAssignee === emp.employee_id;
              return (
                <TouchableOpacity
                  key={emp.employee_id}
                  onPress={() => setCpAssignee(emp.employee_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {emp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Budget Min</Text>
              <TextInput
                value={cpBudgetMin}
                onChangeText={setCpBudgetMin}
                keyboardType="numeric"
                placeholder="e.g. 2500000"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Budget Max</Text>
              <TextInput
                value={cpBudgetMax}
                onChangeText={setCpBudgetMax}
                keyboardType="numeric"
                placeholder="e.g. 5000000"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitConvertProblem}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Converting...' : 'Confirm Conversion'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* ── Convert Inquiry to Lead Modal ──────────────────────────────────── */}
      <ActionSheetModal
        visible={convertInqOpen}
        onClose={() => setConvertInqOpen(false)}
        title="Convert Inquiry to Lead"
        subtitle={
          selectedInquiry
            ? `${selectedInquiry.full_name} • ${selectedInquiry.inquiry_type}`
            : undefined
        }
      >
        <View style={styles.formWrap}>
          {ciError ? <Text style={styles.formError}>{ciError}</Text> : null}

          <Text style={styles.fieldLabel}>Assign To</Text>
          <View style={styles.chipGrid}>
            <TouchableOpacity
              onPress={() => setCiAssignee('')}
              style={[styles.miniChip, ciAssignee === '' && styles.miniChipActive]}
            >
              <Text style={[styles.miniChipText, ciAssignee === '' && styles.miniChipTextActive]}>
                Auto-assign
              </Text>
            </TouchableOpacity>
            {assignees.map((emp) => {
              const active = ciAssignee === emp.employee_id;
              return (
                <TouchableOpacity
                  key={emp.employee_id}
                  onPress={() => setCiAssignee(emp.employee_id)}
                  style={[styles.miniChip, active && styles.miniChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                    {emp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Notes</Text>
          <TextInput
            value={ciNotes}
            onChangeText={setCiNotes}
            placeholder="Conversion notes..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmitConvertInquiry}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Converting...' : 'Convert to Lead'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerAddBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  headerAddBtnText: {
    color: colors.textWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBarWrap: {
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  modeBar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  modePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePillActive: {
    backgroundColor: colors.primary,
  },
  modePillText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modePillTextActive: {
    color: colors.textWhite,
  },
  statsScroll: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 106,
  },
  statsRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
    alignItems: 'center',
  },
  statCard: {
    width: 126,
    minHeight: 86,
  },
  typeChipsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  typeChipsRow: {
    paddingHorizontal: 16,
    paddingBottom: 4,
    gap: 6,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 8,
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sortPills: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  sortChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  sortChipTextActive: {
    color: colors.primary,
  },
  orderBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  retryLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  centerLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 12,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
    ...shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 3,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  codeBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  lockTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  lockTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  repeatTag: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  repeatTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
  },
  convertedTag: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  convertedTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
  },
  cardName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '72%',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  callStatePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  callStateYes: {
    backgroundColor: '#F0FDF4',
  },
  callStateNo: {
    backgroundColor: colors.borderLight,
  },
  callStateText: {
    fontSize: 10,
    fontWeight: '700',
  },
  callStateYesText: {
    color: colors.success,
  },
  callStateNoText: {
    color: colors.textSecondary,
  },
  propertyChip: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 9,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  propertyChipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  propertyCode: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  propertyPrice: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  propertyTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  propertyLoc: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  snippetText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  cardFooterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  footerMetaText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  actionBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  actionBtnWa: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  actionBtnWaText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.success,
  },
  actionBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionBtnOutlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  actionBtnDisabled: {
    backgroundColor: colors.borderLight,
    borderColor: colors.border,
  },
  actionBtnDisabledText: {
    color: colors.textMuted,
  },
  sheetBody: {
    gap: 12,
    paddingBottom: 12,
  },
  detailCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  detailValue: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'right',
  },
  noteBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  noteBoxTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  noteBoxText: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18,
  },
  detailActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  detailQuickBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detailQuickBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 4,
  },
  timelineFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  emptyTimelineText: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 12,
  },
  timelineItem: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  timelineTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  timelineTime: {
    fontSize: 11,
    color: colors.textMuted,
  },
  timelineSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0284C7',
  },
  timelineRemark: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  timelineActor: {
    fontSize: 11,
    color: colors.textMuted,
  },
  formWrap: {
    gap: 10,
    paddingBottom: 12,
  },
  formError: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDark,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  warningNote: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  input: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
    gap: 6,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  miniChipTextActive: {
    color: colors.textWhite,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  submitBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textWhite,
  },
});

export default WebsiteFormsScreen;
