import { AppState, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { createNavigationContainerRef } from '@react-navigation/native';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { RootStackParamList } from '../navigation/types';

export interface NotificationRoute {
  screen: string;
  params?: Record<string, any>;
}

export interface IncomingPushMessage {
  title: string;
  body: string;
  data: Record<string, any>;
  route: NotificationRoute;
}

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export const NOTIFICATION_CHANNELS = {
  EXAMS: {
    id: 'propira_exams',
    name: 'Exam Alerts & Test Reminders',
    description: 'Notifications regarding upcoming mock tests and admit cards',
    importance: 4, // High
  },
  DAILY: {
    id: 'propira_daily',
    name: 'Daily Quiz & Current Affairs',
    description: 'Daily morning quiz updates and news briefs',
    importance: 3, // Default
  },
};

export const parseNotificationPayload = (data: Record<string, any>): NotificationRoute => {
  const safeData = data && typeof data === 'object' ? data : {};
  const type = safeData.type;

  switch (type) {
    case 'daily_quiz':
      return { screen: 'QuizTab' };
    case 'test_series':
      return {
        screen: 'ExamDetail',
        params: { examId: safeData.id, title: safeData.title || 'Test Series' },
      };
    case 'exam':
      return {
        screen: 'WaitingRoom',
        params: {
          examId: safeData.exam_id || safeData.id,
          title: safeData.title || 'Mock Test',
        },
      };
    case 'result':
      return {
        screen: 'TestResult',
        params: { examId: safeData.exam_id || safeData.id },
      };
    case 'admit_card':
      return { screen: 'AdmitCard' };
    case 'previous_paper':
      return { screen: 'PreviousPapers' };
    case 'current_affairs':
      return {
        screen: 'CurrentAffairsDetail',
        params: safeData.slug
          ? { id: safeData.id, slug: safeData.slug }
          : { id: safeData.id },
      };
    default:
      return { screen: 'HomeTab' };
  }
};

type ForegroundListener = (msg: IncomingPushMessage) => void;

const TOPICS = ['all_users', 'exams', 'daily_quiz', 'current_affairs'];

const getMessagingModule = (): any | null => {
  try {
    // Dynamic require preserves unit-test compatibility outside native RN runtime
    const mod = require('@react-native-firebase/messaging');
    return mod?.default || mod || null;
  } catch {
    return null;
  }
};

export class NotificationService {
  private static fcmToken: string | null = null;
  private static initialized = false;
  private static tokenSynced = false;
  private static permissionGranted = false;
  private static topicSubscribed = false;
  private static lastError: string | null = null;
  private static pendingRoute: NotificationRoute | null = null;
  private static foregroundListeners = new Set<ForegroundListener>();
  private static cleanupFns: Array<() => void> = [];

  static onForegroundMessage(listener: ForegroundListener): () => void {
    this.foregroundListeners.add(listener);
    return () => {
      this.foregroundListeners.delete(listener);
    };
  }

  static navigateToRoute(route: NotificationRoute): void {
    if (!route?.screen) return;
    try {
      if (navigationRef.isReady()) {
        if (
          route.screen === 'HomeTab' ||
          route.screen === 'TestsTab' ||
          route.screen === 'QuizTab' ||
          route.screen === 'CurrentAffairsTab' ||
          route.screen === 'ProfileTab'
        ) {
          (navigationRef as any).navigate('MainTabs', { screen: route.screen });
        } else {
          (navigationRef as any).navigate(route.screen, route.params);
        }
        this.pendingRoute = null;
      } else {
        this.pendingRoute = route;
      }
    } catch {
      this.pendingRoute = route;
    }
  }

  static flushPendingNavigation(): void {
    if (this.pendingRoute && navigationRef.isReady()) {
      const route = this.pendingRoute;
      this.pendingRoute = null;
      this.navigateToRoute(route);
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
    const token = explicitToken || this.fcmToken;
    if (!token) return false;
    try {
      await apiClient.post(ENDPOINTS.NOTIFICATIONS.REGISTER_TOKEN, {
        token,
        platform: Platform.OS || 'android',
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
        await instance.setAutoInitEnabled(true).catch(() => { });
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
      tokenPreview: this.fcmToken ? `${this.fcmToken.slice(0, 12)}...${this.fcmToken.slice(-8)}` : null,
    };
  }

  static async setNotificationsEnabled(enabled: boolean): Promise<void> {
    const messagingFn = getMessagingModule();
    if (!messagingFn) return;
    try {
      const instance = messagingFn();
      if (enabled) {
        await this.refreshSetup();
      } else {
        await Promise.allSettled(TOPICS.map((t) => instance.unsubscribeFromTopic(t)));
        this.topicSubscribed = false;
        if (this.fcmToken) {
          await apiClient.post(ENDPOINTS.NOTIFICATIONS.UNREGISTER_TOKEN, {
            token: this.fcmToken,
          }).catch(() => { });
          this.tokenSynced = false;
        }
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

      // Attach listeners IMMEDIATELY (never block behind Splash/animations!)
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
          remoteMessage?.notification?.title || data.title || 'propira Update'
        );
        const body = String(
          remoteMessage?.notification?.body || data.body || 'Tap to view the latest update.'
        );
        const channelId = String(data.channel_id || 'propira_exams_v2');

        // Post to Android system tray + play notification sound even while app is in foreground
        try {
          const helper = NativeModules?.NotificationHelperModule;
          if (Platform.OS === 'android' && helper?.showLocalNotification) {
            helper.showLocalNotification(title, body, channelId);
          }
        } catch {
          // Non-fatal fallback
        }

        const route = parseNotificationPayload(data);
        const payload: IncomingPushMessage = { title, body, data, route };
        this.foregroundListeners.forEach((cb) => {
          try {
            cb(payload);
          } catch {
            // ignore listener error
          }
        });
      });

      const unsubOpenedApp = instance.onNotificationOpenedApp((remoteMessage: any) => {
        if (remoteMessage?.data) {
          this.navigateToRoute(parseNotificationPayload(remoteMessage.data));
        }
      });

      instance
        .getInitialNotification()
        .then((remoteMessage: any) => {
          if (remoteMessage?.data) {
            this.navigateToRoute(parseNotificationPayload(remoteMessage.data));
          }
        })
        .catch(() => { });

      const appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          if (!this.fcmToken || !this.tokenSynced || !this.topicSubscribed) {
            this.registerTokenAndTopics(messagingFn);
          }
          if (!this.permissionGranted && Platform.OS === 'android' && Number(Platform.Version) >= 33) {
            PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
              .then((ok) => { this.permissionGranted = ok; })
              .catch(() => { });
          }
        }
      });

      this.cleanupFns.push(unsubTokenRefresh, unsubOnMessage, unsubOpenedApp, () => appStateSub.remove());

      // Fetch FCM token & subscribe to topics immediately in parallel (does not block on Splash animations)
      this.registerTokenAndTopics(messagingFn);

      // Request Android 13+ notification permission once Activity finishes Splash transition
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
}

export default NotificationService;
