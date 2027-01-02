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
  StatusBar,
  Switch,
  Linking,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation/types';
import { apiClient, resolveMediaUrl } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import {
  canAccessNavItem,
  hasPermission,
  hasSubmenuAccess,
  isSuperAdmin,
} from '../../utils/permissions';
import { formatRelativeDate, safeList } from '../../utils/formatters';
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
  AlertCircleIcon,
  LayersIcon,
  TrashIcon,
} from '../../components/CrmIcons';
import {
  DownloadIcon,
  FileTextIcon,
  LockIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'MastersSettings'>;

type MastersTabKey = 'masters' | 'documents' | 'settings' | 'audit';

type ActiveModal =
  | null
  | 'add_master_option'
  | 'document_detail'
  | 'setting_editor'
  | 'audit_detail';

interface MasterOptionItem {
  id?: number;
  code: string;
  label: string;
  display_order?: number;
  applicable_categories?: number[];
  is_active?: boolean | number;
}

interface DocumentItem {
  id: number;
  title: string;
  filename: string;
  file_type: string;
  file_size: number;
  category: string;
  chunk_count: number;
  vector_store: string;
  status: string;
  ocr_used?: boolean;
  file_url?: string | null;
  download_url?: string | null;
  url?: string | null;
  file_path?: string | null;
  created_at?: string | null;
}

interface VectorMatchItem {
  chunk_id: number;
  document_id: number;
  document_title: string;
  filename: string;
  category: string;
  chunk_index: number;
  score: number;
  content: string;
}

interface SystemSettingItem {
  key: string;
  value: any;
  data_type: string;
  category: string;
  description?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

interface AuditLogItem {
  id: string | number;
  entity_name: string;
  entity_id?: string | number | null;
  action: string;
  old_state?: Record<string, any> | null;
  new_state?: Record<string, any> | null;
  reason?: string | null;
  performed_by?: string | null;
  performed_by_name?: string | null;
  ip_address?: string | null;
  timestamp?: string | null;
  created_at?: string | null;
}

const DOC_CATEGORIES = [
  'ALL',
  'General',
  'RERA & Legal',
  'Projects & Brochures',
  'Pricing & Policies',
  'FAQ',
];

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSettingValue(value: any): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function extractApiError(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  const msg = err?.response?.data?.message || err?.message;
  return typeof msg === 'string' && msg.trim() ? msg.trim() : fallback;
}

function getAuditTone(action?: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  const a = (action || '').toUpperCase();
  if (a.includes('DELETE') || a.includes('REJECT') || a.includes('SUSPEND')) return 'danger';
  if (a.includes('CREATE') || a.includes('APPROVE') || a.includes('LOGIN')) return 'success';
  if (a.includes('UPDATE') || a.includes('PATCH') || a.includes('TRANSFER')) return 'warning';
  return 'info';
}

export const MastersSettingsScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const superAdmin = isSuperAdmin(user);
  const canViewMasters = superAdmin || hasPermission(user, 'masters');
  const canManageMasters =
    superAdmin || hasPermission(user, 'masters', 'manage_options');

  const canViewDocuments =
    superAdmin ||
    hasSubmenuAccess(user, 'settings', 'menu_documents', [
      'view_settings',
      'edit_settings',
    ]);
  const canViewSettings =
    superAdmin ||
    hasPermission(user, 'settings', 'view_settings') ||
    hasPermission(user, 'settings', 'edit_settings');
  const canEditSettings =
    superAdmin || hasPermission(user, 'settings', 'edit_settings');
  const canViewAudit =
    superAdmin || hasPermission(user, 'settings', 'view_audit');

  const hasAnyAccess =
    superAdmin ||
    canAccessNavItem(user, 'SETTINGS') ||
    canViewMasters ||
    canViewDocuments ||
    canViewSettings ||
    canViewAudit;

  const availableTabs = useMemo<FilterChipItem[]>(() => {
    const tabs: FilterChipItem[] = [];
    if (canViewMasters) tabs.push({ key: 'masters', label: 'Dynamic Masters' });
    if (canViewDocuments) tabs.push({ key: 'documents', label: 'Documents' });
    if (canViewSettings) tabs.push({ key: 'settings', label: 'System Settings' });
    if (canViewAudit) tabs.push({ key: 'audit', label: 'Audit Logs' });
    return tabs;
  }, [canViewMasters, canViewDocuments, canViewSettings, canViewAudit]);

  const resolveInitialTab = useCallback((): MastersTabKey => {
    const req = route.params?.initialTab;
    if (req && availableTabs.some((t) => t.key === req)) {
      return req;
    }
    return (availableTabs[0]?.key as MastersTabKey) || 'masters';
  }, [route.params?.initialTab, availableTabs]);

  const [activeTab, setActiveTab] = useState<MastersTabKey>(resolveInitialTab);
  const [search, setSearch] = useState('');

  // Dynamic Masters state
  const [schema, setSchema] = useState<Record<string, MasterOptionItem[]>>({});
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [newOptCode, setNewOptCode] = useState('');
  const [newOptLabel, setNewOptLabel] = useState('');
  const [newOptOrder, setNewOptOrder] = useState('10');
  const [newOptCategories, setNewOptCategories] = useState('');

  // Documents state
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docCategory, setDocCategory] = useState<string>('ALL');
  const [vectorQuery, setVectorQuery] = useState('');
  const [vectorSearching, setVectorSearching] = useState(false);
  const [vectorMatches, setVectorMatches] = useState<VectorMatchItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);

  // Settings state
  const [settings, setSettings] = useState<SystemSettingItem[]>([]);
  const [settingCategory, setSettingCategory] = useState<string>('ALL');
  const [selectedSetting, setSelectedSetting] = useState<SystemSettingItem | null>(null);
  const [editValueStr, setEditValueStr] = useState('');
  const [editBoolVal, setEditBoolVal] = useState(false);
  const [editReason, setEditReason] = useState('');

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [selectedAudit, setSelectedAudit] = useState<AuditLogItem | null>(null);

  // Shared UI states
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  // Stability refs
  const requestIdRef = useRef(0);
  const loadedTabsRef = useRef<Set<string>>(new Set());
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (modalTimerRef.current) {
        clearTimeout(modalTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!availableTabs.some((t) => t.key === activeTab) && availableTabs.length > 0) {
      setActiveTab(availableTabs[0].key as MastersTabKey);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    const req = route.params?.initialTab;
    if (req && availableTabs.some((t) => t.key === req)) {
      setActiveTab(req);
    }
  }, [route.params?.initialTab, availableTabs]);

  const fetchTabData = useCallback(
    async (tab: MastersTabKey, opts?: { silent?: boolean }) => {
      if (!hasAnyAccess) return;
      const isAlreadyLoaded = loadedTabsRef.current.has(tab);
      const reqId = ++requestIdRef.current;

      if (!opts?.silent) {
        if (isAlreadyLoaded) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
      }
      setErrorMsg(null);

      try {
        if (tab === 'masters' && canViewMasters) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.MASTERS.SCHEMA);
          if (reqId !== requestIdRef.current) return;
          const raw = res.data && typeof res.data === 'object' ? res.data : {};
          setSchema(raw);
          const keys = Object.keys(raw);
          setSelectedGroup((prev) => (prev && raw[prev] ? prev : keys[0] || ''));
          loadedTabsRef.current.add(tab);
        } else if (tab === 'documents' && canViewDocuments) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.DOCUMENTS.LIST);
          if (reqId !== requestIdRef.current) return;
          setDocuments(safeList<DocumentItem>(res.data, ['items']));
          loadedTabsRef.current.add(tab);
        } else if (tab === 'settings' && canViewSettings) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.SETTINGS.LIST);
          if (reqId !== requestIdRef.current) return;
          setSettings(safeList<SystemSettingItem>(res.data));
          loadedTabsRef.current.add(tab);
        } else if (tab === 'audit' && canViewAudit) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.SETTINGS.AUDIT_LOGS, {
            params: { limit: 50 },
          });
          if (reqId !== requestIdRef.current) return;
          setAuditLogs(safeList<AuditLogItem>(res.data, ['items']));
          loadedTabsRef.current.add(tab);
        }
      } catch (err: any) {
        if (reqId !== requestIdRef.current) return;
        setErrorMsg(extractApiError(err, 'Failed to load data. Pull to refresh.'));
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [hasAnyAccess, canViewMasters, canViewDocuments, canViewSettings, canViewAudit]
  );

  const fetchTabDataRef = useRef(fetchTabData);
  fetchTabDataRef.current = fetchTabData;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  useFocusEffect(
    useCallback(() => {
      void fetchTabDataRef.current(activeTabRef.current);
    }, [])
  );

  const handleTabChange = useCallback(
    (key: string) => {
      const next = key as MastersTabKey;
      setActiveTab(next);
      setSearch('');
      setErrorMsg(null);
      if (!loadedTabsRef.current.has(next)) {
        void fetchTabData(next);
      }
    },
    [fetchTabData]
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchTabData(activeTab, { silent: true }).finally(() =>
      setRefreshing(false)
    );
  }, [activeTab, fetchTabData]);

  // --- Derived Lists ---
  const masterGroupChips = useMemo<FilterChipItem[]>(() => {
    return Object.keys(schema).map((g) => ({
      key: g,
      label: g,
      count: Array.isArray(schema[g]) ? schema[g].length : 0,
    }));
  }, [schema]);

  const filteredMasterOptions = useMemo(() => {
    const list = selectedGroup && Array.isArray(schema[selectedGroup]) ? schema[selectedGroup] : [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (opt) =>
        (opt.code || '').toLowerCase().includes(q) ||
        (opt.label || '').toLowerCase().includes(q)
    );
  }, [schema, selectedGroup, search]);

  const totalMasterOptions = useMemo(() => {
    return Object.values(schema).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );
  }, [schema]);

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (docCategory !== 'ALL' && d.category !== docCategory) return false;
      if (!q) return true;
      return (
        (d.title || '').toLowerCase().includes(q) ||
        (d.filename || '').toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q) ||
        (d.file_type || '').toLowerCase().includes(q)
      );
    });
  }, [documents, docCategory, search]);

  const settingCategories = useMemo<FilterChipItem[]>(() => {
    const unique = Array.from(
      new Set(settings.map((s) => s.category || 'GENERAL'))
    );
    return [
      { key: 'ALL', label: 'All', count: settings.length },
      ...unique.map((cat) => ({
        key: cat,
        label: cat,
        count: settings.filter((s) => (s.category || 'GENERAL') === cat).length,
      })),
    ];
  }, [settings]);

  const filteredSettings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settings.filter((s) => {
      if (
        settingCategory !== 'ALL' &&
        (s.category || 'GENERAL') !== settingCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (s.key || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q)
      );
    });
  }, [settings, settingCategory, search]);

  const filteredAuditLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        (l.action || '').toLowerCase().includes(q) ||
        (l.entity_name || '').toLowerCase().includes(q) ||
        String(l.entity_id || '').toLowerCase().includes(q) ||
        (l.performed_by_name || '').toLowerCase().includes(q) ||
        (l.performed_by || '').toLowerCase().includes(q) ||
        (l.reason || '').toLowerCase().includes(q)
    );
  }, [auditLogs, search]);

  // --- Handlers: Dynamic Masters ---
  const openAddMasterModal = () => {
    if (!canManageMasters) return;
    if (!selectedGroup) {
      Alert.alert('Select Group', 'Please wait for master groups to load.');
      return;
    }
    setNewOptCode('');
    setNewOptLabel('');
    const currentLen = schema[selectedGroup]?.length || 0;
    setNewOptOrder(String((currentLen + 1) * 10));
    setNewOptCategories('');
    setActiveModal('add_master_option');
  };

  const handleCreateMasterOption = async () => {
    if (!canManageMasters) {
      Alert.alert('Permission Denied', 'You do not have permission to add master options.');
      return;
    }
    if (!selectedGroup || !newOptCode.trim() || !newOptLabel.trim()) {
      Alert.alert('Validation', 'Option code and human label are required.');
      return;
    }
    const applicableList = newOptCategories
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map(Number)
      .filter((n) => Number.isFinite(n));

    setSubmitting(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.MASTERS.OPTIONS, {
        group_code: selectedGroup,
        code: newOptCode.trim().toUpperCase(),
        label: newOptLabel.trim(),
        display_order: Number(newOptOrder) || 10,
        applicable_categories: applicableList,
      });
      setActiveModal(null);
      await fetchTabData('masters', { silent: true });
      Alert.alert('Added', `Option "${newOptLabel.trim()}" added to ${selectedGroup}.`);
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to add dynamic master option.'));
    } finally {
      setSubmitting(false);
    }
  };

  // --- Handlers: Documents ---
  const handleVectorSearch = async () => {
    const q = vectorQuery.trim();
    if (!q) {
      setVectorMatches([]);
      return;
    }
    setVectorSearching(true);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.DOCUMENTS.SEARCH, {
        query: q,
        top_k: 5,
      });
      setVectorMatches(safeList<VectorMatchItem>(res.data, ['matches']));
    } catch (err: any) {
      Alert.alert('Search Error', extractApiError(err, 'Vector search failed.'));
    } finally {
      setVectorSearching(false);
    }
  };

  const resolveDocDownloadUrl = (doc: DocumentItem | null): string | null => {
    if (!doc) return null;
    const raw = doc.download_url || doc.file_url || doc.url || doc.file_path;
    return resolveMediaUrl(raw);
  };

  const handleOpenDocumentUrl = (doc: DocumentItem) => {
    const resolved = resolveDocDownloadUrl(doc);
    if (!resolved) {
      Alert.alert(
        'Indexed Knowledge Doc',
        'This document is stored as searchable vector chunks without a direct public download URL.'
      );
      return;
    }
    setActiveModal(null);
    void Linking.openURL(resolved).catch(() =>
      Alert.alert('Unable to Open', 'Could not open the document URL on this device.')
    );
  };

  const handleDeleteDocument = (doc: DocumentItem) => {
    if (!canEditSettings) return;
    setActiveModal(null);
    Alert.alert(
      'Delete Document',
      `Remove "${doc.title}" from the Knowledge Base and Vector DB?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const url = ADMIN_ENDPOINTS.DOCUMENTS.DELETE.replace(
                ':id',
                String(doc.id)
              );
              await apiClient.delete(url);
              setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
            } catch (err: any) {
              Alert.alert('Error', extractApiError(err, 'Failed to delete document.'));
            }
          },
        },
      ]
    );
  };

  // --- Handlers: System Settings ---
  const openSettingModal = (item: SystemSettingItem) => {
    setSelectedSetting(item);
    const isBool =
      item.data_type === 'boolean' || typeof item.value === 'boolean';
    setEditBoolVal(Boolean(item.value));
    setEditValueStr(
      typeof item.value === 'object' && item.value !== null
        ? JSON.stringify(item.value, null, 2)
        : String(item.value ?? '')
    );
    setEditReason('');
    setActiveModal('setting_editor');
  };

  const handleSaveSetting = async () => {
    if (!canEditSettings || !selectedSetting) {
      Alert.alert('Permission Denied', 'You do not have permission to modify settings.');
      return;
    }
    const reasonText = editReason.trim();
    if (!reasonText) {
      Alert.alert(
        'Audit Reason Required',
        'Please provide a business reason for modifying this system setting.'
      );
      return;
    }

    let parsedValue: any = editValueStr;
    const dt = (selectedSetting.data_type || '').toLowerCase();
    if (dt === 'boolean' || typeof selectedSetting.value === 'boolean') {
      parsedValue = editBoolVal;
    } else if (dt === 'integer' || dt === 'int' || dt === 'number' || dt === 'float') {
      const n = Number(editValueStr);
      if (!Number.isFinite(n)) {
        Alert.alert('Invalid Number', 'Please enter a valid numeric value.');
        return;
      }
      parsedValue = n;
    } else if (typeof editValueStr === 'string') {
      const trimmed = editValueStr.trim();
      if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
      ) {
        try {
          parsedValue = JSON.parse(trimmed);
        } catch {
          Alert.alert('Invalid JSON', 'Please provide valid JSON syntax for this setting.');
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.SETTINGS.UPDATE.replace(
        ':key',
        encodeURIComponent(selectedSetting.key)
      );
      await apiClient.patch(url, {
        value: parsedValue,
        reason: reasonText,
      });
      setActiveModal(null);
      await fetchTabData('settings', { silent: true });
      if (loadedTabsRef.current.has('audit')) {
        void fetchTabData('audit', { silent: true });
      }
      Alert.alert('Updated', `Setting "${selectedSetting.key}" saved successfully.`);
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to update system setting.'));
    } finally {
      setSubmitting(false);
    }
  };

  // --- Stats ---
  const stats = useMemo(() => {
    if (activeTab === 'masters') {
      return {
        first: {
          label: 'Master Groups',
          value: Object.keys(schema).length,
          color: colors.primary,
        },
        second: {
          label: 'Total Options',
          value: totalMasterOptions,
          color: colors.success,
        },
      };
    }
    if (activeTab === 'documents') {
      const totalChunks = documents.reduce(
        (sum, d) => sum + (Number(d.chunk_count) || 0),
        0
      );
      return {
        first: {
          label: 'Indexed Docs',
          value: documents.length,
          color: colors.primary,
        },
        second: {
          label: 'Vector Chunks',
          value: totalChunks,
          color: colors.accent,
        },
      };
    }
    if (activeTab === 'settings') {
      const cats = Math.max(0, settingCategories.length - 1);
      return {
        first: {
          label: 'Settings Keys',
          value: settings.length,
          color: colors.primary,
        },
        second: {
          label: 'Categories',
          value: cats,
          color: colors.warning,
        },
      };
    }
    return {
      first: {
        label: 'Audit Events',
        value: auditLogs.length,
        color: colors.primary,
      },
      second: {
        label: 'Showing Latest',
        value: '50',
        color: colors.accent,
      },
    };
  }, [
    activeTab,
    schema,
    totalMasterOptions,
    documents,
    settings.length,
    settingCategories.length,
    auditLogs.length,
  ]);

  if (!hasAnyAccess || availableTabs.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Masters, Docs & Settings"
          subtitle="System Administration"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          icon={<LockIcon size={28} color={colors.primary} />}
          title="Access Restricted"
          description="Your role does not have permission to access Dynamic Masters, Documents, or System Settings."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  // --- Card Renderers ---
  const renderMasterOptionCard = ({ item }: { item: MasterOptionItem }) => {
    const hasScopedCats =
      Array.isArray(item.applicable_categories) &&
      item.applicable_categories.length > 0;
    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.flexOne}>
            <Text style={styles.cardTitle}>{item.label}</Text>
            <Text style={styles.monoCode}>{item.code}</Text>
          </View>
          <View style={styles.orderPill}>
            <Text style={styles.orderPillText}>
              Order #{item.display_order ?? 0}
            </Text>
          </View>
        </View>

        <View style={styles.cardFooterRow}>
          <Text style={styles.cardMeta}>Group: {selectedGroup}</Text>
          <StatusBadge
            label={
              hasScopedCats
                ? `Cats: ${item.applicable_categories!.join(', ')}`
                : 'All Categories'
            }
            tone={hasScopedCats ? 'info' : 'neutral'}
          />
        </View>
      </View>
    );
  };

  const renderDocumentCard = ({ item }: { item: DocumentItem }) => {
    const hasDownload = Boolean(resolveDocDownloadUrl(item));
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => {
          setSelectedDoc(item);
          setActiveModal('document_detail');
        }}
      >
        <View style={styles.rowBetween}>
          <View style={styles.docIconWrap}>
            <FileTextIcon size={18} color={colors.primary} />
          </View>
          <View style={styles.flexOne}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {item.title || item.filename}
            </Text>
            <Text style={styles.cardSubtext} numberOfLines={1}>
              {item.filename} • {formatBytes(item.file_size)}
            </Text>
          </View>
          <StatusBadge
            label={item.status || 'INDEXED'}
            tone={item.status === 'INDEXED' ? 'success' : 'info'}
          />
        </View>

        <View style={styles.metaChipRow}>
          <View style={styles.metaChip}>
            <Text style={styles.metaChipText}>{item.category || 'General'}</Text>
          </View>
          <View style={styles.metaChip}>
            <Text style={styles.metaChipText}>
              {(item.file_type || 'FILE').toUpperCase()}
            </Text>
          </View>
          <View style={styles.metaChip}>
            <Text style={styles.metaChipText}>
              {item.chunk_count ?? 0} chunks
            </Text>
          </View>
        </View>

        <View style={styles.cardFooterRow}>
          <Text style={styles.cardMeta}>
            {item.created_at ? formatRelativeDate(item.created_at) : '—'}
          </Text>
          <Text style={styles.tapHint}>
            {hasDownload ? 'Tap to open / actions' : 'Tap for details'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderSettingCard = ({ item }: { item: SystemSettingItem }) => {
    const valStr = formatSettingValue(item.value);
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => openSettingModal(item)}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.settingKey} numberOfLines={1}>
            {item.key}
          </Text>
          <StatusBadge label={item.category || 'GENERAL'} tone="neutral" />
        </View>

        {item.description ? (
          <Text style={styles.cardSubtext} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.valuePreviewBox}>
          <Text style={styles.valuePreviewText} numberOfLines={3}>
            {valStr}
          </Text>
        </View>

        <View style={styles.cardFooterRow}>
          <Text style={styles.cardMeta}>
            Type: {item.data_type || typeof item.value}
            {item.updated_by ? ` • ${item.updated_by}` : ''}
          </Text>
          <Text style={styles.tapHint}>
            {canEditSettings ? 'Tap to edit' : 'View'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderAuditCard = ({ item }: { item: AuditLogItem }) => {
    const reasonText =
      item.reason ||
      (item.new_state && typeof item.new_state.reason === 'string'
        ? item.new_state.reason
        : 'Standard workflow action');
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => {
          setSelectedAudit(item);
          setActiveModal('audit_detail');
        }}
      >
        <View style={styles.rowBetween}>
          <StatusBadge label={item.action} tone={getAuditTone(item.action)} />
          <Text style={styles.cardMeta}>
            {formatRelativeDate(item.timestamp || item.created_at)}
          </Text>
        </View>

        <Text style={styles.cardTitle} numberOfLines={1}>
          {item.entity_name}
          {item.entity_id ? ` #${item.entity_id}` : ''}
        </Text>

        <Text style={styles.bodyText} numberOfLines={2}>
          {reasonText}
        </Text>

        <View style={styles.cardFooterRow}>
          <View style={styles.actorRow}>
            <ShieldCheckIcon size={13} color={colors.success} />
            <Text style={styles.cardMeta}>
              {item.performed_by_name || item.performed_by || 'System'}
            </Text>
          </View>
          {item.ip_address ? (
            <Text style={styles.monoSmall}>{item.ip_address}</Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const docActionOptions: ActionSheetOption[] = selectedDoc
    ? [
        ...(resolveDocDownloadUrl(selectedDoc)
          ? [
              {
                key: 'open',
                label: 'Open / Download Document',
                subtitle: selectedDoc.filename,
                icon: <DownloadIcon size={18} color={colors.primary} />,
                onPress: () => handleOpenDocumentUrl(selectedDoc),
              },
            ]
          : []),
        ...(canEditSettings
          ? [
              {
                key: 'delete',
                label: 'Delete Document',
                subtitle: 'Remove from Knowledge Base & Vector DB',
                icon: <TrashIcon size={18} color={colors.primary} />,
                destructive: true,
                onPress: () => handleDeleteDocument(selectedDoc),
              },
            ]
          : []),
      ]
    : [];

  const listData: any[] =
    activeTab === 'masters'
      ? filteredMasterOptions
      : activeTab === 'documents'
      ? filteredDocuments
      : activeTab === 'settings'
      ? filteredSettings
      : filteredAuditLogs;

  const renderItem = ({ item }: { item: any }) => {
    if (activeTab === 'masters') return renderMasterOptionCard({ item });
    if (activeTab === 'documents') return renderDocumentCard({ item });
    if (activeTab === 'settings') return renderSettingCard({ item });
    return renderAuditCard({ item });
  };

  const keyExtractor = (item: any, idx: number) => {
    if (activeTab === 'masters') return `m-${selectedGroup}-${item.code ?? idx}`;
    if (activeTab === 'documents') return `doc-${item.id ?? idx}`;
    if (activeTab === 'settings') return `set-${item.key ?? idx}`;
    return `aud-${item.id ?? idx}`;
  };

  const isBooleanSetting =
    selectedSetting &&
    (selectedSetting.data_type === 'boolean' ||
      typeof selectedSetting.value === 'boolean');

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="Masters, Docs & Settings"
        subtitle="Property schema, knowledge docs & audit"
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          activeTab === 'masters' && canManageMasters ? (
            <TouchableOpacity
              onPress={openAddMasterModal}
              activeOpacity={0.8}
              style={styles.headerAddBtn}
            >
              <Text style={styles.headerAddBtnText}>+ Option</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleRefresh}
              activeOpacity={0.75}
              style={styles.headerRefreshBtn}
            >
              <RotateCcwIcon size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          )
        }
      />

      <FilterChipBar
        items={availableTabs}
        selectedKey={activeTab}
        onSelect={handleTabChange}
      />

      {activeTab === 'masters' && masterGroupChips.length > 0 ? (
        <FilterChipBar
          items={masterGroupChips}
          selectedKey={selectedGroup}
          onSelect={(g) => setSelectedGroup(g)}
        />
      ) : null}

      {activeTab === 'documents' ? (
        <FilterChipBar
          items={DOC_CATEGORIES.map((c) => ({ key: c, label: c === 'ALL' ? 'All Docs' : c }))}
          selectedKey={docCategory}
          onSelect={(c) => setDocCategory(c)}
        />
      ) : null}

      {activeTab === 'settings' && settingCategories.length > 1 ? (
        <FilterChipBar
          items={settingCategories}
          selectedKey={settingCategory}
          onSelect={(c) => setSettingCategory(c)}
        />
      ) : null}

      <View style={styles.searchWrap}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={
            activeTab === 'masters'
              ? `Search options in ${selectedGroup || 'group'}...`
              : activeTab === 'documents'
              ? 'Filter documents by title, filename or type...'
              : activeTab === 'settings'
              ? 'Search settings by key or description...'
              : 'Search audit logs by action, entity or actor...'
          }
        />
      </View>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorBannerText}>{errorMsg}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading module data...</Text>
        </View>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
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
            <View style={styles.listHeaderWrap}>
              <View style={styles.statsRow}>
                <StatCard
                  label={stats.first.label}
                  value={stats.first.value}
                  accentColor={stats.first.color}
                  style={styles.statFlex}
                />
                <StatCard
                  label={stats.second.label}
                  value={stats.second.value}
                  accentColor={stats.second.color}
                  style={styles.statFlex}
                />
              </View>

              {activeTab === 'documents' ? (
                <View style={styles.vectorCard}>
                  <View style={styles.vectorHeaderRow}>
                    <SparklesIcon size={16} color={colors.primary} />
                    <Text style={styles.vectorTitle}>Semantic Vector Search</Text>
                  </View>
                  <View style={styles.vectorInputRow}>
                    <TextInput
                      value={vectorQuery}
                      onChangeText={setVectorQuery}
                      placeholder="Ask AI knowledge base..."
                      placeholderTextColor={colors.textMuted}
                      onSubmitEditing={handleVectorSearch}
                      returnKeyType="search"
                      style={styles.vectorInput}
                    />
                    <TouchableOpacity
                      disabled={vectorSearching}
                      onPress={handleVectorSearch}
                      style={[
                        styles.vectorBtn,
                        vectorSearching && styles.btnDisabled,
                      ]}
                    >
                      {vectorSearching ? (
                        <ActivityIndicator size="small" color={colors.textWhite} />
                      ) : (
                        <Text style={styles.vectorBtnText}>Search</Text>
                      )}
                    </TouchableOpacity>
                  </View>

                  {vectorMatches.length > 0 ? (
                    <View style={styles.vectorResultsWrap}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.cardMeta}>
                          Top {vectorMatches.length} retrieved chunks
                        </Text>
                        <TouchableOpacity onPress={() => setVectorMatches([])}>
                          <Text style={styles.tapHint}>Clear</Text>
                        </TouchableOpacity>
                      </View>
                      {vectorMatches.map((m) => (
                        <View key={m.chunk_id} style={styles.vectorMatchBox}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.vectorMatchTitle} numberOfLines={1}>
                              {m.document_title} (#{m.chunk_index + 1})
                            </Text>
                            <StatusBadge
                              label={`Score ${Number(m.score).toFixed(2)}`}
                              tone="success"
                            />
                          </View>
                          <Text style={styles.bodyText} numberOfLines={3}>
                            {m.content}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon={<LayersIcon size={28} color={colors.primary} />}
              title="No Records Found"
              description={
                search.trim()
                  ? 'No records matched your search filter.'
                  : 'No items available in this section yet.'
              }
              actionLabel={
                activeTab === 'masters' && canManageMasters ? 'Add Option' : 'Refresh'
              }
              onAction={
                activeTab === 'masters' && canManageMasters
                  ? openAddMasterModal
                  : handleRefresh
              }
            />
          }
        />
      )}

      {/* Add Dynamic Master Option Modal */}
      <ActionSheetModal
        visible={activeModal === 'add_master_option'}
        onClose={() => setActiveModal(null)}
        title="Add Dynamic Option"
        subtitle={`Target Group: ${selectedGroup}`}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Option Code (Uppercase) *</Text>
          <TextInput
            value={newOptCode}
            onChangeText={setNewOptCode}
            placeholder="e.g. BIGHA, EAST"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Human Label *</Text>
          <TextInput
            value={newOptLabel}
            onChangeText={setNewOptLabel}
            placeholder="e.g. Bigha"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Display Order</Text>
          <TextInput
            value={newOptOrder}
            onChangeText={setNewOptOrder}
            keyboardType="number-pad"
            placeholder="10"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>
            Applicable Category IDs (Optional, comma-separated)
          </Text>
          <TextInput
            value={newOptCategories}
            onChangeText={setNewOptCategories}
            placeholder="e.g. 1, 2, 3 (blank for all)"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            disabled={submitting}
            onPress={handleCreateMasterOption}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Add Option</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Document Detail / Actions Modal */}
      <ActionSheetModal
        visible={activeModal === 'document_detail'}
        onClose={() => setActiveModal(null)}
        title={selectedDoc?.title || 'Document'}
        subtitle={selectedDoc?.filename || ''}
        options={docActionOptions}
      >
        {selectedDoc ? (
          <View style={styles.detailBox}>
            <Text style={styles.detailRow}>
              Category: <Text style={styles.detailVal}>{selectedDoc.category}</Text>
            </Text>
            <Text style={styles.detailRow}>
              File Type:{' '}
              <Text style={styles.detailVal}>
                {(selectedDoc.file_type || '').toUpperCase()} ({formatBytes(selectedDoc.file_size)})
              </Text>
            </Text>
            <Text style={styles.detailRow}>
              Vector Store:{' '}
              <Text style={styles.detailVal}>
                {selectedDoc.vector_store} • {selectedDoc.chunk_count} chunks
              </Text>
            </Text>
            <Text style={styles.detailRow}>
              Status: <Text style={styles.detailVal}>{selectedDoc.status}</Text>
            </Text>
            {selectedDoc.created_at ? (
              <Text style={styles.detailRow}>
                Indexed:{' '}
                <Text style={styles.detailVal}>
                  {formatRelativeDate(selectedDoc.created_at)}
                </Text>
              </Text>
            ) : null}
          </View>
        ) : null}
      </ActionSheetModal>

      {/* System Setting Viewer / Editor Modal */}
      <ActionSheetModal
        visible={activeModal === 'setting_editor'}
        onClose={() => setActiveModal(null)}
        title={selectedSetting?.key || 'System Setting'}
        subtitle={selectedSetting?.category || 'Configuration'}
      >
        {selectedSetting ? (
          <View style={styles.formWrap}>
            {selectedSetting.description ? (
              <Text style={styles.bodyText}>{selectedSetting.description}</Text>
            ) : null}

            {isBooleanSetting ? (
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Enabled Value</Text>
                <Switch
                  value={editBoolVal}
                  disabled={!canEditSettings}
                  onValueChange={setEditBoolVal}
                  trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                  thumbColor={editBoolVal ? colors.success : '#F8FAFC'}
                />
              </View>
            ) : (
              <>
                <Text style={styles.fieldLabel}>
                  Value ({selectedSetting.data_type || 'string'})
                </Text>
                <TextInput
                  value={editValueStr}
                  onChangeText={setEditValueStr}
                  editable={canEditSettings}
                  multiline={typeof selectedSetting.value === 'object'}
                  numberOfLines={typeof selectedSetting.value === 'object' ? 6 : 2}
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    typeof selectedSetting.value === 'object' && styles.textAreaLarge,
                    !canEditSettings && styles.inputReadOnly,
                  ]}
                />
              </>
            )}

            {canEditSettings ? (
              <>
                <Text style={styles.fieldLabel}>Audit Reason (Mandatory) *</Text>
                <TextInput
                  value={editReason}
                  onChangeText={setEditReason}
                  placeholder="Why is this setting being updated?"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleSaveSetting}
                  style={[styles.primaryBtn, submitting && styles.btnDisabled]}
                >
                  {submitting ? (
                    <ActivityIndicator color={colors.textWhite} size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Save Setting</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.readOnlyNote}>
                You have view-only access to System Settings.
              </Text>
            )}
          </View>
        ) : null}
      </ActionSheetModal>

      {/* Audit Log Detail Modal */}
      <ActionSheetModal
        visible={activeModal === 'audit_detail'}
        onClose={() => setActiveModal(null)}
        title={selectedAudit?.action || 'Audit Event'}
        subtitle={`${selectedAudit?.entity_name || ''}${
          selectedAudit?.entity_id ? ` #${selectedAudit.entity_id}` : ''
        }`}
      >
        {selectedAudit ? (
          <View style={styles.formWrap}>
            <View style={styles.detailBox}>
              <Text style={styles.detailRow}>
                Performed By:{' '}
                <Text style={styles.detailVal}>
                  {selectedAudit.performed_by_name ||
                    selectedAudit.performed_by ||
                    'System'}
                </Text>
              </Text>
              <Text style={styles.detailRow}>
                Timestamp:{' '}
                <Text style={styles.detailVal}>
                  {formatRelativeDate(
                    selectedAudit.timestamp || selectedAudit.created_at
                  )}
                </Text>
              </Text>
              {selectedAudit.ip_address ? (
                <Text style={styles.detailRow}>
                  IP Address:{' '}
                  <Text style={styles.detailVal}>{selectedAudit.ip_address}</Text>
                </Text>
              ) : null}
            </View>

            {selectedAudit.old_state ? (
              <View style={styles.jsonBlock}>
                <Text style={styles.fieldLabel}>Previous State</Text>
                <Text style={styles.jsonText}>
                  {formatSettingValue(selectedAudit.old_state)}
                </Text>
              </View>
            ) : null}

            {selectedAudit.new_state ? (
              <View style={styles.jsonBlock}>
                <Text style={styles.fieldLabel}>New State</Text>
                <Text style={styles.jsonText}>
                  {formatSettingValue(selectedAudit.new_state)}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  headerAddBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
  headerRefreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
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
    padding: 16,
    gap: 12,
  },
  listHeaderWrap: {
    gap: 12,
    marginBottom: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statFlex: {
    flex: 1,
  },
  vectorCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
    ...shadows.card,
  },
  vectorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  vectorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  vectorInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  vectorInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.textPrimary,
  },
  vectorBtn: {
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vectorBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
  vectorResultsWrap: {
    gap: 8,
    paddingTop: 4,
  },
  vectorMatchBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  vectorMatchTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    marginRight: 8,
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cardSubtext: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  monoCode: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    marginTop: 2,
  },
  monoSmall: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  orderPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  docIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  settingKey: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  valuePreviewBox: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  valuePreviewText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  bodyText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  cardMeta: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  actorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  formWrap: {
    gap: 10,
    paddingBottom: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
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
  },
  inputReadOnly: {
    opacity: 0.75,
  },
  textAreaLarge: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  primaryBtn: {
    marginTop: 6,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textWhite,
  },
  detailBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  detailRow: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  detailVal: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  jsonBlock: {
    gap: 6,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  jsonText: {
    fontSize: 12,
    color: colors.textPrimary,
    lineHeight: 18,
  },
  readOnlyNote: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 6,
  },
});

export default MastersSettingsScreen;
