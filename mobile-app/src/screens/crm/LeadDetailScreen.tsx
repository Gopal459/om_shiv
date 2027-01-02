import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Linking,
  Alert,
  TextInput,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  safeList,
  sanitizePhone,
} from '../../utils/formatters';
import { RootStackParamList } from '../../navigation/types';
import {
  ScreenHeader,
  StatusBadge,
  StatusTone,
  EmptyState,
  ActionSheetModal,
  LinkedInventoryCard,
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  MapPinIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  LayersIcon,
  PropertiesTabIcon,
  PipelineTabIcon,
} from '../../components/CrmIcons';
import {
  ClockIcon,
  CalendarIcon,
  MailIcon,
  FileTextIcon,
  ShieldCheckIcon,
  CheckCircleIcon,
  UsersIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type DetailRouteProp = RouteProp<RootStackParamList, 'LeadDetail'>;
type DetailNavigationProp = NativeStackNavigationProp<RootStackParamList, 'LeadDetail'>;

type ActiveModalType =
  | 'CALL'
  | 'FOLLOWUP'
  | 'STAGE'
  | 'ASSIGN'
  | 'PROPERTY'
  | 'CONVERT_OPP'
  | null;

type CallBudgetUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
type ConsentChannel = 'WHATSAPP' | 'VOICE';

interface LeadActivity {
  id?: number | string;
  action_type?: string;
  outcome?: string;
  note?: string;
  created_at?: string;
  logged_by?: string;
  performed_by?: string;
  stage_after?: string;
}

interface AiLogItem {
  id?: number | string;
  agent_name?: string;
  status?: string;
  mode?: string;
  output_response?: string;
  created_at?: string;
}

interface AssigneeOption {
  employee_id: string;
  name: string;
  role_name?: string | null;
  role_code?: string | null;
}

interface StageOption {
  value: string;
  label: string;
  statusNum: number;
  stageNum: number;
  tone: StatusTone;
  buyOnly?: boolean;
}

const STAGE_OPTIONS: StageOption[] = [
  { value: 'NEW', label: 'New Intake', statusNum: 0, stageNum: 1, tone: 'info' },
  { value: 'CONNECTED', label: 'In Progress', statusNum: 1, stageNum: 1, tone: 'purple' },
  { value: 'SITE_VISIT', label: 'Site Visit / Inspection', statusNum: 1, stageNum: 2, tone: 'info' },
  { value: 'RESITE_VISIT', label: 'Re-Site Visit', statusNum: 1, stageNum: 3, tone: 'info', buyOnly: true },
  { value: 'QUALIFIED', label: 'Qualified Deals', statusNum: 4, stageNum: 2, tone: 'warning' },
  { value: 'CONVERTED', label: 'Deal Closed / Won', statusNum: 5, stageNum: 4, tone: 'success' },
  { value: 'LOST', label: 'Disqualified / Lost', statusNum: 2, stageNum: 1, tone: 'danger' },
];

const CALL_OUTCOMES = [
  'Connected',
  'Site Visit Planned',
  'Ringing',
  'Call Back Later',
  'Not Interested',
] as const;

const TEMPERATURES = ['HOT', 'WARM', 'COLD'] as const;

const CALL_BUDGET_UNITS: CallBudgetUnit[] = ['Lakh', 'Crore', 'Thousand', 'Rupees'];
const CALL_BUDGET_MULTIPLIER: Record<CallBudgetUnit, number> = {
  Crore: 10_000_000,
  Lakh: 100_000,
  Thousand: 1_000,
  Rupees: 1,
};

function isValidCallablePhone(raw?: string | null): boolean {
  if (!raw) return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function formatDisplayPhone(raw?: string | null): string {
  if (!raw || !String(raw).trim()) return 'Not Provided';
  if (/[xX*]/.test(raw)) return String(raw).trim();
  const digits = sanitizePhone(raw);
  if (!digits) return 'Not Provided';
  const last10 = digits.slice(-10);
  if (last10.length === 10) {
    return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
  }
  return String(raw).trim();
}

function formatDealPriceText(val?: number | string | null): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num) || num <= 0) return 'Negotiable / Open';
  if (num >= 10_000_000) return `₹ ${Number((num / 10_000_000).toFixed(2))} Crore`;
  if (num >= 100_000) return `₹ ${Number((num / 100_000).toFixed(2))} Lakh`;
  return `₹ ${Math.round(num).toLocaleString('en-IN')}`;
}

function formatDateTime(dateStr?: string | null, fallback = 'Not Specified'): string {
  if (!dateStr) return fallback;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  try {
    return parsed.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return String(dateStr);
  }
}

