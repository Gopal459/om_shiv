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
  Image,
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
import { pickAndUploadPropertyPhotos } from '../../utils/imageUpload';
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
  EyeIcon,
  LayersIcon,
  MessageSquareIcon,
  TrashIcon,
} from '../../components/CrmIcons';
import {
  CheckCircleIcon,
  FileTextIcon,
  LockIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'InformationCms'>;

type CmsTabKey = 'banners' | 'feedback' | 'testimonials' | 'facilities' | 'pages';
type PagesSubTab = 'pages' | 'faqs';
type FeedbackRatingFilter = 'all' | 'Awesome' | 'Good' | 'Needs Improvement';

type ActiveModal =
  | null
  | 'banner_actions'
  | 'banner_form'
  | 'feedback_detail'
  | 'testimonial_actions'
  | 'testimonial_form'
  | 'facility_actions'
  | 'facility_form'
  | 'page_editor'
  | 'new_page_form'
  | 'faq_actions'
  | 'faq_form';

interface AdBannerItem {
  id: number;
  title: string;
  image_url: string;
  redirect_url?: string | null;
  open_in_new_tab: number;
  is_active: number;
  sort_order: number;
  created_at?: string | null;
  updated_at?: string | null;
}

interface FeedbackItem {
  feedback_id: number;
  mobile: string;
  email_id: string;
  rating: string;
  message: string;
  created_date?: string | null;
  modified_date?: string | null;
}

interface TestimonialItem {
  id: number;
  name: string;
  role: string;
  location: string;
  quote: string;
  rating: number;
  avatar_url?: string | null;
  is_active: number;
  sort_order: number;
}

interface FacilityItem {
  id: number;
  slug: string;
  label: string;
  image_url?: string | null;
  icon_key: string;
  is_active: number;
  sort_order: number;
}

interface WebsitePageItem {
  id?: number;
  slug: string;
  badge?: string | null;
  title: string;
  highlight?: string | null;
  subtitle?: string | null;
  meta_line?: string | null;
  content_html: string;
  is_active: number;
  updated_by?: string | null;
  updated_at?: string | null;
}

interface WebsiteFaqItem {
  id: number;
  question: string;
  answer: string;
  category: string;
  sort_order: number;
  is_active: number;
  updated_at?: string | null;
}

const FACILITY_ICON_OPTIONS = [
  { value: 'file-signature', label: 'Rent Agreement' },
  { value: 'compass', label: 'Vastu' },
  { value: 'ruler', label: 'Architects' },
  { value: 'palette', label: 'Interior' },
  { value: 'hard-hat', label: 'Contractor' },
  { value: 'zap', label: 'Electrician' },
  { value: 'wrench', label: 'Plumber' },
  { value: 'hammer', label: 'Carpenter' },
  { value: 'paint-bucket', label: 'Painter' },
  { value: 'sparkles', label: 'Cleaning' },
];

const PAGE_SLUG_LABELS: Record<string, string> = {
  about: 'About Us',
  'terms-of-use': 'Terms of Use',
  'privacy-policy': 'Privacy Policy',
  disclaimer: 'Disclaimer',
  grievance: 'Grievance Officer',
  'deal-verification': 'Deal Verification',
};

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

function getFeedbackTone(rating?: string): 'success' | 'warning' | 'danger' | 'neutral' {
  const r = (rating || '').toLowerCase();
  if (r.includes('awesome')) return 'success';
  if (r.includes('good')) return 'warning';
  if (r.includes('need') || r.includes('poor')) return 'danger';
  return 'neutral';
}

export const InformationCmsScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const superAdmin = isSuperAdmin(user);
  const canViewBanners =
    superAdmin ||
    hasSubmenuAccess(user, 'information', 'menu_ad_banners', ['view', 'manage']);
  const canViewFeedback =
    superAdmin ||
    hasSubmenuAccess(user, 'information', 'menu_feedback', ['view', 'manage']);
  const canViewTestimonials =
    superAdmin ||
    hasSubmenuAccess(user, 'information', 'menu_testimonials', ['view', 'manage']);
  const canViewFacilities =
    superAdmin ||
    hasSubmenuAccess(user, 'information', 'menu_facilities', ['view', 'manage']);
  const canViewPages =
    superAdmin ||
    hasPermission(user, 'information') ||
    hasPermission(user, 'settings');

  const canManageInfo = superAdmin || hasPermission(user, 'information', 'manage');
  const canDeleteInfo = superAdmin || hasPermission(user, 'information', 'delete');
  const canManagePages =
    superAdmin ||
    hasPermission(user, 'information', 'manage') ||
    hasPermission(user, 'settings', 'edit_settings');
  const canDeletePages =
    superAdmin ||
    hasPermission(user, 'information', 'delete') ||
    hasPermission(user, 'settings', 'edit_settings');

  const hasAnyAccess =
    superAdmin ||
    canAccessNavItem(user, 'INFORMATION') ||
    canViewBanners ||
    canViewFeedback ||
    canViewTestimonials ||
    canViewFacilities ||
    canViewPages;

  const availableTabs = useMemo<FilterChipItem[]>(() => {
    const tabs: FilterChipItem[] = [];
    if (canViewBanners) tabs.push({ key: 'banners', label: 'Ad Banners' });
    if (canViewFeedback) tabs.push({ key: 'feedback', label: 'Feedback' });
    if (canViewTestimonials) tabs.push({ key: 'testimonials', label: 'Testimonials' });
    if (canViewFacilities) tabs.push({ key: 'facilities', label: 'Facilities' });
    if (canViewPages) tabs.push({ key: 'pages', label: 'Pages & FAQs' });
    return tabs;
  }, [
    canViewBanners,
    canViewFeedback,
    canViewTestimonials,
    canViewFacilities,
    canViewPages,
  ]);

  const resolveInitialTab = useCallback((): CmsTabKey => {
    const req = route.params?.initialTab;
    if (req && availableTabs.some((t) => t.key === req)) {
      return req;
    }
    return (availableTabs[0]?.key as CmsTabKey) || 'banners';
  }, [route.params?.initialTab, availableTabs]);

  const [activeTab, setActiveTab] = useState<CmsTabKey>(resolveInitialTab);
  const [pagesSubTab, setPagesSubTab] = useState<PagesSubTab>('pages');
  const [search, setSearch] = useState('');
  const [feedbackRatingFilter, setFeedbackRatingFilter] =
    useState<FeedbackRatingFilter>('all');

  // Data stores
  const [banners, setBanners] = useState<AdBannerItem[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [facilities, setFacilities] = useState<FacilityItem[]>([]);
  const [pages, setPages] = useState<WebsitePageItem[]>([]);
  const [faqs, setFaqs] = useState<WebsiteFaqItem[]>([]);

  // Loading & error states
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadMediaErr, setUploadMediaErr] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePickSingleImage = useCallback(
    async (
      source: 'library' | 'camera',
      endpoint: string,
      onUploaded: (url: string) => void,
    ) => {
      setUploadMediaErr(null);
      setUploadingMedia(true);
      try {
        const res = await pickAndUploadPropertyPhotos(source, 1, endpoint);
        if (res.uploadedUrls[0]) {
          onUploaded(res.uploadedUrls[0]);
        }
        if (res.errors.length > 0) {
          setUploadMediaErr(res.errors.join('\n'));
        }
      } catch (err: any) {
        setUploadMediaErr(err?.message || 'Image upload failed.');
      } finally {
        setUploadingMedia(false);
      }
    },
    [],
  );

  const renderSingleImageField = (
    label: string,
    currentUrl: string,
    setUrl: (v: string) => void,
    endpoint: string,
    aspectWide = false,
  ) => {
    const resolved = currentUrl.trim() ? resolveMediaUrl(currentUrl.trim()) : null;
    const fileName = currentUrl.trim().split('?')[0].split('/').pop() || 'Uploaded image';
    return (
      <View style={styles.uploadFieldBlock}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <View style={styles.cmsUploadBox}>
          {resolved ? (
            <View style={styles.cmsPreviewCard}>
              <Image
                source={{ uri: resolved }}
                style={aspectWide ? styles.cmsBannerPreview : styles.cmsSquarePreview}
                resizeMode="cover"
              />
              <View style={styles.cmsPreviewFooter}>
                <Text style={styles.cmsPreviewName} numberOfLines={1}>
                  {fileName}
                </Text>
                <TouchableOpacity
                  onPress={() => setUrl('')}
                  style={styles.cmsRemoveBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Remove uploaded image"
                >
                  <TrashIcon size={15} color={colors.primary} />
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <Text style={styles.cmsUploadHint}>
              PNG, JPG, JPEG, WEBP (10KB – 2MB)
            </Text>
          )}

          <View style={styles.cmsUploadBtnRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={uploadingMedia || submitting}
              onPress={() => handlePickSingleImage('library', endpoint, setUrl)}
              style={[
                styles.cmsUploadPrimaryBtn,
                (uploadingMedia || submitting) && styles.btnDisabled,
              ]}
            >
              {uploadingMedia ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : null}
              <Text style={styles.cmsUploadPrimaryText}>
                {uploadingMedia
                  ? 'Uploading...'
                  : resolved
                    ? 'Replace From Device'
                    : 'Choose Photo From Device'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={uploadingMedia || submitting}
              onPress={() => handlePickSingleImage('camera', endpoint, setUrl)}
              style={[
                styles.cmsUploadCamBtn,
                (uploadingMedia || submitting) && styles.btnDisabled,
              ]}
            >
              <Text style={styles.cmsUploadCamText}>Camera</Text>
            </TouchableOpacity>
          </View>
        </View>
        {uploadMediaErr ? (
          <Text style={styles.cmsUploadErrText}>{uploadMediaErr}</Text>
        ) : null}
      </View>
    );
  };

  // Modal state
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [selectedBanner, setSelectedBanner] = useState<AdBannerItem | null>(null);
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackItem | null>(null);
  const [selectedTestimonial, setSelectedTestimonial] = useState<TestimonialItem | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<FacilityItem | null>(null);
  const [selectedPage, setSelectedPage] = useState<WebsitePageItem | null>(null);
  const [selectedFaq, setSelectedFaq] = useState<WebsiteFaqItem | null>(null);

  // Banner form state
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerRedirectUrl, setBannerRedirectUrl] = useState('');
  const [bannerSortOrder, setBannerSortOrder] = useState('1');
  const [bannerOpenNewTab, setBannerOpenNewTab] = useState(true);
  const [bannerActive, setBannerActive] = useState(true);

  // Testimonial form state
  const [testName, setTestName] = useState('');
  const [testRole, setTestRole] = useState('Home Buyer');
  const [testLocation, setTestLocation] = useState('Alwar');
  const [testQuote, setTestQuote] = useState('');
  const [testRating, setTestRating] = useState(5);
  const [testAvatarUrl, setTestAvatarUrl] = useState('');
  const [testSortOrder, setTestSortOrder] = useState('1');
  const [testActive, setTestActive] = useState(true);

  // Facility form state
  const [facLabel, setFacLabel] = useState('');
  const [facImageUrl, setFacImageUrl] = useState('');
  const [facIconKey, setFacIconKey] = useState('sparkles');
  const [facSortOrder, setFacSortOrder] = useState('1');
  const [facActive, setFacActive] = useState(true);

  // Website Page form state
  const [pageBadge, setPageBadge] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [pageHighlight, setPageHighlight] = useState('');
  const [pageSubtitle, setPageSubtitle] = useState('');
  const [pageMetaLine, setPageMetaLine] = useState('');
  const [pageContentHtml, setPageContentHtml] = useState('');
  const [pageActive, setPageActive] = useState(true);

  // New Page form state
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPageTitle, setNewPageTitle] = useState('');

  // FAQ form state
  const [faqCategory, setFaqCategory] = useState('General');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqSortOrder, setFaqSortOrder] = useState('0');
  const [faqActive, setFaqActive] = useState(true);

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
      setActiveTab(availableTabs[0].key as CmsTabKey);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    const req = route.params?.initialTab;
    if (req && availableTabs.some((t) => t.key === req)) {
      setActiveTab(req);
    }
  }, [route.params?.initialTab, availableTabs]);

  const openDeferredModal = useCallback((nextModal: ActiveModal) => {
    setActiveModal(null);
    if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    modalTimerRef.current = setTimeout(() => {
      setActiveModal(nextModal);
    }, 220);
  }, []);

  const fetchTabData = useCallback(
    async (tab: CmsTabKey, subTab: PagesSubTab, opts?: { silent?: boolean }) => {
      if (!hasAnyAccess) return;
      const cacheKey = tab === 'pages' ? `pages:${subTab}` : tab;
      const isAlreadyLoaded = loadedTabsRef.current.has(cacheKey);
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
        if (tab === 'banners' && canViewBanners) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.INFORMATION.AD_BANNERS);
          if (reqId !== requestIdRef.current) return;
          setBanners(safeList<AdBannerItem>(res.data, ['items']));
          loadedTabsRef.current.add(cacheKey);
        } else if (tab === 'feedback' && canViewFeedback) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.INFORMATION.FEEDBACK);
          if (reqId !== requestIdRef.current) return;
          setFeedbacks(safeList<FeedbackItem>(res.data, ['items']));
          loadedTabsRef.current.add(cacheKey);
        } else if (tab === 'testimonials' && canViewTestimonials) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.INFORMATION.TESTIMONIALS);
          if (reqId !== requestIdRef.current) return;
          setTestimonials(safeList<TestimonialItem>(res.data, ['items']));
          loadedTabsRef.current.add(cacheKey);
        } else if (tab === 'facilities' && canViewFacilities) {
          const res = await apiClient.get(ADMIN_ENDPOINTS.INFORMATION.FACILITIES);
          if (reqId !== requestIdRef.current) return;
          setFacilities(safeList<FacilityItem>(res.data, ['items']));
          loadedTabsRef.current.add(cacheKey);
        } else if (tab === 'pages' && canViewPages) {
          if (subTab === 'pages') {
            const res = await apiClient.get(ADMIN_ENDPOINTS.PAGES.LIST);
            if (reqId !== requestIdRef.current) return;
            setPages(safeList<WebsitePageItem>(res.data, ['items']));
            loadedTabsRef.current.add(cacheKey);
          } else {
            const res = await apiClient.get(ADMIN_ENDPOINTS.PAGES.FAQS);
            if (reqId !== requestIdRef.current) return;
            setFaqs(safeList<WebsiteFaqItem>(res.data, ['items']));
            loadedTabsRef.current.add(cacheKey);
          }
        }
      } catch (err: any) {
        if (reqId !== requestIdRef.current) return;
        setErrorMsg(extractApiError(err, 'Unable to load CMS data. Pull to refresh.'));
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      hasAnyAccess,
      canViewBanners,
      canViewFeedback,
      canViewTestimonials,
      canViewFacilities,
      canViewPages,
    ]
  );

  const fetchTabDataRef = useRef(fetchTabData);
  fetchTabDataRef.current = fetchTabData;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const pagesSubTabRef = useRef(pagesSubTab);
  pagesSubTabRef.current = pagesSubTab;

  useFocusEffect(
    useCallback(() => {
      void fetchTabDataRef.current(activeTabRef.current, pagesSubTabRef.current);
    }, [])
  );

  const handleTabChange = useCallback(
    (key: string) => {
      const next = key as CmsTabKey;
      setActiveTab(next);
      setSearch('');
      setErrorMsg(null);
      const cacheKey = next === 'pages' ? `pages:${pagesSubTab}` : next;
      if (!loadedTabsRef.current.has(cacheKey)) {
        void fetchTabData(next, pagesSubTab);
      }
    },
    [fetchTabData, pagesSubTab]
  );

  const handlePagesSubTabChange = useCallback(
    (next: PagesSubTab) => {
      setPagesSubTab(next);
      setSearch('');
      setErrorMsg(null);
      if (!loadedTabsRef.current.has(`pages:${next}`)) {
        void fetchTabData('pages', next);
      }
    },
    [fetchTabData]
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchTabData(activeTab, pagesSubTab, { silent: true }).finally(() =>
      setRefreshing(false)
    );
  }, [activeTab, pagesSubTab, fetchTabData]);

  // --- Filtered lists ---
  const filteredBanners = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return banners;
    return banners.filter(
      (b) =>
        (b.title || '').toLowerCase().includes(q) ||
        (b.redirect_url || '').toLowerCase().includes(q)
    );
  }, [banners, search]);

  const filteredFeedbacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbacks.filter((f) => {
      if (feedbackRatingFilter !== 'all' && f.rating !== feedbackRatingFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (f.mobile || '').toLowerCase().includes(q) ||
        (f.email_id || '').toLowerCase().includes(q) ||
        (f.rating || '').toLowerCase().includes(q) ||
        (f.message || '').toLowerCase().includes(q)
      );
    });
  }, [feedbacks, search, feedbackRatingFilter]);

  const filteredTestimonials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return testimonials;
    return testimonials.filter(
      (t) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.role || '').toLowerCase().includes(q) ||
        (t.location || '').toLowerCase().includes(q) ||
        (t.quote || '').toLowerCase().includes(q)
    );
  }, [testimonials, search]);

  const filteredFacilities = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return facilities;
    return facilities.filter(
      (f) =>
        (f.label || '').toLowerCase().includes(q) ||
        (f.slug || '').toLowerCase().includes(q) ||
        (f.icon_key || '').toLowerCase().includes(q)
    );
  }, [facilities, search]);

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q) ||
        (p.badge || '').toLowerCase().includes(q)
    );
  }, [pages, search]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (f) =>
        (f.question || '').toLowerCase().includes(q) ||
        (f.answer || '').toLowerCase().includes(q) ||
        (f.category || '').toLowerCase().includes(q)
    );
  }, [faqs, search]);

  // --- Ad Banners Handlers ---
  const openCreateBanner = () => {
    if (!canManageInfo) return;
    setSelectedBanner(null);
    setBannerTitle('');
    setBannerImageUrl('');
    setBannerRedirectUrl('');
    setBannerSortOrder(String(banners.length + 1));
    setBannerOpenNewTab(true);
    setBannerActive(true);
    setActiveModal('banner_form');
  };

  const openEditBanner = (item: AdBannerItem) => {
    if (!canManageInfo) return;
    setSelectedBanner(item);
    setBannerTitle(item.title || '');
    setBannerImageUrl(item.image_url || '');
    setBannerRedirectUrl(item.redirect_url || '');
    setBannerSortOrder(String(item.sort_order ?? 1));
    setBannerOpenNewTab((item.open_in_new_tab ?? 1) === 1);
    setBannerActive(item.is_active === 1);
    openDeferredModal('banner_form');
  };

  const handleSaveBanner = async () => {
    if (!canManageInfo) {
      Alert.alert('Permission Denied', 'You do not have permission to manage ad banners.');
      return;
    }
    if (!bannerTitle.trim()) {
      Alert.alert('Validation', 'Please enter a banner title.');
      return;
    }
    if (!bannerImageUrl.trim()) {
      Alert.alert('Validation', 'Please upload a banner image from your device.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        title: bannerTitle.trim(),
        image_url: bannerImageUrl.trim(),
        redirect_url: bannerRedirectUrl.trim() || null,
        open_in_new_tab: bannerOpenNewTab ? 1 : 0,
        is_active: bannerActive ? 1 : 0,
        sort_order: Number(bannerSortOrder) || 0,
      };
      if (selectedBanner) {
        const url = ADMIN_ENDPOINTS.INFORMATION.AD_BANNER_DETAIL.replace(
          ':id',
          String(selectedBanner.id)
        );
        await apiClient.put(url, payload);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.INFORMATION.AD_BANNERS, payload);
      }
      setActiveModal(null);
      await fetchTabData('banners', pagesSubTab, { silent: true });
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to save ad banner.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBannerStatus = async (item: AdBannerItem) => {
    if (!canManageInfo) return;
    const next = item.is_active === 1 ? 0 : 1;
    setActiveModal(null);
    try {
      const url = ADMIN_ENDPOINTS.INFORMATION.AD_BANNER_STATUS.replace(
        ':id',
        String(item.id)
      );
      await apiClient.patch(url, { is_active: next });
      setBanners((prev) =>
        prev.map((b) => (b.id === item.id ? { ...b, is_active: next } : b))
      );
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to update banner status.'));
    }
  };

  const handleDeleteBanner = (item: AdBannerItem) => {
    if (!canDeleteInfo) return;
    setActiveModal(null);
    Alert.alert(
      'Delete Ad Banner',
      `Delete "${item.title}" permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const url = ADMIN_ENDPOINTS.INFORMATION.AD_BANNER_DETAIL.replace(
                ':id',
                String(item.id)
              );
              await apiClient.delete(url);
              setBanners((prev) => prev.filter((b) => b.id !== item.id));
            } catch (err: any) {
              Alert.alert('Error', extractApiError(err, 'Failed to delete ad banner.'));
            }
          },
        },
      ]
    );
  };

  // --- Testimonials Handlers ---
  const openCreateTestimonial = () => {
    if (!canManageInfo) return;
    setSelectedTestimonial(null);
    setTestName('');
    setTestRole('Home Buyer');
    setTestLocation('Alwar');
    setTestQuote('');
    setTestRating(5);
    setTestAvatarUrl('');
    setTestSortOrder(String(testimonials.length + 1));
    setTestActive(true);
    setActiveModal('testimonial_form');
  };

  const openEditTestimonial = (item: TestimonialItem) => {
    if (!canManageInfo) return;
    setSelectedTestimonial(item);
    setTestName(item.name || '');
    setTestRole(item.role || '');
    setTestLocation(item.location || '');
    setTestQuote(item.quote || '');
    setTestRating(item.rating || 5);
    setTestAvatarUrl(item.avatar_url || '');
    setTestSortOrder(String(item.sort_order ?? 0));
    setTestActive(item.is_active === 1);
    openDeferredModal('testimonial_form');
  };

  const handleSaveTestimonial = async () => {
    if (!canManageInfo) {
      Alert.alert('Permission Denied', 'You do not have permission to manage testimonials.');
      return;
    }
    if (!testName.trim() || !testQuote.trim()) {
      Alert.alert('Validation', 'Customer name and quote are required.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        name: testName.trim(),
        role: testRole.trim() || 'Home Buyer',
        location: testLocation.trim() || 'Alwar',
        quote: testQuote.trim(),
        rating: testRating,
        avatar_url: testAvatarUrl.trim() || null,
        is_active: testActive ? 1 : 0,
        sort_order: Number(testSortOrder) || 0,
      };
      if (selectedTestimonial) {
        const url = ADMIN_ENDPOINTS.INFORMATION.TESTIMONIAL_DETAIL.replace(
          ':id',
          String(selectedTestimonial.id)
        );
        await apiClient.put(url, payload);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.INFORMATION.TESTIMONIALS, payload);
      }
      setActiveModal(null);
      await fetchTabData('testimonials', pagesSubTab, { silent: true });
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to save testimonial.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTestimonialStatus = async (item: TestimonialItem) => {
    if (!canManageInfo) return;
    const next = item.is_active === 1 ? 0 : 1;
    setActiveModal(null);
    try {
      const url = ADMIN_ENDPOINTS.INFORMATION.TESTIMONIAL_STATUS.replace(
        ':id',
        String(item.id)
      );
      await apiClient.patch(url, { is_active: next });
      setTestimonials((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, is_active: next } : t))
      );
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to update testimonial status.'));
    }
  };

  const handleDeleteTestimonial = (item: TestimonialItem) => {
    if (!canDeleteInfo) return;
    setActiveModal(null);
    Alert.alert(
      'Delete Testimonial',
      `Delete testimonial from "${item.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const url = ADMIN_ENDPOINTS.INFORMATION.TESTIMONIAL_DETAIL.replace(
                ':id',
                String(item.id)
              );
              await apiClient.delete(url);
              setTestimonials((prev) => prev.filter((t) => t.id !== item.id));
            } catch (err: any) {
              Alert.alert('Error', extractApiError(err, 'Failed to delete testimonial.'));
            }
          },
        },
      ]
    );
  };

  // --- Facilities Handlers ---
  const openCreateFacility = () => {
    if (!canManageInfo) return;
    setSelectedFacility(null);
    setFacLabel('');
    setFacImageUrl('');
    setFacIconKey('sparkles');
    setFacSortOrder(String(facilities.length + 1));
    setFacActive(true);
    setActiveModal('facility_form');
  };

  const openEditFacility = (item: FacilityItem) => {
    if (!canManageInfo) return;
    setSelectedFacility(item);
    setFacLabel(item.label || '');
    setFacImageUrl(item.image_url || '');
    setFacIconKey(item.icon_key || 'sparkles');
    setFacSortOrder(String(item.sort_order ?? 0));
    setFacActive(item.is_active === 1);
    openDeferredModal('facility_form');
  };

  const handleSaveFacility = async () => {
    if (!canManageInfo) {
      Alert.alert('Permission Denied', 'You do not have permission to manage facilities.');
      return;
    }
    if (!facLabel.trim()) {
      Alert.alert('Validation', 'Facility name is required.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        label: facLabel.trim(),
        image_url: facImageUrl.trim() || null,
        icon_key: facIconKey,
        is_active: facActive ? 1 : 0,
        sort_order: Number(facSortOrder) || 0,
      };
      if (selectedFacility) {
        const url = ADMIN_ENDPOINTS.INFORMATION.FACILITY_DETAIL.replace(
          ':id',
          String(selectedFacility.id)
        );
        await apiClient.put(url, payload);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.INFORMATION.FACILITIES, payload);
      }
      setActiveModal(null);
      await fetchTabData('facilities', pagesSubTab, { silent: true });
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to save facility.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFacilityStatus = async (item: FacilityItem) => {
    if (!canManageInfo) return;
    const next = item.is_active === 1 ? 0 : 1;
    setActiveModal(null);
    try {
      const url = ADMIN_ENDPOINTS.INFORMATION.FACILITY_STATUS.replace(
        ':id',
        String(item.id)
      );
      await apiClient.patch(url, { is_active: next });
      setFacilities((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, is_active: next } : f))
      );
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to update facility status.'));
    }
  };

  const handleDeleteFacility = (item: FacilityItem) => {
    if (!canDeleteInfo) return;
    setActiveModal(null);
    Alert.alert(
      'Delete Facility',
      `Delete facility "${item.label}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const url = ADMIN_ENDPOINTS.INFORMATION.FACILITY_DETAIL.replace(
                ':id',
                String(item.id)
              );
              await apiClient.delete(url);
              setFacilities((prev) => prev.filter((f) => f.id !== item.id));
            } catch (err: any) {
              Alert.alert('Error', extractApiError(err, 'Failed to delete facility.'));
            }
          },
        },
      ]
    );
  };

  // --- Website Pages Handlers ---
  const openPageEditor = (item: WebsitePageItem) => {
    setSelectedPage(item);
    setPageBadge(item.badge || 'Information');
    setPageTitle(item.title || '');
    setPageHighlight(item.highlight || '');
    setPageSubtitle(item.subtitle || '');
    setPageMetaLine(item.meta_line || '');
    setPageContentHtml(item.content_html || '');
    setPageActive((item.is_active ?? 1) === 1);
    setActiveModal('page_editor');
  };

  const handleSavePage = async () => {
    if (!canManagePages || !selectedPage) return;
    if (!pageTitle.trim()) {
      Alert.alert('Validation', 'Page title is required.');
      return;
    }
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.PAGES.UPDATE.replace(
        ':slug',
        encodeURIComponent(selectedPage.slug)
      );
      const res = await apiClient.put(url, {
        badge: pageBadge.trim() || 'Information',
        title: pageTitle.trim(),
        highlight: pageHighlight.trim() || null,
        subtitle: pageSubtitle.trim() || null,
        meta_line: pageMetaLine.trim() || null,
        content_html: pageContentHtml,
        is_active: pageActive ? 1 : 0,
      });
      const updated = res.data as WebsitePageItem;
      if (updated?.slug) {
        setPages((prev) => prev.map((p) => (p.slug === updated.slug ? updated : p)));
      } else {
        await fetchTabData('pages', 'pages', { silent: true });
      }
      setActiveModal(null);
      Alert.alert('Published', `"${pageTitle.trim()}" updated successfully.`);
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to save website page.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCustomPage = async () => {
    if (!canManagePages) return;
    const cleanSlug = newPageSlug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleanSlug || !newPageTitle.trim()) {
      Alert.alert('Validation', 'Both slug and title are required.');
      return;
    }
    setSubmitting(true);
    try {
      const url = ADMIN_ENDPOINTS.PAGES.UPDATE.replace(
        ':slug',
        encodeURIComponent(cleanSlug)
      );
      await apiClient.put(url, {
        badge: 'Information',
        title: newPageTitle.trim(),
        highlight: '',
        subtitle: '',
        meta_line: 'Propira Global Private Limited | www.propira.com',
        content_html: `<h2>${newPageTitle.trim()}</h2><p>Add your page content here.</p>`,
        is_active: 1,
      });
      setActiveModal(null);
      setNewPageSlug('');
      setNewPageTitle('');
      await fetchTabData('pages', 'pages', { silent: true });
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to create website page.'));
    } finally {
      setSubmitting(false);
    }
  };

  // --- FAQs Handlers ---
  const openCreateFaq = () => {
    if (!canManagePages) return;
    setSelectedFaq(null);
    setFaqCategory('General');
    setFaqQuestion('');
    setFaqAnswer('');
    setFaqSortOrder(String(faqs.length));
    setFaqActive(true);
    setActiveModal('faq_form');
  };

  const openEditFaq = (item: WebsiteFaqItem) => {
    if (!canManagePages) return;
    setSelectedFaq(item);
    setFaqCategory(item.category || 'General');
    setFaqQuestion(item.question || '');
    setFaqAnswer(item.answer || '');
    setFaqSortOrder(String(item.sort_order ?? 0));
    setFaqActive(item.is_active === 1);
    openDeferredModal('faq_form');
  };

  const handleSaveFaq = async () => {
    if (!canManagePages) return;
    if (!faqQuestion.trim() || !faqAnswer.trim()) {
      Alert.alert('Validation', 'Question and answer are required.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        category: faqCategory.trim() || 'General',
        question: faqQuestion.trim(),
        answer: faqAnswer.trim(),
        sort_order: Number(faqSortOrder) || 0,
        is_active: faqActive ? 1 : 0,
      };
      if (selectedFaq) {
        const url = ADMIN_ENDPOINTS.PAGES.FAQ_DETAIL.replace(
          ':id',
          String(selectedFaq.id)
        );
        await apiClient.patch(url, payload);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.PAGES.FAQS, payload);
      }
      setActiveModal(null);
      await fetchTabData('pages', 'faqs', { silent: true });
    } catch (err: any) {
      Alert.alert('Error', extractApiError(err, 'Failed to save FAQ.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFaq = (item: WebsiteFaqItem) => {
    if (!canDeletePages) return;
    setActiveModal(null);
    Alert.alert('Delete FAQ', 'Delete this FAQ permanently?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const url = ADMIN_ENDPOINTS.PAGES.FAQ_DETAIL.replace(
              ':id',
              String(item.id)
            );
            await apiClient.delete(url);
            setFaqs((prev) => prev.filter((f) => f.id !== item.id));
          } catch (err: any) {
            Alert.alert('Error', extractApiError(err, 'Failed to delete FAQ.'));
          }
        },
      },
    ]);
  };

  // --- Header Create Action ---
  const canCreateOnCurrentTab =
    (activeTab === 'banners' && canManageInfo) ||
    (activeTab === 'testimonials' && canManageInfo) ||
    (activeTab === 'facilities' && canManageInfo) ||
    (activeTab === 'pages' && canManagePages);

  const handleHeaderCreate = () => {
    if (activeTab === 'banners') openCreateBanner();
    else if (activeTab === 'testimonials') openCreateTestimonial();
    else if (activeTab === 'facilities') openCreateFacility();
    else if (activeTab === 'pages') {
      if (pagesSubTab === 'faqs') openCreateFaq();
      else {
        setNewPageSlug('');
        setNewPageTitle('');
        setActiveModal('new_page_form');
      }
    }
  };

  // --- Stats for current tab ---
  const stats = useMemo(() => {
    if (activeTab === 'banners') {
      const live = banners.filter((b) => b.is_active === 1).length;
      return {
        first: { label: 'Total Banners', value: banners.length, color: colors.primary },
        second: { label: 'Active Live', value: live, color: colors.success },
      };
    }
    if (activeTab === 'feedback') {
      const awesome = feedbacks.filter((f) => f.rating === 'Awesome').length;
      return {
        first: { label: 'Verified Feedback', value: feedbacks.length, color: colors.primary },
        second: { label: 'Awesome Rating', value: awesome, color: colors.success },
      };
    }
    if (activeTab === 'testimonials') {
      const live = testimonials.filter((t) => t.is_active === 1).length;
      return {
        first: { label: 'Testimonials', value: testimonials.length, color: colors.primary },
        second: { label: 'Approved Live', value: live, color: colors.success },
      };
    }
    if (activeTab === 'facilities') {
      const live = facilities.filter((f) => f.is_active === 1).length;
      return {
        first: { label: 'Facilities', value: facilities.length, color: colors.primary },
        second: { label: 'Active Live', value: live, color: colors.success },
      };
    }
    if (pagesSubTab === 'faqs') {
      const live = faqs.filter((f) => f.is_active === 1).length;
      return {
        first: { label: 'Total FAQs', value: faqs.length, color: colors.primary },
        second: { label: 'Active Live', value: live, color: colors.success },
      };
    }
    const livePages = pages.filter((p) => p.is_active === 1).length;
    return {
      first: { label: 'CMS Pages', value: pages.length, color: colors.primary },
      second: { label: 'Published', value: livePages, color: colors.success },
    };
  }, [activeTab, pagesSubTab, banners, feedbacks, testimonials, facilities, pages, faqs]);

  if (!hasAnyAccess || availableTabs.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Information & CMS"
          subtitle="Content Management"
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          icon={<LockIcon size={28} color={colors.primary} />}
          title="Access Restricted"
          description="Your role does not have permission to view Information & CMS modules."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  // --- Render Card Items ---
  const renderBannerCard = ({ item }: { item: AdBannerItem }) => {
    const imgUri = resolveMediaUrl(item.image_url);
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => {
          setSelectedBanner(item);
          setActiveModal('banner_actions');
        }}
      >
        <View style={styles.bannerTopRow}>
          <View style={styles.orderPill}>
            <Text style={styles.orderPillText}>#{item.sort_order}</Text>
          </View>
          <StatusBadge
            label={item.is_active === 1 ? 'Active' : 'Hidden'}
            tone={item.is_active === 1 ? 'success' : 'neutral'}
          />
        </View>

        {imgUri ? (
          <Image source={{ uri: imgUri }} style={styles.bannerPreview} resizeMode="cover" />
        ) : (
          <View style={[styles.bannerPreview, styles.previewPlaceholder]}>
            <LayersIcon size={24} color={colors.textMuted} />
            <Text style={styles.placeholderText}>No preview image</Text>
          </View>
        )}

        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.cardSubtext} numberOfLines={1}>
          {item.redirect_url || 'No click redirect URL'}
        </Text>

        {item.updated_at ? (
          <Text style={styles.cardMeta}>Updated {formatRelativeDate(item.updated_at)}</Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const renderFeedbackCard = ({ item }: { item: FeedbackItem }) => (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.card}
      onPress={() => {
        setSelectedFeedback(item);
        setActiveModal('feedback_detail');
      }}
    >
      <View style={styles.rowBetween}>
        <View style={styles.flexOne}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {item.mobile || 'Unknown Mobile'}
          </Text>
          <Text style={styles.cardSubtext} numberOfLines={1}>
            {item.email_id || 'No email provided'}
          </Text>
        </View>
        <StatusBadge label={item.rating || 'Rated'} tone={getFeedbackTone(item.rating)} />
      </View>

      <Text style={styles.bodyText} numberOfLines={3}>
        {item.message}
      </Text>

      <View style={styles.cardFooterRow}>
        <View style={styles.verifiedTag}>
          <ShieldCheckIcon size={13} color={colors.success} />
          <Text style={styles.verifiedTagText}>OTP Verified</Text>
        </View>
        <Text style={styles.cardMeta}>
          {formatRelativeDate(item.modified_date || item.created_date)}
        </Text>
      </View>
    </TouchableOpacity>
  );

  const renderTestimonialCard = ({ item }: { item: TestimonialItem }) => {
    const avatarUri = resolveMediaUrl(item.avatar_url);
    const stars = '★'.repeat(Math.max(1, Math.min(5, item.rating || 5)));
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => {
          setSelectedTestimonial(item);
          setActiveModal('testimonial_actions');
        }}
      >
        <View style={styles.rowBetween}>
          <View style={styles.avatarRow}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarFallbackText}>
                  {(item.name || 'U').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.flexOne}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.cardSubtext} numberOfLines={1}>
                {item.role} • {item.location}
              </Text>
            </View>
          </View>
          <StatusBadge
            label={item.is_active === 1 ? 'Live' : 'Hidden'}
            tone={item.is_active === 1 ? 'success' : 'neutral'}
          />
        </View>

        <Text style={styles.bodyText} numberOfLines={3}>
          "{item.quote}"
        </Text>

        <View style={styles.cardFooterRow}>
          <Text style={styles.starsText}>
            {stars} ({item.rating}/5)
          </Text>
          <Text style={styles.cardMeta}>Order #{item.sort_order}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderFacilityCard = ({ item }: { item: FacilityItem }) => {
    const imgUri = resolveMediaUrl(item.image_url);
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.card}
        onPress={() => {
          setSelectedFacility(item);
          setActiveModal('facility_actions');
        }}
      >
        <View style={styles.rowBetween}>
          <View style={styles.avatarRow}>
            {imgUri ? (
              <Image source={{ uri: imgUri }} style={styles.facilityThumb} />
            ) : (
              <View style={styles.facilityThumbFallback}>
                <SparklesIcon size={18} color={colors.primary} />
              </View>
            )}
            <View style={styles.flexOne}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.label}
              </Text>
              <Text style={styles.monoMeta} numberOfLines={1}>
                /{item.slug} • icon: {item.icon_key || 'sparkles'}
              </Text>
            </View>
          </View>
          <StatusBadge
            label={item.is_active === 1 ? 'Live' : 'Hidden'}
            tone={item.is_active === 1 ? 'success' : 'neutral'}
          />
        </View>

        <View style={styles.cardFooterRow}>
          <Text style={styles.cardMeta}>Sort Order #{item.sort_order}</Text>
          {canManageInfo ? (
            <Text style={styles.tapHint}>Tap for actions</Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const renderPageCard = ({ item }: { item: WebsitePageItem }) => (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.card}
      onPress={() => openPageEditor(item)}
    >
      <View style={styles.rowBetween}>
        <View style={styles.flexOne}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {PAGE_SLUG_LABELS[item.slug] || item.title}
          </Text>
          <Text style={styles.monoMeta} numberOfLines={1}>
            /{item.slug}
          </Text>
        </View>
        <StatusBadge
          label={item.is_active === 1 ? 'Published' : 'Draft'}
          tone={item.is_active === 1 ? 'success' : 'neutral'}
        />
      </View>

      {item.subtitle ? (
        <Text style={styles.bodyText} numberOfLines={2}>
          {item.subtitle}
        </Text>
      ) : null}

      <View style={styles.cardFooterRow}>
        <Text style={styles.cardMeta}>
          {item.updated_by ? `By ${item.updated_by}` : 'System CMS'}
        </Text>
        <Text style={styles.cardMeta}>
          {item.updated_at ? formatRelativeDate(item.updated_at) : '—'}
        </Text>
      </View>
    </TouchableOpacity>
  );

  const renderFaqCard = ({ item }: { item: WebsiteFaqItem }) => (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.card}
      onPress={() => {
        setSelectedFaq(item);
        setActiveModal('faq_actions');
      }}
    >
      <View style={styles.rowBetween}>
        <View style={styles.categoryPill}>
          <Text style={styles.categoryPillText}>{item.category || 'General'}</Text>
        </View>
        <StatusBadge
          label={item.is_active === 1 ? 'Active' : 'Hidden'}
          tone={item.is_active === 1 ? 'success' : 'neutral'}
        />
      </View>

      <Text style={styles.cardTitle} numberOfLines={2}>
        {item.question}
      </Text>
      <Text style={styles.bodyText} numberOfLines={3}>
        {item.answer}
      </Text>

      <View style={styles.cardFooterRow}>
        <Text style={styles.cardMeta}>Order #{item.sort_order}</Text>
        {item.updated_at ? (
          <Text style={styles.cardMeta}>Updated {formatRelativeDate(item.updated_at)}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );

  // --- Action Sheet Options ---
  const bannerActionOptions: ActionSheetOption[] = selectedBanner
    ? [
        ...(selectedBanner.redirect_url
          ? [
              {
                key: 'open_link',
                label: 'Open Redirect URL',
                subtitle: selectedBanner.redirect_url,
                icon: <EyeIcon size={18} color={colors.textPrimary} />,
                onPress: () => {
                  const raw = selectedBanner.redirect_url || '';
                  const target = raw.startsWith('http') ? raw : `https://${raw}`;
                  setActiveModal(null);
                  void Linking.openURL(target).catch(() =>
                    Alert.alert('Unable to Open', 'Could not open redirect URL.')
                  );
                },
              },
            ]
          : []),
        ...(canManageInfo
          ? [
              {
                key: 'edit',
                label: 'Edit Banner',
                subtitle: 'Update title, image URL, redirect link or sort order',
                icon: <FileTextIcon size={18} color={colors.primary} />,
                onPress: () => openEditBanner(selectedBanner),
              },
              {
                key: 'toggle',
                label:
                  selectedBanner.is_active === 1 ? 'Hide Banner' : 'Activate Banner',
                subtitle:
                  selectedBanner.is_active === 1
                    ? 'Remove from Propira.com homepage'
                    : 'Publish live on Propira.com homepage',
                icon: <CheckCircleIcon size={18} color={colors.success} />,
                onPress: () => void handleToggleBannerStatus(selectedBanner),
              },
            ]
          : []),
        ...(canDeleteInfo
          ? [
              {
                key: 'delete',
                label: 'Delete Banner',
                subtitle: 'Permanently remove this advertising banner',
                icon: <TrashIcon size={18} color={colors.primary} />,
                destructive: true,
                onPress: () => handleDeleteBanner(selectedBanner),
              },
            ]
          : []),
      ]
    : [];

  const testimonialActionOptions: ActionSheetOption[] = selectedTestimonial
    ? [
        ...(canManageInfo
          ? [
              {
                key: 'edit',
                label: 'Edit Testimonial',
                subtitle: 'Update customer details, rating or quote',
                icon: <FileTextIcon size={18} color={colors.primary} />,
                onPress: () => openEditTestimonial(selectedTestimonial),
              },
              {
                key: 'toggle',
                label:
                  selectedTestimonial.is_active === 1
                    ? 'Hide Testimonial'
                    : 'Approve & Publish',
                subtitle:
                  selectedTestimonial.is_active === 1
                    ? 'Hide from public homepage'
                    : 'Display live on Propira.com homepage',
                icon: <CheckCircleIcon size={18} color={colors.success} />,
                onPress: () => void handleToggleTestimonialStatus(selectedTestimonial),
              },
            ]
          : []),
        ...(canDeleteInfo
          ? [
              {
                key: 'delete',
                label: 'Delete Testimonial',
                subtitle: 'Permanently remove this review',
                icon: <TrashIcon size={18} color={colors.primary} />,
                destructive: true,
                onPress: () => handleDeleteTestimonial(selectedTestimonial),
              },
            ]
          : []),
      ]
    : [];

  const facilityActionOptions: ActionSheetOption[] = selectedFacility
    ? [
        ...(canManageInfo
          ? [
              {
                key: 'edit',
                label: 'Edit Facility',
                subtitle: 'Update name, icon, image URL or order',
                icon: <FileTextIcon size={18} color={colors.primary} />,
                onPress: () => openEditFacility(selectedFacility),
              },
              {
                key: 'toggle',
                label:
                  selectedFacility.is_active === 1
                    ? 'Hide Facility'
                    : 'Activate Facility',
                subtitle:
                  selectedFacility.is_active === 1
                    ? 'Hide from Propira.com services'
                    : 'Show live on Propira.com services',
                icon: <CheckCircleIcon size={18} color={colors.success} />,
                onPress: () => void handleToggleFacilityStatus(selectedFacility),
              },
            ]
          : []),
        ...(canDeleteInfo
          ? [
              {
                key: 'delete',
                label: 'Delete Facility',
                subtitle: 'Permanently remove this facility',
                icon: <TrashIcon size={18} color={colors.primary} />,
                destructive: true,
                onPress: () => handleDeleteFacility(selectedFacility),
              },
            ]
          : []),
      ]
    : [];

  const faqActionOptions: ActionSheetOption[] = selectedFaq
    ? [
        ...(canManagePages
          ? [
              {
                key: 'edit',
                label: 'Edit FAQ',
                subtitle: 'Update question, answer, category or visibility',
                icon: <FileTextIcon size={18} color={colors.primary} />,
                onPress: () => openEditFaq(selectedFaq),
              },
            ]
          : []),
        ...(canDeletePages
          ? [
              {
                key: 'delete',
                label: 'Delete FAQ',
                subtitle: 'Permanently remove this FAQ item',
                icon: <TrashIcon size={18} color={colors.primary} />,
                destructive: true,
                onPress: () => handleDeleteFaq(selectedFaq),
              },
            ]
          : []),
      ]
    : [];

  const listData: any[] =
    activeTab === 'banners'
      ? filteredBanners
      : activeTab === 'feedback'
      ? filteredFeedbacks
      : activeTab === 'testimonials'
      ? filteredTestimonials
      : activeTab === 'facilities'
      ? filteredFacilities
      : pagesSubTab === 'pages'
      ? filteredPages
      : filteredFaqs;

  const renderItem = ({ item }: { item: any }) => {
    if (activeTab === 'banners') return renderBannerCard({ item });
    if (activeTab === 'feedback') return renderFeedbackCard({ item });
    if (activeTab === 'testimonials') return renderTestimonialCard({ item });
    if (activeTab === 'facilities') return renderFacilityCard({ item });
    if (pagesSubTab === 'pages') return renderPageCard({ item });
    return renderFaqCard({ item });
  };

  const keyExtractor = (item: any, idx: number) => {
    if (activeTab === 'feedback') return `fb-${item.feedback_id ?? idx}`;
    if (activeTab === 'pages' && pagesSubTab === 'pages') return `pg-${item.slug ?? idx}`;
    return `${activeTab}-${pagesSubTab}-${item.id ?? idx}`;
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="Information & CMS"
        subtitle="Banners, feedback, testimonials & pages"
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          canCreateOnCurrentTab ? (
            <TouchableOpacity
              onPress={handleHeaderCreate}
              activeOpacity={0.8}
              style={styles.headerAddBtn}
            >
              <Text style={styles.headerAddBtnText}>+ Add</Text>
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

      {activeTab === 'pages' ? (
        <View style={styles.subTabBar}>
          <TouchableOpacity
            onPress={() => handlePagesSubTabChange('pages')}
            style={[
              styles.subTabPill,
              pagesSubTab === 'pages' && styles.subTabPillActive,
            ]}
          >
            <Text
              style={[
                styles.subTabText,
                pagesSubTab === 'pages' && styles.subTabTextActive,
              ]}
            >
              CMS Pages ({pages.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handlePagesSubTabChange('faqs')}
            style={[
              styles.subTabPill,
              pagesSubTab === 'faqs' && styles.subTabPillActive,
            ]}
          >
            <Text
              style={[
                styles.subTabText,
                pagesSubTab === 'faqs' && styles.subTabTextActive,
              ]}
            >
              FAQs Manager ({faqs.length})
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={
            activeTab === 'banners'
              ? 'Search banners by title or URL...'
              : activeTab === 'feedback'
              ? 'Search mobile, email, rating or message...'
              : activeTab === 'testimonials'
              ? 'Search customer name, location or quote...'
              : activeTab === 'facilities'
              ? 'Search facility name or slug...'
              : pagesSubTab === 'pages'
              ? 'Search pages by title or slug...'
              : 'Search FAQs by question or category...'
          }
        />
      </View>

      {activeTab === 'feedback' ? (
        <FilterChipBar
          items={[
            { key: 'all', label: 'All Ratings' },
            { key: 'Awesome', label: 'Awesome' },
            { key: 'Good', label: 'Good' },
            { key: 'Needs Improvement', label: 'Needs Improvement' },
          ]}
          selectedKey={feedbackRatingFilter}
          onSelect={(k) => setFeedbackRatingFilter(k as FeedbackRatingFilter)}
        />
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorBannerText}>{errorMsg}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading CMS records...</Text>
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
          }
          ListEmptyComponent={
            <EmptyState
              icon={<MessageSquareIcon size={28} color={colors.primary} />}
              title="No Records Found"
              description={
                search.trim()
                  ? 'No items matched your search query.'
                  : 'No records available in this CMS section yet.'
              }
              actionLabel={canCreateOnCurrentTab ? 'Add New' : 'Refresh'}
              onAction={canCreateOnCurrentTab ? handleHeaderCreate : handleRefresh}
            />
          }
        />
      )}

      {/* Banner Actions */}
      <ActionSheetModal
        visible={activeModal === 'banner_actions'}
        onClose={() => setActiveModal(null)}
        title={selectedBanner?.title || 'Ad Banner'}
        subtitle={
          selectedBanner?.is_active === 1
            ? 'Active on Propira.com'
            : 'Hidden from homepage'
        }
        options={bannerActionOptions}
      >
        {bannerActionOptions.length === 0 ? (
          <Text style={styles.readOnlyNote}>
            You have view-only access to Ad Banners.
          </Text>
        ) : null}
      </ActionSheetModal>

      {/* Banner Create / Edit Form */}
      <ActionSheetModal
        visible={activeModal === 'banner_form'}
        onClose={() => setActiveModal(null)}
        title={selectedBanner ? 'Edit Ad Banner' : 'Add Ad Banner'}
        subtitle="Promotional banner displayed on Propira.com"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Banner Title *</Text>
          <TextInput
            value={bannerTitle}
            onChangeText={setBannerTitle}
            placeholder="e.g. Festive Home Loan Offer"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          {renderSingleImageField(
            'Banner Image *',
            bannerImageUrl,
            setBannerImageUrl,
            ADMIN_ENDPOINTS.INFORMATION.AD_BANNER_UPLOAD,
            true,
          )}

          <Text style={styles.fieldLabel}>Redirect URL (Optional)</Text>
          <TextInput
            value={bannerRedirectUrl}
            onChangeText={setBannerRedirectUrl}
            placeholder="https://www.propira.com/..."
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Sort Order</Text>
          <TextInput
            value={bannerSortOrder}
            onChangeText={setBannerSortOrder}
            keyboardType="number-pad"
            placeholder="1"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Open Link in New Tab</Text>
            <Switch
              value={bannerOpenNewTab}
              onValueChange={setBannerOpenNewTab}
              trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
              thumbColor={bannerOpenNewTab ? colors.primary : '#F8FAFC'}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Active (Visible Live)</Text>
            <Switch
              value={bannerActive}
              onValueChange={setBannerActive}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={bannerActive ? colors.success : '#F8FAFC'}
            />
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handleSaveBanner}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {selectedBanner ? 'Update Banner' : 'Create Banner'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Feedback Full Detail (Read-Only OTP Verified) */}
      <ActionSheetModal
        visible={activeModal === 'feedback_detail'}
        onClose={() => setActiveModal(null)}
        title={selectedFeedback?.mobile || 'User Feedback'}
        subtitle={selectedFeedback?.email_id || 'OTP Verified Submission'}
      >
        {selectedFeedback ? (
          <View style={styles.formWrap}>
            <View style={styles.rowBetween}>
              <StatusBadge
                label={selectedFeedback.rating}
                tone={getFeedbackTone(selectedFeedback.rating)}
              />
              <Text style={styles.cardMeta}>
                {formatRelativeDate(
                  selectedFeedback.modified_date || selectedFeedback.created_date
                )}
              </Text>
            </View>
            <View style={styles.detailBox}>
              <Text style={styles.detailBoxText}>{selectedFeedback.message}</Text>
            </View>
            <Text style={styles.readOnlyNote}>
              OTP-verified user feedback registry is read-only.
            </Text>
          </View>
        ) : null}
      </ActionSheetModal>

      {/* Testimonial Actions */}
      <ActionSheetModal
        visible={activeModal === 'testimonial_actions'}
        onClose={() => setActiveModal(null)}
        title={selectedTestimonial?.name || 'Testimonial'}
        subtitle={`${selectedTestimonial?.role || ''} • ${selectedTestimonial?.location || ''}`}
        options={testimonialActionOptions}
      >
        {testimonialActionOptions.length === 0 ? (
          <Text style={styles.readOnlyNote}>
            You have view-only access to Testimonials.
          </Text>
        ) : null}
      </ActionSheetModal>

      {/* Testimonial Create / Edit Form */}
      <ActionSheetModal
        visible={activeModal === 'testimonial_form'}
        onClose={() => setActiveModal(null)}
        title={selectedTestimonial ? 'Edit Testimonial' : 'Add Testimonial'}
        subtitle="Customer review displayed on Propira.com"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Customer Name *</Text>
          <TextInput
            value={testName}
            onChangeText={setTestName}
            placeholder="e.g. Rajesh Sharma"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.twoColRow}>
            <View style={styles.flexOne}>
              <Text style={styles.fieldLabel}>Role</Text>
              <TextInput
                value={testRole}
                onChangeText={setTestRole}
                placeholder="Home Buyer"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.fieldLabel}>Location</Text>
              <TextInput
                value={testLocation}
                onChangeText={setTestLocation}
                placeholder="Alwar"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Review Quote *</Text>
          <TextInput
            value={testQuote}
            onChangeText={setTestQuote}
            placeholder="Write customer testimonial..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={4}
            style={[styles.input, styles.textArea]}
          />

          <Text style={styles.fieldLabel}>Rating (1 - 5)</Text>
          <View style={styles.chipRow}>
            {[1, 2, 3, 4, 5].map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setTestRating(r)}
                style={[styles.smallChip, testRating === r && styles.smallChipActive]}
              >
                <Text
                  style={[
                    styles.smallChipText,
                    testRating === r && styles.smallChipTextActive,
                  ]}
                >
                  ★ {r}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {renderSingleImageField(
            'Customer Avatar (Optional)',
            testAvatarUrl,
            setTestAvatarUrl,
            ADMIN_ENDPOINTS.INFORMATION.TESTIMONIAL_UPLOAD,
            false,
          )}

          <Text style={styles.fieldLabel}>Sort Order</Text>
          <TextInput
            value={testSortOrder}
            onChangeText={setTestSortOrder}
            keyboardType="number-pad"
            style={styles.input}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Approved & Active</Text>
            <Switch
              value={testActive}
              onValueChange={setTestActive}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={testActive ? colors.success : '#F8FAFC'}
            />
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handleSaveTestimonial}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {selectedTestimonial ? 'Update Testimonial' : 'Add Testimonial'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Facility Actions */}
      <ActionSheetModal
        visible={activeModal === 'facility_actions'}
        onClose={() => setActiveModal(null)}
        title={selectedFacility?.label || 'Property Facility'}
        subtitle={`/${selectedFacility?.slug || ''}`}
        options={facilityActionOptions}
      >
        {facilityActionOptions.length === 0 ? (
          <Text style={styles.readOnlyNote}>
            You have view-only access to Facilities.
          </Text>
        ) : null}
      </ActionSheetModal>

      {/* Facility Create / Edit Form */}
      <ActionSheetModal
        visible={activeModal === 'facility_form'}
        onClose={() => setActiveModal(null)}
        title={selectedFacility ? 'Edit Facility' : 'Add Property Facility'}
        subtitle="Property services shown on Propira.com"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Facility Name *</Text>
          <TextInput
            value={facLabel}
            onChangeText={setFacLabel}
            placeholder="e.g. Rent Agreement"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Icon Key</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {FACILITY_ICON_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setFacIconKey(opt.value)}
                style={[
                  styles.smallChip,
                  facIconKey === opt.value && styles.smallChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.smallChipText,
                    facIconKey === opt.value && styles.smallChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {renderSingleImageField(
            'Custom Facility Image (Optional)',
            facImageUrl,
            setFacImageUrl,
            ADMIN_ENDPOINTS.INFORMATION.FACILITY_UPLOAD,
            false,
          )}

          <Text style={styles.fieldLabel}>Sort Order</Text>
          <TextInput
            value={facSortOrder}
            onChangeText={setFacSortOrder}
            keyboardType="number-pad"
            style={styles.input}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Active (Visible Live)</Text>
            <Switch
              value={facActive}
              onValueChange={setFacActive}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={facActive ? colors.success : '#F8FAFC'}
            />
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handleSaveFacility}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {selectedFacility ? 'Update Facility' : 'Create Facility'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Website Page Viewer / Editor */}
      <ActionSheetModal
        visible={activeModal === 'page_editor'}
        onClose={() => setActiveModal(null)}
        title={selectedPage ? `/${selectedPage.slug}` : 'Website Page'}
        subtitle={canManagePages ? 'Edit & publish website page' : 'Read-only preview'}
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Badge</Text>
          <TextInput
            value={pageBadge}
            onChangeText={setPageBadge}
            editable={canManagePages}
            style={[styles.input, !canManagePages && styles.inputReadOnly]}
          />

          <Text style={styles.fieldLabel}>Page Title *</Text>
          <TextInput
            value={pageTitle}
            onChangeText={setPageTitle}
            editable={canManagePages}
            style={[styles.input, !canManagePages && styles.inputReadOnly]}
          />

          <Text style={styles.fieldLabel}>Highlight Text</Text>
          <TextInput
            value={pageHighlight}
            onChangeText={setPageHighlight}
            editable={canManagePages}
            style={[styles.input, !canManagePages && styles.inputReadOnly]}
          />

          <Text style={styles.fieldLabel}>Subtitle</Text>
          <TextInput
            value={pageSubtitle}
            onChangeText={setPageSubtitle}
            editable={canManagePages}
            multiline
            numberOfLines={2}
            style={[styles.input, !canManagePages && styles.inputReadOnly]}
          />

          <Text style={styles.fieldLabel}>Meta Line</Text>
          <TextInput
            value={pageMetaLine}
            onChangeText={setPageMetaLine}
            editable={canManagePages}
            style={[styles.input, !canManagePages && styles.inputReadOnly]}
          />

          <Text style={styles.fieldLabel}>HTML Content</Text>
          <TextInput
            value={pageContentHtml}
            onChangeText={setPageContentHtml}
            editable={canManagePages}
            multiline
            numberOfLines={6}
            style={[styles.input, styles.textAreaLarge, !canManagePages && styles.inputReadOnly]}
          />

          {canManagePages ? (
            <>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Published Live</Text>
                <Switch
                  value={pageActive}
                  onValueChange={setPageActive}
                  trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                  thumbColor={pageActive ? colors.success : '#F8FAFC'}
                />
              </View>
              <TouchableOpacity
                disabled={submitting}
                onPress={handleSavePage}
                style={[styles.primaryBtn, submitting && styles.btnDisabled]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.textWhite} size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save & Publish Page</Text>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.readOnlyNote}>
              You have view-only access to Website Pages.
            </Text>
          )}
        </View>
      </ActionSheetModal>

      {/* New Custom Page Form */}
      <ActionSheetModal
        visible={activeModal === 'new_page_form'}
        onClose={() => setActiveModal(null)}
        title="Create Custom Page"
        subtitle="Creates a new CMS page accessible at /:slug"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>URL Slug *</Text>
          <TextInput
            value={newPageSlug}
            onChangeText={setNewPageSlug}
            placeholder="e.g. refund-policy"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Page Title *</Text>
          <TextInput
            value={newPageTitle}
            onChangeText={setNewPageTitle}
            placeholder="e.g. Refund Policy"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            disabled={submitting}
            onPress={handleCreateCustomPage}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Create Page</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* FAQ Actions */}
      <ActionSheetModal
        visible={activeModal === 'faq_actions'}
        onClose={() => setActiveModal(null)}
        title={selectedFaq?.category || 'FAQ'}
        subtitle={selectedFaq?.question || ''}
        options={faqActionOptions}
      >
        {selectedFaq ? (
          <View style={styles.detailBox}>
            <Text style={styles.detailBoxText}>{selectedFaq.answer}</Text>
          </View>
        ) : null}
      </ActionSheetModal>

      {/* FAQ Create / Edit Form */}
      <ActionSheetModal
        visible={activeModal === 'faq_form'}
        onClose={() => setActiveModal(null)}
        title={selectedFaq ? 'Edit FAQ' : 'Add FAQ'}
        subtitle="Frequently Asked Questions for Propira.com"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Category</Text>
          <TextInput
            value={faqCategory}
            onChangeText={setFaqCategory}
            placeholder="General"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Question *</Text>
          <TextInput
            value={faqQuestion}
            onChangeText={setFaqQuestion}
            placeholder="Enter question..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={2}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Answer *</Text>
          <TextInput
            value={faqAnswer}
            onChangeText={setFaqAnswer}
            placeholder="Enter detailed answer..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={4}
            style={[styles.input, styles.textArea]}
          />

          <Text style={styles.fieldLabel}>Sort Order</Text>
          <TextInput
            value={faqSortOrder}
            onChangeText={setFaqSortOrder}
            keyboardType="number-pad"
            style={styles.input}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Active (Visible Live)</Text>
            <Switch
              value={faqActive}
              onValueChange={setFaqActive}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={faqActive ? colors.success : '#F8FAFC'}
            />
          </View>

          <TouchableOpacity
            disabled={submitting}
            onPress={handleSaveFaq}
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textWhite} size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {selectedFaq ? 'Update FAQ' : 'Add FAQ'}
              </Text>
            )}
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
  subTabBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  subTabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  subTabPillActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  subTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  subTabTextActive: {
    color: colors.primary,
    fontWeight: '700',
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
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  statFlex: {
    flex: 1,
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
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  orderPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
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
  bannerPreview: {
    width: '100%',
    height: 112,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  previewPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  placeholderText: {
    fontSize: 11,
    color: colors.textMuted,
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
  monoMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 2,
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
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.background,
  },
  avatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  facilityThumb: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  facilityThumbFallback: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  starsText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D97706',
  },
  categoryPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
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
  textArea: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  textAreaLarge: {
    minHeight: 130,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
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
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    paddingVertical: 2,
  },
  smallChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  smallChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  smallChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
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
  },
  detailBoxText: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  readOnlyNote: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 6,
  },
  uploadFieldBlock: {
    marginTop: 2,
  },
  cmsUploadBox: {
    marginTop: 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F87171',
    borderRadius: 14,
    backgroundColor: '#FFFBFB',
    padding: 12,
    gap: 10,
  },
  cmsUploadHint: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 4,
  },
  cmsPreviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cmsBannerPreview: {
    width: '100%',
    height: 128,
    backgroundColor: '#F1F5F9',
  },
  cmsSquarePreview: {
    width: 84,
    height: 84,
    borderRadius: 12,
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: '#F1F5F9',
  },
  cmsPreviewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  cmsPreviewName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  cmsRemoveBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmsUploadBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cmsUploadPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  cmsUploadPrimaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cmsUploadCamBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmsUploadCamText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  cmsUploadErrText: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
});

export default InformationCmsScreen;
