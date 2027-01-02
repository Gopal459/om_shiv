import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { apiClient, resolveMediaUrl } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission, hasSubmenuAccess } from '../../utils/permissions';
import {
  pickAndUploadDocumentOrImage,
  pickAndUploadPropertyPhotos,
} from '../../utils/imageUpload';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatInrPrice,
  formatRelativeDate,
  safeList,
  sanitizePhone,
} from '../../utils/formatters';
import { RootStackParamList } from '../../navigation/types';
import {
  ActionSheetModal,
  ActionSheetOption,
  EmptyState,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  ScreenHeader,
  DARK_BRAND_BG,
  StatCard,
  StatusBadge,
} from '../../components/ui';
import {
  AlertCircleIcon,
  InboxIcon,
  LayersIcon,
  MapPinIcon,
  MessageSquareIcon,
  PhoneIcon,
  PropertiesTabIcon,
  TrashIcon,
  UserOutlineIcon,
} from '../../components/CrmIcons';
import {
  CalendarIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  UsersIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

const PhotoPlusSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 28,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M16 5h6M19 2v6M3 16l5-5a2 2 0 0 1 2.83 0L16 16M14 14l1-1a2 2 0 0 1 2.83 0L21 16"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CameraBtnSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const FileDocSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M14 2v6h6M16 13H8M16 17H8M10 9H8"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

function isImagePath(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  const clean = rawUrl.trim().split('?')[0].toLowerCase();
  return (
    clean.endsWith('.jpg') ||
    clean.endsWith('.jpeg') ||
    clean.endsWith('.png') ||
    clean.endsWith('.webp')
  );
}

function extractFileName(rawUrl?: string | null, fallback = 'Attached file'): string {
  if (!rawUrl) return fallback;
  const clean = rawUrl.split('?')[0];
  const last = clean.split('/').pop();
  return last && last.trim() ? last.trim() : fallback;
}

type Props = NativeStackScreenProps<RootStackParamList, 'Projects'>;
type MainTab = 'projects' | 'enquiries';
type SegmentFilter = 'all' | '1' | '2';

interface FloorPlanItem {
  name: string;
  size: string;
  unit: string;
  price: string;
  image?: string;
}

interface ProjectSpecifications {
  flooring?: string;
  fittings?: string;
  walls?: string;
  furnished_type?: string;
}

interface ProjectItem {
  project_id: number;
  segment: number;
  segment_label?: string | null;
  project_name: string;
  project_slug: string;
  rera_number?: string | null;
  launching_date?: string | null;
  possession_date?: string | null;
  possession_status?: string | null;
  about_project?: string | null;
  builder_id?: number | null;
  builder_name: string;
  builder_mobile: string;
  builder_est_year?: string | null;
  builder_total_projects?: number | null;
  about_builder?: string | null;
  city: string;
  location: string;
  sublocality?: string | null;
  location_lat?: string | null;
  location_long?: string | null;
  category: string;
  property_type: string;
  sub_category?: string | null;
  price_from: number;
  price_to: number;
  total_area?: string | null;
  total_units: number;
  min_size?: string | null;
  max_size?: string | null;
  no_of_bhk: number;
  flors_data?: FloorPlanItem[];
  specifications?: ProjectSpecifications;
  nearby_facilities?: string[];
  reference_images?: string[];
  document_image?: string | null;
  brochre_image?: string | null;
  is_active: number;
  created_at?: string | null;
}

interface ProjectEnquiryItem {
  id: number;
  project_id: number;
  project_name: string;
  contact_name: string;
  phone_code?: string | null;
  contact_mobile: string;
  contact_email?: string | null;
  created_at?: string | null;
}

interface BuilderOption {
  id: number;
  employee_id: string;
  name: string;
  mobile: string;
}

const NEARBY_FACILITIES = [
  'Bus Station',
  'Petrol Pump',
  'Bank',
  'Park',
  'School',
  'Shopping Mall',
  'Hospital',
  'ATM',
  'Fitness',
  'Grocery',
  'Pharmacy',
  'Movie Theater',
  'Restaurant',
];

const CATEGORIES = ['Residential', 'Commercial', 'Industrial', 'Township'] as const;
const POSSESSION_STATUSES = [
  'Ready to Move',
  'Under Construction',
  'New Launch',
] as const;
const FURNISHED_TYPES = ['Unfurnished', 'Semi-Furnished', 'Fully Furnished'] as const;

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function extractApiError(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = anyErr?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg;
  }
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) return anyErr.message;
  return fallback;
}

function formatPriceRange(from?: number | null, to?: number | null): string {
  const f = typeof from === 'number' && Number.isFinite(from) && from > 0 ? from : 0;
  const t = typeof to === 'number' && Number.isFinite(to) && to > 0 ? to : 0;
  if (f <= 0 && t <= 0) return 'Price on Request';
  if (f > 0 && t > 0 && f !== t) {
    return `${formatInrPrice(f)} – ${formatInrPrice(t)}`;
  }
  return formatInrPrice(t || f);
}

