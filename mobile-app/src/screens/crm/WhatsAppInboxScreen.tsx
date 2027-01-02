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
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { canAccessNavItem } from '../../utils/permissions';
import {
  buildTelUrl,
  sanitizePhone,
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
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  AlertCircleIcon,
} from '../../components/CrmIcons';
import {
  CheckCircleIcon,
  ClockIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  ArrowRightIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

interface InboxSummary {
  total_chats: number;
  needs_reply_chats: number;
  total_messages: number;
  sent: number;
  delivered: number;
  read: number;
  pending_queued: number;
  failed: number;
  received: number;
  shadow: number;
}

interface ConversationItem {
  mobile: string;
  lead_id: string | null;
  contact_name: string | null;
  lead_stage: string | null;
  lead_city: string | null;
  last_message: string;
  last_direction: 'INBOUND' | 'OUTBOUND';
  last_status: string;
  last_message_type: string;
  last_message_at: string | null;
  last_inbound_at: string | null;
  total_messages: number;
  inbound_count: number;
  outbound_count: number;
  pending_count: number;
  failed_count: number;
  is_opted_in: boolean;
  within_24h_window: boolean;
  needs_reply: boolean;
}

interface ThreadMessage {
  id: string;
  wamid: string | null;
  direction: 'INBOUND' | 'OUTBOUND';
  mobile: string;
  lead_id: string | null;
  message_type: string;
  template_name: string | null;
  body_preview: string;
  status: string;
  error_code: string | null;
  error_message: string | null;
  sent_by: string;
  created_at: string | null;
}

interface ThreadData {
  mobile: string;
  contact_name: string | null;
  lead_id: string | null;
  lead_stage: string | null;
  lead_city: string | null;
  is_opted_in: boolean;
  opt_out_reason: string | null;
  within_24h_window: boolean;
  last_inbound_at: string | null;
  messages: ThreadMessage[];
}

interface CloudStatus {
  configured?: boolean;
  api_version?: string;
}

type InboxFilterKey =
  | 'all'
  | 'needs_reply'
  | 'pending'
  | 'failed'
  | 'within_24h'
  | 'opted_out';

type ComposeMode = 'text' | 'template' | 'media';

const DEFAULT_SUMMARY: InboxSummary = {
  total_chats: 0,
  needs_reply_chats: 0,
  total_messages: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  pending_queued: 0,
  failed: 0,
  received: 0,
  shadow: 0,
};

const PRESET_TEMPLATES = [
  { name: 'lead_welcome_v1', label: 'Lead Welcome', lang: 'en' },
  { name: 'property_alert_v1', label: 'Property Alert', lang: 'en' },
  { name: 'site_visit_reminder_v1', label: 'Site Visit Reminder', lang: 'en' },
  { name: 'visit_scheduled_v1', label: 'Site Visit Confirmed', lang: 'en' },
  { name: 'followup_nurturing_v1', label: 'Follow-Up Nurturing', lang: 'en' },
  { name: 'seller_listing_live_v1', label: 'Seller Listing Live', lang: 'en' },
  { name: 'hello_world', label: 'Meta Test (hello_world)', lang: 'en_US' },
] as const;

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function getInitials(name?: string | null, mobile?: string | null): string {
  const source = (name || '').trim();
  if (source.length > 0) {
    const parts = source.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const digits = sanitizePhone(mobile);
  return digits.slice(-2) || 'WA';
}

function formatMessageTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getDeliveryLabel(status?: string | null): { text: string; color: string } {
  const st = (status || '').toLowerCase();
  if (st === 'read') return { text: '✓✓ Read', color: '#0284C7' };
  if (st === 'delivered') return { text: '✓✓ Delivered', color: colors.textSecondary };
  if (st === 'sent') return { text: '✓ Sent', color: colors.textSecondary };
  if (st === 'queued') return { text: '◷ Queued', color: '#B45309' };
  if (st === 'failed') return { text: '✕ Failed', color: '#B91C1C' };
  if (st === 'shadow') return { text: '✦ Shadow', color: '#7C3AED' };
  return { text: st || '', color: colors.textMuted };
}

export const WhatsAppInboxScreen: React.FC<any> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const canAccess = canAccessNavItem(user, 'WHATSAPP_INBOX');

  const initialMobileParam: string | undefined = route?.params?.mobile;

  // Inbox state
  const [cloudStatus, setCloudStatus] = useState<CloudStatus | null>(null);
  const [summary, setSummary] = useState<InboxSummary>(DEFAULT_SUMMARY);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [filterBy, setFilterBy] = useState<InboxFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [refreshingList, setRefreshingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Thread state
  const [selectedMobile, setSelectedMobile] = useState<string | null>(
    initialMobileParam || null
  );
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  // Composer state
  const [composeMode, setComposeMode] = useState<ComposeMode>('text');
  const [textInput, setTextInput] = useState('');
  const [templateName, setTemplateName] = useState<string>('lead_welcome_v1');
  const [templateLang, setTemplateLang] = useState<string>('en');
  const [templateParams, setTemplateParams] = useState('');
  const [mediaType, setMediaType] = useState<'document' | 'image' | 'video'>('document');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [togglingConsent, setTogglingConsent] = useState(false);

  // Toast / Banner
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatMobile, setNewChatMobile] = useState('');
  const [newChatMode, setNewChatMode] = useState<'text' | 'template'>('text');
  const [newChatText, setNewChatText] = useState('');
  const [newChatTemplate, setNewChatTemplate] = useState('lead_welcome_v1');
  const [threadActionsOpen, setThreadActionsOpen] = useState(false);

  const listReqIdRef = useRef(0);
  const threadReqIdRef = useRef(0);
  const threadListRef = useRef<FlatList<ThreadMessage> | null>(null);
  const deferredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deferredTimerRef.current) {
        clearTimeout(deferredTimerRef.current);
      }
    };
  }, []);

  // Sync route param changes (e.g. navigating from LeadDetail with a specific mobile)
  useEffect(() => {
    if (route?.params?.mobile) {
      setSelectedMobile(String(route.params.mobile));
    }
  }, [route?.params?.mobile]);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 320);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchCloudStatus = useCallback(async () => {
    if (!canAccess) return;
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.WHATSAPP.STATUS);
      if (res.data && typeof res.data === 'object') {
        setCloudStatus(res.data as CloudStatus);
      }
    } catch {
      // Non-critical status badge
    }
  }, [canAccess]);

  const fetchConversations = useCallback(
    async (opts?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!canAccess) {
        setLoadingList(false);
        return;
      }

      const reqId = ++listReqIdRef.current;
      if (opts?.isRefresh) {
        setRefreshingList(true);
      } else if (!opts?.silent) {
        setLoadingList(true);
      }
      if (!opts?.silent) setListError(null);

      try {
        const params: Record<string, string | number> = {
          filter: filterBy,
          limit: 150,
        };
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }
        const res = await apiClient.get(ADMIN_ENDPOINTS.WHATSAPP.CONVERSATIONS, { params });
        if (reqId !== listReqIdRef.current) return;

        const list = safeList<ConversationItem>(res.data, ['conversations', 'items', 'data']);
        setConversations(list);
        if (res.data?.summary && typeof res.data.summary === 'object') {
          setSummary({ ...DEFAULT_SUMMARY, ...res.data.summary });
        }
      } catch (err: any) {
        if (reqId !== listReqIdRef.current) return;
        if (!opts?.silent) {
          const detail =
            err?.response?.data?.detail ||
            err?.message ||
            'Unable to load WhatsApp conversations.';
          setListError(String(detail));
        }
      } finally {
        if (reqId === listReqIdRef.current) {
          setLoadingList(false);
          setRefreshingList(false);
        }
      }
    },
    [canAccess, filterBy, debouncedSearch]
  );

  const fetchThread = useCallback(
    async (mobile: string, silent = false) => {
      if (!canAccess || !mobile) return;
      const reqId = ++threadReqIdRef.current;
      if (!silent) {
        setLoadingThread(true);
        setThreadError(null);
      }

      try {
        const endpoint = ADMIN_ENDPOINTS.WHATSAPP.CONVERSATION_MESSAGES.replace(
          ':mobile',
          encodeURIComponent(mobile)
        );
        const res = await apiClient.get(endpoint);
        if (reqId !== threadReqIdRef.current) return;

        const data = res.data as ThreadData;
        const normalized: ThreadData = {
          mobile: data?.mobile || mobile,
          contact_name: data?.contact_name ?? null,
          lead_id: data?.lead_id ?? null,
          lead_stage: data?.lead_stage ?? null,
          lead_city: data?.lead_city ?? null,
          is_opted_in: data?.is_opted_in !== false,
          opt_out_reason: data?.opt_out_reason ?? null,
          within_24h_window: Boolean(data?.within_24h_window),
          last_inbound_at: data?.last_inbound_at ?? null,
          messages: safeList<ThreadMessage>(data, ['messages', 'items', 'data']),
        };
        setThread(normalized);
      } catch (err: any) {
        if (reqId !== threadReqIdRef.current) return;
        if (!silent) {
          const detail =
            err?.response?.data?.detail ||
            err?.message ||
            'Unable to load conversation thread.';
          setThreadError(String(detail));
        }
      } finally {
        if (reqId === threadReqIdRef.current) {
          setLoadingThread(false);
        }
      }
    },
    [canAccess]
  );

  useEffect(() => {
    fetchCloudStatus();
  }, [fetchCloudStatus]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (selectedMobile) {
      fetchThread(selectedMobile, false);
    } else {
      setThread(null);
      setThreadError(null);
    }
  }, [selectedMobile, fetchThread]);

  // Stable refs for focus polling without infinite re-triggers
  const fetchConversationsRef = useRef(fetchConversations);
  fetchConversationsRef.current = fetchConversations;
  const fetchThreadRef = useRef(fetchThread);
  fetchThreadRef.current = fetchThread;
  const selectedMobileRef = useRef(selectedMobile);
  selectedMobileRef.current = selectedMobile;

  useFocusEffect(
    useCallback(() => {
      const interval = setInterval(() => {
        fetchConversationsRef.current({ silent: true });
        if (selectedMobileRef.current) {
          fetchThreadRef.current(selectedMobileRef.current, true);
        }
      }, 15000);
      return () => clearInterval(interval);
    }, [])
  );

  const filterChips = useMemo<FilterChipItem<InboxFilterKey>[]>(
    () => [
      { key: 'all', label: 'All', count: summary.total_chats },
      { key: 'needs_reply', label: 'Needs Reply', count: summary.needs_reply_chats },
      { key: 'pending', label: 'Pending', count: summary.pending_queued },
      { key: 'failed', label: 'Failed', count: summary.failed },
      { key: 'within_24h', label: '24h Window' },
      { key: 'opted_out', label: 'Opted Out' },
    ],
    [summary]
  );

  const handleSendMessage = useCallback(async () => {
    if (!selectedMobile || sending) return;

    const payload: Record<string, any> = {
      mobile: selectedMobile,
      mode: composeMode,
      lead_id: thread?.lead_id || undefined,
    };

    if (composeMode === 'text') {
      if (!textInput.trim()) return;
      payload.text = textInput.trim();
    } else if (composeMode === 'template') {
      if (!templateName.trim()) {
        Alert.alert('Template Required', 'Select or enter a WhatsApp template name.');
        return;
      }
      payload.template_name = templateName.trim();
      payload.language_code = templateLang || 'en';
      if (templateParams.trim()) {
        payload.template_params = templateParams
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
      }
    } else if (composeMode === 'media') {
      if (!mediaUrl.trim()) {
        Alert.alert('Media URL Required', 'Enter a valid public media URL.');
        return;
      }
      payload.media_type = mediaType;
      payload.media_url = mediaUrl.trim();
      payload.caption = mediaCaption.trim() || undefined;
    }

    setSending(true);
    setBanner(null);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.WHATSAPP.SEND, payload);
      const data = res.data || {};
      if (data.success === false) {
        throw new Error(data.error || data.detail || 'WhatsApp dispatch failed');
      }

      setTextInput('');
      setMediaUrl('');
      setMediaCaption('');
      setTemplateParams('');
      setBanner({
        type: 'success',
        text: `${data.mock ? '[MOCK] ' : ''}Message sent successfully.`,
      });
      await Promise.all([
        fetchThread(selectedMobile, true),
        fetchConversations({ silent: true }),
      ]);
      setTimeout(() => {
        threadListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (err: any) {
      const detail =
        err?.response?.data?.error ||
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to send WhatsApp message.';
      setBanner({ type: 'error', text: String(detail) });
    } finally {
      setSending(false);
    }
  }, [
    selectedMobile,
    sending,
    composeMode,
    thread?.lead_id,
    textInput,
    templateName,
    templateLang,
    templateParams,
    mediaType,
    mediaUrl,
    mediaCaption,
    fetchThread,
    fetchConversations,
  ]);

  const handleStartNewChat = useCallback(async () => {
    const cleaned = sanitizePhone(newChatMobile);
    if (cleaned.length < 10) {
      Alert.alert('Invalid Mobile', 'Enter a valid 10-digit or international mobile number.');
      return;
    }

    setSending(true);
    setBanner(null);
    try {
      const payload: Record<string, any> = {
        mobile: newChatMobile.trim(),
        mode: newChatMode,
      };
      if (newChatMode === 'text') {
        payload.text =
          newChatText.trim() ||
          'Namaste! Propira Real Estate se aapki kya help kar sakte hain?';
      } else {
        payload.template_name = newChatTemplate.trim() || 'lead_welcome_v1';
        payload.language_code = newChatTemplate === 'hello_world' ? 'en_US' : 'en';
      }

      const res = await apiClient.post(ADMIN_ENDPOINTS.WHATSAPP.SEND, payload);
      const data = res.data || {};
      if (data.success === false) {
        throw new Error(data.error || data.detail || 'Failed to start chat');
      }

      const targetMobile = cleaned.length === 10 ? `91${cleaned}` : cleaned;
      setNewChatOpen(false);
      setNewChatMobile('');
      setNewChatText('');
      setSelectedMobile(targetMobile);
      setBanner({
        type: 'success',
        text: `${data.mock ? '[MOCK] ' : ''}New WhatsApp message sent!`,
      });
      await fetchConversations({ silent: true });
      await fetchThread(targetMobile, true);
    } catch (err: any) {
      const detail =
        err?.response?.data?.error ||
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to start new chat.';
      Alert.alert('Send Failed', String(detail));
    } finally {
      setSending(false);
    }
  }, [
    newChatMobile,
    newChatMode,
    newChatText,
    newChatTemplate,
    fetchConversations,
    fetchThread,
  ]);

  const handleRetryMessage = useCallback(
    async (msgId: string) => {
      setRetryingId(msgId);
      setBanner(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.WHATSAPP.RETRY.replace(':id', String(msgId));
        const res = await apiClient.post(endpoint);
        const data = res.data || {};
        if (data.success === false) {
          throw new Error(data.error || data.detail || 'Retry failed');
        }
        setBanner({ type: 'success', text: 'Message re-dispatched successfully.' });
        if (selectedMobile) {
          await fetchThread(selectedMobile, true);
        }
        await fetchConversations({ silent: true });
      } catch (err: any) {
        const detail =
          err?.response?.data?.error ||
          err?.response?.data?.detail ||
          err?.message ||
          'Message retry failed.';
        setBanner({ type: 'error', text: String(detail) });
      } finally {
        setRetryingId(null);
      }
    },
    [selectedMobile, fetchThread, fetchConversations]
  );

  const handleToggleConsent = useCallback(async () => {
    if (!thread || togglingConsent) return;
    const isCurrentlyOptedIn = thread.is_opted_in;
    const endpoint = isCurrentlyOptedIn
      ? ADMIN_ENDPOINTS.AI_CONSENT.OPT_OUT
      : ADMIN_ENDPOINTS.AI_CONSENT.OPT_IN;

    setTogglingConsent(true);
    setBanner(null);
    try {
      await apiClient.post(endpoint, {
        mobile: thread.mobile,
        channel: 'WHATSAPP',
        reason: isCurrentlyOptedIn
          ? 'Admin manual opt-out from Mobile Inbox'
          : 'Admin manual re-opt-in from Mobile Inbox',
      });
      await Promise.all([
        fetchThread(thread.mobile, true),
        fetchConversations({ silent: true }),
      ]);
      setBanner({
        type: 'success',
        text: isCurrentlyOptedIn
          ? 'Contact opted out of WhatsApp.'
          : 'Contact opted back in to WhatsApp.',
      });
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Could not update WhatsApp consent.';
      setBanner({ type: 'error', text: String(detail) });
    } finally {
      setTogglingConsent(false);
    }
  }, [thread, togglingConsent, fetchThread, fetchConversations]);

  const handleDialContact = useCallback((mobile?: string | null) => {
    if (!isDialablePhone(mobile)) {
      Alert.alert(
        'Phone Unavailable',
        'Contact phone number is missing or masked and cannot be dialed.'
      );
      return;
    }
    const url = buildTelUrl(mobile);
    if (!url) return;
    Linking.openURL(url).catch(() => {
      Alert.alert('Dialer Error', 'Could not open the phone dialer.');
    });
  }, []);

  const renderConversationRow = useCallback(
    ({ item }: { item: ConversationItem }) => {
      const initials = getInitials(item.contact_name, item.mobile);
      const delivery = getDeliveryLabel(item.last_status);

      return (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            setBanner(null);
            setSelectedMobile(item.mobile);
          }}
          style={[
            styles.convCard,
            item.needs_reply && styles.convCardNeedsReply,
          ]}
        >
          <View style={styles.avatarWrap}>
            <View
              style={[
                styles.avatarCircle,
                item.needs_reply && styles.avatarCircleUrgent,
              ]}
            >
              <Text
                style={[
                  styles.avatarText,
                  item.needs_reply && styles.avatarTextUrgent,
                ]}
              >
                {initials}
              </Text>
            </View>
            {item.within_24h_window ? <View style={styles.onlineDot} /> : null}
          </View>

          <View style={styles.convBody}>
            <View style={styles.convTopRow}>
              <Text style={styles.convName} numberOfLines={1}>
                {item.contact_name || item.mobile}
              </Text>
              <Text style={styles.convTime}>
                {formatRelativeDate(item.last_message_at)}
              </Text>
            </View>

            <View style={styles.convMetaRow}>
              <Text style={styles.convMobile} numberOfLines={1}>
                {item.mobile}
                {item.lead_id ? ` • ${item.lead_id}` : ''}
                {item.lead_city ? ` • ${item.lead_city}` : ''}
              </Text>
            </View>

            <View style={styles.convPreviewRow}>
              <Text style={styles.convPreview} numberOfLines={1}>
                {item.last_direction === 'OUTBOUND' ? 'You: ' : ''}
                {item.last_message || '(No message preview)'}
              </Text>
              {item.last_direction === 'OUTBOUND' && delivery.text ? (
                <Text style={[styles.deliveryMini, { color: delivery.color }]}>
                  {delivery.text.split(' ')[0]}
                </Text>
              ) : null}
            </View>

            <View style={styles.badgeStrip}>
              {item.needs_reply ? (
                <StatusBadge label="Needs Reply" tone="primary" size="sm" />
              ) : null}
              {item.failed_count > 0 ? (
                <StatusBadge
                  label={`${item.failed_count} Failed`}
                  tone="danger"
                  size="sm"
                />
              ) : null}
              {item.pending_count > 0 ? (
                <StatusBadge
                  label={`${item.pending_count} Pending`}
                  tone="warning"
                  size="sm"
                />
              ) : null}
              {!item.is_opted_in ? (
                <StatusBadge label="Opted Out" tone="neutral" size="sm" />
              ) : null}
              {item.within_24h_window ? (
                <StatusBadge label="24h Active" tone="success" size="sm" showDot={false} />
              ) : null}
            </View>
          </View>
        </TouchableOpacity>
      );
    },
    []
  );

  const renderMessageBubble = useCallback(
    ({ item }: { item: ThreadMessage }) => {
      const isOutbound = item.direction === 'OUTBOUND';
      const isFailed = (item.status || '').toLowerCase() === 'failed';
      const isRetrying = retryingId === String(item.id);
      const delivery = getDeliveryLabel(item.status);

      return (
        <View
          style={[
            styles.msgRow,
            isOutbound ? styles.msgRowOutbound : styles.msgRowInbound,
          ]}
        >
          <View
            style={[
              styles.msgBubble,
              isOutbound ? styles.bubbleOutbound : styles.bubbleInbound,
              isFailed && styles.bubbleFailed,
            ]}
          >
            {item.template_name ? (
              <View style={styles.templateTag}>
                <SparklesIcon size={11} color="#6D28D9" />
                <Text style={styles.templateTagText} numberOfLines={1}>
                  {item.template_name}
                </Text>
              </View>
            ) : null}

            <Text style={styles.msgText}>
              {item.body_preview || `[${item.message_type || 'message'}]`}
            </Text>

            {isFailed && (item.error_message || item.error_code) ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorBoxText}>
                  {item.error_message || `Error code: ${item.error_code}`}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={isRetrying}
                  onPress={() => handleRetryMessage(item.id)}
                  style={styles.retryBtn}
                >
                  {isRetrying ? (
                    <ActivityIndicator size="small" color={colors.textWhite} />
                  ) : (
                    <>
                      <RotateCcwIcon size={12} color={colors.textWhite} />
                      <Text style={styles.retryBtnText}>Retry</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ) : isFailed ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isRetrying}
                onPress={() => handleRetryMessage(item.id)}
                style={[styles.retryBtn, { marginTop: 6 }]}
              >
                {isRetrying ? (
                  <ActivityIndicator size="small" color={colors.textWhite} />
                ) : (
                  <>
                    <RotateCcwIcon size={12} color={colors.textWhite} />
                    <Text style={styles.retryBtnText}>Retry Message</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}

            <View style={styles.msgFooter}>
              {isOutbound && item.sent_by ? (
                <Text style={styles.msgMetaText} numberOfLines={1}>
                  {item.sent_by}
                </Text>
              ) : null}
              <Text style={styles.msgMetaText}>
                {formatMessageTime(item.created_at) || formatRelativeDate(item.created_at)}
              </Text>
              {isOutbound && delivery.text ? (
                <Text style={[styles.msgDeliveryText, { color: delivery.color }]}>
                  {delivery.text}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      );
    },
    [retryingId, handleRetryMessage]
  );

  if (!canAccess) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />
        <ScreenHeader
          title="WhatsApp Inbox"
          subtitle="Team Messaging"
          showBack
          onBack={() => navigation?.goBack?.()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to access the WhatsApp Team Inbox."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Go Back"
          onAction={() => navigation?.goBack?.()}
        />
      </View>
    );
  }

  /* ===================== NATIVE CHAT THREAD VIEW ===================== */
  if (selectedMobile) {
    const canDial = isDialablePhone(thread?.mobile || selectedMobile);
    const optedIn = thread ? thread.is_opted_in : true;

    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

        <ScreenHeader
          title={thread?.contact_name || selectedMobile}
          subtitle={`${selectedMobile}${thread?.lead_id ? ` • ${thread.lead_id}` : ''}`}
          showBack
          onBack={() => {
            setSelectedMobile(null);
            setBanner(null);
          }}
          rightAction={
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setThreadActionsOpen(true)}
              style={styles.threadActionTrigger}
              accessibilityRole="button"
              accessibilityLabel="Conversation options"
            >
              <Text style={styles.threadActionTriggerText}>Options</Text>
            </TouchableOpacity>
          }
        />

        {/* Thread Context & Consent Bar */}
        <View style={styles.threadStatusBar}>
          <View style={styles.threadStatusLeft}>
            <StatusBadge
              label={thread?.within_24h_window ? '24h Window Open' : 'Template Required'}
              tone={thread?.within_24h_window ? 'success' : 'warning'}
              size="sm"
            />
            {thread?.lead_stage ? (
              <StatusBadge label={thread.lead_stage} tone="info" size="sm" showDot={false} />
            ) : null}
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={togglingConsent || !thread}
            onPress={handleToggleConsent}
            style={[
              styles.consentPill,
              optedIn ? styles.consentPillOptedIn : styles.consentPillOptedOut,
            ]}
          >
            {togglingConsent ? (
              <ActivityIndicator
                size="small"
                color={optedIn ? '#15803D' : '#B91C1C'}
              />
            ) : (
              <>
                <ShieldCheckIcon
                  size={13}
                  color={optedIn ? '#15803D' : '#B91C1C'}
                />
                <Text
                  style={[
                    styles.consentPillText,
                    { color: optedIn ? '#15803D' : '#B91C1C' },
                  ]}
                >
                  {optedIn ? 'Opted In' : 'Opted Out'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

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
                banner.type === 'success'
                  ? styles.bannerTextSuccess
                  : styles.bannerTextError,
              ]}
            >
              {banner.text}
            </Text>
          </TouchableOpacity>
        ) : null}

        <KeyboardAvoidingView
          style={styles.threadFlex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
        >
          {loadingThread && !thread ? (
            <View style={styles.loaderWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loaderText}>Loading conversation...</Text>
            </View>
          ) : threadError && !thread ? (
            <EmptyState
              title="Could Not Load Chat"
              description={threadError}
              icon={<AlertCircleIcon size={28} color={colors.primary} />}
              actionLabel="Retry"
              onAction={() => fetchThread(selectedMobile, false)}
            />
          ) : (
            <FlatList
              ref={threadListRef}
              data={thread?.messages || []}
              keyExtractor={(item, idx) => String(item.id || item.wamid || idx)}
              renderItem={renderMessageBubble}
              contentContainerStyle={styles.messagesListContent}
              onContentSizeChange={() => {
                threadListRef.current?.scrollToEnd({ animated: false });
              }}
              refreshControl={
                <RefreshControl
                  refreshing={loadingThread}
                  onRefresh={() => fetchThread(selectedMobile, false)}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
              ListEmptyComponent={
                <EmptyState
                  title="No Messages Yet"
                  description="Send a message or template below to start the conversation."
                  icon={<MessageSquareIcon size={26} color={colors.success} />}
                />
              }
            />
          )}

          {/* Opted-Out Warning */}
          {thread && !thread.is_opted_in ? (
            <View style={styles.optOutNotice}>
              <Text style={styles.optOutNoticeText}>
                Contact is opted out of WhatsApp messaging.
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleToggleConsent}
                disabled={togglingConsent}
              >
                <Text style={styles.optOutNoticeAction}>Opt Back In</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Composer */}
          <View
            style={[
              styles.composerContainer,
              { paddingBottom: Math.max(insets.bottom, 10) },
            ]}
          >
            {/* Mode Switcher */}
            <View style={styles.modeRow}>
              {(['text', 'template', 'media'] as ComposeMode[]).map((m) => {
                const active = composeMode === m;
                return (
                  <TouchableOpacity
                    key={m}
                    activeOpacity={0.8}
                    onPress={() => setComposeMode(m)}
                    style={[styles.modePill, active && styles.modePillActive]}
                  >
                    <Text
                      style={[
                        styles.modePillText,
                        active && styles.modePillTextActive,
                      ]}
                    >
                      {m === 'text' ? 'Text' : m === 'template' ? 'Template' : 'Media'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {composeMode === 'text' ? (
              <View style={styles.textComposerRow}>
                <TextInput
                  value={textInput}
                  onChangeText={setTextInput}
                  placeholder="Type a WhatsApp reply..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  maxLength={2000}
                  style={styles.chatInput}
                />
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleSendMessage}
                  disabled={sending || !textInput.trim()}
                  style={[
                    styles.sendBtn,
                    (sending || !textInput.trim()) && styles.sendBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={colors.textWhite} />
                  ) : (
                    <ArrowRightIcon size={18} color={colors.textWhite} />
                  )}
                </TouchableOpacity>
              </View>
            ) : composeMode === 'template' ? (
              <View style={styles.extraComposer}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.templateChipsRow}
                >
                  {PRESET_TEMPLATES.map((tpl) => {
                    const active = templateName === tpl.name;
                    return (
                      <TouchableOpacity
                        key={tpl.name}
                        activeOpacity={0.8}
                        onPress={() => {
                          setTemplateName(tpl.name);
                          setTemplateLang(tpl.lang);
                        }}
                        style={[
                          styles.tplChip,
                          active && styles.tplChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.tplChipText,
                            active && styles.tplChipTextActive,
                          ]}
                        >
                          {tpl.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.textComposerRow}>
                  <TextInput
                    value={templateParams}
                    onChangeText={setTemplateParams}
                    placeholder="Template params (comma-separated, optional)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.chatInput, { minHeight: 42 }]}
                  />
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleSendMessage}
                    disabled={sending || !templateName.trim()}
                    style={[
                      styles.sendBtn,
                      (sending || !templateName.trim()) && styles.sendBtnDisabled,
                    ]}
                  >
                    {sending ? (
                      <ActivityIndicator size="small" color={colors.textWhite} />
                    ) : (
                      <ArrowRightIcon size={18} color={colors.textWhite} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.extraComposer}>
                <View style={styles.mediaTypeRow}>
                  {(['document', 'image', 'video'] as const).map((mt) => {
                    const active = mediaType === mt;
                    return (
                      <TouchableOpacity
                        key={mt}
                        activeOpacity={0.8}
                        onPress={() => setMediaType(mt)}
                        style={[styles.tplChip, active && styles.tplChipActive]}
                      >
                        <Text
                          style={[
                            styles.tplChipText,
                            active && styles.tplChipTextActive,
                          ]}
                        >
                          {mt.charAt(0).toUpperCase() + mt.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TextInput
                  value={mediaUrl}
                  onChangeText={setMediaUrl}
                  placeholder="https://... (public PDF / image / video URL)"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.chatInput, { minHeight: 40 }]}
                />

                <View style={styles.textComposerRow}>
                  <TextInput
                    value={mediaCaption}
                    onChangeText={setMediaCaption}
                    placeholder="Optional caption..."
                    placeholderTextColor={colors.textMuted}
                    style={[styles.chatInput, { minHeight: 40 }]}
                  />
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleSendMessage}
                    disabled={sending || !mediaUrl.trim()}
                    style={[
                      styles.sendBtn,
                      (sending || !mediaUrl.trim()) && styles.sendBtnDisabled,
                    ]}
                  >
                    {sending ? (
                      <ActivityIndicator size="small" color={colors.textWhite} />
                    ) : (
                      <ArrowRightIcon size={18} color={colors.textWhite} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>

        {/* Thread Options Sheet */}
        <ActionSheetModal
          visible={threadActionsOpen}
          onClose={() => setThreadActionsOpen(false)}
          title="Conversation Options"
          subtitle={thread?.contact_name || selectedMobile}
          options={[
            {
              key: 'call',
              label: 'Call Contact',
              subtitle: canDial ? selectedMobile : 'Number masked or unavailable',
              icon: <PhoneIcon size={18} color={canDial ? colors.success : colors.textMuted} />,
              disabled: !canDial,
              onPress: () => {
                setThreadActionsOpen(false);
                deferredTimerRef.current = setTimeout(() => {
                  handleDialContact(thread?.mobile || selectedMobile);
                }, 220);
              },
            },
            ...(thread?.lead_id
              ? [
                  {
                    key: 'lead',
                    label: 'Open Lead Detail',
                    subtitle: `Lead ID: ${thread.lead_id}`,
                    icon: <CheckCircleIcon size={18} color={colors.primary} />,
                    onPress: () => {
                      setThreadActionsOpen(false);
                      const lid = thread.lead_id;
                      deferredTimerRef.current = setTimeout(() => {
                        navigation?.navigate?.('LeadDetail', { leadId: lid });
                      }, 220);
                    },
                  },
                ]
              : []),
            {
              key: 'consent',
              label: optedIn ? 'Opt Out of WhatsApp' : 'Opt Back In to WhatsApp',
              subtitle: optedIn
                ? 'Block automated and manual WhatsApp sends'
                : 'Re-enable WhatsApp messaging for this contact',
              icon: (
                <ShieldCheckIcon
                  size={18}
                  color={optedIn ? colors.primary : colors.success}
                />
              ),
              destructive: optedIn,
              onPress: () => {
                setThreadActionsOpen(false);
                deferredTimerRef.current = setTimeout(() => {
                  handleToggleConsent();
                }, 220);
              },
            },
            {
              key: 'refresh',
              label: 'Refresh Thread',
              subtitle: 'Sync latest delivery receipts & replies',
              icon: <RotateCcwIcon size={18} color={colors.textSecondary} />,
              onPress: () => {
                setThreadActionsOpen(false);
                fetchThread(selectedMobile, false);
              },
            },
          ]}
        />
      </View>
    );
  }

  /* ===================== INBOX CONVERSATION LIST VIEW ===================== */
  const cloudSubtitle = cloudStatus
    ? cloudStatus.configured
      ? `Meta Cloud API (${cloudStatus.api_version || 'live'})`
      : 'Meta Cloud API: Mock Mode'
    : 'Team Messaging';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.card} />

      <ScreenHeader
        title="WhatsApp Inbox"
        subtitle={cloudSubtitle}
        showBack
        onBack={() => navigation?.goBack?.()}
        rightAction={
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setNewChatOpen(true)}
            style={styles.headerCta}
            accessibilityRole="button"
            accessibilityLabel="New WhatsApp message"
          >
            <Text style={styles.headerCtaText}>+ New</Text>
          </TouchableOpacity>
        }
      />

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
              banner.type === 'success'
                ? styles.bannerTextSuccess
                : styles.bannerTextError,
            ]}
          >
            {banner.text}
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* Summary KPI Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.kpiScroll}
        contentContainerStyle={styles.kpiScrollContent}
      >
        <StatCard
          label="Total Chats"
          value={summary.total_chats}
          accentColor={colors.accent}
          onPress={() => setFilterBy('all')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Needs Reply"
          value={summary.needs_reply_chats}
          accentColor={colors.primary}
          onPress={() => setFilterBy('needs_reply')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Pending"
          value={summary.pending_queued}
          accentColor={colors.gold}
          onPress={() => setFilterBy('pending')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Failed"
          value={summary.failed}
          accentColor="#B91C1C"
          onPress={() => setFilterBy('failed')}
          style={styles.kpiCard}
        />
        <StatCard
          label="Delivered / Read"
          value={summary.delivered + summary.read}
          accentColor={colors.success}
          style={styles.kpiCard}
        />
      </ScrollView>

      {/* Search & Filters */}
      <View style={styles.searchWrap}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search name, mobile, lead ID..."
        />
      </View>

      <FilterChipBar
        items={filterChips}
        selectedKey={filterBy}
        onSelect={setFilterBy}
      />

      {loadingList && conversations.length === 0 ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading WhatsApp conversations...</Text>
        </View>
      ) : listError && conversations.length === 0 ? (
        <EmptyState
          title="Could Not Load Inbox"
          description={listError}
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
          actionLabel="Retry"
          onAction={() => fetchConversations()}
        />
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.mobile}
          renderItem={renderConversationRow}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshingList}
              onRefresh={() => fetchConversations({ isRefresh: true })}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Conversations"
              description={
                debouncedSearch
                  ? 'No WhatsApp chats match your search.'
                  : 'No conversations found for this filter.'
              }
              icon={<MessageSquareIcon size={26} color={colors.success} />}
              actionLabel="New Message"
              onAction={() => setNewChatOpen(true)}
            />
          }
        />
      )}

      {/* New Chat Modal */}
      <ActionSheetModal
        visible={newChatOpen}
        onClose={() => {
          if (!sending) setNewChatOpen(false);
        }}
        title="New WhatsApp Message"
        subtitle="Start a direct conversation or send an approved template."
      >
        <View style={styles.sheetForm}>
          <Text style={styles.fieldLabel}>Mobile Number *</Text>
          <TextInput
            value={newChatMobile}
            onChangeText={setNewChatMobile}
            placeholder="e.g. 9876543210 or 919876543210"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Message Mode</Text>
          <View style={styles.modeRow}>
            {(['text', 'template'] as const).map((m) => {
              const active = newChatMode === m;
              return (
                <TouchableOpacity
                  key={m}
                  activeOpacity={0.8}
                  onPress={() => setNewChatMode(m)}
                  style={[styles.modePill, active && styles.modePillActive]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      active && styles.modePillTextActive,
                    ]}
                  >
                    {m === 'text' ? 'Free Text' : 'Template'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {newChatMode === 'text' ? (
            <>
              <Text style={styles.fieldLabel}>Message Text</Text>
              <TextInput
                value={newChatText}
                onChangeText={setNewChatText}
                placeholder="Namaste! Propira Real Estate se aapki kya help kar sakte hain?"
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                style={[styles.input, styles.textArea]}
              />
            </>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Select Template</Text>
              <View style={styles.templateGrid}>
                {PRESET_TEMPLATES.map((tpl) => {
                  const active = newChatTemplate === tpl.name;
                  return (
                    <TouchableOpacity
                      key={tpl.name}
                      activeOpacity={0.8}
                      onPress={() => setNewChatTemplate(tpl.name)}
                      style={[
                        styles.tplChip,
                        active && styles.tplChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tplChipText,
                          active && styles.tplChipTextActive,
                        ]}
                      >
                        {tpl.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleStartNewChat}
            disabled={sending}
            style={[styles.submitBtn, sending && styles.submitBtnDisabled]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.submitBtnText}>Send WhatsApp Message</Text>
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
  headerCta: {
    backgroundColor: colors.success,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCtaText: {
    color: colors.textWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  threadActionTrigger: {
    backgroundColor: colors.borderLight,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  threadActionTriggerText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  banner: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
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
    fontSize: 12,
    fontWeight: '600',
  },
  bannerTextSuccess: {
    color: '#15803D',
  },
  bannerTextError: {
    color: '#B91C1C',
  },
  kpiScroll: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 104,
  },
  kpiScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    alignItems: 'center',
  },
  kpiCard: {
    width: 128,
    minHeight: 82,
    padding: 12,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 10,
  },
  convCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
    ...shadows.card,
  },
  convCardNeedsReply: {
    borderColor: '#FECACA',
    backgroundColor: '#FFFDFD',
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircleUrgent: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#15803D',
  },
  avatarTextUrgent: {
    color: colors.primary,
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.card,
  },
  convBody: {
    flex: 1,
    gap: 4,
  },
  convTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  convName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  convTime: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  convMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  convMobile: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  convPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  convPreview: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  deliveryMini: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  /* Thread View */
  threadFlex: {
    flex: 1,
  },
  threadStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    gap: 8,
  },
  threadStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  consentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    borderWidth: 1,
    minHeight: 30,
  },
  consentPillOptedIn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  consentPillOptedOut: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  consentPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  messagesListContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  msgRow: {
    flexDirection: 'row',
    width: '100%',
  },
  msgRowInbound: {
    justifyContent: 'flex-start',
  },
  msgRowOutbound: {
    justifyContent: 'flex-end',
  },
  msgBubble: {
    maxWidth: '82%',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    gap: 5,
  },
  bubbleInbound: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderTopLeftRadius: 4,
  },
  bubbleOutbound: {
    backgroundColor: '#ECFDF5',
    borderColor: '#BBF7D0',
    borderTopRightRadius: 4,
  },
  bubbleFailed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  templateTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  templateTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
  },
  msgText: {
    fontSize: 14,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  errorBox: {
    marginTop: 4,
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    gap: 6,
  },
  errorBoxText: {
    fontSize: 11,
    color: '#991B1B',
    fontWeight: '500',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textWhite,
  },
  msgFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  msgMetaText: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '500',
  },
  msgDeliveryText: {
    fontSize: 10,
    fontWeight: '700',
  },
  optOutNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderTopWidth: 1,
    borderTopColor: '#FECACA',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  optOutNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  optOutNoticeAction: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    marginLeft: 10,
  },
  composerContainer: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  modePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modePillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modePillTextActive: {
    color: colors.textWhite,
  },
  textComposerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  chatInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  extraComposer: {
    gap: 8,
  },
  templateChipsRow: {
    gap: 6,
    paddingVertical: 2,
  },
  mediaTypeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  templateGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tplChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tplChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  tplChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  tplChipTextActive: {
    color: colors.primary,
  },
  sheetForm: {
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
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 80,
  },
  submitBtn: {
    marginTop: 6,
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
    color: colors.textWhite,
    fontSize: 14,
    fontWeight: '700',
  },
});

export default WhatsAppInboxScreen;
