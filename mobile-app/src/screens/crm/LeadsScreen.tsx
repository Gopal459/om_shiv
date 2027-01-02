import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Linking,
  Alert,
  TextInput,
  StatusBar,
  Image,
} from 'react-native';
import { useFocusEffect, useNavigation, CompositeNavigationProp } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { apiClient, resolveMediaUrl } from '../../api/client';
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
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  StatusBadge,
  StatusTone,
  EmptyState,
  ActionSheetModal,
} from '../../components/ui';
import {
  PhoneIcon,
  MapPinIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  LeadsTabIcon,
  PipelineTabIcon,
} from '../../components/CrmIcons';
import { DARK_BRAND_BG } from '../../components/ui/ScreenHeader';
import { ChevronRightIcon, ClockIcon } from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;
const VILLA_THUMB = require('../../assets/lead_thumb_villa.jpg');
const APARTMENT_THUMB = require('../../assets/lead_thumb_apartment.jpg');

const WhatsAppActionIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = '#15803D',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 3a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.7-1.2A8.8 8.8 0 1 0 12 3Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9.4 8.9c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.5c.1.2 0 .4-.1.6l-.5.6c.4.8 1.1 1.5 1.9 1.9l.6-.5c.2-.1.4-.2.6-.1l1.5.6c.3.1.4.3.4.5v.5c0 .3 0 .5-.4.7-.5.3-1.3.4-2.1.1-1.9-.6-3.7-2.4-4.3-4.3-.3-.8-.2-1.6.1-2.1Z"
      fill={color}
    />
  </Svg>
);

type LeadsNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'LeadsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

type LeadTypeKey = 'ALL' | 'BUY' | 'RENT' | 'PG';
type StageKey = 'ALL' | 'NEW' | 'CONTACTED' | 'SITE_VISIT' | 'NEGOTIATION' | 'CLOSED' | 'LOST';

export interface KanbanLeadItem {
  leads_id: number;
  lead_unique_id: string;
  contact_name: string;
  mobile: string;
  email?: string | null;
  address?: string | null;
  lead_type: string;
  rating?: number; // 1-Hot, 2-Warm, 3-Cold
  temperature?: string;
  lead_status: number;
  stage: number | string;
  property_address?: string | null;
  deal_final_price?: number | null;
  lead_remark?: string | null;
  created_date?: string | null;
  requirement_title?: string | null;
  source_name?: string | null;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  followup_datetime?: string | null;
  current_update?: string | null;
  status_label?: string | null;
  linked_property?: {
    property_id: number;
    propertyid_no: string;
    title: string;
    expected_price: number;
    location?: string | null;
    public_url?: string;
    image_url?: string | null;
    thumbnail_url?: string | null;
  } | null;
  _stageBucket?: StageKey;
}

interface KanbanBoardResponse {
  new?: KanbanLeadItem[];
  in_progress?: KanbanLeadItem[];
  site_visit?: KanbanLeadItem[];
  qualified?: KanbanLeadItem[];
  converted?: KanbanLeadItem[];
  disqualified?: KanbanLeadItem[];
}

const STAGE_BUCKETS: Array<{
  key: Exclude<StageKey, 'ALL'>;
  apiField: keyof KanbanBoardResponse;
  label: string;
  tone: StatusTone;
}> = [
  { key: 'NEW', apiField: 'new', label: 'New', tone: 'info' },
  { key: 'CONTACTED', apiField: 'in_progress', label: 'Contacted', tone: 'purple' },
  { key: 'SITE_VISIT', apiField: 'site_visit', label: 'Site Visit', tone: 'info' },
  { key: 'NEGOTIATION', apiField: 'qualified', label: 'Negotiation', tone: 'warning' },
  { key: 'CLOSED', apiField: 'converted', label: 'Closed', tone: 'success' },
  { key: 'LOST', apiField: 'disqualified', label: 'Lost', tone: 'danger' },
];

const EMPTY_BOARD: Record<Exclude<StageKey, 'ALL'>, KanbanLeadItem[]> = {
  NEW: [],
  CONTACTED: [],
  SITE_VISIT: [],
  NEGOTIATION: [],
  CLOSED: [],
  LOST: [],
};

function getTempMeta(lead: KanbanLeadItem): { label: string; tone: StatusTone } | null {
  const temp = (lead.temperature || '').toUpperCase();
  if (temp === 'HOT' || lead.rating === 1) return { label: 'HOT', tone: 'danger' };
  if (temp === 'WARM' || lead.rating === 2) return { label: 'WARM', tone: 'warning' };
  if (temp === 'COLD' || lead.rating === 3) return { label: 'COLD', tone: 'neutral' };
  return null;
}

function getStageMeta(stageKey?: StageKey): { label: string; tone: StatusTone } {
  const found = STAGE_BUCKETS.find((b) => b.key === stageKey);
  return found ? { label: found.label, tone: found.tone } : { label: 'New', tone: 'info' };
}

