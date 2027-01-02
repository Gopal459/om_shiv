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
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation/types';
import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { canAccessNavItem, isSuperAdmin } from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  sanitizePhone,
  formatInrPrice,
  formatRelativeDate,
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
  MessageSquareIcon,
  AlertCircleIcon,
  LogOutIcon,
} from '../../components/CrmIcons';
import {
  UsersIcon,
  ShieldCheckIcon,
  RotateCcwIcon,
  ClockIcon,
  LockIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'CPPortal'>;

type CPTabKey = 'clients' | 'listings' | 'payouts';
type ModalKind = 'add_client' | 'add_listing' | null;

interface CpPartnerInfo {
  id: number;
  partner_code: string;
  cp_type: string;
  cp_status: string;
  access_level: string;
}

interface CpClientItem {
  lead_id: string;
  name: string;
  mobile?: string | null;
  mobile_masked?: string | null;
  stage: string;
  valid_till?: string | null;
}

interface CpListingItem {
  propertyid_no: string;
  title?: string | null;
  verified_status: number;
  is_active: number;
}

interface CpPayoutItem {
  payout_code: string;
  amount: number;
  status: string;
  clawback_flag?: boolean;
  due_date?: string | null;
}

interface CpDashboardData {
  partner: CpPartnerInfo;
  clients: CpClientItem[];
  listings: CpListingItem[];
  payouts: CpPayoutItem[];
}

const PROPERTY_TYPE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 2, label: 'Sale' },
  { value: 1, label: 'Rent' },
  { value: 3, label: 'PG' },
];

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  const msg = err?.response?.data?.message || err?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export const CPPortalScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const isFranchiseeAgent =
    (user?.role || '').toUpperCase() === 'FRANCHISEE_AGENT';
  const hasPortalAccess =
    isFranchiseeAgent || isSuperAdmin(user) || canAccessNavItem(user, 'CP_PORTAL');

  const [data, setData] = useState<CpDashboardData | null>(null);
  const [activeTab, setActiveTab] = useState<CPTabKey>('clients');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [submitting, setSubmitting] = useState(false);
  const [extendingLeadId, setExtendingLeadId] = useState<string | null>(null);

  // Add Client form state
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientNote, setClientNote] = useState('');

  // Add Listing form state
  const [propTitle, setPropTitle] = useState('');
  const [propPrice, setPropPrice] = useState('');
  const [propLocality, setPropLocality] = useState('');
  const [propType, setPropType] = useState<number>(2);

  const requestSeqRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);

  const fetchMe = useCallback(
    async (isRefresh = false) => {
      if (!hasPortalAccess) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await apiClient.get<CpDashboardData>(ADMIN_ENDPOINTS.CP.ME);
        if (seq !== requestSeqRef.current) return;
        const payload = res.data;
        setData({
          partner: payload.partner,
          clients: Array.isArray(payload.clients) ? payload.clients : [],
          listings: Array.isArray(payload.listings) ? payload.listings : [],
          payouts: Array.isArray(payload.payouts) ? payload.payouts : [],
        });
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        setError(
          extractErrorMessage(err, 'Unable to load Channel Partner portal.')
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [hasPortalAccess]
  );

  useEffect(() => {
    fetchMe(false);
  }, [fetchMe]);

  const fetchRef = useRef(fetchMe);
  fetchRef.current = fetchMe;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const openTel = useCallback(async (raw?: string | null) => {
    if (!isDialablePhone(raw)) {
      Alert.alert('Phone Masked', 'Direct phone number is protected or masked.');
      return;
    }
    const url = buildTelUrl(raw);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to Call', 'Could not open phone dialer.');
    }
  }, []);

  const openWhatsApp = useCallback(
    async (raw?: string | null, clientFullName?: string | null) => {
      if (!isDialablePhone(raw)) {
        Alert.alert('Phone Masked', 'Direct phone number is protected or masked.');
        return;
      }
      const greeting = clientFullName ? `Hello ${clientFullName},` : 'Hello,';
      const url = buildWhatsAppUrl(raw, greeting);
      if (!url) return;
      try {
        await Linking.openURL(url);
      } catch {
        Alert.alert('Unable to Open WhatsApp', 'WhatsApp could not be launched.');
      }
    },
    []
  );

  const handleRegisterClient = useCallback(async () => {
    const trimmedName = clientName.trim();
    const trimmedPhone = clientPhone.trim();
    if (!trimmedName || sanitizePhone(trimmedPhone).length < 10) {
      Alert.alert('Invalid Details', 'Enter client full name and a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.CP.CLIENTS, {
        full_name: trimmedName,
        mobile: trimmedPhone,
        requirement: clientNote.trim() || undefined,
        consent_flag: true,
      });
      const body = res.data;
      if (body?.already_registered || body?.registered === false) {
        Alert.alert(
          'Already Registered',
          body?.message || body?.detail || 'This client is already protected.'
        );
        return;
      }
      setModalKind(null);
      setClientName('');
      setClientPhone('');
      setClientNote('');
      Alert.alert('Client Registered', `Client registered (${body?.lead_id || 'OK'}).`);
      fetchMe(true);
    } catch (err: any) {
      Alert.alert(
        'Registration Failed',
        extractErrorMessage(err, 'Failed to register client.')
      );
    } finally {
      setSubmitting(false);
    }
  }, [clientName, clientPhone, clientNote, fetchMe]);

  const handleExtendClient = useCallback(
    async (leadId: string) => {
      setExtendingLeadId(leadId);
      try {
        const url = ADMIN_ENDPOINTS.CP.CLIENT_EXTEND.replace(
          ':leadId',
          encodeURIComponent(leadId)
        );
        await apiClient.post(url);
        Alert.alert('Validity Extended', `Extended protection validity for ${leadId}.`);
        fetchMe(true);
      } catch (err: any) {
        Alert.alert(
          'Extension Failed',
          extractErrorMessage(err, 'Failed to extend client validity.')
        );
      } finally {
        setExtendingLeadId(null);
      }
    },
    [fetchMe]
  );

  const handlePostListing = useCallback(async () => {
    const title = propTitle.trim();
    const locality = propLocality.trim();
    const priceNum = Number(propPrice);
    if (!title || !locality || !Number.isFinite(priceNum) || priceNum <= 0) {
      Alert.alert(
        'Missing Fields',
        'Project/property title, expected price, and locality are required.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.CP.LISTINGS, {
        project_name: title,
        expected_price: priceNum,
        sublocality_address: locality,
        property_type: propType,
        looking_type: 1,
        looking_subcat_type: 1,
      });
      const body = res.data;
      setModalKind(null);
      setPropTitle('');
      setPropPrice('');
      setPropLocality('');
      setPropType(2);
      Alert.alert(
        'Listing Submitted',
        `Property listing submitted (${body?.propertyid_no || 'OK'}).`
      );
      fetchMe(true);
    } catch (err: any) {
      Alert.alert(
        'Submission Failed',
        extractErrorMessage(err, 'Failed to submit property listing.')
      );
    } finally {
      setSubmitting(false);
    }
  }, [propTitle, propPrice, propLocality, propType, fetchMe]);

  const clients = data?.clients ?? [];
  const listings = data?.listings ?? [];
  const payouts = data?.payouts ?? [];

  const totalPayoutAmount = useMemo(
    () => payouts.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [payouts]
  );

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.lead_id || '').toLowerCase().includes(q) ||
        (c.stage || '').toLowerCase().includes(q) ||
        (c.mobile_masked || c.mobile || '').toLowerCase().includes(q)
    );
  }, [clients, searchQuery]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter(
      (l) =>
        (l.title || '').toLowerCase().includes(q) ||
        (l.propertyid_no || '').toLowerCase().includes(q)
    );
  }, [listings, searchQuery]);

  const filteredPayouts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payouts;
    return payouts.filter(
      (p) =>
        (p.payout_code || '').toLowerCase().includes(q) ||
        (p.status || '').toLowerCase().includes(q)
    );
  }, [payouts, searchQuery]);

  const tabItems = useMemo<FilterChipItem<CPTabKey>[]>(
    () => [
      { key: 'clients', label: 'My Clients', count: clients.length },
      { key: 'listings', label: 'My Listings', count: listings.length },
      { key: 'payouts', label: 'My Payouts', count: payouts.length },
    ],
    [clients.length, listings.length, payouts.length]
  );

  const activeListData = useMemo<any[]>(() => {
    switch (activeTab) {
      case 'clients':
        return filteredClients;
      case 'listings':
        return filteredListings;
      case 'payouts':
        return filteredPayouts;
      default:
        return [];
    }
  }, [activeTab, filteredClients, filteredListings, filteredPayouts]);

  const handleLogoutPrompt = useCallback(() => {
    Alert.alert('Sign Out', 'Do you want to sign out from Channel Partner Portal?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: () => {
          logout();
          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
        },
      },
    ]);
  }, [logout, navigation]);

  const renderListHeader = () => {
    const partner = data?.partner;

    return (
      <View style={styles.listHeader}>
        {/* Partner Profile Card */}
        {partner ? (
          <View style={styles.profileCard}>
            <View style={styles.profileTop}>
              <View style={styles.profileBadgeRow}>
                <ShieldCheckIcon size={16} color={colors.success} />
                <Text style={styles.profileKicker}>CHANNEL PARTNER HUB</Text>
              </View>
              <StatusBadge label={partner.cp_status || 'ACTIVE'} size="sm" />
            </View>
            <Text style={styles.profileCode}>{partner.partner_code}</Text>
            <View style={styles.profileMetaRow}>
              <StatusBadge label={partner.cp_type} tone="info" size="sm" />
              <StatusBadge
                label={`Access: ${partner.access_level}`}
                tone="purple"
                size="sm"
              />
            </View>
          </View>
        ) : null}

        {/* Stats Row */}
        <View style={styles.kpiRow}>
          <StatCard
            label="Clients"
            value={clients.length}
            subtitle="Protected"
            accentColor={colors.primary}
            onPress={() => setActiveTab('clients')}
            style={styles.kpiCard}
          />
          <StatCard
            label="Listings"
            value={listings.length}
            subtitle="Submitted"
            accentColor="#2563EB"
            onPress={() => setActiveTab('listings')}
            style={styles.kpiCard}
          />
          <StatCard
            label="Payouts"
            value={payouts.length}
            subtitle={formatInrPrice(totalPayoutAmount)}
            accentColor={colors.success}
            onPress={() => setActiveTab('payouts')}
            style={styles.kpiCard}
          />
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <AlertCircleIcon size={16} color={colors.primary} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={`Search ${activeTab}...`}
        />

        {activeTab === 'clients' ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setModalKind('add_client')}
            style={styles.primaryActionBtn}
          >
            <Text style={styles.primaryActionText}>+ Register Protected Client</Text>
          </TouchableOpacity>
        ) : null}

        {activeTab === 'listings' ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setModalKind('add_listing')}
            style={styles.primaryActionBtn}
          >
            <Text style={styles.primaryActionText}>+ Submit Property Listing</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const renderClientCard = (c: CpClientItem) => {
    const rawPhone = c.mobile || c.mobile_masked;
    const dialable = isDialablePhone(rawPhone);
    const isExtending = extendingLeadId === c.lead_id;

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{c.lead_id}</Text>
          <StatusBadge label={c.stage || 'REGISTERED'} size="sm" />
        </View>

        <Text style={styles.cardTitle}>{c.name}</Text>

        <Text style={styles.cardMeta}>
          Phone: {c.mobile_masked || c.mobile || '—'}
        </Text>

        <View style={styles.inlineRow}>
          <ClockIcon size={13} color={colors.textSecondary} />
          <Text style={styles.cardMeta}>
            Valid till: {c.valid_till ? formatRelativeDate(c.valid_till) : '—'}
          </Text>
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.contactBtns}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openTel(rawPhone)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                Call
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openWhatsApp(rawPhone, c.name)}
              style={[styles.iconChip, !dialable && styles.iconChipDisabled]}
            >
              <MessageSquareIcon
                size={14}
                color={dialable ? colors.success : colors.textMuted}
              />
              <Text style={[styles.iconChipText, !dialable && styles.iconChipTextDisabled]}>
                WhatsApp
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={isExtending}
            onPress={() => handleExtendClient(c.lead_id)}
            style={[styles.extendBtn, isExtending && styles.btnDisabled]}
          >
            <Text style={styles.extendBtnText}>
              {isExtending ? 'Extending...' : 'Extend'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderListingCard = (l: CpListingItem) => {
    const statusLabel =
      l.verified_status === 1 && l.is_active === 1
        ? 'Live'
        : l.verified_status === 1
        ? 'Verified'
        : 'Pending';
    const statusTone =
      statusLabel === 'Live'
        ? 'success'
        : statusLabel === 'Verified'
        ? 'info'
        : 'warning';

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{l.propertyid_no}</Text>
          <StatusBadge label={statusLabel} tone={statusTone} size="sm" />
        </View>
        <Text style={styles.cardTitle}>{l.title || l.propertyid_no}</Text>
      </View>
    );
  };

  const renderPayoutCard = (p: CpPayoutItem) => {
    const isSettled = (p.status || '').toUpperCase() === 'SETTLED';
    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.codeMono}>{p.payout_code}</Text>
          <View style={styles.badgeWrap}>
            {p.clawback_flag ? (
              <StatusBadge label="Clawback" tone="danger" size="sm" />
            ) : null}
            <StatusBadge
              label={p.status}
              tone={isSettled ? 'success' : 'warning'}
              size="sm"
            />
          </View>
        </View>
        <View style={styles.payoutRow}>
          <Text style={styles.payoutAmount}>{formatInrPrice(p.amount)}</Text>
          {p.due_date ? (
            <Text style={styles.cardMeta}>
              Due: {formatRelativeDate(p.due_date)}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  const renderItem = ({ item }: { item: any }) => {
    switch (activeTab) {
      case 'clients':
        return renderClientCard(item as CpClientItem);
      case 'listings':
        return renderListingCard(item as CpListingItem);
      case 'payouts':
        return renderPayoutCard(item as CpPayoutItem);
      default:
        return null;
    }
  };

  if (!hasPortalAccess) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
        <ScreenHeader
          title="Channel Partner Portal"
          subtitle="Self-service hub"
          showBack={navigation.canGoBack()}
          onBack={() => navigation.goBack()}
          variant="brand"
        />
        <EmptyState
          title="Access Restricted"
          description="Only Channel Partners (FRANCHISEE_AGENT) or Super Admins can open the CP Portal."
          icon={<LockIcon size={26} color={colors.primary} />}
          actionLabel={navigation.canGoBack() ? 'Go Back' : undefined}
          onAction={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <ScreenHeader
        title="Channel Partner Portal"
        subtitle={
          data?.partner
            ? `${data.partner.partner_code} • ${data.partner.access_level}`
            : 'Clients, listings & payouts'
        }
        showBack={navigation.canGoBack()}
        onBack={() => navigation.goBack()}
        leftAction={
          !navigation.canGoBack() ? (
            <TouchableOpacity
              onPress={handleLogoutPrompt}
              activeOpacity={0.75}
              style={styles.headerActionBtn}
              accessibilityLabel="Sign Out"
            >
              <LogOutIcon size={18} color={colors.textWhite} />
            </TouchableOpacity>
          ) : undefined
        }
        rightAction={
          <TouchableOpacity
            onPress={() => fetchMe(true)}
            activeOpacity={0.75}
            style={styles.headerActionBtn}
            accessibilityLabel="Refresh"
          >
            <RotateCcwIcon size={18} color={colors.textWhite} />
          </TouchableOpacity>
        }
        variant="brand"
      />

      <View style={styles.tabBarWrap}>
        <FilterChipBar
          items={tabItems}
          selectedKey={activeTab}
          onSelect={(key) => {
            setSearchQuery('');
            setActiveTab(key);
          }}
        />
      </View>

      {loading && !data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading CP Self-Service Portal...</Text>
        </View>
      ) : !data && error ? (
        <EmptyState
          title="Could Not Load CP Portal"
          description={error}
          icon={<AlertCircleIcon size={26} color={colors.primary} />}
          actionLabel="Retry"
          onAction={() => fetchMe(false)}
        />
      ) : (
        <FlatList
          data={activeListData}
          keyExtractor={(item, idx) =>
            `${activeTab}-${item?.lead_id ?? item?.propertyid_no ?? item?.payout_code ?? idx}`
          }
          renderItem={renderItem}
          ListHeaderComponent={renderListHeader}
          ListEmptyComponent={
            <EmptyState
              title={`No ${activeTab} yet`}
              description={
                activeTab === 'clients'
                  ? 'Register your first protected client to lock lead attribution.'
                  : activeTab === 'listings'
                  ? 'Submit a property listing for verification and go-live.'
                  : 'Payouts appear here once deals settle.'
              }
              icon={<UsersIcon size={26} color={colors.primary} />}
              actionLabel={
                activeTab === 'clients'
                  ? 'Register Client'
                  : activeTab === 'listings'
                  ? 'Submit Listing'
                  : undefined
              }
              onAction={
                activeTab === 'clients'
                  ? () => setModalKind('add_client')
                  : activeTab === 'listings'
                  ? () => setModalKind('add_listing')
                  : undefined
              }
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchMe(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Register Protected Client Modal */}
      <ActionSheetModal
        visible={modalKind === 'add_client'}
        onClose={() => setModalKind(null)}
        title="Register Protected Client"
        subtitle="Lock buyer attribution for your channel partner account"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Client Full Name *</Text>
          <TextInput
            value={clientName}
            onChangeText={setClientName}
            placeholder="Full name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>10-Digit Mobile *</Text>
          <TextInput
            value={clientPhone}
            onChangeText={setClientPhone}
            keyboardType="phone-pad"
            placeholder="Mobile number"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Requirement Note</Text>
          <TextInput
            value={clientNote}
            onChangeText={setClientNote}
            placeholder="e.g., 3 BHK in Vaishali Nagar"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            disabled={submitting}
            onPress={handleRegisterClient}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Registering...' : 'Register Client'}
            </Text>
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Submit Property Listing Modal */}
      <ActionSheetModal
        visible={modalKind === 'add_listing'}
        onClose={() => setModalKind(null)}
        title="Submit Property Listing"
        subtitle="Submit inventory for Propira verification"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Project / Property Title *</Text>
          <TextInput
            value={propTitle}
            onChangeText={setPropTitle}
            placeholder="Property or project title"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Expected Price (INR) *</Text>
          <TextInput
            value={propPrice}
            onChangeText={setPropPrice}
            keyboardType="numeric"
            placeholder="e.g., 6500000"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Locality / Address *</Text>
          <TextInput
            value={propLocality}
            onChangeText={setPropLocality}
            placeholder="Locality and city"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Listing Type</Text>
          <View style={styles.typeRow}>
            {PROPERTY_TYPE_OPTIONS.map((opt) => {
              const active = propType === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setPropType(opt.value)}
                  style={[styles.typePill, active && styles.typePillActive]}
                >
                  <Text style={[styles.typePillText, active && styles.typePillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handlePostListing}
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Submitting...' : 'Submit Listing'}
            </Text>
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
  headerActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBarWrap: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  listHeader: {
    gap: 12,
    marginBottom: 4,
  },
  profileCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    ...shadows.card,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profileBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  profileKicker: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.success,
    letterSpacing: 0.6,
  },
  profileCode: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  profileMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  primaryActionBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryActionText: {
    color: colors.textWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    ...shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  codeMono: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cardMeta: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  contactBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    minHeight: 36,
  },
  iconChipDisabled: {
    opacity: 0.45,
  },
  iconChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  iconChipTextDisabled: {
    color: colors.textMuted,
  },
  extendBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
  },
  extendBtnText: {
    color: colors.textWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  payoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  payoutAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.success,
  },
  formWrap: {
    gap: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: -4,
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
    minHeight: 44,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  typePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  typePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  typePillText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  typePillTextActive: {
    color: colors.textWhite,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    color: colors.textWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.55,
  },
});

export default CPPortalScreen;
