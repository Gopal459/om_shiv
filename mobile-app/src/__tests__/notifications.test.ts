import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { apiClient, clearAuthToken } from '../api/client';
import { ADMIN_ENDPOINTS } from '../api/endpoints';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore, StaffNotificationItem } from '../store/useNotificationStore';
import {
  APP_LINKING_CONFIG,
  NotificationService,
  NOTIFICATION_CHANNELS,
  navigationRef,
  parseNotificationPayload,
  buildDeepLinkUri,
} from '../services/NotificationService';
import { formatUnreadBadge } from '../components/ui/NotificationBellButton';
import {
  filterNotificationsByChip,
  NotificationFilterChipKey,
} from '../screens/crm/NotificationsScreen';

describe('Propira CRM Mobile Notifications (Task 6)', () => {
  const origGet = apiClient.get.bind(apiClient);
  const origPost = apiClient.post.bind(apiClient);
  const origIsReady = navigationRef.isReady;
  const origNavigate = (navigationRef as any).navigate;
  const origGetCurrentRoute = navigationRef.getCurrentRoute;

  beforeEach(() => {
    NotificationService.resetForTests?.();
    clearAuthToken();
    useAuthStore.getState().logout();
    useNotificationStore.getState().reset();
  });

  afterEach(() => {
    (apiClient as any).get = origGet;
    (apiClient as any).post = origPost;
    (navigationRef as any).isReady = origIsReady;
    (navigationRef as any).navigate = origNavigate;
    (navigationRef as any).getCurrentRoute = origGetCurrentRoute;
  });

  it('exposes all 7 /notifications endpoints on ADMIN_ENDPOINTS.NOTIFICATIONS and 3 CRM Android channels', () => {
    expect((ADMIN_ENDPOINTS as any).NOTIFICATIONS).toEqual({
      LIST: '/notifications',
      UNREAD_COUNT: '/notifications/unread-count',
      REGISTER_TOKEN: '/notifications/register-token',
      UNREGISTER_TOKEN: '/notifications/unregister-token',
      MARK_READ: '/notifications/:id/read',
      MARK_ALL_READ: '/notifications/read-all',
      TEST: '/notifications/test',
    });

    expect((NOTIFICATION_CHANNELS as any).ASSIGNMENTS.id).toBe('propira_assignments');
    expect((NOTIFICATION_CHANNELS as any).ALERTS.id).toBe('propira_alerts');
    expect((NOTIFICATION_CHANNELS as any).MESSAGES.id).toBe('propira_messages');
  });

  it('maps all 12 CRM target_screen / screen values (camelCase & snake_case) and handles fallbacks/empty safely', () => {
    // Empty / blank inputs -> null
    expect(parseNotificationPayload()).toBeNull();
    expect(parseNotificationPayload(undefined)).toBeNull();
    expect(parseNotificationPayload({})).toBeNull();
    expect(parseNotificationPayload({ target_screen: '   ' })).toBeNull();

    // 1. PropertyForm (snake_case FCM data & camelCase inbox item)
    expect(
      parseNotificationPayload({
        target_screen: 'PropertyForm',
        property_id: '42',
      })
    ).toEqual({
      name: 'PropertyForm',
      params: { propertyId: 42, mode: 'edit' },
    });

    expect(
      parseNotificationPayload({
        screen: 'PropertyForm',
        payload: { propertyId: 108 },
      })
    ).toEqual({
      name: 'PropertyForm',
      params: { propertyId: 108, mode: 'edit' },
    });

    // 2. PropertyVerification (numeric ID vs missing/non-numeric queue root fallback)
    expect(
      parseNotificationPayload({
        target_screen: 'PropertyVerification',
        property_id: '42',
      })
    ).toEqual({
      name: 'PropertyVerification',
      params: { propertyId: 42 },
    });

    expect(
      parseNotificationPayload({
        target_screen: 'PropertyVerification',
        target_id: 'OP-2027-00099',
      })
    ).toEqual({
      name: 'PropertyVerification',
      params: undefined,
    });

    expect(
      parseNotificationPayload({
        target_screen: 'PropertyVerification',
      })
    ).toEqual({
      name: 'PropertyVerification',
      params: undefined,
    });

    // 3. PropertiesTab
    expect(parseNotificationPayload({ target_screen: 'PropertiesTab' })).toEqual({
      name: 'MainTabs',
      params: { screen: 'PropertiesTab' },
    });

    // 4. LeadDetail
    expect(
      parseNotificationPayload({
        target_screen: 'LeadDetail',
        lead_id: 'OB-2027-000012',
      })
    ).toEqual({
      name: 'LeadDetail',
      params: { leadId: 'OB-2027-000012' },
    });

    expect(
      parseNotificationPayload({
        targetScreen: 'LeadDetail',
        leadId: 'OS-2027-000005',
      })
    ).toEqual({
      name: 'LeadDetail',
      params: { leadId: 'OS-2027-000005' },
    });

    // 5. LeadsTab
    expect(parseNotificationPayload({ screen: 'LeadsTab' })).toEqual({
      name: 'MainTabs',
      params: { screen: 'LeadsTab' },
    });

    // 6. OpportunitiesTab with opportunityId
    expect(
      parseNotificationPayload({
        target_screen: 'OpportunitiesTab',
        opportunity_id: '7',
      })
    ).toEqual({
      name: 'MainTabs',
      params: { screen: 'OpportunitiesTab', params: { opportunityId: 7 } },
    });

    expect(
      parseNotificationPayload({
        target_screen: 'OpportunitiesTab',
        opportunityId: 19,
      })
    ).toEqual({
      name: 'MainTabs',
      params: { screen: 'OpportunitiesTab', params: { opportunityId: 19 } },
    });

    // 7. SiteVisits
    expect(parseNotificationPayload({ target_screen: 'SiteVisits' })).toEqual({
      name: 'SiteVisits',
    });

    // 8. WebsiteForms with initialTab
    expect(
      parseNotificationPayload({
        target_screen: 'WebsiteForms',
        initial_tab: 'callbacks',
      })
    ).toEqual({
      name: 'WebsiteForms',
      params: { initialTab: 'callbacks' },
    });

    expect(
      parseNotificationPayload({
        target_screen: 'WebsiteForms',
        initialTab: 'problems',
      })
    ).toEqual({
      name: 'WebsiteForms',
      params: { initialTab: 'problems' },
    });

    // 9. WhatsAppInbox with mobile
    expect(
      parseNotificationPayload({
        target_screen: 'WhatsAppInbox',
        mobile: '9829012345',
      })
    ).toEqual({
      name: 'WhatsAppInbox',
      params: { mobile: '9829012345' },
    });

    // 10. AIAgents with approvals
    expect(
      parseNotificationPayload({
        target_screen: 'AIAgents',
        initial_tab: 'approvals',
      })
    ).toEqual({
      name: 'AIAgents',
      params: { initialTab: 'approvals' },
    });

    expect(parseNotificationPayload({ target_screen: 'AIAgents' })).toEqual({
      name: 'AIAgents',
      params: { initialTab: 'approvals' },
    });

    // 11. ProjectLeads
    expect(parseNotificationPayload({ target_screen: 'ProjectLeads' })).toEqual({
      name: 'ProjectLeads',
    });

    // 12. Franchise
    expect(parseNotificationPayload({ target_screen: 'Franchise' })).toEqual({
      name: 'Franchise',
    });

    // System / unknown payloads -> safe fallback to Notifications inbox
    expect(
      parseNotificationPayload({
        category: 'SYSTEM',
        event_type: 'TEST_PUSH',
        target_screen: 'Notifications',
      })
    ).toEqual({ name: 'Notifications' });

    expect(
      parseNotificationPayload({
        target_screen: 'UnknownFutureRoute',
        target_id: '999',
      })
    ).toEqual({ name: 'Notifications' });
  });

  it('builds valid propira:// deep-link URIs for foreground Android PendingIntents', () => {
    expect(
      buildDeepLinkUri({
        name: 'LeadDetail',
        params: { leadId: 'OB-2027-000012' },
      })
    ).toBe('propira://leads/OB-2027-000012');

    expect(
      buildDeepLinkUri({
        name: 'PropertyForm',
        params: { propertyId: 42, mode: 'edit' },
      })
    ).toBe('propira://property/42');

    expect(
      buildDeepLinkUri({
        name: 'PropertyVerification',
        params: { propertyId: 42 },
      })
    ).toBe('propira://verifications/42');

    expect(
      buildDeepLinkUri({
        name: 'PropertyVerification',
        params: undefined,
      })
    ).toBe('propira://verifications');

    expect(
      buildDeepLinkUri({
        name: 'MainTabs',
        params: { screen: 'OpportunitiesTab', params: { opportunityId: 7 } },
      })
    ).toBe('propira://opportunities/7');

    expect(
      buildDeepLinkUri({
        name: 'MainTabs',
        params: { screen: 'PropertiesTab' },
      })
    ).toBe('propira://properties');

    expect(
      buildDeepLinkUri({
        name: 'MainTabs',
        params: { screen: 'LeadsTab' },
      })
    ).toBe('propira://leads-tab');

    expect(buildDeepLinkUri({ name: 'SiteVisits' })).toBe('propira://site-visits');
    expect(
      buildDeepLinkUri({
        name: 'WebsiteForms',
        params: { initialTab: 'callbacks' },
      })
    ).toBe('propira://website-forms/callbacks');
    expect(
      buildDeepLinkUri({
        name: 'WhatsAppInbox',
        params: { mobile: '9829012345' },
      })
    ).toBe('propira://whatsapp/9829012345');
    expect(
      buildDeepLinkUri({
        name: 'AIAgents',
        params: { initialTab: 'approvals' },
      })
    ).toBe('propira://ai-agents/approvals');
    expect(buildDeepLinkUri({ name: 'ProjectLeads' })).toBe('propira://project-leads');
    expect(buildDeepLinkUri({ name: 'Franchise' })).toBe('propira://franchise');
    expect(buildDeepLinkUri({ name: 'Notifications' })).toBe('propira://notifications');
    expect(buildDeepLinkUri(null)).toBe('propira://notifications');

    const screens = (APP_LINKING_CONFIG.config?.screens || {}) as Record<string, any>;
    expect(screens.Notifications).toBe('notifications');
    expect(screens.LeadDetail).toBe('leads/:leadId');
    expect(screens.PropertyForm).toBe('property/:propertyId');
    expect(screens.PropertyVerification).toBe('verifications/:propertyId?');
    expect(screens.SiteVisits).toBe('site-visits');
    expect(screens.WebsiteForms).toBe('website-forms/:initialTab?');
    expect(screens.WhatsAppInbox).toBe('whatsapp/:mobile?');
    expect(screens.AIAgents).toBe('ai-agents/:initialTab?');
    expect(screens.ProjectLeads).toBe('project-leads');
    expect(screens.Franchise).toBe('franchise');
    expect(screens.MainTabs?.screens?.OpportunitiesTab).toBe('opportunities/:opportunityId?');
    expect(screens.MainTabs?.screens?.PropertiesTab).toBe('properties');
    expect(screens.MainTabs?.screens?.LeadsTab).toBe('leads-tab');
  });

  it('defers navigation until authenticated and navigation ready', () => {
    let navReady = false;
    const navCalls: Array<{ name: string; params: any }> = [];

    (navigationRef as any).isReady = () => navReady;
    (navigationRef as any).getCurrentRoute = () => ({ name: 'DashboardTab' });
    (navigationRef as any).navigate = (name: string, params?: any) => {
      navCalls.push({ name, params });
    };

    const target = parseNotificationPayload({
      target_screen: 'LeadDetail',
      lead_id: 'OB-2027-000012',
    });

    // 1. Unauthenticated + nav not ready -> queued
    NotificationService.navigateToTarget(target);
    expect(navCalls.length).toBe(0);

    // 2. Nav ready, still unauthenticated -> flush does NOT navigate
    navReady = true;
    NotificationService.flushPendingNavigation();
    expect(navCalls.length).toBe(0);

    // 3. Authenticated, but nav temporarily not ready -> flush does NOT navigate
    navReady = false;
    useAuthStore.getState().setAuth('jwt-staff-1', {
      employee_id: 'EMP-0001',
      name: 'Rajesh Sharma',
      mobile: '9829012345',
      role: 'SALES_EXEC',
      permissions: {},
    });
    NotificationService.flushPendingNavigation();
    expect(navCalls.length).toBe(0);

    // 4. Both authenticated AND nav ready -> flushes once and clears pending target
    navReady = true;
    NotificationService.flushPendingNavigation();
    expect(navCalls).toEqual([
      { name: 'LeadDetail', params: { leadId: 'OB-2027-000012' } },
    ]);

    NotificationService.flushPendingNavigation();
    expect(navCalls.length).toBe(1);
  });

  it('manages inbox state via useNotificationStore and syncs/unregisters FCM token on auth lifecycle', async () => {
    const postCalls: Array<{ url: string; body: any; config?: any }> = [];
    const sampleItems: StaffNotificationItem[] = [
      {
        id: 101,
        employee_id: 'EMP-0001',
        category: 'PROPERTY',
        event_type: 'PROPERTY_ASSIGNED',
        title: 'Property Assigned (OP-2027-00042)',
        body: '3 BHK Villa in Vaishali Nagar assigned to you.',
        target_screen: 'PropertyForm',
        target_id: '42',
        payload: { propertyId: 42 },
        is_read: false,
        read_at: null,
        push_sent: true,
        created_at: '2027-01-02T10:00:00Z',
      },
      {
        id: 102,
        employee_id: 'EMP-0001',
        category: 'LEAD',
        event_type: 'LEAD_ASSIGNED',
        title: 'New Lead Assigned (OB-2027-000012)',
        body: 'Amit Jain (BUY) assigned to you.',
        target_screen: 'LeadDetail',
        target_id: 'OB-2027-000012',
        payload: { leadId: 'OB-2027-000012' },
        is_read: false,
        read_at: null,
        push_sent: true,
        created_at: '2027-01-02T10:05:00Z',
      },
    ];

    let mockUnreadCount = 2;

    (apiClient as any).get = async (url: string) => {
      if (url === '/notifications/unread-count') {
        return { data: { unread_count: mockUnreadCount } };
      }
      if (url === '/notifications') {
        return {
          data: {
            items: sampleItems,
            total: sampleItems.length,
            unread_count: mockUnreadCount,
          },
        };
      }
      throw new Error(`Unexpected GET ${url}`);
    };

    (apiClient as any).post = async (url: string, body?: any, config?: any) => {
      postCalls.push({ url, body, config });
      if (url === '/notifications/register-token') {
        return { data: { success: true, token_id: 1, fcm_configured: true } };
      }
      if (url === '/notifications/unregister-token') {
        return { data: { success: true } };
      }
      if (url === '/notifications/101/read') {
        mockUnreadCount = 1;
        return { data: { success: true, unread_count: mockUnreadCount } };
      }
      if (url === '/notifications/read-all') {
        mockUnreadCount = 0;
        return { data: { success: true, marked_count: 1, unread_count: 0 } };
      }
      if (url === '/notifications/test') {
        mockUnreadCount += 1;
        return { data: { success: true, notification_id: 103, fcm_configured: true } };
      }
      throw new Error(`Unexpected POST ${url}`);
    };

    // Unauthenticated syncTokenWithBackend should skip network call
    expect(await NotificationService.syncTokenWithBackend('fcm-device-tok-abc')).toBe(false);
    expect(postCalls.length).toBe(0);

    // Authenticate staff member and sync token
    useAuthStore.getState().setAuth('jwt-valid-staff', {
      employee_id: 'EMP-0001',
      name: 'Rajesh Sharma',
      mobile: '9829012345',
      role: 'SALES_EXEC',
      permissions: {},
    });

    expect(await NotificationService.syncTokenWithBackend('fcm-device-tok-abc')).toBe(true);
    expect(postCalls[0].url).toBe('/notifications/register-token');
    expect(postCalls[0].body.fcm_token).toBe('fcm-device-tok-abc');

    // Fetch notifications & unread count
    await useNotificationStore.getState().fetchNotifications();
    expect(useNotificationStore.getState().items.length).toBe(2);
    expect(useNotificationStore.getState().unreadCount).toBe(2);

    // Increment unread on foreground push
    useNotificationStore.getState().incrementUnread();
    expect(useNotificationStore.getState().unreadCount).toBe(3);

    // Mark single item read
    await useNotificationStore.getState().markRead(101);
    expect(
      useNotificationStore.getState().items.find((i) => i.id === 101)?.is_read
    ).toBe(true);
    expect(useNotificationStore.getState().unreadCount).toBe(1);

    // Mark all read
    await useNotificationStore.getState().markAllRead();
    expect(useNotificationStore.getState().items.every((i) => i.is_read)).toBe(true);
    expect(useNotificationStore.getState().unreadCount).toBe(0);

    // Send self-test push (creates 1 unread test notification -> unreadCount becomes 1)
    const testRes = await useNotificationStore.getState().sendTestPush();
    expect(testRes).toEqual({
      success: true,
      notification_id: 103,
      fcm_configured: true,
    });
    expect(postCalls.some((c) => c.url === '/notifications/test')).toBe(true);
    expect(useNotificationStore.getState().unreadCount).toBe(1);

    // Explicit user logout unregisters FCM token using saved bearer token and resets notification store
    useNotificationStore.getState().incrementUnread();
    expect(useNotificationStore.getState().unreadCount).toBe(2);

    useAuthStore.getState().logout();
    await Promise.resolve();

    const unregisterCall = postCalls.find((c) => c.url === '/notifications/unregister-token');
    expect(unregisterCall).toBeDefined();
    expect(unregisterCall?.body).toEqual({ fcm_token: 'fcm-device-tok-abc' });
    expect(unregisterCall?.config?.headers?.Authorization).toBe('Bearer jwt-valid-staff');
    expect(useNotificationStore.getState().unreadCount).toBe(0);
    expect(useNotificationStore.getState().items.length).toBe(0);

    // Simulated 401 session expiry (clearAuthToken ran before logout) must NOT call unregister-token
    const countBefore401 = postCalls.filter(
      (c) => c.url === '/notifications/unregister-token'
    ).length;
    useAuthStore.getState().setAuth('jwt-expired', {
      employee_id: 'EMP-0001',
      name: 'Rajesh Sharma',
      mobile: '9829012345',
      role: 'SALES_EXEC',
      permissions: {},
    });
    await NotificationService.syncTokenWithBackend('fcm-device-tok-abc');
    clearAuthToken();
    useAuthStore.getState().logout();
    await Promise.resolve();

    const countAfter401 = postCalls.filter(
      (c) => c.url === '/notifications/unregister-token'
    ).length;
    expect(countAfter401).toBe(countBefore401);
  });
});

