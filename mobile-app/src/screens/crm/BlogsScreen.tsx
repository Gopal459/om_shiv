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
  MessageSquareIcon,
  TrashIcon,
  LayersIcon,
  EyeIcon,
} from '../../components/CrmIcons';
import {
  FileTextIcon,
  SparklesIcon,
  RotateCcwIcon,
  CheckCircleIcon,
  LockIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'Blogs'>;

type BlogsTabKey = 'articles' | 'insights' | 'comments';
type StatusFilterKey = 'all' | '1' | '0';
type CommentFilterKey = '0' | '1' | 'all';
type ModalKind = 'actions' | 'editor' | 'ai_draft' | 'reply' | null;

interface BlogCategory {
  blog_category_id: number;
  name: string;
  slug: string;
  status: number;
}

interface BlogTag {
  blog_tag_id: number;
  name: string;
  slug: string;
  status: number;
}

interface BlogAuthor {
  author_id: number;
  author_name: string;
  description: string;
  image: string;
  status: number;
}

interface BlogItem {
  blog_id: number;
  blog_category: string;
  category_ids: number[];
  category_names: string[];
  blog_title: string;
  slug: string;
  author_name: number;
  blog_date: string;
  short_description: string;
  description: string;
  tags_id: string;
  tag_ids: number[];
  tag_names: string[];
  image: string;
  meta_title: string;
  meta_keyword: string;
  meta_description: string;
  status: number;
  feature: number;
  homepage_status: number;
  total_view: number;
  created_date: string;
}

interface BlogComment {
  blog_comm_id: number;
  blog_id: number;
  comment_id: number;
  name: string;
  email: string;
  comment: string;
  total_like: number;
  status: number;
  comment_by: string;
  created_date: string;
}

interface AIDraftResult {
  blog_title: string;
  slug: string;
  short_description: string;
  description: string;
  meta_title: string;
  meta_keyword: string;
  meta_description: string;
  suggested_tags?: string[];
  suggested_category?: string;
  model_used?: string;
  tokens_used?: number;
}

const AI_TONE_OPTIONS = [
  'Professional Real Estate Analysis',
  'Investor Brief',
  'Homebuyer Guide',
  'Market Outlook',
] as const;

const INSIGHT_CATEGORY_REGEX = /insight|market|report|trend|outlook/i;

function slugifyTitle(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stripHtmlPreview(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

export const BlogsScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const canAccessModule = useMemo(() => canAccessNavItem(user, 'BLOG'), [user]);
  const canViewArticles = useMemo(
    () =>
      isSuperAdmin(user) ||
      hasPermission(user, 'blogs', 'view') ||
      hasPermission(user, 'blogs', 'create'),
    [user]
  );
  const canViewInsights = useMemo(
    () => isSuperAdmin(user) || hasSubmenuAccess(user, 'blogs', 'menu_insights', ['view', 'create']),
    [user]
  );
  const canCreateEdit = useMemo(
    () => isSuperAdmin(user) || hasPermission(user, 'blogs', 'create'),
    [user]
  );
  const canDelete = useMemo(
    () => isSuperAdmin(user) || hasPermission(user, 'blogs', 'delete'),
    [user]
  );
  const canModerateComments = useMemo(
    () => isSuperAdmin(user) || hasPermission(user, 'blogs', 'moderate_comments'),
    [user]
  );

  const allowedTabs = useMemo<Array<{ key: BlogsTabKey; label: string }>>(() => {
    const tabs: Array<{ key: BlogsTabKey; label: string }> = [];
    if (canViewArticles) tabs.push({ key: 'articles', label: 'All Articles' });
    if (canViewInsights) tabs.push({ key: 'insights', label: 'Market Insights' });
    if (canModerateComments) tabs.push({ key: 'comments', label: 'Comments' });
    return tabs;
  }, [canViewArticles, canViewInsights, canModerateComments]);

  const [activeTab, setActiveTab] = useState<BlogsTabKey>(() => allowedTabs[0]?.key ?? 'articles');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [commentFilter, setCommentFilter] = useState<CommentFilterKey>('0');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Master data
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [tags, setTags] = useState<BlogTag[]>([]);
  const [authors, setAuthors] = useState<BlogAuthor[]>([]);

  // Articles state
  const [articles, setArticles] = useState<BlogItem[]>([]);
  const [totalArticles, setTotalArticles] = useState(0);
  const [loadingArticles, setLoadingArticles] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [articlesError, setArticlesError] = useState<string | null>(null);
  const [togglingBlogId, setTogglingBlogId] = useState<number | null>(null);

  // Comments state
  const [comments, setComments] = useState<BlogComment[]>([]);
  const [totalComments, setTotalComments] = useState(0);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [moderatingCommentId, setModeratingCommentId] = useState<number | null>(null);

  // Modal & selected state
  const [activeModal, setActiveModal] = useState<ModalKind>(null);
  const [selectedBlog, setSelectedBlog] = useState<BlogItem | null>(null);

  // Create / Edit Article form state
  const [editingBlogId, setEditingBlogId] = useState<number | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [autoSlug, setAutoSlug] = useState(true);
  const [formAuthorId, setFormAuthorId] = useState<number>(0);
  const [formCategoryIds, setFormCategoryIds] = useState<number[]>([]);
  const [formTagIds, setFormTagIds] = useState<number[]>([]);
  const [formShortDesc, setFormShortDesc] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formMetaTitle, setFormMetaTitle] = useState('');
  const [formMetaKeyword, setFormMetaKeyword] = useState('');
  const [formMetaDescription, setFormMetaDescription] = useState('');
  const [formStatus, setFormStatus] = useState<number>(1);
  const [formFeature, setFormFeature] = useState<number>(0);
  const [formHomepage, setFormHomepage] = useState<number>(0);
  const [savingArticle, setSavingArticle] = useState(false);

  // AI Draft state
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState<string>(AI_TONE_OPTIONS[0]);
  const [aiAudience, setAiAudience] = useState('Property Buyers, Investors & NRI Clients');
  const [aiInstructions, setAiInstructions] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [savingAiDraft, setSavingAiDraft] = useState(false);
  const [aiResult, setAiResult] = useState<AIDraftResult | null>(null);

  // Admin Comment Reply state
  const [replyTarget, setReplyTarget] = useState<BlogComment | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Refs for monotonic request IDs, stable focus, and deferred modal transitions
  const articlesRequestIdRef = useRef(0);
  const commentsRequestIdRef = useRef(0);
  const mastersLoadedRef = useRef(false);
  const hasLoadedArticlesOnceRef = useRef(false);
  const hasLoadedCommentsOnceRef = useRef(false);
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

  const fetchMasters = useCallback(async () => {
    if (!canAccessModule) return;
    try {
      const [catRes, tagRes, authRes] = await Promise.all([
        apiClient.get(ADMIN_ENDPOINTS.BLOGS.CATEGORIES),
        apiClient.get(ADMIN_ENDPOINTS.BLOGS.TAGS),
        apiClient.get(ADMIN_ENDPOINTS.BLOGS.AUTHORS),
      ]);
      const catList = safeList<BlogCategory>(catRes.data);
      const tagList = safeList<BlogTag>(tagRes.data);
      const authList = safeList<BlogAuthor>(authRes.data);
      setCategories(catList);
      setTags(tagList);
      setAuthors(authList);
      if (authList.length > 0) {
        setFormAuthorId((prev) => (prev === 0 ? authList[0].author_id : prev));
      }
      mastersLoadedRef.current = true;
    } catch {
      // Non-fatal; retry on next focus or create
    }
  }, [canAccessModule]);

  const fetchArticles = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessModule || (!canViewArticles && !canViewInsights)) {
        setLoadingArticles(false);
        return;
      }

      const reqId = ++articlesRequestIdRef.current;
      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedArticlesOnceRef.current) {
        setLoadingArticles(true);
      }
      setArticlesError(null);

      try {
        const params: Record<string, string | number> = { page: 1, limit: 50 };
        if (debouncedSearch) params.search = debouncedSearch;
        if (statusFilter !== 'all') params.status = Number(statusFilter);
        if (categoryFilter !== 'all') params.category_id = Number(categoryFilter);

        const res = await apiClient.get(ADMIN_ENDPOINTS.BLOGS.LIST, { params });
        if (reqId !== articlesRequestIdRef.current) return;

        const payload = res.data || {};
        const list = safeList<BlogItem>(payload, ['items', 'blogs', 'data']);
        setArticles(list);
        setTotalArticles(typeof payload.total === 'number' ? payload.total : list.length);
        hasLoadedArticlesOnceRef.current = true;
      } catch (err) {
        if (reqId !== articlesRequestIdRef.current) return;
        setArticlesError(extractApiError(err, 'Unable to load blog articles.'));
      } finally {
        if (reqId === articlesRequestIdRef.current) {
          setLoadingArticles(false);
          setRefreshing(false);
        }
      }
    },
    [canAccessModule, canViewArticles, canViewInsights, debouncedSearch, statusFilter, categoryFilter]
  );

  const fetchComments = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccessModule || !canModerateComments) {
        setLoadingComments(false);
        return;
      }

      const reqId = ++commentsRequestIdRef.current;
      if (opts?.isRefresh) {
        setRefreshing(true);
      } else if (!opts?.silent && !hasLoadedCommentsOnceRef.current) {
        setLoadingComments(true);
      }
      setCommentsError(null);

      try {
        const params: Record<string, string | number> = { limit: 50 };
        if (commentFilter !== 'all') {
          params.status = Number(commentFilter);
        }
        const res = await apiClient.get(ADMIN_ENDPOINTS.BLOGS.COMMENTS_MODERATION, { params });
        if (reqId !== commentsRequestIdRef.current) return;

        const payload = res.data || {};
        const list = safeList<BlogComment>(payload, ['items', 'comments', 'data']);
        setComments(list);
        setTotalComments(typeof payload.total === 'number' ? payload.total : list.length);
        hasLoadedCommentsOnceRef.current = true;
      } catch (err) {
        if (reqId !== commentsRequestIdRef.current) return;
        setCommentsError(extractApiError(err, 'Unable to load comments queue.'));
      } finally {
        if (reqId === commentsRequestIdRef.current) {
          setLoadingComments(false);
          setRefreshing(false);
        }
      }
    },
    [canAccessModule, canModerateComments, commentFilter]
  );

  useEffect(() => {
    if (!mastersLoadedRef.current) {
      void fetchMasters();
    }
  }, [fetchMasters]);

  useEffect(() => {
    if (canViewArticles || canViewInsights) {
      void fetchArticles();
    }
  }, [fetchArticles, canViewArticles, canViewInsights]);

  useEffect(() => {
    if (activeTab === 'comments' && canModerateComments) {
      void fetchComments();
    }
  }, [activeTab, canModerateComments, fetchComments]);

  const refreshActiveRef = useRef<(opts?: { silent?: boolean; isRefresh?: boolean }) => void>(
    () => {}
  );
  refreshActiveRef.current = (opts) => {
    if (activeTab === 'comments') {
      void fetchComments(opts);
    } else {
      void fetchArticles(opts);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      refreshActiveRef.current({ silent: true });
    }, [])
  );

  const handleRefresh = useCallback(() => {
    refreshActiveRef.current({ isRefresh: true });
  }, []);

  const handleTabChange = useCallback((tab: BlogsTabKey) => {
    setActiveTab(tab);
    setCategoryFilter('all');
  }, []);

  const insightCategoryIds = useMemo(() => {
    return new Set(
      categories
        .filter(
          (c) =>
            INSIGHT_CATEGORY_REGEX.test(c.name || '') || INSIGHT_CATEGORY_REGEX.test(c.slug || '')
        )
        .map((c) => c.blog_category_id)
    );
  }, [categories]);

  const visibleArticles = useMemo(() => {
    if (activeTab === 'insights') {
      if (categoryFilter !== 'all') {
        return articles;
      }
      if (insightCategoryIds.size > 0) {
        return articles.filter((a) =>
          (a.category_ids || []).some((cid) => insightCategoryIds.has(cid))
        );
      }
      return articles.filter((a) => a.feature === 1 || INSIGHT_CATEGORY_REGEX.test(a.blog_title));
    }
    return articles;
  }, [activeTab, articles, categoryFilter, insightCategoryIds]);

  const visibleComments = useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    if (!q) return comments;
    return comments.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.comment || '').toLowerCase().includes(q)
    );
  }, [comments, debouncedSearch]);

  const stats = useMemo(() => {
    const published = articles.filter((a) => a.status === 1).length;
    const drafts = articles.filter((a) => a.status !== 1).length;
    const featured = articles.filter((a) => a.feature === 1).length;
    return {
      total: totalArticles || articles.length,
      published,
      drafts,
      featured,
    };
  }, [articles, totalArticles]);

  const statusChips = useMemo<FilterChipItem<StatusFilterKey>[]>(
    () => [
      { key: 'all', label: 'All Status' },
      { key: '1', label: 'Published', count: stats.published },
      { key: '0', label: 'Drafts', count: stats.drafts },
    ],
    [stats.published, stats.drafts]
  );

  const categoryChips = useMemo<FilterChipItem<string>[]>(() => {
    const sourceCats =
      activeTab === 'insights' && insightCategoryIds.size > 0
        ? categories.filter((c) => insightCategoryIds.has(c.blog_category_id))
        : categories;
    return [
      { key: 'all', label: activeTab === 'insights' ? 'All Insights' : 'All Categories' },
      ...sourceCats.map((c) => ({
        key: String(c.blog_category_id),
        label: c.name,
      })),
    ];
  }, [activeTab, categories, insightCategoryIds]);

  const commentChips = useMemo<FilterChipItem<CommentFilterKey>[]>(
    () => [
      { key: '0', label: 'Pending' },
      { key: '1', label: 'Approved' },
      { key: 'all', label: 'All Comments', count: totalComments || comments.length },
    ],
    [totalComments, comments.length]
  );

  const resetEditorForm = useCallback(() => {
    setEditingBlogId(null);
    setFormTitle('');
    setFormSlug('');
    setAutoSlug(true);
    setFormAuthorId(authors[0]?.author_id ?? 1);
    setFormCategoryIds(categories[0] ? [categories[0].blog_category_id] : []);
    setFormTagIds(tags[0] ? [tags[0].blog_tag_id] : []);
    setFormShortDesc('');
    setFormDescription('');
    setFormImage('');
    setFormMetaTitle('');
    setFormMetaKeyword('');
    setFormMetaDescription('');
    setFormStatus(1);
    setFormFeature(0);
    setFormHomepage(0);
  }, [authors, categories, tags]);

  const openCreateEditor = useCallback(() => {
    if (!canCreateEdit) return;
    resetEditorForm();
    if (activeTab === 'insights' && insightCategoryIds.size > 0) {
      const firstInsightCat = Array.from(insightCategoryIds)[0];
      if (firstInsightCat) {
        setFormCategoryIds([firstInsightCat]);
      }
    }
    setActiveModal('editor');
  }, [canCreateEdit, resetEditorForm, activeTab, insightCategoryIds]);

  const openEditEditor = useCallback((b: BlogItem) => {
    setEditingBlogId(b.blog_id);
    setFormTitle(b.blog_title || '');
    setFormSlug(b.slug || '');
    setAutoSlug(false);
    setFormAuthorId(b.author_name || authors[0]?.author_id || 1);
    setFormCategoryIds(Array.isArray(b.category_ids) ? b.category_ids : []);
    setFormTagIds(Array.isArray(b.tag_ids) ? b.tag_ids : []);
    setFormShortDesc(b.short_description || '');
    setFormDescription(b.description || '');
    setFormImage(b.image || '');
    setFormMetaTitle(b.meta_title || '');
    setFormMetaKeyword(b.meta_keyword || '');
    setFormMetaDescription(b.meta_description || '');
    setFormStatus(b.status ?? 1);
    setFormFeature(b.feature ?? 0);
    setFormHomepage(b.homepage_status ?? 0);
    setActiveModal('editor');
  }, [authors]);

  const handleTitleInput = useCallback(
    (val: string) => {
      setFormTitle(val);
      if (autoSlug) {
        setFormSlug(slugifyTitle(val));
      }
    },
    [autoSlug]
  );

  const toggleFormCategory = useCallback((catId: number) => {
    setFormCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }, []);

  const toggleFormTag = useCallback((tagId: number) => {
    setFormTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  }, []);

  const handleSaveArticle = useCallback(async () => {
    if (!canCreateEdit) return;
    if (formTitle.trim().length < 3) {
      Alert.alert('Validation', 'Article title must be at least 3 characters.');
      return;
    }
    if (formCategoryIds.length === 0) {
      Alert.alert('Validation', 'Select at least one category.');
      return;
    }
    if (formTagIds.length === 0) {
      Alert.alert('Validation', 'Select at least one tag.');
      return;
    }
    if (formShortDesc.trim().length < 5) {
      Alert.alert('Validation', 'Short excerpt must be at least 5 characters.');
      return;
    }
    if (formDescription.trim().length < 10) {
      Alert.alert('Validation', 'Article body must be at least 10 characters.');
      return;
    }

    setSavingArticle(true);
    const payload = {
      blog_title: formTitle.trim(),
      blog_title_hindi: null,
      slug: formSlug.trim() || slugifyTitle(formTitle.trim()),
      author_name: formAuthorId || (authors[0]?.author_id ?? 1),
      category_ids: formCategoryIds,
      tag_ids: formTagIds,
      short_description: formShortDesc.trim(),
      description: formDescription.trim(),
      description_hindi: null,
      image: formImage.trim(),
      meta_title: formMetaTitle.trim() || formTitle.trim(),
      meta_keyword: formMetaKeyword.trim(),
      meta_description: formMetaDescription.trim() || formShortDesc.trim(),
      status: formStatus,
      feature: formFeature,
      homepage_status: formHomepage,
    };

    try {
      if (editingBlogId) {
        await apiClient.put(
          ADMIN_ENDPOINTS.BLOGS.UPDATE.replace(':id', String(editingBlogId)),
          payload
        );
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.BLOGS.CREATE, payload);
      }
      setActiveModal(null);
      resetEditorForm();
      await fetchArticles({ silent: true });
    } catch (err) {
      Alert.alert('Save Failed', extractApiError(err, 'Could not save blog article.'));
    } finally {
      setSavingArticle(false);
    }
  }, [
    canCreateEdit,
    formTitle,
    formSlug,
    formAuthorId,
    authors,
    formCategoryIds,
    formTagIds,
    formShortDesc,
    formDescription,
    formImage,
    formMetaTitle,
    formMetaKeyword,
    formMetaDescription,
    formStatus,
    formFeature,
    formHomepage,
    editingBlogId,
    resetEditorForm,
    fetchArticles,
  ]);

  const handleToggleField = useCallback(
    async (
      blogId: number,
      field: 'status' | 'feature' | 'homepage_status',
      currentValue: number
    ) => {
      if (!canCreateEdit || togglingBlogId === blogId) return;
      const nextValue = currentValue === 1 ? 0 : 1;
      setTogglingBlogId(blogId);
      try {
        await apiClient.patch(ADMIN_ENDPOINTS.BLOGS.TOGGLE.replace(':id', String(blogId)), {
          field,
          value: nextValue,
        });
        setArticles((prev) =>
          prev.map((b) => (b.blog_id === blogId ? { ...b, [field]: nextValue } : b))
        );
      } catch (err) {
        Alert.alert('Toggle Failed', extractApiError(err, 'Could not update article status.'));
      } finally {
        setTogglingBlogId(null);
      }
    },
    [canCreateEdit, togglingBlogId]
  );

  const confirmDeleteArticle = useCallback(
    (b: BlogItem) => {
      if (!canDelete) return;
      Alert.alert(
        'Delete Blog Article',
        `Delete "${b.blog_title}" and all associated comments?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await apiClient.delete(
                  ADMIN_ENDPOINTS.BLOGS.DELETE.replace(':id', String(b.blog_id))
                );
                setArticles((prev) => prev.filter((item) => item.blog_id !== b.blog_id));
                setTotalArticles((prev) => Math.max(0, prev - 1));
              } catch (err) {
                Alert.alert('Delete Failed', extractApiError(err, 'Could not delete article.'));
              }
            },
          },
        ]
      );
    },
    [canDelete]
  );

  const handleOpenAiModal = useCallback(() => {
    if (!canCreateEdit) return;
    setAiTopic('');
    setAiInstructions('');
    setAiResult(null);
    setActiveModal('ai_draft');
  }, [canCreateEdit]);

  const handleRunAiGenerate = useCallback(async () => {
    if (!canCreateEdit) return;
    if (aiTopic.trim().length < 3) {
      Alert.alert('Topic Required', 'Enter a topic (at least 3 characters) for the AI writer.');
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.BLOGS.AI_GENERATE, {
        topic: aiTopic.trim(),
        tone: aiTone,
        target_audience: aiAudience.trim() || 'Property Buyers, Investors & NRI Clients',
        custom_instructions: aiInstructions.trim() || undefined,
      });
      setAiResult(res.data as AIDraftResult);
    } catch (err) {
      Alert.alert('AI Draft Failed', extractApiError(err, 'Could not generate AI article draft.'));
    } finally {
      setGeneratingAi(false);
    }
  }, [canCreateEdit, aiTopic, aiTone, aiAudience, aiInstructions]);

  const matchAiMasterIds = useCallback(
    (result: AIDraftResult) => {
      const matchedCatIds: number[] = [];
      if (result.suggested_category) {
        const needle = result.suggested_category.toLowerCase();
        const foundCat = categories.find(
          (c) => c.name.toLowerCase().includes(needle) || needle.includes(c.name.toLowerCase())
        );
        if (foundCat) matchedCatIds.push(foundCat.blog_category_id);
      }
      if (matchedCatIds.length === 0 && categories[0]) {
        matchedCatIds.push(categories[0].blog_category_id);
      }

      const matchedTagIds: number[] = [];
      if (Array.isArray(result.suggested_tags)) {
        result.suggested_tags.forEach((st) => {
          const foundTag = tags.find((t) => t.name.toLowerCase() === st.toLowerCase());
          if (foundTag && !matchedTagIds.includes(foundTag.blog_tag_id)) {
            matchedTagIds.push(foundTag.blog_tag_id);
          }
        });
      }
      if (matchedTagIds.length === 0 && tags[0]) {
        matchedTagIds.push(tags[0].blog_tag_id);
      }

      return { matchedCatIds, matchedTagIds };
    },
    [categories, tags]
  );

  const handleApplyAiToEditor = useCallback(() => {
    if (!aiResult) return;
    const { matchedCatIds, matchedTagIds } = matchAiMasterIds(aiResult);
    setEditingBlogId(null);
    setFormTitle(aiResult.blog_title || '');
    setFormSlug(aiResult.slug || slugifyTitle(aiResult.blog_title || ''));
    setAutoSlug(false);
    setFormAuthorId((prev) => prev || authors[0]?.author_id || 1);
    setFormCategoryIds(matchedCatIds);
    setFormTagIds(matchedTagIds);
    setFormShortDesc(aiResult.short_description || '');
    setFormDescription(aiResult.description || '');
    setFormImage('');
    setFormMetaTitle(aiResult.meta_title || '');
    setFormMetaKeyword(aiResult.meta_keyword || '');
    setFormMetaDescription(aiResult.meta_description || '');
    setFormStatus(0);
    setFormFeature(0);
    setFormHomepage(0);

    setActiveModal(null);
    scheduleAfterModalClose(() => {
      setActiveModal('editor');
    });
  }, [aiResult, matchAiMasterIds, authors, scheduleAfterModalClose]);

  const handleQuickSaveAiDraft = useCallback(async () => {
    if (!aiResult || !canCreateEdit) return;
    const { matchedCatIds, matchedTagIds } = matchAiMasterIds(aiResult);
    if (matchedCatIds.length === 0 || matchedTagIds.length === 0) {
      Alert.alert('Missing Masters', 'Load into Editor to pick a category and tag first.');
      return;
    }

    setSavingAiDraft(true);
    try {
      await apiClient.post(ADMIN_ENDPOINTS.BLOGS.CREATE, {
        blog_title: aiResult.blog_title,
        blog_title_hindi: null,
        slug: aiResult.slug,
        author_name: authors[0]?.author_id ?? 1,
        category_ids: matchedCatIds,
        tag_ids: matchedTagIds,
        short_description: aiResult.short_description,
        description: aiResult.description,
        description_hindi: null,
        image: '',
        meta_title: aiResult.meta_title,
        meta_keyword: aiResult.meta_keyword,
        meta_description: aiResult.meta_description,
        status: 0,
        feature: 0,
        homepage_status: 0,
      });
      setActiveModal(null);
      setAiResult(null);
      await fetchArticles({ silent: true });
      Alert.alert('Draft Saved', 'AI article saved as Draft.');
    } catch (err) {
      Alert.alert('Save Failed', extractApiError(err, 'Could not save AI draft.'));
    } finally {
      setSavingAiDraft(false);
    }
  }, [aiResult, canCreateEdit, matchAiMasterIds, authors, fetchArticles]);

  const handleModerateComment = useCallback(
    async (commId: number, nextStatus: 0 | 1) => {
      if (!canModerateComments || moderatingCommentId === commId) return;
      setModeratingCommentId(commId);
      try {
        await apiClient.patch(
          ADMIN_ENDPOINTS.BLOGS.COMMENT_STATUS.replace(':id', String(commId)),
          { status: nextStatus }
        );
        await fetchComments({ silent: true });
      } catch (err) {
        Alert.alert('Moderation Failed', extractApiError(err, 'Could not update comment status.'));
      } finally {
        setModeratingCommentId(null);
      }
    },
    [canModerateComments, moderatingCommentId, fetchComments]
  );

  const confirmDeleteComment = useCallback(
    (c: BlogComment) => {
      if (!canModerateComments) return;
      Alert.alert('Delete Comment', `Delete comment by "${c.name}" and its replies?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete(
                ADMIN_ENDPOINTS.BLOGS.COMMENT_DELETE.replace(':id', String(c.blog_comm_id))
              );
              setComments((prev) => prev.filter((item) => item.blog_comm_id !== c.blog_comm_id));
              setTotalComments((prev) => Math.max(0, prev - 1));
            } catch (err) {
              Alert.alert('Delete Failed', extractApiError(err, 'Could not delete comment.'));
            }
          },
        },
      ]);
    },
    [canModerateComments]
  );

  const handleSendAdminReply = useCallback(async () => {
    if (!replyTarget || !canModerateComments) return;
    if (replyText.trim().length < 2) {
      Alert.alert('Validation', 'Please enter a reply message.');
      return;
    }
    setSendingReply(true);
    try {
      await apiClient.post(
        ADMIN_ENDPOINTS.BLOGS.COMMENTS.replace(':id', String(replyTarget.blog_id)),
        {
          name: 'Propira Admin Desk',
          email: 'editorial@propira.com',
          comment: replyText.trim(),
          comment_id: replyTarget.blog_comm_id,
          comment_by: 'admin',
        }
      );
      setActiveModal(null);
      setReplyTarget(null);
      setReplyText('');
      await fetchComments({ silent: true });
    } catch (err) {
      Alert.alert('Reply Failed', extractApiError(err, 'Could not post admin reply.'));
    } finally {
      setSendingReply(false);
    }
  }, [replyTarget, canModerateComments, replyText, fetchComments]);

  const actionSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!selectedBlog) return [];
    const options: ActionSheetOption[] = [];

    if (canCreateEdit) {
      options.push(
        {
          key: 'toggle_publish',
          label: selectedBlog.status === 1 ? 'Unpublish (Move to Draft)' : 'Publish Article',
          subtitle: selectedBlog.status === 1 ? 'Hide from public blog feed' : 'Make live immediately',
          icon: <CheckCircleIcon size={18} color={selectedBlog.status === 1 ? '#B45309' : colors.success} />,
          onPress: () => {
            const target = selectedBlog;
            setActiveModal(null);
            void handleToggleField(target.blog_id, 'status', target.status);
          },
        },
        {
          key: 'toggle_feature',
          label: selectedBlog.feature === 1 ? 'Remove Featured Badge' : 'Mark as Featured',
          subtitle: 'Highlight in top real estate insights',
          icon: <SparklesIcon size={18} color="#7C3AED" />,
          onPress: () => {
            const target = selectedBlog;
            setActiveModal(null);
            void handleToggleField(target.blog_id, 'feature', target.feature);
          },
        },
        {
          key: 'toggle_homepage',
          label:
            selectedBlog.homepage_status === 1 ? 'Remove from Homepage' : 'Pin to Homepage',
          subtitle: 'Control visibility on Propira homepage',
          icon: <EyeIcon size={18} color={colors.textPrimary} />,
          onPress: () => {
            const target = selectedBlog;
            setActiveModal(null);
            void handleToggleField(target.blog_id, 'homepage_status', target.homepage_status);
          },
        },
        {
          key: 'edit',
          label: 'Edit Article',
          subtitle: 'Update title, content, categories, tags & SEO',
          icon: <FileTextIcon size={18} color={colors.primary} />,
          onPress: () => {
            const target = selectedBlog;
            setActiveModal(null);
            scheduleAfterModalClose(() => {
              openEditEditor(target);
            });
          },
        }
      );
    }

    if (canDelete) {
      options.push({
        key: 'delete',
        label: 'Delete Article',
        subtitle: 'Permanently delete article and comments',
        icon: <TrashIcon size={18} color={colors.primary} />,
        destructive: true,
        onPress: () => {
          const target = selectedBlog;
          setActiveModal(null);
          scheduleAfterModalClose(() => {
            confirmDeleteArticle(target);
          });
        },
      });
    }

    return options;
  }, [
    selectedBlog,
    canCreateEdit,
    canDelete,
    handleToggleField,
    scheduleAfterModalClose,
    openEditEditor,
    confirmDeleteArticle,
  ]);

  const renderArticleCard = useCallback(
    ({ item }: { item: BlogItem }) => {
      const imageUri = resolveMediaUrl(item.image);
      const isPublished = item.status === 1;
      const isToggling = togglingBlogId === item.blog_id;

      return (
        <View style={styles.card}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.coverImage} resizeMode="cover" />
          ) : null}

          <View style={styles.cardTopRow}>
            <View style={styles.badgesWrap}>
              <StatusBadge
                label={isPublished ? 'Published' : 'Draft'}
                tone={isPublished ? 'success' : 'warning'}
                size="sm"
              />
              {item.feature === 1 ? (
                <StatusBadge label="Featured" tone="purple" size="sm" showDot={false} />
              ) : null}
              {item.homepage_status === 1 ? (
                <StatusBadge label="Homepage" tone="info" size="sm" showDot={false} />
              ) : null}
            </View>

            <Text style={styles.viewsText}>{item.total_view || 0} views</Text>
          </View>

          <Text style={styles.articleTitle} numberOfLines={2}>
            {item.blog_title}
          </Text>

          {item.short_description ? (
            <Text style={styles.articleExcerpt} numberOfLines={2}>
              {stripHtmlPreview(item.short_description)}
            </Text>
          ) : null}

          {item.category_names && item.category_names.length > 0 ? (
            <View style={styles.tagsRow}>
              {item.category_names.slice(0, 3).map((catName, idx) => (
                <View key={`${catName}-${idx}`} style={styles.catPill}>
                  <Text style={styles.catPillText}>{catName}</Text>
                </View>
              ))}
              <Text style={styles.dateText}>{formatRelativeDate(item.blog_date || item.created_date)}</Text>
            </View>
          ) : (
            <Text style={styles.dateText}>{formatRelativeDate(item.blog_date || item.created_date)}</Text>
          )}

          {canCreateEdit || canDelete ? (
            <View style={styles.cardActions}>
              {canCreateEdit ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={isToggling}
                  onPress={() => void handleToggleField(item.blog_id, 'status', item.status)}
                  style={[
                    styles.actionBtn,
                    isPublished ? styles.draftBtn : styles.publishBtn,
                  ]}
                >
                  {isToggling ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Text
                      style={[
                        styles.actionBtnText,
                        isPublished ? styles.draftBtnText : styles.publishBtnText,
                      ]}
                    >
                      {isPublished ? 'Unpublish' : 'Publish'}
                    </Text>
                  )}
                </TouchableOpacity>
              ) : null}

              {canCreateEdit ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openEditEditor(item)}
                  style={styles.actionBtn}
                >
                  <FileTextIcon size={14} color={colors.primary} />
                  <Text style={styles.actionBtnText}>Edit</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setSelectedBlog(item);
                  setActiveModal('actions');
                }}
                style={styles.moreBtn}
                accessibilityLabel="Article options"
              >
                <LayersIcon size={16} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      );
    },
    [togglingBlogId, canCreateEdit, canDelete, handleToggleField, openEditEditor]
  );

  const renderCommentCard = useCallback(
    ({ item }: { item: BlogComment }) => {
      const isApproved = item.status === 1;
      const isBusy = moderatingCommentId === item.blog_comm_id;

      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.commentAuthorWrap}>
              <Text style={styles.commentAuthor} numberOfLines={1}>
                {item.name}
              </Text>
              {item.comment_by === 'admin' ? (
                <StatusBadge label="Admin" tone="primary" size="sm" showDot={false} />
              ) : null}
            </View>
            <StatusBadge
              label={isApproved ? 'Approved' : 'Pending'}
              tone={isApproved ? 'success' : 'warning'}
              size="sm"
            />
          </View>

          <Text style={styles.commentMeta} numberOfLines={1}>
            {item.email || 'No email'}  •  Article #{item.blog_id}  •{' '}
            {formatRelativeDate(item.created_date)}
          </Text>

          <View style={styles.commentBodyBox}>
            <Text style={styles.commentBody}>{item.comment}</Text>
          </View>

          <View style={styles.cardActions}>
            {!isApproved ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isBusy}
                onPress={() => void handleModerateComment(item.blog_comm_id, 1)}
                style={[styles.actionBtn, styles.publishBtn]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color={colors.success} />
                ) : (
                  <Text style={[styles.actionBtnText, styles.publishBtnText]}>Approve</Text>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isBusy}
                onPress={() => void handleModerateComment(item.blog_comm_id, 0)}
                style={[styles.actionBtn, styles.draftBtn]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color="#B45309" />
                ) : (
                  <Text style={[styles.actionBtnText, styles.draftBtnText]}>Hide</Text>
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                setReplyTarget(item);
                setReplyText('');
                setActiveModal('reply');
              }}
              style={styles.actionBtn}
            >
              <MessageSquareIcon size={14} color={colors.primary} />
              <Text style={styles.actionBtnText}>Reply</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => confirmDeleteComment(item)}
              style={styles.deleteIconBtn}
              accessibilityLabel="Delete comment"
            >
              <TrashIcon size={15} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [moderatingCommentId, handleModerateComment, confirmDeleteComment]
  );

  if (!canAccessModule || allowedTabs.length === 0) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="Blog & Insights"
          subtitle="Access Restricted"
          showBack
          onBack={() => navigation.goBack()}
        />
        <View style={styles.centerWrap}>
          <EmptyState
            icon={<LockIcon size={26} color={colors.primary} />}
            title="Permission Required"
            description="Your role does not have access to Blog & Market Insights."
            actionLabel="Go Back"
            onAction={() => navigation.goBack()}
          />
        </View>
      </View>
    );
  }

  const isCommentsTab = activeTab === 'comments';
  const activeError = isCommentsTab ? commentsError : articlesError;
  const isInitialLoading = isCommentsTab
    ? loadingComments && !hasLoadedCommentsOnceRef.current
    : loadingArticles && !hasLoadedArticlesOnceRef.current;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
      <ScreenHeader
        title="Blog & Insights"
        subtitle={
          isCommentsTab
            ? `${visibleComments.length} moderation items`
            : `${visibleArticles.length} articles • ${stats.published} live`
        }
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={handleRefresh}
            activeOpacity={0.75}
            style={styles.headerRefreshBtn}
            accessibilityLabel="Refresh blogs"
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

      {canCreateEdit && !isCommentsTab ? (
        <View style={styles.creatorBar}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={openCreateEditor}
            style={styles.newArticleBtn}
          >
            <FileTextIcon size={15} color={colors.textWhite} />
            <Text style={styles.newArticleBtnText}>+ New Article</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleOpenAiModal}
            style={styles.aiDraftBtn}
          >
            <SparklesIcon size={15} color={colors.textWhite} />
            <Text style={styles.aiDraftBtnText}>AI Draft</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={
            isCommentsTab
              ? 'Search comments by author or text...'
              : 'Search articles, insights, keywords...'
          }
        />
      </View>

      {isCommentsTab ? (
        <FilterChipBar
          items={commentChips}
          selectedKey={commentFilter}
          onSelect={setCommentFilter}
        />
      ) : (
        <View>
          <FilterChipBar
            items={statusChips}
            selectedKey={statusFilter}
            onSelect={setStatusFilter}
          />
          {categoryChips.length > 1 ? (
            <FilterChipBar
              items={categoryChips}
              selectedKey={categoryFilter}
              onSelect={setCategoryFilter}
              contentContainerStyle={{ paddingTop: 0 }}
            />
          ) : null}
        </View>
      )}

      {activeError ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={17} color={colors.primary} />
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {activeError}
          </Text>
          <TouchableOpacity onPress={handleRefresh} style={styles.retryPill}>
            <Text style={styles.retryPillText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {isInitialLoading ? (
        <View style={styles.centerWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>
            {isCommentsTab ? 'Loading comments queue...' : 'Loading blog articles...'}
          </Text>
        </View>
      ) : isCommentsTab ? (
        <FlatList
          data={visibleComments}
          keyExtractor={(item) => String(item.blog_comm_id)}
          renderItem={renderCommentCard}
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
              icon={<MessageSquareIcon size={26} color={colors.primary} />}
              title="No Comments in Queue"
              description="No blog comments match this moderation filter."
            />
          }
        />
      ) : (
        <FlatList
          data={visibleArticles}
          keyExtractor={(item) => String(item.blog_id)}
          renderItem={renderArticleCard}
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
                label="Total"
                value={stats.total}
                accentColor={colors.primary}
                style={styles.kpiCard}
              />
              <StatCard
                label="Published"
                value={stats.published}
                accentColor={colors.success}
                style={styles.kpiCard}
              />
              <StatCard
                label="Drafts"
                value={stats.drafts}
                accentColor={colors.gold}
                style={styles.kpiCard}
              />
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon={<FileTextIcon size={26} color={colors.primary} />}
              title={activeTab === 'insights' ? 'No Market Insights' : 'No Articles Found'}
              description={
                debouncedSearch || statusFilter !== 'all' || categoryFilter !== 'all'
                  ? 'No articles match your current search or filters.'
                  : 'Create a new article or generate an AI draft to get started.'
              }
              actionLabel={canCreateEdit ? 'Create with AI' : undefined}
              onAction={canCreateEdit ? handleOpenAiModal : undefined}
            />
          }
        />
      )}

      {/* Article Actions Sheet */}
      <ActionSheetModal
        visible={activeModal === 'actions'}
        onClose={() => setActiveModal(null)}
        title={selectedBlog?.blog_title || 'Article Actions'}
        subtitle={selectedBlog ? `Slug: /${selectedBlog.slug}` : undefined}
        options={actionSheetOptions}
      />

      {/* Create / Edit Article Modal */}
      <ActionSheetModal
        visible={activeModal === 'editor'}
        onClose={() => setActiveModal(null)}
        title={editingBlogId ? 'Edit Blog Article' : 'New Blog Article'}
        subtitle="Publish articles, market insights & SEO metadata"
      >
        <View style={styles.formWrap}>
          {canCreateEdit && !editingBlogId ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setActiveModal(null);
                scheduleAfterModalClose(() => handleOpenAiModal());
              }}
              style={styles.inlineAiBanner}
            >
              <SparklesIcon size={16} color="#7C3AED" />
              <Text style={styles.inlineAiBannerText}>
                Need a quick start? Generate draft with AI Agent
              </Text>
            </TouchableOpacity>
          ) : null}

          <Text style={styles.fieldLabel}>Article Title *</Text>
          <TextInput
            value={formTitle}
            onChangeText={handleTitleInput}
            placeholder="e.g. Alwar Industrial Corridor Real Estate Outlook 2027"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>URL Slug</Text>
          <TextInput
            value={formSlug}
            onChangeText={(val) => {
              setAutoSlug(false);
              setFormSlug(val);
            }}
            placeholder="alwar-real-estate-outlook-2027"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
          />

          {authors.length > 0 ? (
            <>
              <Text style={styles.fieldLabel}>Author</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipSelectRow}
              >
                {authors.map((a) => {
                  const selected = formAuthorId === a.author_id;
                  return (
                    <TouchableOpacity
                      key={a.author_id}
                      onPress={() => setFormAuthorId(a.author_id)}
                      style={[styles.selectChip, selected && styles.selectChipActive]}
                    >
                      <Text style={[styles.selectChipText, selected && styles.selectChipTextActive]}>
                        {a.author_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Categories * (Select one or more)</Text>
          <View style={styles.wrapChips}>
            {categories.map((c) => {
              const selected = formCategoryIds.includes(c.blog_category_id);
              return (
                <TouchableOpacity
                  key={c.blog_category_id}
                  onPress={() => toggleFormCategory(c.blog_category_id)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text style={[styles.selectChipText, selected && styles.selectChipTextActive]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Tags * (Select one or more)</Text>
          <View style={styles.wrapChips}>
            {tags.map((t) => {
              const selected = formTagIds.includes(t.blog_tag_id);
              return (
                <TouchableOpacity
                  key={t.blog_tag_id}
                  onPress={() => toggleFormTag(t.blog_tag_id)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text style={[styles.selectChipText, selected && styles.selectChipTextActive]}>
                    {t.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Short Excerpt *</Text>
          <TextInput
            value={formShortDesc}
            onChangeText={setFormShortDesc}
            placeholder="Concise summary shown in blog cards..."
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textAreaSm]}
          />

          <Text style={styles.fieldLabel}>Full Article Body *</Text>
          <TextInput
            value={formDescription}
            onChangeText={setFormDescription}
            placeholder="Write article content or HTML..."
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textAreaLg]}
          />

          <Text style={styles.fieldLabel}>Featured Image URL (Optional)</Text>
          <TextInput
            value={formImage}
            onChangeText={setFormImage}
            placeholder="/uploads/blogs/... or https://..."
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>SEO Meta Title (Optional)</Text>
          <TextInput
            value={formMetaTitle}
            onChangeText={setFormMetaTitle}
            placeholder="Defaults to article title"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>SEO Meta Keywords (Optional)</Text>
          <TextInput
            value={formMetaKeyword}
            onChangeText={setFormMetaKeyword}
            placeholder="real estate, alwar, ncr investment"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>SEO Meta Description (Optional)</Text>
          <TextInput
            value={formMetaDescription}
            onChangeText={setFormMetaDescription}
            placeholder="Defaults to short excerpt"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textAreaSm]}
          />

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.switchTitle}>Publish Immediately</Text>
              <Text style={styles.switchSubtitle}>Off saves as Draft</Text>
            </View>
            <Switch
              value={formStatus === 1}
              onValueChange={(v) => setFormStatus(v ? 1 : 0)}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={formStatus === 1 ? colors.success : '#F8FAFC'}
            />
          </View>

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.switchTitle}>Featured Article</Text>
              <Text style={styles.switchSubtitle}>Highlight in Market Insights</Text>
            </View>
            <Switch
              value={formFeature === 1}
              onValueChange={(v) => setFormFeature(v ? 1 : 0)}
              trackColor={{ false: '#CBD5E1', true: '#DDD6FE' }}
              thumbColor={formFeature === 1 ? colors.review : '#F8FAFC'}
            />
          </View>

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.switchTitle}>Show on Homepage</Text>
              <Text style={styles.switchSubtitle}>Pin to Propira homepage feed</Text>
            </View>
            <Switch
              value={formHomepage === 1}
              onValueChange={(v) => setFormHomepage(v ? 1 : 0)}
              trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
              thumbColor={formHomepage === 1 ? colors.primary : '#F8FAFC'}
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
              disabled={savingArticle}
              onPress={() => void handleSaveArticle()}
              style={[styles.submitBtn, savingArticle && styles.submitBtnDisabled]}
            >
              {savingArticle ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {editingBlogId ? 'Update Article' : formStatus === 1 ? 'Publish Article' : 'Save Draft'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* AI Blog Generator Modal */}
      <ActionSheetModal
        visible={activeModal === 'ai_draft'}
        onClose={() => setActiveModal(null)}
        title="AI Blog Draft Generator"
        subtitle="Generate SEO-ready real estate articles with Propira AI"
      >
        <View style={styles.formWrap}>
          <Text style={styles.fieldLabel}>Article Topic / Keyword *</Text>
          <TextInput
            value={aiTopic}
            onChangeText={setAiTopic}
            placeholder="e.g. Neemrana & Bhiwadi residential growth 2027"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textAreaSm]}
          />

          <Text style={styles.fieldLabel}>Editorial Tone</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipSelectRow}
          >
            {AI_TONE_OPTIONS.map((tone) => {
              const selected = aiTone === tone;
              return (
                <TouchableOpacity
                  key={tone}
                  onPress={() => setAiTone(tone)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text style={[styles.selectChipText, selected && styles.selectChipTextActive]}>
                    {tone}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.fieldLabel}>Target Audience</Text>
          <TextInput
            value={aiAudience}
            onChangeText={setAiAudience}
            placeholder="Property Buyers, Investors & NRI Clients"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Custom Instructions (Optional)</Text>
          <TextInput
            value={aiInstructions}
            onChangeText={setAiInstructions}
            placeholder="Include RERA compliance tips, price trends..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={generatingAi}
            onPress={() => void handleRunAiGenerate()}
            style={[styles.aiRunBtn, generatingAi && styles.submitBtnDisabled]}
          >
            {generatingAi ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <>
                <SparklesIcon size={16} color={colors.textWhite} />
                <Text style={styles.submitBtnText}>
                  {aiResult ? 'Regenerate AI Draft' : 'Generate AI Draft'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {aiResult ? (
            <View style={styles.aiPreviewBox}>
              <Text style={styles.aiPreviewLabel}>GENERATED PREVIEW</Text>
              <Text style={styles.aiPreviewTitle}>{aiResult.blog_title}</Text>
              <Text style={styles.aiPreviewExcerpt}>{aiResult.short_description}</Text>
              <Text style={styles.aiPreviewMeta}>
                Category: {aiResult.suggested_category || 'Market Insights'}
                {aiResult.model_used ? ` • ${aiResult.model_used}` : ''}
              </Text>

              <View style={styles.formButtons}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={savingAiDraft}
                  onPress={() => void handleQuickSaveAiDraft()}
                  style={styles.cancelBtn}
                >
                  {savingAiDraft ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Text style={styles.cancelBtnText}>Save as Draft</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleApplyAiToEditor}
                  style={styles.submitBtn}
                >
                  <Text style={styles.submitBtnText}>Open in Editor</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </ActionSheetModal>

      {/* Admin Comment Reply Modal */}
      <ActionSheetModal
        visible={activeModal === 'reply'}
        onClose={() => setActiveModal(null)}
        title="Reply as Propira Admin"
        subtitle={replyTarget ? `Replying to ${replyTarget.name}` : undefined}
      >
        <View style={styles.formWrap}>
          {replyTarget ? (
            <View style={styles.commentBodyBox}>
              <Text style={styles.commentBody}>{replyTarget.comment}</Text>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Official Reply *</Text>
          <TextInput
            value={replyText}
            onChangeText={setReplyText}
            placeholder="Write an official Propira response..."
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textAreaSm]}
          />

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
              disabled={sendingReply}
              onPress={() => void handleSendAdminReply()}
              style={[styles.submitBtn, sendingReply && styles.submitBtnDisabled]}
            >
              {sendingReply ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.submitBtnText}>Post Reply</Text>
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
    paddingHorizontal: 6,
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
  creatorBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  newArticleBtn: {
    flex: 1.3,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  newArticleBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
  aiDraftBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  aiDraftBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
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
    minHeight: 84,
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
  coverImage: {
    width: '100%',
    height: 148,
    borderRadius: 12,
    backgroundColor: colors.borderLight,
    marginBottom: 2,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgesWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  viewsText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  articleTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    lineHeight: 22,
  },
  articleExcerpt: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  catPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  catPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  dateText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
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
  publishBtn: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },
  draftBtn: {
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  publishBtnText: {
    color: '#15803D',
  },
  draftBtnText: {
    color: '#B45309',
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
  deleteIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentAuthorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  commentAuthor: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  commentMeta: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  commentBodyBox: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  commentBody: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 19,
  },
  formWrap: {
    gap: 10,
    paddingBottom: 6,
  },
  inlineAiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  inlineAiBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#6D28D9',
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
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textAreaSm: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  textAreaLg: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  chipSelectRow: {
    gap: 8,
    paddingVertical: 2,
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
    marginTop: 6,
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
    flex: 1.3,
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
  aiRunBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  aiPreviewBox: {
    marginTop: 6,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 8,
  },
  aiPreviewLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.5,
  },
  aiPreviewTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  aiPreviewExcerpt: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  aiPreviewMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6D28D9',
  },
});

export default BlogsScreen;
