import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, CompositeNavigationProp } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { useDrawerStore } from '../../store/useDrawerStore';
import {
  canAccessNavItem,
  hasPermission,
  isSuperAdmin,
} from '../../utils/permissions';
import { MainTabParamList, RootStackParamList } from '../../navigation/types';
import { StatCard, StatusBadge, EmptyState } from '../../components/ui';
import { NotificationBellButton } from '../../components/ui/NotificationBellButton';
import { LogoBrand } from '../../components/LogoBrand';
import {
  LeadsTabIcon,
  PipelineTabIcon,
  PropertiesTabIcon,
  InboxIcon,
  MapPinIcon,
  MessageSquareIcon,
  AlertCircleIcon,
} from '../../components/CrmIcons';
import {
  RotateCcwIcon,
  ShieldCheckIcon,
  ChevronRightIcon,
  ClockIcon,
  MenuIcon,
  UsersIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors } = theme;

type DashboardNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'DashboardTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

interface LeadsByStage {
  new: number;
  in_progress: number;
  site_visit: number;
  qualified: number;
  converted: number;
  disqualified: number;
}

interface PropertySummary {
  total: number;
  live: number;
  pending_verification: number;
  sold: number;
}

interface OpportunitySlice {
  name: string;
  value: number;
  color?: string;
}

interface CallPerformanceRow {
  category: string;
  inbound?: number;
  connected?: number;
  siteVisit?: number;
  followUp?: number;
  missed?: number;
  totalCalls?: number;
}

interface RecentActivityItem {
  id: number | string;
  lead_id?: string | null;
  action_type?: string | null;
  outcome?: string | null;
  note?: string | null;
  performed_by?: string | null;
  created_at?: string | null;
}

interface DashboardStats {
  staffCount: number;
  teamsCount: number;
  untouchedCount: number;
  verificationPendingCount: number;
  recycleCount: number;
  totalLeads: number;
  leadsByStage: LeadsByStage;
  propertySummary: PropertySummary;
  opportunityBreakdown: OpportunitySlice[];
  callPerformance: CallPerformanceRow[];
  recentActivities: RecentActivityItem[];
}

interface TodayFocus {
  new_today: number | null;
  overdue_followups: number | null;
  untouched_over_3h: number | null;
  site_visits: number | null;
}

interface TeamPerformanceItem {
  employee_id: string;
  name: string;
  new: number;
  called: number;
  visits: number;
  won: number;
  untouched: number;
}

interface DashboardReports {
  todayFocus: TodayFocus;
  teamPerformance: TeamPerformanceItem[];
}

interface GovernanceMovement {
  id: number | string;
  lead_id?: string | null;
  action_type?: string | null;
  note?: string | null;
  outcome?: string | null;
  who?: string | null;
}

interface GovernanceSummary {
  totalLeads: number;
  unknownSourceCount: number;
  firstRecordedLockedCount: number;
  blockedOverwritesCount: number;
  totalExports: number;
  settledPayouts: number;
  pendingPayouts: number;
  recoverableItems: number;
  dynamicSettingsCount: number;
  movements: GovernanceMovement[];
}

interface QuickActionItem {
  key: string;
  title: string;
  subtitle: string;
  iconBg: string;
  icon: React.ReactNode;
  visible: boolean;
  onPress: () => void;
}

const DEFAULT_STATS: DashboardStats = {
  staffCount: 0,
  teamsCount: 0,
  untouchedCount: 0,
  verificationPendingCount: 0,
  recycleCount: 0,
  totalLeads: 0,
  leadsByStage: {
    new: 0,
    in_progress: 0,
    site_visit: 0,
    qualified: 0,
    converted: 0,
    disqualified: 0,
  },
  propertySummary: {
    total: 0,
    live: 0,
    pending_verification: 0,
    sold: 0,
  },
  opportunityBreakdown: [],
  callPerformance: [],
  recentActivities: [],
};

const toNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const toOptionalNum = (val: unknown): number | null => {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

const formatRoleLabel = (role?: string | null): string => {
  if (!role) return 'Staff';
  return role
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

const getTimeGreeting = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const formatActivityTime = (iso?: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const extractErrorMessage = (err: any): string => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  const msg = err?.response?.data?.message || err?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return 'Unable to load dashboard metrics. Please try again.';
};

const parseStatsResponse = (raw: any): DashboardStats => {
  if (!raw || typeof raw !== 'object') return DEFAULT_STATS;
  const stage = raw.leads_by_stage || {};
  const prop = raw.property_summary || {};
  return {
    staffCount: toNum(raw.staff_count),
    teamsCount: toNum(raw.teams_count),
    untouchedCount: toNum(raw.untouched_count),
    verificationPendingCount: toNum(raw.verification_pending_count),
    recycleCount: toNum(raw.recycle_count),
    totalLeads: toNum(raw.total_leads),
    leadsByStage: {
      new: toNum(stage.new),
      in_progress: toNum(stage.in_progress),
      site_visit: toNum(stage.site_visit),
      qualified: toNum(stage.qualified),
      converted: toNum(stage.converted),
      disqualified: toNum(stage.disqualified),
    },
    propertySummary: {
      total: toNum(prop.total),
      live: toNum(prop.live),
      pending_verification: toNum(prop.pending_verification),
      sold: toNum(prop.sold),
    },
    opportunityBreakdown: Array.isArray(raw.opportunity_breakdown)
      ? raw.opportunity_breakdown.map((item: any) => ({
          name: String(item?.name || 'Other'),
          value: toNum(item?.value),
          color: typeof item?.color === 'string' ? item.color : undefined,
        }))
      : [],
    callPerformance: Array.isArray(raw.call_performance) ? raw.call_performance : [],
    recentActivities: Array.isArray(raw.recent_activities) ? raw.recent_activities : [],
  };
};

const parseReportsResponse = (raw: any): DashboardReports | null => {
  if (!raw || typeof raw !== 'object') return null;
  const focus = raw.today_focus || {};
  return {
    todayFocus: {
      new_today: toOptionalNum(focus.new_today),
      overdue_followups: toOptionalNum(focus.overdue_followups),
      untouched_over_3h: toOptionalNum(focus.untouched_over_3h),
      site_visits: toOptionalNum(focus.site_visits),
    },
    teamPerformance: Array.isArray(raw.team_performance)
      ? raw.team_performance.map((member: any) => ({
          employee_id: String(member?.employee_id || ''),
          name: String(member?.name || 'Advisor'),
          new: toNum(member?.new),
          called: toNum(member?.called),
          visits: toNum(member?.visits),
          won: toNum(member?.won),
          untouched: toNum(member?.untouched),
        }))
      : [],
  };
};

const parseGovernanceResponse = (raw: any): GovernanceSummary | null => {
  if (!raw || typeof raw !== 'object') return null;
  return {
    totalLeads: toNum(raw.lead_sources?.total_leads),
    unknownSourceCount: toNum(raw.lead_sources?.unknown_source_count),
    firstRecordedLockedCount: toNum(raw.attribution?.first_recorded_locked_count),
    blockedOverwritesCount: toNum(raw.attribution?.repeat_inquiry_blocked_overwrites),
    totalExports: toNum(raw.exports?.total_exports),
    settledPayouts: toNum(raw.payouts?.settled_count),
    pendingPayouts: toNum(raw.payouts?.pending_count),
    recoverableItems:
      toNum(raw.security_and_settings?.recoverable_leads) +
      toNum(raw.security_and_settings?.recoverable_properties),
    dynamicSettingsCount: toNum(raw.security_and_settings?.dynamic_settings_count),
    movements: Array.isArray(raw.movements) ? raw.movements.slice(0, 4) : [],
  };
};

export const DashboardScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<DashboardNavigationProp>();
  const user = useAuthStore((s) => s.user);
  const openDrawer = useDrawerStore((s) => s.open);

  const superAdmin = isSuperAdmin(user);
  const hasSalesView =
    superAdmin ||
    hasPermission(user, 'leads') ||
    hasPermission(user, 'opportunities');

  const [stats, setStats] = useState<DashboardStats>(DEFAULT_STATS);
  const [reports, setReports] = useState<DashboardReports | null>(null);
  const [governance, setGovernance] = useState<GovernanceSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const hasLoadedOnceRef = useRef<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentDateString = useMemo(() => {
    try {
      return new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  }, []);

  const fetchDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) {
        setRefreshing(true);
      } else if (!hasLoadedOnceRef.current) {
        setLoading(true);
      }
      setErrorMessage(null);

      try {
        const requests: [
          Promise<any>,
          Promise<any>,
          Promise<any> | null,
        ] = [
          apiClient.get(ADMIN_ENDPOINTS.DASHBOARD.STATS),
          apiClient.get(ADMIN_ENDPOINTS.DASHBOARD.REPORTS),
          superAdmin
            ? apiClient.get(ADMIN_ENDPOINTS.AUTH.GOVERNANCE_TRACKING)
            : null,
        ];

        const [statsRes, reportsRes, govRes] = await Promise.allSettled([
          requests[0],
          requests[1],
          requests[2] ?? Promise.resolve(null),
        ]);

        let anySuccess = false;
        let firstError: any = null;

        if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
          setStats(parseStatsResponse(statsRes.value.data));
          anySuccess = true;
        } else if (statsRes.status === 'rejected') {
          firstError = firstError ?? statsRes.reason;
        }

        if (reportsRes.status === 'fulfilled' && reportsRes.value?.data) {
          setReports(parseReportsResponse(reportsRes.value.data));
          anySuccess = true;
        } else if (reportsRes.status === 'rejected') {
          firstError = firstError ?? reportsRes.reason;
        }

        if (
          superAdmin &&
          govRes.status === 'fulfilled' &&
          govRes.value &&
          govRes.value.data
        ) {
          setGovernance(parseGovernanceResponse(govRes.value.data));
          anySuccess = true;
        }

        if (anySuccess) {
          hasLoadedOnceRef.current = true;
          setHasLoadedOnce(true);
          if (statsRes.status === 'rejected' || reportsRes.status === 'rejected') {
            setErrorMessage('Some dashboard sections could not be refreshed.');
          }
        } else {
          setErrorMessage(extractErrorMessage(firstError));
        }
      } catch (err) {
        setErrorMessage(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [superAdmin],
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  // Derived KPI metrics
  const openOpportunitiesTotal = useMemo(() => {
    return stats.opportunityBreakdown
      .filter((slice) => slice.name.toLowerCase() !== 'all')
      .reduce((sum, slice) => sum + slice.value, 0);
  }, [stats.opportunityBreakdown]);

  const oppSliceValue = useCallback(
    (sliceName: string) => {
      const found = stats.opportunityBreakdown.find(
        (s) => s.name.toLowerCase() === sliceName.toLowerCase(),
      );
      return found?.value ?? 0;
    },
    [stats.opportunityBreakdown],
  );

  const callbacksRow = useMemo(
    () =>
      stats.callPerformance.find(
        (r) => String(r?.category || '').toLowerCase() === 'callbacks',
      ),
    [stats.callPerformance],
  );

  const totalCallbacks = toNum(callbacksRow?.inbound);
  const connectedCallbacks = toNum(callbacksRow?.connected);
  const pendingCallbacks =
    callbacksRow?.missed !== undefined
      ? toNum(callbacksRow.missed)
      : Math.max(0, totalCallbacks - connectedCallbacks);

  const siteVisitsCount =
    reports?.todayFocus?.site_visits ??
    stats.leadsByStage.site_visit ??
    toNum(callbacksRow?.siteVisit);

  const quickActions: QuickActionItem[] = useMemo(() => {
    const list: QuickActionItem[] = [
      {
        key: 'leads',
        title: 'Leads',
        subtitle: `${stats.totalLeads} total`,
        iconBg: '#FEF2F2',
        icon: <LeadsTabIcon size={20} color={colors.primary} />,
        visible: canAccessNavItem(user, 'LEADS'),
        onPress: () => navigation.navigate('LeadsTab'),
      },
      {
        key: 'opportunities',
        title: 'Opportunities',
        subtitle: `${openOpportunitiesTotal} open`,
        iconBg: '#EEF2FF',
        icon: <PipelineTabIcon size={20} color="#4F46E5" />,
        visible: canAccessNavItem(user, 'OPPORTUNITIES'),
        onPress: () => navigation.navigate('OpportunitiesTab'),
      },
      {
        key: 'properties',
        title: 'Properties',
        subtitle: `${stats.propertySummary.live} live`,
        iconBg: '#F0FDF4',
        icon: <PropertiesTabIcon size={20} color={colors.success} />,
        visible: canAccessNavItem(user, 'PROPERTY'),
        onPress: () => navigation.navigate('PropertiesTab'),
      },
      {
        key: 'website_forms',
        title: 'Website Forms',
        subtitle: `${pendingCallbacks} pending`,
        iconBg: '#FEF2F2',
        icon: <InboxIcon size={20} color={colors.primary} />,
        visible: canAccessNavItem(user, 'WEBSITE_FORMS'),
        onPress: () => navigation.navigate('WebsiteForms'),
      },
      {
        key: 'site_visits',
        title: 'Site Visits',
        subtitle: `${siteVisitsCount} scheduled`,
        iconBg: '#EFF6FF',
        icon: <MapPinIcon size={20} color="#2563EB" />,
        visible:
          superAdmin ||
          canAccessNavItem(user, 'LEADS') ||
          canAccessNavItem(user, 'OPPORTUNITIES'),
        onPress: () => navigation.navigate('SiteVisits'),
      },
      {
        key: 'whatsapp_inbox',
        title: 'WhatsApp Inbox',
        subtitle: 'Team chats',
        iconBg: '#F0FDF4',
        icon: <MessageSquareIcon size={20} color={colors.success} />,
        visible: canAccessNavItem(user, 'WHATSAPP_INBOX'),
        onPress: () => navigation.navigate('WhatsAppInbox'),
      },
      {
        key: 'verification_queue',
        title: 'Verification Queue',
        subtitle: `${stats.verificationPendingCount} pending`,
        iconBg: '#FFFBEB',
        icon: <ShieldCheckIcon size={20} color="#D97706" />,
        visible:
          canAccessNavItem(user, 'PROPERTY') &&
          (superAdmin || hasPermission(user, 'properties', 'verify')),
        onPress: () => navigation.navigate('PropertyVerification'),
      },
    ];
    return list.filter((item) => item.visible);
  }, [
    user,
    superAdmin,
    navigation,
    stats.totalLeads,
    stats.propertySummary.live,
    stats.verificationPendingCount,
    openOpportunitiesTotal,
    pendingCallbacks,
    siteVisitsCount,
  ]);

  const greetingText = useMemo(() => getTimeGreeting(), []);
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Admin';

  const renderSkeleton = () => (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.kpiGrid}>
        {[0, 1, 2, 3].map((idx) => (
          <View key={idx} style={styles.skeletonKpiCard}>
            <View style={styles.skeletonLineSm} />
            <View style={styles.skeletonLineLg} />
            <View style={styles.skeletonLineMd} />
          </View>
        ))}
      </View>
      <View style={styles.skeletonSection}>
        <View style={styles.skeletonLineSm} />
        <View style={styles.skeletonBlock} />
      </View>
      <View style={styles.skeletonSection}>
        <View style={styles.skeletonLineSm} />
        <View style={styles.skeletonBlock} />
      </View>
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      {/* Executive Top Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBrandRow}>
          <View style={styles.topLeftBrand}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={openDrawer}
              style={styles.menuBtn}
              accessibilityRole="button"
              accessibilityLabel="Open navigation menu"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MenuIcon size={22} color={colors.textPrimary} />
            </TouchableOpacity>
            <LogoBrand size="sm" logoWidth={112} logoHeight={32} />
          </View>

          <View style={styles.topRightActions}>
            <StatusBadge
              label={formatRoleLabel(user?.role)}
              tone={superAdmin ? 'primary' : 'info'}
              size="sm"
            />
            <NotificationBellButton
              style={styles.bellBtn}
              badgeBorderColor={colors.card}
            />
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => fetchDashboard(true)}
              disabled={refreshing || loading}
              style={styles.refreshBtn}
              accessibilityRole="button"
              accessibilityLabel="Refresh dashboard"
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <RotateCcwIcon size={17} color={colors.primary} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.greetingRow}>
          <View style={styles.greetingTextWrap}>
            <Text style={styles.greetingTitle} numberOfLines={1}>
              {greetingText}, {firstName}
            </Text>
            <Text style={styles.greetingMeta} numberOfLines={1}>
              {[currentDateString, user?.employee_id ? `ID: ${user.employee_id}` : null]
                .filter(Boolean)
                .join('  •  ')}
            </Text>
          </View>

          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.livePillText}>LIVE</Text>
          </View>
        </View>
      </View>

      {/* Main Content */}
      {loading && !hasLoadedOnce ? (
        renderSkeleton()
      ) : errorMessage && !hasLoadedOnce ? (
        <View style={styles.errorContainer}>
          <EmptyState
            title="Could Not Load Dashboard"
            description={errorMessage}
            icon={<AlertCircleIcon size={28} color={colors.primary} />}
            actionLabel="Retry"
            onAction={() => fetchDashboard(false)}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchDashboard(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          {/* Partial-failure inline notice */}
          {errorMessage ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => fetchDashboard(true)}
              style={styles.partialBanner}
            >
              <AlertCircleIcon size={16} color="#B45309" />
              <Text style={styles.partialBannerText} numberOfLines={2}>
                {errorMessage} Tap to retry.
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* 1. 2x2 KPI Metric Grid */}
          <Text style={styles.sectionLabel}>EXECUTIVE SNAPSHOT</Text>
          <View style={styles.kpiGrid}>
            <StatCard
              label="Total Leads"
              value={stats.totalLeads}
              subtitle={`${stats.leadsByStage.new} new • ${stats.untouchedCount} untouched`}
              icon={<LeadsTabIcon size={18} color={colors.primary} />}
              accentColor={colors.primary}
              style={styles.kpiCard}
              onPress={
                canAccessNavItem(user, 'LEADS')
                  ? () => navigation.navigate('LeadsTab')
                  : undefined
              }
            />

            <StatCard
              label="Active Properties"
              value={stats.propertySummary.live}
              subtitle={`${stats.propertySummary.pending_verification} pending verify`}
              icon={<PropertiesTabIcon size={18} color={colors.success} />}
              accentColor={colors.success}
              style={styles.kpiCard}
              onPress={
                canAccessNavItem(user, 'PROPERTY')
                  ? () => navigation.navigate('PropertiesTab')
                  : undefined
              }
            />

            <StatCard
              label="Open Opportunities"
              value={openOpportunitiesTotal}
              subtitle={`${oppSliceValue('Qualified')} qualified • ${oppSliceValue('Missing')} missing`}
              icon={<PipelineTabIcon size={18} color="#4F46E5" />}
              accentColor="#4F46E5"
              style={styles.kpiCard}
              onPress={
                canAccessNavItem(user, 'OPPORTUNITIES')
                  ? () => navigation.navigate('OpportunitiesTab')
                  : undefined
              }
            />

            <StatCard
              label="Callbacks & Visits"
              value={pendingCallbacks + siteVisitsCount}
              subtitle={`${pendingCallbacks} pending CB • ${siteVisitsCount} visits`}
              icon={<MapPinIcon size={18} color={colors.gold} />}
              accentColor={colors.gold}
              style={styles.kpiCard}
              onPress={
                superAdmin ||
                canAccessNavItem(user, 'LEADS') ||
                canAccessNavItem(user, 'OPPORTUNITIES')
                  ? () => navigation.navigate('SiteVisits')
                  : canAccessNavItem(user, 'WEBSITE_FORMS')
                    ? () => navigation.navigate('WebsiteForms')
                    : undefined
              }
            />
          </View>

          {/* 2. Quick Actions Grid (Filtered by permissions) */}
          {quickActions.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>QUICK ACTIONS</Text>
                <Text style={styles.sectionHint}>
                  {quickActions.length} modules enabled
                </Text>
              </View>

              <View style={styles.quickGrid}>
                {quickActions.map((action) => (
                  <TouchableOpacity
                    key={action.key}
                    activeOpacity={0.78}
                    onPress={action.onPress}
                    style={styles.quickTile}
                    accessibilityRole="button"
                    accessibilityLabel={action.title}
                  >
                    <View
                      style={[
                        styles.quickIconBox,
                        { backgroundColor: action.iconBg },
                      ]}
                    >
                      {action.icon}
                    </View>
                    <View style={styles.quickTextCol}>
                      <Text style={styles.quickTitle} numberOfLines={1}>
                        {action.title}
                      </Text>
                      <Text style={styles.quickSubtitle} numberOfLines={1}>
                        {action.subtitle}
                      </Text>
                    </View>
                    <ChevronRightIcon size={15} color={colors.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          {/* 3. Today's Operations & Pipeline Summary */}
          {hasSalesView ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>TODAY&apos;S FOCUS</Text>
                <Text style={styles.sectionHint}>Live CRM SLA</Text>
              </View>

              <View style={styles.surfaceCard}>
                <View style={styles.focusGrid}>
                  <View style={[styles.focusTile, styles.focusTileNeutral]}>
                    <Text style={styles.focusTileLabel}>New Today</Text>
                    <Text style={styles.focusTileValue}>
                      {reports?.todayFocus?.new_today ?? stats.leadsByStage.new}
                    </Text>
                  </View>

                  <View style={[styles.focusTile, styles.focusTileDanger]}>
                    <Text style={[styles.focusTileLabel, { color: colors.primaryDark }]}>
                      Overdue Follow-ups
                    </Text>
                    <Text style={[styles.focusTileValue, { color: colors.primary }]}>
                      {reports?.todayFocus?.overdue_followups ?? 0}
                    </Text>
                  </View>

                  <View style={[styles.focusTile, styles.focusTileWarning]}>
                    <Text style={[styles.focusTileLabel, { color: '#B45309' }]}>
                      Untouched &gt; 3h
                    </Text>
                    <Text style={[styles.focusTileValue, { color: '#92400E' }]}>
                      {reports?.todayFocus?.untouched_over_3h ?? stats.untouchedCount}
                    </Text>
                  </View>

                  <View style={[styles.focusTile, styles.focusTileSuccess]}>
                    <Text style={[styles.focusTileLabel, { color: '#15803D' }]}>
                      Site Visits
                    </Text>
                    <Text style={[styles.focusTileValue, { color: '#166534' }]}>
                      {siteVisitsCount}
                    </Text>
                  </View>
                </View>

                <View style={styles.stageDivider} />

                <View style={styles.stageStrip}>
                  <View style={styles.stageChip}>
                    <Text style={styles.stageChipLabel}>In Progress</Text>
                    <Text style={styles.stageChipValue}>
                      {stats.leadsByStage.in_progress}
                    </Text>
                  </View>
                  <View style={styles.stageChip}>
                    <Text style={styles.stageChipLabel}>Qualified</Text>
                    <Text style={styles.stageChipValue}>
                      {stats.leadsByStage.qualified}
                    </Text>
                  </View>
                  <View style={styles.stageChip}>
                    <Text style={styles.stageChipLabel}>Converted</Text>
                    <Text style={[styles.stageChipValue, { color: colors.success }]}>
                      {stats.leadsByStage.converted}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          ) : (() => {
            const canAccessProperties = canAccessNavItem(user, 'PROPERTY');
            const canVerifyProperties = hasPermission(user, 'properties', 'verify');
            const canRecycleProperties = hasPermission(user, 'properties', 'recycle_bin');

            const inventoryTiles: Array<{
              key: string;
              label: string;
              value: number;
              tileStyle: any;
              labelColor?: string;
              valueColor?: string;
              onPress?: () => void;
            }> = [];

            if (canVerifyProperties) {
              inventoryTiles.push({
                key: 'pending_verify',
                label: 'Pending Verify',
                value: stats.verificationPendingCount,
                tileStyle: styles.focusTileWarning,
                labelColor: '#B45309',
                valueColor: '#92400E',
                onPress: () => navigation.navigate('PropertyVerification'),
              });
            }

            if (canAccessProperties) {
              inventoryTiles.push({
                key: 'live_listings',
                label: 'Live Listings',
                value: stats.propertySummary.live,
                tileStyle: styles.focusTileSuccess,
                labelColor: '#15803D',
                valueColor: '#166534',
                onPress: () => navigation.navigate('PropertiesTab'),
              });
            }

            if (canRecycleProperties) {
              inventoryTiles.push({
                key: 'recycle_bin',
                label: 'Recycle Bin',
                value: stats.recycleCount,
                tileStyle: styles.focusTileDanger,
                labelColor: colors.primaryDark,
                valueColor: colors.primary,
                onPress: () => navigation.navigate('RecycleBin'),
              });
            }

            if (canAccessProperties) {
              inventoryTiles.push({
                key: 'sold_inventory',
                label: 'Sold Inventory',
                value: stats.propertySummary.sold,
                tileStyle: styles.focusTileNeutral,
              });
            }

            if (inventoryTiles.length === 0) return null;

            return (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>INVENTORY &amp; VERIFICATION</Text>
                <View style={styles.surfaceCard}>
                  <View style={styles.focusGrid}>
                    {inventoryTiles.map((tile) =>
                      tile.onPress ? (
                        <TouchableOpacity
                          key={tile.key}
                          activeOpacity={0.8}
                          onPress={tile.onPress}
                          style={[styles.focusTile, tile.tileStyle]}
                        >
                          <Text
                            style={[
                              styles.focusTileLabel,
                              tile.labelColor ? { color: tile.labelColor } : null,
                            ]}
                          >
                            {tile.label}
                          </Text>
                          <Text
                            style={[
                              styles.focusTileValue,
                              tile.valueColor ? { color: tile.valueColor } : null,
                            ]}
                          >
                            {tile.value}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View key={tile.key} style={[styles.focusTile, tile.tileStyle]}>
                          <Text
                            style={[
                              styles.focusTileLabel,
                              tile.labelColor ? { color: tile.labelColor } : null,
                            ]}
                          >
                            {tile.label}
                          </Text>
                          <Text
                            style={[
                              styles.focusTileValue,
                              tile.valueColor ? { color: tile.valueColor } : null,
                            ]}
                          >
                            {tile.value}
                          </Text>
                        </View>
                      ),
                    )}
                  </View>
                </View>
              </View>
            );
          })()}

          {/* 4. Super Admin Governance & Compliance Summary */}
          {superAdmin && governance ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.govTitleRow}>
                  <ShieldCheckIcon size={16} color={colors.primary} />
                  <Text style={styles.sectionLabel}>GOVERNANCE &amp; COMPLIANCE</Text>
                </View>
                <StatusBadge label="SUPER ADMIN" tone="primary" size="sm" showDot={false} />
              </View>

              <View style={styles.govCard}>
                <View style={styles.govMetricRow}>
                  <View style={styles.govMetricItem}>
                    <Text style={styles.govMetricLabel}>First-Owner Locks</Text>
                    <Text style={styles.govMetricVal}>
                      {governance.firstRecordedLockedCount}
                    </Text>
                    <Text style={styles.govMetricSub}>
                      {governance.blockedOverwritesCount} overwrites blocked
                    </Text>
                  </View>

                  <View style={styles.govMetricDivider} />

                  <View style={styles.govMetricItem}>
                    <Text style={styles.govMetricLabel}>Registry Payouts</Text>
                    <Text style={styles.govMetricVal}>
                      {governance.settledPayouts} settled
                    </Text>
                    <Text style={styles.govMetricSub}>
                      {governance.pendingPayouts} pending • {governance.totalExports} exports
                    </Text>
                  </View>
                </View>

                <View style={styles.govFooterBar}>
                  <View style={styles.govFooterPill}>
                    <UsersIcon size={13} color={colors.accent} />
                    <Text style={styles.govFooterText}>
                      Staff: {stats.staffCount} • Teams: {stats.teamsCount}
                    </Text>
                  </View>
                  <Text style={styles.govFooterText}>
                    Unknown Src: {governance.unknownSourceCount} • Recoverable: {governance.recoverableItems}
                  </Text>
                </View>

                {governance.movements.length > 0 ? (
                  <View style={styles.govMovementsBox}>
                    <Text style={styles.govMovementsTitle}>Recent Movements</Text>
                    {governance.movements.map((mov) => (
                      <View key={String(mov.id)} style={styles.govMovementRow}>
                        <Text style={styles.govMovementLead} numberOfLines={1}>
                          {mov.lead_id || 'CRM'} • {mov.action_type || 'Update'}
                        </Text>
                        <Text style={styles.govMovementWho} numberOfLines={1}>
                          {mov.who || 'System'}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* 5. Recent CRM Activity Stream */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>RECENT ACTIVITY</Text>
              <Text style={styles.sectionHint}>Latest updates</Text>
            </View>

            <View style={styles.surfaceCard}>
              {stats.recentActivities.length === 0 ? (
                <View style={styles.emptyActivity}>
                  <ClockIcon size={20} color={colors.textMuted} />
                  <Text style={styles.emptyActivityText}>
                    No recent CRM activity recorded yet.
                  </Text>
                </View>
              ) : (
                stats.recentActivities.slice(0, 6).map((act, index, arr) => {
                  const canOpenLead =
                    Boolean(act.lead_id) && canAccessNavItem(user, 'LEADS');
                  const rowContent = (
                    <>
                      <View style={styles.activityTopRow}>
                        <StatusBadge
                          label={act.action_type || 'Update'}
                          size="sm"
                          showDot={false}
                        />
                        <Text style={styles.activityTime}>
                          {formatActivityTime(act.created_at)}
                        </Text>
                      </View>
                      <Text style={styles.activityTitle} numberOfLines={2}>
                        {act.lead_id ? `Lead ${act.lead_id}` : 'CRM Update'}
                        {act.outcome ? ` — ${act.outcome}` : ''}
                      </Text>
                      {act.note || act.performed_by ? (
                        <Text style={styles.activityMeta} numberOfLines={1}>
                          {[
                            act.performed_by ? `By ${act.performed_by}` : null,
                            act.note || null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </Text>
                      ) : null}
                    </>
                  );

                  if (canOpenLead && act.lead_id) {
                    return (
                      <TouchableOpacity
                        key={String(act.id)}
                        activeOpacity={0.75}
                        onPress={() =>
                          navigation.navigate('LeadDetail', {
                            leadId: act.lead_id as string,
                          })
                        }
                        style={[
                          styles.activityRow,
                          index < arr.length - 1 && styles.activityRowBorder,
                        ]}
                      >
                        {rowContent}
                      </TouchableOpacity>
                    );
                  }

                  return (
                    <View
                      key={String(act.id)}
                      style={[
                        styles.activityRow,
                        index < arr.length - 1 && styles.activityRowBorder,
                      ]}
                    >
                      {rowContent}
                    </View>
                  );
                })
              )}
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  topBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topLeftBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 12,
  },
  greetingTextWrap: {
    flex: 1,
  },
  greetingTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  greetingMeta: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 2,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9999,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  livePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
    letterSpacing: 0.6,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 28,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  partialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  partialBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
  },
  sectionBlock: {
    marginTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 2,
  },
  sectionHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 8,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  kpiCard: {
    width: '48.4%',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  quickTile: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 9,
    minHeight: 62,
  },
  quickIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTextCol: {
    flex: 1,
    gap: 1,
  },
  quickTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  quickSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  surfaceCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  focusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  focusTile: {
    width: '48.2%',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
  },
  focusTileNeutral: {
    backgroundColor: colors.background,
    borderColor: colors.border,
  },
  focusTileDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  focusTileWarning: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  focusTileSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  focusTileLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  focusTileValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 4,
  },
  stageDivider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: 12,
  },
  stageStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageChip: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  stageChipLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  stageChipValue: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  govTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  govCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  govMetricRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  govMetricItem: {
    flex: 1,
    paddingHorizontal: 4,
  },
  govMetricDivider: {
    width: 1,
    backgroundColor: colors.borderLight,
    marginHorizontal: 10,
  },
  govMetricLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  govMetricVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 3,
  },
  govMetricSub: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
    marginTop: 2,
  },
  govFooterBar: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  govFooterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  govFooterText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  govMovementsBox: {
    marginTop: 12,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 6,
  },
  govMovementsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  govMovementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  govMovementLead: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  govMovementWho: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  emptyActivity: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyActivityText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  activityRow: {
    paddingVertical: 10,
    gap: 4,
  },
  activityRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  activityTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  activityTime: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
  },
  activityMeta: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  skeletonKpiCard: {
    width: '48.4%',
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 96,
    justifyContent: 'space-between',
  },
  skeletonSection: {
    marginTop: 20,
    gap: 10,
  },
  skeletonBlock: {
    height: 120,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
    opacity: 0.55,
  },
  skeletonLineSm: {
    width: '45%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineMd: {
    width: '72%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineLg: {
    width: '55%',
    height: 22,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
});

export default DashboardScreen;
