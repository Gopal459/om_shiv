import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import * as ReactNavigation from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation/types';
import {
  useNotificationStore,
  StaffNotificationItem,
} from '../../store/useNotificationStore';
import {
  NotificationService,
  NotificationTarget,
  parseNotificationPayload,
} from '../../services/NotificationService';
import { formatRelativeDate } from '../../utils/formatters';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { FilterChipBar, FilterChipItem } from '../../components/ui/FilterChipBar';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  PropertiesTabIcon,
  LeadsTabIcon,
  PipelineTabIcon,
  MapPinIcon,
  InboxIcon,
  MessageSquareIcon,
  LayersIcon,
  AlertCircleIcon,
} from '../../components/CrmIcons';
import {
  BellIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  SparklesIcon,
  UsersIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors } = theme;

export type NotificationFilterChipKey =
  | 'all'
  | 'unread'
  | 'properties'
  | 'leads'
  | 'pipeline'
  | 'visits_forms'
  | 'whatsapp_ai';

export function filterNotificationsByChip(
  items: StaffNotificationItem[],
  chipKey: NotificationFilterChipKey
): StaffNotificationItem[] {
  if (!Array.isArray(items)) {
    return [];
  }

  switch (chipKey) {
    case 'all':
      return items;
    case 'unread':
      return items.filter((item) => !item.is_read);
    case 'properties':
      return items.filter(
        (item) => String(item.category || '').toUpperCase() === 'PROPERTY'
      );
    case 'leads':
      return items.filter(
        (item) => String(item.category || '').toUpperCase() === 'LEAD'
      );
    case 'pipeline':
      return items.filter((item) => {
        const cat = String(item.category || '').toUpperCase();
        return cat === 'OPPORTUNITY' || cat === 'PROJECT' || cat === 'FRANCHISE';
      });
    case 'visits_forms':
      return items.filter((item) => {
        const cat = String(item.category || '').toUpperCase();
        return cat === 'SITE_VISIT' || cat === 'WEBSITE_FORM';
      });
    case 'whatsapp_ai':
      return items.filter((item) => {
        const cat = String(item.category || '').toUpperCase();
        return cat === 'WHATSAPP' || cat === 'AI_AGENT';
      });
    default:
      return items;
  }
}

interface CategoryVisualMeta {
  label: string;
  accentColor: string;
  iconBg: string;
  unreadIconBg: string;
  renderIcon: () => React.ReactNode;
}

function getCategoryVisualMeta(rawCategory?: string | null): CategoryVisualMeta {
  const cat = String(rawCategory || 'SYSTEM').toUpperCase();
  switch (cat) {
    case 'PROPERTY':
      return {
        label: 'Property',
        accentColor: '#16A34A',
        iconBg: '#ECFDF5',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <PropertiesTabIcon size={18} color="#16A34A" />,
      };
    case 'LEAD':
      return {
        label: 'Lead',
        accentColor: colors.primary,
        iconBg: '#FEF2F2',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <LeadsTabIcon size={18} color={colors.primary} />,
      };
    case 'OPPORTUNITY':
      return {
        label: 'Opportunity',
        accentColor: '#4F46E5',
        iconBg: '#EEF2FF',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <PipelineTabIcon size={18} color="#4F46E5" />,
      };
    case 'SITE_VISIT':
      return {
        label: 'Site Visit',
        accentColor: '#2563EB',
        iconBg: '#EFF6FF',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <MapPinIcon size={18} color="#2563EB" />,
      };
    case 'WEBSITE_FORM':
      return {
        label: 'Website Form',
        accentColor: '#D97706',
        iconBg: '#FFFBEB',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <InboxIcon size={18} color="#D97706" />,
      };
    case 'WHATSAPP':
      return {
        label: 'WhatsApp',
        accentColor: '#16A34A',
        iconBg: '#F0FDF4',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <MessageSquareIcon size={18} color="#16A34A" />,
      };
    case 'AI_AGENT':
      return {
        label: 'AI Approval',
        accentColor: '#7C3AED',
        iconBg: '#F5F3FF',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <SparklesIcon size={18} color="#7C3AED" />,
      };
    case 'PROJECT':
      return {
        label: 'Project',
        accentColor: '#0891B2',
        iconBg: '#ECFEFF',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <LayersIcon size={18} color="#0891B2" />,
      };
    case 'FRANCHISE':
      return {
        label: 'Franchise',
        accentColor: '#EA580C',
        iconBg: '#FFF7ED',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <UsersIcon size={18} color="#EA580C" />,
      };
    case 'SYSTEM':
    default:
      return {
        label: 'System',
        accentColor: colors.primary,
        iconBg: '#FEF2F2',
        unreadIconBg: '#FFFFFF',
        renderIcon: () => <BellIcon size={18} color={colors.primary} />,
      };
  }
}