function normalizeKanbanResponse(raw: unknown): Record<Exclude<StageKey, 'ALL'>, KanbanLeadItem[]> {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_BOARD };
  }

  if (Array.isArray(raw)) {
    const bucketed: Record<Exclude<StageKey, 'ALL'>, KanbanLeadItem[]> = {
      NEW: [],
      CONTACTED: [],
      SITE_VISIT: [],
      NEGOTIATION: [],
      CLOSED: [],
      LOST: [],
    };
    for (const item of raw as KanbanLeadItem[]) {
      const stageStr = String(item.stage || item.status_label || '').toUpperCase();
      if (stageStr.includes('LOST') || stageStr.includes('DISQUAL') || item.lead_status === 2) {
        bucketed.LOST.push({ ...item, _stageBucket: 'LOST' });
      } else if (stageStr.includes('CONVERT') || stageStr.includes('CLOSED') || item.lead_status === 5) {
        bucketed.CLOSED.push({ ...item, _stageBucket: 'CLOSED' });
      } else if (stageStr.includes('QUALIF') || stageStr.includes('NEGOT') || item.lead_status === 4) {
        bucketed.NEGOTIATION.push({ ...item, _stageBucket: 'NEGOTIATION' });
      } else if (stageStr.includes('SITE_VISIT') || stageStr.includes('VISIT')) {
        bucketed.SITE_VISIT.push({ ...item, _stageBucket: 'SITE_VISIT' });
      } else if (stageStr.includes('CONNECT') || stageStr.includes('PROGRESS') || item.lead_status === 1) {
        bucketed.CONTACTED.push({ ...item, _stageBucket: 'CONTACTED' });
      } else {
        bucketed.NEW.push({ ...item, _stageBucket: 'NEW' });
      }
    }
    return bucketed;
  }

  const obj = raw as KanbanBoardResponse;
  const result: Record<Exclude<StageKey, 'ALL'>, KanbanLeadItem[]> = {
    NEW: [],
    CONTACTED: [],
    SITE_VISIT: [],
    NEGOTIATION: [],
    CLOSED: [],
    LOST: [],
  };

  for (const b of STAGE_BUCKETS) {
    const list = safeList<KanbanLeadItem>(obj[b.apiField]);
    result[b.key] = list.map((item) => ({ ...item, _stageBucket: b.key }));
  }

  return result;
}

