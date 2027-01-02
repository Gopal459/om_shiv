import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Linking,
  Alert,
  StatusBar,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polyline, Rect } from 'react-native-svg';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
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
  EmptyState,
  ActionSheetModal,
} from '../../components/ui';
import {
  PhoneIcon,
  MapPinIcon,
  UserOutlineIcon,
  TrashIcon,
} from '../../components/CrmIcons';
import { CheckCircleIcon, ClockIcon } from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type VerificationQueueTab = 'new_assign' | 'verification_done' | 'request_live';

interface VerificationProperty {
  property_id: number;
  propertyid_no?: string | null;
  property_type?: number | null;
  title?: string | null;
  expected_price?: number | null;
  sublocality_address?: string | null;
  location?: string | null;
  source_owner_name?: string | null;
  source_owner_mobile?: string | null;
  verified_status?: number | null;
  is_active?: number | null;
  created_date?: string | null;
  area?: string | number | null;
  super_area?: string | number | null;
  carpet_area?: string | number | null;
}

interface VerificationChecks {
  ownerContact: boolean;
  locationVerified: boolean;
  areaConfirmed: boolean;
  priceRealistic: boolean;
  photosGenuine: boolean;
  ownershipDocs: boolean;
}

const INITIAL_CHECKS: VerificationChecks = {
  ownerContact: false,
  locationVerified: false,
  areaConfirmed: false,
  priceRealistic: false,
  photosGenuine: false,
  ownershipDocs: false,
};

const CHECKLIST_STEPS: Array<{ key: keyof VerificationChecks; step: string; label: string }> = [
  {
    key: 'ownerContact',
    step: 'Step 1',
    label: 'Owner / Seller telephonic contact confirmed',
  },
  {
    key: 'locationVerified',
    step: 'Step 2',
    label: 'City, locality & address verified',
  },
  {
    key: 'areaConfirmed',
    step: 'Step 3',
    label: 'Super / Plot area & unit dimensions confirmed',
  },
  {
    key: 'priceRealistic',
    step: 'Step 4',
    label: 'Expected price & purpose (Sale / Rent / PG) realistic',
  },
  {
    key: 'photosGenuine',
    step: 'Step 5',
    label: 'Photos genuine, watermark-free & accurate',
  },
  {
    key: 'ownershipDocs',
    step: 'Step 6',
    label: 'Ownership / legal docs & UIT / RERA status checked',
  },
];

const QUEUE_TABS: FilterChipItem<VerificationQueueTab>[] = [
  { key: 'new_assign', label: 'Pending Intake' },
  { key: 'request_live', label: 'Live Requests' },
  { key: 'verification_done', label: 'Verified Queue' },
];

function isCallablePhone(raw?: string | null): boolean {
  return Boolean(raw && !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10);
}

const ShieldCheckIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = '#4F46E5',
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