function getTargetActionHint(target: NotificationTarget | null): string | null {
  if (!target || target.name === 'Notifications') {
    return null;
  }
  switch (target.name) {
    case 'PropertyForm':
      return 'Open Property';
    case 'PropertyVerification':
      return 'Open Verification';
    case 'LeadDetail':
      return 'Open Lead';
    case 'MainTabs':
      if (target.params?.screen === 'OpportunitiesTab') {
        return target.params.params?.opportunityId
          ? 'Open Opportunity Dossier'
          : 'Open Pipeline';
      }
      if (target.params?.screen === 'PropertiesTab') return 'Open Properties';
      if (target.params?.screen === 'LeadsTab') return 'Open Leads';
      return 'Open Screen';
    case 'SiteVisits':
      return 'Open Site Visits';
    case 'WebsiteForms':
      return 'Open Website Forms';
    case 'WhatsAppInbox':
      return 'Open WhatsApp Chat';
    case 'AIAgents':
      return 'Review AI Approval';
    case 'ProjectLeads':
      return 'Open Project Enquiries';
    case 'Franchise':
      return 'Open Franchise';
    default:
      return 'Open Details';
  }
}

const HAS_USE_NAVIGATION = typeof ReactNavigation.useNavigation === 'function';
const HAS_USE_FOCUS_EFFECT = typeof ReactNavigation.useFocusEffect === 'function';

interface TestFeedbackBanner {
  tone: 'success' | 'error';
  message: string;
}

