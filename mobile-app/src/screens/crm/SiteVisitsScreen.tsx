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
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, canAccessNavItem } from '../../utils/permissions';
import {
  buildTelUrl,
  sanitizePhone,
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
} from '../../components/ui';
import {
  PhoneIcon,
  MapPinIcon,
  UserOutlineIcon,
  AlertCircleIcon,
} from '../../components/CrmIcons';
import {
  CalendarIcon,
  ClockIcon,
  BellIcon,
  CheckCircleIcon,
  RotateCcwIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

interface SiteVisitItem {
  id: number | string;
  lead_id: string;
  lead_name?: string | null;
  buyer_mobile?: string | null;
  property_id?: string | null;
  property_title?: string | null;
  agent_id?: string | null;
  agent_name?: string | null;
  scheduled_date?: string | null;
  scheduled_time?: string | null;
  status?: string | null;
  outcome?: string | null;
  buyer_reminded?: boolean;
  agent_reminded?: boolean;
  notes?: string | null;
  created_at?: string | null;
}

type VisitFilterKey = 'UPCOMING' | 'COMPLETED' | 'CANCELLED' | 'ALL';
type OutcomeStatus = 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';

const OUTCOME_OPTIONS: Array<{
  key: OutcomeStatus;
  label: string;
  hint: string;
  activeBg: string;
  activeBorder: string;
  activeText: string;
}> = [
  {
    key: 'COMPLETED',
    label: 'Completed',
    hint: 'Buyer visited the property',
    activeBg: '#F0FDF4',
    activeBorder: '#16A34A',
    activeText: '#15803D',
  },
  {
    key: 'NO_SHOW',
    label: 'No-Show',
    hint: 'Buyer did not arrive',
    activeBg: '#FFFBEB',
    activeBorder: '#F59E0B',
    activeText: '#B45309',
  },
  {
    key: 'CANCELLED',
    label: 'Cancelled',
    hint: 'Visit was cancelled',
    activeBg: '#FEF2F2',
    activeBorder: '#D7191F',
    activeText: '#B91C1C',
  },
];

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function classifyVisitBucket(status?: string | null): 'UPCOMING' | 'COMPLETED' | 'CANCELLED' {
  const norm = (status || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (norm === 'COMPLETED' || norm === 'DONE') return 'COMPLETED';
  if (norm === 'CANCELLED' || norm === 'CANCELED' || norm === 'NO_SHOW') return 'CANCELLED';
  return 'UPCOMING';
}

function formatStatusLabel(status?: string | null): string {
  const norm = (status || 'SCHEDULED').trim().replace(/_/g, ' ');
  return norm.charAt(0).toUpperCase() + norm.slice(1).toLowerCase();
}

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const SiteVisitsScreen: React.FC<any> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canView =
    canAccessNavItem(user, 'LEADS') ||
    canAccessNavItem(user, 'OPPORTUNITIES') ||
    hasPermission(user, 'leads') ||
    hasPermission(user, 'opportunities');

  const canManage =
    hasPermission(user, 'leads', 'follow_up') ||
    hasPermission(user, 'leads', 'edit_stage') ||
    hasPermission(user, 'opportunities', 'edit') ||
    hasPermission(user, 'opportunities', 'reschedule');

  const [visits, setVisits] = useState<SiteVisitItem[]>([]);
  const [filter, setFilter] = useState<VisitFilterKey>('UPCOMING');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [remindingId, setRemindingId] = useState<string | null>(null);

  // Outcome sheet state
  const [outcomeTarget, setOutcomeTarget] = useState<SiteVisitItem | null>(null);
  const [outcomeStatus, setOutcomeStatus] = useState<OutcomeStatus>('COMPLETED');
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [submittingOutcome, setSubmittingOutcome] = useState(false);

  // Schedule new visit sheet state
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [leadIdInput, setLeadIdInput] = useState('');
  const [propertyTitleInput, setPropertyTitleInput] = useState('');
  const [agentIdInput, setAgentIdInput] = useState('');
  const [dateInput, setDateInput] = useState(() => todayIsoDate());
  const [timeInput, setTimeInput] = useState('11:00');
  const [notesInput, setNotesInput] = useState('');
  const [submittingSchedule, setSubmittingSchedule] = useState(false);

  const requestIdRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);

  const showBanner = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  }, []);

  const fetchVisits = useCallback(
    async (isRefresh = false) => {
      if (!canView) {
        setLoading(false);
        return;
      }

      const reqId = ++requestIdRef.current;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await apiClient.get(ADMIN_ENDPOINTS.SITE_VISITS.LIST);
        if (reqId !== requestIdRef.current) return;

        const list = safeList<SiteVisitItem>(res.data, ['items', 'visits', 'siteVisits', 'data']);
        setVisits(list);
      } catch (err: any) {
        if (reqId !== requestIdRef.current) return;
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to load site visits.';
        setError(String(detail));
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canView]
  );

  useEffect(() => {
    fetchVisits(false);
  }, [fetchVisits]);

  const fetchRef = useRef(fetchVisits);
  fetchRef.current = fetchVisits;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const counts = useMemo(() => {
    let upcoming = 0;
    let completed = 0;
    let cancelled = 0;
    for (const v of visits) {
      const bucket = classifyVisitBucket(v.status);
      if (bucket === 'UPCOMING') upcoming += 1;
      else if (bucket === 'COMPLETED') completed += 1;
      else cancelled += 1;
    }
    return {
      UPCOMING: upcoming,
      COMPLETED: completed,
      CANCELLED: cancelled,
      ALL: visits.length,
    };
  }, [visits]);

  const filterChips = useMemo<FilterChipItem<VisitFilterKey>[]>(
    () => [
      { key: 'UPCOMING', label: 'Upcoming', count: counts.UPCOMING },
      { key: 'COMPLETED', label: 'Completed', count: counts.COMPLETED },
      { key: 'CANCELLED', label: 'Cancelled', count: counts.CANCELLED },
      { key: 'ALL', label: 'All', count: counts.ALL },
    ],
    [counts]
  );

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visits
      .filter((v) => {
        if (filter !== 'ALL' && classifyVisitBucket(v.status) !== filter) {
          return false;
        }
        if (!q) return true;
        const haystack = [
          v.lead_id,
          v.lead_name,
          v.buyer_mobile,
          v.property_title,
          v.property_id,
          v.agent_name,
          v.agent_id,
          v.scheduled_date,
          v.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const aKey = `${a.scheduled_date || ''} ${a.scheduled_time || ''}`;
        const bKey = `${b.scheduled_date || ''} ${b.scheduled_time || ''}`;
        return filter === 'UPCOMING' ? aKey.localeCompare(bKey) : bKey.localeCompare(aKey);
      });
  }, [visits, filter, search]);

  const handleCallBuyer = useCallback((visit: SiteVisitItem) => {
    const raw = visit.buyer_mobile;
    if (!isDialablePhone(raw)) {
      Alert.alert(
        'Phone Unavailable',
        'Buyer mobile number is missing or masked and cannot be dialed directly.'
      );
      return;
    }
    const url = buildTelUrl(raw);
    if (!url) {
      Alert.alert('Invalid Number', 'Unable to format buyer phone number.');
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Dialer Error', 'Could not open the phone dialer on this device.');
    });
  }, []);

  const handleRemind = useCallback(
    async (visit: SiteVisitItem) => {
      const idStr = String(visit.id);
      setRemindingId(idStr);
      setBanner(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.SITE_VISITS.REMIND.replace(':id', idStr);
        await apiClient.post(endpoint);
        showBanner('success', `Reminder sent to buyer and agent for ${visit.lead_id}.`);
        await fetchVisits(true);
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Could not send site visit reminder.';
        showBanner('error', String(detail));
      } finally {
        setRemindingId(null);
      }
    },
    [fetchVisits, showBanner]
  );

  const openOutcomeSheet = useCallback((visit: SiteVisitItem) => {
    const current = (visit.status || '').toUpperCase();
    setOutcomeTarget(visit);
    if (current === 'NO_SHOW' || current === 'CANCELLED' || current === 'COMPLETED') {
      setOutcomeStatus(current as OutcomeStatus);
    } else {
      setOutcomeStatus('COMPLETED');
    }
    setOutcomeNotes(visit.notes || '');
  }, []);

  const handleSubmitOutcome = useCallback(async () => {
    if (!outcomeTarget) return;
    setSubmittingOutcome(true);
    setBanner(null);
    try {
      const endpoint = ADMIN_ENDPOINTS.SITE_VISITS.OUTCOME.replace(
        ':id',
        String(outcomeTarget.id)
      );
      await apiClient.patch(endpoint, {
        status: outcomeStatus,
        outcome: outcomeStatus,
        notes: outcomeNotes.trim(),
      });
      const leadLabel = outcomeTarget.lead_id;
      setOutcomeTarget(null);
      setOutcomeNotes('');
      showBanner('success', `Site visit ${leadLabel} marked ${formatStatusLabel(outcomeStatus)}.`);
      await fetchVisits(true);
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to record site visit outcome.';
      Alert.alert('Outcome Failed', String(detail));
    } finally {
      setSubmittingOutcome(false);
    }
  }, [outcomeTarget, outcomeStatus, outcomeNotes, fetchVisits, showBanner]);

  const handleScheduleVisit = useCallback(async () => {
    if (!leadIdInput.trim()) {
      Alert.alert('Lead ID Required', 'Please enter a Lead ID (e.g. OB-2026-000012).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
      Alert.alert('Invalid Date', 'Please use YYYY-MM-DD format for the scheduled date.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(timeInput.trim())) {
      Alert.alert('Invalid Time', 'Please use HH:mm (24h) format for the scheduled time.');
      return;
    }

    setSubmittingSchedule(true);
    setBanner(null);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.SITE_VISITS.CREATE, {
        lead_id: leadIdInput.trim(),
        property_title: propertyTitleInput.trim() || undefined,
        agent_id: agentIdInput.trim() || undefined,
        scheduled_date: dateInput.trim(),
        scheduled_time: timeInput.trim(),
        notes: notesInput.trim() || undefined,
        send_reminders: true,
      });
      setScheduleOpen(false);
      setLeadIdInput('');
      setPropertyTitleInput('');
      setAgentIdInput('');
      setDateInput(todayIsoDate());
      setTimeInput('11:00');
      setNotesInput('');
      showBanner('success', 'Site visit scheduled and buyer/agent reminders dispatched.');
      await fetchVisits(true);
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Could not schedule site visit.';
      Alert.alert('Schedule Failed', String(detail));
    } finally {
      setSubmittingSchedule(false);
    }
  }, [
    leadIdInput,
    propertyTitleInput,
    agentIdInput,
    dateInput,
    timeInput,
    notesInput,
    fetchVisits,
    showBanner,
  ]);

  const renderVisitCard = useCallback(
    ({ item }: { item: SiteVisitItem }) => {
      const dialable = isDialablePhone(item.buyer_mobile);
      const isReminding = remindingId === String(item.id);
      const bucket = classifyVisitBucket(item.status);
      const combinedIso =
        item.scheduled_date && item.scheduled_time
          ? `${item.scheduled_date}T${item.scheduled_time}:00`
          : item.scheduled_date || null;
      const relativeHint = combinedIso ? formatRelativeDate(combinedIso) : null;

      return (
        <View style={styles.card}>
          {/* Top Row: Date/Time + Status */}
          <View style={styles.cardHeader}>
            <View style={styles.datePill}>
              <CalendarIcon size={13} color={colors.primary} />
              <Text style={styles.datePillText}>
                {item.scheduled_date || 'Date TBD'}
                {item.scheduled_time ? ` • ${item.scheduled_time}` : ''}
              </Text>
              {relativeHint && relativeHint !== '—' ? (
                <Text style={styles.relativeHint}>({relativeHint})</Text>
              ) : null}
            </View>
            <StatusBadge
              label={formatStatusLabel(item.status)}
              size="sm"
              tone={
                bucket === 'COMPLETED'
                  ? 'success'
                  : bucket === 'CANCELLED'
                  ? 'danger'
                  : 'warning'
              }
            />
          </View>

          {/* Lead Row */}
          <TouchableOpacity
            activeOpacity={item.lead_id ? 0.75 : 1}
            disabled={!item.lead_id}
            onPress={() => {
              if (item.lead_id) {
                navigation?.navigate?.('LeadDetail', { leadId: item.lead_id });
              }
            }}
            style={styles.leadBlock}
          >
            <View style={styles.leadTitleRow}>
              <Text style={styles.leadName} numberOfLines={1}>
                {item.lead_name || item.lead_id || 'Unknown Lead'}
              </Text>
              {item.lead_id ? (
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{item.lead_id}</Text>
                </View>
              ) : null}
            </View>
            {item.buyer_mobile ? (
              <Text style={styles.mobileText}>{item.buyer_mobile}</Text>
            ) : null}
          </TouchableOpacity>

          {/* Property & Agent Details */}
          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <MapPinIcon size={15} color={colors.primary} />
              <Text style={styles.metaText} numberOfLines={2}>
                {item.property_title || item.property_id || 'Property TBD'}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <UserOutlineIcon size={15} color={colors.textSecondary} />
              <Text style={styles.metaTextMuted} numberOfLines={1}>
                Agent: {item.agent_name || item.agent_id || 'Unassigned'}
              </Text>
              {item.buyer_reminded ? (
                <View style={styles.remindedPill}>
                  <Text style={styles.remindedPillText}>Reminded</Text>
                </View>
              ) : null}
            </View>
          </View>

          {item.notes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesText} numberOfLines={3}>
                {item.notes}
              </Text>
            </View>
          ) : null}

          {/* Action Bar */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => handleCallBuyer(item)}
              disabled={!dialable}
              style={[styles.actionBtn, !dialable && styles.actionBtnDisabled]}
            >
              <PhoneIcon
                size={14}
                color={dialable ? colors.success : colors.textMuted}
              />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: dialable ? '#15803D' : colors.textMuted },
                ]}
              >
                Call
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => handleRemind(item)}
              disabled={isReminding}
              style={[styles.actionBtn, styles.actionBtnAmber]}
            >
              {isReminding ? (
                <ActivityIndicator size="small" color="#B45309" />
              ) : (
                <BellIcon size={14} color="#B45309" />
              )}
              <Text style={[styles.actionBtnText, { color: '#B45309' }]}>
                {item.buyer_reminded ? 'Re-Remind' : 'Remind'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openOutcomeSheet(item)}
              style={[styles.actionBtn, styles.actionBtnPrimary]}
            >
              <CheckCircleIcon size={14} color={colors.textWhite} />
              <Text style={[styles.actionBtnText, { color: colors.textWhite }]}>
                Outcome
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [remindingId, navigation, handleCallBuyer, handleRemind, openOutcomeSheet]
  );

  if (!canView) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Site Visits"
          subtitle="Schedule & Outcomes"
          showBack
          onBack={() => navigation?.goBack?.()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view site visits."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Go Back"
          onAction={() => navigation?.goBack?.()}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="Site Visits"
        subtitle={`${counts.UPCOMING} upcoming • ${counts.ALL} total`}
        showBack
        onBack={() => navigation?.goBack?.()}
        rightAction={
          canManage ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setScheduleOpen(true)}
              style={styles.headerCta}
              accessibilityRole="button"
              accessibilityLabel="Schedule site visit"
            >
              <Text style={styles.headerCtaText}>+ Schedule</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => fetchVisits(true)}
              style={styles.headerIconBtn}
              accessibilityRole="button"
              accessibilityLabel="Refresh site visits"
            >
              <RotateCcwIcon size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          )
        }
      />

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
        </TouchableOpacity>
      ) : null}

      {/* KPI Strip */}
      <View style={styles.kpiRow}>
        <StatCard
          label="Upcoming"
          value={counts.UPCOMING}
          accentColor={colors.gold}
          onPress={() => setFilter('UPCOMING')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Completed"
          value={counts.COMPLETED}
          accentColor={colors.success}
          onPress={() => setFilter('COMPLETED')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Cancelled"
          value={counts.CANCELLED}
          accentColor={colors.primary}
          onPress={() => setFilter('CANCELLED')}
          style={styles.kpiCard}
        />
      </View>

      {/* Search & Filter */}
      <View style={styles.searchWrap}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search lead, property, agent, date..."
        />
      </View>

      <FilterChipBar
        items={filterChips}
        selectedKey={filter}
        onSelect={setFilter}
      />

      {loading && visits.length === 0 ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading site visits...</Text>
        </View>
      ) : error && visits.length === 0 ? (
        <EmptyState
          title="Could Not Load Visits"
          description={error}
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Retry"
          onAction={() => fetchVisits(false)}
        />
      ) : (
        <FlatList
          data={filteredVisits}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderVisitCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchVisits(true)}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Site Visits Found"
              description={
                search.trim()
                  ? 'No site visits match your search query.'
                  : `There are no ${filter.toLowerCase()} site visits right now.`
              }
              icon={<ClockIcon size={26} color={colors.primary} />}
              actionLabel={canManage ? 'Schedule Visit' : 'Refresh'}
              onAction={() => (canManage ? setScheduleOpen(true) : fetchVisits(true))}
            />
          }
        />
      )}

      {/* Record Outcome Modal */}
      <ActionSheetModal
        visible={outcomeTarget !== null}
        onClose={() => {
          if (!submittingOutcome) setOutcomeTarget(null);
        }}
        title="Record Visit Outcome"
        subtitle={
          outcomeTarget
            ? `${outcomeTarget.lead_id}${
                outcomeTarget.lead_name ? ` — ${outcomeTarget.lead_name}` : ''
              }`
            : undefined
        }
      >
        <View style={styles.sheetForm}>
          <Text style={styles.fieldLabel}>Select Outcome</Text>
          <View style={styles.outcomeGrid}>
            {OUTCOME_OPTIONS.map((opt) => {
              const active = outcomeStatus === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  activeOpacity={0.8}
                  onPress={() => setOutcomeStatus(opt.key)}
                  style={[
                    styles.outcomeOption,
                    active && {
                      backgroundColor: opt.activeBg,
                      borderColor: opt.activeBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.outcomeOptionLabel,
                      active && { color: opt.activeText },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text style={styles.outcomeOptionHint}>{opt.hint}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Outcome Notes (optional)</Text>
          <TextInput
            value={outcomeNotes}
            onChangeText={setOutcomeNotes}
            placeholder="Buyer feedback, next steps, or cancellation reason..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleSubmitOutcome}
            disabled={submittingOutcome}
            style={[styles.submitBtn, submittingOutcome && styles.submitBtnDisabled]}
          >
            {submittingOutcome ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Save Outcome</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Schedule Site Visit Modal */}
      <ActionSheetModal
        visible={scheduleOpen}
        onClose={() => {
          if (!submittingSchedule) setScheduleOpen(false);
        }}
        title="Schedule Site Visit"
        subtitle="Creates a scheduled visit and dispatches buyer & agent reminders."
      >
        <View style={styles.sheetForm}>
          <Text style={styles.fieldLabel}>Lead ID *</Text>
          <TextInput
            value={leadIdInput}
            onChangeText={setLeadIdInput}
            placeholder="e.g. OB-2026-000012"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Property Title / Code</Text>
          <TextInput
            value={propertyTitleInput}
            onChangeText={setPropertyTitleInput}
            placeholder="e.g. 3BHK Villa, Vaishali Nagar"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Agent ID (optional)</Text>
          <TextInput
            value={agentIdInput}
            onChangeText={setAgentIdInput}
            placeholder="Assign agent employee ID"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
              <TextInput
                value={dateInput}
                onChangeText={setDateInput}
                placeholder="2026-05-01"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.fieldLabel}>Time (HH:mm) *</Text>
              <TextInput
                value={timeInput}
                onChangeText={setTimeInput}
                placeholder="11:00"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Notes (optional)</Text>
          <TextInput
            value={notesInput}
            onChangeText={setNotesInput}
            placeholder="Pickup details or buyer preferences..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            style={[styles.input, styles.textArea]}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleScheduleVisit}
            disabled={submittingSchedule}
            style={[styles.submitBtn, submittingSchedule && styles.submitBtnDisabled]}
          >
            {submittingSchedule ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Schedule & Send Reminders</Text>
            )}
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
  headerCta: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCtaText: {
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
  banner: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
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
    fontSize: 12,
    fontWeight: '600',
  },
  bannerTextSuccess: {
    color: '#15803D',
  },
  bannerTextError: {
    color: '#B91C1C',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  kpiCard: {
    flex: 1,
    minHeight: 82,
    padding: 12,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  loaderWrap: {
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
    paddingTop: 8,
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    gap: 5,
    flexShrink: 1,
  },
  datePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  relativeHint: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  leadBlock: {
    gap: 2,
  },
  leadTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  leadName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  codeBadge: {
    backgroundColor: colors.borderLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  mobileText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  metaList: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  metaText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  metaTextMuted: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  remindedPill: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  remindedPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
  },
  notesBox: {
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  notesText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 8,
  },
  actionBtnDisabled: {
    backgroundColor: colors.borderLight,
    borderColor: colors.border,
  },
  actionBtnAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  actionBtnPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sheetForm: {
    gap: 10,
    paddingBottom: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
  },
  outcomeGrid: {
    gap: 8,
  },
  outcomeOption: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  outcomeOptionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  outcomeOptionHint: {
    fontSize: 12,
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
    minHeight: 80,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
    gap: 6,
  },
  submitBtn: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    color: colors.textWhite,
    fontSize: 14,
    fontWeight: '700',
  },
});

export default SiteVisitsScreen;
