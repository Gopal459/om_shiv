import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Image,
  Linking,
  Alert,
  StatusBar,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Line, Polyline } from 'react-native-svg';

import { apiClient, resolveMediaUrl } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, hasSubmenuAccess } from '../../utils/permissions';
import {
  buildTelUrl,
  formatInrPrice,
  formatRelativeDate,
  safeList,
  sanitizePhone,
} from '../../utils/formatters';
import {
  ScreenHeader,
  DARK_BRAND_BG,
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
  MapPinIcon,
  UserOutlineIcon,
  PropertiesTabIcon,
  TrashIcon,
  EyeOffIcon,
} from '../../components/CrmIcons';
import { CheckCircleIcon, ClockIcon, RotateCcwIcon } from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

export type PropertyHubTab =
  | 'new_assign'
  | 'verify_live'
  | 'verification_done'
  | 'expired'
  | 'sold'
  | 'request_live'
  | 'deleted';

interface PropertyItem {
  property_id: number;
  propertyid_no?: string | null;
  property_type?: number | null;
  looking_type?: number | null;
  looking_subcat_type?: number | null;
  title?: string | null;
  expected_price?: number | null;
  city_id?: number | null;
  sublocality_address?: string | null;
  location?: string | null;
  source_owner_name?: string | null;
  source_owner_mobile?: string | null;
  verified_status?: number | null;
  is_active?: number | null;
  sold_status?: number | null;
  recyclebin_status?: number | null;
  assigned_user_id?: number | null;
  live_request_sent?: number | null;
  delete_request_sent?: number | null;
  sold_request_sent?: number | null;
  created_date?: string | null;
  expiarydate?: string | null;
  placement?: string | null;
  images?: string | string[] | null;
  hide_images?: number | null;
}

interface StaffMember {
  id: number;
  employee_id: string;
  name: string;
  role_name?: string | null;
  role_code?: string | null;
}

const ALL_TABS: Array<{
  key: PropertyHubTab;
  label: string;
  menuKey: string;
  legacyFallbacks: string[];
}> = [
  {
    key: 'new_assign',
    label: 'New & Assign',
    menuKey: 'menu_new_assign',
    legacyFallbacks: ['view_all', 'post_listing'],
  },
  {
    key: 'verify_live',
    label: 'Verify & Live',
    menuKey: 'menu_verify_live',
    legacyFallbacks: ['view_all', 'verify', 'approve_reject'],
  },
  {
    key: 'verification_done',
    label: 'Verified Done',
    menuKey: 'menu_verification_done',
    legacyFallbacks: ['view_all', 'verify'],
  },
  {
    key: 'expired',
    label: 'Expired',
    menuKey: 'menu_expired',
    legacyFallbacks: ['view_all'],
  },
  {
    key: 'sold',
    label: 'Sold',
    menuKey: 'menu_sold',
    legacyFallbacks: ['view_all'],
  },
  {
    key: 'request_live',
    label: 'Request Live',
    menuKey: 'menu_request_live',
    legacyFallbacks: ['view_all', 'approve_reject'],
  },
  {
    key: 'deleted',
    label: 'Deleted',
    menuKey: 'menu_deleted',
    legacyFallbacks: ['recycle_bin'],
  },
];

/* ===== Local Compact SVG Icons ===== */

const PlusIcon: React.FC<{ size?: number; color?: string }> = ({ size = 22, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="12" y1="5" x2="12" y2="19" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
    <Line x1="5" y1="12" x2="19" y2="12" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
  </Svg>
);

const ShieldCheckSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = colors.textPrimary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Polyline
      points="9 12 11 14 15 10"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const EditIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = '#2563EB',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const MoreHorizontalIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = colors.textSecondary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="5" cy="12" r="1.8" fill={color} />
    <Circle cx="12" cy="12" r="1.8" fill={color} />
    <Circle cx="19" cy="12" r="1.8" fill={color} />
  </Svg>
);

