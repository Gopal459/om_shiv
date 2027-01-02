import { create } from 'zustand';
import { apiClient } from '../api/client';
import { ADMIN_ENDPOINTS } from '../api/endpoints';

export type NotificationCategory =
  | 'PROPERTY'
  | 'LEAD'
  | 'OPPORTUNITY'
  | 'SITE_VISIT'
  | 'WEBSITE_FORM'
  | 'WHATSAPP'
  | 'AI_AGENT'
  | 'PROJECT'
  | 'FRANCHISE'
  | 'SYSTEM'
  | string;

export interface StaffNotificationItem {
  id: number;
  employee_id: string;
  category: NotificationCategory;
  event_type: string;
  title: string;
  body: string;
  target_screen: string | null;
  target_id: string | null;
  payload: Record<string, any>;
  is_read: boolean;
  read_at: string | null;
  push_sent: boolean;
  created_at: string;
}

export interface FetchNotificationsOptions {
  unreadOnly?: boolean;
  category?: string;
  limit?: number;
  offset?: number;
  append?: boolean;
}

export interface TestPushResult {
  success: boolean;
  notification_id: number | null;
  fcm_configured: boolean;
}

export interface NotificationStoreState {
  items: StaffNotificationItem[];
  total: number;
  unreadCount: number;
  loading: boolean;

  fetchUnreadCount: () => Promise<number>;
  fetchNotifications: (opts?: FetchNotificationsOptions) => Promise<StaffNotificationItem[]>;
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  sendTestPush: () => Promise<TestPushResult | null>;
  incrementUnread: (delta?: number) => void;
  reset: () => void;
}

export const useNotificationStore = create<NotificationStoreState>((set, get) => ({
  items: [],
  total: 0,
  unreadCount: 0,
  loading: false,

  fetchUnreadCount: async () => {
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
      const count = Math.max(0, Number(res.data?.unread_count ?? 0) || 0);
      set({ unreadCount: count });
      return count;
    } catch {
      return get().unreadCount;
    }
  },

  fetchNotifications: async (opts?: FetchNotificationsOptions) => {
    set({ loading: true });
    try {
      const params: Record<string, any> = {
        limit: opts?.limit ?? 50,
        offset: opts?.offset ?? 0,
      };
      if (opts?.unreadOnly) {
        params.unread_only = true;
      }
      if (opts?.category && opts.category.trim()) {
        params.category = opts.category.trim();
      }

      const res = await apiClient.get(ADMIN_ENDPOINTS.NOTIFICATIONS.LIST, { params });
      const fetchedItems: StaffNotificationItem[] = Array.isArray(res.data?.items)
        ? res.data.items
        : [];
      const total = Math.max(
        fetchedItems.length,
        Number(res.data?.total ?? fetchedItems.length) || 0
      );
      const unreadCount = Math.max(
        0,
        Number(res.data?.unread_count ?? get().unreadCount) || 0
      );

      let nextItems = fetchedItems;
      if (opts?.append && (opts.offset ?? 0) > 0) {
        const existing = get().items;
        const seen = new Set(existing.map((item) => item.id));
        nextItems = [...existing, ...fetchedItems.filter((item) => !seen.has(item.id))];
      }

      set({
        items: nextItems,
        total,
        unreadCount,
        loading: false,
      });
      return nextItems;
    } catch {
      set({ loading: false });
      return get().items;
    }
  },

  markRead: async (id: number) => {
    const prevItems = get().items;
    const targetItem = prevItems.find((item) => item.id === id);
    const nowIso = new Date().toISOString();

    if (targetItem && !targetItem.is_read) {
      set((state) => ({
        items: state.items.map((item) =>
          item.id === id ? { ...item, is_read: true, read_at: item.read_at || nowIso } : item
        ),
        unreadCount: Math.max(0, state.unreadCount - 1),
      }));
    }

    try {
      const url = ADMIN_ENDPOINTS.NOTIFICATIONS.MARK_READ.replace(':id', String(id));
      const res = await apiClient.post(url);
      if (typeof res.data?.unread_count === 'number') {
        set({ unreadCount: Math.max(0, res.data.unread_count) });
      }
    } catch {
      // Keep optimistic UI state on transient offline errors
    }
  },

  markAllRead: async () => {
    const nowIso = new Date().toISOString();
    set((state) => ({
      items: state.items.map((item) =>
        item.is_read ? item : { ...item, is_read: true, read_at: item.read_at || nowIso }
      ),
      unreadCount: 0,
    }));

    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ);
      if (typeof res.data?.unread_count === 'number') {
        set({ unreadCount: Math.max(0, res.data.unread_count) });
      }
    } catch {
      // Keep optimistic UI state on transient offline errors
    }
  },

  sendTestPush: async () => {
    try {
      const res = await apiClient.post(ADMIN_ENDPOINTS.NOTIFICATIONS.TEST);
      const data: TestPushResult = {
        success: Boolean(res.data?.success ?? true),
        notification_id:
          typeof res.data?.notification_id === 'number' ? res.data.notification_id : null,
        fcm_configured: Boolean(res.data?.fcm_configured),
      };
      await get().fetchNotifications();
      return data;
    } catch {
      return null;
    }
  },

  incrementUnread: (delta = 1) => {
    set((state) => ({
      unreadCount: Math.max(0, state.unreadCount + delta),
    }));
  },

  reset: () => {
    set({
      items: [],
      total: 0,
      unreadCount: 0,
      loading: false,
    });
  },
}));

export default useNotificationStore;
