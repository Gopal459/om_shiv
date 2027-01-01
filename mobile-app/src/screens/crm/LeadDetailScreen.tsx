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
  Switch,
  StatusBar,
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
  formatInrPrice,
  formatRelativeDate,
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
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  MapPinIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  ClockIcon,
  MailIcon,
  FileTextIcon,
  ShieldCheckIcon,
  CheckCircleIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type DetailRouteProp = RouteProp<RootStackParamList, 'LeadDetail'>;
type DetailNavigationProp = NativeStackNavigationProp<RootStackParamList, 'LeadDetail'>;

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
  { value: 'CONNECTED', label: 'Contacted / In Progress', statusNum: 1, stageNum: 1, tone: 'purple' },
  { value: 'SITE_VISIT', label: 'Site Visit', statusNum: 1, stageNum: 2, tone: 'info' },
  { value: 'RESITE_VISIT', label: 'Re-Site Visit', statusNum: 1, stageNum: 3, tone: 'info', buyOnly: true },
  { value: 'QUALIFIED', label: 'Negotiation / Qualified', statusNum: 4, stageNum: 2, tone: 'warning' },
  { value: 'CONVERTED', label: 'Closed / Won', statusNum: 5, stageNum: 4, tone: 'success' },
  { value: 'LOST', label: 'Lost / Disqualified', statusNum: 2, stageNum: 1, tone: 'danger' },
];

const ACTION_TYPES = ['CALL', 'NOTE', 'FOLLOW_UP', 'WHATSAPP'] as const;
const CALL_OUTCOMES = ['Connected', 'Not Reachable', 'Callback Requested', 'Interested', 'Not Interested'] as const;
const TEMPERATURES = ['HOT', 'WARM', 'COLD'] as const;

function formatDisplayPhone(raw?: string | null): string {
  const digits = sanitizePhone(raw);
  if (!digits) return 'Not Provided';
  const last10 = digits.slice(-10);
  if (last10.length === 10) {
    return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
  }
  return raw || 'Not Provided';
}

function resolveStageLabel(stage?: string | number | null): { label: string; tone: StatusTone } {
  const upper = String(stage || 'NEW').toUpperCase();
  const match = STAGE_OPTIONS.find((s) => s.value === upper);
  if (match) return { label: match.label, tone: match.tone };
  return { label: upper.replace(/_/g, ' '), tone: 'info' };
}

function resolveTempTone(temp?: string | null): StatusTone {
  const upper = (temp || '').toUpperCase();
  if (upper === 'HOT') return 'danger';
  if (upper === 'WARM') return 'warning';
  return 'neutral';
}