export const LeadsScreen: React.FC = () => {
  const navigation = useNavigation<LeadsNavigationProp>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  // Permission checks
  const canAccessLeads = hasPermission(user, 'leads');
  const canBuy = hasSubmenuAccess(user, 'leads', 'menu_buy', ['view_all', 'view_assigned']);
  const canRent = hasSubmenuAccess(user, 'leads', 'menu_rent', ['view_all', 'view_assigned']);
  const canPg = hasSubmenuAccess(user, 'leads', 'menu_pg', ['view_all', 'view_assigned']);
  const canCall = hasPermission(user, 'leads', 'call_log');
  const canWhatsApp = hasPermission(user, 'leads', 'whatsapp');
  const canCreate = hasPermission(user, 'leads', 'create');

  const allowedTypes = useMemo<LeadTypeKey[]>(() => {
    const types: LeadTypeKey[] = [];
    if (canBuy) types.push('BUY');
    if (canRent) types.push('RENT');
    if (canPg) types.push('PG');
    if (types.length > 1) return ['ALL', ...types];
    if (types.length === 1) return types;
    return ['ALL', 'BUY', 'RENT', 'PG'];
  }, [canBuy, canRent, canPg]);

  const [leadType, setLeadType] = useState<LeadTypeKey>(allowedTypes[0] || 'ALL');
  const [selectedStage, setSelectedStage] = useState<StageKey>('ALL');
  const [tempFilter, setTempFilter] = useState<'ALL' | 'HOT' | 'WARM' | 'COLD'>('ALL');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [board, setBoard] = useState<Record<Exclude<StageKey, 'ALL'>, KanbanLeadItem[]>>(EMPTY_BOARD);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Lead modal state (100% parity with web CreateLeadModal)
  const LEAD_SOURCES = useMemo(
    () => [
      { id: 1, name: 'Website Inbound Inquiry' },
      { id: 2, name: 'Builder Project Landing' },
      { id: 3, name: 'Franchisee / Agent Direct' },
      { id: 4, name: 'Request a Callback Form' },
      { id: 5, name: 'Report a Problem Form' },
      { id: 6, name: 'Bulk CSV / Portal Import' },
      { id: 7, name: 'Newspaper Advertisement' },
      { id: 8, name: 'Facebook Ad Campaign' },
      { id: 9, name: 'Google Search Ad' },
      { id: 10, name: 'Poster & Hoarding' },
      { id: 11, name: 'Direct Incoming Call' },
      { id: 12, name: 'Office Walk-in' },
      { id: 13, name: 'YouTube Channel' },
      { id: 14, name: 'Instagram Reel / Post' },
      { id: 15, name: 'WhatsApp Business' },
      { id: 16, name: 'Referral / Channel Partner' },
      { id: 17, name: 'MagicBricks Sync' },
      { id: 18, name: '99acres Sync' },
      { id: 19, name: 'Housing.com Sync' },
      { id: 20, name: 'SMS Marketing Blast' },
      { id: 21, name: 'Email Newsletter' },
      { id: 22, name: 'Property Expo / Exhibition' },
      { id: 23, name: 'Telecaller Cold Outreach' },
      { id: 24, name: 'Other Inbound Source' },
    ],
    [],
  );

  const [createVisible, setCreateVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newType, setNewType] = useState<'BUY' | 'RENT' | 'PG'>('BUY');
  const [newCustomerType, setNewCustomerType] = useState<'USER' | 'INVESTOR' | 'BROKER'>('USER');
  const [newAssignedTo, setNewAssignedTo] = useState('');
  const [assignees, setAssignees] = useState<
    Array<{ employee_id: string; name: string; role_name?: string | null }>
  >([]);
  const [assigneePickerOpen, setAssigneePickerOpen] = useState(false);
  const [newSourceId, setNewSourceId] = useState<number>(1);
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [newRefType, setNewRefType] = useState<'' | 'Client' | 'Relative' | 'Employee'>('');
  const [newRefName, setNewRefName] = useState('');
  const [newRefMobile, setNewRefMobile] = useState('');
  const [newLocality, setNewLocality] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newBudgetUnit, setNewBudgetUnit] = useState<'Thousand' | 'Lakh' | 'Crore' | 'Rupees'>('Lakh');
  const [newRemark, setNewRemark] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const computedBudgetRupees = useMemo(() => {
    const num = parseFloat(newBudget.replace(/[^0-9.]/g, ''));
    if (!newBudget.trim() || !Number.isFinite(num) || num <= 0) return 0;
    const mult =
      newBudgetUnit === 'Crore'
        ? 10_000_000
        : newBudgetUnit === 'Lakh'
          ? 100_000
          : newBudgetUnit === 'Thousand'
            ? 1_000
            : 1;
    return Math.round(num * mult);
  }, [newBudget, newBudgetUnit]);

  const formattedBudgetPreview = useMemo(() => {
    if (computedBudgetRupees <= 0) return '';
    if (computedBudgetRupees >= 10_000_000) {
      return `₹ ${Number((computedBudgetRupees / 10_000_000).toFixed(2))} Crore`;
    }
    if (computedBudgetRupees >= 100_000) {
      return `₹ ${Number((computedBudgetRupees / 100_000).toFixed(2))} Lakh`;
    }
    return `₹ ${computedBudgetRupees.toLocaleString('en-IN')}`;
  }, [computedBudgetRupees]);

  useEffect(() => {
    if (!createVisible || assignees.length > 0) return;
    let active = true;
    apiClient
      .get(ADMIN_ENDPOINTS.LEADS.ASSIGNEES)
      .then((res) => {
        if (!active) return;
        const rows = safeList<{ employee_id: string; name: string; role_name?: string | null }>(res.data);
        setAssignees(rows);
      })
      .catch(() => {
        // Non-blocking fallback to Unassigned desk
      });
    return () => {
      active = false;
    };
  }, [createVisible, assignees.length]);

  const hasLoadedRef = useRef(false);
  const isFirstFocusRef = useRef(true);

  // Ensure leadType stays within allowedTypes
  useEffect(() => {
    if (!allowedTypes.includes(leadType)) {
      setLeadType(allowedTypes[0] || 'ALL');
    }
  }, [allowedTypes, leadType]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchLeads = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessLeads) {
        setLoading(false);
        return;
      }

      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string> = {};
        if (leadType !== 'ALL') {
          params.type = leadType.toLowerCase();
        }
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }

        const res = await apiClient.get(ADMIN_ENDPOINTS.LEADS.KANBAN, { params });
        const normalized = normalizeKanbanResponse(res.data);
        setBoard(normalized);
        hasLoadedRef.current = true;
      } catch (err: any) {
        const detail = err?.response?.data?.detail;
        setError(typeof detail === 'string' ? detail : 'Unable to load leads. Pull down to retry.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canAccessLeads, leadType, debouncedSearch]
  );

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  // Refresh quietly when returning from LeadDetailScreen
  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      fetchLeads({ silent: true });
    }, [fetchLeads])
  );

  const allLeads = useMemo(() => {
    const merged: KanbanLeadItem[] = [];
    for (const b of STAGE_BUCKETS) {
      merged.push(...board[b.key]);
    }
    return merged;
  }, [board]);

  const stageChips = useMemo<FilterChipItem<StageKey>[]>(() => {
    const chips: FilterChipItem<StageKey>[] = [
      { key: 'ALL', label: 'All', count: allLeads.length },
    ];
    for (const b of STAGE_BUCKETS) {
      chips.push({
        key: b.key,
        label: b.label,
        count: board[b.key].length,
      });
    }
    return chips;
  }, [allLeads.length, board]);

  const filteredLeads = useMemo(() => {
    let base = selectedStage === 'ALL' ? allLeads : board[selectedStage] || [];
    if (tempFilter !== 'ALL') {
      base = base.filter((lead) => getTempMeta(lead)?.label === tempFilter);
    }
    if (!debouncedSearch) return base;
    const q = debouncedSearch.toLowerCase();
    return base.filter((lead) => {
      const haystack = [
        lead.contact_name,
        lead.mobile,
        lead.lead_unique_id,
        lead.property_address,
        lead.address,
        lead.requirement_title,
        lead.assigned_to_name,
        lead.source_name,
        lead.lead_remark,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allLeads, board, selectedStage, tempFilter, debouncedSearch]);

  const handleCallPress = useCallback(
    async (lead: KanbanLeadItem) => {
      if (!canCall) return;
      const url = buildTelUrl(lead.mobile);
      if (!url) {
        Alert.alert('Invalid Phone Number', 'This lead does not have a valid phone number to call.');
        return;
      }
      try {
        await Linking.openURL(url);
      } catch {
        Alert.alert('Cannot Open Dialer', `Please dial ${lead.mobile} manually.`);
      }
    },
    [canCall]
  );

  const handleWhatsAppPress = useCallback(
    async (lead: KanbanLeadItem) => {
      if (!canWhatsApp) return;
      const greeting = `Hi ${lead.contact_name || 'there'}, reaching out from Propira regarding your property requirement (${lead.lead_unique_id || ''}).`;
      const url = buildWhatsAppUrl(lead.mobile, greeting);
      if (!url) {
        Alert.alert('Invalid Phone Number', 'This lead does not have a valid WhatsApp number.');
        return;
      }
      try {
        await Linking.openURL(url);
      } catch {
        Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
      }
    },
    [canWhatsApp]
  );

  const handleOpenDetail = useCallback(
    (lead: KanbanLeadItem) => {
      navigation.navigate('LeadDetail', {
        leadId: lead.lead_unique_id || lead.leads_id,
        lead,
      });
    },
    [navigation]
  );

  const openCreateModal = useCallback(() => {
    const initialType: 'BUY' | 'RENT' | 'PG' = leadType === 'ALL' ? 'BUY' : leadType;
    setCreateError(null);
    setNewName('');
    setNewMobile('');
    setNewEmail('');
    setNewAddress('');
    setNewType(initialType);
    setNewCustomerType('USER');
    setNewAssignedTo('');
    setAssigneePickerOpen(false);
    setNewSourceId(1);
    setSourcePickerOpen(false);
    setNewRefType('');
    setNewRefName('');
    setNewRefMobile('');
    setNewLocality('');
    setNewBudget('');
    setNewBudgetUnit(initialType === 'BUY' ? 'Lakh' : 'Thousand');
    setNewRemark('');
    setCreateVisible(true);
  }, [leadType]);

  const handleCreateLead = useCallback(async () => {
    if (!canCreate) return;
    setCreateError(null);

    if (!newName.trim()) {
      setCreateError('Client full name is required.');
      return;
    }
    const digits = sanitizePhone(newMobile);
    if (digits.length < 10) {
      setCreateError('Please enter a valid 10-digit mobile number.');
      return;
    }

    const showRef = newSourceId === 16;

    setCreating(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.LEADS.CREATE, {
        contact_name: newName.trim(),
        mobile: digits.slice(-10),
        email: newEmail.trim() || null,
        address: newAddress.trim() || null,
        lead_type: newType,
        customer_type: newCustomerType,
        assigned_to: newAssignedTo || null,
        lead_source_id: newSourceId,
        rating: 3,
        indv_property_address: newLocality.trim() || null,
        lead_remark: newRemark.trim() || null,
        deal_final_price: computedBudgetRupees,
        reference_type: showRef ? newRefType || null : null,
        refer_by_name: showRef ? newRefName.trim() || null : null,
        refer_by_mobile: showRef ? sanitizePhone(newRefMobile).slice(-10) || null : null,
      });
      setCreateVisible(false);
      fetchLeads({ silent: true, isRefresh: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setCreateError(typeof detail === 'string' ? detail : 'Failed to create lead. Please try again.');
    } finally {
      setCreating(false);
    }
  }, [
    canCreate,
    newName,
    newMobile,
    newEmail,
    newAddress,
    newType,
    newCustomerType,
    newAssignedTo,
    newSourceId,
    newRefType,
    newRefName,
    newRefMobile,
    newLocality,
    newRemark,
    computedBudgetRupees,
    fetchLeads,
  ]);

  const renderLeadCard = useCallback(
    ({ item }: { item: KanbanLeadItem }) => {
      const stageMeta = getStageMeta(item._stageBucket);
      const tempMeta = getTempMeta(item);
      const typeLabel = (item.lead_type || 'BUY').toUpperCase();
      const budgetVal =
        item.deal_final_price && item.deal_final_price > 0
          ? item.deal_final_price
          : item.linked_property?.expected_price && item.linked_property.expected_price > 0
            ? item.linked_property.expected_price
            : 0;
      const budgetText = budgetVal > 0 ? formatInrPrice(budgetVal) : null;
      const locationText =
        item.property_address || item.address || item.linked_property?.location || '';
      const requirementHeadline =
        item.requirement_title ||
        item.linked_property?.title ||
        item.lead_remark ||
        `Interested For ${typeLabel} Property`;
      const hasPhone = Boolean(sanitizePhone(item.mobile));

      const remoteThumb = resolveMediaUrl(
        item.linked_property?.image_url || item.linked_property?.thumbnail_url || null,
      );
      const hintText = `${requirementHeadline} ${locationText}`.toLowerCase();
      const isVillaOrPlot = /villa|house|kothi|bungalow|independent|plot|land|farm/.test(
        hintText,
      );
      const thumbSource = remoteThumb
        ? { uri: remoteThumb }
        : isVillaOrPlot
          ? VILLA_THUMB
          : APARTMENT_THUMB;

      return (
        <TouchableOpacity
          activeOpacity={0.84}
          onPress={() => handleOpenDetail(item)}
          style={[
            styles.card,
            tempMeta?.label === 'HOT' && styles.cardHotAccent,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Open lead ${item.contact_name || item.lead_unique_id}`}
        >
          {/* Top Row: Name, Temp Pill, Stage Pill & Chevron */}
          <View style={styles.cardTopRow}>
            <View style={styles.cardIdentity}>
              <View style={styles.nameRow}>
                <Text style={styles.leadName} numberOfLines={1}>
                  {item.contact_name || 'Unnamed Lead'}
                </Text>
                {tempMeta ? (
                  <StatusBadge
                    label={tempMeta.label}
                    tone={tempMeta.tone}
                    size="sm"
                    showDot={false}
                  />
                ) : null}
              </View>
              <View style={styles.metaSubRow}>
                <Text style={styles.uidText}>
                  {item.lead_unique_id || `#${item.leads_id}`}
                </Text>
                <View style={styles.dotSep} />
                <View style={styles.typePill}>
                  <Text style={styles.typePillText}>{typeLabel}</Text>
                </View>
                {item.created_date ? (
                  <>
                    <View style={styles.dotSep} />
                    <Text style={styles.dateText}>
                      {formatRelativeDate(item.created_date)}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>

            <View style={styles.stageCol}>
              <StatusBadge label={stageMeta.label} tone={stageMeta.tone} size="sm" />
              <ChevronRightIcon size={16} color="#64748B" />
            </View>
          </View>

          {/* Property Thumbnail + Requirement + Location + Crimson Budget Pill */}
          <View style={styles.summaryBox}>
            <Image
              source={thumbSource}
              style={styles.summaryThumb}
              resizeMode="cover"
            />
            <View style={styles.summaryMainCol}>
              <Text style={styles.requirementText} numberOfLines={1}>
                {requirementHeadline}
              </Text>
              <View style={styles.summaryBottomRow}>
                <View style={styles.inlineMeta}>
                  <MapPinIcon size={13} color={colors.primary} />
                  <Text style={styles.locationText} numberOfLines={1}>
                    {locationText || 'Alwar / NCR'}
                  </Text>
                </View>
                {budgetText ? (
                  <View style={styles.budgetPill}>
                    <Text style={styles.budgetText}>{budgetText}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Assignee & Source / Follow-up Row */}
          <View style={styles.footerMetaRow}>
            <View style={styles.inlineMeta}>
              <UserOutlineIcon size={13.5} color="#64748B" />
              <Text style={styles.assigneeText} numberOfLines={1}>
                {item.assigned_to_name ||
                  (item.assigned_to ? `Staff ${item.assigned_to}` : 'Unassigned')}
              </Text>
            </View>

            {item.followup_datetime ? (
              <View style={styles.followupBadge}>
                <ClockIcon size={12} color="#B45309" />
                <Text style={styles.followupText}>
                  {formatRelativeDate(item.followup_datetime)}
                </Text>
              </View>
            ) : item.source_name ? (
              <View style={styles.sourceMetaRow}>
                <PhoneIcon size={12} color="#64748B" />
                <Text style={styles.sourceText} numberOfLines={1}>
                  {item.source_name}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Action Bar: Call & WhatsApp (permission-gated) */}
          {(canCall || canWhatsApp) ? (
            <View style={styles.cardActions}>
              {canCall ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleCallPress(item)}
                  style={[
                    styles.actionBtn,
                    styles.callBtn,
                    !hasPhone && styles.actionBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${item.contact_name}`}
                >
                  <PhoneIcon size={15} color="#C8161D" />
                  <Text style={styles.callBtnText}>Call</Text>
                </TouchableOpacity>
              ) : null}

              {canWhatsApp ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleWhatsAppPress(item)}
                  style={[
                    styles.actionBtn,
                    styles.waBtn,
                    !hasPhone && styles.actionBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`WhatsApp ${item.contact_name}`}
                >
                  <WhatsAppActionIcon size={16} color="#15803D" />
                  <Text style={styles.waBtnText}>WhatsApp</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </TouchableOpacity>
      );
    },
    [canCall, canWhatsApp, handleCallPress, handleWhatsAppPress, handleOpenDetail]
  );

  if (!canAccessLeads) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Leads CRM"
          subtitle="Pipeline & Follow-ups"
        />
        <EmptyState
          title="Access Restricted"
          description="Your role does not have permission to view Leads CRM. Contact your administrator."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          style={styles.centerEmpty}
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
        title="Leads CRM"
        subtitle={`${filteredLeads.length} ${filteredLeads.length === 1 ? 'lead' : 'leads'} in view`}
        rightAction={
          canCreate ? (
            <TouchableOpacity
              onPress={openCreateModal}
              activeOpacity={0.84}
              style={styles.addBtn}
              accessibilityRole="button"
              accessibilityLabel="Create new lead"
            >
              <Text style={styles.addBtnText}>+ New</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Rounded Overlapping White Controls Panel */}
      <View style={styles.controlsSection}>
        <View style={styles.segmentTrack}>
          {allowedTypes.map((typeKey) => {
            const active = leadType === typeKey;
            const label =
              typeKey === 'ALL'
                ? 'All'
                : typeKey === 'PG'
                  ? 'PG'
                  : typeKey.charAt(0) + typeKey.slice(1).toLowerCase();
            return (
              <TouchableOpacity
                key={typeKey}
                activeOpacity={0.82}
                onPress={() => setLeadType(typeKey)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.searchFilterRow}>
          <View style={styles.searchInputFlex}>
            <SearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search name, phone, locality, ID..."
            />
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setFilterSheetOpen(true)}
            style={[
              styles.filterFunnelBtn,
              tempFilter !== 'ALL' && styles.filterFunnelBtnActive,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Filter leads by temperature"
          >
            <PipelineTabIcon size={18} color={colors.primary} />
            {tempFilter !== 'ALL' ? <View style={styles.filterActiveDot} /> : null}
          </TouchableOpacity>
        </View>

        <FilterChipBar
          items={stageChips}
          selectedKey={selectedStage}
          onSelect={setSelectedStage}
          contentContainerStyle={styles.stageChipContent}
        />
      </View>

      {/* Error Banner */}
      {error ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity onPress={() => fetchLeads({ isRefresh: true })} style={styles.retryLink}>
            <Text style={styles.retryLinkText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Leads List */}
      {loading && !refreshing ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading leads pipeline...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredLeads}
          keyExtractor={(item, index) => `${item.lead_unique_id || item.leads_id || index}`}
          renderItem={renderLeadCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 84, 96) },
            filteredLeads.length === 0 && styles.listEmptyGrow,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchLeads({ isRefresh: true })}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title={debouncedSearch ? 'No Matching Leads' : 'No Leads in This Stage'}
              description={
                debouncedSearch
                  ? `No leads matched "${debouncedSearch}". Try a different name, phone, or clear filters.`
                  : 'Leads matching your selected type and stage will appear here.'
              }
              icon={<LeadsTabIcon size={28} color={colors.primary} />}
              actionLabel={
                selectedStage !== 'ALL' || tempFilter !== 'ALL' || debouncedSearch
                  ? 'Clear Filters'
                  : canCreate
                  ? 'Create Lead'
                  : undefined
              }
              onAction={
                selectedStage !== 'ALL' || tempFilter !== 'ALL' || debouncedSearch
                  ? () => {
                      setSelectedStage('ALL');
                      setTempFilter('ALL');
                      setSearchQuery('');
                    }
                  : canCreate
                  ? openCreateModal
                  : undefined
              }
            />
          }
        />
      )}

      {/* Quick Filter Funnel Sheet */}
      <ActionSheetModal
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Leads Pipeline"
        subtitle="Filter by lead priority / temperature"
        options={[
          {
            key: 'temp_all',
            label: 'All Priorities (HOT, WARM & COLD)',
            subtitle: tempFilter === 'ALL' ? 'Currently active' : undefined,
            onPress: () => setTempFilter('ALL'),
          },
          {
            key: 'temp_hot',
            label: 'HOT Priority Leads Only',
            subtitle: tempFilter === 'HOT' ? 'Currently active' : 'High-intent active buyers',
            onPress: () => setTempFilter('HOT'),
          },
          {
            key: 'temp_warm',
            label: 'WARM Priority Leads Only',
            subtitle: tempFilter === 'WARM' ? 'Currently active' : 'Active follow-up pipeline',
            onPress: () => setTempFilter('WARM'),
          },
          {
            key: 'temp_cold',
            label: 'COLD Priority Leads Only',
            subtitle: tempFilter === 'COLD' ? 'Currently active' : 'Nurturing & fresh intake',
            onPress: () => setTempFilter('COLD'),
          },
          {
            key: 'reset_all_filters',
            label: 'Reset All Filters',
            subtitle: 'Reset type, stage, priority, and search',
            destructive: true,
            onPress: () => {
              setLeadType(allowedTypes[0] || 'ALL');
              setSelectedStage('ALL');
              setTempFilter('ALL');
              setSearchQuery('');
            },
          },
        ]}
      />

      {/* Create New Inbound Lead Bottom Sheet (Web Admin Parity) */}
      <ActionSheetModal
        visible={createVisible}
        onClose={() => !creating && setCreateVisible(false)}
        title="Create New Inbound Lead"
        subtitle="Manual intake for walk-ins, direct phone inquiries & campaigns"
      >
        <View style={styles.formWrap}>
          {createError ? (
            <View style={styles.formError}>
              <AlertCircleIcon size={15} color={colors.primary} />
              <Text style={styles.formErrorText}>{createError}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Property Transaction Type *</Text>
          <View style={styles.inlinePills}>
            {([
              { key: 'BUY', label: 'Buyer' },
              { key: 'RENT', label: 'Rent Property' },
              { key: 'PG', label: 'Paying Guest (PG)' },
            ] as const).map((t) => {
              const active = newType === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => {
                    setNewType(t.key);
                    if (!newBudget.trim()) {
                      setNewBudgetUnit(t.key === 'BUY' ? 'Lakh' : 'Thousand');
                    }
                  }}
                  activeOpacity={0.8}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text
                    style={[styles.choicePillText, active && styles.choicePillTextActive]}
                    numberOfLines={1}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Customer Type *</Text>
          <View style={styles.inlinePills}>
            {([
              { key: 'USER', label: 'User' },
              { key: 'INVESTOR', label: 'Investor' },
              { key: 'BROKER', label: 'Broker' },
            ] as const).map((ct) => {
              const active = newCustomerType === ct.key;
              return (
                <TouchableOpacity
                  key={ct.key}
                  onPress={() => setNewCustomerType(ct.key)}
                  activeOpacity={0.8}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {ct.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Assign Staff (Optional)</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setAssigneePickerOpen((p) => !p);
              setSourcePickerOpen(false);
            }}
            style={styles.selectorBox}
          >
            <Text style={styles.selectorText} numberOfLines={1}>
              {newAssignedTo
                ? assignees.find((a) => a.employee_id === newAssignedTo)?.name || newAssignedTo
                : 'Om Shiv Central Desk (Unassigned)'}
            </Text>
            <Text style={styles.selectorChevron}>{assigneePickerOpen ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {assigneePickerOpen ? (
            <View style={styles.dropdownList}>
              <TouchableOpacity
                onPress={() => {
                  setNewAssignedTo('');
                  setAssigneePickerOpen(false);
                }}
                style={[styles.dropdownItem, !newAssignedTo && styles.dropdownItemActive]}
              >
                <Text
                  style={[
                    styles.dropdownItemText,
                    !newAssignedTo && styles.dropdownItemTextActive,
                  ]}
                >
                  Om Shiv Central Desk (Unassigned)
                </Text>
              </TouchableOpacity>
              {assignees.map((staff) => {
                const selected = newAssignedTo === staff.employee_id;
                return (
                  <TouchableOpacity
                    key={staff.employee_id}
                    onPress={() => {
                      setNewAssignedTo(staff.employee_id);
                      setAssigneePickerOpen(false);
                    }}
                    style={[styles.dropdownItem, selected && styles.dropdownItemActive]}
                  >
                    <Text
                      style={[
                        styles.dropdownItemText,
                        selected && styles.dropdownItemTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {staff.name}
                      {staff.role_name ? ` (${staff.role_name})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Client Full Name *</Text>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="e.g. Ramesh Chandra Sharma"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>10-Digit Mobile Number *</Text>
          <View style={styles.phoneInputRow}>
            <View style={styles.phonePrefix}>
              <Text style={styles.phonePrefixText}>+91</Text>
            </View>
            <TextInput
              value={newMobile}
              onChangeText={setNewMobile}
              placeholder="9829012345"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              maxLength={14}
              style={[styles.input, styles.phoneInputField]}
            />
          </View>

          <Text style={styles.fieldLabel}>Email Address (Optional)</Text>
          <TextInput
            value={newEmail}
            onChangeText={setNewEmail}
            placeholder="ramesh@example.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Client Address / City</Text>
          <TextInput
            value={newAddress}
            onChangeText={setNewAddress}
            placeholder="e.g. Alwar / Jaipur"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Lead Source (24 Configured Channels)</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setSourcePickerOpen((p) => !p);
              setAssigneePickerOpen(false);
            }}
            style={styles.selectorBox}
          >
            <Text style={styles.selectorText} numberOfLines={1}>
              {`${newSourceId}. ${LEAD_SOURCES.find((s) => s.id === newSourceId)?.name || 'Website Inbound Inquiry'}`}
            </Text>
            <Text style={styles.selectorChevron}>{sourcePickerOpen ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {sourcePickerOpen ? (
            <View style={styles.dropdownList}>
              {LEAD_SOURCES.map((src) => {
                const selected = newSourceId === src.id;
                return (
                  <TouchableOpacity
                    key={src.id}
                    onPress={() => {
                      setNewSourceId(src.id);
                      setSourcePickerOpen(false);
                    }}
                    style={[styles.dropdownItem, selected && styles.dropdownItemActive]}
                  >
                    <Text
                      style={[
                        styles.dropdownItemText,
                        selected && styles.dropdownItemTextActive,
                      ]}
                    >
                      {src.id}. {src.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {newSourceId === 16 ? (
            <View style={styles.refBox}>
              <Text style={styles.fieldLabel}>Referral Details</Text>
              <View style={styles.inlinePills}>
                {(['Client', 'Relative', 'Employee'] as const).map((rt) => {
                  const active = newRefType === rt;
                  return (
                    <TouchableOpacity
                      key={rt}
                      onPress={() => setNewRefType(rt)}
                      style={[styles.choicePill, active && styles.choicePillActive]}
                    >
                      <Text
                        style={[styles.choicePillText, active && styles.choicePillTextActive]}
                      >
                        {rt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                value={newRefName}
                onChangeText={setNewRefName}
                placeholder="Referred by name"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { marginTop: 8 }]}
              />
              <TextInput
                value={newRefMobile}
                onChangeText={setNewRefMobile}
                placeholder="Referrer mobile (10 digits)"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={14}
                style={[styles.input, { marginTop: 8 }]}
              />
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Interested Property / Locality Requirement</Text>
          <TextInput
            value={newLocality}
            onChangeText={setNewLocality}
            placeholder="e.g. 2 BHK Flat in Vaishali Nagar"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Target Budget</Text>
          <View style={styles.budgetRow}>
            <View style={styles.phonePrefix}>
              <Text style={styles.phonePrefixText}>₹</Text>
            </View>
            <TextInput
              value={newBudget}
              onChangeText={setNewBudget}
              placeholder="e.g. 45"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={[styles.input, styles.phoneInputField]}
            />
          </View>
          <View style={[styles.inlinePills, { marginTop: 6 }]}>
            {(['Thousand', 'Lakh', 'Crore', 'Rupees'] as const).map((unit) => {
              const active = newBudgetUnit === unit;
              return (
                <TouchableOpacity
                  key={unit}
                  onPress={() => setNewBudgetUnit(unit)}
                  activeOpacity={0.8}
                  style={[styles.unitPill, active && styles.unitPillActive]}
                >
                  <Text style={[styles.unitPillText, active && styles.unitPillTextActive]}>
                    {unit}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.budgetHint}>
            {formattedBudgetPreview
              ? `Calculated Budget: ${formattedBudgetPreview}`
              : 'e.g. 45 + Lakh = ₹ 45 Lakh, 3 + Crore = ₹ 3 Crore'}
          </Text>

          <Text style={styles.fieldLabel}>Initial Remarks & Call Notes</Text>
          <TextInput
            value={newRemark}
            onChangeText={setNewRemark}
            placeholder="Client looking for immediate possession, financing needed..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={handleCreateLead}
            disabled={creating}
            activeOpacity={0.85}
            style={[styles.submitBtn, creating && styles.submitBtnDisabled]}
          >
            {creating ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Create & Assign Lead</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F5F6F8',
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
  controlsSection: {
    backgroundColor: colors.card,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomWidth: 1,
    borderBottomColor: '#EAEEF3',
    paddingTop: 12,
    paddingBottom: 4,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F3F6',
    borderRadius: 12,
    padding: 3.5,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E5E9F0',
  },
  segmentBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#C8161D',
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  segmentTextActive: {
    color: colors.textWhite,
    fontWeight: '800',
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 9,
  },
  searchInputFlex: {
    flex: 1,
  },
  filterFunnelBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FAD1D1',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterFunnelBtnActive: {
    borderColor: colors.primary,
    backgroundColor: '#FEE2E2',
  },
  filterActiveDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.primary,
  },
  stageChipContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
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
    fontSize: 13,
    color: '#B91C1C',
    fontWeight: '500',
  },
  retryLink: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  retryLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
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
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
  },
  listEmptyGrow: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECEFF4',
    borderLeftWidth: 3,
    borderLeftColor: '#FECACA',
    padding: 14,
    gap: 10,
    ...shadows.card,
  },
  cardHotAccent: {
    borderLeftColor: '#EF4444',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardIdentity: {
    flex: 1,
    gap: 4,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  leadName: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  metaSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  uidText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  dotSep: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#CBD5E1',
  },
  typePill: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#C8161D',
  },
  dateText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
  stageCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F8FA',
    borderRadius: 13,
    padding: 9,
    borderWidth: 1,
    borderColor: '#EEF1F5',
    gap: 10,
  },
  summaryThumb: {
    width: 64,
    height: 48,
    borderRadius: 9,
    backgroundColor: '#E2E8F0',
  },
  summaryMainCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  requirementText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.15,
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  locationText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
    flex: 1,
  },
  budgetPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  budgetText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#C8161D',
  },
  footerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  assigneeText: {
    fontSize: 12.5,
    color: '#475569',
    fontWeight: '500',
    flex: 1,
  },
  followupBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  followupText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B45309',
  },
  sourceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 165,
  },
  sourceText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 2,
  },
  actionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
  },
  actionBtnDisabled: {
    opacity: 0.45,
  },
  callBtn: {
    backgroundColor: '#FDECEC',
    borderColor: '#F8CACA',
  },
  callBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#C8161D',
  },
  waBtn: {
    backgroundColor: '#EAF9EF',
    borderColor: '#BBF7D0',
  },
  waBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#15803D',
  },
  formWrap: {
    gap: 10,
    paddingBottom: 6,
  },
  formError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 10,
  },
  formErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
  },
  inlinePills: {
    flexDirection: 'row',
    gap: 8,
  },
  choicePill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  choicePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  choicePillTextActive: {
    color: colors.textWhite,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  submitBtn: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textWhite,
  },
  selectorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 8,
  },
  selectorText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  selectorChevron: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  dropdownList: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  dropdownItem: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  dropdownItemActive: {
    backgroundColor: '#FEF2F2',
  },
  dropdownItemText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  dropdownItemTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  phonePrefix: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phonePrefixText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  phoneInputField: {
    flex: 1,
  },
  refBox: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  unitPill: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unitPillActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  unitPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  unitPillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  budgetHint: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#059669',
    marginTop: 4,
  },
});

export default LeadsScreen;
