import { describe, it, expect } from 'bun:test';
import {
  parseNotificationPayload,
  buildDeepLinkUri,
  NOTIFICATION_CHANNELS,
} from '../src/services/NotificationService';
import { ADMIN_ENDPOINTS } from '../src/api/endpoints';

describe('Firebase Notification Service', () => {
  it('maps CRM notification payloads to target navigation screens and params', () => {
    expect(
      parseNotificationPayload({ target_screen: 'LeadDetail', lead_id: 'OB-2027-000012' })
    ).toEqual({
      name: 'LeadDetail',
      params: { leadId: 'OB-2027-000012' },
    });

    expect(
      parseNotificationPayload({ target_screen: 'PropertyForm', property_id: '42' })
    ).toEqual({
      name: 'PropertyForm',
      params: { propertyId: 42, mode: 'edit' },
    });

    expect(
      parseNotificationPayload({ target_screen: 'OpportunitiesTab', opportunity_id: '7' })
    ).toEqual({
      name: 'MainTabs',
      params: { screen: 'OpportunitiesTab', params: { opportunityId: 7 } },
    });

    expect(
      buildDeepLinkUri({
        name: 'LeadDetail',
        params: { leadId: 'OB-2027-000012' },
      })
    ).toBe('propira://leads/OB-2027-000012');

    expect(ADMIN_ENDPOINTS.NOTIFICATIONS.REGISTER_TOKEN).toBe('/notifications/register-token');
    expect(ADMIN_ENDPOINTS.NOTIFICATIONS.LIST).toBe('/notifications');
  });

  it('defines required Android CRM notification channels matching spec', () => {
    expect(NOTIFICATION_CHANNELS.ASSIGNMENTS.id).toBe('propira_assignments');
    expect(NOTIFICATION_CHANNELS.ALERTS.id).toBe('propira_alerts');
    expect(NOTIFICATION_CHANNELS.MESSAGES.id).toBe('propira_messages');
  });
});