export const NotificationsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = HAS_USE_NAVIGATION
    ? ReactNavigation.useNavigation<NativeStackNavigationProp<RootStackParamList>>()
    : null;

  const items = useNotificationStore((s) => s.items);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const loading = useNotificationStore((s) => s.loading);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const markRead = useNotificationStore((s) => s.markRead);
  const markAllRead = useNotificationStore((s) => s.markAllRead);

  const [selectedChip, setSelectedChip] = useState<NotificationFilterChipKey>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<TestFeedbackBanner | null>(null);

  const isFirstFocusRef = useRef(true);

  useEffect(() => {
    let mounted = true;
    fetchNotifications({ limit: 50 }).finally(() => {
      if (mounted) {
        setHasLoadedOnce(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [fetchNotifications]);

  const handleFocusRefresh = useCallback(() => {
    if (isFirstFocusRef.current) {
      isFirstFocusRef.current = false;
      return;
    }
    fetchNotifications({ limit: 50 });
  }, [fetchNotifications]);

  if (HAS_USE_FOCUS_EFFECT) {
    ReactNavigation.useFocusEffect(handleFocusRefresh);
  }

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchNotifications({ limit: 50 });
    } finally {
      setRefreshing(false);
    }
  }, [fetchNotifications]);

  const handleBack = useCallback(() => {
    if (navigation && typeof navigation.canGoBack === 'function' && navigation.canGoBack()) {
      navigation.goBack();
    } else if (navigation && typeof (navigation as any).navigate === 'function') {
      (navigation as any).navigate('MainTabs');
    }
  }, [navigation]);

  const handleMarkAllRead = useCallback(async () => {
    if (markingAll || unreadCount <= 0) return;
    setMarkingAll(true);
    try {
      await markAllRead();
    } finally {
      setMarkingAll(false);
    }
  }, [markingAll, unreadCount, markAllRead]);

  const handleSendTestAlert = useCallback(async () => {
    if (sendingTest) return;
    setSendingTest(true);
    setTestFeedback(null);
    try {
      await NotificationService.syncTokenWithBackend().catch(() => false);
      const res = await useNotificationStore.getState().sendTestPush();
      if (res && res.success) {
        setTestFeedback({
          tone: 'success',
          message: res.fcm_configured
            ? 'Test alert sent! Delivered to your CRM inbox and active device push channel.'
            : 'Test alert added to your CRM inbox (server FCM push credentials not configured).',
        });
      } else {
        setTestFeedback({
          tone: 'error',
          message: 'Could not send test alert. Check your network connection and try again.',
        });
      }
    } finally {
      setSendingTest(false);
    }
  }, [sendingTest]);

  const filterChips = useMemo<FilterChipItem<NotificationFilterChipKey>[]>(
    () => [
      { key: 'all', label: 'All', count: items.length },
      { key: 'unread', label: 'Unread', count: unreadCount },
      { key: 'properties', label: 'Properties' },
      { key: 'leads', label: 'Leads' },
      { key: 'pipeline', label: 'Pipeline' },
      { key: 'visits_forms', label: 'Visits & Forms' },
      { key: 'whatsapp_ai', label: 'WhatsApp & AI' },
    ],
    [items.length, unreadCount]
  );

  const filteredItems = useMemo(
    () => filterNotificationsByChip(items, selectedChip),
    [items, selectedChip]
  );

  const resolveItemTarget = useCallback(
    (item: StaffNotificationItem): NotificationTarget | null => {
      return parseNotificationPayload({
        target_screen: item.target_screen,
        target_id: item.target_id ?? undefined,
        ...(item.payload || {}),
      });
    },
    []
  );

  const handleCardPress = useCallback(
    (item: StaffNotificationItem) => {
      if (!item.is_read) {
        void markRead(item.id);
      }

      const target = resolveItemTarget(item);
      if (target && target.name !== 'Notifications') {
        NotificationService.navigateToTarget(target);
      }
    },
    [markRead, resolveItemTarget]
  );

  const renderItem = useCallback(
    ({ item }: { item: StaffNotificationItem }) => {
      const isUnread = !item.is_read;
      const meta = getCategoryVisualMeta(item.category);
      const target = resolveItemTarget(item);
      const actionHint = getTargetActionHint(target);

      return (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => handleCardPress(item)}
          style={[styles.card, isUnread ? styles.cardUnread : styles.cardRead]}
          accessibilityRole="button"
          accessibilityLabel={`${isUnread ? 'Unread notification: ' : ''}${item.title}`}
        >
          <View style={styles.cardTopRow}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: isUnread ? meta.unreadIconBg : meta.iconBg },
                isUnread && styles.iconBadgeUnreadBorder,
              ]}
            >
              {meta.renderIcon()}
            </View>

            <View style={styles.cardContentCol}>
              <View style={styles.metaHeaderRow}>
                <View style={styles.categoryPillRow}>
                  <Text style={[styles.categoryLabel, { color: meta.accentColor }]}>
                    {meta.label}
                  </Text>
                  {isUnread ? <View style={styles.unreadDot} /> : null}
                </View>

                <Text style={styles.timestampText}>
                  {formatRelativeDate(item.created_at)}
                </Text>
              </View>

              <Text
                style={[styles.cardTitle, isUnread && styles.cardTitleUnread]}
                numberOfLines={2}
              >
                {item.title}
              </Text>

              {item.body ? (
                <Text
                  style={[styles.cardBody, isUnread && styles.cardBodyUnread]}
                  numberOfLines={2}
                >
                  {item.body}
                </Text>
              ) : null}

              {actionHint ? (
                <View style={styles.deepLinkFooter}>
                  <Text style={styles.deepLinkHintText}>{actionHint}</Text>
                  <ChevronRightIcon size={14} color={colors.primary} />
                </View>
              ) : null}
            </View>
          </View>
        </TouchableOpacity>
      );
    },
    [handleCardPress, resolveItemTarget]
  );

  const emptyConfig = useMemo(() => {
    if (selectedChip === 'unread') {
      return {
        title: "You're All Caught Up",
        description:
          'You have no unread CRM notifications right now. Switch to All to review earlier alerts.',
        actionLabel: items.length > 0 ? 'View All Alerts' : 'Send Test Alert',
        onAction:
          items.length > 0 ? () => setSelectedChip('all') : handleSendTestAlert,
      };
    }
    if (selectedChip !== 'all') {
      return {
        title: 'No Matching Alerts',
        description:
          'No notifications match this category filter yet. View all notifications or send a test alert.',
        actionLabel: 'Show All Alerts',
        onAction: () => setSelectedChip('all'),
      };
    }
    return {
      title: 'No Notifications Yet',
      description:
        'Real-time property assignments, leads, opportunities, site visits, WhatsApp replies, and AI approvals will appear here.',
      actionLabel: 'Send Test Alert',
      onAction: handleSendTestAlert,
    };
  }, [selectedChip, items.length, handleSendTestAlert]);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="Notifications"
        subtitle="Real-time CRM alerts & assignments"
        showBack
        onBack={handleBack}
        hideBell={true}
        rightAction={
          unreadCount > 0 ? (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={markingAll}
              onPress={handleMarkAllRead}
              style={styles.markAllBtn}
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
            >
              {markingAll ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={styles.markAllBtnText}>Mark all read</Text>
              )}
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Non-clipping Horizontal Filter Chip Strip + Quick Verification Action Row */}
      <View style={styles.controlsSurface}>
        <FilterChipBar
          items={filterChips}
          selectedKey={selectedChip}
          onSelect={setSelectedChip}
        />

        <View style={styles.utilityRow}>
          <Text style={styles.utilitySummaryText} numberOfLines={1}>
            {unreadCount > 0
              ? `${unreadCount} unread • ${filteredItems.length} shown`
              : `${filteredItems.length} ${
                  filteredItems.length === 1 ? 'alert' : 'alerts'
                } shown`}
          </Text>

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={sendingTest}
            onPress={handleSendTestAlert}
            style={styles.testAlertBtn}
            accessibilityRole="button"
            accessibilityLabel="Send test notification alert"
          >
            {sendingTest ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <BellIcon size={13} color={colors.primary} />
            )}
            <Text style={styles.testAlertBtnText}>
              {sendingTest ? 'Sending…' : 'Send Test Alert'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Feedback Banner for 1-Tap Self-Test Push */}
      {testFeedback ? (
        <View
          style={[
            styles.feedbackBanner,
            testFeedback.tone === 'success'
              ? styles.feedbackBannerSuccess
              : styles.feedbackBannerError,
          ]}
        >
          {testFeedback.tone === 'success' ? (
            <CheckCircleIcon size={16} color={colors.success} />
          ) : (
            <AlertCircleIcon size={16} color={colors.primary} />
          )}
          <Text
            style={[
              styles.feedbackBannerText,
              testFeedback.tone === 'success'
                ? styles.feedbackTextSuccess
                : styles.feedbackTextError,
            ]}
            numberOfLines={2}
          >
            {testFeedback.message}
          </Text>
          <TouchableOpacity
            onPress={() => setTestFeedback(null)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Dismiss feedback message"
          >
            <Text style={styles.feedbackCloseText}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && items.length === 0 && !hasLoadedOnce ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading CRM notifications…</Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 28, 40) },
            filteredItems.length === 0 && styles.listEmptyGrow,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handlePullRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title={emptyConfig.title}
              description={emptyConfig.description}
              icon={<BellIcon size={26} color={colors.primary} />}
              actionLabel={emptyConfig.actionLabel}
              onAction={emptyConfig.onAction}
              secondaryLabel={
                selectedChip !== 'all' ? 'Send Test Alert' : undefined
              }
              onSecondary={
                selectedChip !== 'all' ? handleSendTestAlert : undefined
              }
            />
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  markAllBtn: {
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markAllBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  controlsSurface: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexShrink: 0,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 10,
    gap: 10,
  },
  utilitySummaryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  testAlertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  testAlertBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  feedbackBannerSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  feedbackBannerError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  feedbackBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  feedbackTextSuccess: {
    color: '#15803D',
  },
  feedbackTextError: {
    color: '#B91C1C',
  },
  feedbackCloseText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    paddingHorizontal: 4,
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  listEmptyGrow: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
  },
  cardUnread: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  cardRead: {
    backgroundColor: colors.card,
    borderColor: colors.border,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBadgeUnreadBorder: {
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cardContentCol: {
    flex: 1,
    minWidth: 0,
  },
  metaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  categoryPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  categoryLabel: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  timestampText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    lineHeight: 19,
  },
  cardTitleUnread: {
    fontWeight: '800',
    color: '#0F172A',
  },
  cardBody: {
    fontSize: 13,
    fontWeight: '400',
    color: colors.textSecondary,
    lineHeight: 18,
    marginTop: 4,
  },
  cardBodyUnread: {
    color: '#334155',
    fontWeight: '500',
  },
  deepLinkFooter: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  deepLinkHintText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
});

export default NotificationsScreen;