const TagSvg: React.FC<{ size?: number; color?: string }> = ({ size = 18, color = '#7C3AED' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx="7" cy="7" r="1.5" fill={color} />
  </Svg>
);

/* ===== Helpers ===== */

function parseFirstImage(raw?: string | string[] | null): string | null {
  if (!raw) return null;
  let candidates: string[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          candidates = parsed;
        }
      } catch {
        candidates = trimmed.split(',');
      }
    } else {
      candidates = trimmed.split(',');
    }
  }
  const first = candidates
    .map((u) => String(u || '').trim())
    .find((u) => u.length > 0);
  if (!first) return null;
  return resolveMediaUrl(first.startsWith('uploads/') ? `/${first}` : first);
}

function getPropertyTypeLabel(type?: number | null): string {
  if (type === 1) return 'Rent';
  if (type === 3) return 'PG';
  return 'Sale';
}

function isCallablePhone(raw?: string | null): boolean {
  return Boolean(raw && !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10);
}

function getPrimaryStatus(prop: PropertyItem): { label: string; tone: StatusTone } {
  if (prop.recyclebin_status === 1) {
    return { label: 'Deleted', tone: 'danger' };
  }
  if (prop.sold_status === 1) {
    return { label: 'Sold', tone: 'purple' };
  }
  if (prop.sold_status === 2) {
    return { label: 'Expired', tone: 'danger' };
  }
  if (prop.is_active === 1) {
    return { label: 'Live', tone: 'success' };
  }
  if (prop.verified_status === 1) {
    return { label: 'Verified', tone: 'info' };
  }
  return { label: 'Offline', tone: 'neutral' };
}

