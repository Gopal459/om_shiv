import { AppState, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { createNavigationContainerRef, LinkingOptions } from '@react-navigation/native';
import { apiClient } from '../api/client';
import { ADMIN_ENDPOINTS } from '../api/endpoints';
import { RootStackParamList } from '../navigation/types';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';

export type WebsiteFormsTab = 'callbacks' | 'problems' | 'inquiries';
export type AIAgentsTab = 'agents' | 'approvals' | 'guide';

export type NotificationTarget =
  | { name: 'Notifications'; params?: undefined }
  | { name: 'PropertyForm'; params: { propertyId: number; mode: 'edit' } }
  | { name: 'PropertyVerification'; params?: { propertyId: number } }
  | { name: 'LeadDetail'; params: { leadId: number | string } }
  | {
      name: 'MainTabs';
      params:
        | { screen: 'PropertiesTab'; params?: undefined }
        | { screen: 'LeadsTab'; params?: undefined }
        | { screen: 'OpportunitiesTab'; params?: { opportunityId?: number | string } }
        | { screen: 'DashboardTab'; params?: undefined }
        | { screen: 'MoreTab'; params?: undefined };
    }
  | { name: 'SiteVisits'; params?: undefined }
  | { name: 'WebsiteForms'; params?: { initialTab?: WebsiteFormsTab } }
  | { name: 'WhatsAppInbox'; params?: { mobile?: string } }
  | { name: 'AIAgents'; params?: { initialTab?: AIAgentsTab } }
  | { name: 'ProjectLeads'; params?: undefined }
  | { name: 'Franchise'; params?: undefined };

export interface IncomingPushMessage {
  title: string;
  body: string;
  data: Record<string, any>;
  target: NotificationTarget | null;
}

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export const APP_LINKING_CONFIG: LinkingOptions<RootStackParamList> = {
  prefixes: ['propira://'],
  config: {
    screens: {
      Login: 'login',
      MainTabs: {
        screens: {
          DashboardTab: 'app',
          LeadsTab: 'leads-tab',
          OpportunitiesTab: 'opportunities/:opportunityId?',
          PropertiesTab: 'properties',
          MoreTab: 'more',
        },
      },
      Notifications: 'notifications',
      LeadDetail: 'leads/:leadId',
      PropertyForm: 'property/:propertyId',
      PropertyVerification: 'verifications/:propertyId?',
      SiteVisits: 'site-visits',
      WebsiteForms: 'website-forms/:initialTab?',
      WhatsAppInbox: 'whatsapp/:mobile?',
      AIAgents: 'ai-agents/:initialTab?',
      ProjectLeads: 'project-leads',
      Franchise: 'franchise',
    },
  },
};

export const NOTIFICATION_CHANNELS = {
  ASSIGNMENTS: {
    id: 'propira_assignments',
    name: 'Assignments & Leads',
    description: 'New properties, leads, opportunities, site visits, and website forms',
    importance: 4,
  },
  ALERTS: {
    id: 'propira_alerts',
    name: 'SLA & Status Alerts',
    description: 'SLA reminders, escalations, and property verification approvals',
    importance: 4,
  },
  MESSAGES: {
    id: 'propira_messages',
    name: 'WhatsApp & AI Alerts',
    description: 'Customer WhatsApp replies and AI HITL approval requests',
    importance: 4,
  },
} as const;

const parsePositiveInt = (val: unknown): number | undefined => {
  if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
    return val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return undefined;
};

const parseNonEmptyId = (val: unknown): number | string | undefined => {
  const intVal = parsePositiveInt(val);
  if (intVal !== undefined) return intVal;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return undefined;
};

const hasMeaningfulEntries = (obj?: Record<string, any> | null): boolean => {
  if (!obj || typeof obj !== 'object') return false;
  return Object.values(obj).some((val) => {
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (typeof val === 'object') return Object.keys(val).length > 0;
    return true;
  });
};

export const parseNotificationPayload = (
  data?: Record<string, any>
): NotificationTarget | null => {
  if (!hasMeaningfulEntries(data)) {
    return null;
  }

  const rawData = data as Record<string, any>;
  const nestedPayload =
    rawData.payload && typeof rawData.payload === 'object' && !Array.isArray(rawData.payload)
      ? (rawData.payload as Record<string, any>)
      : {};
  const merged: Record<string, any> = { ...nestedPayload, ...rawData };

  const rawScreen = String(
    merged.target_screen ?? merged.targetScreen ?? merged.screen ?? ''
  ).trim();

  switch (rawScreen) {
    case 'PropertyForm': {
      const propertyId =
        parsePositiveInt(merged.propertyId) ??
        parsePositiveInt(merged.property_id) ??
        parsePositiveInt(merged.target_id) ??
        parsePositiveInt(merged.targetId);
      if (propertyId !== undefined) {
        return {
          name: 'PropertyForm',
          params: { propertyId, mode: 'edit' },
        };
      }
      return {
        name: 'MainTabs',
        params: { screen: 'PropertiesTab' },
      };
    }

    case 'PropertyVerification': {
      const propertyId =
        parsePositiveInt(merged.propertyId) ??
        parsePositiveInt(merged.property_id) ??
        parsePositiveInt(merged.target_id) ??
        parsePositiveInt(merged.targetId);
      if (propertyId !== undefined) {
        return {
          name: 'PropertyVerification',
          params: { propertyId },
        };
      }
      return {
        name: 'PropertyVerification',
        params: undefined,
      };
    }

    case 'PropertiesTab':
      return {
        name: 'MainTabs',
        params: { screen: 'PropertiesTab' },
      };

    case 'LeadDetail': {
      const leadId =
        parseNonEmptyId(merged.leadId) ??
        parseNonEmptyId(merged.lead_id) ??
        parseNonEmptyId(merged.target_id) ??
        parseNonEmptyId(merged.targetId);
      if (leadId !== undefined) {
        return {
          name: 'LeadDetail',
          params: { leadId },
        };
      }
      return {
        name: 'MainTabs',
        params: { screen: 'LeadsTab' },
      };
    }

    case 'LeadsTab':
      return {
        name: 'MainTabs',
        params: { screen: 'LeadsTab' },
      };

    case 'OpportunitiesTab': {
      const opportunityId =
        parseNonEmptyId(merged.opportunityId) ??
        parseNonEmptyId(merged.opportunity_id) ??
        parseNonEmptyId(merged.target_id) ??
        parseNonEmptyId(merged.targetId);
      if (opportunityId !== undefined) {
        return {
          name: 'MainTabs',
          params: { screen: 'OpportunitiesTab', params: { opportunityId } },
        };
      }
      return {
        name: 'MainTabs',
        params: { screen: 'OpportunitiesTab' },
      };
    }

    case 'SiteVisits':
      return { name: 'SiteVisits' };

    case 'WebsiteForms': {
      const rawTab = String(merged.initialTab ?? merged.initial_tab ?? '')
        .trim()
        .toLowerCase();
      if (rawTab === 'callbacks' || rawTab === 'problems' || rawTab === 'inquiries') {
        return {
          name: 'WebsiteForms',
          params: { initialTab: rawTab },
        };
      }
      return { name: 'WebsiteForms' };
    }

    case 'WhatsAppInbox': {
      const mobile = String(
        merged.mobile ?? merged.phone ?? merged.target_id ?? merged.targetId ?? ''
      ).trim();
      if (mobile) {
        return {
          name: 'WhatsAppInbox',
          params: { mobile },
        };
      }
      return { name: 'WhatsAppInbox' };
    }

    case 'AIAgents': {
      const rawTab = String(merged.initialTab ?? merged.initial_tab ?? '')
        .trim()
        .toLowerCase();
      const initialTab: AIAgentsTab =
        rawTab === 'agents' || rawTab === 'approvals' || rawTab === 'guide'
          ? rawTab
          : 'approvals';
      return {
        name: 'AIAgents',
        params: { initialTab },
      };
    }

    case 'ProjectLeads':
      return { name: 'ProjectLeads' };

    case 'Franchise':
      return { name: 'Franchise' };

    case 'DashboardTab':
      return {
        name: 'MainTabs',
        params: { screen: 'DashboardTab' },
      };

    case 'MoreTab':
      return {
        name: 'MainTabs',
        params: { screen: 'MoreTab' },
      };

    case 'Notifications':
    default:
      return { name: 'Notifications' };
  }
};

export const buildDeepLinkUri = (target: NotificationTarget | null): string => {
  if (!target) {
    return 'propira://notifications';
  }

  switch (target.name) {
    case 'Notifications':
      return 'propira://notifications';

    case 'PropertyForm':
      return target.params?.propertyId != null
        ? `propira://property/${encodeURIComponent(String(target.params.propertyId))}`
        : 'propira://properties';

    case 'PropertyVerification':
      return target.params?.propertyId != null
        ? `propira://verifications/${encodeURIComponent(String(target.params.propertyId))}`
        : 'propira://verifications';

    case 'LeadDetail':
      return target.params?.leadId != null
        ? `propira://leads/${encodeURIComponent(String(target.params.leadId))}`
        : 'propira://leads-tab';

    case 'MainTabs': {
      const tabScreen = target.params?.screen;
      if (tabScreen === 'PropertiesTab') {
        return 'propira://properties';
      }
      if (tabScreen === 'LeadsTab') {
        return 'propira://leads-tab';
      }
      if (tabScreen === 'OpportunitiesTab') {
        const oppId = target.params.params?.opportunityId;
        return oppId != null
          ? `propira://opportunities/${encodeURIComponent(String(oppId))}`
          : 'propira://opportunities';
      }
      if (tabScreen === 'MoreTab') {
        return 'propira://more';
      }
      return 'propira://app';
    }

    case 'SiteVisits':
      return 'propira://site-visits';

    case 'WebsiteForms':
      return target.params?.initialTab
        ? `propira://website-forms/${encodeURIComponent(target.params.initialTab)}`
        : 'propira://website-forms';

    case 'WhatsAppInbox':
      return target.params?.mobile
        ? `propira://whatsapp/${encodeURIComponent(target.params.mobile)}`
        : 'propira://whatsapp';

    case 'AIAgents':
      return target.params?.initialTab
        ? `propira://ai-agents/${encodeURIComponent(target.params.initialTab)}`
        : 'propira://ai-agents/approvals';

    case 'ProjectLeads':
      return 'propira://project-leads';

    case 'Franchise':
      return 'propira://franchise';

    default:
      return 'propira://notifications';
  }
};

type ForegroundListener = (msg: IncomingPushMessage) => void;

const TOPICS = ['propira_staff_all'];
const APP_VERSION = '1.0.0';

const getMessagingModule = (): any | null => {
  try {
    // Dynamic require preserves unit-test compatibility outside native RN runtime
    const mod = require('@react-native-firebase/messaging');
    return mod?.default || mod || null;
  } catch {
    return null;
  }
};

const normalizePlatform = (): 'android' | 'ios' | 'web' => {
  const os = String(Platform.OS || 'android').toLowerCase();
  if (os === 'ios') return 'ios';
  if (os === 'web') return 'web';
  return 'android';
};

export class NotificationService {
  private static fcmToken: string | null = null;
  private static initialized = false;
  private static tokenSynced = false;
  private static permissionGranted = false;
  private static topicSubscribed = false;
  private static lastError: string | null = null;
  private static pendingTarget: NotificationTarget | null = null;
  private static foregroundListeners = new Set<ForegroundListener>();
  private static cleanupFns: Array<() => void> = [];

  static onForegroundMessage(listener: ForegroundListener): () => void {
    this.foregroundListeners.add(listener);
    return () => {
      this.foregroundListeners.delete(listener);
    };
  }

  static navigateToTarget(target: NotificationTarget | null): void {
    if (!target?.name) return;

    try {
      const isAuthenticated = useAuthStore.getState().isAuthenticated;
      const navReady = navigationRef.isReady();
      const currentRouteName = navReady ? navigationRef.getCurrentRoute()?.name : undefined;

      const canNavigateNow =
        isAuthenticated &&
        navReady &&
        currentRouteName !== 'Splash' &&
        currentRouteName !== 'Login';

      if (!canNavigateNow) {
        this.pendingTarget = target;
        return;
      }

      if (target.params !== undefined) {
        (navigationRef as any).navigate(target.name, target.params);
      } else {
        (navigationRef as any).navigate(target.name);
      }
      this.pendingTarget = null;
    } catch {
      this.pendingTarget = target;
    }
  }

  static navigateToRoute(target: NotificationTarget | null): void {
    this.navigateToTarget(target);
  }

  static flushPendingNavigation(): void {
    if (!this.pendingTarget) return;
    const isAuthenticated = useAuthStore.getState().isAuthenticated;
    const navReady = navigationRef.isReady();
    const currentRouteName = navReady ? navigationRef.getCurrentRoute()?.name : undefined;

    if (
      isAuthenticated &&
      navReady &&
      currentRouteName !== 'Splash' &&
      currentRouteName !== 'Login'
    ) {
      const target = this.pendingTarget;
      this.pendingTarget = null;
      this.navigateToTarget(target);
    }
  }

  private static async requestNotificationPermission(messagingFn: any): Promise<boolean> {
    try {
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        const alreadyGranted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
        if (!alreadyGranted) {
          const res = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
          );
          if (res !== PermissionsAndroid.RESULTS.GRANTED) {
            this.permissionGranted = false;
            this.lastError = `POST_NOTIFICATIONS permission status: ${res}`;
            return false;
          }
        }
      }
      if (messagingFn) {
        const authStatus = await messagingFn().requestPermission();
        // AUTHORIZED = 1, PROVISIONAL = 2
        const granted = authStatus === 1 || authStatus === 2;
        this.permissionGranted = granted;
        return granted;
      }
      this.permissionGranted = true;
      return true;
    } catch (err: any) {
      this.lastError = err?.message || 'Permission request error';
      return false;
    }
  }

  static async syncTokenWithBackend(explicitToken?: string | null): Promise<boolean> {
    if (explicitToken) {
      this.fcmToken = explicitToken;
    }

    const authState = useAuthStore.getState();
    if (!authState.isAuthenticated || !authState.token) {
      this.tokenSynced = false;
      return false;
    }

    let token = explicitToken || this.fcmToken;
    if (!token) {
      const messagingFn = getMessagingModule();
      if (messagingFn) {
        try {
          token = await messagingFn().getToken();
          if (token) {
            this.fcmToken = token;
          }
        } catch (err: any) {
          this.lastError = err?.message || 'FCM getToken error';
        }
      }
    }

    if (!token) {
      this.tokenSynced = false;
      return false;
    }

    try {
      await apiClient.post(ADMIN_ENDPOINTS.NOTIFICATIONS.REGISTER_TOKEN, {
        fcm_token: token,
        platform: normalizePlatform(),
        app_version: APP_VERSION,
      });
      this.tokenSynced = true;
      this.lastError = null;
      return true;
    } catch (err: any) {
      this.tokenSynced = false;
      this.lastError = err?.message || 'Backend token sync failed';
      return false;
    }
  }

  static async unregisterTokenFromBackend(authTokenOverride?: string | null): Promise<boolean> {
    const token = this.fcmToken;
    const wasSynced = this.tokenSynced;
    this.tokenSynced = false;

    if (!token) {
      return false;
    }

    const activeHeader = apiClient.defaults.headers.common?.['Authorization'];
    if (!authTokenOverride && !activeHeader) {
      return false;
    }

    // Avoid redundant duplicate unregister call if explicit caller already unregistered
    if (!wasSynced && authTokenOverride) {
      return false;
    }

    try {
      const config = authTokenOverride
        ? { headers: { Authorization: `Bearer ${authTokenOverride}` } }
        : undefined;
      await apiClient.post(
        ADMIN_ENDPOINTS.NOTIFICATIONS.UNREGISTER_TOKEN,
        { fcm_token: token },
        config
      );
      return true;
    } catch {
      return false;
    }
  }

  private static async subscribeTopics(messagingFn: any): Promise<boolean> {
    try {
      const instance = messagingFn();
      const results = await Promise.allSettled(TOPICS.map((t) => instance.subscribeToTopic(t)));
      const anyOk = results.some((r) => r.status === 'fulfilled');
      this.topicSubscribed = anyOk;
      if (!anyOk) {
        this.lastError = 'Topic subscription failed';
      }
      return anyOk;
    } catch (err: any) {
      this.topicSubscribed = false;
      this.lastError = err?.message || 'Topic subscription error';
      return false;
    }
  }

  private static async registerTokenAndTopics(messagingFn: any): Promise<void> {
    try {
      const instance = messagingFn();
      if (typeof instance.setAutoInitEnabled === 'function') {
        await instance.setAutoInitEnabled(true).catch(() => {});
      }
      const token = await instance.getToken();
      if (token) {
        this.fcmToken = token;
        await Promise.allSettled([
          this.syncTokenWithBackend(token),
          this.subscribeTopics(messagingFn),
        ]);
      } else {
        this.lastError = 'Empty FCM token returned';
      }
    } catch (err: any) {
      this.lastError = err?.message || 'FCM getToken error';
    }
  }

  static async refreshSetup(): Promise<{
    permissionGranted: boolean;
    hasToken: boolean;
    tokenSynced: boolean;
    topicSubscribed: boolean;
    lastError: string | null;
    tokenPreview: string | null;
  }> {
    const messagingFn = getMessagingModule();
    if (messagingFn) {
      await this.requestNotificationPermission(messagingFn);
      await this.registerTokenAndTopics(messagingFn);
    } else if (this.fcmToken) {
      await this.syncTokenWithBackend(this.fcmToken);
    }
    return this.getStatus();
  }

  static getStatus() {
    return {
      permissionGranted: this.permissionGranted,
      hasToken: Boolean(this.fcmToken),
      tokenSynced: this.tokenSynced,
      topicSubscribed: this.topicSubscribed,
      lastError: this.lastError,
      tokenPreview: this.fcmToken
        ? `${this.fcmToken.slice(0, 12)}...${this.fcmToken.slice(-8)}`
        : null,
    };
  }

  static async setNotificationsEnabled(enabled: boolean): Promise<void> {
    const messagingFn = getMessagingModule();
    try {
      if (enabled) {
        await this.refreshSetup();
      } else {
        if (messagingFn) {
          const instance = messagingFn();
          await Promise.allSettled(TOPICS.map((t) => instance.unsubscribeFromTopic(t)));
        }
        this.topicSubscribed = false;
        await this.unregisterTokenFromBackend();
      }
    } catch {
      // Ignore toggle error
    }
  }

  static async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const messagingFn = getMessagingModule();
      if (!messagingFn) return;

      const instance = messagingFn();

      const unsubTokenRefresh = instance.onTokenRefresh((newToken: string) => {
        if (newToken) {
          this.fcmToken = newToken;
          this.syncTokenWithBackend(newToken);
          this.subscribeTopics(messagingFn);
        }
      });

      const unsubOnMessage = instance.onMessage((remoteMessage: any) => {
        const data = (remoteMessage?.data || {}) as Record<string, any>;
        const title = String(
          remoteMessage?.notification?.title || data.title || 'Propira CRM'
        );
        const body = String(
          remoteMessage?.notification?.body ||
            data.body ||
            'Tap to view update in Propira CRM.'
        );
        const channelId = String(
          data.channel_id || data.channelId || NOTIFICATION_CHANNELS.ASSIGNMENTS.id
        );
        const target = parseNotificationPayload(data) ?? { name: 'Notifications' };
        const deepLinkUri = buildDeepLinkUri(target);

        if (useAuthStore.getState().isAuthenticated) {
          useNotificationStore.getState().incrementUnread(1);
        }

        // Post to Android system tray with deep-link PendingIntent even while foregrounded
        try {
          const helper = NativeModules?.NotificationHelperModule;
          if (Platform.OS === 'android') {
            if (typeof helper?.showLocalNotificationWithLink === 'function') {
              helper.showLocalNotificationWithLink(title, body, channelId, deepLinkUri);
            } else if (typeof helper?.showLocalNotification === 'function') {
              helper.showLocalNotification(title, body, channelId);
            }
          }
        } catch {
          // Non-fatal fallback
        }

        const payload: IncomingPushMessage = { title, body, data, target };
        this.foregroundListeners.forEach((cb) => {
          try {
            cb(payload);
          } catch {
            // ignore listener error
          }
        });
      });

      const unsubOpenedApp = instance.onNotificationOpenedApp((remoteMessage: any) => {
        const target = parseNotificationPayload(remoteMessage?.data);
        if (target) {
          this.navigateToTarget(target);
        }
      });

      instance
        .getInitialNotification()
        .then((remoteMessage: any) => {
          const target = parseNotificationPayload(remoteMessage?.data);
          if (target) {
            this.navigateToTarget(target);
          }
        })
        .catch(() => {});

      const appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          if (!this.fcmToken || !this.tokenSynced || !this.topicSubscribed) {
            this.registerTokenAndTopics(messagingFn);
          }
          if (useAuthStore.getState().isAuthenticated) {
            useNotificationStore.getState().fetchUnreadCount();
          }
          if (
            !this.permissionGranted &&
            Platform.OS === 'android' &&
            Number(Platform.Version) >= 33
          ) {
            PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
              .then((ok) => {
                this.permissionGranted = ok;
              })
              .catch(() => {});
          }
        }
      });

      this.cleanupFns.push(
        unsubTokenRefresh,
        unsubOnMessage,
        unsubOpenedApp,
        () => appStateSub.remove()
      );

      this.registerTokenAndTopics(messagingFn);

      setTimeout(() => {
        this.requestNotificationPermission(messagingFn);
      }, 1500);
    } catch (err: any) {
      this.lastError = err?.message || 'Notification init error';
    }
  }

  static registerBackgroundHandler(): void {
    try {
      const messagingFn = getMessagingModule();
      if (messagingFn) {
        messagingFn().setBackgroundMessageHandler(async () => {
          // Background notifications are automatically displayed by Android system tray via FCM payload
        });
      }
    } catch {
      // Ignore outside native runtime
    }
  }

  static getDeviceToken(): string | null {
    return this.fcmToken;
  }

  static resetForTests(): void {
    this.fcmToken = null;
    this.tokenSynced = false;
    this.permissionGranted = false;
    this.topicSubscribed = false;
    this.lastError = null;
    this.pendingTarget = null;
  }
}

export default NotificationService;
