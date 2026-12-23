import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Send,
  RefreshCw,
  Search,
  Check,
  CheckCheck,
  Clock,
  AlertTriangle,
  Plus,
  X,
  ExternalLink,
  RotateCcw,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
  ShieldOff,
  Bot,
  User,
  Sparkles,
} from 'lucide-react';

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

const PRESET_TEMPLATES = [
  { name: 'lead_welcome_v1', label: 'Lead Welcome (lead_welcome_v1)', lang: 'en' },
  { name: 'property_alert_v1', label: 'Property Alert (property_alert_v1)', lang: 'en' },
  { name: 'site_visit_reminder_v1', label: 'Site Visit Reminder (site_visit_reminder_v1)', lang: 'en' },
  { name: 'visit_scheduled_v1', label: 'Site Visit Confirmed (visit_scheduled_v1)', lang: 'en' },
  { name: 'followup_nurturing_v1', label: 'Follow-Up Nurturing (followup_nurturing_v1)', lang: 'en' },
  { name: 'sla_escalation_alert_v1', label: 'SLA Escalation Alert (sla_escalation_alert_v1)', lang: 'en' },
  { name: 'seller_listing_nudge_v1', label: 'Seller Listing Nudge (seller_listing_nudge_v1)', lang: 'en' },
  { name: 'seller_listing_live_v1', label: 'Seller Listing Live (seller_listing_live_v1)', lang: 'en' },
  { name: 'seller_listing_renewal_v1', label: 'Seller 30-Day Renewal (seller_listing_renewal_v1)', lang: 'en' },
  { name: 'auth_otp', label: 'Login OTP (auth_otp)', lang: 'en' },
  { name: 'hello_world', label: 'Meta Test (hello_world)', lang: 'en_US' },
];

const getAuthHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('access_token');
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
};

const formatTime = (iso: string | null) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const DeliveryTick: React.FC<{ status: string }> = ({ status }) => {
  const st = (status || '').toLowerCase();
  if (st === 'read') return <span title="Read"><CheckCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" /></span>;
  if (st === 'delivered') return <span title="Delivered"><CheckCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" /></span>;
  if (st === 'sent') return <span title="Sent"><Check className="w-3.5 h-3.5 text-slate-400 shrink-0" /></span>;
  if (st === 'queued') return <span title="Pending / Queued"><Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" /></span>;
  if (st === 'failed') return <span title="Failed"><AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" /></span>;
  if (st === 'shadow') return <span title="Shadow Mode"><Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" /></span>;
  return null;
};