export const LeadDetailScreen: React.FC = () => {
  const navigation = useNavigation<DetailNavigationProp>();
  const route = useRoute<DetailRouteProp>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const leadId = route.params?.leadId;
  const initialLead = route.params?.lead || null;

  // Permissions
  const canCall = hasPermission(user, 'leads', 'call_log');
  const canWhatsApp = hasPermission(user, 'leads', 'whatsapp');
  const canEditStage = hasPermission(user, 'leads', 'edit_stage');
  const canReassign = hasPermission(user, 'leads', 'reassign');

  const [lead, setLead] = useState<any>(initialLead);
  const [loading, setLoading] = useState(!initialLead);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  // Consent state
  const [waOptedIn, setWaOptedIn] = useState<boolean>(false);
  const [consentLoaded, setConsentLoaded] = useState(false);
  const [togglingConsent, setTogglingConsent] = useState(false);

  // Assignees state
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const assigneesLoadedRef = useRef(false);
  const hasLoadedRef = useRef(Boolean(initialLead));

  // Modals
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);

  // Form states
  const [submitting, setSubmitting] = useState(false);
  const [logActionType, setLogActionType] = useState<(typeof ACTION_TYPES)[number]>('CALL');
  const [logOutcome, setLogOutcome] = useState<string>('Connected');
  const [logTemp, setLogTemp] = useState<(typeof TEMPERATURES)[number]>('WARM');
  const [logNote, setLogNote] = useState('');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('');
  const [assignRemark, setAssignRemark] = useState('');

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
            setLogTemp(upper);
          }
        }
        if (data?.assigned_to) {
          setSelectedAssigneeId(String(data.assigned_to));
        }

        // Fetch WhatsApp consent status non-blockingly
        if (data?.mobile) {
          try {
            const consentUrl = ADMIN_ENDPOINTS.AI_CONSENT.INSPECT.replace(
              ':mobile',
              encodeURIComponent(String(data.mobile))
            );
            const cRes = await apiClient.get(consentUrl);
            const channels = cRes.data?.channels || {};
            setWaOptedIn(Boolean(channels.WHATSAPP?.is_opted_in));
            setConsentLoaded(true);
          } catch {
            // Non-blocking consent lookup
          }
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

  const customerName = lead?.full_name || lead?.contact_name || 'Lead Profile';
  const leadUid =
    lead?.lead_id && !String(lead.lead_id).startsWith('LEAD-')
      ? String(lead.lead_id)
      : String(lead?.lead_unique_id || leadId || '');
  const leadType = String(lead?.lead_type || 'BUY').toUpperCase();
  const stageMeta = resolveStageLabel(lead?.stage);
  const currentTemp = String(lead?.temperature || (lead?.rating === 1 ? 'HOT' : lead?.rating === 3 ? 'COLD' : 'WARM')).toUpperCase();
  const dealPrice = Number(lead?.deal_final_price || 0);
  const locality =
    lead?.indv_property_address ||
    lead?.preferred_locality ||
    lead?.property_address ||
    lead?.preferred_city ||
    lead?.address ||
    'Not Specified';
  const sourceName = lead?.lead_source_name || lead?.source || lead?.source_name || 'Website Inbound';
  const assignedLabel =
    lead?.assigned_to_name || (lead?.assigned_to ? `Staff (${lead.assigned_to})` : 'Propira Central Desk');
  const activities: LeadActivity[] = useMemo(
    () => safeList<LeadActivity>(lead?.activities),
    [lead?.activities]
  );

  const visibleStageOptions = useMemo(
    () => STAGE_OPTIONS.filter((opt) => !opt.buyOnly || leadType === 'BUY'),
    [leadType]
  );

  const handleCall = useCallback(async () => {
    if (!canCall) return;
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
  }, [canCall, lead?.mobile]);

  const handleWhatsApp = useCallback(async () => {
    if (!canWhatsApp) return;
    const msg = `Hi ${customerName}, reaching out from Propira regarding your ${leadType} requirement (${leadUid}).`;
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
  }, [canWhatsApp, customerName, leadType, leadUid, lead?.mobile]);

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
        setStageModalOpen(false);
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

  const handleLogSubmit = useCallback(async () => {
    if (!canCall || !leadId) return;
    if (!logNote.trim() && logActionType === 'NOTE') {
      Alert.alert('Note Required', 'Please enter a note before saving.');
      return;
    }
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.LEADS.LOG_ACTION.replace(':id', encodeURIComponent(String(leadId)));
      await apiClient.post(url, {
        action_type: logActionType,
        outcome: logActionType === 'NOTE' ? 'Note Added' : logOutcome,
        note: logNote.trim() || `Logged ${logActionType} (${logOutcome})`,
        temperature: logTemp,
      });
      setLogModalOpen(false);
      setLogNote('');
      Alert.alert('Logged', 'Interaction recorded on the lead timeline.');
      fetchLeadDetail({ isRefresh: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      Alert.alert('Save Failed', typeof detail === 'string' ? detail : 'Could not record interaction.');
    } finally {
      setSubmitting(false);
    }
  }, [canCall, leadId, logActionType, logOutcome, logNote, logTemp, fetchLeadDetail]);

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
      setAssignModalOpen(false);
      setAssignRemark('');
      Alert.alert(
        'Lead Reassigned',
        `Assigned to ${targetStaff?.name || 'Propira Central Desk'}.`
      );
      fetchLeadDetail({ isRefresh: true });
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      Alert.alert('Reassign Failed', typeof detail === 'string' ? detail : 'Could not reassign lead.');
    } finally {
      setSubmitting(false);
    }
  }, [canReassign, leadId, assignees, selectedAssigneeId, assignRemark, fetchLeadDetail]);

  const handleToggleWhatsAppConsent = useCallback(
    async (nextValue: boolean) => {
      if (!canWhatsApp || !lead?.mobile) return;
      const digits = sanitizePhone(lead.mobile);
      if (!digits) {
        Alert.alert('Invalid Phone Number', 'Cannot update consent without a valid phone number.');
        return;
      }
      setTogglingConsent(true);
      const previous = waOptedIn;
      setWaOptedIn(nextValue);
      try {
        const endpoint = nextValue
          ? ADMIN_ENDPOINTS.AI_CONSENT.OPT_IN
          : ADMIN_ENDPOINTS.AI_CONSENT.OPT_OUT;
        await apiClient.post(endpoint, {
          mobile: lead.mobile,
          channel: 'WHATSAPP',
          reason: nextValue
            ? 'Staff opted in WhatsApp consent on mobile CRM'
            : 'Staff opted out WhatsApp consent on mobile CRM',
        });
        setConsentLoaded(true);
      } catch (err: any) {
        setWaOptedIn(previous);
        const detail = err?.response?.data?.detail;
        Alert.alert(
          'Consent Update Failed',
          typeof detail === 'string' ? detail : 'Could not update WhatsApp consent.'
        );
      } finally {
        setTogglingConsent(false);
      }
    },
    [canWhatsApp, lead?.mobile, waOptedIn]
  );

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

  const hasPhone = Boolean(sanitizePhone(lead.mobile));

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title={customerName}
        subtitle={`${leadUid} • ${leadType}`}
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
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

        {/* Hero Profile Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {customerName
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p: string) => p[0].toUpperCase())
                  .join('') || 'L'}
              </Text>
            </View>

            <View style={styles.heroIdentity}>
              <Text style={styles.heroName}>{customerName}</Text>
              <Text style={styles.heroPhone}>{formatDisplayPhone(lead.mobile)}</Text>
              <View style={styles.badgeRow}>
                <StatusBadge label={stageMeta.label} tone={stageMeta.tone} size="sm" />
                <StatusBadge label={currentTemp} tone={resolveTempTone(currentTemp)} size="sm" showDot={false} />
                <View style={styles.typePill}>
                  <Text style={styles.typePillText}>{leadType}</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Primary Contact Actions (Permission-Gated) */}
          {(canCall || canWhatsApp) ? (
            <View style={styles.heroContactRow}>
              {canCall ? (
                <TouchableOpacity
                  onPress={handleCall}
                  activeOpacity={0.82}
                  style={[styles.primaryContactBtn, !hasPhone && styles.disabledBtn]}
                >
                  <PhoneIcon size={16} color={colors.textWhite} />
                  <Text style={styles.primaryContactText}>Call Now</Text>
                </TouchableOpacity>
              ) : null}

              {canWhatsApp ? (
                <TouchableOpacity
                  onPress={handleWhatsApp}
                  activeOpacity={0.82}
                  style={[styles.waContactBtn, !hasPhone && styles.disabledBtn]}
                >
                  <MessageSquareIcon size={16} color="#15803D" />
                  <Text style={styles.waContactText}>WhatsApp</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* CRM Action Strip (Permission-Gated) */}
        {(canEditStage || canCall || canReassign) ? (
          <View style={styles.crmActionRow}>
            {canEditStage ? (
              <TouchableOpacity
                onPress={() => setStageModalOpen(true)}
                activeOpacity={0.8}
                style={styles.crmActionCard}
              >
                <View style={styles.crmActionIconWrap}>
                  <LayersIcon size={18} color={colors.primary} />
                </View>
                <Text style={styles.crmActionLabel}>Stage</Text>
              </TouchableOpacity>
            ) : null}

            {canCall ? (
              <TouchableOpacity
                onPress={() => setLogModalOpen(true)}
                activeOpacity={0.8}
                style={styles.crmActionCard}
              >
                <View style={styles.crmActionIconWrap}>
                  <FileTextIcon size={18} color={colors.primary} />
                </View>
                <Text style={styles.crmActionLabel}>Log Call / Note</Text>
              </TouchableOpacity>
            ) : null}

            {canReassign ? (
              <TouchableOpacity
                onPress={() => {
                  fetchAssignees();
                  setSelectedAssigneeId(String(lead?.assigned_to || ''));
                  setAssignModalOpen(true);
                }}
                activeOpacity={0.8}
                style={styles.crmActionCard}
              >
                <View style={styles.crmActionIconWrap}>
                  <UserOutlineIcon size={18} color={colors.primary} />
                </View>
                <Text style={styles.crmActionLabel}>Reassign</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Requirement & Budget Summary */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Requirement Summary</Text>

          <View style={styles.detailGrid}>
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Budget / Deal Value</Text>
              <Text style={styles.detailValueStrong}>
                {dealPrice > 0 ? formatInrPrice(dealPrice) : 'Open / Negotiable'}
              </Text>
            </View>

            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Lead Source</Text>
              <Text style={styles.detailValue} numberOfLines={1}>
                {sourceName}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <MapPinIcon size={15} color={colors.primary} />
            <View style={styles.infoTextWrap}>
              <Text style={styles.detailLabel}>Preferred Locality / Property</Text>
              <Text style={styles.detailValue}>{locality}</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <UserOutlineIcon size={15} color={colors.textSecondary} />
            <View style={styles.infoTextWrap}>
              <Text style={styles.detailLabel}>Assigned Staff</Text>
              <Text style={styles.detailValue}>{assignedLabel}</Text>
            </View>
          </View>

          {lead.email ? (
            <View style={styles.infoRow}>
              <MailIcon size={15} color={colors.textSecondary} />
              <View style={styles.infoTextWrap}>
                <Text style={styles.detailLabel}>Email</Text>
                <Text style={styles.detailValue}>{lead.email}</Text>
              </View>
            </View>
          ) : null}

          {lead.followup_datetime ? (
            <View style={styles.infoRow}>
              <ClockIcon size={15} color="#B45309" />
              <View style={styles.infoTextWrap}>
                <Text style={styles.detailLabel}>Next Follow-Up</Text>
                <Text style={styles.detailValue}>{formatRelativeDate(lead.followup_datetime)}</Text>
              </View>
            </View>
          ) : null}

          {lead.lead_remark ? (
            <View style={styles.remarkBox}>
              <Text style={styles.detailLabel}>Latest Remark</Text>
              <Text style={styles.remarkText}>{lead.lead_remark}</Text>
            </View>
          ) : null}

          {lead.linked_property ? (
            <View style={styles.linkedPropBox}>
              <Text style={styles.linkedPropKicker}>
                Linked Property • {lead.linked_property.propertyid_no}
              </Text>
              <Text style={styles.linkedPropTitle} numberOfLines={2}>
                {lead.linked_property.title}
              </Text>
              {lead.linked_property.expected_price ? (
                <Text style={styles.linkedPropPrice}>
                  {formatInrPrice(Number(lead.linked_property.expected_price))}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* WhatsApp Consent Control (Permission-Gated) */}
        {canWhatsApp ? (
          <View style={styles.sectionCard}>
            <View style={styles.consentRow}>
              <View style={styles.consentTextWrap}>
                <View style={styles.consentTitleRow}>
                  <ShieldCheckIcon size={17} color={waOptedIn ? colors.success : colors.textSecondary} />
                  <Text style={styles.sectionTitleNoMargin}>WhatsApp Consent</Text>
                </View>
                <Text style={styles.consentSub}>
                  {consentLoaded
                    ? waOptedIn
                      ? 'Opted in for automated & staff WhatsApp updates.'
                      : 'Opted out of WhatsApp outreach.'
                    : 'Toggle TRAI WhatsApp opt-in / opt-out status.'}
                </Text>
              </View>

              <Switch
                value={waOptedIn}
                onValueChange={handleToggleWhatsAppConsent}
                disabled={togglingConsent || !hasPhone}
                trackColor={{ false: colors.border, true: '#BBF7D0' }}
                thumbColor={waOptedIn ? colors.success : '#94A3B8'}
              />
            </View>
          </View>
        ) : null}

        {/* Activity Timeline */}
        <View style={styles.sectionCard}>
          <View style={styles.timelineHeader}>
            <Text style={styles.sectionTitleNoMargin}>
              Activity Timeline ({activities.length})
            </Text>
            {canCall ? (
              <TouchableOpacity onPress={() => setLogModalOpen(true)} activeOpacity={0.75}>
                <Text style={styles.addNoteLink}>+ Log</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {activities.length === 0 ? (
            <Text style={styles.emptyTimelineText}>
              No activity recorded yet. Log a call or note to start the timeline.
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
                          <StatusBadge label={act.outcome} tone="success" size="sm" showDot={false} />
                        ) : null}
                      </View>
                      <Text style={styles.timelineDate}>
                        {formatRelativeDate(act.created_at)}
                      </Text>
                    </View>

                    <Text style={styles.timelineNote}>
                      {act.note || 'No notes provided.'}
                    </Text>

                    <View style={styles.timelineFooter}>
                      <Text style={styles.timelineMeta}>
                        By {act.logged_by || act.performed_by || 'Staff'}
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
        </View>
      </ScrollView>

      {/* Stage Update Sheet */}
      <ActionSheetModal
        visible={stageModalOpen}
        onClose={() => !submitting && setStageModalOpen(false)}
        title="Update Pipeline Stage"
        subtitle={`Current stage: ${stageMeta.label}`}
      >
        <View style={styles.sheetList}>
          {visibleStageOptions.map((opt) => {
            const isCurrent = String(lead.stage || 'NEW').toUpperCase() === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                disabled={submitting}
                activeOpacity={0.8}
                onPress={() => handleStageUpdate(opt)}
                style={[styles.stageOptionRow, isCurrent && styles.stageOptionRowActive]}
              >
                <StatusBadge label={opt.label} tone={opt.tone} size="md" />
                {isCurrent ? (
                  <CheckCircleIcon size={18} color={colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ActionSheetModal>

      {/* Call / Note Log Sheet */}
      <ActionSheetModal
        visible={logModalOpen}
        onClose={() => !submitting && setLogModalOpen(false)}
        title="Log Call / Note"
        subtitle={`Record an interaction for ${customerName}`}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Interaction Type</Text>
          <View style={styles.chipWrap}>
            {ACTION_TYPES.map((t) => {
              const active = logActionType === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setLogActionType(t)}
                  activeOpacity={0.8}
                  style={[styles.smallChip, active && styles.smallChipActive]}
                >
                  <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                    {t.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {logActionType !== 'NOTE' ? (
            <>
              <Text style={styles.fieldLabel}>Outcome</Text>
              <View style={styles.chipWrap}>
                {CALL_OUTCOMES.map((o) => {
                  const active = logOutcome === o;
                  return (
                    <TouchableOpacity
                      key={o}
                      onPress={() => setLogOutcome(o)}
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
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Lead Temperature</Text>
          <View style={styles.inlinePills}>
            {TEMPERATURES.map((t) => {
              const active = logTemp === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setLogTemp(t)}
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

          <Text style={styles.fieldLabel}>Notes</Text>
          <TextInput
            value={logNote}
            onChangeText={setLogNote}
            placeholder="Summary of call, client feedback, next steps..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            onPress={handleLogSubmit}
            disabled={submitting}
            activeOpacity={0.85}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Save Interaction</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Reassign Staff Sheet */}
      <ActionSheetModal
        visible={assignModalOpen}
        onClose={() => !submitting && setAssignModalOpen(false)}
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
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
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
  heroCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 14,
    ...shadows.card,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.primary,
  },
  heroIdentity: {
    flex: 1,
    gap: 4,
  },
  heroName: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  heroPhone: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  typePill: {
    backgroundColor: colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textWhite,
  },
  heroContactRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryContactBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryContactText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textWhite,
  },
  waContactBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  waContactText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#15803D',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  crmActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  crmActionCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...shadows.card,
  },
  crmActionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  crmActionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
    ...shadows.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sectionTitleNoMargin: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  detailGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  detailItem: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 3,
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  detailValueStrong: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: 2,
  },
  infoTextWrap: {
    flex: 1,
    gap: 2,
  },
  remarkBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 4,
  },
  remarkText: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 19,
  },
  linkedPropBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  linkedPropKicker: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  linkedPropTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  linkedPropPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.accent,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  consentTextWrap: {
    flex: 1,
    gap: 4,
  },
  consentTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  consentSub: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  timelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addNoteLink: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  emptyTimelineText: {
    fontSize: 13,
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
    backgroundColor: colors.primary,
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
    backgroundColor: colors.background,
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
    gap: 6,
    flexShrink: 1,
  },
  actionTag: {
    backgroundColor: colors.accent,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  actionTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textWhite,
  },
  timelineDate: {
    fontSize: 11,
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
    paddingTop: 4,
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
    color: colors.primary,
    fontWeight: '700',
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
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stageOptionRowActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  formWrap: {
    gap: 10,
    paddingBottom: 6,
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
    backgroundColor: colors.background,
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
    minHeight: 84,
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
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textWhite,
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
    backgroundColor: colors.background,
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
});

export default LeadDetailScreen;