const CheckboxIcon: React.FC<{ checked: boolean }> = ({ checked }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="5"
      fill={checked ? '#4F46E5' : 'none'}
      stroke={checked ? '#4F46E5' : '#94A3B8'}
      strokeWidth="2"
    />
    {checked ? (
      <Polyline
        points="8 12.5 11 15.5 16.5 9.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : null}
  </Svg>
);

export const PropertyVerificationScreen: React.FC<any> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const initialPropertyId = route?.params?.propertyId;

  const canVerify = hasPermission(user, 'properties', 'verify');
  const canApprove = hasPermission(user, 'properties', 'approve_reject');
  const canRecycle = hasPermission(user, 'properties', 'recycle_bin');
  const hasAccess = canVerify || canApprove;

  const [activeTab, setActiveTab] = useState<VerificationQueueTab>('new_assign');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<VerificationProperty[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 7-step modal state
  const [selectedProp, setSelectedProp] = useState<VerificationProperty | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [checks, setChecks] = useState<VerificationChecks>(INITIAL_CHECKS);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasFocusedOnceRef = useRef(false);
  const handledInitialPropRef = useRef(false);
  const activeTabRef = useRef<VerificationQueueTab>(activeTab);
  const debouncedSearchRef = useRef<string>(debouncedSearch);

  activeTabRef.current = activeTab;
  debouncedSearchRef.current = debouncedSearch;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const openVerificationModal = useCallback((prop: VerificationProperty) => {
    setSelectedProp(prop);
    setChecks(INITIAL_CHECKS);
    setNotes('');
    setModalVisible(true);
  }, []);

  const fetchQueue = useCallback(
    async (opts?: { isRefresh?: boolean; tab?: VerificationQueueTab; search?: string }) => {
      if (!hasAccess) {
        setLoading(false);
        return;
      }

      if (opts?.isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const targetTab = opts?.tab ?? activeTabRef.current;
        const targetSearch = opts?.search ?? debouncedSearchRef.current;
        const params: Record<string, string | number> = {
          tab: targetTab,
          page: 1,
          limit: 30,
        };
        if (targetSearch) {
          params.search = targetSearch;
        }

        const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.HUB, { params });
        const rows = safeList<VerificationProperty>(res.data, ['items', 'properties', 'data']);
        setItems(rows);
        setTotal(typeof res.data?.total === 'number' ? res.data.total : rows.length);
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to load verification queue.';
        setError(String(detail));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hasAccess]
  );

  useEffect(() => {
    if (!hasAccess) return;
    fetchQueue({ tab: activeTab, search: debouncedSearch });
  }, [activeTab, debouncedSearch, hasAccess, fetchQueue]);

  // If navigated with a specific propertyId, load and open its 7-step modal automatically
  useEffect(() => {
    if (!hasAccess || !initialPropertyId || handledInitialPropRef.current) return;
    handledInitialPropRef.current = true;

    const loadSingleProperty = async () => {
      try {
        const url = ADMIN_ENDPOINTS.PROPERTIES.TBL_DETAIL.replace(
          ':id',
          String(initialPropertyId)
        );
        const res = await apiClient.get(url);
        if (res.data) {
          const d = res.data;
          openVerificationModal({
            property_id: Number(d.property_id ?? initialPropertyId),
            propertyid_no: d.propertyid_no ?? null,
            property_type: d.property_type ?? null,
            title: d.title || d.project_name || d.sublocality_address || `Property #${initialPropertyId}`,
            expected_price: d.expected_price != null ? Number(d.expected_price) : null,
            sublocality_address: d.sublocality_address ?? null,
            location: d.location ?? null,
            source_owner_name: d.source_owner_name ?? null,
            source_owner_mobile: d.source_owner_mobile ?? null,
            verified_status: d.verified_status ?? 0,
            is_active: d.is_active ?? 0,
            created_date: d.created_date ?? null,
          });
        }
      } catch {
        // Non-blocking: user still sees the queue
      }
    };

    loadSingleProperty();
  }, [hasAccess, initialPropertyId, openVerificationModal]);

  const fetchRef = useRef(fetchQueue);
  fetchRef.current = fetchQueue;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current({ isRefresh: true });
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const completedChecksCount = useMemo(
    () => Object.values(checks).filter(Boolean).length,
    [checks]
  );

  const allChecksDone = completedChecksCount === CHECKLIST_STEPS.length;

  const handleToggleCheck = useCallback((key: keyof VerificationChecks) => {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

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
      Alert.alert('No Phone Number', 'Owner mobile number is not available.');
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Cannot Call', 'Unable to open phone dialer.');
    });
  }, []);

  const handleApprove = useCallback(async () => {
    if (!selectedProp) return;
    if (!allChecksDone) {
      Alert.alert(
        'Incomplete Checklist',
        'Please complete all 6 verification steps before approving.'
      );
      return;
    }
    if (!notes.trim()) {
      Alert.alert(
        'Verification Notes Required',
        'Please enter Step 7 verification notes before approving.'
      );
      return;
    }

    setSubmitting(true);
    const code = selectedProp.propertyid_no || String(selectedProp.property_id);
    const verifyUrl = ADMIN_ENDPOINTS.VERIFICATION.VERIFY_AND_APPROVE.replace(
      ':id',
      encodeURIComponent(code)
    );
    const tblStatusUrl = ADMIN_ENDPOINTS.PROPERTIES.TBL_STATUS.replace(
      ':id',
      String(selectedProp.property_id)
    );

    let verifyApiSucceeded = false;
    let tblSyncSucceeded = false;

    try {
      try {
        await apiClient.post(verifyUrl, {
          area_confirmed: checks.areaConfirmed,
          photos_genuine_confirmed: checks.photosGenuine,
          ownership_confirmed: checks.ownershipDocs,
          approver_emp_id: user?.employee_id || 'EMP-0001',
        });
        verifyApiSucceeded = true;
      } catch (err: any) {
        // If property exists only in tbl_properties (404 on secondary table), proceed to tbl status update
        if (err?.response?.status !== 404) {
          throw err;
        }
      }

      const tblPayload: Record<string, number | string> = {
        verified_status: 1,
        document_submit: 1,
        verification_description: notes.trim(),
      };
      if (canApprove) {
        tblPayload.is_active = 1;
      }

      try {
        await apiClient.patch(tblStatusUrl, tblPayload);
        tblSyncSucceeded = true;
      } catch (err: any) {
        if (!verifyApiSucceeded) {
          throw err;
        }
      }

      if (verifyApiSucceeded || tblSyncSucceeded) {
        setModalVisible(false);
        Alert.alert(
          'Verified & Approved',
          canApprove
            ? `${code} passed 7-step verification and is now LIVE.`
            : `${code} passed 7-step verification and is queued for go-live.`
        );
        fetchQueue({ isRefresh: true });
      }
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to verify and approve property.';
      Alert.alert('Verification Failed', String(detail));
    } finally {
      setSubmitting(false);
    }
  }, [selectedProp, allChecksDone, notes, checks, user?.employee_id, canApprove, fetchQueue]);

  const handleReject = useCallback(() => {
    if (!selectedProp) return;
    if (!notes.trim()) {
      Alert.alert(
        'Rejection Reason Required',
        'Please enter the reason for rejecting this listing in Step 7 notes.'
      );
      return;
    }

    const code = selectedProp.propertyid_no || `#${selectedProp.property_id}`;
    Alert.alert(
      'Reject Verification?',
      `Mark ${code} as unverified and keep it offline?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              const tblStatusUrl = ADMIN_ENDPOINTS.PROPERTIES.TBL_STATUS.replace(
                ':id',
                String(selectedProp.property_id)
              );
              await apiClient.patch(tblStatusUrl, {
                verified_status: 0,
                is_active: 0,
                verification_description: `REJECTED: ${notes.trim()}`,
              });
              setModalVisible(false);
              Alert.alert('Listing Rejected', `${code} was rejected and kept offline.`);
              fetchQueue({ isRefresh: true });
            } catch (err: any) {
              const detail =
                err?.response?.data?.detail ||
                err?.message ||
                'Failed to reject listing.';
              Alert.alert('Action Failed', String(detail));
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  }, [selectedProp, notes, fetchQueue]);

  const chipItems: FilterChipItem<VerificationQueueTab>[] = useMemo(
    () =>
      QUEUE_TABS.map((t) => ({
        ...t,
        count: t.key === activeTab ? total : undefined,
      })),
    [activeTab, total]
  );

  const renderCard = useCallback(
    ({ item }: { item: VerificationProperty }) => {
      const code = item.propertyid_no || `PROP-${item.property_id}`;
      const typeLabel =
        item.property_type === 1 ? 'Rent' : item.property_type === 3 ? 'PG' : 'Sale';
      const locality = item.sublocality_address || item.location || 'Alwar, Rajasthan';
      const isVerified = item.verified_status === 1;

      return (
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <View style={styles.codeRow}>
              <Text style={styles.codeText}>{code}</Text>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>{typeLabel}</Text>
              </View>
            </View>
            <StatusBadge
              label={isVerified ? 'Verified' : 'Pending'}
              tone={isVerified ? 'info' : 'warning'}
              size="sm"
            />
          </View>

          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title || 'Untitled Property Listing'}
          </Text>

          <View style={styles.priceLocalityRow}>
            <Text style={styles.priceText}>{formatInrPrice(item.expected_price)}</Text>
            <View style={styles.localityRow}>
              <MapPinIcon size={13} color={colors.textSecondary} />
              <Text style={styles.localityText} numberOfLines={1}>
                {locality}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.ownerMetaRow}>
            <View style={styles.metaItem}>
              <UserOutlineIcon size={13} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.source_owner_name || 'Owner N/A'}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <ClockIcon size={13} color={colors.textMuted} />
              <Text style={styles.metaMuted}>{formatRelativeDate(item.created_date)}</Text>
            </View>
          </View>

          <View style={styles.cardActionRow}>
            {isCallablePhone(item.source_owner_mobile) ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => handleCallOwner(item.source_owner_mobile)}
                style={styles.callBtn}
              >
                <PhoneIcon size={14} color={colors.success} />
                <Text style={styles.callBtnText}>Call Owner</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              activeOpacity={0.84}
              onPress={() => openVerificationModal(item)}
              style={styles.verifyBtn}
            >
              <ShieldCheckIcon size={15} color="#FFFFFF" />
              <Text style={styles.verifyBtnText}>
                {isVerified ? 'Review & Approve' : '7-Step Verify'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [handleCallOwner, openVerificationModal]
  );

  if (!hasAccess) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Verifications"
          subtitle="7-Step Field Verification"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have verification or approval permissions for properties."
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
        title="Verifications"
        subtitle="7-Step Checklist & Go-Live"
        showBack={navigation.canGoBack()}
        onBack={() => navigation.goBack()}
        rightAction={
          canRecycle ? (
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => navigation.navigate('RecycleBin')}
              style={styles.headerIconBtn}
              accessibilityLabel="Open recycle bin"
            >
              <TrashIcon size={17} color="#FCA5A5" />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <View style={styles.topControlsSheet}>
        <View style={styles.filterWrap}>
          <FilterChipBar
            items={chipItems}
            selectedKey={activeTab}
            onSelect={(key) => setActiveTab(key)}
          />
        </View>

        <View style={styles.searchWrap}>
          <SearchBar
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search property ID, title, owner or locality..."
          />
        </View>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => fetchQueue({ isRefresh: true })} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !refreshing ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading verification queue...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.property_id)}
          renderItem={renderCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchQueue({ isRefresh: true })}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="Queue Clear"
              description={
                debouncedSearch
                  ? `No listings matched "${debouncedSearch}".`
                  : 'All properties in this verification queue have been processed.'
              }
              icon={<ShieldCheckIcon size={26} color={colors.primary} />}
              actionLabel="Refresh"
              onAction={() => fetchQueue({ isRefresh: true })}
            />
          }
        />
      )}

      {/* 7-Step Verification Checklist Modal */}
      <ActionSheetModal
        visible={modalVisible}
        onClose={() => {
          if (!submitting) setModalVisible(false);
        }}
        title="7-Step Verification"
        subtitle={
          selectedProp
            ? `${selectedProp.propertyid_no || `#${selectedProp.property_id}`} • ${selectedProp.title || ''}`
            : undefined
        }
      >
        {selectedProp ? (
          <View style={styles.modalBody}>
            {/* Property Summary Banner */}
            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryPrice}>
                  {formatInrPrice(selectedProp.expected_price)}
                </Text>
                {isCallablePhone(selectedProp.source_owner_mobile) ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => handleCallOwner(selectedProp.source_owner_mobile)}
                    style={styles.summaryCallChip}
                  >
                    <PhoneIcon size={13} color={colors.success} />
                    <Text style={styles.summaryCallText}>
                      {selectedProp.source_owner_mobile}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.summarySub} numberOfLines={2}>
                {selectedProp.source_owner_name || 'Owner N/A'} •{' '}
                {selectedProp.sublocality_address || selectedProp.location || 'Alwar, Rajasthan'}
              </Text>
            </View>

            {/* Progress Indicator */}
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>Checklist Progress</Text>
              <Text style={styles.progressCount}>
                {completedChecksCount} / {CHECKLIST_STEPS.length} Steps
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${(completedChecksCount / CHECKLIST_STEPS.length) * 100}%` },
                ]}
              />
            </View>

            {/* Steps 1-6 */}
            <View style={styles.stepsList}>
              {CHECKLIST_STEPS.map((step) => {
                const checked = checks[step.key];
                return (
                  <TouchableOpacity
                    key={step.key}
                    activeOpacity={0.8}
                    onPress={() => handleToggleCheck(step.key)}
                    style={[styles.stepRow, checked && styles.stepRowChecked]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                  >
                    <CheckboxIcon checked={checked} />
                    <View style={styles.stepTextWrap}>
                      <Text style={styles.stepNum}>{step.step}</Text>
                      <Text style={styles.stepLabel}>{step.label}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Step 7: Notes */}
            <View style={styles.notesBlock}>
              <Text style={styles.notesLabel}>Step 7: Verification / Rejection Notes *</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Enter telephonic confirmation, site visit, or document remarks..."
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                style={styles.notesInput}
              />
            </View>

            {/* Approve / Reject Footer */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={submitting}
                onPress={handleReject}
                style={[styles.rejectBtn, submitting && styles.btnDisabled]}
              >
                <Text style={styles.rejectBtnText}>Reject</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={submitting || !allChecksDone || !notes.trim()}
                onPress={handleApprove}
                style={[
                  styles.approveBtn,
                  (submitting || !allChecksDone || !notes.trim()) && styles.btnDisabled,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <CheckCircleIcon size={16} color="#FFFFFF" />
                    <Text style={styles.approveBtnText}>
                      {canApprove ? 'Verify & Go Live' : 'Complete Verification'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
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
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    ...shadows.card,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  codeText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  typePill: {
    backgroundColor: colors.borderLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 6,
    lineHeight: 20,
  },
  priceLocalityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
  },
  priceText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  localityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    justifyContent: 'flex-end',
  },
  localityText: {
    fontSize: 12,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: 10,
  },
  ownerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  metaMuted: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 6,
  },
  callBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
  },
  verifyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    gap: 6,
  },
  verifyBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalBody: {
    gap: 12,
  },
  summaryBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  summaryCallChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  summaryCallText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  summarySub: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  progressCount: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4F46E5',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.borderLight,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#4F46E5',
  },
  stepsList: {
    gap: 8,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  stepRowChecked: {
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
  },
  stepTextWrap: {
    flex: 1,
  },
  stepNum: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4F46E5',
  },
  stepLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 1,
    lineHeight: 18,
  },
  notesBlock: {
    gap: 6,
  },
  notesLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  notesInput: {
    minHeight: 76,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.textPrimary,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  rejectBtn: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  approveBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  approveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.48,
  },
});

export default PropertyVerificationScreen;