export const WhatsAppInbox: React.FC = () => {
  const navigate = useNavigate();
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const [cloudStatus, setCloudStatus] = useState<any>(null);
  const [summary, setSummary] = useState<InboxSummary>({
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
  });
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [filterBy, setFilterBy] = useState<'all' | 'needs_reply' | 'pending' | 'failed' | 'within_24h' | 'opted_out'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected chat thread
  const [selectedMobile, setSelectedMobile] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);

  // Composer state
  const [composeMode, setComposeMode] = useState<'text' | 'template' | 'media'>('text');
  const [textInput, setTextInput] = useState('');
  const [templateName, setTemplateName] = useState('lead_welcome_v1');
  const [templateLang, setTemplateLang] = useState('en');
  const [templateParams, setTemplateParams] = useState('');
  const [mediaType, setMediaType] = useState<'document' | 'image' | 'video'>('document');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Chat modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatMobile, setNewChatMobile] = useState('');
  const [newChatMode, setNewChatMode] = useState<'text' | 'template'>('text');
  const [newChatText, setNewChatText] = useState('');
  const [newChatTemplate, setNewChatTemplate] = useState('lead_welcome_v1');

  const fetchCloudStatus = async () => {
    try {
      const res = await fetch('/v1/ai/whatsapp/status', { headers: getAuthHeaders() });
      if (res.ok) setCloudStatus(await res.json());
    } catch {
      // ignore
    }
  };

  const fetchConversations = async (silent = false) => {
    if (!silent) setLoadingList(true);
    try {
      const params = new URLSearchParams({ filter: filterBy, limit: '150' });
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const res = await fetch(`/v1/ai/whatsapp/conversations?${params.toString()}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Unable to load WhatsApp conversations');
      const data = await res.json();
      setConversations(data.conversations || []);
      if (data.summary) setSummary(data.summary);
    } catch (err: any) {
      if (!silent) setToast({ type: 'error', text: err.message || 'Failed to load inbox.' });
    } finally {
      if (!silent) setLoadingList(false);
    }
  };

  const fetchThread = async (mobile: string, silent = false) => {
    if (!silent) setLoadingThread(true);
    try {
      const res = await fetch(`/v1/ai/whatsapp/conversations/${encodeURIComponent(mobile)}/messages`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Unable to load conversation thread');
      const data: ThreadData = await res.json();
      setThread(data);
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err: any) {
      if (!silent) setToast({ type: 'error', text: err.message || 'Failed to load chat.' });
    } finally {
      if (!silent) setLoadingThread(false);
    }
  };

  useEffect(() => {
    fetchCloudStatus();
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [filterBy]);

  useEffect(() => {
    if (selectedMobile) {
      fetchThread(selectedMobile);
    }
  }, [selectedMobile]);

  // Auto-refresh every 15s for live DoubleTick-like inbox updates
  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchConversations(true);
      if (selectedMobile) fetchThread(selectedMobile, true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [filterBy, searchQuery, selectedMobile]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMobile) return;
    setSending(true);
    setToast(null);
    try {
      const payload: Record<string, any> = {
        mobile: selectedMobile,
        mode: composeMode,
        lead_id: thread?.lead_id || undefined,
      };
      if (composeMode === 'text') {
        if (!textInput.trim()) return;
        payload.text = textInput.trim();
      } else if (composeMode === 'template') {
        if (!templateName.trim()) return;
        payload.template_name = templateName.trim();
        payload.language_code = templateLang || 'en';
        if (templateParams.trim()) {
          payload.template_params = templateParams.split(',').map((p) => p.trim()).filter(Boolean);
        }
      } else if (composeMode === 'media') {
        if (!mediaUrl.trim()) return;
        payload.media_type = mediaType;
        payload.media_url = mediaUrl.trim();
        payload.caption = mediaCaption.trim() || undefined;
      }

      const res = await fetch('/v1/ai/whatsapp/send', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.detail || 'WhatsApp dispatch failed');
      }

      setTextInput('');
      setMediaUrl('');
      setMediaCaption('');
      setTemplateParams('');
      setToast({
        type: 'success',
        text: `${data.mock ? '[MOCK] ' : ''}Message sent successfully${data.wamid ? ` (${data.wamid.slice(0, 18)}...)` : ''}.`,
      });
      await Promise.all([fetchThread(selectedMobile, true), fetchConversations(true)]);
    } catch (err: any) {
      setToast({ type: 'error', text: err.message || 'Failed to send WhatsApp message.' });
    } finally {
      setSending(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatMobile.trim()) return;
    setSending(true);
    setToast(null);
    try {
      const payload: Record<string, any> = {
        mobile: newChatMobile.trim(),
        mode: newChatMode,
      };
      if (newChatMode === 'text') {
        payload.text = newChatText.trim() || 'Namaste! Propira Real Estate se aapki kya help kar sakte hain?';
      } else {
        payload.template_name = newChatTemplate.trim() || 'lead_welcome_v1';
        payload.language_code = newChatTemplate === 'hello_world' ? 'en_US' : 'en';
      }

      const res = await fetch('/v1/ai/whatsapp/send', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.detail || 'Failed to start chat');
      }

      const normalized = newChatMobile.replace(/\D/g, '');
      const targetMobile = normalized.length === 10 ? `91${normalized}` : normalized;
      setNewChatOpen(false);
      setNewChatMobile('');
      setNewChatText('');
      setSelectedMobile(targetMobile);
      await fetchConversations(true);
      await fetchThread(targetMobile, true);
      setToast({ type: 'success', text: `${data.mock ? '[MOCK] ' : ''}New WhatsApp message sent!` });
    } catch (err: any) {
      setToast({ type: 'error', text: err.message || 'Failed to send message.' });
    } finally {
      setSending(false);
    }
  };

  const handleRetryMessage = async (msgId: string) => {
    setRetryingId(msgId);
    setToast(null);
    try {
      const res = await fetch(`/v1/ai/whatsapp/messages/${msgId}/retry`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.detail || 'Retry failed');
      }
      setToast({ type: 'success', text: 'Message re-dispatched successfully!' });
      if (selectedMobile) await fetchThread(selectedMobile, true);
      await fetchConversations(true);
    } catch (err: any) {
      setToast({ type: 'error', text: err.message || 'Retry failed' });
    } finally {
      setRetryingId(null);
    }
  };

  const handleToggleConsent = async () => {
    if (!thread) return;
    const endpoint = thread.is_opted_in ? '/v1/ai/consent/opt-out' : '/v1/ai/consent/opt-in';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          mobile: thread.mobile,
          channel: 'WHATSAPP',
          reason: thread.is_opted_in ? 'Admin manual opt-out from Inbox' : 'Admin manual re-opt-in from Inbox',
        }),
      });
      if (res.ok) {
        await Promise.all([fetchThread(thread.mobile, true), fetchConversations(true)]);
        setToast({
          type: 'success',
          text: thread.is_opted_in ? 'Contact opted out of WhatsApp.' : 'Contact opted back in to WhatsApp.',
        });
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <MessageSquare className="w-6 h-6 text-emerald-600" />
            <span>WhatsApp Team Inbox &amp; Messaging</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Full Super Admin &amp; Admin console — view every customer chat, sent/delivered/read ticks, pending replies, failed retries, and send direct WhatsApp messages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudStatus && (
            <span
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 ${
                cloudStatus.configured
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${cloudStatus.configured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {cloudStatus.configured ? `Meta Cloud API (${cloudStatus.api_version})` : 'Meta Cloud API: Mock Mode'}
            </span>
          )}

          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Message</span>
          </button>

          <button
            type="button"
            onClick={() => {
              fetchConversations();
              if (selectedMobile) fetchThread(selectedMobile);
            }}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="p-0.5 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase text-slate-400">Active Chats</div>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{summary.total_chats}</div>
        </div>
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50">
          <div className="text-[10px] font-bold uppercase text-amber-600">Pending Reply</div>
          <div className="text-lg font-black text-amber-600 mt-0.5">{summary.needs_reply_chats}</div>
        </div>
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase text-slate-400">Sent / Delivered</div>
          <div className="text-lg font-black text-emerald-600 mt-0.5">
            {summary.sent + summary.delivered}
          </div>
        </div>
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase text-sky-500">Read (Blue Tick)</div>
          <div className="text-lg font-black text-sky-600 mt-0.5">{summary.read}</div>
        </div>
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase text-slate-400">Pending / Queued</div>
          <div className="text-lg font-black text-amber-500 mt-0.5">{summary.pending_queued}</div>
        </div>
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50">
          <div className="text-[10px] font-bold uppercase text-rose-500">Failed</div>
          <div className="text-lg font-black text-rose-600 mt-0.5">{summary.failed}</div>
        </div>
      </div>

      {/* DoubleTick-style Split Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-300px)] min-h-[540px]">
        {/* Left Pane: Conversations List */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchConversations();
              }}
              className="relative"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, mobile, lead ID..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
              />
            </form>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['needs_reply', 'Pending Reply'],
                  ['pending', 'Pending/Failed'],
                  ['within_24h', '24h Open'],
                  ['opted_out', 'Opted Out'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterBy(key)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    filterBy === key
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loadingList ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading conversations...</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <div>No WhatsApp chats match this filter.</div>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  Start First WhatsApp Chat
                </button>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = selectedMobile === conv.mobile;
                return (
                  <button
                    key={conv.mobile}
                    type="button"
                    onClick={() => setSelectedMobile(conv.mobile)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-l-4 border-l-emerald-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                          <span>{conv.contact_name || `+${conv.mobile}`}</span>
                          {!conv.is_opted_in && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 text-[9px] font-bold">
                              STOP
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span>+{conv.mobile}</span>
                          {conv.lead_id && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 font-bold">
                              {conv.lead_id}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400 shrink-0">
                        {formatTime(conv.last_message_at)}
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {conv.last_direction === 'OUTBOUND' && <DeliveryTick status={conv.last_status} />}
                        <span className="truncate">{conv.last_message}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {conv.needs_reply && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold">
                            Pending
                          </span>
                        )}
                        {conv.failed_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-bold">
                            {conv.failed_count} Failed
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Full Chat Thread + Composer */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
          {!selectedMobile ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
                <MessageSquare className="w-7 h-7 text-emerald-600" />
              </div>
              <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Select a conversation or start a new WhatsApp chat
              </div>
              <p className="text-xs max-w-sm">
                View full AI + Admin chat history, check sent/delivered/read ticks, retry failed messages, or reply directly as Super Admin.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/40">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{thread?.contact_name || `+${selectedMobile}`}</span>
                    {thread?.lead_id && (
                      <button
                        type="button"
                        onClick={() => navigate(`/leads/${thread.lead_id}`)}
                        className="px-2 py-0.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>{thread.lead_id}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    )}
                    {thread?.lead_stage && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                        {thread.lead_stage}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>+{selectedMobile}</span>
                    {thread?.lead_city && <span>• {thread.lead_city}</span>}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        thread?.within_24h_window
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {thread?.within_24h_window ? '24h Window Open' : '24h Expired (Use Template)'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {thread && (
                    <button
                      type="button"
                      onClick={handleToggleConsent}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
                        thread.is_opted_in
                          ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-600'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-emerald-50 hover:text-emerald-700'
                      }`}
                    >
                      {thread.is_opted_in ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Opted In</span>
                        </>
                      ) : (
                        <>
                          <ShieldOff className="w-3.5 h-3.5 text-rose-500" />
                          <span>Opted Out (Re-enable)</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchThread(selectedMobile)}
                    className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    title="Refresh chat"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingThread ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/60">
                {loadingThread && !thread ? (
                  <div className="py-12 text-center text-xs text-slate-400">Loading chat history...</div>
                ) : !thread || thread.messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No messages yet in this conversation. Send a message below.
                  </div>
                ) : (
                  thread.messages.map((m) => {
                    const isOut = m.direction === 'OUTBOUND';
                    return (
                      <div key={m.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs space-y-1.5 ${
                            isOut
                              ? 'bg-emerald-600 text-white rounded-br-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm'
                          }`}
                        >
                          <div className={`flex items-center justify-between gap-3 text-[10px] ${isOut ? 'text-emerald-100' : 'text-slate-400'}`}>
                            <span className="font-bold flex items-center gap-1">
                              {isOut ? (
                                m.sent_by === 'AI_AGENT' ? (
                                  <>
                                    <Bot className="w-3 h-3" />
                                    <span>AI Agent</span>
                                  </>
                                ) : (
                                  <>
                                    <User className="w-3 h-3" />
                                    <span>Admin ({m.sent_by})</span>
                                  </>
                                )
                              ) : (
                                <span>Customer</span>
                              )}
                            </span>
                            {m.template_name && (
                              <span className="px-1.5 py-0.5 rounded bg-black/15 font-mono text-[9px]">
                                TPL: {m.template_name}
                              </span>
                            )}
                          </div>

                          <div className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.body_preview || `[${m.message_type}]`}
                          </div>

                          {m.error_message && (
                            <div className="text-[10px] bg-rose-950/40 text-rose-100 px-2 py-1 rounded-lg">
                              Error: {m.error_message}
                            </div>
                          )}

                          <div className={`flex items-center justify-end gap-1.5 text-[10px] ${isOut ? 'text-emerald-100' : 'text-slate-400'}`}>
                            <span>{formatTime(m.created_at)}</span>
                            {isOut && (
                              <>
                                <span className="uppercase font-bold text-[9px]">{m.status}</span>
                                <DeliveryTick status={m.status} />
                              </>
                            )}
                            {isOut && (m.status === 'failed' || m.status === 'queued') && (
                              <button
                                type="button"
                                disabled={retryingId === m.id}
                                onClick={() => handleRetryMessage(m.id)}
                                className="ml-1 px-2 py-0.5 rounded bg-white text-rose-600 font-bold text-[10px] flex items-center gap-1 hover:bg-rose-50 cursor-pointer"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>{retryingId === m.id ? 'Retrying...' : 'Retry'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              {/* Bottom Composer */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setComposeMode('text')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        composeMode === 'text' ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Text Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposeMode('template')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        composeMode === 'template' ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <FileText className="w-3 h-3" />
                      <span>Template</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposeMode('media')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        composeMode === 'media' ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>Media / PDF</span>
                    </button>
                  </div>

                  {composeMode === 'text' && thread && !thread.within_24h_window && (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      Tip: 24h window expired — Meta requires a Template for first outbound message.
                    </span>
                  )}
                </div>

                {composeMode === 'text' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder="Type a WhatsApp message..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={sending || !textInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sending ? 'Sending...' : 'Send'}</span>
                    </button>
                  </div>
                )}

                {composeMode === 'template' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={templateName}
                      onChange={(e) => {
                        setTemplateName(e.target.value);
                        const found = PRESET_TEMPLATES.find((t) => t.name === e.target.value);
                        if (found) setTemplateLang(found.lang);
                      }}
                      className="sm:col-span-5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    >
                      {PRESET_TEMPLATES.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={templateParams}
                      onChange={(e) => setTemplateParams(e.target.value)}
                      placeholder="Optional params (comma-separated)"
                      className="sm:col-span-5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={sending}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                )}

                {composeMode === 'media' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={mediaType}
                      onChange={(e) => setMediaType(e.target.value as 'document' | 'image' | 'video')}
                      className="sm:col-span-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    >
                      <option value="document">PDF / Doc</option>
                      <option value="image">Image</option>
                      <option value="video">Video</option>
                    </select>
                    <input
                      type="url"
                      required
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      placeholder="Public HTTPS file URL (e.g. brochure PDF)"
                      className="sm:col-span-5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={mediaCaption}
                      onChange={(e) => setMediaCaption(e.target.value)}
                      placeholder="Caption (optional)"
                      className="sm:col-span-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={sending || !mediaUrl.trim()}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                )}
              </form>
            </>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <form
            onSubmit={handleStartNewChat}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-600" />
                <span>Start New WhatsApp Message</span>
              </h3>
              <button type="button" onClick={() => setNewChatOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Customer Mobile Number</label>
                <input
                  type="text"
                  required
                  value={newChatMobile}
                  onChange={(e) => setNewChatMobile(e.target.value)}
                  placeholder="e.g. 9829012345 or 919829012345"
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Message Type</label>
                <select
                  value={newChatMode}
                  onChange={(e) => setNewChatMode(e.target.value as 'text' | 'template')}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                >
                  <option value="text">Freeform Text</option>
                  <option value="template">Approved Meta Template (Recommended for first contact)</option>
                </select>
              </div>

              {newChatMode === 'text' ? (
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Message</label>
                  <textarea
                    rows={3}
                    required
                    value={newChatText}
                    onChange={(e) => setNewChatText(e.target.value)}
                    placeholder="Namaste! Propira Real Estate se..."
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Template Name</label>
                  <select
                    value={newChatTemplate}
                    onChange={(e) => setNewChatTemplate(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {PRESET_TEMPLATES.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Sending...' : 'Send Message'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default WhatsAppInbox;