export const PropertiesScreen: React.FC<any> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canAccessProperties = hasPermission(user, 'properties');
  const canPostProperty = hasPermission(user, 'properties', 'post_listing');
  const canVerifyProperty = hasPermission(user, 'properties', 'verify');
  const canApproveProperty = hasPermission(user, 'properties', 'approve_reject');
  const canRecycleProperty = hasPermission(user, 'properties', 'recycle_bin');

  const allowedTabs = useMemo(() => {
    return ALL_TABS.filter((t) =>
      hasSubmenuAccess(user, 'properties', t.menuKey, t.legacyFallbacks)
    );
  }, [user]);

  const [activeTab, setActiveTab] = useState<PropertyHubTab>(() => {
    return allowedTabs[0]?.key ?? 'new_assign';
  });

  // Ensure activeTab stays valid if permissions change
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.some((t) => t.key === activeTab)) {
      setActiveTab(allowedTabs[0].key);
    }
  }, [allowedTabs, activeTab]);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<PropertyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Staff lookup for assignment
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  // Action modals
  const [selectedProperty, setSelectedProperty] = useState<PropertyItem | null>(null);
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [assignTargetProp, setAssignTargetProp] = useState<PropertyItem | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  // Refs to prevent double-fetch on focus and manage modal transition timer
  const hasFocusedOnceRef = useRef(false);
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTabRef = useRef<PropertyHubTab>(activeTab);
  const debouncedSearchRef = useRef<string>(debouncedSearch);

  activeTabRef.current = activeTab;
  debouncedSearchRef.current = debouncedSearch;

  useEffect(() => {
    return () => {
      if (modalTimerRef.current) {
        clearTimeout(modalTimerRef.current);
      }
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch staff list for assignee display & modal
  const fetchStaff = useCallback(async () => {
    if (!canVerifyProperty && !canApproveProperty) return;
    setLoadingStaff(true);
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.STAFF.LIST);
      const list = safeList<StaffMember>(res.data, ['items', 'staff', 'data']);
      setStaffList(list);
    } catch {
      // Non-blocking fallback
    } finally {
      setLoadingStaff(false);
    }
  }, [canVerifyProperty, canApproveProperty]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const staffNameMap = useMemo(() => {
    const map = new Map<number, string>();
    staffList.forEach((s) => {
      map.set(s.id, s.name);
    });
    return map;
  }, [staffList]);

  const fetchProperties = useCallback(
    async (opts?: { pageNum?: number; append?: boolean; isRefresh?: boolean; tab?: PropertyHubTab; search?: string }) => {
      if (!canAccessProperties) {
        setLoading(false);
        return;
      }

      const targetPage = opts?.pageNum ?? 1;
      const append = opts?.append ?? false;
      const targetTab = opts?.tab ?? activeTabRef.current;
      const targetSearch = opts?.search ?? debouncedSearchRef.current;

      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string | number> = {
          tab: targetTab,
          page: targetPage,
          limit: 20,
        };
        if (targetSearch) {
          params.search = targetSearch;
        }

        const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.HUB, { params });
        const data = res.data;
        const rows = safeList<PropertyItem>(data, ['items', 'properties', 'data']);
        const totalCount =
          typeof data?.total === 'number' ? data.total : rows.length;

        setTotal(totalCount);
        setPage(targetPage);
        if (append) {
          setItems((prev) => {
            const seen = new Set(prev.map((p) => p.property_id));
            const next = rows.filter((r) => !seen.has(r.property_id));
            return [...prev, ...next];
          });
        } else {
          setItems(rows);
        }
      } catch (err: any) {
        const msg =
          err?.response?.data?.detail ||
          err?.message ||
          'Unable to load properties inventory.';
        setError(String(msg));
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [canAccessProperties]
  );

  // Refetch on tab or debounced search change
  useEffect(() => {
    if (!canAccessProperties) return;
    fetchProperties({ pageNum: 1, append: false, tab: activeTab, search: debouncedSearch });
  }, [activeTab, debouncedSearch, canAccessProperties, fetchProperties]);

  // Silent refresh when returning from Form / Verification / RecycleBin
  const fetchRef = useRef(fetchProperties);
  fetchRef.current = fetchProperties;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current({ pageNum: 1, append: false, isRefresh: true });
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchProperties({ pageNum: 1, append: false, isRefresh: true });
  }, [fetchProperties]);

  const handleLoadMore = useCallback(() => {
    if (loading || refreshing || loadingMore) return;
    if (items.length >= total) return;
    fetchProperties({ pageNum: page + 1, append: true });
  }, [loading, refreshing, loadingMore, items.length, total, page, fetchProperties]);

  const handleStatusUpdate = useCallback(
    async (
      prop: PropertyItem,
      payload: Record<string, number | string>,
      successMsg: string
    ) => {
      setUpdatingId(prop.property_id);
      try {
        const url = ADMIN_ENDPOINTS.PROPERTIES.TBL_STATUS.replace(
          ':id',
          String(prop.property_id)
        );
        await apiClient.patch(url, payload);
        Alert.alert('Updated', successMsg);
        setActionSheetVisible(false);
        setAssignModalVisible(false);
        fetchProperties({ pageNum: 1, append: false, isRefresh: true });
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to update property status.';
        Alert.alert('Action Failed', String(detail));
      } finally {
        setUpdatingId(null);
      }
    },
    [fetchProperties]
  );

  const confirmStatusUpdate = useCallback(
    (
      prop: PropertyItem,
      title: string,
      message: string,
      confirmLabel: string,
      payload: Record<string, number | string>,
      successMsg: string,
      destructive = false
    ) => {
      setActionSheetVisible(false);
      Alert.alert(title, message, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => {
            handleStatusUpdate(prop, payload, successMsg);
          },
        },
      ]);
    },
    [handleStatusUpdate]
  );

  const handleCallOwner = useCallback((mobile?: string | null) => {
    if (!isCallablePhone(mobile)) {
      Alert.alert(
        'Phone Unavailable',
        'Owner mobile number is masked or unavailable for direct calling.'
      );
      return;
    }
    const url = buildTelUrl(mobile);
    if (!url) {
      Alert.alert('No Phone Number', 'Owner mobile number is not available for this listing.');
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Cannot Call', 'Unable to open the phone dialer on this device.');
    });
  }, []);

  const openActionsFor = useCallback((prop: PropertyItem) => {
    setSelectedProperty(prop);
    setActionSheetVisible(true);
  }, []);

  const openAssignModalDeferred = useCallback((prop: PropertyItem) => {
    setActionSheetVisible(false);
    if (modalTimerRef.current) {
      clearTimeout(modalTimerRef.current);
    }
    modalTimerRef.current = setTimeout(() => {
      setAssignTargetProp(prop);
      setAssignModalVisible(true);
      modalTimerRef.current = null;
    }, 220);
  }, []);

  const chipItems: FilterChipItem<PropertyHubTab>[] = useMemo(
    () =>
      allowedTabs.map((t) => ({
        key: t.key,
        label: t.label,
        count: t.key === activeTab ? total : undefined,
      })),
    [allowedTabs, activeTab, total]
  );

  const actionOptions: ActionSheetOption[] = useMemo(() => {
    if (!selectedProperty) return [];
    const prop = selectedProperty;
    const code = prop.propertyid_no || `#${prop.property_id}`;
    const opts: ActionSheetOption[] = [];

    if (canPostProperty || canVerifyProperty) {
      opts.push({
        key: 'edit',
        label: 'Edit Listing',
        subtitle: 'Update specs, price, location & media',
        icon: <EditIcon size={18} color="#2563EB" />,
        onPress: () => {
          setActionSheetVisible(false);
          navigation.navigate('PropertyForm', {
            propertyId: prop.property_id,
            mode: 'edit',
          });
        },
      });
    }

    if (canVerifyProperty && prop.verified_status !== 1 && prop.recyclebin_status !== 1) {
      opts.push({
        key: 'verify',
        label: '7-Step Verification',
        subtitle: 'Open checklist & approve listing',
        icon: <ShieldCheckSvg size={18} color="#4F46E5" />,
        onPress: () => {
          setActionSheetVisible(false);
          navigation.navigate('PropertyVerification', {
            propertyId: prop.property_id,
          });
        },
      });
    }

    if ((canVerifyProperty || canApproveProperty) && prop.recyclebin_status !== 1) {
      opts.push({
        key: 'assign',
        label: 'Assign Staff / Verifier',
        subtitle:
          prop.assigned_user_id && prop.assigned_user_id > 0
            ? `Currently: ${staffNameMap.get(prop.assigned_user_id) || `Staff #${prop.assigned_user_id}`}`
            : 'Currently unassigned',
        icon: <UserOutlineIcon size={18} color={colors.textPrimary} />,
        onPress: () => openAssignModalDeferred(prop),
      });
    }

    if (canApproveProperty && prop.recyclebin_status !== 1) {
      if (prop.is_active === 0 && prop.verified_status === 1) {
        opts.push({
          key: 'live',
          label: 'Make Live on Portal',
          subtitle: 'Publish listing publicly to buyers',
          icon: <CheckCircleIcon size={18} color={colors.success} />,
          onPress: () =>
            confirmStatusUpdate(
              prop,
              'Make Property Live?',
              `Publish ${code} live on the Propira portal?`,
              'Make Live',
              { is_active: 1 },
              `${code} is now LIVE on the portal.`
            ),
        });
      } else if (prop.is_active === 1) {
        opts.push({
          key: 'offline',
          label: 'Set Offline',
          subtitle: 'Unpublish listing from public portal',
          icon: <EyeOffIcon size={18} color="#B45309" />,
          onPress: () =>
            confirmStatusUpdate(
              prop,
              'Set Property Offline?',
              `Take ${code} offline from the Propira portal?`,
              'Set Offline',
              { is_active: 0 },
              `${code} has been set offline.`
            ),
        });
      }
    }

    if (
      (canApproveProperty || canVerifyProperty) &&
      prop.sold_status !== 1 &&
      prop.recyclebin_status !== 1
    ) {
      opts.push({
        key: 'sold',
        label: 'Mark as Sold',
        subtitle: 'Closes deal & takes listing offline',
        icon: <TagSvg size={18} color="#7C3AED" />,
        onPress: () =>
          confirmStatusUpdate(
            prop,
            'Mark Property as Sold?',
            `Mark ${code} as Sold? It will immediately go offline.`,
            'Mark Sold',
            { sold_status: 1, is_active: 0 },
            `${code} marked as Sold.`
          ),
      });
    }

    if (canRecycleProperty) {
      if (prop.recyclebin_status === 1) {
        opts.push({
          key: 'restore',
          label: 'Restore from Recycle Bin',
          subtitle: 'Return listing to active inventory',
          icon: <RotateCcwIcon size={18} color={colors.success} />,
          onPress: () =>
            confirmStatusUpdate(
              prop,
              'Restore Property?',
              `Restore ${code} from the Recycle Bin?`,
              'Restore',
              { recyclebin_status: 0, delete_request_sent: 0 },
              `${code} restored from Recycle Bin.`
            ),
        });
      } else {
        opts.push({
          key: 'delete',
          label: 'Move to Recycle Bin',
          subtitle: 'Soft-delete listing (can be restored)',
          icon: <TrashIcon size={18} color={colors.primary} />,
          destructive: true,
          onPress: () =>
            confirmStatusUpdate(
              prop,
              'Move to Recycle Bin?',
              `Soft-delete ${code}? It will be taken offline and moved to Recycle Bin.`,
              'Delete',
              { recyclebin_status: 1, delete_request_sent: 1, is_active: 0 },
              `${code} moved to Recycle Bin.`,
              true
            ),
        });
      }
    }

    return opts;
  }, [
    selectedProperty,
    canPostProperty,
    canVerifyProperty,
    canApproveProperty,
    canRecycleProperty,
    staffNameMap,
    navigation,
    openAssignModalDeferred,
    confirmStatusUpdate,
  ]);

  const renderPropertyCard = useCallback(
    ({ item }: { item: PropertyItem }) => {
      const thumbUrl = parseFirstImage(item.images);
      const statusInfo = getPrimaryStatus(item);
      const code = item.propertyid_no || `PROP-${item.property_id}`;
      const typeLabel = getPropertyTypeLabel(item.property_type);
      const locality = item.sublocality_address || item.location || 'Alwar, Rajasthan';
      const assignedName =
        item.assigned_user_id && item.assigned_user_id > 0
          ? staffNameMap.get(item.assigned_user_id) || `Staff #${item.assigned_user_id}`
          : 'Unassigned';
      const isBusy = updatingId === item.property_id;
      const placementUpper = (item.placement || 'NORMAL').toUpperCase();

      return (
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => openActionsFor(item)}
          style={styles.card}
        >
          <View style={styles.cardTopRow}>
            {/* Thumbnail */}
            <View style={styles.thumbWrap}>
              {thumbUrl ? (
                <Image source={{ uri: thumbUrl }} style={styles.thumbImg} resizeMode="cover" />
              ) : (
                <View style={styles.thumbPlaceholder}>
                  <PropertiesTabIcon size={24} color={colors.textMuted} />
                </View>
              )}
              <View style={styles.typeOverlay}>
                <Text style={styles.typeOverlayText}>{typeLabel}</Text>
              </View>
              {item.hide_images === 1 ? (
                <View style={styles.hiddenBadge}>
                  <EyeOffIcon size={11} color="#FFFFFF" />
                </View>
              ) : null}
            </View>

            {/* Primary Info */}
            <View style={styles.cardInfo}>
              <View style={styles.codeRow}>
                <Text style={styles.codeText} numberOfLines={1}>
                  {code}
                </Text>
                <StatusBadge label={statusInfo.label} tone={statusInfo.tone} size="sm" />
              </View>

              <Text style={styles.titleText} numberOfLines={2}>
                {item.title || 'Untitled Property Listing'}
              </Text>

              <View style={styles.priceRow}>
                <Text style={styles.priceText}>{formatInrPrice(item.expected_price)}</Text>
                {placementUpper === 'ALWAYSTOP' || placementUpper === 'TOP' ? (
                  <View style={styles.placementPill}>
                    <Text style={styles.placementText}>
                      {placementUpper === 'ALWAYSTOP' ? 'Always Top' : 'Top'}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.metaLine}>
                <MapPinIcon size={13} color={colors.textSecondary} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {locality}
                </Text>
              </View>
            </View>
          </View>

          {/* Owner, Assignment & Dates */}
          <View style={styles.divider} />

          <View style={styles.cardMetaRow}>
            <View style={styles.ownerBlock}>
              <UserOutlineIcon size={13} color={colors.textSecondary} />
              <Text style={styles.ownerText} numberOfLines={1}>
                {item.source_owner_name || 'Owner N/A'}
              </Text>
            </View>
            <View style={styles.ownerBlock}>
              <ClockIcon size={13} color={colors.textMuted} />
              <Text style={styles.dateText} numberOfLines={1}>
                {assignedName} • {formatRelativeDate(item.created_date)}
              </Text>
            </View>
          </View>

          {/* Quick Actions Bar */}
          <View style={styles.cardActions}>
            {isCallablePhone(item.source_owner_mobile) ? (
              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() => handleCallOwner(item.source_owner_mobile)}
                style={styles.quickBtn}
              >
                <PhoneIcon size={14} color={colors.success} />
                <Text style={[styles.quickBtnText, { color: colors.success }]}>Call</Text>
              </TouchableOpacity>
            ) : null}

            {canVerifyProperty && item.verified_status !== 1 && item.recyclebin_status !== 1 ? (
              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() =>
                  navigation.navigate('PropertyVerification', { propertyId: item.property_id })
                }
                style={[styles.quickBtn, styles.quickBtnIndigo]}
              >
                <ShieldCheckSvg size={14} color="#4F46E5" />
                <Text style={[styles.quickBtnText, { color: '#4F46E5' }]}>Verify</Text>
              </TouchableOpacity>
            ) : null}

            {canApproveProperty &&
            item.recyclebin_status !== 1 &&
            item.verified_status === 1 &&
            item.is_active === 0 ? (
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={isBusy}
                onPress={() =>
                  confirmStatusUpdate(
                    item,
                    'Make Property Live?',
                    `Publish ${code} live on the Propira portal?`,
                    'Make Live',
                    { is_active: 1 },
                    `${code} is now LIVE on the portal.`
                  )
                }
                style={[styles.quickBtn, styles.quickBtnSuccess]}
              >
                <CheckCircleIcon size={14} color="#15803D" />
                <Text style={[styles.quickBtnText, { color: '#15803D' }]}>Go Live</Text>
              </TouchableOpacity>
            ) : null}

            {canApproveProperty && item.recyclebin_status !== 1 && item.is_active === 1 ? (
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={isBusy}
                onPress={() =>
                  confirmStatusUpdate(
                    item,
                    'Set Property Offline?',
                    `Take ${code} offline from the Propira portal?`,
                    'Set Offline',
                    { is_active: 0 },
                    `${code} set offline.`
                  )
                }
                style={[styles.quickBtn, styles.quickBtnWarn]}
              >
                <EyeOffIcon size={14} color="#B45309" />
                <Text style={[styles.quickBtnText, { color: '#B45309' }]}>Offline</Text>
              </TouchableOpacity>
            ) : null}

            {canRecycleProperty && item.recyclebin_status === 1 ? (
              <TouchableOpacity
                activeOpacity={0.78}
                disabled={isBusy}
                onPress={() =>
                  confirmStatusUpdate(
                    item,
                    'Restore Property?',
                    `Restore ${code} from Recycle Bin?`,
                    'Restore',
                    { recyclebin_status: 0, delete_request_sent: 0 },
                    `${code} restored.`
                  )
                }
                style={[styles.quickBtn, styles.quickBtnSuccess]}
              >
                <RotateCcwIcon size={14} color="#15803D" />
                <Text style={[styles.quickBtnText, { color: '#15803D' }]}>Restore</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => openActionsFor(item)}
              style={[styles.quickBtn, styles.moreBtn]}
              accessibilityLabel="More actions"
            >
              {isBusy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <MoreHorizontalIcon size={16} color={colors.textPrimary} />
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      );
    },
    [
      staffNameMap,
      updatingId,
      canVerifyProperty,
      canApproveProperty,
      canRecycleProperty,
      handleCallOwner,
      navigation,
      confirmStatusUpdate,
      openActionsFor,
    ]
  );

  if (!canAccessProperties) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Properties"
          subtitle="Inventory Hub"
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view property inventory. Contact your administrator."
        />
      </View>
    );
  }

  const headerRight = (
    <View style={styles.headerRightRow}>
      {canVerifyProperty ? (
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() => navigation.navigate('PropertyVerification')}
          style={styles.headerIconBtn}
          accessibilityLabel="Open verification queue"
        >
          <ShieldCheckSvg size={18} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}
      {canRecycleProperty ? (
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() => navigation.navigate('RecycleBin')}
          style={styles.headerIconBtn}
          accessibilityLabel="Open recycle bin"
        >
          <TrashIcon size={17} color="#FCA5A5" />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
      <ScreenHeader
        variant="darkBrand"
        overlapBottomPad={24}
        title="Properties"
        subtitle={`${total} ${total === 1 ? 'listing' : 'listings'} in queue`}
        rightAction={headerRight}
      />

      <View style={styles.topControlsSheet}>
        {chipItems.length > 0 ? (
          <View style={styles.filterWrap}>
            <FilterChipBar
              items={chipItems}
              selectedKey={activeTab}
              onSelect={(key) => {
                setActiveTab(key);
                setPage(1);
              }}
            />
          </View>
        ) : null}

        <View style={styles.searchWrap}>
          <SearchBar
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search ID, title, owner, mobile, locality..."
          />
        </View>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !refreshing ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading property inventory...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.property_id)}
          renderItem={renderPropertyCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 84 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              title="No Properties Found"
              description={
                debouncedSearch
                  ? `No listings matched "${debouncedSearch}" in this tab.`
                  : 'There are currently no listings in this inventory queue.'
              }
              actionLabel={canPostProperty ? 'Add Property' : 'Refresh'}
              onAction={() => {
                if (canPostProperty) {
                  navigation.navigate('PropertyForm', { mode: 'create' });
                } else {
                  handleRefresh();
                }
              }}
            />
          }
        />
      )}

      {/* Floating Action Button for Add Property */}
      {canPostProperty ? (
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => navigation.navigate('PropertyForm', { mode: 'create' })}
          style={[styles.fab, { bottom: Math.max(insets.bottom, 16) + 12 }]}
          accessibilityRole="button"
          accessibilityLabel="Add new property"
        >
          <PlusIcon size={24} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}

      {/* Property Actions Sheet */}
      <ActionSheetModal
        visible={actionSheetVisible}
        onClose={() => setActionSheetVisible(false)}
        title={selectedProperty?.propertyid_no || 'Property Actions'}
        subtitle={selectedProperty?.title || undefined}
        options={actionOptions}
      />

      {/* Staff Assignment Sheet */}
      <ActionSheetModal
        visible={assignModalVisible}
        onClose={() => setAssignModalVisible(false)}
        title="Assign Staff / Verifier"
        subtitle={
          assignTargetProp
            ? `Select staff for ${assignTargetProp.propertyid_no || `#${assignTargetProp.property_id}`}`
            : undefined
        }
        options={
          loadingStaff
            ? [
                {
                  key: 'loading',
                  label: 'Loading staff directory...',
                  disabled: true,
                  onPress: () => {},
                },
              ]
            : staffList.length === 0
            ? [
                {
                  key: 'empty',
                  label: 'No active staff members found',
                  disabled: true,
                  onPress: () => {},
                },
              ]
            : staffList.map((staff) => ({
                key: String(staff.id),
                label: staff.name,
                subtitle: `${staff.role_name || staff.role_code || 'Staff'} • ${staff.employee_id}`,
                icon: <UserOutlineIcon size={18} color={colors.primary} />,
                onPress: () => {
                  if (!assignTargetProp) return;
                  handleStatusUpdate(
                    assignTargetProp,
                    { assigned_user_id: staff.id },
                    `Assigned to ${staff.name}.`
                  );
                },
              }))
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topControlsSheet: {
    backgroundColor: colors.card,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#EAEEF3',
  },
  filterWrap: {
    backgroundColor: colors.card,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#B91C1C',
    fontWeight: '500',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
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
    paddingTop: 8,
    gap: 12,
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    ...shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    gap: 12,
  },
  thumbWrap: {
    width: 92,
    height: 92,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.borderLight,
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeOverlay: {
    position: 'absolute',
    left: 6,
    top: 6,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeOverlayText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  hiddenBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(124, 58, 237, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
    justifyContent: 'space-between',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  codeText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  titleText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
    lineHeight: 19,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  priceText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  placementPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  placementText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: 10,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  ownerBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  ownerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  dateText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 5,
  },
  quickBtnIndigo: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  quickBtnSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  quickBtnWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  quickBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  moreBtn: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
  },
  fab: {
    position: 'absolute',
    right: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.modal,
  },
});

export default PropertiesScreen;
