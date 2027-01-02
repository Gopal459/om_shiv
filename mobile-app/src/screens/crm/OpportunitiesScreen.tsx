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
  Modal,
} from 'react-native';
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  RouteProp,
  CompositeNavigationProp,
} from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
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
import { MainTabParamList, RootStackParamList } from '../../navigation/types';
import {
  ScreenHeader,
  DARK_BRAND_BG,
  StatCard,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  StatusBadge,
  StatusTone,
  EmptyState,
  ActionSheetModal,
  ActionSheetOption,
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  MapPinIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  PipelineTabIcon,
  PropertiesTabIcon,
  LayersIcon,
  TrashIcon,
  EyeIcon,
} from '../../components/CrmIcons';
import {
  ClockIcon,
  CalendarIcon,
  CheckCircleIcon,
  LockIcon,
  RotateCcwIcon,
  MailIcon,
  ChevronDownIcon,
  ShieldCheckIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type OpportunitiesNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'OpportunitiesTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export type OpportunityTab =
  | 'new'
  | 'today'
  | 'open'
  | 'missing'
  | 'in_progress'
  | 'closed'
  | 'all';

interface OpportunityLocation {
  locality_name: string;
  latitude?: number | null;
  longitude?: number | null;
  radius_km?: number;
}

interface OpportunityLocationInput {
  locality_name: string;
  latitude: number | null;
  longitude: number | null;
  radius_km: number;
}

interface OpportunityLocationRow {
  id: string;
  locality_name: string;
  latText: string;
  lngText: string;
  radiusText: string;
}

interface GeocodeSuggestion {
  description: string;
  main_text?: string;
  secondary_text?: string;
  place_id?: string;
  lat?: string | number;
  lng?: string | number;
}

interface FranchiseOutletOption {
  id: number;
  outlet_code?: string | null;
  name: string;
  city?: string | null;
  is_active?: boolean;
}

interface OpportunityActivity {
  id: number;
  opportunity_id?: number;
  action_type: string;
  note?: string | null;
  status_before?: number | null;
  status_after?: number | null;
  performed_by?: string | null;
  performed_by_name?: string | null;
  created_at?: string | null;
}

interface OpportunityRescheduleLog {
  id: number;
  opportunity_id?: number;
  old_followup_datetime?: string | null;
  new_followup_datetime?: string | null;
  current_update?: string | null;
  remark?: string | null;
  rescheduled_by?: string | null;
  rescheduled_by_name?: string | null;
  created_at?: string | null;
}

interface OpportunityTimelineEntry {
  id: string;
  kind: 'activity' | 'reschedule';
  title: string;
  note: string | null;
  actor: string | null;
  created_at: string | null;
  extra?: string;
}

interface OpportunityItem {
  opportunity_id: number;
  opportunity_code?: string | null;
  source_lead_id?: string | null;
  contact_name?: string | null;
  mobile?: string | null;
  alternate_mobile?: string | null;
  email?: string | null;
  address?: string | null;
  customer_type?: string | null;
  property_type?: number | null;
  looking_type?: number | null;
  looking_subcat_type?: number | null;
  budget_from?: number | null;
  budget_to?: number | null;
  area_from?: number | null;
  area_to?: number | null;
  area_unit?: string | null;
  bhk?: number | null;
  furnishing?: string | null;
  property_age?: string | null;
  loanable?: 'YES' | 'NO' | 'MAYBE' | string | null;
  lead_status?: number | null;
  status_label?: string | null;
  lead_open?: number | null;
  calls_status?: number | null;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  assign_franch_id?: number | null;
  assign_franchstaff_id?: number | null;
  franchise_name?: string | null;
  followup_datetime?: string | null;
  deal_date?: string | null;
  registry_date?: string | null;
  is_propira_property?: boolean | null;
  matched_property_id?: number | null;
  matched_property_code?: string | null;
  deal_property_category?: number | null;
  deal_property_subcategory?: number | null;
  deal_property_address?: string | null;
  deal_location_lat?: string | null;
  deal_location_long?: string | null;
  disqualified_reason?: number | null;
  disqualified_reason_label?: string | null;
  current_update?: string | null;
  last_remark?: string | null;
  remark?: string | null;
  locations?: OpportunityLocation[] | null;
  matching_properties_count?: number | null;
  closed_at?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  activities?: OpportunityActivity[] | null;
  reschedules?: OpportunityRescheduleLog[] | null;
}

interface OpportunityFormState {
  contact_name: string;
  mobile: string;
  alternate_mobile: string;
  email: string;
  address: string;
  customer_type: 'END_USER' | 'INVESTOR';
  property_type: number;
  looking_type: number;
  looking_subcat_type: number;
  budget_from: string;
  budget_to: string;
  area_from: string;
  area_to: string;
  area_unit: string;
  bhk: string;
  furnishing: string;
  property_age: string;
  loanable: 'YES' | 'NO' | 'MAYBE';
  remark: string;
  assign_franch_id: number;
  assigned_to: string;
  followup_date: string;
  followup_time: string;
  locations: OpportunityLocationRow[];
}

interface DashboardCounts {
  new: number;
  today: number;
  open: number;
  missing: number;
  in_progress: number;
  closed: number;
  all: number;
}

interface DashboardBreakdown {
  total: number;
  open: number;
  disqualified: number;
  qualified_propira: number;
  qualified_other: number;
  closed: number;
}

interface AssigneeOption {
  employee_id: string;
  name: string;
  role_name?: string | null;
  role_code?: string | null;
  is_active?: boolean;
}

interface RelatedPropertyItem {
  property_id: number;
  propertyid_no?: string | null;
  project_name?: string | null;
  location?: string | null;
  sublocality_address?: string | null;
  pincode?: string | null;
  noof_bhk?: number | null;
  area?: number | null;
  area_unit?: string | null;
  expected_price?: number | null;
  distance_km?: number | null;
  match_reasons?: string[] | null;
  looking_type?: number | null;
  looking_subcat_type?: number | null;
  location_lat?: string | null;
  location_long?: string | null;
}

const OPPORTUNITY_TABS: Array<{
  key: OpportunityTab;
  label: string;
  menuKey: string;
}> = [
  { key: 'new', label: 'New', menuKey: 'menu_new' },
  { key: 'today', label: 'Today', menuKey: 'menu_today' },
  { key: 'open', label: 'Open', menuKey: 'menu_open' },
  { key: 'missing', label: 'Missing', menuKey: 'menu_missing' },
  { key: 'in_progress', label: 'In-Progress', menuKey: 'menu_in_progress' },
  { key: 'closed', label: 'Closed', menuKey: 'menu_closed' },
  { key: 'all', label: 'All', menuKey: 'menu_all' },
];

const EMPTY_COUNTS: DashboardCounts = {
  new: 0,
  today: 0,
  open: 0,
  missing: 0,
  in_progress: 0,
  closed: 0,
  all: 0,
};

const EMPTY_BREAKDOWN: DashboardBreakdown = {
  total: 0,
  open: 0,
  disqualified: 0,
  qualified_propira: 0,
  qualified_other: 0,
  closed: 0,
};

const STATUS_META: Record<number, { label: string; tone: StatusTone }> = {
  1: { label: 'In Progress', tone: 'info' },
  2: { label: 'Disqualified', tone: 'danger' },
  4: { label: 'Deal Scheduled', tone: 'warning' },
  5: { label: 'Closed / Won', tone: 'success' },
};

const DISQUALIFIED_REASONS: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Inaccurate Data' },
  { id: 2, label: 'Not Interested' },
  { id: 3, label: 'Not Responding' },
  { id: 4, label: 'Call Me Later' },
  { id: 5, label: 'Disconnecting Call' },
  { id: 6, label: 'Rejected' },
  { id: 7, label: 'Other' },
];

const PROPERTY_TYPES: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Rent' },
  { id: 2, label: 'Buy / Sell' },
  { id: 3, label: 'PG' },
];

const PROPERTY_CATEGORIES: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Residential' },
  { id: 2, label: 'Commercial' },
  { id: 3, label: 'Agricultural' },
  { id: 4, label: 'Industrial' },
];

const PROPERTY_SUBCATEGORIES_BY_CATEGORY: Record<number, Array<{ id: number; label: string }>> = {
  1: [
    { id: 1, label: 'Flat / Apartment' },
    { id: 2, label: 'Independent House / Villa' },
    { id: 3, label: 'Residential Plot / Land' },
    { id: 4, label: 'Builder Floor' },
  ],
  2: [
    { id: 5, label: 'Commercial Office' },
    { id: 6, label: 'Commercial Retail Shop' },
    { id: 7, label: 'Commercial Plot' },
  ],
  3: [
    { id: 8, label: 'Agricultural Farmland' },
    { id: 9, label: 'Farmhouse Land' },
  ],
  4: [
    { id: 10, label: 'Industrial Factory / Shed' },
    { id: 11, label: 'Industrial Plot' },
  ],
};

const AREA_UNITS: string[] = ['Sq.Ft', 'Sq.Yd', 'Gaj', 'Sq.Meter', 'Acre', 'Bigha'];

const FURNISHING_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Any' },
  { value: 'Unfurnished', label: 'Unfurnished' },
  { value: 'Semi-Furnished', label: 'Semi-Furnished' },
  { value: 'Fully Furnished', label: 'Fully Furnished' },
];

const PROPERTY_AGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Any' },
  { value: 'New / Under Construction', label: 'New / Under Construction' },
  { value: '0-1 Year', label: '0-1 Year' },
  { value: '1-3 Years', label: '1-3 Years' },
  { value: '3-5 Years', label: '3-5 Years' },
  { value: '5-10 Years', label: '5-10 Years' },
  { value: '10+ Years', label: '10+ Years' },
];

const LOANABLE_OPTIONS: Array<{ value: 'YES' | 'NO' | 'MAYBE'; label: string }> = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
  { value: 'MAYBE', label: 'Maybe' },
];

const PRESET_CITIES: Array<{ label: string; locality_name: string }> = [
  { label: 'Alwar Bypass', locality_name: 'Alwar Bypass' },
  { label: 'Vaishali Nagar, Alwar', locality_name: 'Vaishali Nagar, Alwar' },
  { label: 'Tijara Road, Alwar', locality_name: 'Tijara Road, Alwar' },
  { label: 'Bhiwadi', locality_name: 'Bhiwadi' },
  { label: 'Neemrana', locality_name: 'Neemrana' },
  { label: 'Mansarovar, Jaipur', locality_name: 'Mansarovar, Jaipur' },
];

let locRowCounter = 0;
function createLocationRow(loc?: Partial<OpportunityLocation>): OpportunityLocationRow {
  locRowCounter += 1;
  const hasLat =
    loc?.latitude !== null &&
    loc?.latitude !== undefined &&
    Number.isFinite(Number(loc.latitude));
  const hasLng =
    loc?.longitude !== null &&
    loc?.longitude !== undefined &&
    Number.isFinite(Number(loc.longitude));
  const hasRadius =
    loc?.radius_km !== null &&
    loc?.radius_km !== undefined &&
    Number(loc.radius_km) > 0;
  return {
    id: `opp-loc-${locRowCounter}`,
    locality_name: loc?.locality_name ?? '',
    latText: hasLat ? String(loc!.latitude) : '',
    lngText: hasLng ? String(loc!.longitude) : '',
    radiusText: hasRadius ? String(loc!.radius_km) : '10',
  };
}

function createDefaultForm(): OpportunityFormState {
  return {
    contact_name: '',
    mobile: '',
    alternate_mobile: '',
    email: '',
    address: '',
    customer_type: 'END_USER',
    property_type: 2,
    looking_type: 1,
    looking_subcat_type: 1,
    budget_from: '',
    budget_to: '',
    area_from: '',
    area_to: '',
    area_unit: 'Sq.Ft',
    bhk: '',
    furnishing: '',
    property_age: '',
    loanable: 'MAYBE',
    remark: '',
    assign_franch_id: 0,
    assigned_to: '',
    followup_date: '',
    followup_time: '',
    locations: [],
  };
}

const FormSectionHeader: React.FC<{ label: string }> = ({ label }) => (
  <View style={styles.sectionHeaderRow}>
    <Text style={styles.sectionHeaderText}>{label}</Text>
    <View style={styles.sectionHeaderLine} />
  </View>
);

