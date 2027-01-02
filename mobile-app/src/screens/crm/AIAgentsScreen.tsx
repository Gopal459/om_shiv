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
  hasPermission,
  canAccessNavItem,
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
  StatusTone,
  EmptyState,
  ActionSheetModal,
} from '../../components/ui';
import {
  AlertCircleIcon,
  MessageSquareIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  SparklesIcon,
  ShieldCheckIcon,
  CheckCircleIcon,
  RotateCcwIcon,
  ChevronRightIcon,
  ClockIcon,
  FileTextIcon,
  ZapIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'AIAgents'>;

type MainTabKey = 'agents' | 'approvals' | 'guide';
type AgentMode = 'DISABLED' | 'SHADOW' | 'LIVE';
type AgentStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE' | 'SHADOW' | 'LIVE';
type ApprovalStatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
type GuideSubTabKey = 'approvals' | 'sources' | 'unanswered' | 'digest';
type GuideDocStatus = 'PENDING_APPROVAL' | 'ACTIVE' | 'SUPERSEDED' | 'REJECTED';
type GuideSourceModeFilter = 'ALL' | 'MONITOR_A' | 'ONE_TIME_B' | 'LIVE_LINK_C' | 'MANUAL_D';
type GuideSourceExtraFilter = 'ALL' | 'PHASE1' | 'NEEDS_CHECK';
type UnansweredFilter = 'ALL' | 'OPEN' | 'ANSWERED' | 'DISMISSED';

type ModalKind =
  | 'live_confirm'
  | 'rate_limit'
  | 'agent_logs'
  | 'guide_approve'
  | 'supersede_picker'
  | null;

interface AgentMetrics {
  total_runs: number;
  success_runs: number;
  shadow_runs: number;
  blocked_runs: number;
}

interface AIAgentItem {
  id: number;
  agent_name: string;
  display_name: string;
  mode: AgentMode;
  is_active: boolean;
  rate_limit_per_hour: number;
  requires_hitl: boolean;
  is_customer_facing: boolean;
  category: string;
  channel: string;
  description: string;
  metrics?: AgentMetrics;
  updated_at?: string | null;
}

interface AgentSummary {
  total: number;
  active: number;
  live: number;
  shadow: number;
  disabled: number;
  pending_approvals: number;
}

interface ExecutionLogItem {
  id: number;
  agent_name: string;
  lead_id: string | null;
  channel: string | null;
  mode: string;
  trigger_event: string | null;
  input_summary: string | null;
  output_response: string | null;
  status: string;
  created_at: string | null;
}

interface WhatsAppStatusData {
  configured?: boolean;
  api_version?: string;
  phone_number_id_masked?: string;
  webhook_signature_configured?: boolean;
  message_counts?: {
    total?: number;
    delivered?: number;
    failed?: number;
    pending?: number;
  };
}

interface ApprovalItem {
  id: string;
  agent_name: string;
  lead_id: string | null;
  action_type: string;
  proposed_payload: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requested_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

interface GuideDoc {
  id: number;
  title: string;
  filename?: string;
  category: string;
  department: string | null;
  subject: string | null;
  issue_date: string | null;
  effective_date: string | null;
  source_url: string | null;
  rule_status: GuideDocStatus;
  ocr_used: boolean;
  chunk_count: number;
  raw_extracted_text?: string;
  created_at: string | null;
}

interface GuideDocCounts {
  PENDING_APPROVAL: number;
  ACTIVE: number;
  SUPERSEDED: number;
  REJECTED: number;
}

interface GuideSource {
  id: number;
  code: string;
  category_no?: number;
  category_name?: string;
  name: string;
  department: string;
  url: string;
  mode: 'MONITOR_A' | 'ONE_TIME_B' | 'LIVE_LINK_C' | 'MANUAL_D';
  frequency: string;
  parser_type?: string;
  is_priority_phase1: boolean;
  is_active: boolean;
  health_status: string;
  last_checked_at: string | null;
  last_error: string | null;
}

interface UnansweredQuery {
  id: number;
  query_text: string;
  detected_language: string;
  reason: string;
  user_name: string | null;
  user_phone: string | null;
  status: 'OPEN' | 'ANSWERED' | 'DISMISSED';
  team_notes: string | null;
  created_at: string | null;
}

const DEFAULT_SUMMARY: AgentSummary = {
  total: 0,
  active: 0,
  live: 0,
  shadow: 0,
  disabled: 0,
  pending_approvals: 0,
};

const DEFAULT_DOC_COUNTS: GuideDocCounts = {
  PENDING_APPROVAL: 0,
  ACTIVE: 0,
  SUPERSEDED: 0,
  REJECTED: 0,
};

const RATE_LIMIT_OPTIONS = [5, 10, 15, 20, 25, 30, 40, 50, 60, 100];

const SOURCE_MODE_LABELS: Record<string, string> = {
  MONITOR_A: 'A: Monitor',
  ONE_TIME_B: 'B: One-Time',
  LIVE_LINK_C: 'C: Live Link',
  MANUAL_D: 'D: Manual',
};

function extractErrorMessage(err: unknown, fallback: string): string {
  const anyErr = err as {
    response?: { data?: { detail?: unknown; message?: string; error?: string } };
    message?: string;
  };
  const detail = anyErr?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg;
  }
  const msg = anyErr?.response?.data?.message || anyErr?.response?.data?.error;
  if (typeof msg === 'string' && msg.trim()) return msg;
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) return anyErr.message;
  return fallback;
}

function getAgentModeTone(mode: AgentMode): StatusTone {
  if (mode === 'LIVE') return 'success';
  if (mode === 'SHADOW') return 'warning';
  return 'danger';
}

function getGuideDocTone(status: GuideDocStatus): StatusTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'PENDING_APPROVAL') return 'warning';
  if (status === 'SUPERSEDED') return 'info';
  return 'danger';
}