describe('Propira CRM Mobile Notification Bell & Inbox Filtering (Task 7)', () => {
  it('formats unread badge counts with 99+ cap and null when zero or negative', () => {
    expect(formatUnreadBadge(0)).toBeNull();
    expect(formatUnreadBadge(-5)).toBeNull();
    expect(formatUnreadBadge(Number.NaN)).toBeNull();
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(9)).toBe('9');
    expect(formatUnreadBadge(42)).toBe('42');
    expect(formatUnreadBadge(99)).toBe('99');
    expect(formatUnreadBadge(100)).toBe('99+');
    expect(formatUnreadBadge(120)).toBe('99+');
  });

  it('filters notification inbox items accurately across all 7 CRM filter chips', () => {
    const makeItem = (
      id: number,
      category: string,
      is_read: boolean
    ): StaffNotificationItem => ({
      id,
      employee_id: 'EMP-0001',
      category,
      event_type: `${category}_EVENT`,
      title: `Title ${id}`,
      body: `Body ${id}`,
      target_screen: 'Notifications',
      target_id: String(id),
      payload: {},
      is_read,
      read_at: is_read ? '2027-01-02T11:00:00Z' : null,
      push_sent: true,
      created_at: '2027-01-02T10:00:00Z',
    });

    const items: StaffNotificationItem[] = [
      makeItem(1, 'PROPERTY', false),
      makeItem(2, 'LEAD', true),
      makeItem(3, 'OPPORTUNITY', false),
      makeItem(4, 'PROJECT', true),
      makeItem(5, 'FRANCHISE', false),
      makeItem(6, 'SITE_VISIT', true),
      makeItem(7, 'WEBSITE_FORM', false),
      makeItem(8, 'WHATSAPP', false),
      makeItem(9, 'AI_AGENT', true),
      makeItem(10, 'SYSTEM', false),
    ];

    const idsFor = (chip: NotificationFilterChipKey) =>
      filterNotificationsByChip(items, chip).map((i) => i.id);

    expect(idsFor('all')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(idsFor('unread')).toEqual([1, 3, 5, 7, 8, 10]);
    expect(idsFor('properties')).toEqual([1]);
    expect(idsFor('leads')).toEqual([2]);
    expect(idsFor('pipeline')).toEqual([3, 4, 5]);
    expect(idsFor('visits_forms')).toEqual([6, 7]);
    expect(idsFor('whatsapp_ai')).toEqual([8, 9]);
  });
});