const RESCHEDULE_UPDATES = [
  'Interested',
  'Callback Requested',
  'Site Visit Planned',
  'Negotiating',
  'Not Reachable',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toTimeStr(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const day = pad2(d.getDate());
  const month = MONTH_SHORT_NAMES[d.getMonth()];
  const year = d.getFullYear();
  const hours24 = d.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const mins = pad2(d.getMinutes());
  return `${day} ${month} ${year}, ${pad2(hours12)}:${mins} ${period}`;
}

function getPropertyTypeLabel(pt?: number | null): string {
  if (pt === 1) return 'Rent';
  if (pt === 3) return 'PG';
  return 'Buy / Sell';
}

function getCategoryLabel(catId?: number | null): string {
  if (!catId) return '—';
  return PROPERTY_CATEGORIES.find((c) => c.id === catId)?.label || `Category #${catId}`;
}

function getSubcategoryLabel(catId?: number | null, subId?: number | null): string {
  if (!subId) return 'Any';
  const list = catId ? PROPERTY_SUBCATEGORIES_BY_CATEGORY[catId] || [] : [];
  return list.find((s) => s.id === subId)?.label || `Subcategory #${subId}`;
}

function getDisqualifiedReasonLabel(item?: OpportunityItem | null): string | null {
  if (!item) return null;
  if (item.disqualified_reason_label && item.disqualified_reason_label.trim()) {
    return item.disqualified_reason_label.trim();
  }
  if (item.disqualified_reason) {
    return DISQUALIFIED_REASONS.find((r) => r.id === item.disqualified_reason)?.label || null;
  }
  return null;
}

function getStatusMeta(code?: number | null, fallback?: string | null): { label: string; tone: StatusTone } {
  if (code && STATUS_META[code]) {
    return STATUS_META[code];
  }
  if (fallback) {
    return { label: fallback, tone: 'neutral' };
  }
  return { label: 'In Progress', tone: 'info' };
}

function formatBudgetRange(from?: number | null, to?: number | null): string {
  const f = typeof from === 'number' && Number.isFinite(from) && from > 0 ? from : 0;
  const t = typeof to === 'number' && Number.isFinite(to) && to > 0 ? to : 0;
  if (f <= 0 && t <= 0) return 'Budget Open';
  if (f > 0 && t > 0 && f !== t) {
    return `${formatInrPrice(f)} – ${formatInrPrice(t)}`;
  }
  return formatInrPrice(t || f);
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

export const OpportunitiesScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<OpportunitiesNavigationProp>();
  const route =
    typeof useRoute === 'function'
      ? useRoute<RouteProp<MainTabParamList, 'OpportunitiesTab'>>()
      : undefined;
  const deepLinkOpportunityId = route?.params?.opportunityId;
  const lastHandledDeepLinkIdRef = useRef<string | null>(null);
  const user = useAuthStore((s) => s.user);

  // Module & action permissions
  const canAccess = hasPermission(user, 'opportunities');
  const canCreate = hasPermission(user, 'opportunities', 'create');
  const canCallUser = hasPermission(user, 'opportunities', 'call_user');
  const canReschedule = hasPermission(user, 'opportunities', 'reschedule');
  const canEdit = hasPermission(user, 'opportunities', 'edit');
  const canTransfer = hasPermission(user, 'opportunities', 'transfer');
  const canDelete = hasPermission(user, 'opportunities', 'delete');
  const canViewLeads = hasPermission(user, 'leads');

  const visibleTabs = useMemo(() => {
    const filtered = OPPORTUNITY_TABS.filter((t) =>
      hasSubmenuAccess(user, 'opportunities', t.menuKey, ['view_all', 'view_assigned'])
    );
    return filtered.length > 0 ? filtered : [];
  }, [user]);

  const [activeTab, setActiveTab] = useState<OpportunityTab>(() => {
    return visibleTabs[0]?.key || 'new';
  });

  // Keep activeTab within permitted visibleTabs
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === activeTab)) {
      setActiveTab(visibleTabs[0].key);
    }
  }, [visibleTabs, activeTab]);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [counts, setCounts] = useState<DashboardCounts>(EMPTY_COUNTS);
  const [breakdown, setBreakdown] = useState<DashboardBreakdown>(EMPTY_BREAKDOWN);
  const [items, setItems] = useState<OpportunityItem[]>([]);
  const [total, setTotal] = useState(0);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [outlets, setOutlets] = useState<FranchiseOutletOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Selected opportunity for action sheets
  const [selectedOpp, setSelectedOpp] = useState<OpportunityItem | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);

  // Reschedule modal state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rsDate, setRsDate] = useState('');
  const [rsTime, setRsTime] = useState('');
  const [rsCurrentUpdate, setRsCurrentUpdate] = useState('');
  const [rsRemark, setRsRemark] = useState('');
  const [rsError, setRsError] = useState<string | null>(null);

  // Status / Deal update modal state
  const [statusOpen, setStatusOpen] = useState(false);
  const [stStatus, setStStatus] = useState<number>(1);
  const [stDisqReason, setStDisqReason] = useState<number>(2);
  const [stDealDate, setStDealDate] = useState('');
  const [stRegistryDate, setStRegistryDate] = useState('');
  const [stIsPropira, setStIsPropira] = useState(false);
  const [stMatchedPropId, setStMatchedPropId] = useState('');
  const [stDealAddress, setStDealAddress] = useState('');
  const [stRemark, setStRemark] = useState('');
  const [stError, setStError] = useState<string | null>(null);

  // Transfer modal state
  const [transferOpen, setTransferOpen] = useState(false);
  const [trEmployeeId, setTrEmployeeId] = useState('');
  const [trRemark, setTrRemark] = useState('');
  const [trError, setTrError] = useState<string | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingOpp, setEditingOpp] = useState<OpportunityItem | null>(null);
  const [form, setForm] = useState<OpportunityFormState>(() => createDefaultForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [hydratingDetail, setHydratingDetail] = useState(false);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);

  // Locality autocomplete state inside Create / Edit modal
  const [activeLocRowId, setActiveLocRowId] = useState<string | null>(null);
  const [locSearchQuery, setLocSearchQuery] = useState('');
  const [locSuggestions, setLocSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [resolvingLocRowId, setResolvingLocRowId] = useState<string | null>(null);

  // Related properties modal state
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedItems, setRelatedItems] = useState<RelatedPropertyItem[]>([]);
  const [relatedError, setRelatedError] = useState<string | null>(null);

  // 360° Opportunity Detail modal state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailOpp, setDetailOpp] = useState<OpportunityItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRefreshing, setDetailRefreshing] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailHistoryOpen, setDetailHistoryOpen] = useState(true);

  // Refs to prevent duplicate mount fetches, stale responses, and iOS modal races
  const hasLoadedListRef = useRef(false);
  const dashboardLoadedRef = useRef(false);
  const assigneesLoadedRef = useRef(false);
  const outletsLoadedRef = useRef(false);
  const isFirstFocusRef = useRef(true);
  const listRequestIdRef = useRef(0);
  const detailModalReqIdRef = useRef(0);
  const detailOppIdRef = useRef<number | null>(null);
  const returnToDetailRef = useRef(false);
  const detailScrollRef = useRef<ScrollView | null>(null);
  const detailHistoryYRef = useRef<number>(0);
  const detailHydrateSeqRef = useRef(0);
  const locAutocompleteSeqRef = useRef(0);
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

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchDashboard = useCallback(async () => {
    if (!canAccess) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.OPPORTUNITIES.DASHBOARD);
      const data = res.data || {};
      if (data.counts && typeof data.counts === 'object') {
        setCounts({
          new: Number(data.counts.new) || 0,
          today: Number(data.counts.today) || 0,
          open: Number(data.counts.open) || 0,
          missing: Number(data.counts.missing) || 0,
          in_progress: Number(data.counts.in_progress) || 0,
          closed: Number(data.counts.closed) || 0,
          all: Number(data.counts.all) || 0,
        });
      }
      if (data.chart_breakdown && typeof data.chart_breakdown === 'object') {
        setBreakdown({
          total: Number(data.chart_breakdown.total) || 0,
          open: Number(data.chart_breakdown.open) || 0,
          disqualified: Number(data.chart_breakdown.disqualified) || 0,
          qualified_propira: Number(data.chart_breakdown.qualified_propira) || 0,
          qualified_other: Number(data.chart_breakdown.qualified_other) || 0,
          closed: Number(data.chart_breakdown.closed) || 0,
        });
      }
      dashboardLoadedRef.current = true;
    } catch {
      // Non-fatal; list error banner handles connectivity issues
    }
  }, [canAccess]);

  const fetchAssignees = useCallback(async () => {
    if (!canAccess || (!canTransfer && !canCreate && !canEdit)) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.LEADS.ASSIGNEES);
      const list = safeList<AssigneeOption>(res.data);
      setAssignees(list.filter((a) => a && a.employee_id));
      assigneesLoadedRef.current = true;
    } catch {
      // Non-fatal
    }
  }, [canAccess, canTransfer, canCreate, canEdit]);

  const fetchOutlets = useCallback(async () => {
    if (!canAccess || (!canCreate && !canEdit)) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.OUTLETS);
      const list = safeList<FranchiseOutletOption>(res.data, ['outlets', 'items', 'data']);
      setOutlets(list.filter((o) => o && typeof o.id === 'number'));
      outletsLoadedRef.current = true;
    } catch {
      // Non-fatal
    }
  }, [canAccess, canCreate, canEdit]);

  const fetchList = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccess || visibleTabs.length === 0) {
        setLoading(false);
        return;
      }

      const reqId = ++listRequestIdRef.current;
      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedListRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string | number> = {
          tab: activeTab,
          limit: 100,
          offset: 0,
        };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }

        const res = await apiClient.get(ADMIN_ENDPOINTS.OPPORTUNITIES.LIST, { params });
        if (reqId !== listRequestIdRef.current) return;

        const fetched = safeList<OpportunityItem>(res.data, ['items', 'opportunities', 'data']);
        setItems(fetched);
        setTotal(typeof res.data?.total === 'number' ? res.data.total : fetched.length);
        hasLoadedListRef.current = true;
      } catch (err) {
        if (reqId !== listRequestIdRef.current) return;
        setError(extractApiError(err, 'Unable to load opportunities. Pull down to retry.'));
      } finally {
        if (reqId === listRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canAccess, visibleTabs.length, activeTab, debouncedSearch]
  );

  // Mount-once fetch for dashboard & assignees
  useEffect(() => {
    if (!canAccess) {
      setLoading(false);
      return;
    }
    if (!dashboardLoadedRef.current) {
      fetchDashboard();
    }
    if (!assigneesLoadedRef.current) {
      fetchAssignees();
    }
    if (!outletsLoadedRef.current) {
      fetchOutlets();
    }
  }, [canAccess, fetchDashboard, fetchAssignees, fetchOutlets]);

  // Fetch opportunities when tab or search changes
  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const fetchDashboardRef = useRef(fetchDashboard);
  const fetchListRef = useRef(fetchList);
  fetchDashboardRef.current = fetchDashboard;
  fetchListRef.current = fetchList;

  // Quietly refresh on subsequent screen focus without duplicate mount/filter fetches
  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      fetchDashboardRef.current();
      fetchListRef.current({ silent: true });
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchDashboard();
    fetchList({ isRefresh: true });
  }, [fetchDashboard, fetchList]);

  const fetchOpportunityDetail = useCallback(
    async (
      oppId: number,
      baseItem?: OpportunityItem | null,
      opts?: { silent?: boolean; isRefresh?: boolean }
    ) => {
      if (!canAccess || !oppId) return;
      const reqId = ++detailModalReqIdRef.current;

      if (opts?.isRefresh) {
        setDetailRefreshing(true);
      } else if (!opts?.silent) {
        setDetailLoading(true);
      }
      setDetailError(null);

      try {
        const detailEndpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.DETAIL.replace(
          ':id',
          String(oppId)
        );
        const res = await apiClient.get(detailEndpoint);
        if (reqId !== detailModalReqIdRef.current) return;
        if (detailOppIdRef.current !== oppId) return;

        const detail = (res.data?.opportunity ?? res.data) as OpportunityItem | undefined;
        if (detail && typeof detail === 'object') {
          setDetailOpp((prev) => {
            const base =
              (prev && prev.opportunity_id === oppId ? prev : baseItem) ||
              ({ opportunity_id: oppId } as OpportunityItem);
            return { ...base, ...detail };
          });
          setSelectedOpp((prev) =>
            prev && prev.opportunity_id === oppId ? { ...prev, ...detail } : prev
          );
        }
      } catch (err) {
        if (reqId !== detailModalReqIdRef.current) return;
        if (!opts?.silent) {
          setDetailError(
            extractApiError(err, 'Could not load complete 360° dossier details.')
          );
        }
      } finally {
        if (reqId === detailModalReqIdRef.current) {
          setDetailLoading(false);
          setDetailRefreshing(false);
        }
      }
    },
    [canAccess]
  );

  const openDetailModal = useCallback(
    (item: OpportunityItem) => {
      returnToDetailRef.current = false;
      detailOppIdRef.current = item.opportunity_id;
      setDetailOpp(item);
      setDetailError(null);
      setDetailHistoryOpen(true);
      setDetailOpen(true);
      fetchOpportunityDetail(item.opportunity_id, item);
    },
    [fetchOpportunityDetail]
  );

  // Auto-open 360° Opportunity Detail Dossier when deep-linked with route.params?.opportunityId
  useEffect(() => {
    if (
      deepLinkOpportunityId === undefined ||
      deepLinkOpportunityId === null ||
      String(deepLinkOpportunityId).trim() === ''
    ) {
      lastHandledDeepLinkIdRef.current = null;
      return;
    }
    if (!canAccess) return;

    const rawKey = String(deepLinkOpportunityId).trim();
    if (lastHandledDeepLinkIdRef.current === rawKey) {
      return;
    }

    const clearRouteOpportunityParam = () => {
      if (typeof navigation?.setParams === 'function') {
        navigation.setParams({ opportunityId: undefined } as any);
      }
    };

    const parsedNumericId = /^\d+$/.test(rawKey) ? Number(rawKey) : NaN;
    if (Number.isSafeInteger(parsedNumericId) && parsedNumericId > 0) {
      lastHandledDeepLinkIdRef.current = rawKey;
      const existing =
        items.find((it) => it.opportunity_id === parsedNumericId) ||
        ({ opportunity_id: parsedNumericId } as OpportunityItem);
      openDetailModal(existing);
      clearRouteOpportunityParam();
      return;
    }

    const matchedByCode = items.find(
      (it) =>
        it.opportunity_code &&
        it.opportunity_code.toUpperCase() === rawKey.toUpperCase()
    );
    if (matchedByCode) {
      lastHandledDeepLinkIdRef.current = rawKey;
      openDetailModal(matchedByCode);
      clearRouteOpportunityParam();
    } else if (hasLoadedListRef.current) {
      lastHandledDeepLinkIdRef.current = rawKey;
      clearRouteOpportunityParam();
      apiClient
        .get(ADMIN_ENDPOINTS.OPPORTUNITIES.LIST, {
          params: { tab: 'all', search: rawKey, limit: 10, offset: 0 },
        })
        .then((res) => {
          const foundList = safeList<OpportunityItem>(res.data, [
            'items',
            'opportunities',
            'data',
          ]);
          const exact =
            foundList.find(
              (it) =>
                String(it.opportunity_code || '').toUpperCase() ===
                rawKey.toUpperCase()
            ) || foundList[0];
          if (exact && exact.opportunity_id) {
            openDetailModal(exact);
          }
        })
        .catch(() => {
          // Non-fatal fallback
        });
    }
  }, [deepLinkOpportunityId, canAccess, items, navigation, openDetailModal]);

  const closeDetailModal = useCallback(() => {
    detailModalReqIdRef.current += 1;
    returnToDetailRef.current = false;
    detailOppIdRef.current = null;
    setDetailLoading(false);
    setDetailRefreshing(false);
    setDetailError(null);
    setDetailOpen(false);
    setDetailOpp(null);
  }, []);

  const maybeReopenDetailModal = useCallback(() => {
    if (returnToDetailRef.current && detailOppIdRef.current) {
      returnToDetailRef.current = false;
      scheduleAfterSheetClose(() => {
        if (detailOppIdRef.current) {
          setDetailOpen(true);
        }
      });
    }
  }, [scheduleAfterSheetClose]);

  const launchSubSheetFromDetail = useCallback(
    (launcher: (opp: OpportunityItem) => void) => {
      if (!detailOpp) return;
      const target = detailOpp;
      returnToDetailRef.current = true;
      setDetailOpen(false);
      scheduleAfterSheetClose(() => {
        launcher(target);
      });
    },
    [detailOpp, scheduleAfterSheetClose]
  );

  const refreshPipeline = useCallback(
    async (mutatedOppId?: number) => {
      const activeDetailId = detailOppIdRef.current;
      const tasks: Promise<unknown>[] = [
        fetchDashboard(),
        fetchList({ silent: true }),
      ];
      if (
        activeDetailId &&
        (mutatedOppId === undefined || mutatedOppId === activeDetailId)
      ) {
        tasks.push(fetchOpportunityDetail(activeDetailId, null, { silent: true }));
      }
      await Promise.all(tasks);
    },
    [fetchDashboard, fetchList, fetchOpportunityDetail]
  );

  const timelineEntries = useMemo<OpportunityTimelineEntry[]>(() => {
    if (!detailOpp) return [];
    const list: OpportunityTimelineEntry[] = [];

    const activities = Array.isArray(detailOpp.activities) ? detailOpp.activities : [];
    for (const a of activities) {
      if (!a) continue;
      list.push({
        id: `act-${a.id}`,
        kind: 'activity',
        title: (a.action_type || 'ACTIVITY').replace(/_/g, ' '),
        note: a.note ?? null,
        actor: a.performed_by_name || a.performed_by || null,
        created_at: a.created_at ?? null,
      });
    }

    const reschedules = Array.isArray(detailOpp.reschedules) ? detailOpp.reschedules : [];
    for (const r of reschedules) {
      if (!r) continue;
      let extra: string | undefined;
      if (r.new_followup_datetime) {
        extra = r.old_followup_datetime
          ? `Follow-up: ${formatDateTime(r.old_followup_datetime)} → ${formatDateTime(r.new_followup_datetime)}`
          : `Next: ${formatDateTime(r.new_followup_datetime)}`;
      }
      list.push({
        id: `rs-${r.id}`,
        kind: 'reschedule',
        title: `Rescheduled${r.current_update ? ` • ${r.current_update}` : ''}`,
        note: r.remark ?? null,
        actor: r.rescheduled_by_name || r.rescheduled_by || null,
        created_at: r.created_at ?? null,
        extra,
      });
    }

    return list.sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      const safeA = Number.isNaN(ta) ? 0 : ta;
      const safeB = Number.isNaN(tb) ? 0 : tb;
      return safeB - safeA;
    });
  }, [detailOpp]);

  const tabChips = useMemo<FilterChipItem<OpportunityTab>[]>(() => {
    return visibleTabs.map((t) => ({
      key: t.key,
      label: t.label,
      count: counts[t.key] ?? 0,
    }));
  }, [visibleTabs, counts]);

  const isTabAllowed = useCallback(
    (tabKey: OpportunityTab) => visibleTabs.some((t) => t.key === tabKey),
    [visibleTabs]
  );

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleCallPress = useCallback(
    async (item: OpportunityItem) => {
      if (!canCallUser) return;
      const telUrl = buildTelUrl(item.mobile);
      if (!telUrl) {
        Alert.alert(
          'No Phone Number',
          'This opportunity does not have a valid phone number.'
        );
        return;
      }

      try {
        await Linking.openURL(telUrl);
      } catch {
        Alert.alert('Cannot Open Dialer', `Please dial ${item.mobile || ''} manually.`);
      }

      try {
        const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.CALL_LOG.replace(
          ':id',
          String(item.opportunity_id)
        );
        await apiClient.post(endpoint, {
          remark: 'Outbound call initiated from Mobile CRM',
        });
        refreshPipeline(item.opportunity_id);
      } catch {
        // Non-blocking if dialer succeeded
      }
    },
    [canCallUser, refreshPipeline]
  );

  const handleDialNumber = useCallback(
    async (rawPhone?: string | null, oppForLog?: OpportunityItem | null) => {
      const telUrl = buildTelUrl(rawPhone);
      if (!telUrl) return;

      if (oppForLog && canCallUser && rawPhone === oppForLog.mobile) {
        await handleCallPress(oppForLog);
        return;
      }

      try {
        await Linking.openURL(telUrl);
      } catch {
        Alert.alert('Cannot Open Dialer', `Please dial ${rawPhone || ''} manually.`);
      }

      if (oppForLog && canCallUser) {
        try {
          const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.CALL_LOG.replace(
            ':id',
            String(oppForLog.opportunity_id)
          );
          await apiClient.post(endpoint, {
            remark: `Outbound call initiated to ${rawPhone} from Mobile CRM`,
          });
          refreshPipeline(oppForLog.opportunity_id);
        } catch {
          // Non-blocking
        }
      }
    },
    [canCallUser, handleCallPress, refreshPipeline]
  );

  const handleOpenLocalityMap = useCallback(async (loc: OpportunityLocation) => {
    if (
      loc.latitude === null ||
      loc.latitude === undefined ||
      loc.longitude === null ||
      loc.longitude === undefined
    ) {
      return;
    }
    const lat = Number(loc.latitude);
    const lng = Number(loc.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const url = `https://www.google.com/maps?q=${lat},${lng}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot Open Maps', 'Google Maps could not be opened on this device.');
    }
  }, []);

  const handleNavigateSourceLead = useCallback(
    (leadId: string) => {
      if (!canViewLeads || !leadId) return;
      closeDetailModal();
      scheduleAfterSheetClose(() => {
        navigation.navigate('LeadDetail', { leadId });
      });
    },
    [canViewLeads, closeDetailModal, scheduleAfterSheetClose, navigation]
  );

  const handleWhatsAppPress = useCallback(async (item: OpportunityItem) => {
    const code = item.opportunity_code || `OPP-${item.opportunity_id}`;
    const greeting = `Hi ${item.contact_name || 'there'}, reaching out from Propira regarding your requirement (${code}).`;
    const url = buildWhatsAppUrl(item.mobile, greeting);
    if (!url) {
      Alert.alert('No Phone Number', 'This opportunity does not have a valid WhatsApp number.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
    }
  }, []);

  const openRescheduleSheet = useCallback((item: OpportunityItem) => {
    const target = new Date(Date.now() + 60 * 60 * 1000);
    setSelectedOpp(item);
    setRsDate(toDateStr(target));
    setRsTime(toTimeStr(target));
    setRsCurrentUpdate(item.current_update || '');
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
    if (!selectedOpp || !canReschedule) return;
    setRsError(null);

    if (!rsDate.trim() || !rsTime.trim()) {
      setRsError('Enter both follow-up date (YYYY-MM-DD) and time (HH:MM).');
      return;
    }

    const parsed = new Date(`${rsDate.trim()}T${rsTime.trim()}:00`);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      setRsError('Follow-up date & time must be in the future.');
      return;
    }

    if (!rsRemark.trim()) {
      setRsError('Remark is mandatory when rescheduling.');
      return;
    }

    setSubmitting(true);
    try {
      const mutatedId = selectedOpp.opportunity_id;
      const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.RESCHEDULE.replace(
        ':id',
        String(mutatedId)
      );
      await apiClient.post(endpoint, {
        followup_datetime: parsed.toISOString(),
        current_update: rsCurrentUpdate.trim() || null,
        remark: rsRemark.trim(),
      });
      setRescheduleOpen(false);
      await refreshPipeline(mutatedId);
      maybeReopenDetailModal();
    } catch (err) {
      setRsError(extractApiError(err, 'Failed to reschedule follow-up.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedOpp,
    canReschedule,
    rsDate,
    rsTime,
    rsCurrentUpdate,
    rsRemark,
    refreshPipeline,
    maybeReopenDetailModal,
  ]);

  const openStatusSheet = useCallback(
    (item: OpportunityItem, opts?: { initialStatus?: number; prefillProp?: RelatedPropertyItem }) => {
      const now = new Date();
      const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      setSelectedOpp(item);
      setStError(null);

      if (opts?.prefillProp) {
        const prop = opts.prefillProp;
        setStStatus(4);
        setStIsPropira(true);
        setStMatchedPropId(String(prop.property_id));
        setStDealAddress(
          [prop.project_name, prop.sublocality_address, prop.location, prop.pincode]
            .filter(Boolean)
            .join(', ')
        );
        setStDealDate(toDateStr(now));
        setStRegistryDate(toDateStr(nextWeek));
        setStRemark(
          `Selected Propira property ${prop.propertyid_no || `#${prop.property_id}`} for deal`
        );
      } else {
        const defaultStatus =
          opts?.initialStatus ??
          (item.lead_status === 4 ? 5 : item.lead_status || 1);
        setStStatus(defaultStatus);
        setStDisqReason(item.disqualified_reason || 2);
        setStIsPropira(Boolean(item.is_propira_property));
        setStMatchedPropId(item.matched_property_id ? String(item.matched_property_id) : '');
        setStDealAddress(item.deal_property_address || '');
        setStDealDate(item.deal_date ? item.deal_date.slice(0, 10) : toDateStr(now));
        setStRegistryDate(item.registry_date ? item.registry_date.slice(0, 10) : toDateStr(nextWeek));
        setStRemark('');
      }
      setStatusOpen(true);
    },
    []
  );

  const handleSubmitStatus = useCallback(async () => {
    if (!selectedOpp) return;
    if (stStatus === 2 && !canEdit && !canDelete) return;
    if (stStatus !== 2 && !canEdit) return;

    setStError(null);
    const payload: Record<string, unknown> = {
      lead_status: stStatus,
      remark: stRemark.trim() || null,
    };

    if (stStatus === 2) {
      payload.disqualified_reason = stDisqReason;
    } else if (stStatus === 4) {
      if (!stDealDate.trim() || !stRegistryDate.trim()) {
        setStError('Deal Date and Registry Date (YYYY-MM-DD) are required.');
        return;
      }
      const dealDt = new Date(`${stDealDate.trim()}T10:00:00`);
      const regDt = new Date(`${stRegistryDate.trim()}T10:00:00`);
      if (Number.isNaN(dealDt.getTime()) || Number.isNaN(regDt.getTime())) {
        setStError('Use valid YYYY-MM-DD dates for Deal and Registry Date.');
        return;
      }
      if (selectedOpp.property_type === 2 && regDt.getTime() <= Date.now()) {
        setStError('Registry Date must be in the future for Buy / Sell deals.');
        return;
      }
      const parsedPropId = parseInt(stMatchedPropId.replace(/\D/g, ''), 10);
      payload.deal_date = dealDt.toISOString();
      payload.registry_date = regDt.toISOString();
      payload.is_propira_property = stIsPropira;
      payload.matched_property_id =
        stIsPropira && Number.isFinite(parsedPropId) && parsedPropId > 0 ? parsedPropId : null;
      payload.deal_property_category = selectedOpp.looking_type || 1;
      payload.deal_property_subcategory = selectedOpp.looking_subcat_type || null;
      payload.deal_property_address = stDealAddress.trim() || null;
    }

    setSubmitting(true);
    try {
      const mutatedId = selectedOpp.opportunity_id;
      const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.STATUS.replace(
        ':id',
        String(mutatedId)
      );
      await apiClient.post(endpoint, payload);
      setStatusOpen(false);
      await refreshPipeline(mutatedId);
      maybeReopenDetailModal();
    } catch (err) {
      setStError(extractApiError(err, 'Failed to update opportunity status.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedOpp,
    stStatus,
    canEdit,
    canDelete,
    stRemark,
    stDisqReason,
    stDealDate,
    stRegistryDate,
    stIsPropira,
    stMatchedPropId,
    stDealAddress,
    refreshPipeline,
    maybeReopenDetailModal,
  ]);

  const openTransferSheet = useCallback(
    (item: OpportunityItem) => {
      if (!assigneesLoadedRef.current) {
        fetchAssignees();
      }
      setSelectedOpp(item);
      setTrEmployeeId(item.assigned_to || '');
      setTrRemark('');
      setTrError(null);
      setTransferOpen(true);
    },
    [fetchAssignees]
  );

  const handleSubmitTransfer = useCallback(async () => {
    if (!selectedOpp || !canTransfer) return;
    setTrError(null);

    if (!trEmployeeId) {
      setTrError('Please select a staff member to transfer this opportunity.');
      return;
    }

    setSubmitting(true);
    try {
      const mutatedId = selectedOpp.opportunity_id;
      const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.TRANSFER.replace(
        ':id',
        String(mutatedId)
      );
      await apiClient.post(endpoint, {
        assigned_to: trEmployeeId,
        assign_franch_id: selectedOpp.assign_franch_id ?? 0,
        remark: trRemark.trim() || null,
      });
      setTransferOpen(false);
      await refreshPipeline(mutatedId);
      maybeReopenDetailModal();
    } catch (err) {
      setTrError(extractApiError(err, 'Failed to transfer opportunity.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedOpp,
    canTransfer,
    trEmployeeId,
    trRemark,
    refreshPipeline,
    maybeReopenDetailModal,
  ]);

  const handleReopen = useCallback(
    (item: OpportunityItem) => {
      if (!canEdit) return;
      Alert.alert(
        'Reopen Opportunity',
        `Move ${item.opportunity_code || item.contact_name || 'this opportunity'} back to In Progress?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reopen',
            onPress: async () => {
              try {
                const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.REOPEN.replace(
                  ':id',
                  String(item.opportunity_id)
                );
                await apiClient.post(endpoint, {
                  remark: 'Reopened from Mobile CRM',
                });
                await refreshPipeline(item.opportunity_id);
              } catch (err) {
                Alert.alert('Reopen Failed', extractApiError(err, 'Unable to reopen opportunity.'));
              }
            },
          },
        ]
      );
    },
    [canEdit, refreshPipeline]
  );

  const setFormField = useCallback(
    <K extends keyof OpportunityFormState>(key: K, val: OpportunityFormState[K]) => {
      setForm((prev) => ({ ...prev, [key]: val }));
    },
    []
  );

  const handleFormLookingTypeChange = useCallback((lt: number) => {
    const firstSubcat = PROPERTY_SUBCATEGORIES_BY_CATEGORY[lt]?.[0]?.id ?? 0;
    setForm((prev) => ({
      ...prev,
      looking_type: lt,
      looking_subcat_type: firstSubcat,
    }));
  }, []);

  const hydrateFormFromOpportunity = useCallback((data: OpportunityItem) => {
    const fdt = data.followup_datetime ? new Date(data.followup_datetime) : null;
    const validFdt = fdt && !Number.isNaN(fdt.getTime()) ? fdt : null;
    const lt = data.looking_type ?? 1;
    const subcat =
      typeof data.looking_subcat_type === 'number'
        ? data.looking_subcat_type
        : PROPERTY_SUBCATEGORIES_BY_CATEGORY[lt]?.[0]?.id ?? 1;
    const rawLoanable = String(data.loanable || '').toUpperCase();
    const normLoanable: 'YES' | 'NO' | 'MAYBE' =
      rawLoanable === 'YES' || rawLoanable === 'NO' || rawLoanable === 'MAYBE'
        ? rawLoanable
        : 'MAYBE';

    setForm({
      contact_name: data.contact_name ?? '',
      mobile: data.mobile ?? '',
      alternate_mobile: data.alternate_mobile ?? '',
      email: data.email ?? '',
      address: data.address ?? '',
      customer_type:
        String(data.customer_type || '').toUpperCase() === 'INVESTOR' ? 'INVESTOR' : 'END_USER',
      property_type: data.property_type ?? 2,
      looking_type: lt,
      looking_subcat_type: subcat,
      budget_from: data.budget_from ? String(data.budget_from) : '',
      budget_to: data.budget_to ? String(data.budget_to) : '',
      area_from: data.area_from ? String(data.area_from) : '',
      area_to: data.area_to ? String(data.area_to) : '',
      area_unit: data.area_unit || 'Sq.Ft',
      bhk: data.bhk ? String(data.bhk) : '',
      furnishing: data.furnishing ?? '',
      property_age: data.property_age ?? '',
      loanable: normLoanable,
      remark: data.remark ?? '',
      assign_franch_id: data.assign_franch_id ?? 0,
      assigned_to: data.assigned_to ?? '',
      followup_date: validFdt ? toDateStr(validFdt) : '',
      followup_time: validFdt ? toTimeStr(validFdt) : '',
      locations: Array.isArray(data.locations)
        ? data.locations.map((loc) => createLocationRow(loc))
        : [],
    });
  }, []);

  const closeFormSheet = useCallback(() => {
    if (submitting) return;
    detailHydrateSeqRef.current += 1;
    locAutocompleteSeqRef.current += 1;
    setHydratingDetail(false);
    setActiveLocRowId(null);
    setLocSearchQuery('');
    setLocSuggestions([]);
    setResolvingLocRowId(null);
    setFormError(null);
    setFormOpen(false);
    maybeReopenDetailModal();
  }, [submitting, maybeReopenDetailModal]);

  const openFormSheet = useCallback(
    (opp?: OpportunityItem | null) => {
      detailHydrateSeqRef.current += 1;
      const hydrateSeq = detailHydrateSeqRef.current;
      locAutocompleteSeqRef.current += 1;

      setFormError(null);
      setActiveLocRowId(null);
      setLocSearchQuery('');
      setLocSuggestions([]);
      setResolvingLocRowId(null);

      // Refresh dropdowns when opening modal
      const dropdownPromises: Promise<unknown>[] = [];
      if (!assigneesLoadedRef.current) {
        dropdownPromises.push(fetchAssignees());
      }
      if (!outletsLoadedRef.current) {
        dropdownPromises.push(fetchOutlets());
      }
      if (dropdownPromises.length > 0) {
        setLoadingDropdowns(true);
        Promise.allSettled(dropdownPromises).finally(() => {
          setLoadingDropdowns(false);
        });
      }

      if (opp) {
        setEditingOpp(opp);
        hydrateFormFromOpportunity(opp);
        setFormOpen(true);

        // Hydrate full detail-only fields (alternate_mobile, address, furnishing, property_age, loanable, remark, assign_franch_id, locations)
        setHydratingDetail(true);
        const detailEndpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.DETAIL.replace(
          ':id',
          String(opp.opportunity_id)
        );
        apiClient
          .get(detailEndpoint)
          .then((res) => {
            if (hydrateSeq !== detailHydrateSeqRef.current) return;
            const detail = (res.data?.opportunity ?? res.data) as OpportunityItem | undefined;
            if (detail && typeof detail === 'object') {
              const merged: OpportunityItem = { ...opp, ...detail };
              setEditingOpp(merged);
              hydrateFormFromOpportunity(merged);
            }
          })
          .catch(() => {
            // Non-fatal: summary prefill remains active
          })
          .finally(() => {
            if (hydrateSeq === detailHydrateSeqRef.current) {
              setHydratingDetail(false);
            }
          });
      } else {
        setHydratingDetail(false);
        setEditingOpp(null);
        setForm(createDefaultForm());
        setFormOpen(true);
      }
    },
    [fetchAssignees, fetchOutlets, hydrateFormFromOpportunity]
  );

  // Debounced Google Maps Places Autocomplete for active locality row
  useEffect(() => {
    const q = locSearchQuery.trim();
    if (!formOpen || !activeLocRowId || q.length < 2) {
      setLocSuggestions([]);
      return;
    }
    const seq = ++locAutocompleteSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.GEOCODE_AUTOCOMPLETE, {
          params: { q },
        });
        if (seq !== locAutocompleteSeqRef.current) return;
        const list = Array.isArray(res.data?.suggestions)
          ? (res.data.suggestions as GeocodeSuggestion[])
          : [];
        setLocSuggestions(list);
      } catch {
        if (seq === locAutocompleteSeqRef.current) {
          setLocSuggestions([]);
        }
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [formOpen, activeLocRowId, locSearchQuery]);

  const handleAddLocationRow = useCallback(() => {
    if (submitting) return;
    setForm((prev) => ({
      ...prev,
      locations: [...prev.locations, createLocationRow()],
    }));
  }, [submitting]);

  const handleRemoveLocationRow = useCallback(
    (rowId: string) => {
      if (submitting) return;
      if (activeLocRowId === rowId) {
        locAutocompleteSeqRef.current += 1;
        setActiveLocRowId(null);
        setLocSearchQuery('');
        setLocSuggestions([]);
      }
      setForm((prev) => ({
        ...prev,
        locations: prev.locations.filter((r) => r.id !== rowId),
      }));
    },
    [submitting, activeLocRowId]
  );

  const handleUpdateLocationRow = useCallback(
    (
      rowId: string,
      field: 'locality_name' | 'latText' | 'lngText' | 'radiusText',
      rawValue: string
    ) => {
      if (submitting) return;
      setForm((prev) => ({
        ...prev,
        locations: prev.locations.map((r) =>
          r.id === rowId ? { ...r, [field]: rawValue } : r
        ),
      }));
      if (field === 'locality_name') {
        setActiveLocRowId(rowId);
        setLocSearchQuery(rawValue);
      }
    },
    [submitting]
  );

  const handleAddPresetLocality = useCallback(
    (preset: { locality_name: string }) => {
      if (submitting) return;
      setForm((prev) => {
        if (prev.locations.some((v) => v.locality_name.trim() === preset.locality_name)) {
          return prev;
        }
        return {
          ...prev,
          locations: [
            ...prev.locations,
            createLocationRow({
              locality_name: preset.locality_name,
              latitude: null,
              longitude: null,
              radius_km: 10,
            }),
          ],
        };
      });
    },
    [submitting]
  );

  const handleSelectLocalitySuggestion = useCallback(
    async (rowId: string, sugg: GeocodeSuggestion) => {
      locAutocompleteSeqRef.current += 1;
      setActiveLocRowId(null);
      setLocSearchQuery('');
      setLocSuggestions([]);

      const cleanDesc = (sugg.description || sugg.main_text || '').trim().slice(0, 255);
      const directLat =
        sugg.lat !== undefined && sugg.lat !== null && String(sugg.lat).trim() !== ''
          ? Number(sugg.lat)
          : NaN;
      const directLng =
        sugg.lng !== undefined && sugg.lng !== null && String(sugg.lng).trim() !== ''
          ? Number(sugg.lng)
          : NaN;

      setForm((prev) => ({
        ...prev,
        locations: prev.locations.map((r) =>
          r.id === rowId
            ? {
                ...r,
                locality_name: cleanDesc || r.locality_name,
                latText: Number.isFinite(directLat) ? directLat.toFixed(6) : r.latText,
                lngText: Number.isFinite(directLng) ? directLng.toFixed(6) : r.lngText,
              }
            : r
        ),
      }));

      if (sugg.place_id || (!Number.isFinite(directLat) && cleanDesc)) {
        setResolvingLocRowId(rowId);
        try {
          const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.GEOCODE_RESOLVE, {
            params: sugg.place_id
              ? { place_id: sugg.place_id, address: cleanDesc }
              : { address: cleanDesc },
          });
          const data = res.data || {};
          const resolvedLat =
            data.lat !== undefined && data.lat !== null && String(data.lat).trim() !== ''
              ? Number(data.lat)
              : NaN;
          const resolvedLng =
            data.lng !== undefined && data.lng !== null && String(data.lng).trim() !== ''
              ? Number(data.lng)
              : NaN;
          const resolvedName = (
            cleanDesc ||
            (typeof data.formatted_address === 'string' ? data.formatted_address.trim() : '')
          ).slice(0, 255);

          setForm((prev) => ({
            ...prev,
            locations: prev.locations.map((r) =>
              r.id === rowId
                ? {
                    ...r,
                    locality_name: resolvedName || r.locality_name,
                    latText: Number.isFinite(resolvedLat)
                      ? resolvedLat.toFixed(6)
                      : r.latText,
                    lngText: Number.isFinite(resolvedLng)
                      ? resolvedLng.toFixed(6)
                      : r.lngText,
                  }
                : r
            ),
          }));
        } catch {
          // Non-fatal: locality name from suggestion is already populated
        } finally {
          setResolvingLocRowId((curr) => (curr === rowId ? null : curr));
        }
      }
    },
    []
  );

  const applyFormFollowupPreset = useCallback((preset: '2h' | 'tom_10' | '3d') => {
    const d = new Date();
    if (preset === '2h') {
      d.setTime(d.getTime() + 2 * 60 * 60 * 1000);
    } else if (preset === 'tom_10') {
      d.setDate(d.getDate() + 1);
      d.setHours(10, 0, 0, 0);
    } else {
      d.setDate(d.getDate() + 3);
      d.setHours(10, 0, 0, 0);
    }
    setForm((prev) => ({
      ...prev,
      followup_date: toDateStr(d),
      followup_time: toTimeStr(d),
    }));
  }, []);

  const buildPayload = useCallback(
    (isEdit: boolean): Record<string, unknown> => {
      const followup_datetime =
        form.followup_date.trim() && form.followup_time.trim()
          ? new Date(`${form.followup_date.trim()}T${form.followup_time.trim()}:00`).toISOString()
          : null;

      const locations: OpportunityLocationInput[] = form.locations
        .filter((l) => l.locality_name.trim() !== '')
        .map((l) => {
          const parsedLat = l.latText.trim() === '' ? NaN : parseFloat(l.latText.trim());
          const parsedLng = l.lngText.trim() === '' ? NaN : parseFloat(l.lngText.trim());
          const parsedRadius = parseInt(l.radiusText.trim(), 10);
          return {
            locality_name: l.locality_name.trim().slice(0, 255),
            latitude: Number.isFinite(parsedLat) ? parsedLat : null,
            longitude: Number.isFinite(parsedLng) ? parsedLng : null,
            radius_km:
              Number.isFinite(parsedRadius) && parsedRadius >= 1
                ? Math.min(parsedRadius, 200)
                : 10,
          };
        });

      const base: Record<string, unknown> = {
        contact_name: form.contact_name.trim(),
        mobile: form.mobile.trim(),
        alternate_mobile: form.alternate_mobile.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        customer_type: form.customer_type,
        property_type: form.property_type,
        looking_type: form.looking_type,
        looking_subcat_type: form.looking_subcat_type,
        budget_from: parseFloat(form.budget_from) || 0,
        budget_to: parseFloat(form.budget_to) || 0,
        area_from: parseFloat(form.area_from) || 0,
        area_to: parseFloat(form.area_to) || 0,
        area_unit: form.area_unit,
        bhk: parseInt(form.bhk, 10) || 0,
        furnishing: form.furnishing || null,
        property_age: form.property_age || null,
        loanable: form.loanable,
        remark: form.remark.trim() || null,
        assign_franch_id: form.assign_franch_id,
        locations,
      };

      if (!isEdit) {
        return {
          ...base,
          assigned_to: form.assigned_to || null,
          followup_datetime,
          source_lead_id: null,
        };
      }

      return {
        ...base,
        locations,
      };
    },
    [form]
  );

  const handleSubmitForm = useCallback(async () => {
    const isEdit = Boolean(editingOpp);
    if (isEdit && !canEdit) return;
    if (!isEdit && !canCreate) return;

    setFormError(null);
    if (!form.contact_name.trim()) {
      setFormError('Contact name is required.');
      return;
    }
    if (!form.mobile.trim() || sanitizePhone(form.mobile).length < 10) {
      setFormError('Mobile number is required (10-digit mobile).');
      return;
    }

    const budgetFromNum = parseFloat(form.budget_from) || 0;
    const budgetToNum = parseFloat(form.budget_to) || 0;
    if (budgetFromNum > 0 && budgetToNum > 0 && budgetToNum < budgetFromNum) {
      setFormError('Max budget must be greater than or equal to min budget.');
      return;
    }

    const areaFromNum = parseFloat(form.area_from) || 0;
    const areaToNum = parseFloat(form.area_to) || 0;
    if (areaFromNum > 0 && areaToNum > 0 && areaToNum < areaFromNum) {
      setFormError('Max area must be greater than or equal to min area.');
      return;
    }

    if (!isEdit) {
      const hasDate = Boolean(form.followup_date.trim());
      const hasTime = Boolean(form.followup_time.trim());
      if (hasDate !== hasTime) {
        setFormError('Enter both Follow-up Date (YYYY-MM-DD) and Time (HH:MM), or leave both blank.');
        return;
      }
      if (hasDate && hasTime) {
        const parsedFdt = new Date(`${form.followup_date.trim()}T${form.followup_time.trim()}:00`);
        if (Number.isNaN(parsedFdt.getTime())) {
          setFormError('Enter valid Follow-up Date (YYYY-MM-DD) and Time (HH:MM).');
          return;
        }
      }
    }

    for (const row of form.locations) {
      if (!row.locality_name.trim()) continue;
      if (row.latText.trim() !== '') {
        const latVal = parseFloat(row.latText.trim());
        if (!Number.isFinite(latVal) || latVal < -90 || latVal > 90) {
          setFormError(`Invalid latitude for "${row.locality_name.trim()}" (must be -90 to 90).`);
          return;
        }
      }
      if (row.lngText.trim() !== '') {
        const lngVal = parseFloat(row.lngText.trim());
        if (!Number.isFinite(lngVal) || lngVal < -180 || lngVal > 180) {
          setFormError(`Invalid longitude for "${row.locality_name.trim()}" (must be -180 to 180).`);
          return;
        }
      }
    }

    const payload = buildPayload(isEdit);

    setSubmitting(true);
    try {
      const mutatedId = isEdit && editingOpp ? editingOpp.opportunity_id : undefined;
      if (isEdit && editingOpp) {
        const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.UPDATE.replace(
          ':id',
          String(editingOpp.opportunity_id)
        );
        await apiClient.put(endpoint, payload);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.OPPORTUNITIES.CREATE, payload);
      }
      setFormOpen(false);
      setEditingOpp(null);
      setForm(createDefaultForm());
      await refreshPipeline(mutatedId);
      maybeReopenDetailModal();
    } catch (err) {
      setFormError(
        extractApiError(err, isEdit ? 'Failed to update opportunity.' : 'Failed to create opportunity.')
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    editingOpp,
    canEdit,
    canCreate,
    form,
    buildPayload,
    refreshPipeline,
    maybeReopenDetailModal,
  ]);

  const openRelatedProperties = useCallback(async (item: OpportunityItem) => {
    setSelectedOpp(item);
    setRelatedItems([]);
    setRelatedError(null);
    setRelatedLoading(true);
    setRelatedOpen(true);

    try {
      const endpoint = ADMIN_ENDPOINTS.OPPORTUNITIES.RELATED_PROPERTIES.replace(
        ':id',
        String(item.opportunity_id)
      );
      const res = await apiClient.get(endpoint);
      const list = safeList<RelatedPropertyItem>(res.data, ['items', 'properties', 'data']);
      setRelatedItems(list);
    } catch (err) {
      setRelatedError(extractApiError(err, 'Could not load matched properties.'));
    } finally {
      setRelatedLoading(false);
    }
  }, []);

  const openActionsSheet = useCallback((item: OpportunityItem) => {
    setSelectedOpp(item);
    setActionsMenuOpen(true);
  }, []);

  const actionSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedOpp) return [];
    const isLocked = selectedOpp.lead_open === 0;
    const isDisqualified = selectedOpp.lead_status === 2;
    const hasPhone = Boolean(sanitizePhone(selectedOpp.mobile));
    const opts: ActionSheetOption[] = [
      {
        key: 'view_details',
        label: 'View Full Details',
        subtitle: 'Open 360° dossier, localities, deal schedule & timeline',
        icon: <EyeIcon size={17} color={colors.primary} />,
        onPress: () => {
          const target = selectedOpp;
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openDetailModal(target));
        },
      },
    ];

    if (canCallUser && hasPhone) {
      opts.push({
        key: 'call',
        label: 'Call Client',
        subtitle: selectedOpp.mobile || '',
        icon: <PhoneIcon size={17} color={colors.primary} />,
        onPress: () => {
          setActionsMenuOpen(false);
          handleCallPress(selectedOpp);
        },
      });
    }

    if (hasPhone) {
      opts.push({
        key: 'whatsapp',
        label: 'Send WhatsApp',
        subtitle: 'Open chat with prefilled message',
        icon: <MessageSquareIcon size={17} color={colors.success} />,
        onPress: () => {
          setActionsMenuOpen(false);
          handleWhatsAppPress(selectedOpp);
        },
      });
    }

    if (canReschedule && !isLocked) {
      opts.push({
        key: 'reschedule',
        label: 'Reschedule Follow-up',
        subtitle: selectedOpp.followup_datetime
          ? `Current: ${formatRelativeDate(selectedOpp.followup_datetime)}`
          : 'Schedule next call or follow-up',
        icon: <ClockIcon size={17} color="#D97706" />,
        onPress: () => {
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openRescheduleSheet(selectedOpp));
        },
      });
    }

    if (canEdit && !isLocked) {
      opts.push({
        key: 'status',
        label: 'Status / Deal Update',
        subtitle: 'Schedule deal, mark closed, or update stage',
        icon: <CheckCircleIcon size={17} color={colors.success} />,
        onPress: () => {
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openStatusSheet(selectedOpp));
        },
      });
    }

    if (canTransfer && !isLocked) {
      opts.push({
        key: 'transfer',
        label: 'Transfer / Reassign',
        subtitle: `Assigned: ${selectedOpp.assigned_to_name || selectedOpp.assigned_to || 'Unassigned'}`,
        icon: <UserOutlineIcon size={17} color="#2563EB" />,
        onPress: () => {
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openTransferSheet(selectedOpp));
        },
      });
    }

    if (canEdit && !isLocked) {
      opts.push({
        key: 'edit',
        label: 'Edit Requirements',
        subtitle: 'Update budget, locality, BHK, or contact',
        icon: <LayersIcon size={17} color={colors.textSecondary} />,
        onPress: () => {
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openFormSheet(selectedOpp));
        },
      });
    }

    if (canEdit && isDisqualified) {
      opts.push({
        key: 'reopen',
        label: 'Reopen Opportunity',
        subtitle: 'Move back to In Progress',
        icon: <RotateCcwIcon size={17} color="#D97706" />,
        onPress: () => {
          setActionsMenuOpen(false);
          handleReopen(selectedOpp);
        },
      });
    }

    if (canDelete && !isLocked) {
      opts.push({
        key: 'delete',
        label: 'Close / Disqualify',
        subtitle: 'Mark opportunity as disqualified with reason',
        icon: <TrashIcon size={17} color={colors.primary} />,
        destructive: true,
        onPress: () => {
          setActionsMenuOpen(false);
          scheduleAfterSheetClose(() => openStatusSheet(selectedOpp, { initialStatus: 2 }));
        },
      });
    }

    return opts;
  }, [
    selectedOpp,
    canCallUser,
    canReschedule,
    canEdit,
    canTransfer,
    canDelete,
    handleCallPress,
    handleWhatsAppPress,
    scheduleAfterSheetClose,
    openRescheduleSheet,
    openStatusSheet,
    openTransferSheet,
    openFormSheet,
    openDetailModal,
    handleReopen,
  ]);

  // ── Renderers ─────────────────────────────────────────────────────────────

  const renderKpiHeader = useCallback(() => {
    const kpiItems: Array<{
      tab: OpportunityTab;
      label: string;
      value: number;
      subtitle?: string;
      accent: string;
    }> = [
      {
        tab: 'today',
        label: 'Today',
        value: counts.today,
        subtitle: 'Due follow-ups',
        accent: colors.primary,
      },
      {
        tab: 'open',
        label: 'Open / Active',
        value: counts.open,
        subtitle: `${counts.in_progress} in progress`,
        accent: '#2563EB',
      },
      {
        tab: 'missing',
        label: 'Missing / Overdue',
        value: counts.missing,
        subtitle: counts.missing > 0 ? 'Needs attention' : 'On track',
        accent: counts.missing > 0 ? '#DC2626' : colors.success,
      },
      {
        tab: 'closed',
        label: 'Closed / Won',
        value: counts.closed,
        subtitle: `${breakdown.qualified_propira} Propira`,
        accent: colors.success,
      },
      {
        tab: 'all',
        label: 'Total Pipeline',
        value: counts.all,
        subtitle: `${breakdown.disqualified} disqualified`,
        accent: colors.accent,
      },
    ];

    return (
      <View style={styles.kpiSection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.kpiScroll}
        >
          {kpiItems.map((kpi) => {
            const clickable = isTabAllowed(kpi.tab);
            const isSelected = activeTab === kpi.tab;
            return (
              <StatCard
                key={kpi.tab}
                label={kpi.label}
                value={kpi.value}
                subtitle={kpi.subtitle}
                accentColor={kpi.accent}
                onPress={clickable ? () => setActiveTab(kpi.tab) : undefined}
                style={
                  isSelected
                    ? { ...styles.kpiCard, ...styles.kpiCardActive }
                    : styles.kpiCard
                }
              />
            );
          })}
        </ScrollView>
      </View>
    );
  }, [counts, breakdown, activeTab, isTabAllowed]);

  const renderOpportunityCard = useCallback(
    ({ item }: { item: OpportunityItem }) => {
      const statusMeta = getStatusMeta(item.lead_status, item.status_label);
      const isLocked = item.lead_open === 0;
      const hasPhone = Boolean(sanitizePhone(item.mobile));
      const locations = Array.isArray(item.locations) ? item.locations : [];
      const primaryLoc = locations[0]?.locality_name || item.address || '';
      const extraLocCount = locations.length > 1 ? locations.length - 1 : 0;
      const matchCount = typeof item.matching_properties_count === 'number'
        ? item.matching_properties_count
        : 0;
      const budgetText = formatBudgetRange(item.budget_from, item.budget_to);
      const hasArea = Boolean(
        (item.area_from && item.area_from > 0) || (item.area_to && item.area_to > 0)
      );
      const hasSheetActions = true;
      const hasAnyAction = true;

      return (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => openDetailModal(item)}
          style={styles.card}
          accessibilityRole="button"
          accessibilityLabel={`Open details for ${item.contact_name || item.opportunity_code || 'opportunity'}`}
        >
          {/* Top Row: Code + Type + Status */}
          <View style={styles.cardTopRow}>
            <View style={styles.codeRow}>
              <Text style={styles.codeText}>
                {item.opportunity_code || `OPP-${item.opportunity_id}`}
              </Text>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {getPropertyTypeLabel(item.property_type)}
                </Text>
              </View>
              {String(item.customer_type || '').toUpperCase() === 'INVESTOR' ? (
                <View style={styles.investorPill}>
                  <Text style={styles.investorPillText}>INVESTOR</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.statusWrap}>
              {isLocked ? <LockIcon size={12} color={colors.textMuted} /> : null}
              <StatusBadge label={statusMeta.label} tone={statusMeta.tone} size="sm" />
            </View>
          </View>

          {/* Contact Name, Phone & View Details Link */}
          <View style={styles.identityRow}>
            <View style={styles.identityBlock}>
              <Text style={styles.contactName} numberOfLines={1}>
                {item.contact_name || 'Unnamed Opportunity'}
              </Text>
              <Text style={styles.mobileText} numberOfLines={1}>
                {hasPhone ? item.mobile : 'No phone provided'}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => openDetailModal(item)}
              style={styles.viewDetailsPill}
              accessibilityRole="button"
              accessibilityLabel="View Details"
            >
              <Text style={styles.viewDetailsPillText}>View Details →</Text>
            </TouchableOpacity>
          </View>

          {/* Requirement Summary Box */}
          <View style={styles.summaryBox}>
            <View style={styles.summaryTopRow}>
              <Text style={styles.budgetText} numberOfLines={1}>
                {budgetText}
              </Text>

              <View style={styles.specsRow}>
                {item.bhk && item.bhk > 0 ? (
                  <View style={styles.specBadge}>
                    <Text style={styles.specText}>{item.bhk} BHK</Text>
                  </View>
                ) : null}
                {hasArea ? (
                  <View style={styles.specBadge}>
                    <Text style={styles.specText}>
                      {item.area_from || item.area_to}
                      {item.area_from && item.area_to && item.area_to !== item.area_from
                        ? `–${item.area_to}`
                        : ''}{' '}
                      {item.area_unit || 'Sq.Ft'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.summaryBottomRow}>
              {primaryLoc ? (
                <View style={styles.locWrap}>
                  <MapPinIcon size={13} color={colors.primary} />
                  <Text style={styles.locText} numberOfLines={1}>
                    {primaryLoc}
                    {extraLocCount > 0 ? ` (+${extraLocCount})` : ''}
                  </Text>
                </View>
              ) : (
                <Text style={styles.locMuted}>Location flexible</Text>
              )}

              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() => openRelatedProperties(item)}
                style={styles.matchBadge}
                accessibilityRole="button"
                accessibilityLabel={`View ${matchCount} matching properties`}
              >
                <Text style={styles.matchBadgeText}>
                  {matchCount} {matchCount === 1 ? 'Match' : 'Matches'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Assignee & Follow-up / Deal Date Footer */}
          <View style={styles.metaFooter}>
            <View style={styles.metaLeft}>
              <UserOutlineIcon size={13} color={colors.textSecondary} />
              <Text style={styles.assigneeText} numberOfLines={1}>
                {item.assigned_to_name || item.assigned_to || 'Unassigned'}
              </Text>
            </View>

            {item.lead_status === 4 && item.deal_date ? (
              <View style={styles.datePillWarn}>
                <CalendarIcon size={11} color="#B45309" />
                <Text style={styles.datePillWarnText}>
                  Deal {formatRelativeDate(item.deal_date)}
                </Text>
              </View>
            ) : item.followup_datetime ? (
              <View style={styles.datePill}>
                <ClockIcon size={11} color="#B45309" />
                <Text style={styles.datePillText}>
                  {formatRelativeDate(item.followup_datetime)}
                </Text>
              </View>
            ) : item.created_at ? (
              <Text style={styles.createdText}>{formatRelativeDate(item.created_at)}</Text>
            ) : null}
          </View>

          {/* Permission-Gated Action Row */}
          {hasAnyAction ? (
            <View style={styles.cardActions}>
              {canCallUser ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleCallPress(item)}
                  style={[styles.actionBtn, styles.callBtn, !hasPhone && styles.actionDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${item.contact_name || 'client'}`}
                >
                  <PhoneIcon size={14} color={colors.primary} />
                  <Text style={styles.callBtnText}>Call</Text>
                </TouchableOpacity>
              ) : null}

              {canReschedule && !isLocked ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openRescheduleSheet(item)}
                  style={[styles.actionBtn, styles.secondaryActionBtn]}
                  accessibilityRole="button"
                  accessibilityLabel="Reschedule follow-up"
                >
                  <ClockIcon size={14} color="#D97706" />
                  <Text style={styles.secondaryActionText}>Reschedule</Text>
                </TouchableOpacity>
              ) : null}

              {canEdit && item.lead_status === 2 ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleReopen(item)}
                  style={[styles.actionBtn, styles.reopenBtn]}
                  accessibilityRole="button"
                  accessibilityLabel="Reopen opportunity"
                >
                  <RotateCcwIcon size={14} color="#B45309" />
                  <Text style={styles.reopenBtnText}>Reopen</Text>
                </TouchableOpacity>
              ) : null}

              {hasSheetActions ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openActionsSheet(item)}
                  style={[styles.actionBtn, styles.moreActionBtn]}
                  accessibilityRole="button"
                  accessibilityLabel="More opportunity actions"
                >
                  <Text style={styles.moreActionText}>Actions</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </TouchableOpacity>
      );
    },
    [
      canCallUser,
      canReschedule,
      canEdit,
      handleCallPress,
      openRescheduleSheet,
      handleReopen,
      openActionsSheet,
      openRelatedProperties,
      openDetailModal,
    ]
  );

  // ── Restricted Access Screen ──────────────────────────────────────────────

  if (!canAccess) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Opportunities"
          subtitle="Sales Pipeline"
        />
        <EmptyState
          title="Access Restricted"
          description="Your role does not have permission to view Opportunities. Contact your administrator."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          style={styles.centerEmpty}
        />
      </View>
    );
  }

  const activeSubcats = PROPERTY_SUBCATEGORIES_BY_CATEGORY[form.looking_type] || [];
  const budgetFromNumHint = parseFloat(form.budget_from);
  const budgetToNumHint = parseFloat(form.budget_to);
  const selectableOutlets = outlets.filter(
    (o) => o.is_active !== false || o.id === form.assign_franch_id
  );

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />

      <ScreenHeader
        variant="darkBrand"
        overlapBottomPad={24}
        title="Opportunities"
        subtitle={`${total} in view • ${counts.open} open`}
        rightAction={
          canCreate ? (
            <TouchableOpacity
              onPress={() => openFormSheet(null)}
              activeOpacity={0.84}
              style={styles.addBtn}
              accessibilityRole="button"
              accessibilityLabel="Create opportunity"
            >
              <Text style={styles.addBtnText}>+ New</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Search & 7 Pipeline Tabs */}
      <View style={styles.controlsWrap}>
        <View style={styles.searchPad}>
          <SearchBar
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search code, name, phone, locality..."
          />
        </View>

        {tabChips.length > 0 ? (
          <FilterChipBar
            items={tabChips}
            selectedKey={activeTab}
            onSelect={setActiveTab}
            contentContainerStyle={styles.tabChipContent}
          />
        ) : null}
      </View>

      {/* Error Banner */}
      {error ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryLink}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Opportunities List */}
      {loading && !refreshing ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading opportunities pipeline...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, idx) =>
            `${item.opportunity_id || item.opportunity_code || idx}`
          }
          renderItem={renderOpportunityCard}
          ListHeaderComponent={renderKpiHeader}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 84, 96) },
            items.length === 0 && styles.listEmptyGrow,
          ]}
          showsVerticalScrollIndicator={false}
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
              title="No Opportunities Found"
              description={
                debouncedSearch
                  ? `No opportunities matched "${debouncedSearch}".`
                  : 'There are no opportunities in this queue right now.'
              }
              icon={<PipelineTabIcon size={26} color={colors.primary} />}
              actionLabel={
                debouncedSearch ? 'Clear Search' : canCreate ? 'Create Opportunity' : undefined
              }
              onAction={
                debouncedSearch
                  ? () => setSearchInput('')
                  : canCreate
                    ? () => openFormSheet(null)
                    : undefined
              }
            />
          }
        />
      )}

      {/* 1. Opportunity Actions Sheet */}
      <ActionSheetModal
        visible={actionsMenuOpen}
        onClose={() => setActionsMenuOpen(false)}
        title={selectedOpp?.contact_name || 'Opportunity Actions'}
        subtitle={
          selectedOpp
            ? `${selectedOpp.opportunity_code || `OPP-${selectedOpp.opportunity_id}`} • ${getStatusMeta(selectedOpp.lead_status, selectedOpp.status_label).label}`
            : undefined
        }
        options={actionSheetOptions}
      />

      {/* 2. Reschedule Follow-up Sheet */}
      <ActionSheetModal
        visible={rescheduleOpen}
        onClose={() => {
          if (submitting) return;
          setRescheduleOpen(false);
          maybeReopenDetailModal();
        }}
        title="Reschedule Follow-up"
        subtitle={
          selectedOpp
            ? `${selectedOpp.opportunity_code || ''} • ${selectedOpp.contact_name || ''}`
            : undefined
        }
      >
        <View style={styles.formWrap}>
          {rsError ? (
            <View style={styles.modalErrorBox}>
              <Text style={styles.modalErrorText}>{rsError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Quick Presets</Text>
          <View style={styles.chipWrap}>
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
                activeOpacity={0.8}
                onPress={() => applyReschedulePreset(p.key)}
                style={styles.smallChip}
              >
                <Text style={styles.smallChipText}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
              <TextInput
                value={rsDate}
                onChangeText={setRsDate}
                placeholder="2027-01-15"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.halfCol}>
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

          <Text style={styles.fieldLabel}>Current Update</Text>
          <View style={styles.chipWrap}>
            {RESCHEDULE_UPDATES.map((u) => {
              const active = rsCurrentUpdate === u;
              return (
                <TouchableOpacity
                  key={u}
                  activeOpacity={0.8}
                  onPress={() => setRsCurrentUpdate(active ? '' : u)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {u}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Remark *</Text>
          <TextInput
            value={rsRemark}
            onChangeText={setRsRemark}
            placeholder="Reason for rescheduling & discussion summary..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={handleSubmitReschedule}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Confirm Reschedule</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 3. Status / Deal Update Sheet */}
      <ActionSheetModal
        visible={statusOpen}
        onClose={() => {
          if (submitting) return;
          setStatusOpen(false);
          maybeReopenDetailModal();
        }}
        title="Update Status / Deal"
        subtitle={
          selectedOpp
            ? `${selectedOpp.opportunity_code || ''} • ${selectedOpp.contact_name || ''}`
            : undefined
        }
      >
        <View style={styles.formWrap}>
          {stError ? (
            <View style={styles.modalErrorBox}>
              <Text style={styles.modalErrorText}>{stError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Target Status</Text>
          <View style={styles.chipWrap}>
            {[1, 4, 5, 2]
              .filter((code) => (code === 2 ? canEdit || canDelete : canEdit))
              .map((code) => {
                const active = stStatus === code;
                const meta = getStatusMeta(code);
                return (
                  <TouchableOpacity
                    key={code}
                    activeOpacity={0.8}
                    onPress={() => setStStatus(code)}
                    style={[styles.smallChip, active && styles.smallChipActive]}
                  >
                    <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                      {meta.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
          </View>

          {stStatus === 2 ? (
            <>
              <Text style={styles.fieldLabel}>Disqualification Reason *</Text>
              <View style={styles.chipWrap}>
                {DISQUALIFIED_REASONS.map((r) => {
                  const active = stDisqReason === r.id;
                  return (
                    <TouchableOpacity
                      key={r.id}
                      activeOpacity={0.8}
                      onPress={() => setStDisqReason(r.id)}
                      style={[styles.smallChip, active && styles.smallChipActive]}
                    >
                      <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          {stStatus === 4 ? (
            <>
              <View style={styles.twoColRow}>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Deal Date *</Text>
                  <TextInput
                    value={stDealDate}
                    onChangeText={setStDealDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Registry Date *</Text>
                  <TextInput
                    value={stRegistryDate}
                    onChangeText={setStRegistryDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchTitle}>Propira Inventory Property</Text>
                  <Text style={styles.switchSub}>Link matched Propira listing ID</Text>
                </View>
                <Switch
                  value={stIsPropira}
                  onValueChange={setStIsPropira}
                  trackColor={{ false: colors.border, true: '#FCA5A5' }}
                  thumbColor={stIsPropira ? colors.primary : '#F8FAFC'}
                />
              </View>

              {stIsPropira ? (
                <>
                  <Text style={styles.fieldLabel}>Matched Property ID</Text>
                  <TextInput
                    value={stMatchedPropId}
                    onChangeText={setStMatchedPropId}
                    placeholder="Numeric Property ID"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    style={styles.input}
                  />
                </>
              ) : null}

              <Text style={styles.fieldLabel}>Deal Property Address</Text>
              <TextInput
                value={stDealAddress}
                onChangeText={setStDealAddress}
                placeholder="Project / Sector / Locality address"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Remark</Text>
          <TextInput
            value={stRemark}
            onChangeText={setStRemark}
            placeholder="Status change notes..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={handleSubmitStatus}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Save Status Update</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 4. Transfer / Reassign Sheet */}
      <ActionSheetModal
        visible={transferOpen}
        onClose={() => {
          if (submitting) return;
          setTransferOpen(false);
          maybeReopenDetailModal();
        }}
        title="Transfer Opportunity"
        subtitle={
          selectedOpp
            ? `Currently assigned: ${selectedOpp.assigned_to_name || selectedOpp.assigned_to || 'Unassigned'}`
            : undefined
        }
      >
        <View style={styles.formWrap}>
          {trError ? (
            <View style={styles.modalErrorBox}>
              <Text style={styles.modalErrorText}>{trError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Select Staff Member *</Text>
          <View style={styles.assigneeList}>
            {assignees.length === 0 ? (
              <Text style={styles.emptyAssigneesText}>No staff assignees available.</Text>
            ) : (
              assignees.map((staff) => {
                const active = trEmployeeId === staff.employee_id;
                return (
                  <TouchableOpacity
                    key={staff.employee_id}
                    activeOpacity={0.8}
                    onPress={() => setTrEmployeeId(staff.employee_id)}
                    style={[styles.assigneeRow, active && styles.assigneeRowActive]}
                  >
                    <View style={styles.assigneeInfo}>
                      <Text style={styles.assigneeRowName}>{staff.name}</Text>
                      <Text style={styles.assigneeRowRole}>
                        {staff.role_name || staff.role_code || staff.employee_id}
                      </Text>
                    </View>
                    {active ? <CheckCircleIcon size={18} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              })
            )}
          </View>

          <Text style={styles.fieldLabel}>Transfer Remark</Text>
          <TextInput
            value={trRemark}
            onChangeText={setTrRemark}
            placeholder="Reason for transfer..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            onPress={handleSubmitTransfer}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Confirm Transfer</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 5. Create / Edit Opportunity Modal */}
      <ActionSheetModal
        visible={formOpen}
        onClose={closeFormSheet}
        title={editingOpp ? 'Edit Opportunity' : 'New Opportunity'}
        subtitle={
          editingOpp
            ? editingOpp.opportunity_code || undefined
            : 'Capture buyer or investor requirement'
        }
        contentStyle={styles.formModalSheet}
      >
        <View style={styles.formWrap}>
          {hydratingDetail ? (
            <View style={styles.hydratingBanner}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.hydratingBannerText}>
                Loading full requirement details…
              </Text>
            </View>
          ) : null}

          {formError ? (
            <View style={styles.modalErrorBox}>
              <Text style={styles.modalErrorText}>{formError}</Text>
            </View>
          ) : null}

          {/* 1. CLIENT DETAILS */}
          <FormSectionHeader label="CLIENT DETAILS" />

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Contact Name *</Text>
              <TextInput
                value={form.contact_name}
                onChangeText={(v) => setFormField('contact_name', v)}
                placeholder="Full name"
                placeholderTextColor={colors.textMuted}
                editable={!submitting}
                style={styles.input}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Mobile *</Text>
              <TextInput
                value={form.mobile}
                onChangeText={(v) => setFormField('mobile', v)}
                placeholder="10-digit mobile"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={15}
                editable={!submitting}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Alternate Mobile</Text>
              <TextInput
                value={form.alternate_mobile}
                onChangeText={(v) => setFormField('alternate_mobile', v)}
                placeholder="Alternate number"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={15}
                editable={!submitting}
                style={styles.input}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                value={form.email}
                onChangeText={(v) => setFormField('email', v)}
                placeholder="email@example.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!submitting}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Address</Text>
          <TextInput
            value={form.address}
            onChangeText={(v) => setFormField('address', v)}
            placeholder="Current address"
            placeholderTextColor={colors.textMuted}
            editable={!submitting}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Customer Type</Text>
          <View style={styles.inlinePills}>
            {(['END_USER', 'INVESTOR'] as const).map((ct) => {
              const active = form.customer_type === ct;
              return (
                <TouchableOpacity
                  key={ct}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('customer_type', ct)}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {ct === 'INVESTOR' ? 'Investor' : 'End User'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 2. PROPERTY PREFERENCE */}
          <FormSectionHeader label="PROPERTY PREFERENCE" />

          <Text style={styles.fieldLabel}>Requirement Type *</Text>
          <View style={styles.inlinePills}>
            {PROPERTY_TYPES.map((pt) => {
              const active = form.property_type === pt.id;
              return (
                <TouchableOpacity
                  key={pt.id}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('property_type', pt.id)}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {pt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Category *</Text>
          <View style={styles.chipWrap}>
            {PROPERTY_CATEGORIES.map((cat) => {
              const active = form.looking_type === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => handleFormLookingTypeChange(cat.id)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Sub-category</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={submitting}
              onPress={() => setFormField('looking_subcat_type', 0)}
              style={[
                styles.smallChip,
                form.looking_subcat_type === 0 && styles.smallChipActive,
              ]}
            >
              <Text
                style={[
                  styles.smallChipText,
                  form.looking_subcat_type === 0 && styles.smallChipTextActive,
                ]}
              >
                Any
              </Text>
            </TouchableOpacity>
            {activeSubcats.map((sc) => {
              const active = form.looking_subcat_type === sc.id;
              return (
                <TouchableOpacity
                  key={sc.id}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('looking_subcat_type', sc.id)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {sc.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 3. BUDGET RANGE (₹) */}
          <FormSectionHeader label="BUDGET RANGE (₹)" />

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Budget From</Text>
              <TextInput
                value={form.budget_from}
                onChangeText={(v) => setFormField('budget_from', v)}
                placeholder="Min budget"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                editable={!submitting}
                style={styles.input}
              />
              {Number.isFinite(budgetFromNumHint) && budgetFromNumHint > 0 ? (
                <Text style={styles.inrHintText}>{formatInrPrice(budgetFromNumHint)}</Text>
              ) : null}
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Budget To</Text>
              <TextInput
                value={form.budget_to}
                onChangeText={(v) => setFormField('budget_to', v)}
                placeholder="Max budget"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                editable={!submitting}
                style={styles.input}
              />
              {Number.isFinite(budgetToNumHint) && budgetToNumHint > 0 ? (
                <Text style={styles.inrHintText}>{formatInrPrice(budgetToNumHint)}</Text>
              ) : null}
            </View>
          </View>

          {/* 4. AREA RANGE */}
          <FormSectionHeader label="AREA RANGE" />

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Area From</Text>
              <TextInput
                value={form.area_from}
                onChangeText={(v) => setFormField('area_from', v)}
                placeholder="Min area"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                editable={!submitting}
                style={styles.input}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Area To</Text>
              <TextInput
                value={form.area_to}
                onChangeText={(v) => setFormField('area_to', v)}
                placeholder="Max area"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                editable={!submitting}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Unit</Text>
          <View style={styles.chipWrap}>
            {AREA_UNITS.map((unit) => {
              const active = form.area_unit === unit;
              return (
                <TouchableOpacity
                  key={unit}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('area_unit', unit)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {unit}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 5. SPECIFICATIONS */}
          <FormSectionHeader label="SPECIFICATIONS" />

          <Text style={styles.fieldLabel}>BHK</Text>
          <TextInput
            value={form.bhk}
            onChangeText={(v) => setFormField('bhk', v)}
            placeholder="0 = any"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            editable={!submitting}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Furnishing</Text>
          <View style={styles.chipWrap}>
            {FURNISHING_OPTIONS.map((opt) => {
              const active = form.furnishing === opt.value;
              return (
                <TouchableOpacity
                  key={opt.label}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('furnishing', opt.value)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Property Age</Text>
          <View style={styles.chipWrap}>
            {PROPERTY_AGE_OPTIONS.map((opt) => {
              const active = form.property_age === opt.value;
              return (
                <TouchableOpacity
                  key={opt.label}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('property_age', opt.value)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Loanable</Text>
          <View style={styles.inlinePills}>
            {LOANABLE_OPTIONS.map((opt) => {
              const active = form.loanable === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setFormField('loanable', opt.value)}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 6. PREFERRED LOCALITIES */}
          <FormSectionHeader label="PREFERRED LOCALITIES" />

          <View style={styles.chipWrap}>
            {PRESET_CITIES.map((city) => {
              const isAdded = form.locations.some(
                (v) => v.locality_name.trim() === city.locality_name
              );
              return (
                <TouchableOpacity
                  key={city.label}
                  activeOpacity={0.8}
                  disabled={submitting || isAdded}
                  onPress={() => handleAddPresetLocality(city)}
                  style={[styles.presetCityChip, isAdded && styles.presetCityChipAdded]}
                >
                  <Text
                    style={[
                      styles.presetCityChipText,
                      isAdded && styles.presetCityChipTextAdded,
                    ]}
                  >
                    {isAdded ? '✓ ' : '+ '}
                    {city.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {form.locations.length > 0 ? (
            <View style={styles.localityListWrap}>
              {form.locations.map((locRow) => {
                const showRowSuggestions =
                  activeLocRowId === locRow.id && locSuggestions.length > 0;
                const isResolvingRow = resolvingLocRowId === locRow.id;
                return (
                  <View key={locRow.id} style={styles.localityCard}>
                    <View style={styles.localityTopRow}>
                      <MapPinIcon size={15} color={colors.primary} />
                      <TextInput
                        value={locRow.locality_name}
                        onChangeText={(v) =>
                          handleUpdateLocationRow(locRow.id, 'locality_name', v)
                        }
                        onFocus={() => {
                          setActiveLocRowId(locRow.id);
                          setLocSearchQuery(locRow.locality_name);
                        }}
                        placeholder="Locality / Area name"
                        placeholderTextColor={colors.textMuted}
                        editable={!submitting}
                        style={styles.localityNameInput}
                      />
                      {isResolvingRow ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : null}
                      {!submitting ? (
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={() => handleRemoveLocationRow(locRow.id)}
                          style={styles.localityRemoveBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Remove locality"
                        >
                          <Text style={styles.localityRemoveText}>✕</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {showRowSuggestions ? (
                      <View style={styles.suggestionsBox}>
                        {locSuggestions.slice(0, 6).map((sugg, idx) => (
                          <TouchableOpacity
                            key={sugg.place_id || `${sugg.description}-${idx}`}
                            activeOpacity={0.75}
                            onPress={() => handleSelectLocalitySuggestion(locRow.id, sugg)}
                            style={[
                              styles.suggestionItem,
                              idx < Math.min(locSuggestions.length, 6) - 1 &&
                                styles.suggestionItemBorder,
                            ]}
                          >
                            <MapPinIcon size={13} color={colors.primary} />
                            <Text style={styles.suggestionText} numberOfLines={2}>
                              {sugg.description}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}

                    <View style={styles.threeColRow}>
                      <View style={styles.thirdCol}>
                        <Text style={styles.miniFieldLabel}>Latitude (opt.)</Text>
                        <TextInput
                          value={locRow.latText}
                          onChangeText={(v) =>
                            handleUpdateLocationRow(locRow.id, 'latText', v)
                          }
                          placeholder="e.g. 27.56"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="decimal-pad"
                          editable={!submitting}
                          style={styles.miniInput}
                        />
                      </View>
                      <View style={styles.thirdCol}>
                        <Text style={styles.miniFieldLabel}>Longitude (opt.)</Text>
                        <TextInput
                          value={locRow.lngText}
                          onChangeText={(v) =>
                            handleUpdateLocationRow(locRow.id, 'lngText', v)
                          }
                          placeholder="e.g. 76.60"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="decimal-pad"
                          editable={!submitting}
                          style={styles.miniInput}
                        />
                      </View>
                      <View style={styles.thirdCol}>
                        <Text style={styles.miniFieldLabel}>Radius (km)</Text>
                        <TextInput
                          value={locRow.radiusText}
                          onChangeText={(v) =>
                            handleUpdateLocationRow(locRow.id, 'radiusText', v)
                          }
                          placeholder="10"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="number-pad"
                          editable={!submitting}
                          style={styles.miniInput}
                        />
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {!submitting ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleAddLocationRow}
              style={styles.addLocalityBtn}
              accessibilityRole="button"
              accessibilityLabel="Add locality"
            >
              <Text style={styles.addLocalityBtnText}>+ Add Locality</Text>
            </TouchableOpacity>
          ) : null}

          {/* 7. FRANCHISE & STAFF ASSIGNMENT */}
          <FormSectionHeader label="FRANCHISE & STAFF ASSIGNMENT" />

          <Text style={styles.fieldLabel}>Franchise Outlet</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={submitting || loadingDropdowns}
              onPress={() => setFormField('assign_franch_id', 0)}
              style={[
                styles.smallChip,
                form.assign_franch_id === 0 && styles.smallChipActive,
              ]}
            >
              <Text
                style={[
                  styles.smallChipText,
                  form.assign_franch_id === 0 && styles.smallChipTextActive,
                ]}
              >
                None / Central Desk
              </Text>
            </TouchableOpacity>
            {selectableOutlets.map((o) => {
              const active = form.assign_franch_id === o.id;
              const outletLabel = o.city ? `${o.name} (${o.city})` : o.name;
              return (
                <TouchableOpacity
                  key={o.id}
                  activeOpacity={0.8}
                  disabled={submitting || loadingDropdowns}
                  onPress={() => setFormField('assign_franch_id', o.id)}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {outletLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {!editingOpp ? (
            <>
              <Text style={styles.fieldLabel}>Assign To</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={submitting || loadingDropdowns}
                  onPress={() => setFormField('assigned_to', '')}
                  style={[
                    styles.smallChip,
                    form.assigned_to === '' && styles.smallChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.smallChipText,
                      form.assigned_to === '' && styles.smallChipTextActive,
                    ]}
                  >
                    Self (auto-assign)
                  </Text>
                </TouchableOpacity>
                {assignees.map((a) => {
                  const active = form.assigned_to === a.employee_id;
                  const staffLabel = a.role_name ? `${a.name} (${a.role_name})` : a.name;
                  return (
                    <TouchableOpacity
                      key={a.employee_id}
                      activeOpacity={0.8}
                      disabled={submitting || loadingDropdowns}
                      onPress={() => setFormField('assigned_to', a.employee_id)}
                      style={[styles.smallChip, active && styles.smallChipActive]}
                    >
                      <Text
                        style={[styles.smallChipText, active && styles.smallChipTextActive]}
                      >
                        {staffLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          {/* 8. FOLLOW-UP SCHEDULE */}
          {!editingOpp ? (
            <>
              <FormSectionHeader label="FOLLOW-UP SCHEDULE" />

              <View style={styles.chipWrap}>
                {(
                  [
                    { key: '2h', label: '+2 Hours' },
                    { key: 'tom_10', label: 'Tomorrow 10 AM' },
                    { key: '3d', label: '+3 Days' },
                  ] as const
                ).map((preset) => (
                  <TouchableOpacity
                    key={preset.key}
                    activeOpacity={0.8}
                    disabled={submitting}
                    onPress={() => applyFormFollowupPreset(preset.key)}
                    style={styles.smallChip}
                  >
                    <Text style={styles.smallChipText}>{preset.label}</Text>
                  </TouchableOpacity>
                ))}
                {form.followup_date || form.followup_time ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    disabled={submitting}
                    onPress={() =>
                      setForm((prev) => ({ ...prev, followup_date: '', followup_time: '' }))
                    }
                    style={styles.clearPresetChip}
                  >
                    <Text style={styles.clearPresetChipText}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Follow-up Date</Text>
                  <TextInput
                    value={form.followup_date}
                    onChangeText={(v) => setFormField('followup_date', v)}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    editable={!submitting}
                    style={styles.input}
                  />
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Follow-up Time</Text>
                  <TextInput
                    value={form.followup_time}
                    onChangeText={(v) => setFormField('followup_time', v)}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textMuted}
                    editable={!submitting}
                    style={styles.input}
                  />
                </View>
              </View>
            </>
          ) : null}

          {/* 9. REMARKS */}
          <FormSectionHeader label="REMARKS" />

          <Text style={styles.fieldLabel}>Remark</Text>
          <TextInput
            value={form.remark}
            onChangeText={(v) => setFormField('remark', v)}
            placeholder="Additional notes or requirement details…"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            editable={!submitting}
            style={[styles.input, styles.textArea]}
          />

          {/* Footer: Cancel + Create Opportunity / Save Changes */}
          <View style={styles.formFooterRow}>
            <TouchableOpacity
              onPress={closeFormSheet}
              disabled={submitting}
              activeOpacity={0.8}
              style={[styles.cancelFooterBtn, submitting && styles.disabledBtn]}
            >
              <Text style={styles.cancelFooterBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSubmitForm}
              disabled={submitting}
              activeOpacity={0.85}
              style={[styles.submitFooterBtn, submitting && styles.disabledBtn]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {editingOpp ? 'Save Changes' : 'Create Opportunity'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* 6. Related Matched Properties Sheet */}
      <ActionSheetModal
        visible={relatedOpen}
        onClose={() => {
          setRelatedOpen(false);
          maybeReopenDetailModal();
        }}
        title="Matched Properties"
        subtitle={
          selectedOpp
            ? `${selectedOpp.opportunity_code || ''} • ${selectedOpp.contact_name || ''}`
            : undefined
        }
      >
        {relatedLoading ? (
          <View style={styles.relatedLoader}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loaderText}>Finding matching inventory...</Text>
          </View>
        ) : relatedError ? (
          <View style={styles.modalErrorBox}>
            <Text style={styles.modalErrorText}>{relatedError}</Text>
          </View>
        ) : relatedItems.length === 0 ? (
          <EmptyState
            title="No Matching Properties"
            description="No active inventory currently matches this opportunity's budget and locality criteria."
          />
        ) : (
          <View style={styles.relatedList}>
            {relatedItems.map((prop) => {
              const title =
                prop.project_name || prop.location || prop.propertyid_no || `Property #${prop.property_id}`;
              const loc = [prop.sublocality_address, prop.location, prop.pincode]
                .filter(Boolean)
                .join(', ');
              const canSelectForDeal =
                canEdit && selectedOpp && selectedOpp.lead_open !== 0;

              return (
                <View key={prop.property_id} style={styles.relatedCard}>
                  <View style={styles.relatedTopRow}>
                    <Text style={styles.relatedCode}>
                      {prop.propertyid_no || `#${prop.property_id}`}
                    </Text>
                    <Text style={styles.relatedPrice}>
                      {formatInrPrice(prop.expected_price)}
                    </Text>
                  </View>

                  <Text style={styles.relatedTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  {loc ? (
                    <Text style={styles.relatedLoc} numberOfLines={1}>
                      {loc}
                      {typeof prop.distance_km === 'number' ? ` • ${prop.distance_km.toFixed(1)} km` : ''}
                    </Text>
                  ) : null}

                  {Array.isArray(prop.match_reasons) && prop.match_reasons.length > 0 ? (
                    <View style={styles.chipWrap}>
                      {prop.match_reasons.slice(0, 3).map((reason, idx) => (
                        <View key={idx} style={styles.reasonPill}>
                          <Text style={styles.reasonText}>{reason}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {canSelectForDeal && selectedOpp ? (
                    <TouchableOpacity
                      activeOpacity={0.82}
                      onPress={() => {
                        setRelatedOpen(false);
                        scheduleAfterSheetClose(() =>
                          openStatusSheet(selectedOpp, { prefillProp: prop })
                        );
                      }}
                      style={styles.selectDealBtn}
                    >
                      <Text style={styles.selectDealBtnText}>Select for Deal Schedule</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ActionSheetModal>

      {/* 7. Full 360° Opportunity Detail Dossier Modal */}
      <Modal
        visible={detailOpen}
        animationType="slide"
        onRequestClose={closeDetailModal}
      >
        <View style={styles.detailModalScreen}>
          <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
          <ScreenHeader
            variant="darkBrand"
            overlapBottomPad={22}
            title="Opportunity Details"
            subtitle={
              detailOpp
                ? detailOpp.opportunity_code || `OPP-${detailOpp.opportunity_id}`
                : '360° Requirement Dossier'
            }
            showBack
            onBack={closeDetailModal}
            hideBell
            rightAction={
              <TouchableOpacity
                onPress={closeDetailModal}
                activeOpacity={0.78}
                style={styles.detailHeaderCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close opportunity details"
              >
                <Text style={styles.detailHeaderCloseText}>Close</Text>
              </TouchableOpacity>
            }
          />

          <View style={styles.detailBodySheet}>
          {detailOpp ? (
            <ScrollView
              ref={detailScrollRef}
              contentContainerStyle={[
                styles.detailScrollContent,
                { paddingBottom: Math.max(insets.bottom + 36, 48) },
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={detailRefreshing}
                  onRefresh={() =>
                    fetchOpportunityDetail(detailOpp.opportunity_id, detailOpp, {
                      isRefresh: true,
                    })
                  }
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
            >
              {(() => {
                const detailStatus = getStatusMeta(
                  detailOpp.lead_status,
                  detailOpp.status_label
                );
                const isDetailLocked = detailOpp.lead_open === 0;
                const canReopenDetail = detailOpp.lead_status === 2 && canEdit;
                const disqReasonLabel = getDisqualifiedReasonLabel(detailOpp);
                const hasPrimaryPhone = Boolean(sanitizePhone(detailOpp.mobile));
                const hasAltPhone = Boolean(sanitizePhone(detailOpp.alternate_mobile));
                const isInvestor =
                  String(detailOpp.customer_type || '').toUpperCase() === 'INVESTOR';
                const detailLocations = Array.isArray(detailOpp.locations)
                  ? detailOpp.locations
                  : [];
                const detailMatchCount =
                  typeof detailOpp.matching_properties_count === 'number'
                    ? detailOpp.matching_properties_count
                    : 0;
                const showDealScheduleCard = Boolean(
                  detailOpp.lead_status === 4 ||
                    detailOpp.lead_status === 5 ||
                    detailOpp.deal_date
                );

                return (
                  <>
                    {detailLoading ? (
                      <View style={styles.hydratingBanner}>
                        <ActivityIndicator size="small" color={colors.primary} />
                        <Text style={styles.hydratingBannerText}>
                          Syncing full 360° opportunity profile…
                        </Text>
                      </View>
                    ) : null}

                    {detailError ? (
                      <View style={styles.detailErrorBanner}>
                        <AlertCircleIcon size={15} color={colors.primary} />
                        <Text style={styles.detailErrorText} numberOfLines={2}>
                          {detailError}
                        </Text>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() =>
                            fetchOpportunityDetail(detailOpp.opportunity_id, detailOpp)
                          }
                          style={styles.retryLink}
                        >
                          <Text style={styles.retryText}>Retry</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {/* Header Card */}
                    <View style={styles.dossierHeaderCard}>
                      <View style={styles.dossierBadgesRow}>
                        <View style={styles.dossierCodePill}>
                          <Text style={styles.dossierCodePillText}>
                            {detailOpp.opportunity_code ||
                              `OPP-${detailOpp.opportunity_id}`}
                          </Text>
                        </View>

                        <StatusBadge
                          label={detailStatus.label}
                          tone={detailStatus.tone}
                          size="sm"
                        />

                        {detailOpp.source_lead_id ? (
                          <TouchableOpacity
                            activeOpacity={canViewLeads ? 0.78 : 1}
                            disabled={!canViewLeads}
                            onPress={() =>
                              detailOpp.source_lead_id &&
                              handleNavigateSourceLead(detailOpp.source_lead_id)
                            }
                            style={[
                              styles.dossierLeadChip,
                              !canViewLeads && styles.dossierLeadChipDisabled,
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={`Lead ${detailOpp.source_lead_id}`}
                          >
                            <Text style={styles.dossierLeadChipText}>
                              {canViewLeads ? '↗ ' : ''}Lead: {detailOpp.source_lead_id}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      <View style={styles.dossierTitleRow}>
                        <View style={styles.dossierTitleCol}>
                          <Text style={styles.dossierContactName}>
                            {detailOpp.contact_name || 'Unnamed Opportunity'}
                          </Text>
                          <Text style={styles.dossierSubtitleText}>
                            {isInvestor ? 'Investor' : 'End User'} •{' '}
                            {getPropertyTypeLabel(detailOpp.property_type)} • Created{' '}
                            {formatDateTime(detailOpp.created_at)}
                          </Text>
                        </View>

                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={() =>
                            launchSubSheetFromDetail((opp) => openRelatedProperties(opp))
                          }
                          style={styles.propertiesFoundBtn}
                          accessibilityRole="button"
                          accessibilityLabel={`${detailMatchCount} Properties Found`}
                        >
                          <PropertiesTabIcon size={14} color={colors.textWhite} />
                          <Text style={styles.propertiesFoundBtnText}>
                            {detailMatchCount} Properties Found
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {/* Lock / Disqualified / Closed Warning Banner */}
                      {isDetailLocked ? (
                        <View style={styles.lockWarningBanner}>
                          <View style={styles.lockWarningLeft}>
                            <LockIcon size={15} color="#B45309" />
                            <Text style={styles.lockWarningText}>
                              {detailOpp.lead_status === 5
                                ? 'This opportunity is permanently Closed / Won.'
                                : `Disqualified${disqReasonLabel ? ` (${disqReasonLabel})` : ''}. Reopen to resume follow-ups or edits.`}
                            </Text>
                          </View>

                          {canReopenDetail ? (
                            <TouchableOpacity
                              activeOpacity={0.82}
                              onPress={() => handleReopen(detailOpp)}
                              style={styles.reopenNowBtn}
                              accessibilityRole="button"
                              accessibilityLabel="Reopen Now"
                            >
                              <Text style={styles.reopenNowBtnText}>Reopen Now</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : null}
                    </View>

                    {/* Quick Action Bar */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.quickActionBar}
                    >
                      {canCallUser ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          disabled={!hasPrimaryPhone}
                          onPress={() => handleCallPress(detailOpp)}
                          style={[
                            styles.quickPillPrimary,
                            !hasPrimaryPhone && styles.quickPillDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Call User"
                        >
                          <PhoneIcon size={14} color={colors.textWhite} />
                          <Text style={styles.quickPillPrimaryText}>Call User</Text>
                        </TouchableOpacity>
                      ) : null}

                      {canReschedule ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          disabled={isDetailLocked}
                          onPress={() =>
                            launchSubSheetFromDetail((opp) => openRescheduleSheet(opp))
                          }
                          style={[
                            styles.quickPillOutline,
                            isDetailLocked && styles.quickPillDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Reschedule"
                        >
                          <ClockIcon size={14} color="#D97706" />
                          <Text style={styles.quickPillOutlineText}>Reschedule</Text>
                        </TouchableOpacity>
                      ) : null}

                      {canEdit ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          disabled={isDetailLocked}
                          onPress={() =>
                            launchSubSheetFromDetail((opp) => openStatusSheet(opp))
                          }
                          style={[
                            styles.quickPillOutline,
                            isDetailLocked && styles.quickPillDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Status or Deal"
                        >
                          <CheckCircleIcon size={14} color={colors.primary} />
                          <Text style={styles.quickPillOutlineText}>Status / Deal</Text>
                        </TouchableOpacity>
                      ) : null}

                      {canTransfer ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          disabled={isDetailLocked}
                          onPress={() =>
                            launchSubSheetFromDetail((opp) => openTransferSheet(opp))
                          }
                          style={[
                            styles.quickPillOutline,
                            isDetailLocked && styles.quickPillDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Transfer"
                        >
                          <UserOutlineIcon size={14} color="#0284C7" />
                          <Text style={styles.quickPillOutlineText}>Transfer</Text>
                        </TouchableOpacity>
                      ) : null}

                      {canReopenDetail ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={() => handleReopen(detailOpp)}
                          style={styles.quickPillAmber}
                          accessibilityRole="button"
                          accessibilityLabel="Reopen Opportunity"
                        >
                          <RotateCcwIcon size={14} color={colors.textWhite} />
                          <Text style={styles.quickPillAmberText}>Reopen</Text>
                        </TouchableOpacity>
                      ) : null}

                      {canEdit ? (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          disabled={isDetailLocked}
                          onPress={() =>
                            launchSubSheetFromDetail((opp) => openFormSheet(opp))
                          }
                          style={[
                            styles.quickPillOutline,
                            isDetailLocked && styles.quickPillDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Edit Opportunity"
                        >
                          <LayersIcon size={14} color={colors.textSecondary} />
                          <Text style={styles.quickPillOutlineText}>Edit</Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={() => {
                          setDetailHistoryOpen(true);
                          setTimeout(() => {
                            detailScrollRef.current?.scrollTo({
                              y: Math.max(detailHistoryYRef.current - 16, 0),
                              animated: true,
                            });
                          }, 80);
                        }}
                        style={styles.quickPillOutline}
                        accessibilityRole="button"
                        accessibilityLabel={`History ${timelineEntries.length}`}
                      >
                        <ClockIcon size={14} color={colors.textSecondary} />
                        <Text style={styles.quickPillOutlineText}>
                          History ({timelineEntries.length})
                        </Text>
                      </TouchableOpacity>
                    </ScrollView>

                    {/* 1. CLIENT & CONTACT */}
                    <View style={styles.dossierSectionCard}>
                      <View style={styles.dossierCardHeader}>
                        <UserOutlineIcon size={14} color={colors.primary} />
                        <Text style={styles.dossierCardTitle}>CLIENT & CONTACT</Text>
                      </View>

                      <View style={styles.dossierContactRows}>
                        <View style={styles.dossierIconRow}>
                          <PhoneIcon size={14} color={colors.textMuted} />
                          <View style={styles.dossierPhoneWrap}>
                            {hasPrimaryPhone ? (
                              <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() =>
                                  handleDialNumber(detailOpp.mobile, detailOpp)
                                }
                              >
                                <Text style={styles.dossierPhonePrimary}>
                                  {detailOpp.mobile}
                                </Text>
                              </TouchableOpacity>
                            ) : (
                              <Text style={styles.dossierMutedValue}>
                                {detailOpp.mobile || 'No phone provided'}
                              </Text>
                            )}

                            {detailOpp.alternate_mobile ? (
                              hasAltPhone ? (
                                <TouchableOpacity
                                  activeOpacity={0.75}
                                  onPress={() =>
                                    handleDialNumber(
                                      detailOpp.alternate_mobile,
                                      detailOpp
                                    )
                                  }
                                >
                                  <Text style={styles.dossierPhoneAlt}>
                                    / {detailOpp.alternate_mobile}
                                  </Text>
                                </TouchableOpacity>
                              ) : (
                                <Text style={styles.dossierPhoneAltMuted}>
                                  / {detailOpp.alternate_mobile}
                                </Text>
                              )
                            ) : null}
                          </View>
                        </View>

                        {detailOpp.email ? (
                          <View style={styles.dossierIconRow}>
                            <MailIcon size={14} color={colors.textMuted} />
                            <Text style={styles.dossierBodyValue}>
                              {detailOpp.email}
                            </Text>
                          </View>
                        ) : null}

                        {detailOpp.address ? (
                          <View style={styles.dossierIconRowTop}>
                            <MapPinIcon size={14} color={colors.textMuted} />
                            <Text style={styles.dossierBodyValue}>
                              {detailOpp.address}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.dossierContactPillsRow}>
                          <View style={styles.customerTypeTag}>
                            <Text style={styles.customerTypeTagText}>
                              {isInvestor ? 'Investor' : 'End User'}
                            </Text>
                          </View>
                          <View style={styles.callsLoggedTag}>
                            <Text style={styles.callsLoggedTagText}>
                              Calls Logged: {detailOpp.calls_status ?? 0}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* 2. PROPERTY & BUDGET (2-column grid) */}
                    <View style={styles.dossierSectionCard}>
                      <View style={styles.dossierCardHeader}>
                        <Text style={styles.rupeeHeaderGlyph}>₹</Text>
                        <Text style={styles.dossierCardTitle}>PROPERTY & BUDGET</Text>
                      </View>

                      <View style={styles.dossierGridRow}>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>CATEGORY</Text>
                          <Text style={styles.dossierFieldValueStrong}>
                            {getCategoryLabel(detailOpp.looking_type)} •{' '}
                            {getSubcategoryLabel(
                              detailOpp.looking_type,
                              detailOpp.looking_subcat_type
                            )}
                          </Text>
                        </View>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>BUDGET</Text>
                          <Text style={styles.dossierBudgetHighlight}>
                            {formatBudgetRange(
                              detailOpp.budget_from,
                              detailOpp.budget_to
                            )}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.dossierGridRow}>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>AREA</Text>
                          <Text style={styles.dossierFieldValue}>
                            {detailOpp.area_from || detailOpp.area_to
                              ? `${detailOpp.area_from || 0} – ${detailOpp.area_to || 0} ${detailOpp.area_unit || 'Sq.Ft'}`
                              : 'Any'}
                          </Text>
                        </View>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>SPECS</Text>
                          <Text style={styles.dossierFieldValue}>
                            {detailOpp.bhk && detailOpp.bhk > 0
                              ? `${detailOpp.bhk} BHK`
                              : 'Any BHK'}
                            {detailOpp.furnishing ? ` • ${detailOpp.furnishing}` : ''}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.dossierGridRow}>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>AGE / LOAN</Text>
                          <Text style={styles.dossierFieldValue}>
                            {detailOpp.property_age || 'Any'} • Loan:{' '}
                            {detailOpp.loanable || 'MAYBE'}
                          </Text>
                        </View>
                        <View style={styles.dossierGridCell}>
                          <Text style={styles.dossierFieldLabel}>NEXT FOLLOW-UP</Text>
                          <Text style={styles.dossierFieldValue}>
                            {formatDateTime(detailOpp.followup_datetime)}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* 3. PREFERRED LOCALITIES */}
                    <View style={styles.dossierSectionCard}>
                      <View style={styles.dossierCardHeader}>
                        <MapPinIcon size={14} color={colors.primary} />
                        <Text style={styles.dossierCardTitle}>
                          PREFERRED LOCALITIES ({detailLocations.length})
                        </Text>
                      </View>

                      {detailLocations.length > 0 ? (
                        <View style={styles.dossierLocalitiesWrap}>
                          {detailLocations.map((loc, idx) => {
                            const hasCoords =
                              loc.latitude !== null &&
                              loc.latitude !== undefined &&
                              loc.longitude !== null &&
                              loc.longitude !== undefined &&
                              Number.isFinite(Number(loc.latitude)) &&
                              Number.isFinite(Number(loc.longitude));

                            return (
                              <TouchableOpacity
                                key={`${loc.locality_name}-${idx}`}
                                activeOpacity={hasCoords ? 0.75 : 1}
                                disabled={!hasCoords}
                                onPress={() => handleOpenLocalityMap(loc)}
                                style={[
                                  styles.dossierLocalityChip,
                                  hasCoords && styles.dossierLocalityChipInteractive,
                                ]}
                                accessibilityRole={hasCoords ? 'button' : 'text'}
                                accessibilityLabel={`${loc.locality_name} (${loc.radius_km ?? 10} km)`}
                              >
                                <Text style={styles.dossierLocalityName}>
                                  {loc.locality_name}
                                </Text>
                                <Text style={styles.dossierLocalityRadius}>
                                  ({loc.radius_km ?? 10} km)
                                </Text>
                                {hasCoords ? (
                                  <Text style={styles.dossierLocalityMapLink}>↗</Text>
                                ) : null}
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      ) : (
                        <Text style={styles.dossierEmptyItalic}>
                          No preferred localities specified.
                        </Text>
                      )}
                    </View>

                    {/* 4. ASSIGNMENT & REMARKS */}
                    <View style={styles.dossierSectionCard}>
                      <View style={styles.dossierCardHeader}>
                        <ShieldCheckIcon size={14} color={colors.primary} />
                        <Text style={styles.dossierCardTitle}>
                          ASSIGNMENT & REMARKS
                        </Text>
                      </View>

                      <View style={styles.dossierKvRows}>
                        <View style={styles.dossierKvRow}>
                          <Text style={styles.dossierKvLabel}>Assigned Staff:</Text>
                          <Text style={styles.dossierKvValue}>
                            {detailOpp.assigned_to_name ||
                              detailOpp.assigned_to ||
                              'Unassigned'}
                          </Text>
                        </View>

                        <View style={styles.dossierKvRow}>
                          <Text style={styles.dossierKvLabel}>Franchise Outlet:</Text>
                          <Text style={styles.dossierKvValue}>
                            {detailOpp.franchise_name ||
                              (detailOpp.assign_franch_id &&
                              detailOpp.assign_franch_id > 0
                                ? `#${detailOpp.assign_franch_id}`
                                : 'Central Desk')}
                          </Text>
                        </View>

                        {detailOpp.current_update ||
                        detailOpp.last_remark ||
                        detailOpp.remark ? (
                          <View style={styles.dossierRemarksBox}>
                            {detailOpp.current_update ? (
                              <Text style={styles.dossierRemarkLine}>
                                <Text style={styles.dossierRemarkBold}>Update: </Text>
                                {detailOpp.current_update}
                              </Text>
                            ) : null}
                            {detailOpp.last_remark || detailOpp.remark ? (
                              <Text style={styles.dossierRemarkLine}>
                                <Text style={styles.dossierRemarkBold}>Remark: </Text>
                                {detailOpp.last_remark || detailOpp.remark}
                              </Text>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    </View>

                    {/* Conditional DEAL & REGISTRY SCHEDULE Card */}
                    {showDealScheduleCard ? (
                      <View style={styles.dealScheduleCard}>
                        <View style={styles.dealScheduleHeader}>
                          <View style={styles.dealScheduleTitleRow}>
                            <CalendarIcon size={14} color="#047857" />
                            <Text style={styles.dealScheduleTitle}>
                              DEAL & REGISTRY SCHEDULE
                            </Text>
                          </View>

                          <View style={styles.dealInventoryBadge}>
                            <Text style={styles.dealInventoryBadgeText}>
                              {detailOpp.is_propira_property
                                ? 'Propira Inventory'
                                : 'External Property'}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.dossierGridRow}>
                          <View style={styles.dossierGridCell}>
                            <Text style={styles.dossierFieldLabel}>DEAL DATE</Text>
                            <Text style={styles.dossierFieldValueStrong}>
                              {formatDateTime(detailOpp.deal_date)}
                            </Text>
                          </View>
                          <View style={styles.dossierGridCell}>
                            <Text style={styles.dossierFieldLabel}>REGISTRY DATE</Text>
                            <Text style={styles.dossierFieldValueStrong}>
                              {formatDateTime(detailOpp.registry_date)}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.dealPropertyMeta}>
                          <Text style={styles.dossierFieldLabel}>PROPERTY</Text>
                          <Text style={styles.dossierFieldValueStrong}>
                            {detailOpp.matched_property_code ||
                              (detailOpp.matched_property_id
                                ? `#${detailOpp.matched_property_id}`
                                : 'External')}
                          </Text>
                        </View>

                        {detailOpp.deal_property_address ? (
                          <Text style={styles.dealAddressLine}>
                            <Text style={styles.dossierRemarkBold}>Address: </Text>
                            {detailOpp.deal_property_address}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Collapsible Activity & Reschedule Timeline Card */}
                    <View
                      onLayout={(e) => {
                        detailHistoryYRef.current = e.nativeEvent.layout.y;
                      }}
                      style={styles.timelineCard}
                    >
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setDetailHistoryOpen((prev) => !prev)}
                        style={styles.timelineHeaderBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Activity and Reschedule Timeline ${timelineEntries.length}`}
                      >
                        <View style={styles.timelineHeaderLeft}>
                          <ClockIcon size={15} color={colors.primary} />
                          <Text style={styles.timelineHeaderTitle}>
                            Activity & Reschedule Timeline ({timelineEntries.length})
                          </Text>
                        </View>
                        <View
                          style={
                            detailHistoryOpen ? styles.chevronRotated : undefined
                          }
                        >
                          <ChevronDownIcon size={16} color={colors.textSecondary} />
                        </View>
                      </TouchableOpacity>

                      {detailHistoryOpen ? (
                        <View style={styles.timelineBody}>
                          {timelineEntries.length === 0 ? (
                            <Text style={styles.dossierEmptyItalic}>
                              No activity logged yet.
                            </Text>
                          ) : (
                            timelineEntries.map((entry, idx) => {
                              const isLast = idx === timelineEntries.length - 1;
                              return (
                                <View
                                  key={entry.id}
                                  style={[
                                    styles.timelineEntryRow,
                                    !isLast && styles.timelineEntryBorder,
                                  ]}
                                >
                                  <View
                                    style={[
                                      styles.timelineDot,
                                      entry.kind === 'reschedule'
                                        ? styles.timelineDotReschedule
                                        : styles.timelineDotActivity,
                                    ]}
                                  />
                                  <View style={styles.timelineEntryContent}>
                                    <View style={styles.timelineEntryTopRow}>
                                      <Text style={styles.timelineEntryTitle}>
                                        {entry.title}
                                      </Text>
                                      <Text style={styles.timelineEntryTime}>
                                        {formatDateTime(entry.created_at)}
                                      </Text>
                                    </View>

                                    {entry.extra ? (
                                      <Text style={styles.timelineEntryExtra}>
                                        {entry.extra}
                                      </Text>
                                    ) : null}

                                    {entry.note ? (
                                      <Text style={styles.timelineEntryNote}>
                                        {entry.note}
                                      </Text>
                                    ) : null}

                                    {entry.actor ? (
                                      <Text style={styles.timelineEntryActor}>
                                        By: {entry.actor}
                                      </Text>
                                    ) : null}
                                  </View>
                                </View>
                              );
                            })
                          )}
                        </View>
                      ) : null}
                    </View>
                  </>
                );
              })()}
            </ScrollView>
          ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerEmpty: {
    flex: 1,
  },
  addBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 11,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 4,
  },
  addBtnText: {
    color: colors.textWhite,
    fontSize: 13,
    fontWeight: '800',
  },
  controlsWrap: {
    backgroundColor: colors.card,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 12,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#EAEEF3',
  },
  searchPad: {
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  tabChipContent: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#B91C1C',
    fontWeight: '500',
  },
  retryLink: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.primary,
    borderRadius: 8,
  },
  retryText: {
    color: colors.textWhite,
    fontSize: 12,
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
    color: colors.textSecondary,
    fontWeight: '500',
  },
  listContent: {
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 12,
  },
  listEmptyGrow: {
    flexGrow: 1,
  },
  kpiSection: {
    marginBottom: 4,
    marginHorizontal: -16,
  },
  kpiScroll: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 10,
  },
  kpiCard: {
    width: 146,
    minHeight: 92,
  },
  kpiCardActive: {
    borderColor: colors.primary,
    backgroundColor: '#FFF5F5',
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
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  codeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  typePill: {
    backgroundColor: colors.borderLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  investorPill: {
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  investorPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
  },
  statusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  identityBlock: {
    flex: 1,
    gap: 2,
  },
  viewDetailsPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  viewDetailsPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  mobileText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  summaryBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 8,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  budgetText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  specBadge: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  specText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  locText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    flex: 1,
  },
  locMuted: {
    fontSize: 12,
    color: colors.textMuted,
    flex: 1,
  },
  matchBadge: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  matchBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  assigneeText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    flex: 1,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  datePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
  },
  datePillWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  datePillWarnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  createdText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 5,
    borderWidth: 1,
  },
  actionDisabled: {
    opacity: 0.45,
  },
  callBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  callBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  secondaryActionBtn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  reopenBtn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  reopenBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  moreActionBtn: {
    backgroundColor: colors.background,
    borderColor: colors.border,
  },
  moreActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  formWrap: {
    gap: 10,
    paddingBottom: 8,
  },
  modalErrorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 10,
  },
  modalErrorText: {
    fontSize: 12,
    color: '#B91C1C',
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 78,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
    gap: 6,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smallChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  smallChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  smallChipTextActive: {
    color: colors.textWhite,
  },
  inlinePills: {
    flexDirection: 'row',
    gap: 8,
  },
  choicePill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choicePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  choicePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  choicePillTextActive: {
    color: colors.textWhite,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  switchSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  assigneeList: {
    gap: 8,
  },
  emptyAssigneesText: {
    fontSize: 13,
    color: colors.textMuted,
    paddingVertical: 8,
  },
  assigneeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  assigneeRowActive: {
    borderColor: colors.primary,
    backgroundColor: '#FEF2F2',
  },
  assigneeInfo: {
    flex: 1,
    paddingRight: 8,
  },
  assigneeRowName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  assigneeRowRole: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  assigneeChipRow: {
    gap: 8,
    paddingVertical: 2,
  },
  submitBtn: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textWhite,
  },
  relatedLoader: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  relatedList: {
    gap: 10,
    paddingBottom: 8,
  },
  relatedCard: {
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  relatedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  relatedCode: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  relatedPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  relatedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  relatedLoc: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  reasonPill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  reasonText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  selectDealBtn: {
    marginTop: 4,
    minHeight: 38,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectDealBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  formModalSheet: {
    maxHeight: '92%',
  },
  hydratingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  hydratingBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    marginBottom: 2,
  },
  sectionHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: colors.primary,
    textTransform: 'uppercase',
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(206, 0, 0, 0.16)',
  },
  inrHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    marginTop: 2,
  },
  presetCityChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetCityChipAdded: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  presetCityChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  presetCityChipTextAdded: {
    color: colors.primary,
  },
  localityListWrap: {
    gap: 10,
  },
  localityCard: {
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: 8,
  },
  localityTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  localityNameInput: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.textPrimary,
  },
  localityRemoveBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  localityRemoveText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  suggestionsBox: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  suggestionItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  suggestionText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  threeColRow: {
    flexDirection: 'row',
    gap: 8,
  },
  thirdCol: {
    flex: 1,
    gap: 4,
  },
  miniFieldLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  miniInput: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    color: colors.textPrimary,
  },
  addLocalityBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  addLocalityBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  clearPresetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  clearPresetChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  formFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  cancelFooterBtn: {
    paddingHorizontal: 18,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelFooterBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  submitFooterBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailModalScreen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  detailHeaderCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeaderCloseText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  detailBodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  detailScrollContent: {
    padding: 16,
    gap: 14,
  },
  detailErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  detailErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: '#B91C1C',
  },
  dossierHeaderCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
    ...shadows.card,
  },
  dossierBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  dossierCodePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: 'rgba(206, 0, 0, 0.1)',
  },
  dossierCodePillText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.3,
  },
  dossierLeadChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dossierLeadChipDisabled: {
    opacity: 0.75,
  },
  dossierLeadChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dossierTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  dossierTitleCol: {
    flex: 1,
    minWidth: 190,
    gap: 3,
  },
  dossierContactName: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  dossierSubtitleText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    lineHeight: 17,
  },
  propertiesFoundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: '#059669',
    alignSelf: 'flex-start',
  },
  propertiesFoundBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textWhite,
  },
  lockWarningBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  lockWarningLeft: {
    flex: 1,
    minWidth: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockWarningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
    lineHeight: 17,
  },
  reopenNowBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#D97706',
  },
  reopenNowBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  quickActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  quickPillPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  quickPillPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  quickPillAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
  },
  quickPillAmberText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  quickPillOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickPillOutlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  quickPillDisabled: {
    opacity: 0.45,
  },
  dossierSectionCard: {
    backgroundColor: colors.card,
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 11,
  },
  dossierCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  rupeeHeaderGlyph: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  dossierCardTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.primary,
    textTransform: 'uppercase',
  },
  dossierContactRows: {
    gap: 8,
  },
  dossierIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dossierIconRowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  dossierPhoneWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  dossierPhonePrimary: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  dossierPhoneAlt: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dossierPhoneAltMuted: {
    fontSize: 13,
    color: colors.textMuted,
  },
  dossierBodyValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
    lineHeight: 18,
  },
  dossierMutedValue: {
    fontSize: 13,
    color: colors.textMuted,
  },
  dossierContactPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  customerTypeTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: colors.borderLight,
  },
  customerTypeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  callsLoggedTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  callsLoggedTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dossierGridRow: {
    flexDirection: 'row',
    gap: 12,
  },
  dossierGridCell: {
    flex: 1,
    gap: 2,
  },
  dossierFieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  dossierFieldValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    lineHeight: 18,
  },
  dossierFieldValueStrong: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    lineHeight: 18,
  },
  dossierBudgetHighlight: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
    lineHeight: 18,
  },
  dossierLocalitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dossierLocalityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dossierLocalityChipInteractive: {
    borderColor: '#FECACA',
    backgroundColor: '#FFFBFB',
  },
  dossierLocalityName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dossierLocalityRadius: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  dossierLocalityMapLink: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    marginLeft: 1,
  },
  dossierEmptyItalic: {
    fontSize: 12,
    fontStyle: 'italic',
    color: colors.textMuted,
  },
  dossierKvRows: {
    gap: 7,
  },
  dossierKvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dossierKvLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  dossierKvValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dossierRemarksBox: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 4,
  },
  dossierRemarkLine: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    lineHeight: 18,
  },
  dossierRemarkBold: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dealScheduleCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    gap: 10,
  },
  dealScheduleHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dealScheduleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dealScheduleTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#047857',
    textTransform: 'uppercase',
  },
  dealInventoryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#059669',
  },
  dealInventoryBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textWhite,
  },
  dealPropertyMeta: {
    gap: 2,
  },
  dealAddressLine: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    lineHeight: 18,
  },
  timelineCard: {
    backgroundColor: colors.card,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  timelineHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: colors.background,
  },
  timelineHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  timelineHeaderTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  chevronRotated: {
    transform: [{ rotate: '180deg' }],
  },
  timelineBody: {
    padding: 14,
    gap: 12,
  },
  timelineEntryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineEntryBorder: {
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  timelineDotActivity: {
    backgroundColor: colors.primary,
  },
  timelineDotReschedule: {
    backgroundColor: '#F59E0B',
  },
  timelineEntryContent: {
    flex: 1,
    gap: 3,
  },
  timelineEntryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineEntryTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  timelineEntryTime: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  timelineEntryExtra: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  timelineEntryNote: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    lineHeight: 17,
  },
  timelineEntryActor: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
});

export default OpportunitiesScreen;
