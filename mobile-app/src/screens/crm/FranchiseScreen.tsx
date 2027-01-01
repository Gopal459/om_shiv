import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Linking,
  StatusBar,
  ScrollView,
  Switch,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation/types';
import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import {
  hasPermission,
  hasSubmenuAccess,
  canAccessNavItem,
  isSuperAdmin,
} from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  sanitizePhone,
  formatInrPrice,
  formatRelativeDate,
  safeList,
} from '../../utils/formatters';
import {
  ScreenHeader,
  StatCard,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  StatusBadge,
  EmptyState,
  ActionSheetModal,
  ActionSheetOption,
  StatusTone,
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  MapPinIcon,
  AlertCircleIcon,
  InboxIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  UsersIcon,
  CalendarIcon,
  ShieldCheckIcon,
  RotateCcwIcon,
  LockIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'Franchise'>;

type CPType = 'BROKER_CP' | 'ACTIVE_CP' | 'REFERRAL_PARTNER' | 'CREATOR_PARTNER';
type FranchiseTabKey = 'partners' | 'outlets' | 'requests' | 'meetings' | 'payouts';
type ModalKind =
  | 'partner'
  | 'outlet'
  | 'payout'
  | 'meeting'
  | 'suspend'
  | 'warn'
  | 'lifecycle'
  | 'inventory'
  | null;

interface FranchiseOverview {
  channel_partners: { total: number; active: number; by_tier?: Record<string, number> };
  franchise_outlets: { total: number; active: number; cities: string[] };
  partner_sourced_leads: { total: number; converted: number };
  settled_payouts: { count: number; pending_count: number; total_amount: number };
  pending_meetings?: number;
}

interface PartnerItem {
  id: number;
  partner_code: string;
  cp_type: CPType;
  full_name: string;
  company_name?: string | null;
  mobile?: string | null;
  city?: string | null;
  rera_number?: string | null;
  outlet_id?: number | null;
  outlet_name?: string | null;
  commission_pct?: number;
  has_office_setup?: boolean;
  office_address?: string | null;
  co_broking_split_pct?: number;
  active_level?: 'L1' | 'L2' | 'L3' | string;
  tenure_days?: number;
  is_certified?: boolean;
  clean_record?: boolean;
  fixed_reward_amount?: number;
  annual_reward_limit?: number;
  current_fy?: string;
  fy_rewards_used?: number;
  tracking_code?: string | null;
  social_handle?: string | null;
  is_top_creator?: boolean;
  monthly_retainer_amount?: number;
  tracked_leads_count?: number;
  is_active: boolean;
  cp_status?: string | null;
  suspension_reason?: string | null;
  employee_id?: string | null;
}

interface OutletItem {
  id: number;
  outlet_code: string;
  name: string;
  city: string;
  locality?: string | null;
  manager_name?: string | null;
  manager_mobile?: string | null;
  is_active: boolean;
  active_partner_count?: number;
}

interface FranchiseeRequestItem {
  id: number;
  full_name?: string | null;
  mobile?: string | null;
  email?: string | null;
  status?: string | null;
  created_at?: string | null;
  details?: {
    company_name?: string;
    owner_name?: string;
    city?: string;
    experience_years?: string | number;
    office_address?: string;
  } | null;
}

interface MeetingItem {
  id: number;
  meeting_code: string;
  partner_id?: number;
  partner_name?: string | null;
  partner_code?: string | null;
  property_id?: string | null;
  lead_id?: string | null;
  requested_slot?: string | null;
  status: string;
  notes?: string | null;
}

interface PayoutItem {
  id: number;
  payout_code: string;
  partner_id?: number;
  partner_name?: string | null;
  partner_code?: string | null;
  payout_type?: string | null;
  fiscal_year?: string | null;
  property_title?: string | null;
  lead_id?: string | null;
  deal_amount?: number;
  commission_amount?: number;
  status: string;
  note?: string | null;
}

interface InventoryPreview {
  message?: string;
  can_browse_inventory?: boolean;
  can_view_owner_contact?: boolean;
  can_request_mediated_meeting?: boolean;
  items?: Array<{
    property_id: string;
    title?: string;
    city?: string;
    locality?: string;
    owner_name?: string;
    expected_price?: number;
  }>;
}

const CP_TYPE_META: Record<
  CPType,
  { short: string; tone: StatusTone; hint: string }
> = {
  CREATOR_PARTNER: {
    short: 'Creator Partner',
    tone: 'purple',
    hint: 'Content attribution & monthly retainer / share',
  },
  BROKER_CP: {
    short: 'Broker CP',
    tone: 'info',
    hint: 'Office setup & co-broking split',
  },
  ACTIVE_CP: {
    short: 'Active CP',
    tone: 'success',
    hint: 'L1–L3 staged progression & owner privacy',
  },
  REFERRAL_PARTNER: {
    short: 'Referral Partner',
    tone: 'warning',
    hint: 'Fixed registry reward with annual FY cap',
  },
};

const LIFECYCLE_STATUSES = [
  'APPLIED',
  'SCREENED',
  'TRAINED',
  'CERTIFIED',
  'ACTIVE',
  'INACTIVE',
  'EXITED',
  'SUSPENDED',
] as const;

const EMPTY_OVERVIEW: FranchiseOverview = {
  channel_partners: { total: 0, active: 0, by_tier: {} },
  franchise_outlets: { total: 0, active: 0, cities: [] },
  partner_sourced_leads: { total: 0, converted: 0 },
  settled_payouts: { count: 0, pending_count: 0, total_amount: 0 },
  pending_meetings: 0,
};

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  const msg = err?.response?.data?.message || err?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export const FranchiseScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canAccessFranchise =
    isSuperAdmin(user) || canAccessNavItem(user, 'FRANCHISE');
  const canViewPartners =
    canAccessFranchise &&
    hasSubmenuAccess(user, 'franchise', 'menu_partners', ['view', 'manage']);
  const canViewOutlets =
    canAccessFranchise &&
    hasSubmenuAccess(user, 'franchise', 'menu_outlets', ['view', 'manage']);
  const canViewRequests =
    canAccessFranchise &&
    hasSubmenuAccess(user, 'franchise', 'menu_requests', ['view', 'manage']);
  const canViewOperations =
    canAccessFranchise &&
    (isSuperAdmin(user) ||
      hasPermission(user, 'franchise', 'view') ||
      hasPermission(user, 'franchise', 'manage') ||
      canViewPartners);
  const canManage =
    isSuperAdmin(user) || hasPermission(user, 'franchise', 'manage');
  const canDelete =
    isSuperAdmin(user) || hasPermission(user, 'franchise', 'delete');
  const canSuspend = canManage || canDelete;

  const availableTabs = useMemo<FranchiseTabKey[]>(() => {
    const list: FranchiseTabKey[] = [];
    if (canViewPartners) list.push('partners');
    if (canViewOutlets) list.push('outlets');
    if (canViewRequests) list.push('requests');
    if (canViewOperations) {
      list.push('meetings', 'payouts');
    }
    return list;
  }, [canViewPartners, canViewOutlets, canViewRequests, canViewOperations]);

  const [activeTab, setActiveTab] = useState<FranchiseTabKey>('partners');
  const [cpTierFilter, setCpTierFilter] = useState<'ALL' | CPType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [overview, setOverview] = useState<FranchiseOverview>(EMPTY_OVERVIEW);
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [outlets, setOutlets] = useState<OutletItem[]>([]);
  const [requests, setRequests] = useState<FranchiseeRequestItem[]>([]);
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Action Sheet & Modals
  const [selectedPartner, setSelectedPartner] = useState<PartnerItem | null>(null);
  const [partnerSheetVisible, setPartnerSheetVisible] = useState(false);
  const [modalKind, setModalKind] = useState<ModalKind>(null);

  // Inventory Access Preview state
  const [previewPartnerName, setPreviewPartnerName] = useState('');
  const [previewData, setPreviewData] = useState<InventoryPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Partner form state
  const [pType, setPType] = useState<CPType>('BROKER_CP');
  const [pName, setPName] = useState('');
  const [pCompany, setPCompany] = useState('');
  const [pMobile, setPMobile] = useState('');
  const [pCity, setPCity] = useState('Jaipur');
  const [pOutletId, setPOutletId] = useState('');
  const [pComm, setPComm] = useState('2.0');
  const [pHasOffice, setPHasOffice] = useState(true);
  const [pOfficeAddress, setPOfficeAddress] = useState('');
  const [pCoSplit, setPCoSplit] = useState('50');
  const [pFixedReward, setPFixedReward] = useState('5000');
  const [pAnnualLimit, setPAnnualLimit] = useState('5');
  const [pTrackingCode, setPTrackingCode] = useState('');
  const [pSocialHandle, setPSocialHandle] = useState('');
  const [pTopCreator, setPTopCreator] = useState(false);
  const [pRetainer, setPRetainer] = useState('0');
  const [pUsername, setPUsername] = useState('');
  const [pPassword, setPPassword] = useState('');

  // Outlet form state
  const [oName, setOName] = useState('');
  const [oCity, setOCity] = useState('Jaipur');
  const [oLocality, setOLocality] = useState('');
  const [oManager, setOManager] = useState('');
  const [oMobile, setOMobile] = useState('');

  // Payout form state
  const [payPartnerId, setPayPartnerId] = useState('');
  const [payLeadId, setPayLeadId] = useState('');
  const [payProp, setPayProp] = useState('');
  const [payDeal, setPayDeal] = useState('');
  const [payComm, setPayComm] = useState('');
  const [payNote, setPayNote] = useState('');

  // Meeting form state
  const [mPartnerId, setMPartnerId] = useState('');
  const [mPropertyId, setMPropertyId] = useState('');
  const [mLeadId, setMLeadId] = useState('');
  const [mSlot, setMSlot] = useState('');
  const [mNotes, setMNotes] = useState('');

  // Suspend & Warning state
  const [suspendReason, setSuspendReason] = useState('');
  const [warnNote, setWarnNote] = useState('');

  const requestSeqRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);
  const deferredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    return () => {
      if (deferredTimerRef.current) {
        clearTimeout(deferredTimerRef.current);
        deferredTimerRef.current = null;
      }
    };
  }, []);

  const scheduleSecondaryModal = useCallback((kind: ModalKind) => {
    if (deferredTimerRef.current) {
      clearTimeout(deferredTimerRef.current);
    }
    setPartnerSheetVisible(false);
    deferredTimerRef.current = setTimeout(() => {
      deferredTimerRef.current = null;
      setModalKind(kind);
    }, 220);
  }, []);

  const fetchAll = useCallback(
    async (isRefresh = false) => {
      if (!canAccessFranchise || availableTabs.length === 0) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [ovRes, pRes, oRes, reqRes, mRes, payRes] = await Promise.allSettled([
          apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.OVERVIEW),
          canViewPartners
            ? apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.PARTNERS)
            : Promise.resolve(null),
          canViewOutlets
            ? apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.OUTLETS)
            : Promise.resolve(null),
          canViewRequests
            ? apiClient.get(ADMIN_ENDPOINTS.CALLBACKS.INQUIRIES_LIST, {
                params: { inquiry_type: 'FRANCHISEE_REQUEST' },
              })
            : Promise.resolve(null),
          canViewOperations
            ? apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.MEETINGS)
            : Promise.resolve(null),
          canViewOperations
            ? apiClient.get(ADMIN_ENDPOINTS.FRANCHISE.PAYOUTS)
            : Promise.resolve(null),
        ]);

        if (seq !== requestSeqRef.current) return;

        if (ovRes.status === 'fulfilled' && ovRes.value?.data) {
          setOverview({
            ...EMPTY_OVERVIEW,
            ...ovRes.value.data,
          });
        }
        if (pRes.status === 'fulfilled' && pRes.value) {
          setPartners(safeList<PartnerItem>(pRes.value.data, ['partners', 'items', 'data']));
        }
        if (oRes.status === 'fulfilled' && oRes.value) {
          setOutlets(safeList<OutletItem>(oRes.value.data, ['outlets', 'items', 'data']));
        }
        if (reqRes.status === 'fulfilled' && reqRes.value) {
          setRequests(
            safeList<FranchiseeRequestItem>(reqRes.value.data, ['inquiries', 'items', 'data'])
          );
        }
        if (mRes.status === 'fulfilled' && mRes.value) {
          setMeetings(safeList<MeetingItem>(mRes.value.data, ['meetings', 'items', 'data']));
        }
        if (payRes.status === 'fulfilled' && payRes.value) {
          setPayouts(safeList<PayoutItem>(payRes.value.data, ['payouts', 'items', 'data']));
        }

        const anySuccess = [ovRes, pRes, oRes, reqRes, mRes, payRes].some(
          (r) => r.status === 'fulfilled' && r.value !== null
        );
        if (!anySuccess) {
          setError('Unable to load franchise and channel partner records.');
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        setError(extractErrorMessage(err, 'Failed to load franchise data.'));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      canAccessFranchise,
      availableTabs.length,
      canViewPartners,
      canViewOutlets,
      canViewRequests,
      canViewOperations,
    ]
  );

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  const fetchRef = useRef(fetchAll);
  fetchRef.current = fetchAll;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const openTel = useCallback(async (raw?: string | null) => {
    if (!isDialablePhone(raw)) {
      Alert.alert('Unavailable', 'Phone number is masked or invalid.');
      return;
    }
    const url = buildTelUrl(raw);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to Call', 'Could not open the phone dialer.');
    }
  }, []);

  const openWhatsApp = useCallback(async (raw?: string | null, name?: string | null) => {
    if (!isDialablePhone(raw)) {
      Alert.alert('Unavailable', 'Phone number is masked or invalid.');
      return;
    }
    const greeting = name ? `Hello ${name},` : 'Hello,';
    const url = buildWhatsAppUrl(raw, greeting);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to Open WhatsApp', 'WhatsApp could not be launched.');
    }
  }, []);

  const handlePreviewInventory = useCallback(
    async (partner: PartnerItem, deferModal = false) => {
      const meta = CP_TYPE_META[partner.cp_type] || CP_TYPE_META.BROKER_CP;
      setPreviewPartnerName(`${partner.full_name} (${meta.short})`);
      setPreviewData(null);
      setPreviewError(null);
      setPreviewLoading(true);
      if (deferModal) {
        scheduleSecondaryModal('inventory');
      } else {
        setModalKind('inventory');
      }
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.PARTNER_INVENTORY.replace(
          ':id',
          String(partner.id)
        );
        const res = await apiClient.get<InventoryPreview>(url);
        setPreviewData(res.data);
      } catch (err: any) {
        setPreviewError(extractErrorMessage(err, 'Inventory access blocked.'));
      } finally {
        setPreviewLoading(false);
      }
    },
    [scheduleSecondaryModal]
  );

  const handleCertifyPartner = useCallback(
    async (partner: PartnerItem) => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.PARTNER_CERTIFY.replace(
          ':id',
          String(partner.id)
        );
        await apiClient.post(url);
        Alert.alert('Certified', `${partner.full_name} marked Certified.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Certification Failed', extractErrorMessage(err, 'Could not certify partner.'));
      }
    },
    [canManage, fetchAll]
  );

  const handlePromotePartner = useCallback(
    async (partner: PartnerItem, targetLevel: 'L2' | 'L3') => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.PARTNER_PROMOTE.replace(
          ':id',
          String(partner.id)
        );
        await apiClient.patch(url, { target_level: targetLevel });
        Alert.alert('Promoted', `${partner.full_name} promoted to ${targetLevel}.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert(
          'Promotion Blocked',
          extractErrorMessage(err, `Could not promote partner to ${targetLevel}.`)
        );
      }
    },
    [canManage, fetchAll]
  );

  const handleReinstatePartner = useCallback(
    async (partner: PartnerItem) => {
      if (!canSuspend) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.PARTNER_REINSTATE.replace(
          ':id',
          String(partner.id)
        );
        await apiClient.post(url, { note: 'Reinstated after admin review' });
        Alert.alert('Reinstated', `${partner.full_name} has been reinstated.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Reinstate Failed', extractErrorMessage(err, 'Could not reinstate partner.'));
      }
    },
    [canSuspend, fetchAll]
  );

  const handleLifecycleChange = useCallback(
    async (partner: PartnerItem, nextStatus: string) => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.CP.LIFECYCLE.replace(':cpId', String(partner.id));
        await apiClient.post(url, { status: nextStatus });
        setModalKind(null);
        Alert.alert('Lifecycle Updated', `${partner.full_name} moved to ${nextStatus}.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Failed', extractErrorMessage(err, 'Failed to update lifecycle.'));
      }
    },
    [canManage, fetchAll]
  );

  const handleConfirmSuspend = useCallback(async () => {
    if (!selectedPartner || !canSuspend) return;
    const reason = suspendReason.trim();
    if (!reason) {
      Alert.alert('Reason Required', 'Please provide a reason for suspension.');
      return;
    }
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.FRANCHISE.PARTNER_SUSPEND.replace(
        ':id',
        String(selectedPartner.id)
      );
      await apiClient.post(url, { reason });
      setModalKind(null);
      setSuspendReason('');
      Alert.alert(
        'Suspended',
        `${selectedPartner.full_name} suspended immediately — all access revoked.`
      );
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Suspension Failed', extractErrorMessage(err, 'Could not suspend partner.'));
    } finally {
      setSubmitting(false);
    }
  }, [selectedPartner, canSuspend, suspendReason, fetchAll]);

  const handleSubmitWarning = useCallback(async () => {
    if (!selectedPartner || !canManage) return;
    const note = warnNote.trim();
    if (note.length < 3) {
      Alert.alert('Note Required', 'Please enter at least 3 characters for the warning.');
      return;
    }
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.CP.WARNINGS.replace(':cpId', String(selectedPartner.id));
      await apiClient.post(url, { level: 'VERBAL', note });
      setModalKind(null);
      setWarnNote('');
      Alert.alert('Warning Logged', `Verbal warning logged for ${selectedPartner.full_name}.`);
    } catch (err: any) {
      Alert.alert('Warning Failed', extractErrorMessage(err, 'Failed to issue warning.'));
    } finally {
      setSubmitting(false);
    }
  }, [selectedPartner, canManage, warnNote]);

  const resetPartnerForm = useCallback(() => {
    setPType('BROKER_CP');
    setPName('');
    setPCompany('');
    setPMobile('');
    setPCity('Jaipur');
    setPOutletId('');
    setPComm('2.0');
    setPHasOffice(true);
    setPOfficeAddress('');
    setPCoSplit('50');
    setPFixedReward('5000');
    setPAnnualLimit('5');
    setPTrackingCode('');
    setPSocialHandle('');
    setPTopCreator(false);
    setPRetainer('0');
    setPUsername('');
    setPPassword('');
  }, []);

  const handleCreatePartner = useCallback(async () => {
    if (!canManage) return;
    if (!pName.trim() || !pMobile.trim() || !pCity.trim()) {
      Alert.alert('Missing Fields', 'Full name, mobile, and city are required.');
      return;
    }
    if (pPassword && pPassword.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.FRANCHISE.PARTNERS, {
        cp_type: pType,
        full_name: pName.trim(),
        company_name: pCompany.trim() || undefined,
        mobile: pMobile.trim(),
        city: pCity.trim(),
        outlet_id: pOutletId ? Number(pOutletId) : undefined,
        commission_pct: Number(pComm) || 2.0,
        has_office_setup: pType === 'BROKER_CP' ? pHasOffice : false,
        office_address: pType === 'BROKER_CP' ? pOfficeAddress.trim() || undefined : undefined,
        co_broking_split_pct: pType === 'BROKER_CP' ? Number(pCoSplit) || 50 : 50,
        fixed_reward_amount: pType === 'REFERRAL_PARTNER' ? Number(pFixedReward) || 5000 : 5000,
        annual_reward_limit: pType === 'REFERRAL_PARTNER' ? Number(pAnnualLimit) || 5 : 5,
        tracking_code:
          pType === 'CREATOR_PARTNER' && pTrackingCode.trim()
            ? pTrackingCode.trim()
            : undefined,
        social_handle:
          pType === 'CREATOR_PARTNER' ? pSocialHandle.trim() || undefined : undefined,
        is_top_creator: pType === 'CREATOR_PARTNER' ? pTopCreator : false,
        monthly_retainer_amount:
          pType === 'CREATOR_PARTNER' ? Number(pRetainer) || 0 : 0,
        username: pUsername.trim() || undefined,
        password: pPassword || undefined,
      });
      setModalKind(null);
      resetPartnerForm();
      Alert.alert('Partner Registered', `${CP_TYPE_META[pType].short} added successfully.`);
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Save Failed', extractErrorMessage(err, 'Could not add partner.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    canManage,
    pType,
    pName,
    pCompany,
    pMobile,
    pCity,
    pOutletId,
    pComm,
    pHasOffice,
    pOfficeAddress,
    pCoSplit,
    pFixedReward,
    pAnnualLimit,
    pTrackingCode,
    pSocialHandle,
    pTopCreator,
    pRetainer,
    pUsername,
    pPassword,
    resetPartnerForm,
    fetchAll,
  ]);

  const handleCreateOutlet = useCallback(async () => {
    if (!canManage) return;
    if (!oName.trim() || !oCity.trim()) {
      Alert.alert('Missing Fields', 'Outlet name and city are required.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.FRANCHISE.OUTLETS, {
        name: oName.trim(),
        city: oCity.trim(),
        locality: oLocality.trim() || undefined,
        manager_name: oManager.trim() || undefined,
        manager_mobile: oMobile.trim() || undefined,
      });
      setModalKind(null);
      setOName('');
      setOLocality('');
      setOManager('');
      setOMobile('');
      Alert.alert('Outlet Created', 'Franchise outlet added successfully.');
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Save Failed', extractErrorMessage(err, 'Could not create outlet.'));
    } finally {
      setSubmitting(false);
    }
  }, [canManage, oName, oCity, oLocality, oManager, oMobile, fetchAll]);

  const handleToggleOutlet = useCallback(
    async (outlet: OutletItem) => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.OUTLET_DETAIL.replace(
          ':id',
          String(outlet.id)
        );
        await apiClient.patch(url, { is_active: !outlet.is_active });
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Failed', extractErrorMessage(err, 'Could not update outlet status.'));
      }
    },
    [canManage, fetchAll]
  );

  const handleConvertRequestToLead = useCallback(
    (req: FranchiseeRequestItem) => {
      if (!canManage) return;
      Alert.alert(
        'Convert to Lead',
        `Convert franchisee inquiry #${req.id} into a CRM lead?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Convert',
            onPress: async () => {
              setSubmitting(true);
              try {
                const url = ADMIN_ENDPOINTS.CALLBACKS.INQUIRIES_CONVERT.replace(
                  ':id',
                  String(req.id)
                );
                await apiClient.post(url, { lead_type: 'BUYER' });
                Alert.alert('Converted', `Franchisee inquiry #${req.id} converted to CRM Lead.`);
                fetchAll(true);
              } catch (err: any) {
                Alert.alert(
                  'Conversion Failed',
                  extractErrorMessage(err, 'Failed to convert inquiry to lead.')
                );
              } finally {
                setSubmitting(false);
              }
            },
          },
        ]
      );
    },
    [canManage, fetchAll]
  );

  const handleOnboardFromRequest = useCallback(
    (req: FranchiseeRequestItem) => {
      if (!canManage) return;
      const details = req.details || {};
      resetPartnerForm();
      setPName(details.owner_name || req.full_name || '');
      setPCompany(details.company_name || '');
      setPMobile(req.mobile || '');
      if (details.city) setPCity(details.city);
      if (details.office_address) setPOfficeAddress(details.office_address);
      setModalKind('partner');
    },
    [canManage, resetPartnerForm]
  );

  const handleUpdateMeetingStatus = useCallback(
    async (meeting: MeetingItem, nextStatus: 'APPROVED' | 'REJECTED') => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.MEETING_DETAIL.replace(
          ':id',
          String(meeting.id)
        );
        await apiClient.patch(url, { status: nextStatus });
        Alert.alert('Updated', `Meeting ${meeting.meeting_code} marked ${nextStatus}.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Failed', extractErrorMessage(err, 'Could not update meeting status.'));
      }
    },
    [canManage, fetchAll]
  );

  const handleCreateMeeting = useCallback(async () => {
    if (!canManage) return;
    if (!mPartnerId || !mPropertyId.trim()) {
      Alert.alert('Missing Fields', 'Select an L3 Active CP and enter a Property ID.');
      return;
    }
    let isoSlot = new Date().toISOString();
    if (mSlot.trim()) {
      const parsed = new Date(mSlot.trim());
      if (Number.isNaN(parsed.getTime())) {
        Alert.alert('Invalid Date', 'Enter date/time as YYYY-MM-DD HH:MM or leave blank for now.');
        return;
      }
      isoSlot = parsed.toISOString();
    }
    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.FRANCHISE.MEETINGS, {
        partner_id: Number(mPartnerId),
        property_id: mPropertyId.trim(),
        lead_id: mLeadId.trim() || undefined,
        requested_slot: isoSlot,
        notes: mNotes.trim() || undefined,
      });
      setModalKind(null);
      setMPropertyId('');
      setMLeadId('');
      setMSlot('');
      setMNotes('');
      Alert.alert('Meeting Requested', 'L3 Omshiv-mediated meeting scheduled.');
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Request Failed', extractErrorMessage(err, 'Could not schedule meeting.'));
    } finally {
      setSubmitting(false);
    }
  }, [canManage, mPartnerId, mPropertyId, mLeadId, mSlot, mNotes, fetchAll]);

  const handleMarkPayoutSettled = useCallback(
    async (payout: PayoutItem) => {
      if (!canManage) return;
      try {
        const url = ADMIN_ENDPOINTS.FRANCHISE.PAYOUT_DETAIL.replace(
          ':id',
          String(payout.id)
        );
        await apiClient.patch(url, { status: 'SETTLED' });
        Alert.alert('Settled', `Payout ${payout.payout_code} marked as SETTLED.`);
        fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Failed', extractErrorMessage(err, 'Could not settle payout.'));
      }
    },
    [canManage, fetchAll]
  );

  const handleGenerateRetainers = useCallback(async () => {
    if (!canManage) return;
    setSubmitting(true);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.FRANCHISE.PAYOUTS_GENERATE_RETAINERS);
      const d = res.data || {};
      Alert.alert(
        'Retainers Processed',
        `Month ${d.month || 'current'}: ${d.generated_count ?? 0} created, ${d.skipped_existing ?? 0} already existed.`
      );
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Generation Failed', extractErrorMessage(err, 'Could not generate retainers.'));
    } finally {
      setSubmitting(false);
    }
  }, [canManage, fetchAll]);

  const handleCreatePayout = useCallback(async () => {
    if (!canManage) return;
    if (!payPartnerId) {
      Alert.alert('Partner Required', 'Please select a Channel Partner.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.FRANCHISE.PAYOUTS, {
        partner_id: Number(payPartnerId),
        lead_id: payLeadId.trim() || undefined,
        property_title: payProp.trim() || undefined,
        deal_amount: Number(payDeal) || 0,
        commission_amount: Number(payComm) || 0,
        status: 'PENDING',
        note: payNote.trim() || undefined,
      });
      setModalKind(null);
      setPayLeadId('');
      setPayProp('');
      setPayDeal('');
      setPayComm('');
      setPayNote('');
      Alert.alert('Payout Logged', 'Payout recorded successfully.');
      fetchAll(true);
    } catch (err: any) {
      Alert.alert('Save Failed', extractErrorMessage(err, 'Could not create payout.'));
    } finally {
      setSubmitting(false);
    }
  }, [canManage, payPartnerId, payLeadId, payProp, payDeal, payComm, payNote, fetchAll]);

  const filteredPartners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partners.filter((p) => {
      if (cpTierFilter !== 'ALL' && p.cp_type !== cpTierFilter) return false;
      if (!q) return true;
      return (
        (p.full_name || '').toLowerCase().includes(q) ||
        (p.company_name || '').toLowerCase().includes(q) ||
        (p.partner_code || '').toLowerCase().includes(q) ||
        (p.tracking_code || '').toLowerCase().includes(q) ||
        (p.mobile || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q)
      );
    });
  }, [partners, cpTierFilter, searchQuery]);

  const filteredOutlets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return outlets;
    return outlets.filter(
      (o) =>
        (o.name || '').toLowerCase().includes(q) ||
        (o.city || '').toLowerCase().includes(q) ||
        (o.locality || '').toLowerCase().includes(q) ||
        (o.outlet_code || '').toLowerCase().includes(q)
    );
  }, [outlets, searchQuery]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter((r) => {
      const d = r.details || {};
      return (
        (d.company_name || '').toLowerCase().includes(q) ||
        (d.owner_name || r.full_name || '').toLowerCase().includes(q) ||
        (d.city || '').toLowerCase().includes(q) ||
        (r.mobile || '').toLowerCase().includes(q)
      );
    });
  }, [requests, searchQuery]);

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        (m.meeting_code || '').toLowerCase().includes(q) ||
        (m.partner_name || '').toLowerCase().includes(q) ||
        (m.property_id || '').toLowerCase().includes(q) ||
        (m.lead_id || '').toLowerCase().includes(q)
    );
  }, [meetings, searchQuery]);

  const filteredPayouts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payouts;
    return payouts.filter(
      (p) =>
        (p.payout_code || '').toLowerCase().includes(q) ||
        (p.partner_name || '').toLowerCase().includes(q) ||
        (p.property_title || '').toLowerCase().includes(q) ||
        (p.lead_id || '').toLowerCase().includes(q)
    );
  }, [payouts, searchQuery]);

  const tabItems = useMemo<FilterChipItem<FranchiseTabKey>[]>(() => {
    const items: FilterChipItem<FranchiseTabKey>[] = [];
    if (canViewPartners) items.push({ key: 'partners', label: 'Partners', count: partners.length });
    if (canViewOutlets) items.push({ key: 'outlets', label: 'Outlets', count: outlets.length });
    if (canViewRequests) items.push({ key: 'requests', label: 'Requests', count: requests.length });
    if (canViewOperations) {
      items.push({ key: 'meetings', label: 'Meetings', count: meetings.length });
      items.push({ key: 'payouts', label: 'Payouts', count: payouts.length });
    }
    return items;
  }, [
    canViewPartners,
    canViewOutlets,
    canViewRequests,
    canViewOperations,
    partners.length,
    outlets.length,
    requests.length,
    meetings.length,
    payouts.length,
  ]);

  const tierChips = useMemo<FilterChipItem<'ALL' | CPType>[]>(() => {
    return [
      { key: 'ALL', label: 'All Tiers', count: partners.length },
      {
        key: 'CREATOR_PARTNER',
        label: 'Creator',
        count: partners.filter((p) => p.cp_type === 'CREATOR_PARTNER').length,
      },
      {
        key: 'BROKER_CP',
        label: 'Broker',
        count: partners.filter((p) => p.cp_type === 'BROKER_CP').length,
      },
      {
        key: 'ACTIVE_CP',
        label: 'Active CP',
        count: partners.filter((p) => p.cp_type === 'ACTIVE_CP').length,
      },
      {
        key: 'REFERRAL_PARTNER',
        label: 'Referral',
        count: partners.filter((p) => p.cp_type === 'REFERRAL_PARTNER').length,
      },
    ];
  }, [partners]);

  const activeListData = useMemo<any[]>(() => {
    switch (activeTab) {
      case 'partners':
        return filteredPartners;
      case 'outlets':
        return filteredOutlets;
      case 'requests':
        return filteredRequests;
      case 'meetings':
        return filteredMeetings;
      case 'payouts':
        return filteredPayouts;
      default:
        return [];
    }
  }, [
    activeTab,
    filteredPartners,
    filteredOutlets,
    filteredRequests,
    filteredMeetings,
    filteredPayouts,
  ]);

  const partnerActionOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedPartner) return [];
    const opts: ActionSheetOption[] = [
      {
        key: 'inventory',
        label: 'Preview Inventory Access',
        subtitle: 'Check server-scoped inventory & masking rules',
        icon: <LockIcon size={18} color={colors.accent} />,
        onPress: () => {
          handlePreviewInventory(selectedPartner, true);
        },
      },
    ];

    if (isDialablePhone(selectedPartner.mobile)) {
      opts.push(
        {
          key: 'call',
          label: `Call ${selectedPartner.full_name}`,
          subtitle: selectedPartner.mobile || undefined,
          icon: <PhoneIcon size={18} color={colors.primary} />,
          onPress: () => {
            setPartnerSheetVisible(false);
            openTel(selectedPartner.mobile);
          },
        },
        {
          key: 'whatsapp',
          label: 'Message on WhatsApp',
          subtitle: selectedPartner.mobile || undefined,
          icon: <MessageSquareIcon size={18} color={colors.success} />,
          onPress: () => {
            setPartnerSheetVisible(false);
            openWhatsApp(selectedPartner.mobile, selectedPartner.full_name);
          },
        }
      );
    }

    if (canManage) {
      if (selectedPartner.cp_type === 'ACTIVE_CP' && selectedPartner.is_active) {
        if (!selectedPartner.is_certified) {
          opts.push({
            key: 'certify',
            label: 'Mark Certified',
            subtitle: 'Unlock training certification flag',
            icon: <ShieldCheckIcon size={18} color={colors.success} />,
            onPress: () => {
              setPartnerSheetVisible(false);
              handleCertifyPartner(selectedPartner);
            },
          });
        }
        if (selectedPartner.active_level === 'L1') {
          opts.push({
            key: 'promote_l2',
            label: 'Promote to L2',
            subtitle: 'Enable address-only inventory access',
            icon: <LayersIcon size={18} color={colors.primary} />,
            onPress: () => {
              setPartnerSheetVisible(false);
              handlePromotePartner(selectedPartner, 'L2');
            },
          });
        }
        if (selectedPartner.active_level === 'L2') {
          opts.push({
            key: 'promote_l3',
            label: 'Promote to L3',
            subtitle: 'Unlock Omshiv-mediated direct meetings',
            icon: <LayersIcon size={18} color={colors.primary} />,
            onPress: () => {
              setPartnerSheetVisible(false);
              handlePromotePartner(selectedPartner, 'L3');
            },
          });
        }
      }

      opts.push(
        {
          key: 'lifecycle',
          label: 'Update Lifecycle Status',
          subtitle: `Current: ${selectedPartner.cp_status || (selectedPartner.is_active ? 'ACTIVE' : 'SUSPENDED')}`,
          icon: <RotateCcwIcon size={18} color={colors.accent} />,
          onPress: () => scheduleSecondaryModal('lifecycle'),
        },
        {
          key: 'warn',
          label: 'Issue Verbal Warning',
          subtitle: 'Record compliance warning on partner ledger',
          icon: <AlertCircleIcon size={18} color={colors.gold} />,
          onPress: () => {
            setWarnNote('');
            scheduleSecondaryModal('warn');
          },
        }
      );
    }

    if (canSuspend) {
      if (selectedPartner.is_active) {
        opts.push({
          key: 'suspend',
          label: 'Instant Suspend',
          subtitle: 'Revoke all inventory, meeting & payout access',
          icon: <AlertCircleIcon size={18} color={colors.primary} />,
          destructive: true,
          onPress: () => {
            setSuspendReason('');
            scheduleSecondaryModal('suspend');
          },
        });
      } else {
        opts.push({
          key: 'reinstate',
          label: 'Reinstate Partner',
          subtitle: 'Restore active partner access',
          icon: <ShieldCheckIcon size={18} color={colors.success} />,
          onPress: () => {
            setPartnerSheetVisible(false);
            handleReinstatePartner(selectedPartner);
          },
        });
      }
    }

    return opts;
  }, [
    selectedPartner,
    canManage,
    canSuspend,
    handlePreviewInventory,
    openTel,
    openWhatsApp,
    handleCertifyPartner,
    handlePromotePartner,
    scheduleSecondaryModal,
    handleReinstatePartner,
  ]);

  const l3ActivePartners = useMemo(
    () =>
      partners.filter(
        (p) => p.cp_type === 'ACTIVE_CP' && p.active_level === 'L3' && p.is_active
      ),
    [partners]
  );

  const renderHeaderSection = () => {
    const citiesLabel =
      overview.franchise_outlets.cities?.length > 0
        ? overview.franchise_outlets.cities.slice(0, 2).join(', ')
        : 'No cities yet';

    return (
      <View style={styles.listHeader}>
        {/* Overview KPI Strip */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiRow}>
            <StatCard
              label="Channel Partners"
              value={overview.channel_partners.active}
              subtitle={`${overview.channel_partners.total} total across 4 tiers`}
              accentColor={colors.primary}
              onPress={canViewPartners ? () => setActiveTab('partners') : undefined}
              style={styles.kpiCard}
            />
            <StatCard
              label="Franchise Outlets"
              value={overview.franchise_outlets.active}
              subtitle={citiesLabel}
              accentColor={colors.success}
              onPress={canViewOutlets ? () => setActiveTab('outlets') : undefined}
              style={styles.kpiCard}
            />
          </View>
          <View style={styles.kpiRow}>
            <StatCard
              label="Partner Leads"
              value={overview.partner_sourced_leads.total}
              subtitle={`${overview.partner_sourced_leads.converted} converted`}
              accentColor="#2563EB"
              style={styles.kpiCard}
            />
            <StatCard
              label="Settled Payouts"
              value={overview.settled_payouts.count}
              subtitle={`${formatInrPrice(overview.settled_payouts.total_amount)} • ${overview.settled_payouts.pending_count} pending`}
              accentColor={colors.gold}
              onPress={canViewOperations ? () => setActiveTab('payouts') : undefined}
              style={styles.kpiCard}
            />
          </View>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <AlertCircleIcon size={16} color={colors.primary} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={`Search ${activeTab}...`}
          style={styles.searchBar}
        />

        {activeTab === 'partners' ? (
          <FilterChipBar
            items={tierChips}
            selectedKey={cpTierFilter}
            onSelect={setCpTierFilter}
            contentContainerStyle={styles.tierChipContainer}
          />
        ) : null}

        {canManage ? (
          <View style={styles.toolbarRow}>
            {activeTab === 'partners' ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  resetPartnerForm();
                  setModalKind('partner');
                }}
                style={styles.primaryActionBtn}
              >
                <Text style={styles.primaryActionText}>+ Register Partner</Text>
              </TouchableOpacity>
            ) : null}

            {activeTab === 'outlets' ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setModalKind('outlet')}
                style={styles.primaryActionBtn}
              >
                <Text style={styles.primaryActionText}>+ Add Outlet</Text>
              </TouchableOpacity>
            ) : null}

            {activeTab === 'meetings' ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  if (l3ActivePartners.length > 0 && !mPartnerId) {
                    setMPartnerId(String(l3ActivePartners[0].id));
                  }
                  setModalKind('meeting');
                }}
                style={styles.primaryActionBtn}
              >
                <Text style={styles.primaryActionText}>+ Request L3 Meeting</Text>
              </TouchableOpacity>
            ) : null}

            {activeTab === 'payouts' ? (
              <View style={styles.payoutToolbar}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={submitting}
                  onPress={handleGenerateRetainers}
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>Generate Retainers</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    if (partners.length > 0 && !payPartnerId) {
                      setPayPartnerId(String(partners[0].id));
                    }
                    setModalKind('payout');
                  }}
                  style={styles.primaryActionBtn}
                >
                  <Text style={styles.primaryActionText}>+ Log Payout</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  const renderPartnerCard = (p: PartnerItem) => {
    const meta = CP_TYPE_META[p.cp_type] || CP_TYPE_META.BROKER_CP;
    const dialable = isDialablePhone(p.mobile);

    return (
      <View style={[styles.card, !p.is_active && styles.cardSuspended]}>
        <View style={styles.cardTopRow}>
          <View style={styles.badgeWrap}>
            <StatusBadge label={meta.short} tone={meta.tone} size="sm" />
            {p.cp_type === 'ACTIVE_CP' && p.active_level ? (
              <StatusBadge
                label={`${p.active_level} • ${p.tenure_days ?? 0}d`}
                tone="neutral"
                size="sm"
                showDot={false}
              />
            ) : null}
            <StatusBadge
              label={p.is_active ? 'ACTIVE' : 'SUSPENDED'}
              tone={p.is_active ? 'success' : 'danger'}
              size="sm"
            />
          </View>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => handlePreviewInventory(p)}
            style={styles.accessPill}
          >
            <LockIcon size={12} color={colors.accent} />
            <Text style={styles.accessPillText}>Access</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.cardTitle}>
          {p.full_name}{' '}
          <Text style={styles.codeMono}>({p.partner_code})</Text>
        </Text>

        <Text style={styles.cardMeta}>
          {p.mobile || '—'} • {p.city || '—'}
          {p.company_name ? ` • ${p.company_name}` : ''}
        </Text>

        {/* Tier-Specific Strip */}
        {p.cp_type === 'BROKER_CP' ? (
          <View style={styles.tierBox}>
            <Text style={styles.tierText}>
              Office: {p.has_office_setup ? p.office_address || p.city || 'Verified' : 'Not set'}
            </Text>
            <Text style={styles.tierHighlight}>
              Split: {p.co_broking_split_pct ?? 50}%
            </Text>
          </View>
        ) : null}

        {p.cp_type === 'ACTIVE_CP' ? (
          <View style={styles.tierBox}>
            <Text style={styles.tierText}>
              Certified: {p.is_certified ? 'Yes' : 'No'} • Record:{' '}
              {p.clean_record === false ? 'Flagged' : 'Clean'}
            </Text>
            <Text style={styles.tierSub}>
              Lifecycle: {p.cp_status || (p.is_active ? 'ACTIVE' : 'SUSPENDED')}
            </Text>
          </View>
        ) : null}

        {p.cp_type === 'REFERRAL_PARTNER' ? (
          <View style={styles.tierBox}>
            <Text style={styles.tierText}>
              Reward: {formatInrPrice(p.fixed_reward_amount)}
            </Text>
            <Text style={styles.tierHighlight}>
              FY {p.current_fy || ''}: {p.fy_rewards_used ?? 0}/{p.annual_reward_limit ?? 5}
            </Text>
          </View>
        ) : null}

        {p.cp_type === 'CREATOR_PARTNER' ? (
          <View style={styles.tierBox}>
            <Text style={styles.tierText}>
              Ref: {p.tracking_code || '—'} • {p.tracked_leads_count ?? 0} leads
            </Text>
            <Text style={styles.tierHighlight}>
              {p.is_top_creator
                ? `${formatInrPrice(p.monthly_retainer_amount)}/mo`
                : `${p.commission_pct ?? 2}% comm`}
            </Text>
          </View>
        ) : null}

        {p.suspension_reason ? (
          <Text style={styles.suspendedReason}>
            Suspended: {p.suspension_reason}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <View style={styles.contactBtns}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openTel(p.mobile)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                Call
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openWhatsApp(p.mobile, p.full_name)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <MessageSquareIcon
                size={14}
                color={dialable ? colors.success : colors.textMuted}
              />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                WhatsApp
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setSelectedPartner(p);
              setPartnerSheetVisible(true);
            }}
            style={styles.manageBtn}
          >
            <Text style={styles.manageBtnText}>Actions</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderOutletCard = (o: OutletItem) => {
    const dialable = isDialablePhone(o.manager_mobile);
    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{o.outlet_code}</Text>
          <StatusBadge
            label={o.is_active ? 'Active' : 'Inactive'}
            tone={o.is_active ? 'success' : 'neutral'}
            size="sm"
          />
        </View>

        <Text style={styles.cardTitle}>{o.name}</Text>

        <View style={styles.inlineRow}>
          <MapPinIcon size={14} color={colors.primary} />
          <Text style={styles.cardMeta}>
            {o.locality ? `${o.locality}, ${o.city}` : o.city}
          </Text>
        </View>

        <Text style={styles.cardMeta}>
          Manager: {o.manager_name || 'Unassigned'}
          {o.manager_mobile ? ` (${o.manager_mobile})` : ''} • {o.active_partner_count ?? 0} partners
        </Text>

        <View style={styles.cardFooter}>
          <View style={styles.contactBtns}>
            {dialable ? (
              <>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openTel(o.manager_mobile)}
                  style={styles.iconChip}
                >
                  <PhoneIcon size={14} color={colors.primary} />
                  <Text style={styles.iconChipText}>Call</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openWhatsApp(o.manager_mobile, o.manager_name)}
                  style={styles.iconChip}
                >
                  <MessageSquareIcon size={14} color={colors.success} />
                  <Text style={styles.iconChipText}>WhatsApp</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>

          {canManage ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleToggleOutlet(o)}
              style={[
                styles.manageBtn,
                o.is_active ? styles.btnOutline : styles.btnCrimson,
              ]}
            >
              <Text
                style={[
                  styles.manageBtnText,
                  o.is_active ? styles.btnOutlineText : styles.btnCrimsonText,
                ]}
              >
                {o.is_active ? 'Deactivate' : 'Activate'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const renderRequestCard = (req: FranchiseeRequestItem) => {
    const details = req.details || {};
    const dialable = isDialablePhone(req.mobile);
    const applicantName = details.owner_name || req.full_name || 'Applicant';

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>#{req.id}</Text>
          <StatusBadge label={req.status || 'NEW'} size="sm" />
        </View>

        <Text style={styles.cardTitle}>
          {details.company_name || 'Franchisee Applicant'}
        </Text>
        <Text style={styles.cardMeta}>
          Owner: {applicantName} • {details.city || '—'}
          {details.experience_years ? ` • ${details.experience_years} yrs exp` : ''}
        </Text>
        {details.office_address ? (
          <Text style={styles.cardMeta} numberOfLines={2}>
            Address: {details.office_address}
          </Text>
        ) : null}
        <Text style={styles.cardMeta}>
          {req.mobile || '—'}
          {req.email ? ` • ${req.email}` : ''} • {formatRelativeDate(req.created_at)}
        </Text>

        <View style={styles.cardFooter}>
          <View style={styles.contactBtns}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openTel(req.mobile)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                Call
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openWhatsApp(req.mobile, applicantName)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <MessageSquareIcon
                size={14}
                color={dialable ? colors.success : colors.textMuted}
              />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                WhatsApp
              </Text>
            </TouchableOpacity>
          </View>

          {canManage ? (
            <View style={styles.actionPair}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handleConvertRequestToLead(req)}
                style={[styles.manageBtn, styles.btnOutline]}
              >
                <Text style={[styles.manageBtnText, styles.btnOutlineText]}>
                  To Lead
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handleOnboardFromRequest(req)}
                style={[styles.manageBtn, styles.btnCrimson]}
              >
                <Text style={[styles.manageBtnText, styles.btnCrimsonText]}>
                  Onboard
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderMeetingCard = (m: MeetingItem) => {
    const isRequested = (m.status || '').toUpperCase() === 'REQUESTED';
    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{m.meeting_code}</Text>
          <StatusBadge label={m.status} size="sm" />
        </View>

        <Text style={styles.cardTitle}>
          {m.partner_name || 'Partner'}{' '}
          {m.partner_code ? <Text style={styles.codeMono}>({m.partner_code})</Text> : null}
        </Text>

        <Text style={styles.cardMeta}>
          Property: {m.property_id || '—'}
          {m.lead_id ? ` • Lead: ${m.lead_id}` : ''}
        </Text>

        <View style={styles.inlineRow}>
          <CalendarIcon size={13} color={colors.textSecondary} />
          <Text style={styles.cardMeta}>
            Slot: {formatRelativeDate(m.requested_slot)}
          </Text>
        </View>

        {m.notes ? (
          <Text style={styles.cardMeta} numberOfLines={2}>
            Notes: {m.notes}
          </Text>
        ) : null}

        {canManage && isRequested ? (
          <View style={[styles.cardFooter, styles.footerEnd]}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleUpdateMeetingStatus(m, 'REJECTED')}
              style={[styles.manageBtn, styles.btnOutline]}
            >
              <Text style={[styles.manageBtnText, styles.btnOutlineText]}>Reject</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleUpdateMeetingStatus(m, 'APPROVED')}
              style={[styles.manageBtn, styles.btnCrimson]}
            >
              <Text style={[styles.manageBtnText, styles.btnCrimsonText]}>Approve</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  };

  const renderPayoutCard = (pay: PayoutItem) => {
    const isSettled = (pay.status || '').toUpperCase() === 'SETTLED';
    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{pay.payout_code}</Text>
          <StatusBadge
            label={pay.status}
            tone={isSettled ? 'success' : 'warning'}
            size="sm"
          />
        </View>

        <Text style={styles.cardTitle}>
          {pay.partner_name || 'Partner'}{' '}
          {pay.partner_code ? <Text style={styles.codeMono}>({pay.partner_code})</Text> : null}
        </Text>

        <Text style={styles.cardMeta}>
          {pay.payout_type || 'COMMISSION'} • FY {pay.fiscal_year || '—'}
        </Text>

        <Text style={styles.cardMeta}>
          {pay.property_title || pay.lead_id || 'Commission'}
          {pay.deal_amount ? ` • Deal: ${formatInrPrice(pay.deal_amount)}` : ''}
        </Text>

        <View style={styles.cardFooter}>
          <Text style={styles.payoutAmount}>
            {formatInrPrice(pay.commission_amount)}
          </Text>

          {canManage && !isSettled ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleMarkPayoutSettled(pay)}
              style={[styles.manageBtn, styles.btnCrimson]}
            >
              <Text style={[styles.manageBtnText, styles.btnCrimsonText]}>
                Mark Settled
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const renderItem = ({ item }: { item: any }) => {
    switch (activeTab) {
      case 'partners':
        return renderPartnerCard(item as PartnerItem);
      case 'outlets':
        return renderOutletCard(item as OutletItem);
      case 'requests':
        return renderRequestCard(item as FranchiseeRequestItem);
      case 'meetings':
        return renderMeetingCard(item as MeetingItem);
      case 'payouts':
        return renderPayoutCard(item as PayoutItem);
      default:
        return null;
    }
  };

  if (!canAccessFranchise || availableTabs.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
        <ScreenHeader
          title="Franchise & Partners"
          subtitle="Channel partners, outlets & payouts"
          showBack={navigation.canGoBack()}
          onBack={() => navigation.goBack()}
          variant="brand"
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view Franchise & Channel Partner records."
          icon={<LockIcon size={26} color={colors.primary} />}
          actionLabel={navigation.canGoBack() ? 'Go Back' : undefined}
          onAction={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <ScreenHeader
        title="Franchise & Partners"
        subtitle="4-tier partners, outlets & payouts"
        showBack={navigation.canGoBack()}
        onBack={() => navigation.goBack()}
        variant="brand"
        rightAction={
          <TouchableOpacity
            onPress={() => fetchAll(true)}
            activeOpacity={0.75}
            style={styles.headerRefreshBtn}
            accessibilityLabel="Refresh"
          >
            <RotateCcwIcon size={18} color={colors.textWhite} />
          </TouchableOpacity>
        }
      />

      <View style={styles.tabBarWrap}>
        <FilterChipBar
          items={tabItems}
          selectedKey={activeTab}
          onSelect={(key) => {
            setSearchQuery('');
            setActiveTab(key);
          }}
        />
      </View>

      {loading && partners.length === 0 && outlets.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading Franchise Network...</Text>
        </View>
      ) : (
        <FlatList
          data={activeListData}
          keyExtractor={(item, idx) => `${activeTab}-${item?.id ?? item?.partner_code ?? idx}`}
          renderItem={renderItem}
          ListHeaderComponent={renderHeaderSection}
          ListEmptyComponent={
            <EmptyState
              title={`No ${activeTab} found`}
              description="Try clearing the search query or add a new record."
              icon={
                activeTab === 'requests' ? (
                  <InboxIcon size={26} color={colors.primary} />
                ) : (
                  <UsersIcon size={26} color={colors.primary} />
                )
              }
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAll(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Partner Action Sheet */}
      <ActionSheetModal
        visible={partnerSheetVisible}
        onClose={() => setPartnerSheetVisible(false)}
        title={selectedPartner?.full_name || 'Partner Actions'}
        subtitle={
          selectedPartner
            ? `${selectedPartner.partner_code} • ${CP_TYPE_META[selectedPartner.cp_type]?.short || selectedPartner.cp_type}`
            : undefined
        }
        options={partnerActionOptions}
      />

      {/* Register Partner Modal */}
      <ActionSheetModal
        visible={modalKind === 'partner'}
        onClose={() => setModalKind(null)}
        title="Register Channel Partner"
        subtitle="Select tier and enter partner onboarding details"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Partner Tier</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.tierSelectRow}>
              {(
                ['BROKER_CP', 'ACTIVE_CP', 'REFERRAL_PARTNER', 'CREATOR_PARTNER'] as CPType[]
              ).map((t) => {
                const active = pType === t;
                return (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setPType(t)}
                    style={[styles.tierPill, active && styles.tierPillActive]}
                  >
                    <Text style={[styles.tierPillText, active && styles.tierPillTextActive]}>
                      {CP_TYPE_META[t].short}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <Text style={styles.fieldLabel}>Full Name *</Text>
          <TextInput
            value={pName}
            onChangeText={setPName}
            placeholder="Partner full name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Mobile *</Text>
              <TextInput
                value={pMobile}
                onChangeText={setPMobile}
                keyboardType="phone-pad"
                placeholder="10-digit mobile"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>City *</Text>
              <TextInput
                value={pCity}
                onChangeText={setPCity}
                placeholder="Jaipur"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          {pType === 'BROKER_CP' ? (
            <View style={styles.tierFormBox}>
              <Text style={styles.fieldLabel}>Agency / Firm Name</Text>
              <TextInput
                value={pCompany}
                onChangeText={setPCompany}
                placeholder="Agency name"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Office Address</Text>
              <TextInput
                value={pOfficeAddress}
                onChangeText={setPOfficeAddress}
                placeholder="Office address"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Own Office Verified</Text>
                <Switch
                  value={pHasOffice}
                  onValueChange={setPHasOffice}
                  trackColor={{ true: colors.primary }}
                />
              </View>
              <Text style={styles.fieldLabel}>Co-Broking Split %</Text>
              <TextInput
                value={pCoSplit}
                onChangeText={setPCoSplit}
                keyboardType="numeric"
                placeholder="50"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          ) : null}

          {pType === 'ACTIVE_CP' ? (
            <View style={styles.tierFormBox}>
              <Text style={styles.helperText}>
                Starts at L1 (0–30 days). Accompanied visits only until certified & promoted.
              </Text>
              <Text style={styles.fieldLabel}>Commission %</Text>
              <TextInput
                value={pComm}
                onChangeText={setPComm}
                keyboardType="decimal-pad"
                placeholder="2.0"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          ) : null}

          {pType === 'REFERRAL_PARTNER' ? (
            <View style={styles.tierFormBox}>
              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>Fixed Reward (₹)</Text>
                  <TextInput
                    value={pFixedReward}
                    onChangeText={setPFixedReward}
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>Annual FY Limit</Text>
                  <TextInput
                    value={pAnnualLimit}
                    onChangeText={setPAnnualLimit}
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {pType === 'CREATOR_PARTNER' ? (
            <View style={styles.tierFormBox}>
              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>Tracking Code</Text>
                  <TextInput
                    value={pTrackingCode}
                    onChangeText={setPTrackingCode}
                    placeholder="ROHIT26"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>Social Handle</Text>
                  <TextInput
                    value={pSocialHandle}
                    onChangeText={setPSocialHandle}
                    placeholder="@handle"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Top Creator (Retainer)</Text>
                <Switch
                  value={pTopCreator}
                  onValueChange={setPTopCreator}
                  trackColor={{ true: colors.primary }}
                />
              </View>
              <Text style={styles.fieldLabel}>Monthly Retainer (₹)</Text>
              <TextInput
                value={pRetainer}
                onChangeText={setPRetainer}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
          ) : null}

          {outlets.length > 0 ? (
            <>
              <Text style={styles.fieldLabel}>Assign Outlet (Optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.tierSelectRow}>
                  <TouchableOpacity
                    onPress={() => setPOutletId('')}
                    style={[styles.tierPill, !pOutletId && styles.tierPillActive]}
                  >
                    <Text style={[styles.tierPillText, !pOutletId && styles.tierPillTextActive]}>
                      Central Desk
                    </Text>
                  </TouchableOpacity>
                  {outlets.map((o) => {
                    const active = pOutletId === String(o.id);
                    return (
                      <TouchableOpacity
                        key={o.id}
                        onPress={() => setPOutletId(String(o.id))}
                        style={[styles.tierPill, active && styles.tierPillActive]}
                      >
                        <Text style={[styles.tierPillText, active && styles.tierPillTextActive]}>
                          {o.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Optional Portal Login</Text>
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <TextInput
                value={pUsername}
                onChangeText={setPUsername}
                autoCapitalize="none"
                placeholder="Username"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <TextInput
                value={pPassword}
                onChangeText={setPPassword}
                secureTextEntry
                placeholder="Password (6+)"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handleCreatePartner}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Saving...' : 'Save Partner'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Add Outlet Modal */}
      <ActionSheetModal
        visible={modalKind === 'outlet'}
        onClose={() => setModalKind(null)}
        title="Add Franchise Outlet"
        subtitle="Register a regional branch office"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Outlet Name *</Text>
          <TextInput
            value={oName}
            onChangeText={setOName}
            placeholder="e.g., Vaishali Nagar Branch"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>City *</Text>
              <TextInput
                value={oCity}
                onChangeText={setOCity}
                placeholder="Jaipur"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Locality</Text>
              <TextInput
                value={oLocality}
                onChangeText={setOLocality}
                placeholder="Locality"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Manager Name</Text>
              <TextInput
                value={oManager}
                onChangeText={setOManager}
                placeholder="Branch manager"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Manager Mobile</Text>
              <TextInput
                value={oMobile}
                onChangeText={setOMobile}
                keyboardType="phone-pad"
                placeholder="Mobile"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>
          <TouchableOpacity
            disabled={submitting}
            onPress={handleCreateOutlet}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Saving...' : 'Create Outlet'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Log Payout Modal */}
      <ActionSheetModal
        visible={modalKind === 'payout'}
        onClose={() => setModalKind(null)}
        title="Log Commission / Payout"
        subtitle="Record pending payout for a channel partner"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Channel Partner *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.tierSelectRow}>
              {partners.map((p) => {
                const active = payPartnerId === String(p.id);
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => setPayPartnerId(String(p.id))}
                    style={[styles.tierPill, active && styles.tierPillActive]}
                  >
                    <Text style={[styles.tierPillText, active && styles.tierPillTextActive]}>
                      {p.full_name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Lead ID</Text>
              <TextInput
                value={payLeadId}
                onChangeText={setPayLeadId}
                placeholder="OB-2026-0001"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Property Title</Text>
              <TextInput
                value={payProp}
                onChangeText={setPayProp}
                placeholder="Property"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Deal Amount (₹)</Text>
              <TextInput
                value={payDeal}
                onChangeText={setPayDeal}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Commission (₹)</Text>
              <TextInput
                value={payComm}
                onChangeText={setPayComm}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Note / Reference</Text>
          <TextInput
            value={payNote}
            onChangeText={setPayNote}
            placeholder="Reference note"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            disabled={submitting}
            onPress={handleCreatePayout}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Saving...' : 'Save Payout'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Request L3 Meeting Modal */}
      <ActionSheetModal
        visible={modalKind === 'meeting'}
        onClose={() => setModalKind(null)}
        title="Request L3 Mediated Meeting"
        subtitle="Schedule Omshiv-supervised meeting for an L3 Active CP"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>L3 Active CP *</Text>
          {l3ActivePartners.length === 0 ? (
            <Text style={styles.helperText}>
              No active L3 partners available. Promote an Active CP to L3 first.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.tierSelectRow}>
                {l3ActivePartners.map((p) => {
                  const active = mPartnerId === String(p.id);
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => setMPartnerId(String(p.id))}
                      style={[styles.tierPill, active && styles.tierPillActive]}
                    >
                      <Text style={[styles.tierPillText, active && styles.tierPillTextActive]}>
                        {p.full_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          <View style={styles.twoCol}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Property ID *</Text>
              <TextInput
                value={mPropertyId}
                onChangeText={setMPropertyId}
                placeholder="OP-2026-00001"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Lead ID</Text>
              <TextInput
                value={mLeadId}
                onChangeText={setMLeadId}
                placeholder="Optional"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Requested Slot (YYYY-MM-DD HH:MM)</Text>
          <TextInput
            value={mSlot}
            onChangeText={setMSlot}
            placeholder="Leave blank for immediate slot"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Supervisor Notes</Text>
          <TextInput
            value={mNotes}
            onChangeText={setMNotes}
            placeholder="Notes for Omshiv supervisor"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            disabled={submitting || l3ActivePartners.length === 0}
            onPress={handleCreateMeeting}
            style={[
              styles.submitBtn,
              (submitting || l3ActivePartners.length === 0) && styles.btnDisabled,
            ]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Submitting...' : 'Submit Meeting Request'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Suspend Partner Modal */}
      <ActionSheetModal
        visible={modalKind === 'suspend'}
        onClose={() => setModalKind(null)}
        title={`Instant Suspend — ${selectedPartner?.full_name || ''}`}
        subtitle="Immediately revokes inventory, meeting & payout access"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Suspension Reason *</Text>
          <TextInput
            value={suspendReason}
            onChangeText={setSuspendReason}
            multiline
            numberOfLines={3}
            placeholder="Reason for suspension / violation details"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, styles.textArea]}
          />
          <TouchableOpacity
            disabled={submitting}
            onPress={handleConfirmSuspend}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Suspending...' : 'Confirm Instant Suspend'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Issue Warning Modal */}
      <ActionSheetModal
        visible={modalKind === 'warn'}
        onClose={() => setModalKind(null)}
        title={`Issue Warning — ${selectedPartner?.full_name || ''}`}
        subtitle="Logs a VERBAL compliance warning on partner record"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Warning Note *</Text>
          <TextInput
            value={warnNote}
            onChangeText={setWarnNote}
            multiline
            numberOfLines={3}
            placeholder="Describe the compliance issue..."
            placeholderTextColor={colors.textMuted}
            style={[styles.input, styles.textArea]}
          />
          <TouchableOpacity
            disabled={submitting}
            onPress={handleSubmitWarning}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Logging...' : 'Log Warning'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Lifecycle Status Sheet */}
      <ActionSheetModal
        visible={modalKind === 'lifecycle'}
        onClose={() => setModalKind(null)}
        title="Update Lifecycle Status"
        subtitle={selectedPartner?.full_name}
        options={LIFECYCLE_STATUSES.map((st) => ({
          key: st,
          label: st,
          onPress: () => {
            if (selectedPartner) {
              handleLifecycleChange(selectedPartner, st);
            }
          },
        }))}
      />

      {/* Inventory Access Preview Modal */}
      <ActionSheetModal
        visible={modalKind === 'inventory'}
        onClose={() => setModalKind(null)}
        title="Inventory Access Preview"
        subtitle={previewPartnerName}
      >
        {previewLoading ? (
          <View style={styles.previewLoading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Checking server-scoped access...</Text>
          </View>
        ) : previewError ? (
          <View style={styles.errorBanner}>
            <AlertCircleIcon size={16} color={colors.primary} />
            <Text style={styles.errorBannerText}>BLOCKED: {previewError}</Text>
          </View>
        ) : previewData ? (
          <View style={styles.formWrap}>
            {previewData.message ? (
              <View style={styles.tierFormBox}>
                <Text style={styles.tierText}>{previewData.message}</Text>
              </View>
            ) : null}
            <View style={styles.badgeWrap}>
              <StatusBadge
                label={`Browse: ${previewData.can_browse_inventory ? 'Allowed' : 'Locked'}`}
                tone={previewData.can_browse_inventory ? 'success' : 'neutral'}
                size="sm"
              />
              <StatusBadge
                label={`Owner Contact: ${previewData.can_view_owner_contact ? 'Visible' : 'Masked'}`}
                tone={previewData.can_view_owner_contact ? 'info' : 'warning'}
                size="sm"
              />
              <StatusBadge
                label={`L3 Meeting: ${previewData.can_request_mediated_meeting ? 'Unlocked' : 'Locked'}`}
                tone={previewData.can_request_mediated_meeting ? 'success' : 'neutral'}
                size="sm"
              />
            </View>
            {(previewData.items || []).slice(0, 5).map((item) => (
              <View key={item.property_id} style={styles.previewItem}>
                <View style={styles.col}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.title || item.property_id}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {item.locality ? `${item.locality}, ${item.city}` : item.city} • Owner:{' '}
                    {item.owner_name || 'Masked'}
                  </Text>
                </View>
                <Text style={styles.payoutAmount}>
                  {formatInrPrice(item.expected_price)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerRefreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBarWrap: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  listHeader: {
    gap: 12,
    marginBottom: 4,
  },
  kpiGrid: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
  },
  searchBar: {
    marginTop: 2,
  },
  tierChipContainer: {
    paddingHorizontal: 0,
    paddingVertical: 2,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  payoutToolbar: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryActionBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  primaryActionText: {
    color: colors.textWhite,
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryActionBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  secondaryActionText: {
    color: colors.textWhite,
    fontSize: 13,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    ...shadows.card,
  },
  cardSuspended: {
    borderColor: '#FECACA',
    backgroundColor: '#FFFDFD',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  accessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  accessPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accent,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  codeMono: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  cardMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tierBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  tierText: {
    flex: 1,
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  tierSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  tierHighlight: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  suspendedReason: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  footerEnd: {
    justifyContent: 'flex-end',
  },
  contactBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionPair: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    minHeight: 36,
  },
  iconChipDisabled: {
    opacity: 0.45,
  },
  iconChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  iconChipTextDisabled: {
    color: colors.textMuted,
  },
  manageBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.accent,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  manageBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  btnCrimson: {
    backgroundColor: colors.primary,
  },
  btnCrimsonText: {
    color: colors.textWhite,
  },
  btnOutline: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnOutlineText: {
    color: colors.textPrimary,
  },
  payoutAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.success,
  },
  formWrap: {
    gap: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: -4,
  },
  helperText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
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
    minHeight: 44,
  },
  textArea: {
    minHeight: 84,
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
  tierSelectRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
  },
  tierPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  tierPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tierPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tierPillTextActive: {
    color: colors.textWhite,
  },
  tierFormBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    color: colors.textWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  previewLoading: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
});

export default FranchiseScreen;
