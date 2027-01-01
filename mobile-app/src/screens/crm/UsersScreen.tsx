import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Linking,
  StatusBar,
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
  canAccessNavItem,
  hasPermission,
  hasSubmenuAccess,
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
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  TrashIcon,
  EyeIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  UsersIcon,
  RotateCcwIcon,
  CheckCircleIcon,
  LockIcon,
  ChevronRightIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'Users'>;

type UserTabKey = 'all' | 'buyers' | 'owners';
type RoleChipKey = 'ALL' | 'BUYER' | 'TENANT' | 'OWNER' | 'AGENT' | 'BUILDER';
type ActiveModalKind = 'actions' | 'edit' | 'activity' | null;

interface RegisteredWebsiteUser {
  id: number;
  user_uid: string;
  name: string;
  mobile: string | null;
  email: string | null;
  city: string | null;
  gender: string | null;
  user_role: string;
  provider: string;
  is_active: boolean;
  property_count: number;
  lead_count: number;
  created_at: string | null;
}

interface UserActivityProperty {
  property_id: number;
  propertyid_no: string;
  title: string;
  location: string;
  expected_price: number;
  status: string;
}

interface UserActivityLead {
  lead_id: string;
  source: string;
  lead_type: string;
  stage: string;
  preferred_locality: string | null;
  created_at: string | null;
}

interface UserActivityData {
  user: {
    id: number;
    user_uid: string;
    name: string;
    mobile: string | null;
    email: string | null;
    user_role: string;
  };
  properties: UserActivityProperty[];
  leads: UserActivityLead[];
}

const SELLER_ROLES = new Set(['OWNER', 'AGENT', 'BUILDER']);
const USER_ROLES_LIST = ['BUYER', 'TENANT', 'OWNER', 'AGENT', 'BUILDER'] as const;

function isSellerUser(u: RegisteredWebsiteUser): boolean {
  return SELLER_ROLES.has((u.user_role || '').toUpperCase()) || (u.property_count || 0) > 0;
}

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function extractApiError(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  if (typeof err?.message === 'string' && err.message.trim()) return err.message.trim();
  return fallback;
}

function resolveUserTabFromRole(initialRole?: string): UserTabKey | null {
  if (!initialRole) return null;
  const r = initialRole.trim().toUpperCase();
  if (r === 'BUYER_GROUP' || r === 'BUYER' || r === 'TENANT') return 'buyers';
  if (r === 'SELLER_GROUP' || r === 'OWNER' || r === 'AGENT' || r === 'BUILDER') return 'owners';
  return null;
}