export const ProjectsScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  // Permissions for 'projects' module
  const canAccessModule = hasPermission(user, 'projects');
  const canViewProjects = hasSubmenuAccess(user, 'projects', 'menu_all', ['view', 'create']);
  const canViewEnquiries = hasSubmenuAccess(user, 'projects', 'menu_enquiries', [
    'manage_leads',
    'view',
  ]);
  const canViewLeads = hasSubmenuAccess(user, 'projects', 'menu_leads', [
    'manage_leads',
    'view',
  ]);
  const canCreate = hasPermission(user, 'projects', 'create');
  const canDelete = hasPermission(user, 'projects', 'delete');
  const canManageLeads = hasPermission(user, 'projects', 'manage_leads');

  const allowedTabs = useMemo<MainTab[]>(() => {
    const tabs: MainTab[] = [];
    if (canViewProjects) tabs.push('projects');
    if (canViewEnquiries) tabs.push('enquiries');
    return tabs;
  }, [canViewProjects, canViewEnquiries]);

  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    const requested = route.params?.initialTab;
    if (requested === 'enquiries' && canViewEnquiries) return 'enquiries';
    if (requested === 'projects' && canViewProjects) return 'projects';
    return canViewProjects ? 'projects' : 'enquiries';
  });

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0]);
    }
  }, [allowedTabs, activeTab]);

  // Filters & search
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('all');

  // Data state
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [enquiries, setEnquiries] = useState<ProjectEnquiryItem[]>([]);
  const [builders, setBuilders] = useState<BuilderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Action sheet & secondary modal state
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Add / Edit Project modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fSegment, setFSegment] = useState<1 | 2>(1);
  const [fName, setFName] = useState('');
  const [fRera, setFRera] = useState('');
  const [fLaunchDate, setFLaunchDate] = useState('');
  const [fPossessionDate, setFPossessionDate] = useState('');
  const [fPossessionStatus, setFPossessionStatus] = useState<string>('Under Construction');
  const [fAboutProject, setFAboutProject] = useState('');

  const [fBuilderId, setFBuilderId] = useState<string>('');
  const [fBuilderName, setFBuilderName] = useState('');
  const [fBuilderMobile, setFBuilderMobile] = useState('');
  const [fBuilderEstYear, setFBuilderEstYear] = useState('');
  const [fBuilderTotalProjects, setFBuilderTotalProjects] = useState('0');
  const [fAboutBuilder, setFAboutBuilder] = useState('');

  const [fCity, setFCity] = useState('Alwar');
  const [fLocation, setFLocation] = useState('');
  const [fSublocality, setFSublocality] = useState('');
  const [fCategory, setFCategory] = useState<string>('Residential');
  const [fPropertyType, setFPropertyType] = useState('Apartment / Flat');
  const [fSubCategory, setFSubCategory] = useState('');

  const [fPriceFrom, setFPriceFrom] = useState('');
  const [fPriceTo, setFPriceTo] = useState('');
  const [fTotalArea, setFTotalArea] = useState('');
  const [fTotalUnits, setFTotalUnits] = useState('');
  const [fNoOfBhk, setFNoOfBhk] = useState(1);
  const [fFloorPlans, setFFloorPlans] = useState<FloorPlanItem[]>([
    { name: '2 BHK Classic', size: '', unit: 'Sq.Ft', price: '', image: '' },
  ]);

  const [fFlooring, setFFlooring] = useState('');
  const [fFittings, setFFittings] = useState('');
  const [fWalls, setFWalls] = useState('');
  const [fFurnishedType, setFFurnishedType] = useState<string>('Semi-Furnished');
  const [fFacilities, setFFacilities] = useState<string[]>([]);

  const [fRefImages, setFRefImages] = useState<string[]>([]);
  const [fDocumentImage, setFDocumentImage] = useState('');
  const [fBrochureImage, setFBrochureImage] = useState('');
  const [fIsActive, setFIsActive] = useState<0 | 1>(1);

  const [uploadingRefPhotos, setUploadingRefPhotos] = useState(false);
  const [uploadingBrochure, setUploadingBrochure] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [uploadingFloorPlanIdx, setUploadingFloorPlanIdx] = useState<number | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  // Lifecycle refs
  const listRequestIdRef = useRef(0);
  const detailRequestIdRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const buildersLoadedRef = useRef(false);
  const isFirstFocusRef = useRef(true);
  const sheetTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (sheetTransitionTimerRef.current) {
        clearTimeout(sheetTransitionTimerRef.current);
      }
    };
  }, []);

  const scheduleAfterSheetClose = useCallback((fn: () => void) => {
    if (sheetTransitionTimerRef.current) {
      clearTimeout(sheetTransitionTimerRef.current);
    }
    sheetTransitionTimerRef.current = setTimeout(() => {
      sheetTransitionTimerRef.current = null;
      fn();
    }, 220);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchBuilders = useCallback(async () => {
    if (!canCreate) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.PROJECTS.BUILDERS);
      const list = safeList<BuilderOption>(res.data);
      setBuilders(list.filter((b) => b && b.id));
      buildersLoadedRef.current = true;
    } catch {
      // Non-fatal
    }
  }, [canCreate]);

  const fetchData = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessModule || allowedTabs.length === 0) {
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
        const projectParams: Record<string, string> = {};
        if (segmentFilter !== 'all') projectParams.segment = segmentFilter;
        if (debouncedSearch) projectParams.search = debouncedSearch;

        const enquiryParams: Record<string, string> = {};
        if (debouncedSearch) enquiryParams.search = debouncedSearch;

        const [pRes, eRes] = await Promise.all([
          canViewProjects
            ? apiClient.get(ADMIN_ENDPOINTS.PROJECTS.LIST, { params: projectParams })
            : Promise.resolve({ data: { items: [] } }),
          canViewEnquiries
            ? apiClient.get(ADMIN_ENDPOINTS.PROJECTS.ENQUIRIES_LIST, {
                params: enquiryParams,
              })
            : Promise.resolve({ data: { items: [] } }),
        ]);

        if (reqId !== listRequestIdRef.current) return;

        setProjects(safeList<ProjectItem>(pRes.data, ['items', 'projects', 'data']));
        setEnquiries(safeList<ProjectEnquiryItem>(eRes.data, ['items', 'enquiries', 'data']));
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (reqId !== listRequestIdRef.current) return;
        setError(extractApiError(err, 'Unable to load projects data. Pull down to retry.'));
      } finally {
        if (reqId === listRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      canAccessModule,
      allowedTabs.length,
      canViewProjects,
      canViewEnquiries,
      segmentFilter,
      debouncedSearch,
    ]
  );

  useEffect(() => {
    if (!canAccessModule) {
      setLoading(false);
      return;
    }
    if (!buildersLoadedRef.current) {
      fetchBuilders();
    }
  }, [canAccessModule, fetchBuilders]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const fetchDataRef = useRef(fetchData);
  fetchDataRef.current = fetchData;

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      fetchDataRef.current({ silent: true });
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchData({ isRefresh: true });
  }, [fetchData]);

  const stats = useMemo(() => {
    const live = projects.filter((p) => p.is_active === 1).length;
    const trending = projects.filter((p) => p.segment === 2).length;
    return {
      totalProjects: projects.length,
      liveProjects: live,
      trendingProjects: trending,
      totalEnquiries: enquiries.length,
    };
  }, [projects, enquiries]);

  const segmentChips = useMemo<FilterChipItem<SegmentFilter>[]>(() => {
    const topCount = projects.filter((p) => p.segment !== 2).length;
    const trendCount = projects.filter((p) => p.segment === 2).length;
    return [
      { key: 'all', label: 'All Segments', count: projects.length },
      { key: '1', label: 'Top Projects', count: topCount },
      { key: '2', label: 'Trending', count: trendCount },
    ];
  }, [projects]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setFormError(null);
    setFSegment(1);
    setFName('');
    setFRera('');
    setFLaunchDate('');
    setFPossessionDate('');
    setFPossessionStatus('Under Construction');
    setFAboutProject('');
    setFBuilderId('');
    setFBuilderName('');
    setFBuilderMobile('');
    setFBuilderEstYear('');
    setFBuilderTotalProjects('0');
    setFAboutBuilder('');
    setFCity('Alwar');
    setFLocation('');
    setFSublocality('');
    setFCategory('Residential');
    setFPropertyType('Apartment / Flat');
    setFSubCategory('');
    setFPriceFrom('');
    setFPriceTo('');
    setFTotalArea('');
    setFTotalUnits('');
    setFNoOfBhk(1);
    setFFloorPlans([
      { name: '2 BHK Classic', size: '', unit: 'Sq.Ft', price: '', image: '' },
    ]);
    setFFlooring('');
    setFFittings('');
    setFWalls('');
    setFFurnishedType('Semi-Furnished');
    setFFacilities([]);
    setFRefImages([]);
    setFDocumentImage('');
    setFBrochureImage('');
    setFIsActive(1);
    setUploadingRefPhotos(false);
    setUploadingBrochure(false);
    setUploadingDocument(false);
    setUploadingFloorPlanIdx(null);
    setUploadErrorMsg(null);
  }, []);

  const populateFormFromProject = useCallback((p: ProjectItem) => {
    setFSegment(p.segment === 2 ? 2 : 1);
    setFName(p.project_name || '');
    setFRera(p.rera_number || '');
    setFLaunchDate(p.launching_date || '');
    setFPossessionDate(p.possession_date || '');
    setFPossessionStatus(p.possession_status || 'Under Construction');
    setFAboutProject(p.about_project || '');
    setFBuilderId(p.builder_id ? String(p.builder_id) : '');
    setFBuilderName(p.builder_name || '');
    setFBuilderMobile(p.builder_mobile || '');
    setFBuilderEstYear(p.builder_est_year || '');
    setFBuilderTotalProjects(String(p.builder_total_projects ?? 0));
    setFAboutBuilder(p.about_builder || '');
    setFCity(p.city || 'Alwar');
    setFLocation(p.location || '');
    setFSublocality(p.sublocality || '');
    setFCategory(p.category || 'Residential');
    setFPropertyType(p.property_type || 'Apartment / Flat');
    setFSubCategory(p.sub_category || '');
    setFPriceFrom(p.price_from ? String(p.price_from) : '');
    setFPriceTo(p.price_to ? String(p.price_to) : '');
    setFTotalArea(p.total_area || '');
    setFTotalUnits(p.total_units ? String(p.total_units) : '');

    const plans = Array.isArray(p.flors_data) ? p.flors_data : [];
    const bhkCount = Math.max(1, p.no_of_bhk || plans.length || 1);
    setFNoOfBhk(bhkCount);
    if (plans.length > 0) {
      setFFloorPlans(
        plans.map((fp, i) => ({
          name: fp.name || `${i + 1} BHK Plan`,
          size: fp.size || '',
          unit: fp.unit || 'Sq.Ft',
          price: fp.price || '',
          image: fp.image || '',
        }))
      );
    } else {
      setFFloorPlans(
        Array.from({ length: bhkCount }, (_, idx) => ({
          name: `${idx + 1} BHK Plan`,
          size: '',
          unit: 'Sq.Ft',
          price: '',
          image: '',
        }))
      );
    }

    setFFlooring(p.specifications?.flooring || '');
    setFFittings(p.specifications?.fittings || '');
    setFWalls(p.specifications?.walls || '');
    setFFurnishedType(p.specifications?.furnished_type || 'Semi-Furnished');
    setFFacilities(Array.isArray(p.nearby_facilities) ? p.nearby_facilities : []);
    setFRefImages(Array.isArray(p.reference_images) ? p.reference_images : []);
    setFDocumentImage(p.document_image || '');
    setFBrochureImage(p.brochre_image || '');
    setFIsActive(p.is_active === 0 ? 0 : 1);
    setUploadErrorMsg(null);
  }, []);

  const openCreateModal = useCallback(() => {
    if (!canCreate) return;
    resetForm();
    setFormOpen(true);
  }, [canCreate, resetForm]);

  const openEditModal = useCallback(
    async (proj: ProjectItem) => {
      if (!canCreate) return;
      resetForm();
      setEditingId(proj.project_id);
      populateFormFromProject(proj);
      setFormOpen(true);
      setFormLoading(true);

      const reqId = ++detailRequestIdRef.current;
      try {
        const endpoint = ADMIN_ENDPOINTS.PROJECTS.DETAIL.replace(
          ':id',
          String(proj.project_id)
        );
        const res = await apiClient.get(endpoint);
        if (reqId !== detailRequestIdRef.current) return;
        if (res.data && typeof res.data === 'object') {
          populateFormFromProject(res.data as ProjectItem);
        }
      } catch (err) {
        if (reqId !== detailRequestIdRef.current) return;
        setFormError(extractApiError(err, 'Loaded summary; latest project details failed to sync.'));
      } finally {
        if (reqId === detailRequestIdRef.current) {
          setFormLoading(false);
        }
      }
    },
    [canCreate, resetForm, populateFormFromProject]
  );

  const handleBhkCountChange = useCallback((nextCount: number) => {
    const safe = Math.max(1, Math.min(10, nextCount));
    setFNoOfBhk(safe);
    setFFloorPlans((prev) => {
      if (prev.length === safe) return prev;
      if (prev.length > safe) return prev.slice(0, safe);
      const extra: FloorPlanItem[] = Array.from({ length: safe - prev.length }, (_, idx) => ({
        name: `${prev.length + idx + 1} BHK Plan`,
        size: '',
        unit: 'Sq.Ft',
        price: '',
        image: '',
      }));
      return [...prev, ...extra];
    });
  }, []);

  const handleOpenAttachment = useCallback((rawUrl?: string | null) => {
    const resolved = resolveMediaUrl(rawUrl);
    if (!resolved) return;
    Linking.openURL(resolved).catch(() => {
      Alert.alert('Cannot Open File', 'Unable to open this file on your device.');
    });
  }, []);

  const handleUploadReferencePhotos = useCallback(
    async (source: 'library' | 'camera') => {
      const remaining = Math.max(0, 10 - fRefImages.length);
      if (remaining <= 0) {
        setUploadErrorMsg('Maximum 10 reference photos reached. Remove one to upload more.');
        return;
      }
      setUploadingRefPhotos(true);
      setUploadErrorMsg(null);
      try {
        const res = await pickAndUploadPropertyPhotos(
          source,
          remaining,
          '/projects/upload-file?kind=image'
        );
        if (res.cancelled) return;
        if (res.uploadedUrls.length > 0) {
          setFRefImages((prev) => {
            const next = [...prev];
            for (const u of res.uploadedUrls) {
              if (u && !next.includes(u) && next.length < 10) {
                next.push(u);
              }
            }
            return next;
          });
          setFormError(null);
        }
        if (res.errors.length > 0) {
          setUploadErrorMsg(res.errors.join('\n'));
        }
      } catch (err) {
        setUploadErrorMsg(extractApiError(err, 'Failed to upload reference photos.'));
      } finally {
        setUploadingRefPhotos(false);
      }
    },
    [fRefImages.length]
  );

  const handleUploadFloorPlanImage = useCallback(async (idx: number) => {
    setUploadingFloorPlanIdx(idx);
    setUploadErrorMsg(null);
    try {
      const res = await pickAndUploadPropertyPhotos(
        'library',
        1,
        '/projects/upload-file?kind=image'
      );
      if (res.cancelled) return;
      if (res.uploadedUrls.length > 0) {
        const uploadedUrl = res.uploadedUrls[0];
        setFFloorPlans((prev) =>
          prev.map((row, i) => (i === idx ? { ...row, image: uploadedUrl } : row))
        );
      }
      if (res.errors.length > 0) {
        setFormError(res.errors.join('\n'));
      }
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to upload floor plan image.'));
    } finally {
      setUploadingFloorPlanIdx(null);
    }
  }, []);

  const handleUploadBrochure = useCallback(async () => {
    setUploadingBrochure(true);
    setUploadErrorMsg(null);
    try {
      const res = await pickAndUploadDocumentOrImage('/projects/upload-file?kind=brochure');
      if (res.cancelled) return;
      if (res.url) {
        setFBrochureImage(res.url);
      }
      if (res.error) {
        setUploadErrorMsg(res.error);
      }
    } catch (err) {
      setUploadErrorMsg(extractApiError(err, 'Failed to upload project brochure.'));
    } finally {
      setUploadingBrochure(false);
    }
  }, []);

  const handleUploadApprovalDocument = useCallback(async () => {
    setUploadingDocument(true);
    setUploadErrorMsg(null);
    try {
      const res = await pickAndUploadDocumentOrImage('/projects/upload-file?kind=document');
      if (res.cancelled) return;
      if (res.url) {
        setFDocumentImage(res.url);
      }
      if (res.error) {
        setUploadErrorMsg(res.error);
      }
    } catch (err) {
      setUploadErrorMsg(extractApiError(err, 'Failed to upload approval document.'));
    } finally {
      setUploadingDocument(false);
    }
  }, []);

  const handleSaveProject = useCallback(async () => {
    if (!canCreate) return;
    setFormError(null);

    if (fName.trim().length < 2) {
      setFormError('Project name must be at least 2 characters.');
      return;
    }
    if (fBuilderName.trim().length < 2) {
      setFormError('Builder name must be at least 2 characters.');
      return;
    }
    const cleanMobile = sanitizePhone(fBuilderMobile);
    if (!/^[0-9]{10}$/.test(cleanMobile)) {
      setFormError('Builder mobile must be an exact 10-digit number.');
      return;
    }
    if (fLocation.trim().length < 2) {
      setFormError('Location is required.');
      return;
    }
    const cleanRefs = fRefImages.map((u) => u.trim()).filter(Boolean);
    if (cleanRefs.length < 3) {
      setFormError('Please upload minimum 3 project reference photos.');
      return;
    }
    const validPlans = fFloorPlans.filter((fp) => fp.name.trim().length > 0);
    if (validPlans.length !== fNoOfBhk) {
      setFormError(`Floor plan count (${validPlans.length}) must match No. of BHK (${fNoOfBhk}).`);
      return;
    }

    const payload = {
      segment: fSegment,
      project_name: fName.trim(),
      rera_number: fRera.trim() || null,
      launching_date: fLaunchDate.trim() || null,
      possession_date: fPossessionDate.trim() || null,
      possession_status: fPossessionStatus,
      about_project: fAboutProject.trim() || null,
      builder_id: fBuilderId ? Number(fBuilderId) : null,
      builder_name: fBuilderName.trim(),
      builder_mobile: cleanMobile,
      builder_est_year: fBuilderEstYear.trim() || null,
      builder_total_projects: Number(fBuilderTotalProjects) || 0,
      about_builder: fAboutBuilder.trim() || null,
      city: fCity.trim() || 'Alwar',
      location: fLocation.trim(),
      sublocality: fSublocality.trim() || null,
      category: fCategory,
      property_type: fPropertyType.trim() || 'Apartment / Flat',
      sub_category: fSubCategory.trim() || null,
      price_from: parseFloat(fPriceFrom) || 0,
      price_to: parseFloat(fPriceTo) || 0,
      total_area: fTotalArea.trim() || null,
      total_units: Number(fTotalUnits) || 0,
      no_of_bhk: fNoOfBhk,
      flors_data: validPlans,
      specifications: {
        flooring: fFlooring.trim(),
        fittings: fFittings.trim(),
        walls: fWalls.trim(),
        furnished_type: fFurnishedType,
      },
      nearby_facilities: fFacilities,
      reference_images: cleanRefs,
      document_image: fDocumentImage.trim() || null,
      brochre_image: fBrochureImage.trim() || null,
      is_active: fIsActive,
    };

    setSaving(true);
    try {
      if (editingId) {
        const endpoint = ADMIN_ENDPOINTS.PROJECTS.UPDATE.replace(':id', String(editingId));
        await apiClient.put(endpoint, payload);
        setBanner({ type: 'success', text: `${payload.project_name} updated.` });
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.PROJECTS.CREATE, payload);
        setBanner({ type: 'success', text: `${payload.project_name} created.` });
      }
      setFormOpen(false);
      await fetchData({ silent: true });
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to save project.'));
    } finally {
      setSaving(false);
    }
  }, [
    canCreate,
    editingId,
    fSegment,
    fName,
    fRera,
    fLaunchDate,
    fPossessionDate,
    fPossessionStatus,
    fAboutProject,
    fBuilderId,
    fBuilderName,
    fBuilderMobile,
    fBuilderEstYear,
    fBuilderTotalProjects,
    fAboutBuilder,
    fCity,
    fLocation,
    fSublocality,
    fCategory,
    fPropertyType,
    fSubCategory,
    fPriceFrom,
    fPriceTo,
    fTotalArea,
    fTotalUnits,
    fNoOfBhk,
    fFloorPlans,
    fFlooring,
    fFittings,
    fWalls,
    fFurnishedType,
    fFacilities,
    fRefImages,
    fDocumentImage,
    fBrochureImage,
    fIsActive,
    fetchData,
  ]);

  const handleSetProjectStatus = useCallback(
    async (proj: ProjectItem, nextActive: 0 | 1) => {
      if (nextActive === 0 && !canDelete) return;
      if (nextActive === 1 && !canCreate) return;

      setTogglingId(proj.project_id);
      setBanner(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.PROJECTS.STATUS.replace(
          ':id',
          String(proj.project_id)
        );
        await apiClient.patch(endpoint, { is_active: nextActive });
        setBanner({
          type: 'success',
          text:
            nextActive === 1
              ? `${proj.project_name} is now Active (Live).`
              : `${proj.project_name} has been archived / hidden.`,
        });
        await fetchData({ silent: true });
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractApiError(err, 'Failed to update project status.'),
        });
      } finally {
        setTogglingId(null);
      }
    },
    [canCreate, canDelete, fetchData]
  );

  const confirmArchiveDelete = useCallback(
    (proj: ProjectItem) => {
      if (!canDelete) return;
      Alert.alert(
        'Archive / Delete Project',
        `Hide "${proj.project_name}" from live listings and mark it inactive?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Archive Project',
            style: 'destructive',
            onPress: () => handleSetProjectStatus(proj, 0),
          },
        ]
      );
    },
    [canDelete, handleSetProjectStatus]
  );

  const handleCallPhone = useCallback((rawPhone?: string | null, label?: string) => {
    if (!isDialablePhone(rawPhone)) {
      Alert.alert(
        'Phone Unavailable',
        'Phone number is masked or incomplete and cannot be dialed.'
      );
      return;
    }
    const url = buildTelUrl(rawPhone);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Cannot Open Dialer', `Please dial ${label || rawPhone || ''} manually.`);
    });
  }, []);

  const handleWhatsAppPhone = useCallback(
    (rawPhone?: string | null, contactName?: string | null, projectName?: string | null) => {
      if (!isDialablePhone(rawPhone)) {
        Alert.alert(
          'WhatsApp Unavailable',
          'Phone number is masked or incomplete and cannot open WhatsApp.'
        );
        return;
      }
      const text = `Hi ${contactName || 'there'}, reaching out from Propira regarding ${
        projectName || 'our real estate project'
      }.`;
      const url = buildWhatsAppUrl(rawPhone, text);
      if (!url) return;
      Linking.openURL(url).catch(() => {
        Alert.alert('Cannot Open WhatsApp', 'WhatsApp could not be opened on this device.');
      });
    },
    []
  );

  const actionOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedProject) return [];
    const opts: ActionSheetOption[] = [];

    if (canCreate) {
      opts.push({
        key: 'edit',
        label: 'Edit Project',
        subtitle: 'Update tower details, floor plans, pricing & media',
        icon: <PropertiesTabIcon size={18} color={colors.primary} />,
        onPress: () => {
          const target = selectedProject;
          setActionSheetOpen(false);
          scheduleAfterSheetClose(() => openEditModal(target));
        },
      });
    }

    if (canViewLeads) {
      opts.push({
        key: 'leads',
        label: 'Open Project Leads CRM',
        subtitle: 'Manage PP00x buyer leads & follow-ups',
        icon: <UsersIcon size={18} color="#2563EB" />,
        onPress: () => {
          setActionSheetOpen(false);
          scheduleAfterSheetClose(() => navigation.navigate('ProjectLeads'));
        },
      });
    }

    if (isDialablePhone(selectedProject.builder_mobile)) {
      opts.push({
        key: 'call_builder',
        label: `Call Builder (${selectedProject.builder_name})`,
        subtitle: selectedProject.builder_mobile,
        icon: <PhoneIcon size={18} color={colors.success} />,
        onPress: () => {
          const target = selectedProject;
          setActionSheetOpen(false);
          scheduleAfterSheetClose(() =>
            handleCallPhone(target.builder_mobile, target.builder_name)
          );
        },
      });
    }

    if (selectedProject.is_active !== 1 && canCreate) {
      opts.push({
        key: 'activate',
        label: 'Mark Active (Live)',
        subtitle: 'Publish this project on the website & app',
        icon: <CheckCircleIcon size={18} color={colors.success} />,
        onPress: () => {
          const target = selectedProject;
          setActionSheetOpen(false);
          scheduleAfterSheetClose(() => handleSetProjectStatus(target, 1));
        },
      });
    }

    if (selectedProject.is_active === 1 && canDelete) {
      opts.push({
        key: 'delete',
        label: 'Archive / Delete Project',
        subtitle: 'Hide from website & mark inactive',
        icon: <TrashIcon size={18} color="#B91C1C" />,
        destructive: true,
        onPress: () => {
          const target = selectedProject;
          setActionSheetOpen(false);
          scheduleAfterSheetClose(() => confirmArchiveDelete(target));
        },
      });
    }

    return opts;
  }, [
    selectedProject,
    canCreate,
    canViewLeads,
    canDelete,
    navigation,
    scheduleAfterSheetClose,
    openEditModal,
    handleCallPhone,
    handleSetProjectStatus,
    confirmArchiveDelete,
  ]);

  const renderProjectCard = useCallback(
    ({ item }: { item: ProjectItem }) => {
      const thumbUrl = resolveMediaUrl(item.reference_images?.[0]);
      const isTrending = item.segment === 2;
      const isLive = item.is_active === 1;
      const dialable = isDialablePhone(item.builder_mobile);
      const isBusy = togglingId === item.project_id;

      return (
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => {
            setSelectedProject(item);
            setActionSheetOpen(true);
          }}
          style={styles.card}
        >
          <View style={styles.cardTopRow}>
            {thumbUrl ? (
              <Image source={{ uri: thumbUrl }} style={styles.thumb} resizeMode="cover" />
            ) : (
              <View style={[styles.thumb, styles.thumbPlaceholder]}>
                <PropertiesTabIcon size={22} color={colors.primary} />
              </View>
            )}

            <View style={styles.cardTitleCol}>
              <View style={styles.badgeRow}>
                <StatusBadge
                  label={isTrending ? 'Trending' : 'Top Project'}
                  tone={isTrending ? 'danger' : 'info'}
                  size="sm"
                />
                <StatusBadge
                  label={isLive ? 'Active' : 'Inactive'}
                  tone={isLive ? 'success' : 'neutral'}
                  size="sm"
                />
              </View>
              <Text style={styles.projectTitle} numberOfLines={1}>
                {item.project_name}
              </Text>
              <Text style={styles.reraText} numberOfLines={1}>
                {item.rera_number || item.project_slug}
              </Text>
            </View>
          </View>

          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <MapPinIcon size={14} color={colors.primary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {[item.sublocality, item.location, item.city].filter(Boolean).join(', ')}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <UserOutlineIcon size={14} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.builder_name} • {item.builder_mobile || '—'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <LayersIcon size={14} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.category} • {item.property_type} • {item.no_of_bhk} BHK Plans •{' '}
                {item.total_units || 0} Units
              </Text>
            </View>
          </View>

          <View style={styles.cardFooter}>
            <View style={styles.priceBlock}>
              <Text style={styles.priceLabel}>Price Range</Text>
              <Text style={styles.priceValue} numberOfLines={1}>
                {formatPriceRange(item.price_from, item.price_to)}
              </Text>
            </View>

            <View style={styles.cardActions}>
              {dialable ? (
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={() => handleCallPhone(item.builder_mobile, item.builder_name)}
                  style={[styles.iconActionBtn, styles.callIconBtn]}
                  accessibilityLabel="Call builder"
                >
                  <PhoneIcon size={15} color={colors.success} />
                </TouchableOpacity>
              ) : null}

              {canCreate ? (
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={() => openEditModal(item)}
                  style={styles.pillActionBtn}
                >
                  <Text style={styles.pillActionText}>Edit</Text>
                </TouchableOpacity>
              ) : null}

              {isLive && canDelete ? (
                <TouchableOpacity
                  activeOpacity={0.78}
                  disabled={isBusy}
                  onPress={() => confirmArchiveDelete(item)}
                  style={[styles.iconActionBtn, styles.deleteIconBtn]}
                  accessibilityLabel="Archive project"
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#B91C1C" />
                  ) : (
                    <TrashIcon size={15} color="#B91C1C" />
                  )}
                </TouchableOpacity>
              ) : !isLive && canCreate ? (
                <TouchableOpacity
                  activeOpacity={0.78}
                  disabled={isBusy}
                  onPress={() => handleSetProjectStatus(item, 1)}
                  style={[styles.pillActionBtn, styles.activateBtn]}
                >
                  <Text style={styles.activateBtnText}>
                    {isBusy ? '...' : 'Go Live'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </TouchableOpacity>
      );
    },
    [
      togglingId,
      canCreate,
      canDelete,
      handleCallPhone,
      openEditModal,
      confirmArchiveDelete,
      handleSetProjectStatus,
    ]
  );

  const renderEnquiryCard = useCallback(
    ({ item }: { item: ProjectEnquiryItem }) => {
      const dialable = isDialablePhone(item.contact_mobile);
      const displayPhone = `${item.phone_code || '+91'} ${item.contact_mobile || '—'}`.trim();

      return (
        <View style={styles.card}>
          <View style={styles.enquiryHeader}>
            <StatusBadge label={`#${item.id}`} tone="primary" size="sm" showDot={false} />
            <Text style={styles.enquiryDate}>{formatRelativeDate(item.created_at)}</Text>
          </View>

          <Text style={styles.enquiryName}>{item.contact_name}</Text>
          <Text style={styles.enquiryProject} numberOfLines={1}>
            {item.project_name}
          </Text>

          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <PhoneIcon size={14} color={colors.textSecondary} />
              <Text style={styles.metaText}>{displayPhone}</Text>
            </View>
            {item.contact_email ? (
              <View style={styles.metaRow}>
                <InboxIcon size={14} color={colors.textSecondary} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {item.contact_email}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.enquiryActions}>
            {canManageLeads && dialable ? (
              <>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleCallPhone(item.contact_mobile, item.contact_name)}
                  style={[styles.commBtn, styles.callBtn]}
                >
                  <PhoneIcon size={14} color={colors.success} />
                  <Text style={styles.callBtnText}>Call</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() =>
                    handleWhatsAppPhone(
                      item.contact_mobile,
                      item.contact_name,
                      item.project_name
                    )
                  }
                  style={[styles.commBtn, styles.waBtn]}
                >
                  <MessageSquareIcon size={14} color="#15803D" />
                  <Text style={styles.waBtnText}>WhatsApp</Text>
                </TouchableOpacity>
              </>
            ) : null}

            {canViewLeads ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => navigation.navigate('ProjectLeads')}
                style={[styles.commBtn, styles.crmLinkBtn]}
              >
                <Text style={styles.crmLinkText}>Leads CRM</Text>
                <ChevronRightIcon size={14} color={colors.primary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      );
    },
    [canManageLeads, canViewLeads, handleCallPhone, handleWhatsAppPhone, navigation]
  );

  if (!canAccessModule || allowedTabs.length === 0) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title="Projects"
          subtitle="Launches, towers & enquiries"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to view Builder Projects or Project Enquiries."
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
        title="Projects"
        subtitle={`${stats.totalProjects} projects • ${stats.totalEnquiries} enquiries`}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <View style={styles.headerActions}>
            {canViewLeads ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => navigation.navigate('ProjectLeads')}
                style={styles.headerLeadsBtn}
              >
                <Text style={styles.headerLeadsText}>Leads</Text>
              </TouchableOpacity>
            ) : null}
            {canCreate ? (
              <TouchableOpacity
                activeOpacity={0.84}
                onPress={openCreateModal}
                style={styles.headerAddBtn}
              >
                <Text style={styles.headerAddText}>+ New</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
      />

      <View style={styles.bodySheet}>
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
          <Text style={styles.bannerDismiss}>Dismiss</Text>
        </TouchableOpacity>
      ) : null}

      {/* Top Controls */}
      <View style={styles.controlsWrap}>
        {/* Stat Cards */}
        <View style={styles.statsRow}>
          <StatCard
            label="Total Projects"
            value={stats.totalProjects}
            subtitle={`${stats.liveProjects} live`}
            accentColor={colors.primary}
            style={styles.statItem}
          />
          <StatCard
            label="Trending"
            value={stats.trendingProjects}
            subtitle="Featured launches"
            accentColor="#B51419"
            style={styles.statItem}
          />
          <StatCard
            label="Enquiries"
            value={stats.totalEnquiries}
            subtitle="Buyer leads"
            accentColor="#1E1E1E"
            style={styles.statItem}
            onPress={canViewEnquiries ? () => setActiveTab('enquiries') : undefined}
          />
        </View>

        {/* Segmented Tabs */}
        {allowedTabs.length > 1 ? (
          <View style={styles.segmentedRow}>
            {canViewProjects ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setActiveTab('projects')}
                style={[
                  styles.segmentBtn,
                  activeTab === 'projects' && styles.segmentBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentBtnText,
                    activeTab === 'projects' && styles.segmentBtnTextActive,
                  ]}
                >
                  All Projects ({projects.length})
                </Text>
              </TouchableOpacity>
            ) : null}

            {canViewEnquiries ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setActiveTab('enquiries')}
                style={[
                  styles.segmentBtn,
                  activeTab === 'enquiries' && styles.segmentBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentBtnText,
                    activeTab === 'enquiries' && styles.segmentBtnTextActive,
                  ]}
                >
                  Enquiries ({enquiries.length})
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={
            activeTab === 'projects'
              ? 'Search project, RERA, builder, city...'
              : 'Search contact name, mobile, project...'
          }
          style={styles.searchBar}
        />

        {activeTab === 'projects' ? (
          <FilterChipBar
            items={segmentChips}
            selectedKey={segmentFilter}
            onSelect={setSegmentFilter}
            contentContainerStyle={styles.chipContent}
          />
        ) : null}
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <AlertCircleIcon size={18} color="#B91C1C" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading builder projects...</Text>
        </View>
      ) : activeTab === 'projects' ? (
        <FlatList
          data={projects}
          keyExtractor={(item) => String(item.project_id)}
          renderItem={renderProjectCard}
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
          ListEmptyComponent={
            <EmptyState
              title="No Projects Found"
              description={
                debouncedSearch || segmentFilter !== 'all'
                  ? 'Try clearing your search or segment filter.'
                  : 'Create your first builder township or project.'
              }
              actionLabel={canCreate ? 'Add Project' : undefined}
              onAction={canCreate ? openCreateModal : undefined}
            />
          }
        />
      ) : (
        <FlatList
          data={enquiries}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderEnquiryCard}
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
          ListEmptyComponent={
            <EmptyState
              title="No Project Enquiries"
              description={
                debouncedSearch
                  ? 'No enquiries match your current search.'
                  : 'Website project enquiries will appear here.'
              }
              actionLabel={canViewLeads ? 'Open Project Leads' : undefined}
              onAction={canViewLeads ? () => navigation.navigate('ProjectLeads') : undefined}
            />
          }
        />
      )}
      </View>

      {/* Project Action Sheet */}
      <ActionSheetModal
        visible={actionSheetOpen}
        onClose={() => setActionSheetOpen(false)}
        title={selectedProject?.project_name || 'Project Actions'}
        subtitle={
          selectedProject
            ? `${selectedProject.builder_name} • ${selectedProject.location}, ${selectedProject.city}`
            : undefined
        }
        options={actionOptions}
      />

      {/* Add / Edit Project Modal */}
      <ActionSheetModal
        visible={formOpen}
        onClose={() => {
          const busy =
            saving ||
            uploadingRefPhotos ||
            uploadingBrochure ||
            uploadingDocument ||
            uploadingFloorPlanIdx !== null;
          if (!busy) setFormOpen(false);
        }}
        title={editingId ? 'Edit Builder Project' : 'Add Builder Project'}
        subtitle="Township metadata, dynamic BHK plans, facilities & 3+ images"
      >
        <View style={styles.formBody}>
          {formLoading ? (
            <View style={styles.inlineLoader}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.inlineLoaderText}>Syncing latest project details...</Text>
            </View>
          ) : null}

          {formError ? (
            <View style={styles.formErrorBox}>
              <AlertCircleIcon size={16} color="#B91C1C" />
              <Text style={styles.formErrorText}>{formError}</Text>
            </View>
          ) : null}

          {/* Section 1: Segment & Identity */}
          <Text style={styles.sectionHeading}>1. Segment & Project Info</Text>
          <View style={styles.choiceRow}>
            {[
              { val: 1 as const, label: 'Top Project' },
              { val: 2 as const, label: 'Trending Project' },
            ].map((seg) => (
              <TouchableOpacity
                key={seg.val}
                activeOpacity={0.8}
                onPress={() => setFSegment(seg.val)}
                style={[styles.choiceChip, fSegment === seg.val && styles.choiceChipActive]}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    fSegment === seg.val && styles.choiceChipTextActive,
                  ]}
                >
                  {seg.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Project Name *</Text>
          <TextInput
            value={fName}
            onChangeText={setFName}
            placeholder="e.g. Alwar Royal Residency"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>RERA Number</Text>
              <TextInput
                value={fRera}
                onChangeText={setFRera}
                placeholder="RAJ/P/2026/..."
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Possession Status</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.choiceRow}>
                  {POSSESSION_STATUSES.map((st) => (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setFPossessionStatus(st)}
                      style={[
                        styles.miniChip,
                        fPossessionStatus === st && styles.choiceChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniChipText,
                          fPossessionStatus === st && styles.choiceChipTextActive,
                        ]}
                      >
                        {st}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Launch Date (YYYY-MM-DD)</Text>
              <TextInput
                value={fLaunchDate}
                onChangeText={setFLaunchDate}
                placeholder="2026-01-15"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Possession Date</Text>
              <TextInput
                value={fPossessionDate}
                onChangeText={setFPossessionDate}
                placeholder="2027-12-31"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>About Project</Text>
          <TextInput
            value={fAboutProject}
            onChangeText={setFAboutProject}
            placeholder="Brief overview of the township..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          {/* Section 2: Builder Details */}
          <Text style={styles.sectionHeading}>2. Builder Details</Text>
          {builders.length > 0 ? (
            <>
              <Text style={styles.fieldLabel}>Quick Pick Staff / Builder</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalPills}
              >
                {builders.map((b) => {
                  const selected = fBuilderId === String(b.id);
                  return (
                    <TouchableOpacity
                      key={b.id}
                      onPress={() => {
                        setFBuilderId(String(b.id));
                        if (!fBuilderName.trim()) setFBuilderName(b.name);
                        const digits = sanitizePhone(b.mobile);
                        if (!fBuilderMobile.trim() && /^[0-9]{10}$/.test(digits)) {
                          setFBuilderMobile(digits);
                        }
                      }}
                      style={[styles.miniChip, selected && styles.choiceChipActive]}
                    >
                      <Text
                        style={[
                          styles.miniChipText,
                          selected && styles.choiceChipTextActive,
                        ]}
                      >
                        {b.name} ({b.employee_id})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Builder Name *</Text>
              <TextInput
                value={fBuilderName}
                onChangeText={setFBuilderName}
                placeholder="Builder name"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Builder Mobile (10-digit) *</Text>
              <TextInput
                value={fBuilderMobile}
                onChangeText={(txt) => setFBuilderMobile(sanitizePhone(txt).slice(0, 10))}
                placeholder="9876543210"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Est. Year</Text>
              <TextInput
                value={fBuilderEstYear}
                onChangeText={setFBuilderEstYear}
                placeholder="e.g. 2014"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Total Builder Projects</Text>
              <TextInput
                value={fBuilderTotalProjects}
                onChangeText={(txt) => setFBuilderTotalProjects(txt.replace(/\D/g, ''))}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
          </View>

          {/* Section 3: Location & Category */}
          <Text style={styles.sectionHeading}>3. Category & Location</Text>
          <View style={styles.choiceRow}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat}
                onPress={() => setFCategory(cat)}
                style={[styles.miniChip, fCategory === cat && styles.choiceChipActive]}
              >
                <Text
                  style={[
                    styles.miniChipText,
                    fCategory === cat && styles.choiceChipTextActive,
                  ]}
                >
                  {cat}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>City *</Text>
              <TextInput
                value={fCity}
                onChangeText={setFCity}
                placeholder="Alwar"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Location *</Text>
              <TextInput
                value={fLocation}
                onChangeText={setFLocation}
                placeholder="Tijara Road"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Sublocality</Text>
              <TextInput
                value={fSublocality}
                onChangeText={setFSublocality}
                placeholder="Sector 4"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Property Type</Text>
              <TextInput
                value={fPropertyType}
                onChangeText={setFPropertyType}
                placeholder="Apartment / Flat"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          {/* Section 4: Pricing & BHK Floor Plans */}
          <Text style={styles.sectionHeading}>4. Pricing & Floor Plans</Text>
          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Price From (₹)</Text>
              <TextInput
                value={fPriceFrom}
                onChangeText={(t) => setFPriceFrom(t.replace(/[^0-9.]/g, ''))}
                placeholder="3500000"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Price To (₹)</Text>
              <TextInput
                value={fPriceTo}
                onChangeText={(t) => setFPriceTo(t.replace(/[^0-9.]/g, ''))}
                placeholder="6500000"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>Total Units</Text>
              <TextInput
                value={fTotalUnits}
                onChangeText={(t) => setFTotalUnits(t.replace(/\D/g, ''))}
                placeholder="120"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.fieldLabel}>No. of BHK Plans (1–10)</Text>
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  onPress={() => handleBhkCountChange(fNoOfBhk - 1)}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.stepperValue}>{fNoOfBhk}</Text>
                <TouchableOpacity
                  onPress={() => handleBhkCountChange(fNoOfBhk + 1)}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {fFloorPlans.map((fp, idx) => {
            const fpThumbUri = fp.image ? resolveMediaUrl(fp.image) : '';
            const isUploadingThisPlan = uploadingFloorPlanIdx === idx;
            return (
              <View key={idx} style={styles.floorPlanCard}>
                <Text style={styles.floorPlanHeading}>Floor Plan #{idx + 1}</Text>
                <TextInput
                  value={fp.name}
                  onChangeText={(val) =>
                    setFFloorPlans((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, name: val } : row))
                    )
                  }
                  placeholder={`Plan ${idx + 1} Name *`}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
                <View style={styles.twoColRow}>
                  <View style={styles.colHalf}>
                    <TextInput
                      value={fp.size}
                      onChangeText={(val) =>
                        setFFloorPlans((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, size: val } : row))
                        )
                      }
                      placeholder="Size (e.g. 1250)"
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.colHalf}>
                    <TextInput
                      value={fp.price}
                      onChangeText={(val) =>
                        setFFloorPlans((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, price: val } : row))
                        )
                      }
                      placeholder="Price (₹)"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="numeric"
                      style={styles.input}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.82}
                  disabled={uploadingFloorPlanIdx !== null}
                  onPress={() => handleUploadFloorPlanImage(idx)}
                  style={[
                    styles.floorPlanUploadBtn,
                    uploadingFloorPlanIdx !== null && styles.uploadBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Upload Floor Plan ${idx + 1} Image`}
                >
                  {isUploadingThisPlan ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <PhotoPlusSvg size={15} color={colors.primary} />
                  )}
                  <Text style={styles.floorPlanUploadBtnText}>
                    {isUploadingThisPlan ? 'Uploading Floor Plan...' : 'Upload Floor Plan Image'}
                  </Text>
                </TouchableOpacity>

                {fp.image ? (
                  <View style={styles.floorPlanPreviewRow}>
                    {fpThumbUri ? (
                      <Image
                        source={{ uri: fpThumbUri }}
                        style={styles.floorPlanThumb}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={[styles.floorPlanThumb, styles.thumbPlaceholder]} />
                    )}
                    <View style={styles.attachmentMetaCol}>
                      <Text style={styles.floorPlanBadgeText}>Floor Plan Attached</Text>
                      <Text style={styles.attachmentFileName} numberOfLines={1}>
                        {extractFileName(fp.image, `floor_plan_${idx + 1}.jpg`)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() =>
                        setFFloorPlans((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, image: '' } : row))
                        )
                      }
                      style={styles.removeImgBtn}
                      accessibilityLabel={`Remove floor plan ${idx + 1} image`}
                    >
                      <TrashIcon size={15} color="#B91C1C" />
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          })}

          {/* Section 5: Specifications & Nearby Facilities */}
          <Text style={styles.sectionHeading}>5. Specifications & Facilities</Text>
          <View style={styles.twoColRow}>
            <View style={styles.colHalf}>
              <TextInput
                value={fFlooring}
                onChangeText={setFFlooring}
                placeholder="Flooring"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.colHalf}>
              <TextInput
                value={fFittings}
                onChangeText={setFFittings}
                placeholder="Fittings"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>
          <View style={styles.choiceRow}>
            {FURNISHED_TYPES.map((ft) => (
              <TouchableOpacity
                key={ft}
                onPress={() => setFFurnishedType(ft)}
                style={[styles.miniChip, fFurnishedType === ft && styles.choiceChipActive]}
              >
                <Text
                  style={[
                    styles.miniChipText,
                    fFurnishedType === ft && styles.choiceChipTextActive,
                  ]}
                >
                  {ft}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Nearby Facilities</Text>
          <View style={styles.choiceRow}>
            {NEARBY_FACILITIES.map((fac) => {
              const active = fFacilities.includes(fac);
              return (
                <TouchableOpacity
                  key={fac}
                  onPress={() =>
                    setFFacilities((prev) =>
                      prev.includes(fac) ? prev.filter((x) => x !== fac) : [...prev, fac]
                    )
                  }
                  style={[styles.miniChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.miniChipText, active && styles.choiceChipTextActive]}>
                    {fac}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Section 6: Reference Images (Min 3, up to 10) & Documents */}
          <Text style={styles.sectionHeading}>
            6. Reference Images ({fRefImages.length} / 3 min) *
          </Text>

          <View style={styles.uploadDropzone}>
            <View style={styles.uploadIconTile}>
              <PhotoPlusSvg size={28} color={colors.primary} />
            </View>

            <Text style={styles.uploadHeading}>Upload Project Reference Photos</Text>
            <Text style={styles.uploadSubtext}>
              Minimum 3 photos required (PNG, JPG, JPEG, WEBP — max 2MB each)
            </Text>

            <View style={styles.uploadRulesWrap}>
              {[
                `${fRefImages.length} / 10 Uploaded`,
                'Min 3 Required',
                'Max 2MB Each',
              ].map((rule) => (
                <View key={rule} style={styles.uploadRulePill}>
                  <Text style={styles.uploadRuleText}>{rule}</Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={uploadingRefPhotos || fRefImages.length >= 10}
              onPress={() => handleUploadReferencePhotos('library')}
              style={[
                styles.uploadPrimaryBtn,
                (uploadingRefPhotos || fRefImages.length >= 10) && styles.uploadBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Choose Photos From Device"
            >
              {uploadingRefPhotos ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <CameraBtnSvg size={18} color="#FFFFFF" />
              )}
              <Text style={styles.uploadPrimaryBtnText}>
                {uploadingRefPhotos ? 'Uploading Photos...' : 'Choose Photos From Device'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={uploadingRefPhotos || fRefImages.length >= 10}
              onPress={() => handleUploadReferencePhotos('camera')}
              style={[
                styles.uploadCameraBtn,
                (uploadingRefPhotos || fRefImages.length >= 10) && styles.uploadBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Take Photo with Camera"
            >
              <CameraBtnSvg size={16} color={colors.primary} />
              <Text style={styles.uploadCameraBtnText}>Take Photo with Camera</Text>
            </TouchableOpacity>
          </View>

          {uploadErrorMsg ? (
            <View style={styles.uploadErrorBox}>
              <AlertCircleIcon size={15} color="#B91C1C" />
              <Text style={styles.uploadErrorText}>{uploadErrorMsg}</Text>
            </View>
          ) : null}

          {fRefImages.length > 0 ? (
            <View style={styles.refImgList}>
              {fRefImages.map((img, idx) => {
                const uri = resolveMediaUrl(img);
                const fileName = img.split('?')[0].split('/').pop() || img;
                return (
                  <View key={`${img}-${idx}`} style={styles.refThumbCard}>
                    {uri ? (
                      <Image
                        source={{ uri }}
                        style={styles.refThumbImg}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={[styles.refThumbImg, styles.thumbPlaceholder]}>
                        <PropertiesTabIcon size={18} color={colors.primary} />
                      </View>
                    )}

                    <View style={styles.refThumbMeta}>
                      {idx === 0 ? (
                        <View style={styles.coverBadge}>
                          <Text style={styles.coverBadgeText}>[Cover]</Text>
                        </View>
                      ) : null}
                      <Text style={styles.refThumbFileName} numberOfLines={1}>
                        {fileName}
                      </Text>
                    </View>

                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() =>
                        setFRefImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      style={styles.removeImgBtn}
                      accessibilityLabel={`Remove reference photo ${idx + 1}`}
                    >
                      <TrashIcon size={16} color="#B91C1C" />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* Project Brochure Upload Card */}
          <View style={styles.docUploadCard}>
            <View style={styles.docCardHeader}>
              <View style={styles.docCardTitleWrap}>
                <FileDocSvg size={17} color={colors.primary} />
                <View style={styles.docCardTextCol}>
                  <Text style={styles.docCardTitle}>Project Brochure</Text>
                  <Text style={styles.docCardSub}>PDF or Image, max 10MB (Optional)</Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={uploadingBrochure}
                onPress={handleUploadBrochure}
                style={[styles.docUploadBtn, uploadingBrochure && styles.uploadBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Upload Project Brochure"
              >
                {uploadingBrochure ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.docUploadBtnText}>
                    {fBrochureImage ? 'Replace' : 'Upload'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {fBrochureImage ? (
              <View style={styles.attachmentPreviewRow}>
                {isImagePath(fBrochureImage) && resolveMediaUrl(fBrochureImage) ? (
                  <Image
                    source={{ uri: resolveMediaUrl(fBrochureImage) || undefined }}
                    style={styles.attachmentThumbImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.pdfBadgeTile}>
                    <Text style={styles.pdfBadgeTileText}>PDF</Text>
                  </View>
                )}

                <View style={styles.attachmentMetaCol}>
                  {!isImagePath(fBrochureImage) ? (
                    <View style={styles.pdfStatusPill}>
                      <Text style={styles.pdfStatusPillText}>PDF Brochure Attached</Text>
                    </View>
                  ) : null}
                  <Text style={styles.attachmentFileName} numberOfLines={1}>
                    {extractFileName(fBrochureImage, 'brochure.pdf')}
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleOpenAttachment(fBrochureImage)}
                  style={styles.openAttachmentBtn}
                  accessibilityLabel="Open brochure"
                >
                  <Text style={styles.openAttachmentBtnText}>Open ↗</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setFBrochureImage('')}
                  style={styles.removeImgBtn}
                  accessibilityLabel="Remove brochure"
                >
                  <TrashIcon size={15} color="#B91C1C" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* Approval / RERA Document Upload Card */}
          <View style={styles.docUploadCard}>
            <View style={styles.docCardHeader}>
              <View style={styles.docCardTitleWrap}>
                <FileDocSvg size={17} color={colors.primary} />
                <View style={styles.docCardTextCol}>
                  <Text style={styles.docCardTitle}>Approval / RERA Document</Text>
                  <Text style={styles.docCardSub}>Optional, PDF or Image</Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={uploadingDocument}
                onPress={handleUploadApprovalDocument}
                style={[styles.docUploadBtn, uploadingDocument && styles.uploadBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Upload Approval or RERA Document"
              >
                {uploadingDocument ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.docUploadBtnText}>
                    {fDocumentImage ? 'Replace' : 'Upload'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {fDocumentImage ? (
              <View style={styles.attachmentPreviewRow}>
                {isImagePath(fDocumentImage) && resolveMediaUrl(fDocumentImage) ? (
                  <Image
                    source={{ uri: resolveMediaUrl(fDocumentImage) || undefined }}
                    style={styles.attachmentThumbImg}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.pdfBadgeTile}>
                    <Text style={styles.pdfBadgeTileText}>PDF</Text>
                  </View>
                )}

                <View style={styles.attachmentMetaCol}>
                  {!isImagePath(fDocumentImage) ? (
                    <View style={styles.pdfStatusPill}>
                      <Text style={styles.pdfStatusPillText}>PDF Document Attached</Text>
                    </View>
                  ) : null}
                  <Text style={styles.attachmentFileName} numberOfLines={1}>
                    {extractFileName(fDocumentImage, 'approval_document.pdf')}
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleOpenAttachment(fDocumentImage)}
                  style={styles.openAttachmentBtn}
                  accessibilityLabel="Open approval document"
                >
                  <Text style={styles.openAttachmentBtnText}>Open ↗</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setFDocumentImage('')}
                  style={styles.removeImgBtn}
                  accessibilityLabel="Remove approval document"
                >
                  <TrashIcon size={15} color="#B91C1C" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              disabled={
                saving ||
                uploadingRefPhotos ||
                uploadingBrochure ||
                uploadingDocument ||
                uploadingFloorPlanIdx !== null
              }
              onPress={() => setFormOpen(false)}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={
                saving ||
                uploadingRefPhotos ||
                uploadingBrochure ||
                uploadingDocument ||
                uploadingFloorPlanIdx !== null
              }
              onPress={handleSaveProject}
              style={[
                styles.saveBtn,
                (saving ||
                  uploadingRefPhotos ||
                  uploadingBrochure ||
                  uploadingDocument ||
                  uploadingFloorPlanIdx !== null) &&
                  styles.disabledBtn,
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.saveBtnText}>
                  {editingId ? 'Update Project' : 'Save Project'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerLeadsBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerLeadsText: {
    color: colors.textWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  headerAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: '#D7191F',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 4,
  },
  headerAddText: {
    color: colors.textWhite,
    fontSize: 12.5,
    fontWeight: '800',
  },
  bodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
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
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    marginRight: 8,
  },
  bannerTextSuccess: {
    color: '#15803D',
  },
  bannerTextError: {
    color: '#B91C1C',
  },
  bannerDismiss: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
  controlsWrap: {
    paddingTop: 12,
    gap: 10,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
  },
  statItem: {
    flex: 1,
  },
  segmentedRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
  },
  segmentBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  segmentBtnTextActive: {
    color: colors.textWhite,
  },
  searchBar: {
    marginHorizontal: 16,
  },
  chipContent: {
    paddingHorizontal: 16,
    paddingVertical: 2,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: {
    color: colors.textWhite,
    fontSize: 11,
    fontWeight: '700',
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '600',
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
  cardTopRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.borderLight,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  cardTitleCol: {
    flex: 1,
    gap: 3,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  projectTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  reraText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  metaList: {
    gap: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  priceBlock: {
    flex: 1,
  },
  priceLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  priceValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 1,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  callIconBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  deleteIconBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  pillActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.borderLight,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  activateBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  activateBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  enquiryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  enquiryDate: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  enquiryName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  enquiryProject: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  enquiryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  commBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  callBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  callBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  waBtn: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  waBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  crmLinkBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  crmLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  formBody: {
    gap: 10,
    paddingBottom: 16,
  },
  inlineLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  inlineLoaderText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  formErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 8,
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
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 8,
  },
  colHalf: {
    flex: 1,
    gap: 6,
  },
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  horizontalPills: {
    gap: 6,
    paddingVertical: 2,
  },
  choiceChip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  choiceChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  choiceChipTextActive: {
    color: colors.textWhite,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  miniChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  stepperValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  floorPlanCard: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  floorPlanHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  floorPlanUploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#F87171',
    backgroundColor: '#FFFBFB',
  },
  floorPlanUploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  floorPlanPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  floorPlanThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.borderLight,
  },
  floorPlanBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
    textTransform: 'uppercase',
  },
  uploadDropzone: {
    marginTop: 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F87171',
    borderRadius: 18,
    backgroundColor: '#FFFBFB',
    paddingHorizontal: 16,
    paddingVertical: 18,
    alignItems: 'center',
  },
  uploadIconTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  uploadHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  uploadSubtext: {
    fontSize: 12.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  uploadRulesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    marginBottom: 14,
  },
  uploadRulePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  uploadRuleText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  uploadPrimaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    gap: 10,
  },
  uploadPrimaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  uploadCameraBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: 8,
    marginTop: 8,
  },
  uploadCameraBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  uploadBtnDisabled: {
    opacity: 0.55,
  },
  uploadErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  uploadErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  refImgList: {
    gap: 8,
  },
  refThumbCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  refThumbImg: {
    width: 58,
    height: 58,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.borderLight,
  },
  refThumbMeta: {
    flex: 1,
    gap: 4,
  },
  coverBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  coverBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primary,
  },
  refThumbFileName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  removeImgBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docUploadCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    gap: 10,
  },
  docCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  docCardTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  docCardTextCol: {
    flex: 1,
    gap: 2,
  },
  docCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  docCardSub: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  docUploadBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    minWidth: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docUploadBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  attachmentPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  attachmentThumbImg: {
    width: 52,
    height: 52,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.borderLight,
  },
  pdfBadgeTile: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfBadgeTileText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.primary,
    letterSpacing: 0.4,
  },
  attachmentMetaCol: {
    flex: 1,
    gap: 3,
  },
  pdfStatusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  pdfStatusPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
  },
  attachmentFileName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  openAttachmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: colors.borderLight,
    borderWidth: 1,
    borderColor: colors.border,
  },
  openAttachmentBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.primary,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textWhite,
  },
  disabledBtn: {
    opacity: 0.6,
  },
});

export default ProjectsScreen;
