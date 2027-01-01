import { describe, it, expect, beforeEach } from 'bun:test';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '../src/store/useAuthStore';
import type { AdminUser } from '../src/types/auth';

describe('useAuthStore (Propira Admin)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useAuthStore.getState().logout();
  });

  it('starts unauthenticated with null token and user', () => {
    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it('stores admin token, user, and permissions in state and AsyncStorage via setAuth', async () => {
    const mockAdmin: AdminUser = {
      id: 1,
      employee_id: 'EMP-0001',
      name: 'Rajesh Sharma',
      email: 'rajesh@propira.com',
      mobile: '9829012345',
      role: 'SALES_MANAGER',
      permissions: {
        leads: ['view_all', 'call_log', 'whatsapp'],
        properties: ['view', 'create'],
      },
      is_active: true,
    };

    useAuthStore.getState().setAuth('jwt-propira-123', mockAdmin);

    const state = useAuthStore.getState();
    expect(state.token).toBe('jwt-propira-123');
    expect(state.user?.name).toBe('Rajesh Sharma');
    expect(state.user?.employee_id).toBe('EMP-0001');
    expect(state.user?.role).toBe('SALES_MANAGER');
    expect(state.user?.permissions?.leads).toEqual(['view_all', 'call_log', 'whatsapp']);
    expect(state.isAuthenticated).toBe(true);

    const storedToken = await AsyncStorage.getItem('access_token');
    const storedUserRaw = await AsyncStorage.getItem('admin_user');
    expect(storedToken).toBe('jwt-propira-123');
    expect(storedUserRaw).toBeTruthy();
    const parsedUser = JSON.parse(storedUserRaw as string) as AdminUser;
    expect(parsedUser.permissions?.properties).toEqual(['view', 'create']);
  });

  it('updates partial admin user fields including permissions via updateUser', async () => {
    useAuthStore.getState().setAuth('jwt-propira-456', {
      employee_id: 'EMP-0002',
      name: 'Anita Verma',
      mobile: '9829000001',
      role: 'STAFF',
      permissions: { leads: ['view_assigned'] },
    });

    useAuthStore.getState().updateUser({
      role: 'VERIFICATION_OFFICER',
      permissions: { properties: ['view', 'verify'] },
    });

    const state = useAuthStore.getState();
    expect(state.user?.role).toBe('VERIFICATION_OFFICER');
    expect(state.user?.permissions?.properties).toEqual(['view', 'verify']);

    const storedUserRaw = await AsyncStorage.getItem('admin_user');
    expect(JSON.parse(storedUserRaw as string).role).toBe('VERIFICATION_OFFICER');
  });

  it('hydrates persisted access_token and admin_user from AsyncStorage', async () => {
    const persistedUser: AdminUser = {
      employee_id: 'EMP-0009',
      name: 'Super Admin',
      email: 'admin@propira.com',
      mobile: '9999999999',
      role: 'SUPER_ADMIN',
      permissions: null,
      is_active: true,
    };
    await AsyncStorage.setItem('access_token', 'persisted-jwt-999');
    await AsyncStorage.setItem('admin_user', JSON.stringify(persistedUser));

    const token = await useAuthStore.getState().hydrateAuth();
    const state = useAuthStore.getState();

    expect(token).toBe('persisted-jwt-999');
    expect(state.isHydrated).toBe(true);
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.employee_id).toBe('EMP-0009');
    expect(state.user?.role).toBe('SUPER_ADMIN');
  });

  it('clears state and AsyncStorage on logout', async () => {
    useAuthStore.getState().setAuth('token', {
      employee_id: 'EMP-0003',
      name: 'Test Staff',
      email: 't@propira.com',
      mobile: '9876543210',
      role: 'STAFF',
      permissions: {},
    });

    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(await AsyncStorage.getItem('access_token')).toBeNull();
    expect(await AsyncStorage.getItem('admin_user')).toBeNull();
  });
});