export const UsersScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canAccessModule = useMemo(() => canAccessNavItem(user, 'USERS'), [user]);
  const canViewBuyers = useMemo(
    () => isSuperAdmin(user) || hasSubmenuAccess(user, 'users', 'menu_buyers', ['view', 'manage']),
    [user]
  );
  const canViewOwners = useMemo(
    () => isSuperAdmin(user) || hasSubmenuAccess(user, 'users', 'menu_owners', ['view', 'manage']),
    [user]
  );
  const canManage = useMemo(
    () => isSuperAdmin(user) || hasPermission(user, 'users', 'manage'),
    [user]
  );
  const canViewAny = useMemo(
    () => isSuperAdmin(user) || hasPermission(user, 'users', 'view') || canManage,
    [user, canManage]
  );
  const canOpenProperty = useMemo(
    () =>
      isSuperAdmin(user) ||
      hasPermission(user, 'properties', 'post_listing') ||
      hasPermission(user, 'properties', 'verify'),
    [user]
  );
  const canOpenLead = useMemo(() => canAccessNavItem(user, 'LEADS'), [user]);

  const allowedTabs = useMemo<Array<{ key: UserTabKey; label: string }>>(() => {
    const tabs: Array<{ key: UserTabKey; label: string }> = [];
    if (canViewBuyers && canViewOwners) {
      tabs.push({ key: 'all', label: 'All Users' });
    }
    if (canViewBuyers) {
      tabs.push({ key: 'buyers', label: 'Buyers' });
    }
    if (canViewOwners) {
      tabs.push({ key: 'owners', label: 'Owners & Sellers' });
    }
    return tabs;
  }, [canViewBuyers, canViewOwners]);

  const initialTab = useMemo<UserTabKey>(() => {
    const fromParam = resolveUserTabFromRole(route.params?.initialRole);
    if (fromParam && allowedTabs.some((t) => t.key === fromParam)) {
      return fromParam;
    }
    return allowedTabs[0]?.key ?? 'all';
  }, [route.params?.initialRole, allowedTabs]);

  const [activeTab, setActiveTab] = useState<UserTabKey>(initialTab);
  const [roleChip, setRoleChip] = useState<RoleChipKey>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [users, setUsers] = useState<RegisteredWebsiteUser[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [roleCounts, setRoleCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Modal state
  const [activeModal, setActiveModal] = useState<ActiveModalKind>(null);
  const [selectedUser, setSelectedUser] = useState<RegisteredWebsiteUser | null>(null);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editRole, setEditRole] = useState<string>('BUYER');
  const [editActive, setEditActive] = useState<boolean>(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Activity modal state
  const [activityData, setActivityData] = useState<UserActivityData | null>(null);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  // Refs for stable focus, monotonic request ordering, and deferred modals
  const listRequestIdRef = useRef(0);
  const activityRequestIdRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const isFirstFocusRef = useRef(true);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.some((t) => t.key === activeTab)) {
      setActiveTab(allowedTabs[0].key);
      setRoleChip('ALL');
    }
  }, [allowedTabs, activeTab]);

  const scheduleAfterModalClose = useCallback((fn: () => void) => {
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      fn();
    }, 220);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchUsers = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessModule || !canViewAny || allowedTabs.length === 0) {
        setLoading(false);
        return;
      }

      const reqId = ++listRequestIdRef.current;
      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedOnceRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const params: Record<string, string | number> = { limit: 250 };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }
        if (roleChip !== 'ALL') {
          params.role = roleChip;
        }

        const res = await apiClient.get(ADMIN_ENDPOINTS.USERS.LIST, { params });
        if (reqId !== listRequestIdRef.current) return;

        const payload = res.data || {};
        const list = safeList<RegisteredWebsiteUser>(payload, ['items', 'users', 'data']);
        setUsers(list);
        setTotalUsers(typeof payload.total === 'number' ? payload.total : list.length);
        if (payload.role_counts && typeof payload.role_counts === 'object') {
          setRoleCounts(payload.role_counts);
        }
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (reqId !== listRequestIdRef.current) return;
        setError(extractApiError(err, 'Unable to load registered users. Pull down to retry.'));
      } finally {
        if (reqId === listRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canAccessModule, canViewAny, allowedTabs.length, debouncedSearch, roleChip]
  );

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const fetchUsersRef = useRef(fetchUsers);
  fetchUsersRef.current = fetchUsers;

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      fetchUsersRef.current({ silent: true });
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchUsers({ isRefresh: true });
  }, [fetchUsers]);

  const handleTabChange = useCallback((tab: UserTabKey) => {
    setActiveTab(tab);
    setRoleChip('ALL');
  }, []);

  const visibleUsers = useMemo(() => {
    if (activeTab === 'owners') {
      return users.filter(isSellerUser);
    }
    if (activeTab === 'buyers') {
      return users.filter((u) => !isSellerUser(u));
    }
    return users;
  }, [users, activeTab]);

  const kpis = useMemo(() => {
    const buyersCount = (roleCounts.BUYER || 0) + (roleCounts.TENANT || 0);
    const ownersCount =
      (roleCounts.OWNER || 0) + (roleCounts.AGENT || 0) + (roleCounts.BUILDER || 0);
    const activeVisible = visibleUsers.filter((u) => u.is_active).length;
    return {
      total: totalUsers || users.length,
      buyersCount,
      ownersCount,
      activeVisible,
    };
  }, [roleCounts, totalUsers, users.length, visibleUsers]);

  const roleChips = useMemo<FilterChipItem<RoleChipKey>[]>(() => {
    if (activeTab === 'buyers') {
      return [
        { key: 'ALL', label: 'All Buyers' },
        { key: 'BUYER', label: 'Buyer', count: roleCounts.BUYER },
        { key: 'TENANT', label: 'Tenant', count: roleCounts.TENANT },
      ];
    }
    if (activeTab === 'owners') {
      return [
        { key: 'ALL', label: 'All Sellers' },
        { key: 'OWNER', label: 'Owner', count: roleCounts.OWNER },
        { key: 'AGENT', label: 'Agent', count: roleCounts.AGENT },
        { key: 'BUILDER', label: 'Builder', count: roleCounts.BUILDER },
      ];
    }
    return [
      { key: 'ALL', label: 'All Roles', count: totalUsers || users.length },
      { key: 'BUYER', label: 'Buyer', count: roleCounts.BUYER },
      { key: 'TENANT', label: 'Tenant', count: roleCounts.TENANT },
      { key: 'OWNER', label: 'Owner', count: roleCounts.OWNER },
      { key: 'AGENT', label: 'Agent', count: roleCounts.AGENT },
      { key: 'BUILDER', label: 'Builder', count: roleCounts.BUILDER },
    ];
  }, [activeTab, roleCounts, totalUsers, users.length]);

  const handleCall = useCallback((rawPhone?: string | null) => {
    if (!isDialablePhone(rawPhone)) {
      Alert.alert('Phone Unavailable', 'A valid phone number is not available for this user.');
      return;
    }
    const url = buildTelUrl(rawPhone);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Unable to Dial', 'Could not open the phone dialer on this device.');
    });
  }, []);

  const handleWhatsApp = useCallback((u: RegisteredWebsiteUser) => {
    if (!isDialablePhone(u.mobile)) {
      Alert.alert('WhatsApp Unavailable', 'A valid mobile number is required to start WhatsApp.');
      return;
    }
    const greeting = `Hi ${u.name || ''}, reaching out from Propira Support.`.trim();
    const url = buildWhatsAppUrl(u.mobile, greeting);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Unable to Open WhatsApp', 'WhatsApp could not be opened on this device.');
    });
  }, []);

  const handleToggleStatus = useCallback(
    async (u: RegisteredWebsiteUser) => {
      if (!canManage || togglingId === u.id) return;
      const nextActive = !u.is_active;
      setTogglingId(u.id);
      try {
        await apiClient.patch(ADMIN_ENDPOINTS.USERS.UPDATE.replace(':id', String(u.id)), {
          is_active: nextActive,
        });
        setUsers((prev) =>
          prev.map((item) => (item.id === u.id ? { ...item, is_active: nextActive } : item))
        );
      } catch (err) {
        Alert.alert('Status Update Failed', extractApiError(err, 'Could not update user status.'));
      } finally {
        setTogglingId(null);
      }
    },
    [canManage, togglingId]
  );

  const openEditModal = useCallback((u: RegisteredWebsiteUser) => {
    setSelectedUser(u);
    setEditName(u.name || '');
    setEditEmail(u.email || '');
    setEditCity(u.city || 'Alwar, Rajasthan');
    setEditRole((u.user_role || 'BUYER').toUpperCase());
    setEditActive(Boolean(u.is_active));
    setActiveModal('edit');
  }, []);

  const handleSaveEdit = useCallback(async () => {
    if (!selectedUser || !canManage) return;
    if (!editName.trim()) {
      Alert.alert('Validation', 'Name is required.');
      return;
    }
    setSavingEdit(true);
    try {
      await apiClient.patch(
        ADMIN_ENDPOINTS.USERS.UPDATE.replace(':id', String(selectedUser.id)),
        {
          name: editName.trim(),
          email: editEmail.trim(),
          city: editCity.trim(),
          user_role: editRole,
          is_active: editActive,
        }
      );
      setActiveModal(null);
      setSelectedUser(null);
      await fetchUsers({ silent: true });
    } catch (err) {
      Alert.alert('Update Failed', extractApiError(err, 'Could not save user changes.'));
    } finally {
      setSavingEdit(false);
    }
  }, [selectedUser, canManage, editName, editEmail, editCity, editRole, editActive, fetchUsers]);

  const confirmDeleteUser = useCallback(
    (u: RegisteredWebsiteUser) => {
      if (!canManage) return;
      Alert.alert(
        'Delete Registered User',
        `Soft-delete "${u.name}" (${u.user_uid})? Their account will be deactivated.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await apiClient.delete(ADMIN_ENDPOINTS.USERS.DELETE.replace(':id', String(u.id)));
                setUsers((prev) => prev.filter((item) => item.id !== u.id));
                setTotalUsers((prev) => Math.max(0, prev - 1));
              } catch (err) {
                Alert.alert('Delete Failed', extractApiError(err, 'Could not delete user.'));
              }
            },
          },
        ]
      );
    },
    [canManage]
  );

  const openActivityModal = useCallback(async (u: RegisteredWebsiteUser) => {
    const reqId = ++activityRequestIdRef.current;
    setSelectedUser(u);
    setActivityData(null);
    setActivityError(null);
    setLoadingActivity(true);
    setActiveModal('activity');

    try {
      const res = await apiClient.get(
        ADMIN_ENDPOINTS.USERS.ACTIVITY.replace(':id', String(u.id))
      );
      if (reqId !== activityRequestIdRef.current) return;
      setActivityData(res.data as UserActivityData);
    } catch (err) {
      if (reqId !== activityRequestIdRef.current) return;
      setActivityError(extractApiError(err, 'Could not load submitted properties & leads.'));
    } finally {
      if (reqId === activityRequestIdRef.current) {
        setLoadingActivity(false);
      }
    }
  }, []);

  const openActionsSheet = useCallback((u: RegisteredWebsiteUser) => {
    setSelectedUser(u);
    setActiveModal('actions');
  }, []);

  const actionSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedUser) return [];
    const options: ActionSheetOption[] = [
      {
        key: 'activity',
        label: 'View Properties & Leads',
        subtitle: `${selectedUser.property_count} properties • ${selectedUser.lead_count} leads`,
        icon: <EyeIcon size={18} color={colors.textPrimary} />,
        onPress: () => {
          const target = selectedUser;
          setActiveModal(null);
          scheduleAfterModalClose(() => {
            void openActivityModal(target);
          });
        },
      },
    ];

    if (canManage) {
      options.push(
        {
          key: 'toggle',
          label: selectedUser.is_active ? 'Deactivate Account' : 'Activate Account',
          subtitle: selectedUser.is_active
            ? 'Suspend website sign-in for this user'
            : 'Restore active website access',
          icon: <CheckCircleIcon size={18} color={selectedUser.is_active ? '#B45309' : colors.success} />,
          onPress: () => {
            const target = selectedUser;
            setActiveModal(null);
            void handleToggleStatus(target);
          },
        },
        {
          key: 'edit',
          label: 'Edit Profile & Role',
          subtitle: `Update name, email, city or role (${selectedUser.user_role})`,
          icon: <UserOutlineIcon size={18} color={colors.primary} />,
          onPress: () => {
            const target = selectedUser;
            setActiveModal(null);
            scheduleAfterModalClose(() => {
              openEditModal(target);
            });
          },
        },
        {
          key: 'delete',
          label: 'Delete User',
          subtitle: 'Soft delete and deactivate account',
          icon: <TrashIcon size={18} color={colors.primary} />,
          destructive: true,
          onPress: () => {
            const target = selectedUser;
            setActiveModal(null);
            scheduleAfterModalClose(() => {
              confirmDeleteUser(target);
            });
          },
        }
      );
    }

    return options;
  }, [
    selectedUser,
    canManage,
    scheduleAfterModalClose,
    openActivityModal,
    handleToggleStatus,
    openEditModal,
    confirmDeleteUser,
  ]);

  const renderUserCard = useCallback(
    ({ item }: { item: RegisteredWebsiteUser }) => {
      const canDial = isDialablePhone(item.mobile);
      const seller = isSellerUser(item);
      const isToggling = togglingId === item.id;

      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardIdentity}>
              <View style={styles.uidRow}>
                <View style={styles.uidPill}>
                  <Text style={styles.uidText}>{item.user_uid || `USR-${item.id}`}</Text>
                </View>
                <View style={[styles.rolePill, seller ? styles.rolePillSeller : styles.rolePillBuyer]}>
                  <Text
                    style={[
                      styles.rolePillText,
                      seller ? styles.rolePillSellerText : styles.rolePillBuyerText,
                    ]}
                  >
                    {(item.user_role || 'BUYER').toUpperCase()}
                  </Text>
                </View>
              </View>

              <Text style={styles.userName} numberOfLines={1}>
                {item.name || 'Unnamed User'}
              </Text>
            </View>

            <StatusBadge
              label={item.is_active ? 'Active' : 'Inactive'}
              tone={item.is_active ? 'success' : 'danger'}
              size="sm"
            />
          </View>

          <View style={styles.metaGrid}>
            <Text style={styles.metaLine} numberOfLines={1}>
              {item.mobile || 'No phone'}
              {item.email ? `  •  ${item.email}` : ''}
            </Text>
            <Text style={styles.metaSubLine} numberOfLines={1}>
              {item.city || 'Alwar, Rajasthan'}  •  Joined {formatRelativeDate(item.created_at)}
              {item.provider ? `  •  ${item.provider}` : ''}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => void openActivityModal(item)}
            style={styles.activityStrip}
          >
            <View style={styles.activityCounts}>
              <Text style={styles.propCountText}>{item.property_count || 0} Properties</Text>
              <Text style={styles.activityDivider}>|</Text>
              <Text style={styles.leadCountText}>{item.lead_count || 0} Leads</Text>
            </View>
            <View style={styles.viewActivityRow}>
              <Text style={styles.viewActivityLabel}>Activity</Text>
              <ChevronRightIcon size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.cardActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!canDial}
              onPress={() => handleCall(item.mobile)}
              style={[styles.actionBtn, !canDial && styles.actionBtnDisabled]}
            >
              <PhoneIcon size={15} color={canDial ? colors.primary : colors.textMuted} />
              <Text style={[styles.actionBtnText, !canDial && styles.actionBtnTextDisabled]}>
                Call
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!canDial}
              onPress={() => handleWhatsApp(item)}
              style={[styles.actionBtn, styles.waBtn, !canDial && styles.actionBtnDisabled]}
            >
              <MessageSquareIcon size={15} color={canDial ? colors.success : colors.textMuted} />
              <Text
                style={[
                  styles.actionBtnText,
                  styles.waBtnText,
                  !canDial && styles.actionBtnTextDisabled,
                ]}
              >
                WhatsApp
              </Text>
            </TouchableOpacity>

            {canManage ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isToggling}
                onPress={() => void handleToggleStatus(item)}
                style={[
                  styles.actionBtn,
                  item.is_active ? styles.deactivateBtn : styles.activateBtn,
                ]}
              >
                {isToggling ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text
                    style={[
                      styles.actionBtnText,
                      item.is_active ? styles.deactivateBtnText : styles.activateBtnText,
                    ]}
                  >
                    {item.is_active ? 'Deactivate' : 'Activate'}
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openActionsSheet(item)}
              style={styles.moreBtn}
              accessibilityLabel="User options"
            >
              <LayersIcon size={16} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [
      togglingId,
      canManage,
      openActivityModal,
      handleCall,
      handleWhatsApp,
      handleToggleStatus,
      openActionsSheet,
    ]
  );

  if (!canAccessModule || !canViewAny || allowedTabs.length === 0) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Registered Users"
          subtitle="Access Restricted"
          showBack
          onBack={() => navigation.goBack()}
        />
        <View style={styles.centerWrap}>
          <EmptyState
            icon={<LockIcon size={26} color={colors.primary} />}
            title="Permission Required"
            description="Your role does not have access to the Registered Users directory."
            actionLabel="Go Back"
            onAction={() => navigation.goBack()}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
      <ScreenHeader
        title="Registered Users"
        subtitle={`${visibleUsers.length} of ${kpis.total} website users`}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={handleRefresh}
            activeOpacity={0.75}
            style={styles.headerRefreshBtn}
            accessibilityLabel="Refresh users"
          >
            <RotateCcwIcon size={18} color={colors.primary} />
          </TouchableOpacity>
        }
      />

      {allowedTabs.length > 1 ? (
        <View style={styles.tabBarWrap}>
          <View style={styles.tabBar}>
            {allowedTabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  activeOpacity={0.82}
                  onPress={() => handleTabChange(tab.key)}
                  style={[styles.tabPill, isActive && styles.tabPillActive]}
                >
                  <Text
                    style={[styles.tabPillText, isActive && styles.tabPillTextActive]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder="Search name, phone, email, UID, city..."
        />
      </View>

      <FilterChipBar
        items={roleChips}
        selectedKey={roleChip}
        onSelect={setRoleChip}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={17} color={colors.primary} />
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryPill}>
            <Text style={styles.retryPillText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !hasLoadedOnceRef.current ? (
        <View style={styles.centerWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading registered users...</Text>
        </View>
      ) : (
        <FlatList
          data={visibleUsers}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderUserCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.kpiRow}>
              <StatCard
                label="Total Users"
                value={kpis.total}
                icon={<UsersIcon size={16} color={colors.primary} />}
                accentColor={colors.primary}
                style={styles.kpiCard}
              />
              {canViewBuyers ? (
                <StatCard
                  label="Buyers & Tenants"
                  value={kpis.buyersCount}
                  accentColor={colors.success}
                  style={styles.kpiCard}
                />
              ) : null}
              {canViewOwners ? (
                <StatCard
                  label="Owners & Sellers"
                  value={kpis.ownersCount}
                  accentColor={colors.accent}
                  style={styles.kpiCard}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon={<UsersIcon size={26} color={colors.primary} />}
              title="No Users Found"
              description={
                debouncedSearch || roleChip !== 'ALL'
                  ? 'No registered website users match your current search or role filter.'
                  : 'No registered website users are available yet.'
              }
              actionLabel={debouncedSearch || roleChip !== 'ALL' ? 'Reset Filters' : undefined}
              onAction={
                debouncedSearch || roleChip !== 'ALL'
                  ? () => {
                      setSearchInput('');
                      setDebouncedSearch('');
                      setRoleChip('ALL');
                    }
                  : undefined
              }
            />
          }
        />
      )}

      {/* User Quick Actions Sheet */}
      <ActionSheetModal
        visible={activeModal === 'actions'}
        onClose={() => setActiveModal(null)}
        title={selectedUser?.name || 'User Actions'}
        subtitle={
          selectedUser
            ? `${selectedUser.user_uid} • ${selectedUser.user_role} • ${
                selectedUser.is_active ? 'Active' : 'Inactive'
              }`
            : undefined
        }
        options={actionSheetOptions}
      />

      {/* Edit User Sheet */}
      <ActionSheetModal
        visible={activeModal === 'edit'}
        onClose={() => setActiveModal(null)}
        title={selectedUser ? `Edit ${selectedUser.user_uid}` : 'Edit User'}
        subtitle="Update user profile, role & account status"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Full Name *</Text>
          <TextInput
            value={editName}
            onChangeText={setEditName}
            placeholder="Full Name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Email Address</Text>
          <TextInput
            value={editEmail}
            onChangeText={setEditEmail}
            placeholder="email@example.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>City</Text>
          <TextInput
            value={editCity}
            onChangeText={setEditCity}
            placeholder="Alwar, Rajasthan"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Account Role</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.roleSelectRow}
          >
            {USER_ROLES_LIST.map((r) => {
              const selected = editRole === r;
              return (
                <TouchableOpacity
                  key={r}
                  onPress={() => setEditRole(r)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text style={[styles.selectChipText, selected && styles.selectChipTextActive]}>
                    {r}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.switchTitle}>Account Active</Text>
              <Text style={styles.switchSubtitle}>Allow this user to sign in on Propira</Text>
            </View>
            <Switch
              value={editActive}
              onValueChange={setEditActive}
              trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
              thumbColor={editActive ? colors.primary : '#F8FAFC'}
            />
          </View>

          <View style={styles.formButtons}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setActiveModal(null)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={savingEdit}
              onPress={() => void handleSaveEdit()}
              style={[styles.submitBtn, savingEdit && styles.submitBtnDisabled]}
            >
              {savingEdit ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.submitBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* User Activity Sheet */}
      <ActionSheetModal
        visible={activeModal === 'activity'}
        onClose={() => setActiveModal(null)}
        title={selectedUser ? `${selectedUser.name}` : 'User Activity'}
        subtitle={
          selectedUser
            ? `${selectedUser.user_uid} • Submitted Properties & Leads`
            : undefined
        }
      >
        {loadingActivity ? (
          <View style={styles.activityLoading}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Loading activity...</Text>
          </View>
        ) : activityError ? (
          <View style={styles.errorBanner}>
            <AlertCircleIcon size={16} color={colors.primary} />
            <Text style={styles.errorBannerText}>{activityError}</Text>
          </View>
        ) : activityData ? (
          <View style={styles.activityBody}>
            <Text style={styles.sectionHeading}>
              Submitted Properties ({activityData.properties.length})
            </Text>
            {activityData.properties.length === 0 ? (
              <Text style={styles.emptyActivityText}>No properties submitted yet.</Text>
            ) : (
              activityData.properties.map((p) => (
                <TouchableOpacity
                  key={p.property_id}
                  activeOpacity={canOpenProperty ? 0.78 : 1}
                  disabled={!canOpenProperty}
                  onPress={() => {
                    setActiveModal(null);
                    scheduleAfterModalClose(() => {
                      navigation.navigate('PropertyForm', {
                        propertyId: p.property_id,
                        mode: 'edit',
                      });
                    });
                  }}
                  style={styles.activityItemCard}
                >
                  <View style={styles.activityItemMain}>
                    <Text style={styles.activityItemTitle} numberOfLines={1}>
                      {p.title} ({p.propertyid_no})
                    </Text>
                    <Text style={styles.activityItemMeta} numberOfLines={1}>
                      {p.location || '—'} • {formatInrPrice(p.expected_price)} • {p.status}
                    </Text>
                  </View>
                  {canOpenProperty ? <ChevronRightIcon size={16} color={colors.primary} /> : null}
                </TouchableOpacity>
              ))
            )}

            <Text style={[styles.sectionHeading, { marginTop: 12 }]}>
              Submitted Leads ({activityData.leads.length})
            </Text>
            {activityData.leads.length === 0 ? (
              <Text style={styles.emptyActivityText}>No leads submitted yet.</Text>
            ) : (
              activityData.leads.map((l) => (
                <TouchableOpacity
                  key={l.lead_id}
                  activeOpacity={canOpenLead ? 0.78 : 1}
                  disabled={!canOpenLead}
                  onPress={() => {
                    setActiveModal(null);
                    scheduleAfterModalClose(() => {
                      navigation.navigate('LeadDetail', { leadId: l.lead_id });
                    });
                  }}
                  style={styles.activityItemCard}
                >
                  <View style={styles.activityItemMain}>
                    <Text style={styles.activityItemTitle} numberOfLines={1}>
                      {l.lead_id} • {l.lead_type} ({l.stage})
                    </Text>
                    <Text style={styles.activityItemMeta} numberOfLines={1}>
                      Source: {l.source}
                      {l.preferred_locality ? ` • ${l.preferred_locality}` : ''}
                    </Text>
                  </View>
                  {canOpenLead ? <ChevronRightIcon size={16} color={colors.primary} /> : null}
                </TouchableOpacity>
              ))
            )}
          </View>
        ) : null}
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  headerRefreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBarWrap: {
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tabPillActive: {
    backgroundColor: colors.primary,
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  tabPillTextActive: {
    color: colors.textWhite,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 2,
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
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  retryPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textWhite,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  kpiCard: {
    flex: 1,
    minHeight: 88,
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardIdentity: {
    flex: 1,
    gap: 4,
  },
  uidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  uidPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  uidText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rolePillSeller: {
    backgroundColor: '#FEF2F2',
  },
  rolePillBuyer: {
    backgroundColor: '#EFF6FF',
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  rolePillSellerText: {
    color: colors.primary,
  },
  rolePillBuyerText: {
    color: '#1D4ED8',
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
  },
  metaGrid: {
    gap: 3,
  },
  metaLine: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  metaSubLine: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  activityStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  activityCounts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  propCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  activityDivider: {
    fontSize: 12,
    color: colors.textMuted,
  },
  leadCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  viewActivityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewActivityLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  waBtn: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },
  deactivateBtn: {
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  activateBtn: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },
  actionBtnDisabled: {
    borderColor: colors.border,
    backgroundColor: colors.borderLight,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  waBtnText: {
    color: '#15803D',
  },
  deactivateBtnText: {
    color: '#B45309',
  },
  activateBtnText: {
    color: '#15803D',
  },
  actionBtnTextDisabled: {
    color: colors.textMuted,
  },
  moreBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formWrap: {
    gap: 10,
    paddingBottom: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.textPrimary,
  },
  roleSelectRow: {
    gap: 8,
    paddingVertical: 2,
  },
  selectChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  selectChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  selectChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  selectChipTextActive: {
    color: colors.textWhite,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 4,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  switchSubtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  formButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  submitBtn: {
    flex: 1.4,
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
    fontSize: 14,
    fontWeight: '700',
    color: colors.textWhite,
  },
  activityLoading: {
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityBody: {
    gap: 8,
    paddingBottom: 8,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  emptyActivityText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  activityItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  activityItemMain: {
    flex: 1,
    gap: 2,
  },
  activityItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  activityItemMeta: {
    fontSize: 11,
    color: colors.textSecondary,
  },
});

export default UsersScreen;
