import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, hasSubmenuAccess } from '../../utils/permissions';
import { formatRelativeDate, safeList } from '../../utils/formatters';
import {
  ScreenHeader,
  DARK_BRAND_BG,
  SearchBar,
  StatusBadge,
  EmptyState,
} from '../../components/ui';
import { TrashIcon, AlertCircleIcon } from '../../components/CrmIcons';
import { ClockIcon, RotateCcwIcon } from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

interface RecycledProperty {
  id?: number | string;
  property_id: string | number;
  title?: string | null;
  recycled_at?: string | null;
}

export const RecycleBinScreen: React.FC<any> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canViewRecycleBin =
    hasPermission(user, 'properties', 'recycle_bin') ||
    hasSubmenuAccess(user, 'properties', 'menu_deleted', ['recycle_bin']);
  const canRestore = hasPermission(user, 'properties', 'recycle_bin');

  const [items, setItems] = useState<RecycledProperty[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasFocusedOnceRef = useRef(false);

  const fetchRecycleBin = useCallback(
    async (isRefresh = false) => {
      if (!canViewRecycleBin) {
        setLoading(false);
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await apiClient.get(ADMIN_ENDPOINTS.RECYCLE_BIN.LIST);
        const list = safeList<RecycledProperty>(res.data, ['items', 'properties', 'data']);
        setItems(list);
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to fetch recycle bin listings.';
        setError(String(detail));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canViewRecycleBin]
  );

  useEffect(() => {
    fetchRecycleBin(false);
  }, [fetchRecycleBin]);

  const fetchRef = useRef(fetchRecycleBin);
  fetchRef.current = fetchRecycleBin;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const code = String(item.property_id ?? item.id ?? '').toLowerCase();
      const title = String(item.title ?? '').toLowerCase();
      return code.includes(q) || title.includes(q);
    });
  }, [items, search]);

  const handleRestore = useCallback(
    (item: RecycledProperty) => {
      if (!canRestore) {
        Alert.alert('Permission Denied', 'You do not have permission to restore listings.');
        return;
      }
      const targetId = String(item.property_id || item.id || '');
      if (!targetId) return;

      Alert.alert(
        'Restore Property?',
        `Restore ${targetId}${item.title ? ` (${item.title})` : ''} back to active inventory?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: async () => {
              setRestoringKey(targetId);
              try {
                const url = ADMIN_ENDPOINTS.RECYCLE_BIN.RESTORE.replace(
                  ':id',
                  encodeURIComponent(targetId)
                );
                await apiClient.post(url);
                Alert.alert('Restored', `Property ${targetId} restored successfully.`);
                fetchRecycleBin(true);
              } catch (err: any) {
                const detail =
                  err?.response?.data?.detail ||
                  err?.message ||
                  'Failed to restore property.';
                Alert.alert('Restore Failed', String(detail));
              } finally {
                setRestoringKey(null);
              }
            },
          },
        ]
      );
    },
    [canRestore, fetchRecycleBin]
  );

  const renderItem = useCallback(
    ({ item }: { item: RecycledProperty }) => {
      const targetId = String(item.property_id || item.id || '');
      const isRestoring = restoringKey === targetId;

      return (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.codePill}>
              <TrashIcon size={14} color={colors.primary} />
              <Text style={styles.codeText}>{targetId}</Text>
            </View>
            <StatusBadge label="Deleted" tone="danger" size="sm" />
          </View>

          <Text style={styles.titleText} numberOfLines={2}>
            {item.title || 'Untitled Deleted Listing'}
          </Text>

          <View style={styles.footerRow}>
            <View style={styles.dateRow}>
              <ClockIcon size={13} color={colors.textSecondary} />
              <Text style={styles.dateText}>
                Recycled {formatRelativeDate(item.recycled_at)}
              </Text>
            </View>

            {canRestore ? (
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={isRestoring}
                onPress={() => handleRestore(item)}
                style={[styles.restoreBtn, isRestoring && styles.restoreBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel={`Restore ${targetId}`}
              >
                {isRestoring ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <RotateCcwIcon size={14} color="#FFFFFF" />
                    <Text style={styles.restoreBtnText}>Restore</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      );
    },
    [restoringKey, canRestore, handleRestore]
  );

  if (!canViewRecycleBin) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Recycle Bin"
          subtitle="Deleted Inventory"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have recycle bin permissions. Contact your administrator."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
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
        title="Recycle Bin"
        subtitle={`${items.length} soft-deleted ${items.length === 1 ? 'listing' : 'listings'}`}
        showBack
        onBack={() => navigation.goBack()}
      />

      <View style={styles.bodySheet}>
      {/* Retention Safeguard Notice */}
      <View style={styles.noticeBanner}>
        <AlertCircleIcon size={16} color="#B45309" />
        <Text style={styles.noticeText}>
          Auto-purge safeguard active (30 days retention). Restore any listing with 1 tap.
        </Text>
      </View>

      <View style={styles.searchWrap}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search deleted property code or title..."
        />
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => fetchRecycleBin(false)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !refreshing ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading recycle bin...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item, idx) => String(item.id ?? item.property_id ?? idx)}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchRecycleBin(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="Recycle Bin is Empty"
              description={
                search.trim()
                  ? `No deleted properties matched "${search.trim()}".`
                  : 'All property listings are currently active or archived.'
              }
              icon={<TrashIcon size={26} color={colors.primary} />}
              actionLabel="Refresh"
              onAction={() => fetchRecycleBin(true)}
            />
          }
        />
      )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  noticeBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    fontWeight: '500',
    lineHeight: 17,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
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
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    ...shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  codeText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  titleText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 10,
    lineHeight: 20,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 10,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  dateText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.primary,
    gap: 6,
  },
  restoreBtnDisabled: {
    opacity: 0.65,
  },
  restoreBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
});

export default RecycleBinScreen;
