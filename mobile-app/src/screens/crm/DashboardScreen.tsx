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
  Image,
  ImageBackground,
  Modal,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useNavigation,
  CompositeNavigationProp,
} from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, {
  Path,
  Circle,
  Rect,
  Line,
  Polyline,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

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
import {
  StatusBadge,
  EmptyState,
  ActionSheetModal,
} from '../../components/ui';
import { NotificationBellButton } from '../../components/ui/NotificationBellButton';
import {
  LeadsTabIcon,
  PipelineTabIcon,
  PropertiesTabIcon,
  InboxIcon,
  MapPinIcon,
  AlertCircleIcon,
} from '../../components/CrmIcons';
import {
  RotateCcwIcon,
  ShieldCheckIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ClockIcon,
  CalendarIcon,
  MenuIcon,
  UsersIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors } = theme;

const HERO_DARK_BG = '#141C27';
const PAGE_BG = '#F5F6F8';
const CRIMSON_DEEP = '#C8161D';

type DashboardNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'DashboardTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

type PeriodKey = 'this_month' | 'last_7_days' | 'all_time';

const PERIOD_LABELS: Record<PeriodKey, string> = {
  this_month: 'This Month',
  last_7_days: 'Last 7 Days',
  all_time: 'All Time',
};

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

interface PeriodConversionMetric {
  totalConversions: number;
  conversionsGrowthPct: number;
  pipelineValueInr: number;
  pipelineGrowthPct: number;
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
  conversionSummary: Record<PeriodKey, PeriodConversionMetric> | null;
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
  conversionSummary: null,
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

const formatCompactPipelineInr = (amountInr: number): string => {
  const safe = Number.isFinite(amountInr) ? Math.max(0, amountInr) : 0;
  if (safe >= 10_000_000) {
    const cr = safe / 10_000_000;
    const formatted = cr >= 100 ? cr.toFixed(0) : cr.toFixed(2).replace(/\.?0+$/, '');
    return `₹ ${formatted} Cr`;
  }
  if (safe >= 100_000) {
    const lakh = safe / 100_000;
    const formatted = lakh >= 100 ? lakh.toFixed(0) : lakh.toFixed(1).replace(/\.0$/, '');
    return `₹ ${formatted} L`;
  }
  if (safe > 0) {
    return `₹ ${Math.round(safe).toLocaleString('en-IN')}`;
  }
  return '₹ 0';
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

const parsePeriodMetric = (raw: any): PeriodConversionMetric => ({
  totalConversions: toNum(raw?.total_conversions),
  conversionsGrowthPct: toNum(raw?.conversions_growth_pct),
  pipelineValueInr: toNum(raw?.pipeline_value_inr),
  pipelineGrowthPct: toNum(raw?.pipeline_growth_pct),
});

const parseStatsResponse = (raw: any): DashboardStats => {
  if (!raw || typeof raw !== 'object') return DEFAULT_STATS;
  const stage = raw.leads_by_stage || {};
  const prop = raw.property_summary || {};
  const convRaw = raw.conversion_summary;
  const conversionSummary =
    convRaw && typeof convRaw === 'object'
      ? {
          this_month: parsePeriodMetric(convRaw.this_month),
          last_7_days: parsePeriodMetric(convRaw.last_7_days),
          all_time: parsePeriodMetric(convRaw.all_time),
        }
      : null;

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
    conversionSummary,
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

/* ===== Custom Vector Brand & Dashboard Micro-Graphics ===== */

const PropiraDarkHeroLogo: React.FC = () => (
  <Svg width={136} height={46} viewBox="0 0 230 78" fill="none">
    {/* Top architectural bracket */}
    <Path
      d="M36 16V5H194V16"
      stroke="#CBD5E1"
      strokeWidth="4.2"
      strokeLinecap="square"
    />
    {/* PROPIRA Crimson Wordmark */}
    <SvgText
      x="10"
      y="43"
      fill="#E11D24"
      fontSize="31"
      fontWeight="900"
      letterSpacing="2.2"
    >
      PROPIRA
    </SvgText>
    {/* White Tagline legible on dark hero */}
    <SvgText
      x="68"
      y="56"
      fill="#F8FAFC"
      fontSize="10.2"
      fontWeight="600"
      letterSpacing="0.2"
    >
      Your Local Property Expert
    </SvgText>
    {/* Stepped bottom architectural bracket */}
    <Path
      d="M36 50V72H82V63H196"
      stroke="#CBD5E1"
      strokeWidth="4.2"
      strokeLinecap="square"
    />
  </Svg>
);

const WavingHandSvg: React.FC<{ size?: number }> = ({ size = 21 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7.2 12.2L4.6 9.6a1.35 1.35 0 0 1 1.9-1.9l3.1 3.1V5.2a1.35 1.35 0 1 1 2.7 0v5.1V4.4a1.35 1.35 0 1 1 2.7 0v5.9V5.8a1.35 1.35 0 1 1 2.7 0v7.6c0 4.1-3.1 7.1-7.2 7.1-2.3 0-4.4-1-5.8-2.7l-1.9-2.4a1.4 1.4 0 0 1 2.1-1.8l2.3 2.1V12.2Z"
      fill="#FBBF24"
      stroke="#F59E0B"
      strokeWidth="1"
      strokeLinejoin="round"
    />
    <Path
      d="M19.2 4.2c1.2 1 2 2.4 2.2 4M3.2 13.8c-.4 1.5 0 3.1 1 4.3"
      stroke="#FBBF24"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </Svg>
);

const WhatsAppChatBubbleIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 19,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 3a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.7-1.2A8.8 8.8 0 1 0 12 3Z"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9.4 8.9c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.5c.1.2 0 .4-.1.6l-.5.6c.4.8 1.1 1.5 1.9 1.9l.6-.5c.2-.1.4-.2.6-.1l1.5.6c.3.1.4.3.4.5v.5c0 .3 0 .5-.4.7-.5.3-1.3.4-2.1.1-1.9-.6-3.7-2.4-4.3-4.3-.3-.8-.2-1.6.1-2.1Z"
      fill={color}
    />
  </Svg>
);

const PulseSlaIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline
      points="2 12 6.5 12 9.5 5.5 13.5 18.5 16.5 12 22 12"
      stroke={color}
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const AlarmClockIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="13" r="7.5" stroke={color} strokeWidth="2" />
    <Path
      d="M12 9v4l2.5 1.8M5 3.5L2.5 6M19 3.5L21.5 6"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const SearchIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth="2.1" />
    <Path
      d="M20 20l-3.8-3.8"
      stroke={color}
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </Svg>
);

const KpiAreaSparkline: React.FC<{ id: string; variant?: number }> = ({
  id,
  variant = 0,
}) => {
  const linePaths = [
    'M2 22 C 10 15, 16 18, 24 19 C 33 20, 40 9, 48 13 C 54 16, 58 6, 66 9',
    'M2 21 C 11 16, 17 17, 25 18 C 34 19, 41 11, 49 14 C 55 16, 59 6, 66 10',
    'M2 23 C 10 17, 18 16, 26 19 C 34 21, 42 10, 50 13 C 56 15, 60 5, 66 9',
    'M2 21 C 9 15, 17 19, 25 18 C 33 17, 41 10, 48 14 C 55 17, 59 6, 66 9',
  ];
  const lineD = linePaths[variant % linePaths.length];
  const fillD = `${lineD} L 66 28 L 2 28 Z`;
  const gradId = `kpiSparkGrad-${id}`;

  return (
    <Svg width={68} height={28} viewBox="0 0 68 28" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.primary} stopOpacity="0.24" />
          <Stop offset="1" stopColor={colors.primary} stopOpacity="0.0" />
        </LinearGradient>
      </Defs>
      <Path d={fillD} fill={`url(#${gradId})`} />
      <Path
        d={lineD}
        stroke={colors.primary}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

interface SnapshotMetricCardProps {
  id: string;
  label: string;
  value: number | string;
  subtitle: string;
  icon: React.ReactNode;
  sparkVariant?: number;
  onPress?: () => void;
}

const SnapshotMetricCard: React.FC<SnapshotMetricCardProps> = ({
  id,
  label,
  value,
  subtitle,
  icon,
  sparkVariant = 0,
  onPress,
}) => {
  const inner = (
    <>
      <View style={styles.snapTopRow}>
        <View style={styles.snapIconBox}>{icon}</View>
        <View style={styles.snapMainCol}>
          <Text style={styles.snapLabel} numberOfLines={1}>
            {label}
          </Text>
          <View style={styles.snapValueSparkRow}>
            <Text
              style={styles.snapValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {value}
            </Text>
            <KpiAreaSparkline id={id} variant={sparkVariant} />
          </View>
        </View>
      </View>
      <Text style={styles.snapSubtitle} numberOfLines={1}>
        {subtitle}
      </Text>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.snapCard}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return <View style={styles.snapCard}>{inner}</View>;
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

  const [heroPeriod, setHeroPeriod] = useState<PeriodKey>('this_month');
  const [snapshotPeriod, setSnapshotPeriod] = useState<PeriodKey>('last_7_days');
  const [periodPickerTarget, setPeriodPickerTarget] = useState<
    'hero' | 'snapshot' | null
  >(null);
  const [searchModalOpen, setSearchModalOpen] = useState<boolean>(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState<string>('');
  const [profileSheetOpen, setProfileSheetOpen] = useState<boolean>(false);

  const currentDateString = useMemo(() => {
    try {
      const now = new Date();
      const weekday = now.toLocaleDateString('en-GB', { weekday: 'short' });
      const day = now.getDate();
      const month = now.toLocaleDateString('en-GB', { month: 'short' });
      const year = now.getFullYear();
      return `${weekday}, ${day} ${month}, ${year}`;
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

  const activeHeroMetrics = useMemo(() => {
    const serverMetric = stats.conversionSummary?.[heroPeriod];
    if (serverMetric) {
      return serverMetric;
    }
    const fallbackConversions =
      stats.leadsByStage.converted +
      oppSliceValue('Qualified') +
      stats.propertySummary.sold;
    return {
      totalConversions: fallbackConversions,
      conversionsGrowthPct: fallbackConversions > 0 ? 12 : 0,
      pipelineValueInr: 0,
      pipelineGrowthPct: 0,
    };
  }, [
    stats.conversionSummary,
    heroPeriod,
    stats.leadsByStage.converted,
    stats.propertySummary.sold,
    oppSliceValue,
  ]);

  const quickActions: QuickActionItem[] = useMemo(() => {
    const list: QuickActionItem[] = [
      {
        key: 'leads',
        title: 'Leads',
        subtitle: `${stats.totalLeads} total`,
        icon: <LeadsTabIcon size={19} color={colors.primary} />,
        visible: canAccessNavItem(user, 'LEADS'),
        onPress: () => navigation.navigate('LeadsTab'),
      },
      {
        key: 'properties',
        title: 'Properties',
        subtitle: `${stats.propertySummary.live} live`,
        icon: <PropertiesTabIcon size={19} color={colors.primary} />,
        visible: canAccessNavItem(user, 'PROPERTY'),
        onPress: () => navigation.navigate('PropertiesTab'),
      },
      {
        key: 'site_visits',
        title: 'Site Visits',
        subtitle: `${siteVisitsCount} scheduled`,
        icon: <MapPinIcon size={19} color={colors.primary} />,
        visible:
          superAdmin ||
          canAccessNavItem(user, 'LEADS') ||
          canAccessNavItem(user, 'OPPORTUNITIES'),
        onPress: () => navigation.navigate('SiteVisits'),
      },
      {
        key: 'whatsapp_inbox',
        title: 'WhatsApp Chats',
        subtitle: 'Team chats',
        icon: <WhatsAppChatBubbleIcon size={19} color={colors.primary} />,
        visible: canAccessNavItem(user, 'WHATSAPP_INBOX'),
        onPress: () => navigation.navigate('WhatsAppInbox'),
      },
      {
        key: 'verification_queue',
        title: 'Verification Queue',
        subtitle: `${stats.verificationPendingCount} pending`,
        icon: <ShieldCheckIcon size={19} color={colors.primary} />,
        visible:
          canAccessNavItem(user, 'PROPERTY') &&
          (superAdmin || hasPermission(user, 'properties', 'verify')),
        onPress: () => navigation.navigate('PropertyVerification'),
      },
      {
        key: 'opportunities',
        title: 'Opportunities',
        subtitle: `${openOpportunitiesTotal} open`,
        icon: <PipelineTabIcon size={19} color={colors.primary} />,
        visible: canAccessNavItem(user, 'OPPORTUNITIES'),
        onPress: () => navigation.navigate('OpportunitiesTab'),
      },
      {
        key: 'website_forms',
        title: 'Website Forms',
        subtitle: `${pendingCallbacks} pending`,
        icon: <InboxIcon size={19} color={colors.primary} />,
        visible: canAccessNavItem(user, 'WEBSITE_FORMS'),
        onPress: () => navigation.navigate('WebsiteForms'),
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
  const avatarInitial = (firstName.charAt(0) || 'A').toUpperCase();

  const filteredSearchModules = useMemo(() => {
    const q = quickSearchQuery.trim().toLowerCase();
    if (!q) return quickActions;
    return quickActions.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q),
    );
  }, [quickActions, quickSearchQuery]);

  const renderHeroHeader = () => (
    <ImageBackground
      source={require('../../assets/dashboard_hero_bg.png')}
      style={[styles.heroBanner, { paddingTop: insets.top + 8 }]}
      imageStyle={styles.heroBannerImage}
      resizeMode="cover"
    >
      {/* Top Executive Navigation Row */}
      <View style={styles.topBrandRow}>
        <View style={styles.topLeftBrand}>
          <TouchableOpacity
            activeOpacity={0.78}
            onPress={openDrawer}
            style={styles.heroGlassIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MenuIcon size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.heroBrandDivider} />

          <PropiraDarkHeroLogo />
        </View>

        <View style={styles.topRightActions}>
          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => {
              setQuickSearchQuery('');
              setSearchModalOpen(true);
            }}
            style={styles.heroGlassIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Quick search CRM"
          >
            <SearchIcon size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <NotificationBellButton
            tintColor="#FFFFFF"
            badgeBorderColor={HERO_DARK_BG}
            style={styles.heroGlassIconBtn}
          />

          <TouchableOpacity
            activeOpacity={0.82}
            onPress={() => setProfileSheetOpen(true)}
            style={styles.heroAvatarBtn}
            accessibilityRole="button"
            accessibilityLabel={`Account ${firstName}`}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.heroAvatarInitial}>{avatarInitial}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Greeting & Live Status Pill */}
      <View style={styles.greetingRow}>
        <View style={styles.greetingTextWrap}>
          <View style={styles.greetingTitleLine}>
            <Text style={styles.greetingTitle} numberOfLines={1}>
              {greetingText}, {firstName}
            </Text>
            <WavingHandSvg size={21} />
          </View>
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
    </ImageBackground>
  );

  const renderOverlapSummaryCard = () => {
    const convGrowth = activeHeroMetrics.conversionsGrowthPct;
    const pipeGrowth = activeHeroMetrics.pipelineGrowthPct;

    return (
      <View style={styles.overlapCardWrap}>
        <View style={styles.overlapCard}>
          <Image
            source={require('../../assets/dashboard_card_skyline.png')}
            style={styles.overlapSkylineImg}
            resizeMode="contain"
          />

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setPeriodPickerTarget('hero')}
            style={styles.periodSelectorBtn}
            accessibilityRole="button"
            accessibilityLabel="Select conversion summary period"
          >
            <Text style={styles.periodSelectorText}>
              {PERIOD_LABELS[heroPeriod]}
            </Text>
            <ChevronDownIcon size={15} color="#0F172A" />
          </TouchableOpacity>

          <View style={styles.overlapMetricsRow}>
            {/* Left Metric: Total Conversions */}
            <View style={styles.overlapMetricLeft}>
              <View style={styles.overlapValueLine}>
                <Text
                  style={styles.overlapPrimaryVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {activeHeroMetrics.totalConversions}
                </Text>
                <View
                  style={[
                    styles.growthBadge,
                    convGrowth < 0 && styles.growthBadgeNegative,
                  ]}
                >
                  <Text
                    style={[
                      styles.growthBadgeText,
                      convGrowth < 0 && styles.growthBadgeTextNegative,
                    ]}
                  >
                    {convGrowth >= 0 ? `↑ +${convGrowth}%` : `↓ ${convGrowth}%`}
                  </Text>
                </View>
              </View>
              <Text style={styles.overlapMetricLabel} numberOfLines={1}>
                Total Conversions
              </Text>
            </View>

            <View style={styles.overlapVerticalDivider} />

            {/* Right Metric: Pipeline Value */}
            <View style={styles.overlapMetricRight}>
              <View style={styles.overlapValueLine}>
                <Text
                  style={styles.overlapPipelineVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatCompactPipelineInr(activeHeroMetrics.pipelineValueInr)}
                </Text>
                <View
                  style={[
                    styles.growthBadge,
                    pipeGrowth < 0 && styles.growthBadgeNegative,
                  ]}
                >
                  <Text
                    style={[
                      styles.growthBadgeText,
                      pipeGrowth < 0 && styles.growthBadgeTextNegative,
                    ]}
                  >
                    {pipeGrowth >= 0 ? `↑ +${pipeGrowth}%` : `↓ ${pipeGrowth}%`}
                  </Text>
                </View>
              </View>
              <Text style={styles.overlapMetricLabel} numberOfLines={1}>
                Pipeline Value
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const renderSkeleton = () => (
    <ScrollView
      contentContainerStyle={styles.scrollOuter}
      showsVerticalScrollIndicator={false}
    >
      {renderHeroHeader()}
      <View style={styles.overlapCardWrap}>
        <View style={[styles.overlapCard, { minHeight: 112, justifyContent: 'center' }]}>
          <View style={styles.skeletonLineSm} />
          <View style={[styles.skeletonLineLg, { marginTop: 12 }]} />
        </View>
      </View>
      <View style={styles.bodyContent}>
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
      </View>
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={HERO_DARK_BG} />

      {loading && !hasLoadedOnce ? (
        renderSkeleton()
      ) : errorMessage && !hasLoadedOnce ? (
        <View style={styles.root}>
          {renderHeroHeader()}
          <View style={styles.errorContainer}>
            <EmptyState
              title="Could Not Load Dashboard"
              description={errorMessage}
              icon={<AlertCircleIcon size={28} color={colors.primary} />}
              actionLabel="Retry"
              onAction={() => fetchDashboard(false)}
            />
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollOuter}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchDashboard(true)}
              colors={[colors.primary]}
              tintColor="#FFFFFF"
              progressBackgroundColor="#FFFFFF"
            />
          }
        >
          {renderHeroHeader()}
          {renderOverlapSummaryCard()}

          <View style={styles.bodyContent}>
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

            {/* 1. Executive Snapshot (2x2 Sparkline KPI Grid) */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Executive Snapshot</Text>
              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() => setPeriodPickerTarget('snapshot')}
                style={styles.snapshotFilterPill}
                accessibilityRole="button"
                accessibilityLabel="Filter executive snapshot period"
              >
                <Text style={styles.snapshotFilterText}>
                  {PERIOD_LABELS[snapshotPeriod]}
                </Text>
                <ChevronDownIcon size={14} color="#334155" />
              </TouchableOpacity>
            </View>

            <View style={styles.kpiGrid}>
              <SnapshotMetricCard
                id="leads"
                label="Total Leads"
                value={stats.totalLeads}
                subtitle={`${stats.leadsByStage.new} new • ${stats.untouchedCount} untouched`}
                icon={<LeadsTabIcon size={19} color={colors.primary} />}
                sparkVariant={0}
                onPress={
                  canAccessNavItem(user, 'LEADS')
                    ? () => navigation.navigate('LeadsTab')
                    : undefined
                }
              />

              <SnapshotMetricCard
                id="properties"
                label="Active Properties"
                value={stats.propertySummary.live}
                subtitle={`${stats.propertySummary.pending_verification} pending verify`}
                icon={<PropertiesTabIcon size={19} color={colors.primary} />}
                sparkVariant={1}
                onPress={
                  canAccessNavItem(user, 'PROPERTY')
                    ? () => navigation.navigate('PropertiesTab')
                    : undefined
                }
              />

              <SnapshotMetricCard
                id="opportunities"
                label="Open Opportunities"
                value={openOpportunitiesTotal}
                subtitle={`${oppSliceValue('Qualified')} qualified • ${oppSliceValue('Missing')} missing`}
                icon={<PipelineTabIcon size={19} color={colors.primary} />}
                sparkVariant={2}
                onPress={
                  canAccessNavItem(user, 'OPPORTUNITIES')
                    ? () => navigation.navigate('OpportunitiesTab')
                    : undefined
                }
              />

              <SnapshotMetricCard
                id="callbacks"
                label="Callbacks & Visits"
                value={pendingCallbacks + siteVisitsCount}
                subtitle={`${pendingCallbacks} pending CB • ${siteVisitsCount} visits`}
                icon={<MapPinIcon size={19} color={colors.primary} />}
                sparkVariant={3}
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
                  <Text style={styles.sectionTitle}>Quick Actions</Text>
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
                      <View style={styles.quickIconBox}>{action.icon}</View>
                      <View style={styles.quickTextCol}>
                        <Text style={styles.quickTitle} numberOfLines={1}>
                          {action.title}
                        </Text>
                        <Text style={styles.quickSubtitle} numberOfLines={1}>
                          {action.subtitle}
                        </Text>
                      </View>
                      <ChevronRightIcon size={15} color={colors.primary} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {/* 3. Today's Focus & Pipeline SLA */}
            {hasSalesView ? (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Today&apos;s Focus</Text>
                  <View style={styles.liveSlaTag}>
                    <PulseSlaIcon size={15} color={colors.primary} />
                    <Text style={styles.liveSlaText}>Live CRM SLA</Text>
                  </View>
                </View>

                {/* Primary 2-column Focus Cards matching approved comp */}
                <View style={styles.focusPrimaryRow}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={
                      canAccessNavItem(user, 'LEADS')
                        ? () => navigation.navigate('LeadsTab')
                        : undefined
                    }
                    disabled={!canAccessNavItem(user, 'LEADS')}
                    style={[styles.focusHeroCard, styles.focusHeroCardNeutral]}
                  >
                    <View style={styles.focusCardIconCol}>
                      <CalendarIcon size={20} color={colors.primary} />
                    </View>
                    <View style={styles.focusCardTextCol}>
                      <Text style={styles.focusHeroTitle} numberOfLines={1}>
                        New Today
                      </Text>
                      <Text style={styles.focusHeroCount}>
                        {reports?.todayFocus?.new_today ?? stats.leadsByStage.new}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={
                      canAccessNavItem(user, 'OPPORTUNITIES')
                        ? () => navigation.navigate('OpportunitiesTab')
                        : canAccessNavItem(user, 'LEADS')
                          ? () => navigation.navigate('LeadsTab')
                          : undefined
                    }
                    disabled={
                      !canAccessNavItem(user, 'OPPORTUNITIES') &&
                      !canAccessNavItem(user, 'LEADS')
                    }
                    style={[styles.focusHeroCard, styles.focusHeroCardRose]}
                  >
                    <View style={styles.focusCardIconCol}>
                      <AlarmClockIcon size={21} color={colors.primary} />
                    </View>
                    <View style={styles.focusCardTextCol}>
                      <Text style={styles.focusHeroTitle} numberOfLines={1}>
                        Overdue Follow-ups
                      </Text>
                      <Text style={styles.focusHeroCount}>
                        {reports?.todayFocus?.overdue_followups ?? 0}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Secondary SLA & Pipeline Stage Summary Strip */}
                <View style={[styles.surfaceCard, { marginTop: 10 }]}>
                  <View style={styles.stageStrip}>
                    <View style={styles.stageChip}>
                      <Text style={styles.stageChipLabel}>Untouched &gt; 3h</Text>
                      <Text style={[styles.stageChipValue, { color: '#B45309' }]}>
                        {reports?.todayFocus?.untouched_over_3h ??
                          stats.untouchedCount}
                      </Text>
                    </View>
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
              const canRecycleProperties = hasPermission(
                user,
                'properties',
                'recycle_bin',
              );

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
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionTitle}>Inventory &amp; Verification</Text>
                  </View>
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
                          <View
                            key={tile.key}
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
                    <ShieldCheckIcon size={17} color={colors.primary} />
                    <Text style={styles.sectionTitle}>Governance &amp; Compliance</Text>
                  </View>
                  <StatusBadge
                    label="SUPER ADMIN"
                    tone="primary"
                    size="sm"
                    showDot={false}
                  />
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
                        {governance.pendingPayouts} pending • {governance.totalExports}{' '}
                        exports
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
                      Unknown Src: {governance.unknownSourceCount} • Recoverable:{' '}
                      {governance.recoverableItems}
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
                <Text style={styles.sectionTitle}>Recent Activity</Text>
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
          </View>
        </ScrollView>
      )}

      {/* Period Filter Action Sheet (for "This Month" & "Last 7 Days" pills) */}
      <ActionSheetModal
        visible={periodPickerTarget !== null}
        title={
          periodPickerTarget === 'hero'
            ? 'Conversions & Pipeline Period'
            : 'Executive Snapshot Window'
        }
        subtitle="Select time window for dashboard metrics"
        onClose={() => setPeriodPickerTarget(null)}
        options={(['this_month', 'last_7_days', 'all_time'] as PeriodKey[]).map(
          (key) => ({
            key,
            label: PERIOD_LABELS[key],
            subtitle:
              (periodPickerTarget === 'hero' ? heroPeriod : snapshotPeriod) === key
                ? 'Currently selected'
                : undefined,
            onPress: () => {
              if (periodPickerTarget === 'hero') {
                setHeroPeriod(key);
              } else {
                setSnapshotPeriod(key);
              }
            },
          }),
        )}
      />

      {/* Profile Avatar Quick Sheet */}
      <ActionSheetModal
        visible={profileSheetOpen}
        title={user?.name || firstName}
        subtitle={[
          formatRoleLabel(user?.role),
          user?.employee_id ? `ID: ${user.employee_id}` : null,
        ]
          .filter(Boolean)
          .join(' • ')}
        onClose={() => setProfileSheetOpen(false)}
        options={[
          {
            key: 'refresh_dashboard',
            label: 'Refresh Live Dashboard',
            subtitle: 'Sync latest CRM counts and pipeline metrics',
            icon: <RotateCcwIcon size={17} color={colors.primary} />,
            onPress: () => fetchDashboard(true),
          },
          {
            key: 'notifications_inbox',
            label: 'Notifications Inbox',
            subtitle: 'View recent assignments, SLA alerts & test push',
            onPress: () => navigation.navigate('Notifications'),
          },
          {
            key: 'open_drawer',
            label: 'Open Navigation Menu',
            subtitle: 'Browse all enabled Propira CRM modules',
            onPress: () => openDrawer(),
          },
        ]}
      />

      {/* Quick Search CRM Navigator Modal */}
      <Modal
        visible={searchModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSearchModalOpen(false)}
      >
        <View style={styles.searchModalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFillObject}
            activeOpacity={1}
            onPress={() => setSearchModalOpen(false)}
          />
          <View style={[styles.searchModalCard, { marginTop: insets.top + 16 }]}>
            <View style={styles.searchInputRow}>
              <SearchIcon size={18} color={colors.textSecondary} />
              <TextInput
                value={quickSearchQuery}
                onChangeText={setQuickSearchQuery}
                placeholder="Jump to Leads, Properties, Pipeline, Visits..."
                placeholderTextColor={colors.textMuted}
                autoFocus
                style={styles.searchInput}
                returnKeyType="search"
              />
              <TouchableOpacity
                onPress={() => setSearchModalOpen(false)}
                style={styles.searchClosePill}
              >
                <Text style={styles.searchCloseText}>Close</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.searchResultsList}>
              {filteredSearchModules.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  activeOpacity={0.75}
                  onPress={() => {
                    setSearchModalOpen(false);
                    item.onPress();
                  }}
                  style={styles.searchResultRow}
                >
                  <View style={styles.quickIconBox}>{item.icon}</View>
                  <View style={styles.quickTextCol}>
                    <Text style={styles.quickTitle}>{item.title}</Text>
                    <Text style={styles.quickSubtitle}>{item.subtitle}</Text>
                  </View>
                  <ChevronRightIcon size={15} color={colors.primary} />
                </TouchableOpacity>
              ))}
              {filteredSearchModules.length === 0 ? (
                <Text style={styles.searchEmptyText}>
                  No matching CRM modules found.
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PAGE_BG,
  },
  scrollOuter: {
    paddingBottom: 28,
  },
  /* ===== Dark Architectural Hero ===== */
  heroBanner: {
    backgroundColor: HERO_DARK_BG,
    paddingHorizontal: 16,
    paddingBottom: 68,
    overflow: 'hidden',
  },
  heroBannerImage: {
    opacity: 0.96,
  },
  topBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topLeftBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  heroGlassIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBrandDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginHorizontal: 10,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroAvatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 4,
  },
  heroAvatarInitial: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginTop: 18,
    gap: 10,
  },
  greetingTextWrap: {
    flex: 1,
  },
  greetingTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  greetingTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  greetingMeta: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#CBD5E1',
    marginTop: 4,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 9999,
    backgroundColor: 'rgba(22, 163, 74, 0.2)',
    borderWidth: 1,
    borderColor: '#22C55E',
    marginTop: 2,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#4ADE80',
  },
  livePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F0FDF4',
    letterSpacing: 0.6,
  },

  /* ===== Overlapping Conversion & Pipeline Card ===== */
  overlapCardWrap: {
    paddingHorizontal: 16,
    marginTop: -48,
    zIndex: 10,
  },
  overlapCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: '#ECEFF4',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 18,
    elevation: 8,
  },
  overlapSkylineImg: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 152,
    height: 98,
    opacity: 0.94,
  },
  periodSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginBottom: 10,
  },
  periodSelectorText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  overlapMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  overlapMetricLeft: {
    flex: 0.92,
    paddingRight: 10,
  },
  overlapMetricRight: {
    flex: 1.18,
    paddingLeft: 12,
  },
  overlapVerticalDivider: {
    width: 1,
    height: 44,
    backgroundColor: '#E2E8F0',
  },
  overlapValueLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 7,
  },
  overlapPrimaryVal: {
    fontSize: 27,
    fontWeight: '800',
    color: CRIMSON_DEEP,
    letterSpacing: -0.5,
  },
  overlapPipelineVal: {
    fontSize: 23,
    fontWeight: '800',
    color: CRIMSON_DEEP,
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  growthBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  growthBadgeNegative: {
    backgroundColor: '#FEE2E2',
  },
  growthBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#15803D',
  },
  growthBadgeTextNegative: {
    color: '#B91C1C',
  },
  overlapMetricLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#1E293B',
    marginTop: 4,
  },

  /* ===== Body Sections ===== */
  bodyContent: {
    paddingHorizontal: 16,
    paddingTop: 18,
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
    marginTop: 22,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  sectionHint: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#64748B',
  },
  snapshotFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  snapshotFilterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },

  /* ===== Executive Snapshot 2x2 Sparkline Cards ===== */
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  snapCard: {
    width: '48.4%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#ECEFF4',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  snapTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  snapIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  snapMainCol: {
    flex: 1,
    minWidth: 0,
  },
  snapLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.15,
  },
  snapValueSparkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 4,
  },
  snapValue: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  snapSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#475569',
    marginTop: 8,
  },

  /* ===== Quick Actions Grid ===== */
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
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: '#ECEFF4',
    gap: 10,
    minHeight: 62,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  quickIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  quickTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  quickSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
  },

  /* ===== Today's Focus ===== */
  liveSlaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  liveSlaText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primary,
  },
  focusPrimaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  focusHeroCard: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 14,
    borderWidth: 1,
    gap: 10,
  },
  focusHeroCardNeutral: {
    backgroundColor: '#F1F3F6',
    borderColor: '#E2E8F0',
  },
  focusHeroCardRose: {
    backgroundColor: '#FDECEC',
    borderColor: '#F8CACA',
  },
  focusCardIconCol: {
    paddingTop: 1,
  },
  focusCardTextCol: {
    flex: 1,
    minWidth: 0,
  },
  focusHeroTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  focusHeroCount: {
    fontSize: 25,
    fontWeight: '800',
    color: CRIMSON_DEEP,
    marginTop: 4,
  },

  /* ===== Secondary Surfaces, Governance & Recent Activity ===== */
  surfaceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#ECEFF4',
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
    backgroundColor: PAGE_BG,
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
  stageStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 7,
  },
  stageChip: {
    flex: 1,
    backgroundColor: PAGE_BG,
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  stageChipLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
  },
  stageChipValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  govTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  govCard: {
    backgroundColor: '#FFFFFF',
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
    backgroundColor: PAGE_BG,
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

  /* ===== Quick Search Modal ===== */
  searchModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    paddingHorizontal: 16,
  },
  searchModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PAGE_BG,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#0F172A',
    paddingVertical: 6,
  },
  searchClosePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  searchCloseText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  searchResultsList: {
    marginTop: 12,
    gap: 8,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  searchEmptyText: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 14,
  },

  /* ===== Skeletons ===== */
  skeletonKpiCard: {
    width: '48.4%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECEFF4',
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