export const AIAgentsScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const superAdmin = isSuperAdmin(user);
  const hasAIAccess = superAdmin || canAccessNavItem(user, 'AI_AGENTS');
  const canAgentsTab =
    superAdmin ||
    hasPermission(user, 'ai_agents', 'view') ||
    hasPermission(user, 'ai_agents', 'manage');
  const canManageAgents = superAdmin || hasPermission(user, 'ai_agents', 'manage');
  const canApprovalsTab = superAdmin || hasPermission(user, 'ai_agents', 'approvals');
  const canApproveGuideDocs = canApprovalsTab || canManageAgents;
  const canGuideTab = superAdmin || canAgentsTab || canApprovalsTab;
  const canWhatsAppInbox = superAdmin || canAccessNavItem(user, 'WHATSAPP_INBOX');

  const availableTabs = useMemo<MainTabKey[]>(() => {
    const tabs: MainTabKey[] = [];
    if (canAgentsTab) tabs.push('agents');
    if (canApprovalsTab) tabs.push('approvals');
    if (canGuideTab) tabs.push('guide');
    return tabs;
  }, [canAgentsTab, canApprovalsTab, canGuideTab]);

  const [activeTab, setActiveTab] = useState<MainTabKey>(() => {
    const req = route.params?.initialTab;
    if (req === 'approvals' && canApprovalsTab) return 'approvals';
    if (req === 'guide' && canGuideTab) return 'guide';
    if (req === 'agents' && canAgentsTab) return 'agents';
    return availableTabs[0] || 'agents';
  });

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  // Global screen state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Tab 1: Agents Control state
  const [agents, setAgents] = useState<AIAgentItem[]>([]);
  const [summary, setSummary] = useState<AgentSummary>(DEFAULT_SUMMARY);
  const [waStatus, setWaStatus] = useState<WhatsAppStatusData | null>(null);
  const [agentSearch, setAgentSearch] = useState('');
  const [agentStatusFilter, setAgentStatusFilter] = useState<AgentStatusFilter>('ALL');
  const [agentCategoryFilter, setAgentCategoryFilter] = useState<string>('ALL');
  const [updatingAgent, setUpdatingAgent] = useState<string | null>(null);

  // Live mode confirmation & rate limit & logs modals
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [targetAgent, setTargetAgent] = useState<AIAgentItem | null>(null);
  const [liveReason, setLiveReason] = useState('');
  const [agentLogs, setAgentLogs] = useState<ExecutionLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Tab 2: HITL Approvals state
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<ApprovalStatusFilter>('PENDING');
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [approvalSearch, setApprovalSearch] = useState('');
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);

  // Tab 3: Propira Guide state
  const [guideSubTab, setGuideSubTab] = useState<GuideSubTabKey>('approvals');
  const [docStatusFilter, setDocStatusFilter] = useState<GuideDocStatus>('PENDING_APPROVAL');
  const [guideDocs, setGuideDocs] = useState<GuideDoc[]>([]);
  const [activeDocsForSupersede, setActiveDocsForSupersede] = useState<GuideDoc[]>([]);
  const [docCounts, setDocCounts] = useState<GuideDocCounts>(DEFAULT_DOC_COUNTS);
  const [guideDocsLoading, setGuideDocsLoading] = useState(false);
  const [guideDocSearch, setGuideDocSearch] = useState('');

  const [guideSources, setGuideSources] = useState<GuideSource[]>([]);
  const [sourceModeFilter, setSourceModeFilter] = useState<GuideSourceModeFilter>('ALL');
  const [sourceExtraFilter, setSourceExtraFilter] = useState<GuideSourceExtraFilter>('ALL');
  const [sourceSearch, setSourceSearch] = useState('');
  const [togglingSourceId, setTogglingSourceId] = useState<number | null>(null);
  const [crawlingKey, setCrawlingKey] = useState<string | null>(null);

  const [unanswered, setUnanswered] = useState<UnansweredQuery[]>([]);
  const [unansweredFilter, setUnansweredFilter] = useState<UnansweredFilter>('ALL');
  const [updatingQueryId, setUpdatingQueryId] = useState<number | null>(null);

  const [digestText, setDigestText] = useState('');
  const [digestTime, setDigestTime] = useState<string | null>(null);
  const [generatingDigest, setGeneratingDigest] = useState(false);

  // Approve Guide Doc modal form state
  const [editingDoc, setEditingDoc] = useState<GuideDoc | null>(null);
  const [approveTitle, setApproveTitle] = useState('');
  const [approveDept, setApproveDept] = useState('');
  const [approveSubject, setApproveSubject] = useState('');
  const [approveIssueDate, setApproveIssueDate] = useState('');
  const [approveEffectiveDate, setApproveEffectiveDate] = useState('');
  const [approveSupersedesId, setApproveSupersedesId] = useState<string>('');
  const [approveEditedText, setApproveEditedText] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);
  const [processingDocId, setProcessingDocId] = useState<number | null>(null);

  // Refs to prevent tab-switch reloads, stale responses, and timer leaks
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const approvalStatusRef = useRef(approvalStatusFilter);
  approvalStatusRef.current = approvalStatusFilter;
  const docStatusRef = useRef(docStatusFilter);
  docStatusRef.current = docStatusFilter;

  const requestSeqRef = useRef(0);
  const approvalsSeqRef = useRef(0);
  const guideDocsSeqRef = useRef(0);
  const logsSeqRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);
  const deferredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deferredTimerRef.current) {
        clearTimeout(deferredTimerRef.current);
      }
    };
  }, []);

  const scheduleModal = useCallback((kind: ModalKind) => {
    if (deferredTimerRef.current) {
      clearTimeout(deferredTimerRef.current);
    }
    setModalKind(null);
    deferredTimerRef.current = setTimeout(() => {
      deferredTimerRef.current = null;
      setModalKind(kind);
    }, 220);
  }, []);

  const fetchAll = useCallback(
    async (isRefresh = false) => {
      if (!hasAIAccess) {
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

      const curApprovalStatus = approvalStatusRef.current;
      const curDocStatus = docStatusRef.current;

      try {
        const [
          agentsRes,
          waRes,
          approvalsRes,
          guideDocsRes,
          activeGuideDocsRes,
          sourcesRes,
          unansweredRes,
          digestRes,
        ] = await Promise.allSettled([
          canAgentsTab ? apiClient.get(ADMIN_ENDPOINTS.AI_AGENTS.LIST) : Promise.resolve(null),
          canAgentsTab ? apiClient.get(ADMIN_ENDPOINTS.WHATSAPP.STATUS) : Promise.resolve(null),
          canApprovalsTab
            ? apiClient.get(
                `${ADMIN_ENDPOINTS.AI_APPROVALS.LIST}?status=${encodeURIComponent(curApprovalStatus)}`
              )
            : Promise.resolve(null),
          canGuideTab
            ? apiClient.get(
                `${ADMIN_ENDPOINTS.GUIDE.APPROVALS}?rule_status=${encodeURIComponent(curDocStatus)}`
              )
            : Promise.resolve(null),
          canGuideTab
            ? apiClient.get(`${ADMIN_ENDPOINTS.GUIDE.APPROVALS}?rule_status=ACTIVE`)
            : Promise.resolve(null),
          canGuideTab ? apiClient.get(ADMIN_ENDPOINTS.GUIDE.SOURCES) : Promise.resolve(null),
          canGuideTab
            ? apiClient.get(`${ADMIN_ENDPOINTS.GUIDE.UNANSWERED}?status=ALL`)
            : Promise.resolve(null),
          canGuideTab ? apiClient.get(ADMIN_ENDPOINTS.GUIDE.DIGEST_LATEST) : Promise.resolve(null),
        ]);

        if (seq !== requestSeqRef.current) return;

        let anyPrimaryFailed = false;

        if (canAgentsTab) {
          if (agentsRes.status === 'fulfilled' && agentsRes.value) {
            const payload = agentsRes.value.data || {};
            const list = safeList<AIAgentItem>(payload, ['agents', 'items', 'data']);
            setAgents(list);
            if (payload.summary) {
              setSummary({ ...DEFAULT_SUMMARY, ...payload.summary });
            }
          } else {
            anyPrimaryFailed = true;
          }

          if (waRes.status === 'fulfilled' && waRes.value?.data) {
            setWaStatus(waRes.value.data as WhatsAppStatusData);
          }
        }

        if (canApprovalsTab) {
          if (approvalsRes.status === 'fulfilled' && approvalsRes.value) {
            const list = safeList<ApprovalItem>(approvalsRes.value.data, [
              'approvals',
              'items',
              'data',
            ]);
            setApprovals(list);
          } else if (activeTabRef.current === 'approvals') {
            anyPrimaryFailed = true;
          }
        }

        if (canGuideTab) {
          if (guideDocsRes.status === 'fulfilled' && guideDocsRes.value) {
            const gData = guideDocsRes.value.data || {};
            setGuideDocs(safeList<GuideDoc>(gData, ['items', 'documents', 'data']));
            if (gData.counts) {
              setDocCounts({ ...DEFAULT_DOC_COUNTS, ...gData.counts });
            }
          } else if (activeTabRef.current === 'guide') {
            anyPrimaryFailed = true;
          }

          if (activeGuideDocsRes.status === 'fulfilled' && activeGuideDocsRes.value) {
            setActiveDocsForSupersede(
              safeList<GuideDoc>(activeGuideDocsRes.value.data, ['items', 'documents', 'data'])
            );
          }

          if (sourcesRes.status === 'fulfilled' && sourcesRes.value) {
            setGuideSources(
              safeList<GuideSource>(sourcesRes.value.data, ['items', 'sources', 'data'])
            );
          }

          if (unansweredRes.status === 'fulfilled' && unansweredRes.value) {
            setUnanswered(
              safeList<UnansweredQuery>(unansweredRes.value.data, ['items', 'queries', 'data'])
            );
          }

          if (digestRes.status === 'fulfilled' && digestRes.value?.data) {
            setDigestText(digestRes.value.data.morning_digest_text || '');
            setDigestTime(digestRes.value.data.generated_at || null);
          }
        }

        if (anyPrimaryFailed) {
          setError('Some AI control data could not be loaded. Pull down to retry.');
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setError(extractErrorMessage(err, 'Failed to load AI Agents hub.'));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [hasAIAccess, canAgentsTab, canApprovalsTab, canGuideTab]
  );

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  const fetchRef = useRef(fetchAll);
  fetchRef.current = fetchAll;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  // Targeted lightweight fetches for filter switches (no full-screen reload)
  const fetchApprovalsByStatus = useCallback(
    async (status: ApprovalStatusFilter) => {
      if (!canApprovalsTab) return;
      const seq = ++approvalsSeqRef.current;
      setApprovalsLoading(true);
      try {
        const res = await apiClient.get(
          `${ADMIN_ENDPOINTS.AI_APPROVALS.LIST}?status=${encodeURIComponent(status)}`
        );
        if (seq !== approvalsSeqRef.current) return;
        setApprovals(safeList<ApprovalItem>(res.data, ['approvals', 'items', 'data']));
      } catch (err) {
        if (seq !== approvalsSeqRef.current) return;
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Failed to load HITL approvals.'),
        });
      } finally {
        if (seq === approvalsSeqRef.current) {
          setApprovalsLoading(false);
        }
      }
    },
    [canApprovalsTab]
  );

  const fetchGuideApprovalsByStatus = useCallback(
    async (status: GuideDocStatus) => {
      if (!canGuideTab) return;
      const seq = ++guideDocsSeqRef.current;
      setGuideDocsLoading(true);
      try {
        const [res, activeRes] = await Promise.all([
          apiClient.get(
            `${ADMIN_ENDPOINTS.GUIDE.APPROVALS}?rule_status=${encodeURIComponent(status)}`
          ),
          apiClient.get(`${ADMIN_ENDPOINTS.GUIDE.APPROVALS}?rule_status=ACTIVE`),
        ]);
        if (seq !== guideDocsSeqRef.current) return;
        const gData = res.data || {};
        setGuideDocs(safeList<GuideDoc>(gData, ['items', 'documents', 'data']));
        if (gData.counts) {
          setDocCounts({ ...DEFAULT_DOC_COUNTS, ...gData.counts });
        }
        setActiveDocsForSupersede(
          safeList<GuideDoc>(activeRes.data, ['items', 'documents', 'data'])
        );
      } catch (err) {
        if (seq !== guideDocsSeqRef.current) return;
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Failed to load Propira Guide documents.'),
        });
      } finally {
        if (seq === guideDocsSeqRef.current) {
          setGuideDocsLoading(false);
        }
      }
    },
    [canGuideTab]
  );

  // ===== Tab 1 Handlers: Agents Control =====
  const submitAgentUpdate = useCallback(
    async (
      agentName: string,
      payload: {
        mode?: AgentMode;
        is_active?: boolean;
        active_mode?: string;
        rate_limit_per_hour?: number;
        reason?: string;
        confirm_live?: boolean;
      }
    ) => {
      setUpdatingAgent(agentName);
      setBanner(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.AI_AGENTS.UPDATE.replace(
          ':agent_name',
          encodeURIComponent(agentName)
        );
        const res = await apiClient.patch(endpoint, payload);
        const updated = res.data || {};
        setBanner({
          type: 'success',
          text: `${updated.display_name || updated.agent_name || agentName} is now ${
            updated.is_active ? `ACTIVE (${updated.mode})` : 'INACTIVE (DISABLED)'
          }.`,
        });
        await fetchAll(true);
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Failed to update agent configuration.'),
        });
      } finally {
        setUpdatingAgent(null);
      }
    },
    [fetchAll]
  );

  const handleToggleAgentActive = useCallback(
    (agent: AIAgentItem) => {
      if (!canManageAgents) return;
      if (agent.is_active) {
        submitAgentUpdate(agent.agent_name, {
          is_active: false,
          reason: 'Deactivated from Mobile AI Agents Hub',
        });
      } else {
        submitAgentUpdate(agent.agent_name, {
          is_active: true,
          active_mode: 'SHADOW',
          reason: 'Activated in safe SHADOW mode from Mobile AI Agents Hub',
        });
      }
    },
    [canManageAgents, submitAgentUpdate]
  );

  const handleSelectAgentMode = useCallback(
    (agent: AIAgentItem, nextMode: AgentMode) => {
      if (!canManageAgents || agent.mode === nextMode) return;
      if (nextMode === 'LIVE') {
        setTargetAgent(agent);
        setLiveReason('');
        setModalKind('live_confirm');
        return;
      }
      submitAgentUpdate(agent.agent_name, { mode: nextMode });
    },
    [canManageAgents, submitAgentUpdate]
  );

  const handleConfirmLiveMode = useCallback(async () => {
    if (!targetAgent) return;
    const trimmed = liveReason.trim();
    if (!trimmed) {
      Alert.alert('Reason Required', 'Please enter an audit reason before enabling LIVE mode.');
      return;
    }
    const agentName = targetAgent.agent_name;
    setModalKind(null);
    setTargetAgent(null);
    await submitAgentUpdate(agentName, {
      mode: 'LIVE',
      reason: trimmed,
      confirm_live: true,
    });
  }, [targetAgent, liveReason, submitAgentUpdate]);

  const openRateLimitPicker = useCallback(
    (agent: AIAgentItem) => {
      if (!canManageAgents) return;
      setTargetAgent(agent);
      setModalKind('rate_limit');
    },
    [canManageAgents]
  );

  const openLogsModal = useCallback(async (agent: AIAgentItem) => {
    const seq = ++logsSeqRef.current;
    setTargetAgent(agent);
    setAgentLogs([]);
    setLoadingLogs(true);
    setModalKind('agent_logs');
    try {
      const res = await apiClient.get(
        `${ADMIN_ENDPOINTS.AI_AGENTS.LOGS}?agent_name=${encodeURIComponent(agent.agent_name)}&limit=30`
      );
      if (seq !== logsSeqRef.current) return;
      setAgentLogs(safeList<ExecutionLogItem>(res.data, ['logs', 'items', 'data']));
    } catch {
      if (seq !== logsSeqRef.current) return;
      setAgentLogs([]);
    } finally {
      if (seq === logsSeqRef.current) {
        setLoadingLogs(false);
      }
    }
  }, []);

  // ===== Tab 2 Handlers: HITL Approvals =====
  const handleApprovalFilterChange = useCallback(
    (status: ApprovalStatusFilter) => {
      setApprovalStatusFilter(status);
      fetchApprovalsByStatus(status);
    },
    [fetchApprovalsByStatus]
  );

  const handleApprovalDecision = useCallback(
    async (item: ApprovalItem, decision: 'approve' | 'reject') => {
      if (!canApprovalsTab) return;
      setProcessingApprovalId(item.id);
      setBanner(null);
      try {
        const template =
          decision === 'approve'
            ? ADMIN_ENDPOINTS.AI_APPROVALS.APPROVE
            : ADMIN_ENDPOINTS.AI_APPROVALS.REJECT;
        const endpoint = template.replace(':id', encodeURIComponent(item.id));
        const note = (approvalNotes[item.id] || '').trim();
        await apiClient.post(endpoint, { review_note: note || undefined });
        setBanner({
          type: 'success',
          text:
            decision === 'approve'
              ? 'Action approved and safely applied to CRM.'
              : 'Action rejected. Lead remains unchanged.',
        });
        await Promise.all([
          fetchApprovalsByStatus(approvalStatusRef.current),
          canAgentsTab
            ? apiClient
                .get(ADMIN_ENDPOINTS.AI_AGENTS.LIST)
                .then((res) => {
                  if (res.data?.summary) {
                    setSummary({ ...DEFAULT_SUMMARY, ...res.data.summary });
                  }
                })
                .catch(() => {})
            : Promise.resolve(),
        ]);
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Failed to process approval decision.'),
        });
      } finally {
        setProcessingApprovalId(null);
      }
    },
    [canApprovalsTab, canAgentsTab, approvalNotes, fetchApprovalsByStatus]
  );

  // ===== Tab 3 Handlers: Propira Guide =====
  const handleDocStatusFilterChange = useCallback(
    (status: GuideDocStatus) => {
      setDocStatusFilter(status);
      fetchGuideApprovalsByStatus(status);
    },
    [fetchGuideApprovalsByStatus]
  );

  const openApproveDocModal = useCallback(
    (doc: GuideDoc) => {
      if (!canApproveGuideDocs) return;
      setEditingDoc(doc);
      setApproveTitle(doc.title || '');
      setApproveDept(doc.department || doc.category || '');
      setApproveSubject(doc.subject || doc.title || '');
      setApproveIssueDate(doc.issue_date || '');
      setApproveEffectiveDate(doc.effective_date || '');
      setApproveSupersedesId('');
      setApproveEditedText(doc.raw_extracted_text || '');
      setModalKind('guide_approve');
    },
    [canApproveGuideDocs]
  );

  const handleSubmitApproveDoc = useCallback(async () => {
    if (!canApproveGuideDocs || !editingDoc) return;
    if (!approveTitle.trim()) {
      Alert.alert('Title Required', 'Please enter a title before publishing.');
      return;
    }
    setSubmittingDoc(true);
    setBanner(null);
    try {
      const endpoint = ADMIN_ENDPOINTS.GUIDE.APPROVE.replace(
        ':id',
        encodeURIComponent(String(editingDoc.id))
      );
      await apiClient.post(endpoint, {
        title: approveTitle.trim(),
        department: approveDept.trim(),
        subject: approveSubject.trim(),
        issue_date: approveIssueDate.trim() || null,
        effective_date: approveEffectiveDate.trim() || null,
        supersedes_document_id: approveSupersedesId ? Number(approveSupersedesId) : null,
        edited_text: approveEditedText,
      });
      setModalKind(null);
      setEditingDoc(null);
      setBanner({
        type: 'success',
        text: `Approved & published "${approveTitle.trim()}" to Propira Property Guide.`,
      });
      await fetchGuideApprovalsByStatus(docStatusRef.current);
    } catch (err) {
      Alert.alert('Approval Failed', extractErrorMessage(err, 'Could not publish guide rule.'));
    } finally {
      setSubmittingDoc(false);
    }
  }, [
    canApproveGuideDocs,
    editingDoc,
    approveTitle,
    approveDept,
    approveSubject,
    approveIssueDate,
    approveEffectiveDate,
    approveSupersedesId,
    approveEditedText,
    fetchGuideApprovalsByStatus,
  ]);

  const handleRejectDoc = useCallback(
    (doc: GuideDoc) => {
      if (!canApproveGuideDocs) return;
      Alert.alert('Reject Document', `Reject "${doc.title}" from Propira Guide queue?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            setProcessingDocId(doc.id);
            try {
              const endpoint = ADMIN_ENDPOINTS.GUIDE.REJECT.replace(
                ':id',
                encodeURIComponent(String(doc.id))
              );
              await apiClient.post(endpoint);
              setBanner({ type: 'success', text: 'Document rejected.' });
              await fetchGuideApprovalsByStatus(docStatusRef.current);
            } catch (err) {
              setBanner({
                type: 'error',
                text: extractErrorMessage(err, 'Failed to reject document.'),
              });
            } finally {
              setProcessingDocId(null);
            }
          },
        },
      ]);
    },
    [canApproveGuideDocs, fetchGuideApprovalsByStatus]
  );

  const handleSupersedeDoc = useCallback(
    (doc: GuideDoc) => {
      if (!canApproveGuideDocs) return;
      Alert.alert(
        'Mark Superseded',
        `Mark "${doc.title}" as SUPERSEDED? It will remain archived and stop appearing in answers.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Mark Superseded',
            style: 'destructive',
            onPress: async () => {
              setProcessingDocId(doc.id);
              try {
                const endpoint = ADMIN_ENDPOINTS.GUIDE.SUPERSEDE.replace(
                  ':id',
                  encodeURIComponent(String(doc.id))
                );
                await apiClient.post(endpoint);
                setBanner({
                  type: 'success',
                  text: 'Rule marked as SUPERSEDED.',
                });
                await fetchGuideApprovalsByStatus(docStatusRef.current);
              } catch (err) {
                setBanner({
                  type: 'error',
                  text: extractErrorMessage(err, 'Failed to supersede rule.'),
                });
              } finally {
                setProcessingDocId(null);
              }
            },
          },
        ]
      );
    },
    [canApproveGuideDocs, fetchGuideApprovalsByStatus]
  );

  const handleToggleGuideSource = useCallback(
    async (src: GuideSource) => {
      if (!canManageAgents) return;
      setTogglingSourceId(src.id);
      try {
        const endpoint = ADMIN_ENDPOINTS.GUIDE.SOURCE_DETAIL.replace(
          ':id',
          encodeURIComponent(String(src.id))
        );
        await apiClient.patch(endpoint, { is_active: !src.is_active });
        setGuideSources((prev) =>
          prev.map((s) => (s.id === src.id ? { ...s, is_active: !s.is_active } : s))
        );
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Could not update source status.'),
        });
      } finally {
        setTogglingSourceId(null);
      }
    },
    [canManageAgents]
  );

  const handleTriggerCrawl = useCallback(
    async (sourceCodes?: string[]) => {
      if (!canManageAgents) return;
      const key = sourceCodes && sourceCodes.length > 0 ? sourceCodes[0] : 'ALL_ACTIVE';
      setCrawlingKey(key);
      setBanner(null);
      try {
        const res = await apiClient.post(ADMIN_ENDPOINTS.GUIDE.CRAWL_RUN, {
          source_codes: sourceCodes || null,
          force: true,
        });
        const data = res.data || {};
        setBanner({
          type: 'success',
          text: `Crawl complete (${data.mode || 'RUN'}): Checked ${data.sources_checked ?? 0} source(s), ${data.new_items_found ?? 0} new, ${data.skipped_duplicates ?? 0} duplicates.`,
        });
        const sourcesRes = await apiClient.get(ADMIN_ENDPOINTS.GUIDE.SOURCES);
        setGuideSources(
          safeList<GuideSource>(sourcesRes.data, ['items', 'sources', 'data'])
        );
        await fetchGuideApprovalsByStatus(docStatusRef.current);
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Guide crawl failed.'),
        });
      } finally {
        setCrawlingKey(null);
      }
    },
    [canManageAgents, fetchGuideApprovalsByStatus]
  );

  const handleGenerateDigest = useCallback(async () => {
    if (!canManageAgents) return;
    setGeneratingDigest(true);
    setBanner(null);
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.GUIDE.DIGEST_GENERATE);
      const data = res.data || {};
      setDigestText(data.morning_digest_text || '');
      setDigestTime(data.generated_at || null);
      setBanner({ type: 'success', text: 'Fresh Morning Digest generated.' });
    } catch (err) {
      setBanner({
        type: 'error',
        text: extractErrorMessage(err, 'Failed to generate digest.'),
      });
    } finally {
      setGeneratingDigest(false);
    }
  }, [canManageAgents]);

  const handleMarkUnansweredStatus = useCallback(
    async (id: number, statusVal: 'ANSWERED' | 'DISMISSED') => {
      if (!canManageAgents) return;
      setUpdatingQueryId(id);
      try {
        const endpoint = ADMIN_ENDPOINTS.GUIDE.UNANSWERED_DETAIL.replace(
          ':id',
          encodeURIComponent(String(id))
        );
        await apiClient.patch(endpoint, { status: statusVal });
        setUnanswered((prev) =>
          prev.map((q) => (q.id === id ? { ...q, status: statusVal } : q))
        );
      } catch (err) {
        setBanner({
          type: 'error',
          text: extractErrorMessage(err, 'Failed to update query status.'),
        });
      } finally {
        setUpdatingQueryId(null);
      }
    },
    [canManageAgents]
  );

  // ===== Derived Data =====
  const agentCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(agents.map((a) => a.category || 'General')))],
    [agents]
  );

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    return agents.filter((a) => {
      if (agentCategoryFilter !== 'ALL' && a.category !== agentCategoryFilter) return false;
      if (agentStatusFilter === 'ACTIVE' && !a.is_active) return false;
      if (agentStatusFilter === 'INACTIVE' && a.is_active) return false;
      if (agentStatusFilter === 'SHADOW' && a.mode !== 'SHADOW') return false;
      if (agentStatusFilter === 'LIVE' && a.mode !== 'LIVE') return false;
      if (!q) return true;
      return (
        a.display_name.toLowerCase().includes(q) ||
        a.agent_name.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q) ||
        (a.channel || '').toLowerCase().includes(q)
      );
    });
  }, [agents, agentCategoryFilter, agentStatusFilter, agentSearch]);

  const filteredApprovals = useMemo(() => {
    const q = approvalSearch.trim().toLowerCase();
    if (!q) return approvals;
    return approvals.filter(
      (item) =>
        item.action_type.toLowerCase().includes(q) ||
        item.agent_name.toLowerCase().includes(q) ||
        (item.lead_id || '').toLowerCase().includes(q) ||
        JSON.stringify(item.proposed_payload || {}).toLowerCase().includes(q)
    );
  }, [approvals, approvalSearch]);

  const filteredGuideDocs = useMemo(() => {
    const q = guideDocSearch.trim().toLowerCase();
    if (!q) return guideDocs;
    return guideDocs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        (d.department || '').toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q) ||
        (d.subject || '').toLowerCase().includes(q)
    );
  }, [guideDocs, guideDocSearch]);

  const filteredGuideSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return guideSources.filter((s) => {
      if (sourceModeFilter !== 'ALL' && s.mode !== sourceModeFilter) return false;
      if (sourceExtraFilter === 'PHASE1' && !s.is_priority_phase1) return false;
      if (sourceExtraFilter === 'NEEDS_CHECK' && s.health_status === 'OK') return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.url.toLowerCase().includes(q)
      );
    });
  }, [guideSources, sourceModeFilter, sourceExtraFilter, sourceSearch]);

  const filteredUnanswered = useMemo(() => {
    if (unansweredFilter === 'ALL') return unanswered;
    return unanswered.filter((q) => q.status === unansweredFilter);
  }, [unanswered, unansweredFilter]);

  const openUnansweredCount = useMemo(
    () => unanswered.filter((q) => q.status === 'OPEN').length,
    [unanswered]
  );

  // ===== Filter Chip Definitions =====
  const mainTabChips = useMemo<FilterChipItem[]>(() => {
    const items: FilterChipItem[] = [];
    if (canAgentsTab) {
      items.push({ key: 'agents', label: 'Agents Control', count: summary.total || agents.length });
    }
    if (canApprovalsTab) {
      items.push({
        key: 'approvals',
        label: 'HITL Approvals',
        count: summary.pending_approvals || undefined,
      });
    }
    if (canGuideTab) {
      items.push({
        key: 'guide',
        label: 'Propira Guide',
        count: docCounts.PENDING_APPROVAL || undefined,
      });
    }
    return items;
  }, [
    canAgentsTab,
    canApprovalsTab,
    canGuideTab,
    summary.total,
    summary.pending_approvals,
    agents.length,
    docCounts.PENDING_APPROVAL,
  ]);

  const agentStatusChips = useMemo<FilterChipItem[]>(
    () => [
      { key: 'ALL', label: 'All', count: agents.length },
      { key: 'ACTIVE', label: 'Active', count: summary.active },
      { key: 'SHADOW', label: 'Shadow', count: summary.shadow },
      { key: 'LIVE', label: 'Live', count: summary.live },
      { key: 'INACTIVE', label: 'Disabled', count: summary.disabled },
    ],
    [agents.length, summary]
  );

  const approvalStatusChips = useMemo<FilterChipItem[]>(
    () => [
      { key: 'PENDING', label: 'Pending' },
      { key: 'APPROVED', label: 'Approved' },
      { key: 'REJECTED', label: 'Rejected' },
      { key: 'ALL', label: 'All' },
    ],
    []
  );

  const guideSubTabChips = useMemo<FilterChipItem[]>(
    () => [
      { key: 'approvals', label: 'Documents', count: docCounts.PENDING_APPROVAL },
      { key: 'sources', label: 'Sources', count: guideSources.length },
      { key: 'unanswered', label: 'Unanswered', count: openUnansweredCount },
      { key: 'digest', label: 'Digest' },
    ],
    [docCounts.PENDING_APPROVAL, guideSources.length, openUnansweredCount]
  );

  const guideDocStatusChips = useMemo<FilterChipItem[]>(
    () => [
      { key: 'PENDING_APPROVAL', label: 'Pending', count: docCounts.PENDING_APPROVAL },
      { key: 'ACTIVE', label: 'Active', count: docCounts.ACTIVE },
      { key: 'SUPERSEDED', label: 'Superseded', count: docCounts.SUPERSEDED },
      { key: 'REJECTED', label: 'Rejected', count: docCounts.REJECTED },
    ],
    [docCounts]
  );

  const openUrlSafe = useCallback(async (url?: string | null) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot Open Link', 'Unable to open the external URL on this device.');
    }
  }, []);

  // ===== Renderers =====
  const renderAgentCard = useCallback(
    ({ item }: { item: AIAgentItem }) => {
      const isUpdating = updatingAgent === item.agent_name;
      const modeLabel = item.mode === 'DISABLED' ? 'INACTIVE' : item.mode;
      const totalRuns = item.metrics?.total_runs ?? 0;
      const successRuns = item.metrics?.success_runs ?? 0;

      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleBlock}>
              <View style={styles.badgeRow}>
                <View style={styles.categoryChip}>
                  <Text style={styles.categoryChipText}>{item.category || 'General'}</Text>
                </View>
                <StatusBadge label={modeLabel} tone={getAgentModeTone(item.mode)} size="sm" />
                {item.requires_hitl ? (
                  <View style={styles.hitlChip}>
                    <Text style={styles.hitlChipText}>HITL Guard</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.cardTitle}>{item.display_name}</Text>
              <Text style={styles.cardMetaMono}>{item.channel || item.agent_name}</Text>
            </View>

            <View style={styles.switchCol}>
              {isUpdating ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Switch
                  value={item.is_active}
                  disabled={!canManageAgents || isUpdating}
                  onValueChange={() => handleToggleAgentActive(item)}
                  trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
                  thumbColor={item.is_active ? colors.primary : '#F8FAFC'}
                />
              )}
              <Text style={[styles.switchLabel, item.is_active && styles.switchLabelActive]}>
                {item.is_active ? 'Active' : 'Off'}
              </Text>
            </View>
          </View>

          {item.description ? <Text style={styles.cardDesc}>{item.description}</Text> : null}

          <View style={styles.modeSection}>
            <Text style={styles.sectionMiniLabel}>OPERATING MODE</Text>
            <View style={styles.modeSegmentWrap}>
              {(['DISABLED', 'SHADOW', 'LIVE'] as AgentMode[]).map((modeOption) => {
                const selected = item.mode === modeOption;
                const label =
                  modeOption === 'DISABLED'
                    ? 'Inactive'
                    : modeOption === 'SHADOW'
                    ? 'Shadow'
                    : 'Live';
                return (
                  <TouchableOpacity
                    key={modeOption}
                    activeOpacity={0.8}
                    disabled={!canManageAgents || isUpdating}
                    onPress={() => handleSelectAgentMode(item, modeOption)}
                    style={[
                      styles.modeSegmentBtn,
                      selected &&
                        (modeOption === 'LIVE'
                          ? styles.modeSegmentLive
                          : modeOption === 'SHADOW'
                          ? styles.modeSegmentShadow
                          : styles.modeSegmentDisabled),
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeSegmentText,
                        selected &&
                          (modeOption === 'SHADOW'
                            ? styles.modeSegmentTextDark
                            : styles.modeSegmentTextLight),
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.cardFooterRow}>
            <TouchableOpacity
              activeOpacity={0.78}
              disabled={!canManageAgents || isUpdating}
              onPress={() => openRateLimitPicker(item)}
              style={styles.metaPillBtn}
            >
              <ZapIcon size={13} color={colors.textSecondary} />
              <Text style={styles.metaPillText}>
                Limit: {item.rate_limit_per_hour}/hr
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => openLogsModal(item)}
              style={styles.metaPillBtn}
            >
              <FileTextIcon size={13} color={colors.primary} />
              <Text style={[styles.metaPillText, { color: colors.textPrimary }]}>
                Logs ({totalRuns} • {successRuns} ok)
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [
      updatingAgent,
      canManageAgents,
      handleToggleAgentActive,
      handleSelectAgentMode,
      openRateLimitPicker,
      openLogsModal,
    ]
  );

  const renderApprovalCard = useCallback(
    ({ item }: { item: ApprovalItem }) => {
      const isProcessing = processingApprovalId === item.id;
      const payloadEntries = Object.entries(item.proposed_payload || {});

      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleBlock}>
              <View style={styles.badgeRow}>
                <View style={styles.actionTypeChip}>
                  <Text style={styles.actionTypeText}>{item.action_type}</Text>
                </View>
                <StatusBadge label={item.status} size="sm" />
              </View>
              <Text style={styles.cardMetaMono}>{item.agent_name}</Text>
            </View>

            <View style={styles.timeCol}>
              <ClockIcon size={12} color={colors.textMuted} />
              <Text style={styles.timeText}>{formatRelativeDate(item.requested_at)}</Text>
            </View>
          </View>

          {item.lead_id ? (
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => navigation.navigate('LeadDetail', { leadId: item.lead_id as string })}
              style={styles.leadLinkPill}
            >
              <Text style={styles.leadLinkText}>Lead #{item.lead_id}</Text>
              <ChevronRightIcon size={14} color={colors.primary} />
            </TouchableOpacity>
          ) : null}

          <View style={styles.payloadBox}>
            {payloadEntries.length > 0 ? (
              payloadEntries.map(([k, v]) => (
                <View key={k} style={styles.payloadRow}>
                  <Text style={styles.payloadKey}>{k}:</Text>
                  <Text style={styles.payloadVal} numberOfLines={3}>
                    {typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—')}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.payloadVal}>{JSON.stringify(item.proposed_payload || {})}</Text>
            )}
          </View>

          {item.status === 'PENDING' ? (
            canApprovalsTab ? (
              <View style={styles.approvalActionWrap}>
                <TextInput
                  value={approvalNotes[item.id] || ''}
                  onChangeText={(txt) =>
                    setApprovalNotes((prev) => ({ ...prev, [item.id]: txt }))
                  }
                  placeholder="Optional manager review note..."
                  placeholderTextColor={colors.textMuted}
                  style={styles.inlineInput}
                />
                <View style={styles.dualBtnRow}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    disabled={isProcessing}
                    onPress={() => handleApprovalDecision(item, 'approve')}
                    style={[styles.primaryBtn, { flex: 1 }, isProcessing && styles.btnDisabled]}
                  >
                    {isProcessing ? (
                      <ActivityIndicator size="small" color={colors.textWhite} />
                    ) : (
                      <>
                        <CheckCircleIcon size={15} color={colors.textWhite} />
                        <Text style={styles.primaryBtnText}>Approve & Apply</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    disabled={isProcessing}
                    onPress={() => handleApprovalDecision(item, 'reject')}
                    style={[styles.dangerOutlineBtn, isProcessing && styles.btnDisabled]}
                  >
                    <Text style={styles.dangerOutlineBtnText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null
          ) : (
            <View style={styles.reviewedFooter}>
              <Text style={styles.reviewedText}>
                Reviewed by {item.reviewed_by || 'Manager'}
                {item.reviewed_at ? ` • ${formatRelativeDate(item.reviewed_at)}` : ''}
                {item.review_note ? ` — "${item.review_note}"` : ''}
              </Text>
            </View>
          )}
        </View>
      );
    },
    [
      processingApprovalId,
      canApprovalsTab,
      approvalNotes,
      navigation,
      handleApprovalDecision,
    ]
  );

  const renderGuideDocCard = useCallback(
    ({ item }: { item: GuideDoc }) => {
      const busy = processingDocId === item.id;
      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleBlock}>
              <View style={styles.badgeRow}>
                <StatusBadge
                  label={item.rule_status.replace('_', ' ')}
                  tone={getGuideDocTone(item.rule_status)}
                  size="sm"
                />
                <View style={styles.categoryChip}>
                  <Text style={styles.categoryChipText}>
                    {item.department || item.category}
                  </Text>
                </View>
                {item.ocr_used ? (
                  <View style={styles.hitlChip}>
                    <Text style={styles.hitlChipText}>Hindi OCR</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
            </View>
          </View>

          <View style={styles.metaLineRow}>
            <Text style={styles.metaLineText}>
              Issue: {item.issue_date || 'N/A'} • Chunks: {item.chunk_count ?? 0}
            </Text>
            <Text style={styles.metaLineText}>{formatRelativeDate(item.created_at)}</Text>
          </View>

          {item.source_url ? (
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => openUrlSafe(item.source_url)}
              style={styles.sourceLinkBtn}
            >
              <Text style={styles.sourceLinkText} numberOfLines={1}>
                Official Source: {item.source_url}
              </Text>
            </TouchableOpacity>
          ) : null}

          {canApproveGuideDocs && item.rule_status === 'PENDING_APPROVAL' ? (
            <View style={styles.dualBtnRow}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={() => openApproveDocModal(item)}
                style={[styles.successBtn, { flex: 1 }, busy && styles.btnDisabled]}
              >
                <CheckCircleIcon size={14} color={colors.textWhite} />
                <Text style={styles.primaryBtnText}>Review & Approve</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={() => handleRejectDoc(item)}
                style={[styles.dangerOutlineBtn, busy && styles.btnDisabled]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.dangerOutlineBtnText}>Reject</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          {canApproveGuideDocs && item.rule_status === 'ACTIVE' ? (
            <TouchableOpacity
              activeOpacity={0.82}
              disabled={busy}
              onPress={() => handleSupersedeDoc(item)}
              style={[styles.warningOutlineBtn, busy && styles.btnDisabled]}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#B45309" />
              ) : (
                <Text style={styles.warningOutlineBtnText}>Mark Superseded (Old)</Text>
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      );
    },
    [
      canApproveGuideDocs,
      processingDocId,
      openUrlSafe,
      openApproveDocModal,
      handleRejectDoc,
      handleSupersedeDoc,
    ]
  );

  const renderGuideSourceCard = useCallback(
    ({ item }: { item: GuideSource }) => {
      const canCrawl = item.mode === 'MONITOR_A' || item.mode === 'ONE_TIME_B';
      const isCrawlingThis = crawlingKey === item.code;
      const isToggling = togglingSourceId === item.id;

      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleBlock}>
              <View style={styles.badgeRow}>
                <View style={styles.categoryChip}>
                  <Text style={styles.categoryChipText}>
                    {SOURCE_MODE_LABELS[item.mode] || item.mode}
                  </Text>
                </View>
                <StatusBadge
                  label={item.health_status || 'UNKNOWN'}
                  tone={item.health_status === 'OK' ? 'success' : 'warning'}
                  size="sm"
                />
                {item.is_priority_phase1 ? (
                  <View style={styles.phaseChip}>
                    <Text style={styles.phaseChipText}>Phase 1</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardMetaMono}>
                {item.department} • {item.frequency}
              </Text>
            </View>

            <View style={styles.switchCol}>
              {isToggling ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Switch
                  value={item.is_active}
                  disabled={!canManageAgents || isToggling}
                  onValueChange={() => handleToggleGuideSource(item)}
                  trackColor={{ false: '#CBD5E1', true: '#BBF7D0' }}
                  thumbColor={item.is_active ? colors.success : '#F8FAFC'}
                />
              )}
              <Text style={styles.switchLabel}>{item.is_active ? 'Enabled' : 'Paused'}</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => openUrlSafe(item.url)}
            style={styles.sourceLinkBtn}
          >
            <Text style={styles.sourceLinkText} numberOfLines={1}>
              {item.url}
            </Text>
          </TouchableOpacity>

          {item.last_error ? (
            <View style={styles.warnInlineBox}>
              <AlertCircleIcon size={14} color="#B45309" />
              <Text style={styles.warnInlineText}>{item.last_error}</Text>
            </View>
          ) : null}

          <View style={styles.cardFooterRow}>
            <Text style={styles.metaLineText}>
              Checked: {formatRelativeDate(item.last_checked_at)}
            </Text>
            {canManageAgents && canCrawl ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={crawlingKey !== null}
                onPress={() => handleTriggerCrawl([item.code])}
                style={[styles.metaPillBtn, crawlingKey !== null && styles.btnDisabled]}
              >
                {isCrawlingThis ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <RotateCcwIcon size={13} color={colors.primary} />
                )}
                <Text style={[styles.metaPillText, { color: colors.primary }]}>Check Now</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      );
    },
    [
      canManageAgents,
      crawlingKey,
      togglingSourceId,
      handleToggleGuideSource,
      openUrlSafe,
      handleTriggerCrawl,
    ]
  );

  const renderUnansweredCard = useCallback(
    ({ item }: { item: UnansweredQuery }) => {
      const busy = updatingQueryId === item.id;
      return (
        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleBlock}>
              <View style={styles.badgeRow}>
                <StatusBadge
                  label={item.status}
                  tone={
                    item.status === 'ANSWERED'
                      ? 'success'
                      : item.status === 'OPEN'
                      ? 'warning'
                      : 'neutral'
                  }
                  size="sm"
                />
                {item.detected_language ? (
                  <View style={styles.categoryChip}>
                    <Text style={styles.categoryChipText}>{item.detected_language}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardTitle}>{item.query_text}</Text>
            </View>
          </View>

          <Text style={styles.metaLineText}>
            Reason: {item.reason}
            {item.user_name ? ` • ${item.user_name}` : ''}
            {item.user_phone ? ` (${item.user_phone})` : ''}
            {item.created_at ? ` • ${formatRelativeDate(item.created_at)}` : ''}
          </Text>

          {canManageAgents && item.status === 'OPEN' ? (
            <View style={styles.dualBtnRow}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={() => handleMarkUnansweredStatus(item.id, 'ANSWERED')}
                style={[styles.successBtn, { flex: 1 }, busy && styles.btnDisabled]}
              >
                <CheckCircleIcon size={14} color={colors.textWhite} />
                <Text style={styles.primaryBtnText}>Mark Answered</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busy}
                onPress={() => handleMarkUnansweredStatus(item.id, 'DISMISSED')}
                style={[styles.secondaryBtn, busy && styles.btnDisabled]}
              >
                <Text style={styles.secondaryBtnText}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      );
    },
    [canManageAgents, updatingQueryId, handleMarkUnansweredStatus]
  );

  // ===== Restricted Access State =====
  if (!hasAIAccess || availableTabs.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={colors.primaryDark} />
        <ScreenHeader
          title="AI Agents & HITL"
          subtitle="Agents control, approvals & guide"
          showBack
          onBack={() => navigation.goBack()}
          variant="brand"
        />
        <EmptyState
          title="Access Restricted"
          description="Your role does not have permission to access AI Agents, HITL Approvals, or Propira Guide."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
        />
      </View>
    );
  }

  const headerRightAction = (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => fetchAll(true)}
      style={styles.headerRefreshBtn}
      accessibilityLabel="Refresh AI Hub"
    >
      <RotateCcwIcon size={18} color={colors.textWhite} />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primaryDark} />

      <ScreenHeader
        title="AI Agents & HITL"
        subtitle={`${summary.active} active • ${summary.pending_approvals} pending approvals`}
        showBack
        onBack={() => navigation.goBack()}
        variant="brand"
        rightAction={headerRightAction}
      />

      {/* Primary Permission-Gated Tab Bar */}
      <View style={styles.tabBarWrap}>
        <FilterChipBar
          items={mainTabChips}
          selectedKey={activeTab}
          onSelect={(key) => setActiveTab(key as MainTabKey)}
        />
      </View>

      {/* Banners */}
      {banner ? (
        <View
          style={[
            styles.bannerBox,
            banner.type === 'success' ? styles.successBanner : styles.errorBanner,
          ]}
        >
          {banner.type === 'success' ? (
            <CheckCircleIcon size={16} color={colors.success} />
          ) : (
            <AlertCircleIcon size={16} color={colors.primary} />
          )}
          <Text
            style={[
              styles.bannerText,
              { color: banner.type === 'success' ? '#15803D' : '#B91C1C' },
            ]}
            numberOfLines={3}
          >
            {banner.text}
          </Text>
          <TouchableOpacity onPress={() => setBanner(null)} hitSlop={8}>
            <Text style={styles.bannerDismiss}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {error ? (
        <View style={[styles.bannerBox, styles.errorBanner]}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={[styles.bannerText, { color: '#B91C1C' }]} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity onPress={() => fetchAll(true)} hitSlop={8}>
            <RotateCcwIcon size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading AI Control Hub...</Text>
        </View>
      ) : activeTab === 'agents' ? (
        <FlatList
          data={filteredAgents}
          keyExtractor={(item) => item.agent_name || String(item.id)}
          renderItem={renderAgentCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAll(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderBlock}>
              {/* WhatsApp Status Card */}
              <View style={styles.waCard}>
                <View style={styles.waHeaderRow}>
                  <View style={styles.waIconWrap}>
                    <MessageSquareIcon size={20} color="#16A34A" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.waTitle}>Meta WhatsApp Cloud API</Text>
                    <Text style={styles.waSubtitle}>
                      {waStatus?.configured
                        ? `Live (${waStatus.api_version || 'v19'}) • ID: ${waStatus.phone_number_id_masked || 'Configured'}`
                        : 'Mock / Setup Mode • Configure Meta token on server'}
                    </Text>
                  </View>
                  <StatusBadge
                    label={waStatus?.configured ? 'LIVE' : 'MOCK'}
                    tone={waStatus?.configured ? 'success' : 'warning'}
                    size="sm"
                  />
                </View>

                <View style={styles.waMetricsRow}>
                  <Text style={styles.waMetricText}>
                    Total: {waStatus?.message_counts?.total ?? 0}
                  </Text>
                  <Text style={styles.waMetricText}>
                    Delivered: {waStatus?.message_counts?.delivered ?? 0}
                  </Text>
                  <Text style={styles.waMetricText}>
                    HMAC: {waStatus?.webhook_signature_configured ? 'Verified' : 'Dev'}
                  </Text>
                </View>

                {canWhatsAppInbox ? (
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => navigation.navigate('WhatsAppInbox')}
                    style={styles.waInboxBtn}
                  >
                    <Text style={styles.waInboxBtnText}>Open WhatsApp Team Inbox</Text>
                    <ChevronRightIcon size={16} color={colors.textWhite} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Summary KPIs */}
              <View style={styles.statsRow}>
                <StatCard
                  label="Active"
                  value={summary.active}
                  subtitle={`${summary.total || agents.length} total`}
                  accentColor={colors.success}
                  style={styles.statCardItem}
                />
                <StatCard
                  label="Shadow"
                  value={summary.shadow}
                  subtitle={`${summary.live} live`}
                  accentColor={colors.gold}
                  style={styles.statCardItem}
                />
                <StatCard
                  label="HITL Queue"
                  value={summary.pending_approvals}
                  subtitle="Pending"
                  accentColor={colors.primary}
                  onPress={canApprovalsTab ? () => setActiveTab('approvals') : undefined}
                  style={styles.statCardItem}
                />
              </View>

              <SearchBar
                value={agentSearch}
                onChangeText={setAgentSearch}
                placeholder="Search agents by name, channel, role..."
              />

              <FilterChipBar
                items={agentStatusChips}
                selectedKey={agentStatusFilter}
                onSelect={(k) => setAgentStatusFilter(k as AgentStatusFilter)}
                contentContainerStyle={styles.subChipRow}
              />

              {agentCategories.length > 2 ? (
                <FilterChipBar
                  items={agentCategories.map((c) => ({ key: c, label: c === 'ALL' ? 'All Categories' : c }))}
                  selectedKey={agentCategoryFilter}
                  onSelect={setAgentCategoryFilter}
                  contentContainerStyle={styles.subChipRow}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No AI Agents Match"
              description="Adjust your search or status filter to view agents."
              icon={<SparklesIcon size={24} color={colors.primary} />}
            />
          }
        />
      ) : activeTab === 'approvals' ? (
        <FlatList
          data={filteredApprovals}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderApprovalCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing || approvalsLoading}
              onRefresh={() => fetchApprovalsByStatus(approvalStatusFilter)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderBlock}>
              <SearchBar
                value={approvalSearch}
                onChangeText={setApprovalSearch}
                placeholder="Search action type, agent, lead ID..."
              />
              <FilterChipBar
                items={approvalStatusChips}
                selectedKey={approvalStatusFilter}
                onSelect={(k) => handleApprovalFilterChange(k as ApprovalStatusFilter)}
                contentContainerStyle={styles.subChipRow}
              />
              {approvalsLoading ? (
                <View style={styles.inlineLoader}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.inlineLoaderText}>Updating approvals queue...</Text>
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title={`No ${approvalStatusFilter.toLowerCase()} approvals`}
              description="Sensitive AI proposals (such as marking a lead lost or overriding pricing) appear here for sign-off."
              icon={<ShieldCheckIcon size={26} color={colors.success} />}
            />
          }
        />
      ) : (
        /* TAB 3: PROPIRA GUIDE */
        <View style={{ flex: 1 }}>
          {/* Guide Sub-tab Bar & Crawl Trigger */}
          <View style={styles.guideHeaderBar}>
            <FilterChipBar
              items={guideSubTabChips}
              selectedKey={guideSubTab}
              onSelect={(k) => setGuideSubTab(k as GuideSubTabKey)}
              contentContainerStyle={styles.subChipRow}
            />
            {canManageAgents ? (
              <View style={styles.guideQuickActions}>
                <TouchableOpacity
                  activeOpacity={0.82}
                  disabled={crawlingKey !== null}
                  onPress={() => handleTriggerCrawl()}
                  style={[styles.primaryBtnSm, crawlingKey !== null && styles.btnDisabled]}
                >
                  {crawlingKey === 'ALL_ACTIVE' ? (
                    <ActivityIndicator size="small" color={colors.textWhite} />
                  ) : (
                    <ZapIcon size={13} color={colors.textWhite} />
                  )}
                  <Text style={styles.primaryBtnSmText}>
                    {crawlingKey === 'ALL_ACTIVE' ? 'Crawling...' : 'Run Crawlers'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.82}
                  disabled={generatingDigest}
                  onPress={handleGenerateDigest}
                  style={[styles.darkBtnSm, generatingDigest && styles.btnDisabled]}
                >
                  {generatingDigest ? (
                    <ActivityIndicator size="small" color={colors.textWhite} />
                  ) : (
                    <SparklesIcon size={13} color={colors.textWhite} />
                  )}
                  <Text style={styles.primaryBtnSmText}>
                    {generatingDigest ? 'Generating...' : 'New Digest'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {guideSubTab === 'approvals' ? (
            <FlatList
              data={filteredGuideDocs}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderGuideDocCard}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(insets.bottom, 20) + 12 },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing || guideDocsLoading}
                  onRefresh={() => fetchGuideApprovalsByStatus(docStatusFilter)}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
              ListHeaderComponent={
                <View style={styles.listHeaderBlock}>
                  <SearchBar
                    value={guideDocSearch}
                    onChangeText={setGuideDocSearch}
                    placeholder="Search guide documents by title or department..."
                  />
                  <FilterChipBar
                    items={guideDocStatusChips}
                    selectedKey={docStatusFilter}
                    onSelect={(k) => handleDocStatusFilterChange(k as GuideDocStatus)}
                    contentContainerStyle={styles.subChipRow}
                  />
                  {guideDocsLoading ? (
                    <View style={styles.inlineLoader}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.inlineLoaderText}>Loading documents...</Text>
                    </View>
                  ) : null}
                </View>
              }
              ListEmptyComponent={
                <EmptyState
                  title="No Guide Documents"
                  description={`No documents found in ${docStatusFilter.replace('_', ' ')} status.`}
                  icon={<FileTextIcon size={24} color={colors.primary} />}
                />
              }
            />
          ) : guideSubTab === 'sources' ? (
            <FlatList
              data={filteredGuideSources}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderGuideSourceCard}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(insets.bottom, 20) + 12 },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => fetchAll(true)}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
              ListHeaderComponent={
                <View style={styles.listHeaderBlock}>
                  <SearchBar
                    value={sourceSearch}
                    onChangeText={setSourceSearch}
                    placeholder="Search government portals & departments..."
                  />
                  <FilterChipBar
                    items={[
                      { key: 'ALL', label: 'All Modes' },
                      { key: 'MONITOR_A', label: 'A: Monitor' },
                      { key: 'ONE_TIME_B', label: 'B: One-Time' },
                      { key: 'LIVE_LINK_C', label: 'C: Live Link' },
                      { key: 'MANUAL_D', label: 'D: Manual' },
                    ]}
                    selectedKey={sourceModeFilter}
                    onSelect={(k) => setSourceModeFilter(k as GuideSourceModeFilter)}
                    contentContainerStyle={styles.subChipRow}
                  />
                  <FilterChipBar
                    items={[
                      { key: 'ALL', label: 'All Health' },
                      { key: 'PHASE1', label: 'Phase 1 Priority' },
                      { key: 'NEEDS_CHECK', label: 'Needs Check' },
                    ]}
                    selectedKey={sourceExtraFilter}
                    onSelect={(k) => setSourceExtraFilter(k as GuideSourceExtraFilter)}
                    contentContainerStyle={styles.subChipRow}
                  />
                </View>
              }
              ListEmptyComponent={
                <EmptyState
                  title="No Sources Found"
                  description="Try clearing the mode or search filter."
                  icon={<LayersIcon size={24} color={colors.textSecondary} />}
                />
              }
            />
          ) : guideSubTab === 'unanswered' ? (
            <FlatList
              data={filteredUnanswered}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderUnansweredCard}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(insets.bottom, 20) + 12 },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => fetchAll(true)}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
              ListHeaderComponent={
                <View style={styles.listHeaderBlock}>
                  <FilterChipBar
                    items={[
                      { key: 'ALL', label: 'All', count: unanswered.length },
                      { key: 'OPEN', label: 'Open', count: openUnansweredCount },
                      { key: 'ANSWERED', label: 'Answered' },
                      { key: 'DISMISSED', label: 'Dismissed' },
                    ]}
                    selectedKey={unansweredFilter}
                    onSelect={(k) => setUnansweredFilter(k as UnansweredFilter)}
                    contentContainerStyle={styles.subChipRow}
                  />
                </View>
              }
              ListEmptyComponent={
                <EmptyState
                  title="No Unanswered Queries"
                  description="All user queries in Propira Property Guide have been addressed."
                  icon={<CheckCircleIcon size={26} color={colors.success} />}
                />
              }
            />
          ) : (
            /* DIGEST SUB-TAB */
            <ScrollView
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: Math.max(insets.bottom, 20) + 12 },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => fetchAll(true)}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              }
            >
              <View style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View style={styles.cardTitleBlock}>
                    <Text style={styles.cardTitle}>Daily Morning Summary</Text>
                    <Text style={styles.metaLineText}>
                      {digestTime
                        ? `Generated ${formatRelativeDate(digestTime)}`
                        : 'No digest generated yet'}
                    </Text>
                  </View>
                  {canManageAgents ? (
                    <TouchableOpacity
                      activeOpacity={0.82}
                      disabled={generatingDigest}
                      onPress={handleGenerateDigest}
                      style={[styles.darkBtnSm, generatingDigest && styles.btnDisabled]}
                    >
                      <RotateCcwIcon size={13} color={colors.textWhite} />
                      <Text style={styles.primaryBtnSmText}>Refresh</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <View style={styles.digestBox}>
                  <Text style={styles.digestText}>
                    {digestText ||
                      (canManageAgents
                        ? 'Tap "New Digest" above to generate today\'s morning summary.'
                        : 'No morning digest has been generated yet.')}
                  </Text>
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      )}

      {/* ===== MODAL 1: Confirm LIVE Mode ===== */}
      <ActionSheetModal
        visible={modalKind === 'live_confirm'}
        onClose={() => {
          setModalKind(null);
          setTargetAgent(null);
        }}
        title="Confirm LIVE Mode"
        subtitle={
          targetAgent
            ? `Switching "${targetAgent.display_name}" to LIVE will execute real external actions.`
            : undefined
        }
      >
        <View style={styles.modalBody}>
          <Text style={styles.fieldLabel}>Audit Reason (Required)</Text>
          <TextInput
            value={liveReason}
            onChangeText={setLiveReason}
            placeholder="e.g., Approved after shadow trial accuracy check"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={styles.textArea}
          />
          <View style={styles.dualBtnRow}>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => {
                setModalKind(null);
                setTargetAgent(null);
              }}
              style={[styles.secondaryBtn, { flex: 1 }]}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={handleConfirmLiveMode}
              style={[styles.primaryBtn, { flex: 1 }]}
            >
              <Text style={styles.primaryBtnText}>Enable LIVE</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* ===== MODAL 2: Rate Limit Picker ===== */}
      <ActionSheetModal
        visible={modalKind === 'rate_limit'}
        onClose={() => {
          setModalKind(null);
          setTargetAgent(null);
        }}
        title="Rate Limit Per Hour"
        subtitle={targetAgent ? targetAgent.display_name : undefined}
        options={RATE_LIMIT_OPTIONS.map((limitVal) => ({
          key: String(limitVal),
          label: `${limitVal} runs / hour`,
          subtitle:
            targetAgent?.rate_limit_per_hour === limitVal ? 'Current limit' : undefined,
          onPress: () => {
            const name = targetAgent?.agent_name;
            setModalKind(null);
            setTargetAgent(null);
            if (name) {
              submitAgentUpdate(name, { rate_limit_per_hour: limitVal });
            }
          },
        }))}
      />

      {/* ===== MODAL 3: Agent Execution Logs ===== */}
      <ActionSheetModal
        visible={modalKind === 'agent_logs'}
        onClose={() => {
          setModalKind(null);
          setTargetAgent(null);
        }}
        title={targetAgent ? `${targetAgent.display_name} Logs` : 'Execution Logs'}
        subtitle="Mobile numbers and emails are PII-masked"
      >
        {loadingLogs ? (
          <View style={styles.modalLoader}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.inlineLoaderText}>Loading execution logs...</Text>
          </View>
        ) : agentLogs.length === 0 ? (
          <Text style={styles.emptyModalText}>No execution logs recorded yet for this agent.</Text>
        ) : (
          <View style={styles.logsList}>
            {agentLogs.map((log) => (
              <View key={log.id} style={styles.logCard}>
                <View style={styles.logTopRow}>
                  <StatusBadge label={log.status || log.mode} size="sm" />
                  <Text style={styles.logMetaText}>
                    {log.mode} • {formatRelativeDate(log.created_at)}
                  </Text>
                </View>
                {log.trigger_event ? (
                  <Text style={styles.logTrigger}>Trigger: {log.trigger_event}</Text>
                ) : null}
                {log.input_summary ? (
                  <Text style={styles.logText} numberOfLines={3}>
                    In: {log.input_summary}
                  </Text>
                ) : null}
                {log.output_response ? (
                  <Text style={styles.logText} numberOfLines={3}>
                    Out: {log.output_response}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </ActionSheetModal>

      {/* ===== MODAL 4: Review & Approve Guide Doc ===== */}
      <ActionSheetModal
        visible={modalKind === 'guide_approve'}
        onClose={() => {
          setModalKind(null);
          setEditingDoc(null);
        }}
        title="Review & Publish Guide Rule"
        subtitle={editingDoc?.filename || editingDoc?.category}
      >
        <View style={styles.modalBody}>
          <Text style={styles.fieldLabel}>Title *</Text>
          <TextInput
            value={approveTitle}
            onChangeText={setApproveTitle}
            placeholder="Document title"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Department</Text>
          <TextInput
            value={approveDept}
            onChangeText={setApproveDept}
            placeholder="Department (e.g., UDH / Revenue / RERA)"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Subject</Text>
          <TextInput
            value={approveSubject}
            onChangeText={setApproveSubject}
            placeholder="Rule subject"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <View style={styles.dualInputRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Issue Date (YYYY-MM-DD)</Text>
              <TextInput
                value={approveIssueDate}
                onChangeText={setApproveIssueDate}
                placeholder="2026-01-15"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Effective Date</Text>
              <TextInput
                value={approveEffectiveDate}
                onChangeText={setApproveEffectiveDate}
                placeholder="2026-01-15"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Supersedes Older Rule (Optional)</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => scheduleModal('supersede_picker')}
            style={styles.pickerTrigger}
          >
            <Text style={styles.pickerTriggerText} numberOfLines={1}>
              {approveSupersedesId
                ? activeDocsForSupersede.find((d) => String(d.id) === approveSupersedesId)
                    ?.title || `Rule #${approveSupersedesId}`
                : 'None (New Rule)'}
            </Text>
            <ChevronRightIcon size={16} color={colors.textSecondary} />
          </TouchableOpacity>

          <Text style={styles.fieldLabel}>Extracted Text (Hindi / English)</Text>
          <TextInput
            value={approveEditedText}
            onChangeText={setApproveEditedText}
            placeholder="Extracted rule text..."
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={5}
            style={[styles.textArea, { minHeight: 110 }]}
          />

          <View style={styles.dualBtnRow}>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => {
                setModalKind(null);
                setEditingDoc(null);
              }}
              style={[styles.secondaryBtn, { flex: 1 }]}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.82}
              disabled={submittingDoc}
              onPress={handleSubmitApproveDoc}
              style={[styles.successBtn, { flex: 1 }, submittingDoc && styles.btnDisabled]}
            >
              {submittingDoc ? (
                <ActivityIndicator size="small" color={colors.textWhite} />
              ) : (
                <Text style={styles.primaryBtnText}>Approve & Publish</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ActionSheetModal>

      {/* ===== MODAL 5: Supersedes Rule Picker (Deferred 220ms) ===== */}
      <ActionSheetModal
        visible={modalKind === 'supersede_picker'}
        onClose={() => scheduleModal('guide_approve')}
        title="Select Superseded Rule"
        subtitle="Marks the older rule as superseded without deleting it"
        options={[
          {
            key: 'none',
            label: 'None (New Rule)',
            onPress: () => {
              setApproveSupersedesId('');
              scheduleModal('guide_approve');
            },
          },
          ...activeDocsForSupersede.map((ad) => ({
            key: String(ad.id),
            label: `#${ad.id} — ${ad.title}`,
            subtitle: ad.department || ad.category,
            onPress: () => {
              setApproveSupersedesId(String(ad.id));
              scheduleModal('guide_approve');
            },
          })),
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerRefreshBtn: {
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
    paddingVertical: 10,
  },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  successBanner: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  bannerDismiss: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 12,
  },
  listHeaderBlock: {
    gap: 10,
    marginBottom: 4,
  },
  subChipRow: {
    paddingHorizontal: 0,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCardItem: {
    flex: 1,
    minHeight: 84,
    padding: 12,
  },

  /* WhatsApp Cloud API Status Card */
  waCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 10,
    ...shadows.card,
  },
  waHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  waIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F0FDF4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  waSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  waMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  waMetricText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  waInboxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 10,
  },
  waInboxBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },

  /* Cards */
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
    gap: 10,
  },
  cardTitleBlock: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  categoryChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.borderLight,
  },
  categoryChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  hitlChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F5F3FF',
  },
  hitlChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
  },
  phaseChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
  },
  phaseChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cardMetaMono: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  cardDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  switchCol: {
    alignItems: 'center',
    gap: 2,
  },
  switchLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
  },
  switchLabelActive: {
    color: colors.primary,
  },

  /* Mode Segmented Bar */
  modeSection: {
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  sectionMiniLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.4,
  },
  modeSegmentWrap: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  modeSegmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSegmentDisabled: {
    backgroundColor: colors.accent,
  },
  modeSegmentShadow: {
    backgroundColor: colors.gold,
  },
  modeSegmentLive: {
    backgroundColor: colors.primary,
  },
  modeSegmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeSegmentTextLight: {
    color: colors.textWhite,
  },
  modeSegmentTextDark: {
    color: colors.textPrimary,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },

  /* HITL Approvals */
  actionTypeChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  actionTypeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  timeCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '500',
  },
  leadLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  leadLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  payloadBox: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 4,
  },
  payloadRow: {
    flexDirection: 'row',
    gap: 6,
  },
  payloadKey: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  payloadVal: {
    flex: 1,
    fontSize: 11,
    color: colors.textPrimary,
  },
  approvalActionWrap: {
    gap: 8,
  },
  inlineInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: colors.textPrimary,
  },
  reviewedFooter: {
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  reviewedText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },

  /* Propira Guide */
  guideHeaderBar: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  guideQuickActions: {
    flexDirection: 'row',
    gap: 8,
  },
  metaLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaLineText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  sourceLinkBtn: {
    paddingVertical: 4,
  },
  sourceLinkText: {
    fontSize: 11,
    color: '#1D4ED8',
    fontWeight: '600',
  },
  warnInlineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FFFBEB',
  },
  warnInlineText: {
    flex: 1,
    fontSize: 11,
    color: '#B45309',
    fontWeight: '500',
  },
  digestBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  digestText: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.textPrimary,
  },

  /* Buttons */
  dualBtnRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textWhite,
  },
  successBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.success,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  primaryBtnSm: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  darkBtnSm: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  primaryBtnSmText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  dangerOutlineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  dangerOutlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B91C1C',
  },
  warningOutlineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  warningOutlineBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  inlineLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  inlineLoaderText: {
    fontSize: 12,
    color: colors.textSecondary,
  },

  /* Modals */
  modalBody: {
    gap: 10,
    paddingBottom: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.textPrimary,
  },
  textArea: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.textPrimary,
    textAlignVertical: 'top',
    minHeight: 80,
  },
  dualInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  pickerTriggerText: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  modalLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  emptyModalText: {
    textAlign: 'center',
    fontSize: 13,
    color: colors.textSecondary,
    paddingVertical: 24,
  },
  logsList: {
    gap: 8,
    paddingBottom: 8,
  },
  logCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 4,
  },
  logTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logMetaText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  logTrigger: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  logText: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
});

export default AIAgentsScreen;