function toInputDateTime(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function buildPresetDateTime(preset: '2hours' | 'tomorrow11' | '3days' | 'nextweek'): string {
  const d = new Date();
  if (preset === '2hours') {
    d.setHours(d.getHours() + 2);
  } else if (preset === 'tomorrow11') {
    d.setDate(d.getDate() + 1);
    d.setHours(11, 0, 0, 0);
  } else if (preset === '3days') {
    d.setDate(d.getDate() + 3);
    d.setHours(11, 0, 0, 0);
  } else {
    d.setDate(d.getDate() + 7);
    d.setHours(11, 0, 0, 0);
  }
  return toInputDateTime(d);
}

function parseInputDateTimeToIso(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function resolveStageLabel(stage?: string | number | null): { label: string; tone: StatusTone } {
  const upper = String(stage || 'NEW').toUpperCase();
  const match = STAGE_OPTIONS.find((s) => s.value === upper);
  if (match) return { label: match.label, tone: match.tone };
  return { label: upper.replace(/_/g, ' '), tone: 'info' };
}

export const LeadDetailScreen: React.FC = () => {
  const navigation = useNavigation<DetailNavigationProp>();
  const route = useRoute<DetailRouteProp>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const leadId = route.params?.leadId;
  const initialLead = route.params?.lead || null;

  // Permission gates matching web LeadDetail.tsx
  const canCall = hasPermission(user, 'leads', 'call_log');
  const canWhatsApp = hasPermission(user, 'leads', 'whatsapp');
  const canFollowUp = hasPermission(user, 'leads', 'follow_up');
  const canEditStage = hasPermission(user, 'leads', 'edit_stage');
  const canReassign = hasPermission(user, 'leads', 'reassign');
  const canLinkProperty = hasPermission(user, 'leads', 'link_property');
  const canConvert = hasPermission(user, 'leads', 'convert_inquiries');

  const [lead, setLead] = useState<any>(initialLead);
  const [loading, setLoading] = useState(!initialLead);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  // AI execution logs & dual-channel consent state
  const [aiLogs, setAiLogs] = useState<AiLogItem[]>([]);
  const [consentChannels, setConsentChannels] = useState<
    Record<ConsentChannel, { is_opted_in?: boolean }>
  >({
    WHATSAPP: { is_opted_in: false },
    VOICE: { is_opted_in: false },
  });
  const [togglingChannel, setTogglingChannel] = useState<ConsentChannel | null>(null);

  // Assignees
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const assigneesLoadedRef = useRef(false);
  const hasLoadedRef = useRef(Boolean(initialLead));
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Single active modal state with 220ms deferred switching
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);

  // Form states
  const [submitting, setSubmitting] = useState(false);
  const [callOutcome, setCallOutcome] = useState<string>('Connected');
  const [callTemp, setCallTemp] = useState<(typeof TEMPERATURES)[number]>('WARM');
  const [callBudgetInput, setCallBudgetInput] = useState('');
  const [callBudgetUnit, setCallBudgetUnit] = useState<CallBudgetUnit>('Lakh');
  const [followUpInput, setFollowUpInput] = useState('');
  const [modalNote, setModalNote] = useState('');

  // Reassign state
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('');
  const [assignRemark, setAssignRemark] = useState('');

  // Inline quick internal note state
  const [inlineNote, setInlineNote] = useState('');
  const [postingInlineNote, setPostingInlineNote] = useState(false);

  // Convert to Opportunity modal state
  const [oppName, setOppName] = useState('');
  const [oppLocality, setOppLocality] = useState('');
  const [oppBudget, setOppBudget] = useState('');
  const [oppRemark, setOppRemark] = useState('');

  useEffect(() => {
    return () => {
      if (modalTimerRef.current) {
        clearTimeout(modalTimerRef.current);
      }
    };
  }, []);

  const switchModal = useCallback(
    (next: ActiveModalType, prepare?: () => void) => {
      if (modalTimerRef.current) {
        clearTimeout(modalTimerRef.current);
        modalTimerRef.current = null;
      }
      if (activeModal && next && activeModal !== next) {
        setActiveModal(null);
        modalTimerRef.current = setTimeout(() => {
          prepare?.();
          setActiveModal(next);
        }, 220);
      } else {
        prepare?.();
        setActiveModal(next);
      }
    },
    [activeModal]
  );

  const fetchAssignees = useCallback(async () => {
    if (!canReassign || assigneesLoadedRef.current) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.LEADS.ASSIGNEES);
      const list = safeList<AssigneeOption>(res.data);
      setAssignees(list);
      assigneesLoadedRef.current = true;
    } catch {
      // Non-blocking
    }
  }, [canReassign]);

  const fetchLeadDetail = useCallback(
    async (opts?: { isRefresh?: boolean }) => {
      if (!leadId) {
        setError('Missing lead identifier.');
        setLoading(false);
        return;
      }

      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!hasLoadedRef.current) {
        setLoading(true);
      }
      setError(null);
      setAccessDenied(false);

      try {
        const url = ADMIN_ENDPOINTS.LEADS.DETAIL.replace(':id', encodeURIComponent(String(leadId)));
        const res = await apiClient.get(url);
        const data = res.data;
        setLead(data);
        hasLoadedRef.current = true;

        if (data?.temperature) {
          const upper = String(data.temperature).toUpperCase();
          if (upper === 'HOT' || upper === 'WARM' || upper === 'COLD') {
            setCallTemp(upper);
          }
        }
        if (data?.assigned_to) {
          setSelectedAssigneeId(String(data.assigned_to));
        }

        // Parallel non-blocking AI logs & dual-channel consent fetch
        const mobileForConsent = isValidCallablePhone(data?.mobile) ? String(data.mobile) : null;
        const [logsResult, consentResult] = await Promise.allSettled([
          apiClient.get(ADMIN_ENDPOINTS.AI_AGENTS.LOGS, {
            params: { lead_id: String(leadId), limit: 10 },
          }),
          mobileForConsent
            ? apiClient.get(
                ADMIN_ENDPOINTS.AI_CONSENT.INSPECT.replace(
                  ':mobile',
                  encodeURIComponent(mobileForConsent)
                )
              )
            : Promise.resolve(null),
        ]);

        if (logsResult.status === 'fulfilled' && logsResult.value?.data) {
          const payload = logsResult.value.data;
          const logs = Array.isArray(payload?.logs) ? payload.logs : safeList<AiLogItem>(payload);
          setAiLogs(logs);
        }

        if (consentResult.status === 'fulfilled' && consentResult.value?.data) {
          const ch = consentResult.value.data?.channels || {};
          setConsentChannels({
            WHATSAPP: { is_opted_in: Boolean(ch.WHATSAPP?.is_opted_in) },
            VOICE: { is_opted_in: Boolean(ch.VOICE?.is_opted_in) },
          });
        }
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 403) {
          setAccessDenied(true);
          setError("You don't have access to this lead.");
        } else {
          const detail = err?.response?.data?.detail;
          setError(typeof detail === 'string' ? detail : 'Failed to load lead profile.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [leadId]
  );

  useEffect(() => {
    fetchLeadDetail();
    fetchAssignees();
  }, [fetchLeadDetail, fetchAssignees]);

  // Derived dynamic fields matching web LeadDetail.tsx
  const customerName = lead?.full_name || lead?.contact_name || 'Valued Client';
  const leadUid =
    lead?.lead_id && !String(lead.lead_id).startsWith('LEAD-')
      ? String(lead.lead_id)
      : String(lead?.lead_unique_id || leadId || '');
  const leadType = String(lead?.lead_type || 'BUY').toUpperCase();
  const isSellLead = leadType === 'SELL' || leadType === 'SELLER' || leadType === 'OWNER';
  const stageMeta = resolveStageLabel(lead?.stage);
  const currentStage = String(lead?.stage || 'NEW').toUpperCase();
  const currentTemp = String(
    lead?.temperature || (lead?.rating === 1 ? 'HOT' : lead?.rating === 3 ? 'COLD' : 'WARM')
  ).toUpperCase();

  const rawDealPrice = Number(lead?.deal_final_price || lead?.budget_to || 0);
  const formattedDealPrice = formatDealPriceText(rawDealPrice);

  const clientCity = lead?.preferred_city || lead?.city || lead?.address || '';
  const propertyAddress =
    lead?.indv_property_address ||
    lead?.preferred_locality ||
    lead?.locality ||
    lead?.property_address ||
    '';

  const linkedProperty = lead?.linked_property || null;
  const propertyCode =
    linkedProperty?.propertyid_no ||
    lead?.property_idno ||
    lead?.related_listing_id ||
    (Number(lead?.property_id) > 0 ? `PROP-${lead.property_id}` : '');
  const isPropertyLinked = Boolean(propertyCode || linkedProperty);

  const inventoryCategory = linkedProperty
    ? [linkedProperty.category_label, linkedProperty.subcat_label].filter(Boolean).join(' • ') ||
      linkedProperty.property_type_label ||
      'Linked Property'
    : lead?.property_type_label ||
      lead?.inventory_category ||
      (leadType === 'RENT'
        ? 'Residential Rental Flat'
        : leadType === 'PG'
        ? 'Paying Guest Accommodation'
        : 'Residential Apartment / Villa');

  const rawCustomerType = String(lead?.customer_type || lead?.user_type || '').toUpperCase();
  const customerTypeLabel =
    rawCustomerType === 'BROKER' || lead?.dealer_have === 1
      ? 'Broker / Dealer'
      : rawCustomerType === 'INVESTOR'
      ? 'Investor'
      : 'Direct User';

  const sourceName =
    lead?.lead_source_name || lead?.lead_source || lead?.source || lead?.source_name || 'Website Inbound';
  const assignedLabel =
    lead?.assigned_to_name || (lead?.assigned_to ? `Staff (${lead.assigned_to})` : 'Propira Central Desk');

  const altPhone = lead?.alternate_contact_mobile || lead?.alternate_mobile || '';
  const email = lead?.email || '';
  const nextFollowUp = lead?.follow_up_date || lead?.next_followup_at || lead?.followup_datetime || null;
  const targetRegistryDate = lead?.registry_date || lead?.deal_date || lead?.target_registry_date || null;
  const lastUpdatedAt = lead?.updated_at || lead?.last_contacted_at || null;
  const activities: LeadActivity[] = useMemo(
    () => safeList<LeadActivity>(lead?.activities),
    [lead?.activities]
  );
  const latestRemark = lead?.lead_remark || activities[0]?.note || '';

  const slaText = lead?.is_untouched
    ? '3h SLA Escalation Watch: Untouched'
    : lead?.sla_status
    ? String(lead.sla_status)
    : nextFollowUp
    ? `Next follow-up: ${formatDateTime(nextFollowUp)}`
    : 'SLA Status: Normal';

  const callablePhone = isValidCallablePhone(lead?.mobile) && !lead?.mobile_masked;

  const initials = useMemo(() => {
    return (
      customerName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p: string) => p[0].toUpperCase())
        .join('') || 'LD'
    );
  }, [customerName]);

  const visibleStageOptions = useMemo(
    () => STAGE_OPTIONS.filter((opt) => !opt.buyOnly || leadType === 'BUY'),
    [leadType]
  );

  // Computed Call Budget preview
  const computedCallBudgetRupees = useMemo(() => {
    const num = parseFloat(callBudgetInput);
    if (!callBudgetInput.trim() || !Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * CALL_BUDGET_MULTIPLIER[callBudgetUnit]);
  }, [callBudgetInput, callBudgetUnit]);

  // Modal openers
  const openCallModal = useCallback(() => {
    if (!canCall) return;
    switchModal('CALL', () => {
      setCallOutcome('Connected');
      setModalNote('');
      setFollowUpInput(buildPresetDateTime('tomorrow11'));
      if (rawDealPrice >= 10_000_000) {
        setCallBudgetUnit('Crore');
        setCallBudgetInput(String(Number((rawDealPrice / 10_000_000).toFixed(4))));
      } else if (rawDealPrice >= 100_000) {
        setCallBudgetUnit('Lakh');
        setCallBudgetInput(String(Number((rawDealPrice / 100_000).toFixed(4))));
      } else if (rawDealPrice >= 1_000 && rawDealPrice % 100 === 0) {
        setCallBudgetUnit('Thousand');
        setCallBudgetInput(String(Number((rawDealPrice / 1_000).toFixed(2))));
      } else if (rawDealPrice > 0) {
        setCallBudgetUnit('Rupees');
        setCallBudgetInput(String(Math.round(rawDealPrice)));
      } else {
        setCallBudgetUnit(leadType === 'BUY' ? 'Lakh' : 'Thousand');
        setCallBudgetInput('');
      }
    });
  }, [canCall, switchModal, rawDealPrice, leadType]);

  const openFollowUpModal = useCallback(() => {
    if (!canFollowUp && !canCall) return;
    switchModal('FOLLOWUP', () => {
      setFollowUpInput(buildPresetDateTime('tomorrow11'));
      setModalNote('');
    });
  }, [canFollowUp, canCall, switchModal]);

  const openAssignModal = useCallback(() => {
    if (!canReassign) return;
    fetchAssignees();
    switchModal('ASSIGN', () => {
      setSelectedAssigneeId(String(lead?.assigned_to || ''));
      setAssignRemark('');
    });
  }, [canReassign, fetchAssignees, switchModal, lead?.assigned_to]);

  const openConvertOppModal = useCallback(() => {
    if (lead?.opportunity_converted === 1) {
      navigation.navigate('MainTabs', { screen: 'OpportunitiesTab' });
      return;
    }
    if (!canConvert) return;
    switchModal('CONVERT_OPP', () => {
      setOppName(customerName);
      setOppLocality(propertyAddress || clientCity || '');
      setOppBudget(rawDealPrice > 0 ? String(Math.round(rawDealPrice)) : '');
      setOppRemark(latestRemark || `Converted from Lead ${leadUid}`);
    });
  }, [
    lead?.opportunity_converted,
    navigation,
    canConvert,
    switchModal,
    customerName,
    propertyAddress,
    clientCity,
    rawDealPrice,
    latestRemark,
    leadUid,
  ]);

  // Handlers
  const handleDial = useCallback(async () => {
    if (!callablePhone) {
      Alert.alert('Unavailable Number', 'This lead does not have an unmasked valid phone number.');
      return;
    }
    const url = buildTelUrl(lead?.mobile);
    if (!url) {
      Alert.alert('Invalid Phone Number', 'This lead does not have a valid phone number.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot Open Dialer', `Please dial ${lead?.mobile} manually.`);
    }
  }, [callablePhone, lead?.mobile]);

  const handleWhatsApp = useCallback(async () => {
    if (!canWhatsApp) return;
    if (!callablePhone) {
      Alert.alert('Unavailable Number', 'This lead does not have an unmasked valid WhatsApp number.');
      return;
    }
    const msg = `Hello ${customerName}, this is Propira regarding your inquiry for ${
      propertyAddress || `${leadType} Property`
    } (${leadUid}). We have selected verified properties matching your budget (${formattedDealPrice}).`;
    const url = buildWhatsAppUrl(lead?.mobile, msg);
    if (!url) {
      Alert.alert('Invalid Phone Number', 'This lead does not have a valid WhatsApp number.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
    }
  }, [canWhatsApp, callablePhone, customerName, propertyAddress, leadType, leadUid, formattedDealPrice, lead?.mobile]);

  const handleOpenEmail = useCallback(async () => {
    if (!email) return;
    try {
      await Linking.openURL(`mailto:${email}`);
    } catch {
      Alert.alert('Email', email);
    }
  }, [email]);

  const handleStageUpdate = useCallback(
    async (option: StageOption) => {
      if (!canEditStage || !leadId) return;
      setSubmitting(true);
      try {
        const url = ADMIN_ENDPOINTS.LEADS.STAGE.replace(':id', encodeURIComponent(String(leadId)));
        await apiClient.patch(url, {
          lead_status: option.statusNum,
          stage: option.value,
          remark: `Stage changed to ${option.label}`,
        });
        setActiveModal(null);
        Alert.alert('Stage Updated', `Lead moved to ${option.label}.`);
        fetchLeadDetail({ isRefresh: true });
      } catch (err: any) {
        const detail = err?.response?.data?.detail;
        Alert.alert('Update Failed', typeof detail === 'string' ? detail : 'Could not update lead stage.');
      } finally {
        setSubmitting(false);
      }
    },
    [canEditStage, leadId, fetchLeadDetail]
  );

  const handleCallOrFollowUpSubmit = useCallback(
    async (mode: 'CALL' | 'FOLLOWUP') => {
      if (!leadId) return;
      let followUpIso: string | null = null;
      if (followUpInput.trim()) {
        followUpIso = parseInputDateTimeToIso(followUpInput);
        if (!followUpIso) {
          Alert.alert('Invalid Date/Time', 'Please use YYYY-MM-DD HH:mm format or tap a quick preset.');
          return;
        }
        if (new Date(followUpIso).getTime() < Date.now() - 2 * 60 * 1000) {
          Alert.alert('Past Date Selected', 'Please select a future date & time for the follow-up.');
          return;
        }
      } else if (mode === 'FOLLOWUP') {
        Alert.alert('Follow-up Required', 'Please select a follow-up date & time.');
        return;
      }

      setSubmitting(true);
      try {
        const url = ADMIN_ENDPOINTS.LEADS.LOG_ACTION.replace(':id', encodeURIComponent(String(leadId)));
        const payload: Record<string, unknown> = {
          action_type: mode === 'CALL' ? 'CALL' : 'FOLLOW_UP',
          outcome: mode === 'CALL' ? callOutcome : 'Follow-up Scheduled',
          note:
            modalNote.trim() ||
            (mode === 'CALL' ? `Logged CALL (${callOutcome})` : `Follow-up scheduled for ${followUpInput}`),
          temperature: callTemp,
          follow_up_date: followUpIso,
        };
        if (mode === 'CALL' && computedCallBudgetRupees > 0) {
          payload.deal_final_price = computedCallBudgetRupees;
        }

        await apiClient.post(url, payload);
        setActiveModal(null);
        setModalNote('');
        Alert.alert(
          mode === 'CALL' ? 'Call Logged' : 'Follow-up Scheduled',
          'Interaction recorded and lead profile updated.'
        );
        fetchLeadDetail({ isRefresh: true });
      } catch (err: any) {
        const detail = err?.response?.data?.detail;
        Alert.alert('Save Failed', typeof detail === 'string' ? detail : 'Could not record interaction.');
      } finally {
        setSubmitting(false);
      }
    },
    [leadId, followUpInput, callOutcome, modalNote, callTemp, computedCallBudgetRupees, fetchLeadDetail]
  );

  const handleInlineNoteSubmit = useCallback(async () => {
    const text = inlineNote.trim();
    if (!text || !leadId) return;
    setPostingInlineNote(true);
    try {
      const url = ADMIN_ENDPOINTS.LEADS.LOG_ACTION.replace(':id', encodeURIComponent(String(leadId)));
      await apiClient.post(url, {
        action_type: 'NOTE',
        outcome: 'Note Added',
        note: text,
        temperature: currentTemp === 'HOT' || currentTemp === 'COLD' ? currentTemp : 'WARM',
      });
      setInlineNote('');
      fetchLeadDetail({ isRefresh: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      Alert.alert('Note Failed', typeof detail === 'string' ? detail : 'Could not post internal note.');
    } finally {
      setPostingInlineNote(false);
    }
  }, [inlineNote, leadId, currentTemp, fetchLeadDetail]);

  const handleReassignSubmit = useCallback(async () => {
    if (!canReassign || !leadId) return;
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.LEADS.ASSIGN.replace(':id', encodeURIComponent(String(leadId)));
      const targetStaff = assignees.find((a) => a.employee_id === selectedAssigneeId);
      await apiClient.patch(url, {
        assigned_to: selectedAssigneeId,
        remark:
          assignRemark.trim() ||
          `Reassigned lead to ${targetStaff?.name || selectedAssigneeId || 'Propira Central Desk'}`,
      });
      setActiveModal(null);
      setAssignRemark('');
      Alert.alert('Lead Reassigned', `Assigned to ${targetStaff?.name || 'Propira Central Desk'}.`);
      fetchLeadDetail({ isRefresh: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      Alert.alert('Reassign Failed', typeof detail === 'string' ? detail : 'Could not reassign lead.');
    } finally {
      setSubmitting(false);
    }
  }, [canReassign, leadId, assignees, selectedAssigneeId, assignRemark, fetchLeadDetail]);

  const handleToggleConsent = useCallback(
    async (channel: ConsentChannel) => {
      if (!callablePhone || !lead?.mobile) {
        Alert.alert('Unavailable Number', 'Cannot update consent without a valid unmasked phone number.');
        return;
      }
      const currentlyOptedIn = Boolean(consentChannels[channel]?.is_opted_in);
      const nextValue = !currentlyOptedIn;
      setTogglingChannel(channel);
      setConsentChannels((prev) => ({
        ...prev,
        [channel]: { is_opted_in: nextValue },
      }));

      try {
        const endpoint = nextValue
          ? ADMIN_ENDPOINTS.AI_CONSENT.OPT_IN
          : ADMIN_ENDPOINTS.AI_CONSENT.OPT_OUT;
        await apiClient.post(endpoint, {
          mobile: lead.mobile,
          channel,
          reason: nextValue
            ? `Staff opted in ${channel} consent on mobile CRM`
            : `Staff opted out ${channel} consent on mobile CRM`,
        });
      } catch (err: any) {
        setConsentChannels((prev) => ({
          ...prev,
          [channel]: { is_opted_in: currentlyOptedIn },
        }));
        const detail = err?.response?.data?.detail;
        Alert.alert(
          'Consent Update Failed',
          typeof detail === 'string' ? detail : `Could not update ${channel} consent.`
        );
      } finally {
        setTogglingChannel(null);
      }
    },
    [callablePhone, lead?.mobile, consentChannels]
  );

  const handleConvertOpportunitySubmit = useCallback(async () => {
    if (!canConvert || !lead) return;
    if (!callablePhone) {
      Alert.alert('Valid Mobile Required', 'Cannot convert a lead with a masked or invalid mobile number.');
      return;
    }
    const mobile10 = sanitizePhone(lead.mobile).slice(-10);
    const budgetNum = parseFloat(oppBudget.replace(/[^0-9.]/g, '')) || 0;
    const locations = oppLocality
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((locality_name) => ({
        locality_name,
        latitude: null,
        longitude: null,
        radius_km: 10,
      }));

    const propertyTypeNum = leadType === 'RENT' ? 1 : leadType === 'PG' ? 3 : 2;
    const normalizedCustomerType =
      rawCustomerType === 'BROKER' || lead?.dealer_have === 1
        ? 'BROKER'
        : rawCustomerType === 'INVESTOR'
        ? 'INVESTOR'
        : 'END_USER';

    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.OPPORTUNITIES.CREATE, {
        source_lead_id: leadUid,
        contact_name: oppName.trim() || customerName,
        mobile: mobile10,
        email: email || null,
        customer_type: normalizedCustomerType,
        property_type: propertyTypeNum,
        looking_type: 1,
        looking_subcat_type: 1,
        budget_from: budgetNum,
        budget_to: budgetNum,
        area_unit: 'Sq.Ft',
        loanable: 'MAYBE',
        assign_franch_id: 0,
        assigned_to: lead.assigned_to || null,
        remark: oppRemark.trim() || null,
        locations,
      });

      setActiveModal(null);
      fetchLeadDetail({ isRefresh: true });
      Alert.alert(
        'Converted to Opportunity',
        `${customerName} has been added to the active Opportunities pipeline.`,
        [
          { text: 'Stay Here', style: 'cancel' },
          {
            text: 'View Opportunities',
            onPress: () => navigation.navigate('MainTabs', { screen: 'OpportunitiesTab' }),
          },
        ]
      );
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      Alert.alert(
        'Conversion Failed',
        typeof detail === 'string' ? detail : 'Could not convert lead to opportunity.'
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    canConvert,
    lead,
    callablePhone,
    oppBudget,
    oppLocality,
    leadType,
    rawCustomerType,
    leadUid,
    oppName,
    customerName,
    email,
    oppRemark,
    fetchLeadDetail,
    navigation,
  ]);

  const handleOpenPropertyAction = useCallback(() => {
    setActiveModal(null);
    if (linkedProperty?.property_id || linkedProperty?.id) {
      navigation.navigate('PropertyForm', {
        propertyId: linkedProperty.property_id ?? linkedProperty.id,
        mode: 'edit',
      });
    } else if (isSellLead) {
      navigation.navigate('PropertyForm', { mode: 'create' });
    } else {
      navigation.navigate('MainTabs', { screen: 'PropertiesTab' });
    }
  }, [linkedProperty, isSellLead, navigation]);

  if (loading && !lead) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader title="Lead Details" showBack onBack={() => navigation.goBack()} />
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading lead dossier...</Text>
        </View>
      </View>
    );
  }

  if (!lead) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader title="Lead Details" showBack onBack={() => navigation.goBack()} />
        <EmptyState
          title={accessDenied ? 'Access Denied' : 'Lead Not Found'}
          description={error || `Lead #${leadId} could not be found.`}
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
          style={styles.centerEmpty}
        />
      </View>
    );
  }

  const priorityBadgeStyle =
    currentTemp === 'HOT'
      ? styles.priorityHot
      : currentTemp === 'WARM'
      ? styles.priorityWarm
      : styles.priorityCold;
  const priorityTextStyle =
    currentTemp === 'WARM' ? styles.priorityWarmText : styles.priorityLightText;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title={customerName}
        subtitle={`${leadUid} • ${leadType} Pipeline`}
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 32, 40) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchLeadDetail({ isRefresh: true })}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <AlertCircleIcon size={16} color={colors.primary} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* 1. EXECUTIVE HERO CARD (Dark Slate / Navy #0F172A) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroAvatarWrap}>
              <View style={styles.heroAvatar}>
                <Text style={styles.heroAvatarText}>{initials}</Text>
              </View>
              <View style={styles.verifiedDot}>
                <CheckCircleIcon size={10} color="#0F172A" />
              </View>
            </View>

            <View style={styles.heroIdentity}>
              <View style={styles.heroNameRow}>
                <Text style={styles.heroName} numberOfLines={2}>
                  {customerName}
                </Text>
                <View style={styles.leadCodePill}>
                  <Text style={styles.leadCodeText}>{leadUid}</Text>
                </View>
              </View>

              <Text style={styles.lookingForText}>
                Looking for:{' '}
                <Text style={styles.lookingForBold}>
                  {propertyAddress || `${leadType} Property`}
                </Text>
                {'  •  '}
                <Text style={styles.lookingForPrice}>{formattedDealPrice}</Text>
              </Text>
            </View>
          </View>

          {/* Hero Tag Pills */}
          <View style={styles.heroTagRow}>
            <View style={styles.heroTypeTag}>
              <Text style={styles.heroTypeTagText}>
                {leadType === 'BUY' ? 'BUYER REQUIREMENT' : `${leadType} REQUIREMENT`}
              </Text>
            </View>
            <View style={styles.heroSubTag}>
              <Text style={styles.heroSubTagText}>{sourceName}</Text>
            </View>
            <View style={styles.heroSubTag}>
              <Text style={styles.heroSubTagText}>{customerTypeLabel}</Text>
            </View>
          </View>

          {/* Priority, Stage & SLA Escalation Watch */}
          <View style={styles.heroStatusStrip}>
            <View style={styles.heroStatusBadges}>
              <View style={[styles.priorityPill, priorityBadgeStyle]}>
                <Text style={[styles.priorityText, priorityTextStyle]}>
                  {currentTemp} LEAD
                </Text>
              </View>
              <View style={styles.heroStagePill}>
                <Text style={styles.heroStageText}>{stageMeta.label}</Text>
              </View>
            </View>

            <View style={styles.slaRow}>
              <ClockIcon size={13} color={lead.is_untouched ? '#FBBF24' : '#34D399'} />
              <Text
                style={[styles.slaText, lead.is_untouched && styles.slaTextWarn]}
                numberOfLines={2}
              >
                {slaText}
              </Text>
            </View>
          </View>

          {/* Horizontal Scrollable Quick Telephonic & Pipeline Actions */}
          <View style={styles.quickDock}>
            <Text style={styles.quickDockLabel}>QUICK TELEPHONIC & PIPELINE ACTIONS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickDockScroll}
            >
              {canCall ? (
                <TouchableOpacity
                  onPress={openCallModal}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillCrimson]}
                >
                  <PhoneIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>Call / Log</Text>
                </TouchableOpacity>
              ) : null}

              {canWhatsApp ? (
                <TouchableOpacity
                  onPress={handleWhatsApp}
                  activeOpacity={0.82}
                  style={[
                    styles.dockPill,
                    styles.dockPillEmerald,
                    !callablePhone && styles.disabledBtn,
                  ]}
                >
                  <MessageSquareIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>WhatsApp</Text>
                </TouchableOpacity>
              ) : null}

              {canFollowUp ? (
                <TouchableOpacity
                  onPress={openFollowUpModal}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillCrimsonDark]}
                >
                  <ClockIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>Follow-up</Text>
                </TouchableOpacity>
              ) : null}

              {canEditStage ? (
                <TouchableOpacity
                  onPress={() => switchModal('STAGE')}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillAmber]}
                >
                  <LayersIcon size={14} color="#0F172A" />
                  <Text style={styles.dockPillDarkText}>Set Stage</Text>
                </TouchableOpacity>
              ) : null}

              {canReassign ? (
                <TouchableOpacity
                  onPress={openAssignModal}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillPurple]}
                >
                  <UsersIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>Reassign</Text>
                </TouchableOpacity>
              ) : null}

              {canLinkProperty ? (
                <TouchableOpacity
                  onPress={() => switchModal('PROPERTY')}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillSky]}
                >
                  <PropertiesTabIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>Property</Text>
                </TouchableOpacity>
              ) : null}

              {isSellLead ? (
                isPropertyLinked ? (
                  <TouchableOpacity
                    onPress={handleOpenPropertyAction}
                    activeOpacity={0.82}
                    style={[styles.dockPill, styles.dockPillEmerald]}
                  >
                    <CheckCircleIcon size={14} color="#FFFFFF" />
                    <Text style={styles.dockPillText}>{propertyCode || 'Inventory'}</Text>
                  </TouchableOpacity>
                ) : canConvert ? (
                  <TouchableOpacity
                    onPress={() => navigation.navigate('PropertyForm', { mode: 'create' })}
                    activeOpacity={0.82}
                    style={[styles.dockPill, styles.dockPillCrimson]}
                  >
                    <PropertiesTabIcon size={14} color="#FFFFFF" />
                    <Text style={styles.dockPillText}>Convert Property</Text>
                  </TouchableOpacity>
                ) : null
              ) : lead.opportunity_converted === 1 ? (
                <TouchableOpacity
                  onPress={() => navigation.navigate('MainTabs', { screen: 'OpportunitiesTab' })}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillEmerald]}
                >
                  <CheckCircleIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>View Opportunity</Text>
                </TouchableOpacity>
              ) : lead.lead_status_num !== 2 && lead.lead_status_num !== 5 && canConvert ? (
                <TouchableOpacity
                  onPress={openConvertOppModal}
                  activeOpacity={0.82}
                  style={[styles.dockPill, styles.dockPillCrimson]}
                >
                  <PipelineTabIcon size={14} color="#FFFFFF" />
                  <Text style={styles.dockPillText}>Convert to Opportunity</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </View>
        </View>

        {/* 2. CLIENT & CONTACT CARD */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.cardHeaderIcon, styles.iconBlueBg]}>
                <UserOutlineIcon size={16} color="#2563EB" />
              </View>
              <View>
                <Text style={styles.cardHeaderTitle}>CLIENT & CONTACT</Text>
                <Text style={styles.cardHeaderSub}>Direct buyer dossier</Text>
              </View>
            </View>
            <View style={styles.neutralChip}>
              <Text style={styles.neutralChipText}>{customerTypeLabel}</Text>
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>FULL NAME</Text>
            <Text style={styles.fieldValueLg}>{customerName}</Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>PRIMARY MOBILE</Text>
            <View style={styles.mobileInlineRow}>
              <TouchableOpacity
                onPress={handleDial}
                disabled={!callablePhone}
                activeOpacity={0.75}
                style={styles.phoneLinkWrap}
              >
                <PhoneIcon size={14} color={callablePhone ? '#2563EB' : colors.textMuted} />
                <Text style={[styles.phoneLinkText, !callablePhone && styles.mutedValue]}>
                  {formatDisplayPhone(lead.mobile)}
                </Text>
              </TouchableOpacity>

              {canWhatsApp && callablePhone ? (
                <TouchableOpacity
                  onPress={handleWhatsApp}
                  activeOpacity={0.8}
                  style={styles.inlineWaChip}
                >
                  <Text style={styles.inlineWaChipText}>WhatsApp</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>ALTERNATE CONTACT</Text>
            <Text style={altPhone ? styles.fieldValueMono : styles.fallbackItalic}>
              {altPhone ? formatDisplayPhone(altPhone) : 'None Provided'}
            </Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>EMAIL ADDRESS</Text>
            {email ? (
              <TouchableOpacity onPress={handleOpenEmail} activeOpacity={0.75} style={styles.iconValueRow}>
                <MailIcon size={14} color="#2563EB" />
                <Text style={styles.emailLinkText}>{email}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.fallbackItalic}>None Provided</Text>
            )}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>LOCATION / CITY</Text>
            <View style={styles.iconValueRow}>
              <MapPinIcon size={14} color={colors.primary} />
              <Text style={clientCity ? styles.fieldValue : styles.fallbackItalic}>
                {clientCity || 'Not Specified'}
              </Text>
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>REFERRAL INFO</Text>
            {lead.reference_relation_by || lead.refer_by_name || lead.refer_by_mobile || lead.referral_info ? (
              <View style={styles.referralRow}>
                {lead.reference_relation_by ? (
                  <View style={styles.referralPill}>
                    <Text style={styles.referralPillText}>{lead.reference_relation_by}</Text>
                  </View>
                ) : null}
                <Text style={styles.fieldValue}>
                  {lead.referral_info ||
                    [
                      lead.refer_by_name || (lead.refer_by_mobile ? 'Reference' : ''),
                      lead.refer_by_mobile ? `(${lead.refer_by_mobile})` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                </Text>
              </View>
            ) : (
              <Text style={styles.fallbackItalic}>Direct Organic Inbound</Text>
            )}
          </View>

          {canCall ? (
            <View style={styles.cardFooter}>
              <TouchableOpacity
                onPress={openCallModal}
                activeOpacity={0.8}
                style={styles.cardSecondaryBtn}
              >
                <PhoneIcon size={14} color={colors.primary} />
                <Text style={styles.cardSecondaryBtnText}>Initiate Call Log</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* 3. PROPERTY & ECONOMICS CARD */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.cardHeaderIcon, styles.iconEmeraldBg]}>
                <PropertiesTabIcon size={16} color="#059669" />
              </View>
              <View>
                <Text style={styles.cardHeaderTitle}>PROPERTY & ECONOMICS</Text>
                <Text style={styles.cardHeaderSub}>Inventory match details</Text>
              </View>
            </View>
            <View style={styles.emeraldChip}>
              <Text style={styles.emeraldChipText}>{leadType}</Text>
            </View>
          </View>

          {linkedProperty ? (
            <LinkedInventoryCard
              property={linkedProperty}
              label="Enquired Inventory"
              onOpenInCrm={(propId) =>
                navigation.navigate('PropertyForm', { propertyId: propId, mode: 'edit' })
              }
            />
          ) : (
            <View style={styles.fieldBlock}>
              <Text style={styles.kickerLabel}>PROPERTY CODE / ID</Text>
              {propertyCode ? (
                <View style={styles.propCodeBadge}>
                  <Text style={styles.propCodeBadgeText}>{propertyCode}</Text>
                </View>
              ) : (
                <Text style={styles.fallbackItalic}>Unassigned Listing</Text>
              )}
            </View>
          )}

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>INVENTORY CATEGORY</Text>
            <Text style={styles.fieldValueBold}>{inventoryCategory}</Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>TARGET LOCALITY / ADDRESS</Text>
            <Text style={propertyAddress ? styles.fieldValue : styles.fallbackItalic}>
              {propertyAddress || 'Open to Location Recommendations'}
            </Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>FINAL DEAL / BUDGET PRICE</Text>
            <Text style={styles.emeraldPriceValue}>{formattedDealPrice}</Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>TARGET REGISTRY / DEAL DATE</Text>
            <Text style={targetRegistryDate ? styles.fieldValue : styles.fallbackItalic}>
              {targetRegistryDate
                ? formatDateTime(targetRegistryDate)
                : 'Pending Deal Finalization'}
            </Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>OPPORTUNITY CONVERSION</Text>
            {lead.opportunity_converted === 1 ? (
              <TouchableOpacity
                onPress={() => navigation.navigate('MainTabs', { screen: 'OpportunitiesTab' })}
                activeOpacity={0.75}
                style={styles.iconValueRow}
              >
                <CheckCircleIcon size={14} color="#059669" />
                <Text style={styles.oppConvertedLink}>View Opportunity</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.fieldValueMuted}>
                {lead.opportunity_status || 'In Active Sales Funnel'}
              </Text>
            )}
          </View>

          <View style={[styles.cardFooter, styles.dualFooterRow]}>
            <TouchableOpacity
              onPress={() => switchModal('PROPERTY')}
              activeOpacity={0.8}
              style={[styles.cardSecondaryBtn, styles.flex1]}
            >
              <PropertiesTabIcon size={14} color="#0284C7" />
              <Text style={styles.cardSecondaryBtnText}>Property Dossier</Text>
            </TouchableOpacity>

            {isSellLead ? (
              isPropertyLinked ? (
                <TouchableOpacity
                  onPress={handleOpenPropertyAction}
                  activeOpacity={0.82}
                  style={[styles.cardEmeraldBtn, styles.flex1]}
                >
                  <CheckCircleIcon size={14} color="#FFFFFF" />
                  <Text style={styles.cardPrimaryBtnText}>View Inventory</Text>
                </TouchableOpacity>
              ) : canConvert ? (
                <TouchableOpacity
                  onPress={() => navigation.navigate('PropertyForm', { mode: 'create' })}
                  activeOpacity={0.82}
                  style={[styles.cardCrimsonBtn, styles.flex1]}
                >
                  <PropertiesTabIcon size={14} color="#FFFFFF" />
                  <Text style={styles.cardPrimaryBtnText}>Convert Property</Text>
                </TouchableOpacity>
              ) : null
            ) : lead.opportunity_converted === 1 ? (
              <TouchableOpacity
                onPress={() => navigation.navigate('MainTabs', { screen: 'OpportunitiesTab' })}
                activeOpacity={0.82}
                style={[styles.cardEmeraldBtn, styles.flex1]}
              >
                <CheckCircleIcon size={14} color="#FFFFFF" />
                <Text style={styles.cardPrimaryBtnText}>View Opportunity</Text>
              </TouchableOpacity>
            ) : lead.lead_status_num !== 2 && lead.lead_status_num !== 5 && canConvert ? (
              <TouchableOpacity
                onPress={openConvertOppModal}
                activeOpacity={0.82}
                style={[styles.cardCrimsonBtn, styles.flex1]}
              >
                <PipelineTabIcon size={14} color="#FFFFFF" />
                <Text style={styles.cardPrimaryBtnText}>Convert to Opportunity</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* 4. OPERATIONS & SLA CARD */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.cardHeaderIcon, styles.iconAmberBg]}>
                <ClockIcon size={16} color="#D97706" />
              </View>
              <View>
                <Text style={styles.cardHeaderTitle}>OPERATIONS & SLA</Text>
                <Text style={styles.cardHeaderSub}>Assignment & timestamps</Text>
              </View>
            </View>
            <View style={styles.amberChip}>
              <Text style={styles.amberChipText}>Active Desk</Text>
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>ASSIGNED DESK / STAFF</Text>
            <View style={styles.iconValueRow}>
              <UserOutlineIcon size={14} color="#059669" />
              <Text style={styles.fieldValueBold}>{assignedLabel}</Text>
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>LEAD ACQUISITION SOURCE</Text>
            <Text style={styles.fieldValue}>{sourceName}</Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.kickerLabel}>NEXT SCHEDULED FOLLOW-UP</Text>
            <View style={styles.iconValueRow}>
              <CalendarIcon size={14} color={colors.primary} />
              <Text style={nextFollowUp ? styles.followUpHighlight : styles.fallbackItalic}>
                {formatDateTime(nextFollowUp, 'Not Specified')}
              </Text>
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.flex1}>
              <Text style={styles.kickerLabel}>INFLOW / INTAKE DATE</Text>
              <Text style={styles.fieldValueSmall}>{formatDateTime(lead.created_at)}</Text>
            </View>
            <View style={styles.flex1}>
              <Text style={styles.kickerLabel}>LAST INTERACTION</Text>
              <Text style={styles.fieldValueSmall}>{formatDateTime(lastUpdatedAt)}</Text>
            </View>
          </View>

          <View style={styles.remarkBox}>
            <Text style={styles.kickerLabel}>LATEST CALLING REMARK</Text>
            <Text style={latestRemark ? styles.remarkText : styles.fallbackItalic}>
              {latestRemark ? `"${latestRemark}"` : 'No remarks logged yet'}
            </Text>
          </View>

          {(canFollowUp || canCall) ? (
            <View style={styles.cardFooter}>
              <TouchableOpacity
                onPress={openFollowUpModal}
                activeOpacity={0.8}
                style={styles.cardSecondaryBtn}
              >
                <CalendarIcon size={14} color={colors.primary} />
                <Text style={styles.cardSecondaryBtnText}>Reschedule Follow-up</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* 5. AI ASSISTANT, CONSENT & EXECUTION HISTORY CARD */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.cardHeaderIcon, styles.iconEmeraldBg]}>
                <ShieldCheckIcon size={16} color="#059669" />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.cardHeaderTitle}>AI ASSISTANT & CONSENT</Text>
                <Text style={styles.cardHeaderSub}>
                  TRAI opt-in/opt-out & recent AI execution history
                </Text>
              </View>
            </View>
          </View>

          {/* Interactive WHATSAPP & VOICE Consent Pills */}
          <View style={styles.consentPillsRow}>
            {(['WHATSAPP', 'VOICE'] as const).map((channel) => {
              const optedIn = Boolean(consentChannels[channel]?.is_opted_in);
              const busy = togglingChannel === channel;
              return (
                <TouchableOpacity
                  key={channel}
                  onPress={() => handleToggleConsent(channel)}
                  disabled={busy || !callablePhone}
                  activeOpacity={0.8}
                  style={[
                    styles.consentPill,
                    optedIn ? styles.consentPillOn : styles.consentPillOff,
                    (!callablePhone || busy) && styles.disabledBtn,
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator
                      size="small"
                      color={optedIn ? '#15803D' : '#B91C1C'}
                    />
                  ) : (
                    <View
                      style={[
                        styles.consentDot,
                        optedIn ? styles.consentDotOn : styles.consentDotOff,
                      ]}
                    />
                  )}
                  <Text
                    style={[
                      styles.consentPillText,
                      optedIn ? styles.consentTextOn : styles.consentTextOff,
                    ]}
                  >
                    {channel}: {optedIn ? 'Opted-In' : 'Opted-Out'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* AI Agent Execution Runs */}
          {aiLogs.length > 0 ? (
            <View style={styles.aiLogsList}>
              {aiLogs.slice(0, 5).map((log, idx) => (
                <View key={String(log.id ?? idx)} style={styles.aiLogCard}>
                  <View style={styles.aiLogTop}>
                    <View style={styles.aiLogBadges}>
                      <Text style={styles.aiAgentName}>{log.agent_name || 'AI Agent'}</Text>
                      {log.status ? (
                        <View style={styles.aiStatusPill}>
                          <Text style={styles.aiStatusText}>{log.status}</Text>
                        </View>
                      ) : null}
                      {log.mode ? <Text style={styles.aiModeText}>{log.mode}</Text> : null}
                    </View>
                    <Text style={styles.aiLogDate}>{formatDateTime(log.created_at, '')}</Text>
                  </View>
                  {log.output_response ? (
                    <Text style={styles.aiLogBody} numberOfLines={3}>
                      {log.output_response}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptySubtleText}>
              No AI agent runs recorded for this lead yet.
            </Text>
          )}
        </View>

        {/* 6. LIVE INTERACTION LEDGER & AUDIT TRAIL CARD */}
        <View style={styles.sectionCard}>
          <View style={styles.ledgerHeader}>
            <View style={styles.flex1}>
              <Text style={styles.sectionTitle}>
                Live Interaction Ledger ({activities.length})
              </Text>
              <Text style={styles.cardHeaderSub}>
                Calls, stage transitions, site visits & telecaller remarks
              </Text>
            </View>

            {canCall ? (
              <TouchableOpacity
                onPress={openCallModal}
                activeOpacity={0.82}
                style={styles.logCallHeaderBtn}
              >
                <PhoneIcon size={13} color="#FFFFFF" />
                <Text style={styles.logCallHeaderBtnText}>Log Call Event</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {activities.length === 0 ? (
            <Text style={styles.emptyTimelineText}>
              No previous activities recorded. Log a call or post a quick note below.
            </Text>
          ) : (
            <View style={styles.timelineList}>
              {activities.map((act, idx) => (
                <View key={String(act.id ?? idx)} style={styles.timelineItem}>
                  <View style={styles.timelineRail}>
                    <View style={styles.timelineDot} />
                    {idx < activities.length - 1 ? <View style={styles.timelineLine} /> : null}
                  </View>

                  <View style={styles.timelineCard}>
                    <View style={styles.timelineTopRow}>
                      <View style={styles.timelineBadges}>
                        <View style={styles.actionTag}>
                          <Text style={styles.actionTagText}>
                            {(act.action_type || 'NOTE').toUpperCase()}
                          </Text>
                        </View>
                        {act.outcome ? (
                          <StatusBadge
                            label={act.outcome}
                            tone="success"
                            size="sm"
                            showDot={false}
                          />
                        ) : null}
                      </View>
                      <Text style={styles.timelineDate}>
                        {formatDateTime(act.created_at, '')}
                      </Text>
                    </View>

                    <Text style={styles.timelineNote}>
                      {act.note || 'No notes provided.'}
                    </Text>

                    <View style={styles.timelineFooter}>
                      <Text style={styles.timelineMeta}>
                        Logged by {act.logged_by || act.performed_by || 'Staff'}
                      </Text>
                      {act.stage_after ? (
                        <Text style={styles.timelineStageAfter}>
                          Stage: {act.stage_after}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Inline Add Quick Internal Note */}
          {canCall ? (
            <View style={styles.inlineNoteWrap}>
              <View style={styles.inlineNoteLabelRow}>
                <FileTextIcon size={14} color="#059669" />
                <Text style={styles.inlineNoteLabel}>Add Quick Internal Note</Text>
              </View>
              <View style={styles.inlineNoteInputRow}>
                <TextInput
                  value={inlineNote}
                  onChangeText={setInlineNote}
                  placeholder="Type client remarks, follow-up summary..."
                  placeholderTextColor={colors.textMuted}
                  style={styles.inlineNoteInput}
                  returnKeyType="send"
                  onSubmitEditing={handleInlineNoteSubmit}
                />
                <TouchableOpacity
                  onPress={handleInlineNoteSubmit}
                  disabled={postingInlineNote || !inlineNote.trim()}
                  activeOpacity={0.82}
                  style={[
                    styles.postNoteBtn,
                    (postingInlineNote || !inlineNote.trim()) && styles.disabledBtn,
                  ]}
                >
                  {postingInlineNote ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.postNoteBtnText}>Post Note</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* ==================== MODALS ==================== */}

      {/* 1. Stage Update Sheet */}
      <ActionSheetModal
        visible={activeModal === 'STAGE'}
        onClose={() => !submitting && setActiveModal(null)}
        title="Update Pipeline Stage"
        subtitle={`Current stage: ${stageMeta.label}`}
      >
        <View style={styles.sheetList}>
          {visibleStageOptions.map((opt) => {
            const isCurrent = currentStage === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                disabled={submitting}
                activeOpacity={0.8}
                onPress={() => handleStageUpdate(opt)}
                style={[styles.stageOptionRow, isCurrent && styles.stageOptionRowActive]}
              >
                <StatusBadge label={opt.label} tone={opt.tone} size="md" />
                {isCurrent ? <CheckCircleIcon size={18} color={colors.primary} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ActionSheetModal>

      {/* 2. Call / Log Sheet */}
      <ActionSheetModal
        visible={activeModal === 'CALL'}
        onClose={() => !submitting && setActiveModal(null)}
        title="Log Telephonic Call"
        subtitle={`Record call outcome & follow-up for ${customerName}`}
      >
        <View style={styles.formWrap}>
          {callablePhone ? (
            <View style={styles.dialBanner}>
              <View style={styles.flex1}>
                <Text style={styles.kickerLabel}>CUSTOMER NUMBER</Text>
                <Text style={styles.dialBannerPhone}>{formatDisplayPhone(lead.mobile)}</Text>
              </View>
              <TouchableOpacity onPress={handleDial} activeOpacity={0.82} style={styles.dialNowBtn}>
                <PhoneIcon size={14} color="#FFFFFF" />
                <Text style={styles.dialNowBtnText}>Dial Now</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Call Discussion Outcome</Text>
          <View style={styles.chipWrap}>
            {CALL_OUTCOMES.map((o) => {
              const active = callOutcome === o;
              return (
                <TouchableOpacity
                  key={o}
                  onPress={() => setCallOutcome(o)}
                  activeOpacity={0.8}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {o}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Customer Budget (Optional)</Text>
          <View style={styles.budgetInputRow}>
            <TextInput
              value={callBudgetInput}
              onChangeText={setCallBudgetInput}
              placeholder={callBudgetUnit === 'Crore' ? 'e.g. 2.5' : 'e.g. 45'}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={[styles.input, styles.flex1]}
            />
            <View style={styles.unitRow}>
              {CALL_BUDGET_UNITS.map((unit) => {
                const active = callBudgetUnit === unit;
                return (
                  <TouchableOpacity
                    key={unit}
                    onPress={() => setCallBudgetUnit(unit)}
                    activeOpacity={0.8}
                    style={[styles.unitChip, active && styles.unitChipActive]}
                  >
                    <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                      {unit === 'Rupees' ? '₹' : unit}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          {computedCallBudgetRupees > 0 ? (
            <Text style={styles.budgetPreviewText}>
              {formatDealPriceText(computedCallBudgetRupees)} (₹{' '}
              {computedCallBudgetRupees.toLocaleString('en-IN')})
            </Text>
          ) : null}

          <Text style={styles.fieldLabel}>Next Follow-up (Quick Presets)</Text>
          <View style={styles.chipWrap}>
            {[
              { key: '2hours', label: '+2 Hours' },
              { key: 'tomorrow11', label: 'Tomorrow 11 AM' },
              { key: '3days', label: '+3 Days' },
              { key: 'nextweek', label: 'Next Week' },
            ].map((p) => (
              <TouchableOpacity
                key={p.key}
                onPress={() =>
                  setFollowUpInput(
                    buildPresetDateTime(p.key as '2hours' | 'tomorrow11' | '3days' | 'nextweek')
                  )
                }
                activeOpacity={0.8}
                style={styles.presetChip}
              >
                <Text style={styles.presetChipText}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            value={followUpInput}
            onChangeText={setFollowUpInput}
            placeholder="YYYY-MM-DD HH:mm"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Lead Priority / Temperature</Text>
          <View style={styles.inlinePills}>
            {TEMPERATURES.map((t) => {
              const active = callTemp === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setCallTemp(t)}
                  activeOpacity={0.8}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {t}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Discussion Notes</Text>
          <TextInput
            value={modalNote}
            onChangeText={setModalNote}
            placeholder="Summary of call, customer feedback, next steps..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={() => handleCallOrFollowUpSubmit('CALL')}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Save & Record Call</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 3. Follow-up Reschedule Sheet */}
      <ActionSheetModal
        visible={activeModal === 'FOLLOWUP'}
        onClose={() => !submitting && setActiveModal(null)}
        title="Schedule Follow-Up"
        subtitle={`Set next follow-up date & time for ${customerName}`}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Quick Presets</Text>
          <View style={styles.chipWrap}>
            {[
              { key: '2hours', label: '+2 Hours' },
              { key: 'tomorrow11', label: 'Tomorrow 11 AM' },
              { key: '3days', label: '+3 Days' },
              { key: 'nextweek', label: 'Next Week' },
            ].map((p) => (
              <TouchableOpacity
                key={p.key}
                onPress={() =>
                  setFollowUpInput(
                    buildPresetDateTime(p.key as '2hours' | 'tomorrow11' | '3days' | 'nextweek')
                  )
                }
                activeOpacity={0.8}
                style={styles.presetChip}
              >
                <Text style={styles.presetChipText}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Follow-up Date & Time (YYYY-MM-DD HH:mm)</Text>
          <TextInput
            value={followUpInput}
            onChangeText={setFollowUpInput}
            placeholder="2027-01-03 11:00"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Lead Temperature</Text>
          <View style={styles.inlinePills}>
            {TEMPERATURES.map((t) => {
              const active = callTemp === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setCallTemp(t)}
                  activeOpacity={0.8}
                  style={[styles.choicePill, active && styles.choicePillActive]}
                >
                  <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                    {t}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Follow-up Remark</Text>
          <TextInput
            value={modalNote}
            onChangeText={setModalNote}
            placeholder="Reason for reschedule or agenda for next call..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={() => handleCallOrFollowUpSubmit('FOLLOWUP')}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Confirm Follow-up</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 4. Reassign Staff Sheet */}
      <ActionSheetModal
        visible={activeModal === 'ASSIGN'}
        onClose={() => !submitting && setActiveModal(null)}
        title="Reassign Lead"
        subtitle={`Currently assigned to ${assignedLabel}`}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Select Staff Member</Text>
          <View style={styles.assigneeList}>
            <TouchableOpacity
              onPress={() => setSelectedAssigneeId('')}
              activeOpacity={0.8}
              style={[
                styles.assigneeRow,
                selectedAssigneeId === '' && styles.assigneeRowActive,
              ]}
            >
              <View style={styles.assigneeInfo}>
                <Text style={styles.assigneeName}>Propira Central Desk</Text>
                <Text style={styles.assigneeRole}>Unassigned Queue</Text>
              </View>
              {selectedAssigneeId === '' ? (
                <CheckCircleIcon size={18} color={colors.primary} />
              ) : null}
            </TouchableOpacity>

            {assignees.map((staff) => {
              const active = selectedAssigneeId === staff.employee_id;
              return (
                <TouchableOpacity
                  key={staff.employee_id}
                  onPress={() => setSelectedAssigneeId(staff.employee_id)}
                  activeOpacity={0.8}
                  style={[styles.assigneeRow, active && styles.assigneeRowActive]}
                >
                  <View style={styles.assigneeInfo}>
                    <Text style={styles.assigneeName}>{staff.name}</Text>
                    <Text style={styles.assigneeRole}>
                      {staff.role_name || staff.role_code || staff.employee_id}
                    </Text>
                  </View>
                  {active ? <CheckCircleIcon size={18} color={colors.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Transfer Remark (Optional)</Text>
          <TextInput
            value={assignRemark}
            onChangeText={setAssignRemark}
            placeholder="Reason for reassignment..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            onPress={handleReassignSubmit}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Confirm Reassignment</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 5. Property Dossier Sheet */}
      <ActionSheetModal
        visible={activeModal === 'PROPERTY'}
        onClose={() => setActiveModal(null)}
        title="Property Dossier"
        subtitle={isPropertyLinked ? `Inventory ${propertyCode}` : 'Unassigned listing'}
      >
        <View style={styles.formWrap}>
          {linkedProperty ? (
            <>
              <LinkedInventoryCard
                property={linkedProperty}
                label=""
                onOpenInCrm={(propId) => {
                  setActiveModal(null);
                  navigation.navigate('PropertyForm', { propertyId: propId, mode: 'edit' });
                }}
              />
              {linkedProperty.owner_name || linkedProperty.owner_mobile ? (
                <View style={styles.dossierInfoBox}>
                  <Text style={styles.kickerLabel}>INVENTORY OWNER</Text>
                  <Text style={styles.fieldValueBold}>
                    {linkedProperty.owner_name || 'Owner'}
                    {linkedProperty.owner_mobile ? ` (${linkedProperty.owner_mobile})` : ''}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.dossierInfoBox}>
              <Text style={styles.kickerLabel}>INVENTORY REFERENCE</Text>
              <Text style={styles.fieldValueBold}>
                {propertyCode || 'Unassigned / Direct Inbound Inquiry'}
              </Text>
              <Text style={styles.fieldValueMuted}>
                {propertyAddress ||
                  'Customer has not linked a specific inventory code; general requirement.'}
              </Text>
              <Text style={styles.emeraldPriceValue}>
                {formattedDealPrice} • {leadType} Mode
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleOpenPropertyAction}
            activeOpacity={0.85}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {linkedProperty?.property_id || linkedProperty?.id
                ? 'Edit Property in CRM'
                : isSellLead
                ? 'Create Property Listing'
                : 'Browse Properties Hub'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* 6. Convert to Opportunity Sheet */}
      <ActionSheetModal
        visible={activeModal === 'CONVERT_OPP'}
        onClose={() => !submitting && setActiveModal(null)}
        title="Convert to Opportunity"
        subtitle={`Create active pipeline opportunity from ${leadUid}`}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Contact Name</Text>
          <TextInput
            value={oppName}
            onChangeText={setOppName}
            placeholder="Client full name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Target Locality / Area</Text>
          <TextInput
            value={oppLocality}
            onChangeText={setOppLocality}
            placeholder="e.g. Kalakua, Alwar (comma-separated)"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Budget (INR Rupees)</Text>
          <TextInput
            value={oppBudget}
            onChangeText={setOppBudget}
            placeholder="e.g. 25000000"
            placeholderTextColor={colors.textMuted}
            keyboardType="numeric"
            style={styles.input}
          />
          {Number(oppBudget) > 0 ? (
            <Text style={styles.budgetPreviewText}>{formatDealPriceText(oppBudget)}</Text>
          ) : null}

          <Text style={styles.fieldLabel}>Opportunity Remark</Text>
          <TextInput
            value={oppRemark}
            onChangeText={setOppRemark}
            placeholder="Requirement summary..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={handleConvertOpportunitySubmit}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Confirm & Create Opportunity</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  flex1: {
    flex: 1,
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
  centerEmpty: {
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#B91C1C',
    fontWeight: '500',
  },

  /* 1. Executive Hero Card (#0F172A) */
  heroCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
    gap: 12,
    ...shadows.card,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  heroAvatarWrap: {
    position: 'relative',
  },
  heroAvatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#059669',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  verifiedDot: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#34D399',
    borderWidth: 2,
    borderColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroIdentity: {
    flex: 1,
    gap: 5,
  },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroName: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  leadCodePill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  leadCodeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6EE7B7',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  lookingForText: {
    fontSize: 12.5,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  lookingForBold: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  lookingForPrice: {
    fontWeight: '700',
    color: '#34D399',
  },
  heroTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heroTypeTag: {
    backgroundColor: 'rgba(16,185,129,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  heroTypeTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6EE7B7',
    letterSpacing: 0.4,
  },
  heroSubTag: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  heroSubTagText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#E2E8F0',
  },
  heroStatusStrip: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    gap: 8,
  },
  heroStatusBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  priorityPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  priorityHot: {
    backgroundColor: '#D7191F',
  },
  priorityWarm: {
    backgroundColor: '#F59E0B',
  },
  priorityCold: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
  },
  priorityText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  priorityLightText: {
    color: '#FFFFFF',
  },
  priorityWarmText: {
    color: '#0F172A',
  },
  heroStagePill: {
    backgroundColor: '#2563EB',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroStageText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  slaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slaText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#94A3B8',
  },
  slaTextWarn: {
    color: '#FDE68A',
  },
  quickDock: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    gap: 8,
  },
  quickDockLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
  },
  quickDockScroll: {
    gap: 8,
    paddingRight: 8,
  },
  dockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
  },
  dockPillCrimson: {
    backgroundColor: '#D7191F',
  },
  dockPillCrimsonDark: {
    backgroundColor: '#B51419',
  },
  dockPillEmerald: {
    backgroundColor: '#15803D',
  },
  dockPillAmber: {
    backgroundColor: '#F59E0B',
  },
  dockPillPurple: {
    backgroundColor: '#7C3AED',
  },
  dockPillSky: {
    backgroundColor: '#0284C7',
  },
  dockPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  dockPillDarkText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },

  /* Section Cards */
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
    ...shadows.card,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  cardHeaderIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBlueBg: {
    backgroundColor: '#EFF6FF',
  },
  iconEmeraldBg: {
    backgroundColor: '#ECFDF5',
  },
  iconAmberBg: {
    backgroundColor: '#FFFBEB',
  },
  cardHeaderTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.4,
  },
  cardHeaderSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  neutralChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  neutralChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  emeraldChip: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  emeraldChipText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#047857',
  },
  amberChip: {
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  amberChipText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },

  /* Card Fields */
  fieldBlock: {
    gap: 3,
  },
  kickerLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  fieldValueLg: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  fieldValueBold: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  fieldValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    flexShrink: 1,
  },
  fieldValueSmall: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    marginTop: 2,
  },
  fieldValueMuted: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  fieldValueMono: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  fallbackItalic: {
    fontSize: 12.5,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  mutedValue: {
    color: colors.textMuted,
  },
  mobileInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  phoneLinkWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  phoneLinkText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#2563EB',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  inlineWaChip: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inlineWaChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#047857',
  },
  iconValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emailLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  referralPill: {
    backgroundColor: '#EEF2FF',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  referralPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4338CA',
  },
  propCodeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  propCodeBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  emeraldPriceValue: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#059669',
  },
  oppConvertedLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  followUpHighlight: {
    fontSize: 13,
    fontWeight: '700',
    color: '#D7191F',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },
  remarkBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 11,
    gap: 4,
  },
  remarkText: {
    fontSize: 13,
    color: colors.textPrimary,
    fontStyle: 'italic',
    lineHeight: 19,
  },

  /* Card Footers */
  cardFooter: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  dualFooterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cardSecondaryBtn: {
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  cardSecondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cardCrimsonBtn: {
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: '#D7191F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  cardEmeraldBtn: {
    minHeight: 40,
    borderRadius: 11,
    backgroundColor: '#059669',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  cardPrimaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* AI Consent & Logs */
  consentPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  consentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
  },
  consentPillOn: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  consentPillOff: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  consentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  consentDotOn: {
    backgroundColor: '#16A34A',
  },
  consentDotOff: {
    backgroundColor: '#DC2626',
  },
  consentPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  consentTextOn: {
    color: '#15803D',
  },
  consentTextOff: {
    color: '#B91C1C',
  },
  aiLogsList: {
    gap: 8,
  },
  aiLogCard: {
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 11,
    gap: 5,
  },
  aiLogTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  aiLogBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  aiAgentName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  aiStatusPill: {
    backgroundColor: '#E2E8F0',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  aiStatusText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
  },
  aiModeText: {
    fontSize: 10,
    color: colors.textMuted,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  aiLogDate: {
    fontSize: 10.5,
    color: colors.textMuted,
  },
  aiLogBody: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  emptySubtleText: {
    fontSize: 12.5,
    color: '#94A3B8',
    paddingVertical: 4,
  },

  /* Ledger & Timeline */
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  ledgerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  logCallHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#D7191F',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  logCallHeaderBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyTimelineText: {
    fontSize: 12.5,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 14,
  },
  timelineList: {
    gap: 0,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 10,
  },
  timelineRail: {
    width: 14,
    alignItems: 'center',
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#059669',
    marginTop: 6,
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  timelineCard: {
    flex: 1,
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 11,
    marginBottom: 10,
    gap: 6,
  },
  timelineTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
  },
  actionTag: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  actionTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  timelineDate: {
    fontSize: 10.5,
    color: colors.textMuted,
    fontWeight: '500',
  },
  timelineNote: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18,
  },
  timelineFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  timelineMeta: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  timelineStageAfter: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '700',
  },

  /* Inline Quick Note */
  inlineNoteWrap: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  inlineNoteLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineNoteLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  inlineNoteInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inlineNoteInput: {
    flex: 1,
    minHeight: 42,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.textPrimary,
  },
  postNoteBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  postNoteBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* Modal & Form Styles */
  disabledBtn: {
    opacity: 0.5,
  },
  sheetList: {
    gap: 8,
    paddingBottom: 6,
  },
  stageOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
  },
  stageOptionRowActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  formWrap: {
    gap: 10,
    paddingBottom: 8,
  },
  dialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  dialBannerPhone: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E3A8A',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  dialNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#D7191F',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dialNowBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smallChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F7F7F8',
  },
  smallChipActive: {
    backgroundColor: '#D7191F',
    borderColor: '#D7191F',
  },
  smallChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  smallChipTextActive: {
    color: '#FFFFFF',
  },
  budgetInputRow: {
    gap: 8,
  },
  unitRow: {
    flexDirection: 'row',
    gap: 6,
  },
  unitChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F7F7F8',
    alignItems: 'center',
  },
  unitChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#D7191F',
  },
  unitChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  unitChipTextActive: {
    color: '#D7191F',
  },
  budgetPreviewText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  presetChip: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  presetChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#047857',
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
    backgroundColor: '#F7F7F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillActive: {
    backgroundColor: '#D7191F',
    borderColor: '#D7191F',
  },
  choicePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  choicePillTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  submitBtn: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  assigneeList: {
    gap: 8,
  },
  assigneeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F7F7F8',
  },
  assigneeRowActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  assigneeInfo: {
    flex: 1,
    gap: 2,
  },
  assigneeName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  assigneeRole: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  dossierInfoBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
});

export default LeadDetailScreen;
