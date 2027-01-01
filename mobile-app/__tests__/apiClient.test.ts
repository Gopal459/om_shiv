import { describe, it, expect, beforeEach } from 'bun:test';
import {
  apiClient,
  setAuthToken,
  clearAuthToken,
  getBaseUrl,
  getMediaBaseUrl,
  resolveMediaUrl,
} from '../src/api/client';
import { ADMIN_ENDPOINTS, ENDPOINTS } from '../src/api/endpoints';
import { useAuthStore } from '../src/store/useAuthStore';

describe('Propira API Client Configuration', () => {
  beforeEach(() => {
    clearAuthToken();
    useAuthStore.getState().logout();
  });

  it('uses https://api.propira.com/v1 as base URL and https://api.propira.com as media base URL', () => {
    expect(getBaseUrl()).toBe('https://api.propira.com/v1');
    expect(apiClient.defaults.baseURL).toBe('https://api.propira.com/v1');
    expect(getMediaBaseUrl()).toBe('https://api.propira.com');
  });

  it('resolves relative and absolute media URLs cleanly', () => {
    expect(resolveMediaUrl(null)).toBeNull();
    expect(resolveMediaUrl(undefined)).toBeNull();
    expect(resolveMediaUrl('/uploads/prop.jpg')).toBe('https://api.propira.com/uploads/prop.jpg');
    expect(resolveMediaUrl('uploads/prop.jpg')).toBe('https://api.propira.com/uploads/prop.jpg');
    expect(resolveMediaUrl('https://cdn.propira.com/img.png')).toBe('https://cdn.propira.com/img.png');
  });

  it('defines ADMIN_ENDPOINTS for Propira /v1 routes and preserves legacy ENDPOINTS alias', () => {
    expect(ADMIN_ENDPOINTS.AUTH.LOGIN).toBe('/auth/admin/login');
    expect(ADMIN_ENDPOINTS.AUTH.ME).toBe('/auth/admin/me');
    expect(ADMIN_ENDPOINTS.AUTH.REQUEST_OTP).toBe('/auth/request-otp');
    expect(ADMIN_ENDPOINTS.AUTH.VERIFY_OTP).toBe('/auth/verify-otp');
    expect(ADMIN_ENDPOINTS.DASHBOARD.STATS).toBe('/admin/dashboard/stats');
    expect(ADMIN_ENDPOINTS.DASHBOARD.REPORTS).toBe('/admin/dashboard/reports');
    expect(ADMIN_ENDPOINTS.LEADS.KANBAN).toBe('/leads/kanban');
    expect(ADMIN_ENDPOINTS.LEADS.ASSIGNEES).toBe('/leads/assignees');
    expect(ADMIN_ENDPOINTS.OPPORTUNITIES.LIST).toBe('/opportunities');
    expect(ADMIN_ENDPOINTS.CALLBACKS.LIST).toBe('/callbacks');
    expect(ADMIN_ENDPOINTS.PROPERTIES.HUB).toBe('/properties/hub');
    expect(ADMIN_ENDPOINTS.VERIFICATION.VERIFY_AND_APPROVE).toBe('/properties/:id/verify-and-approve');
    expect(ADMIN_ENDPOINTS.RECYCLE_BIN.LIST).toBe('/admin/recycle-bin');
    expect(ADMIN_ENDPOINTS.SITE_VISITS.LIST).toBe('/site-visits');
    expect(ADMIN_ENDPOINTS.WHATSAPP.CONVERSATIONS).toBe('/ai/whatsapp/conversations');
    expect(ADMIN_ENDPOINTS.AI_CONSENT.OPT_IN).toBe('/ai/consent/opt-in');
    expect(ADMIN_ENDPOINTS.STAFF.LIST).toBe('/admin/staff');
    expect(ENDPOINTS).toBeDefined();
  });

  it('attaches Authorization header when token is set and clears it', () => {
    setAuthToken('sample-jwt-token-xyz');
    expect(apiClient.defaults.headers.common['Authorization']).toBe('Bearer sample-jwt-token-xyz');
    clearAuthToken();
    expect(apiClient.defaults.headers.common['Authorization']).toBeUndefined();
  });

  it('clears auth session on 401 for protected endpoints', async () => {
    useAuthStore.getState().setAuth('expired-jwt', {
      employee_id: 'EMP-0001',
      name: 'Admin User',
      mobile: '9876543210',
      role: 'SUPER_ADMIN',
      permissions: {},
    });

    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const err: any = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, data: { detail: 'Token expired' }, config };
      throw err;
    };

    try {
      await expect(apiClient.get(ADMIN_ENDPOINTS.AUTH.ME)).rejects.toThrow();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().token).toBeNull();
      expect(apiClient.defaults.headers.common['Authorization']).toBeUndefined();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('does NOT auto-logout on 401 for /auth/admin/login or /auth/verify-otp', async () => {
    useAuthStore.getState().setAuth('existing-jwt', {
      employee_id: 'EMP-0002',
      name: 'Staff',
      mobile: '9876543211',
      role: 'SALES',
      permissions: {},
    });

    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const err: any = new Error('Invalid credentials');
      err.config = config;
      err.response = { status: 401, data: { detail: 'Invalid username or password' }, config };
      throw err;
    };

    try {
      await expect(
        apiClient.post(ADMIN_ENDPOINTS.AUTH.LOGIN, { username: 'bad', password: 'bad' })
      ).rejects.toThrow();
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().token).toBe('existing-jwt');

      await expect(
        apiClient.post(ADMIN_ENDPOINTS.AUTH.VERIFY_OTP, { session_id: 's1', otp: '000000' })
      ).rejects.toThrow();
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
