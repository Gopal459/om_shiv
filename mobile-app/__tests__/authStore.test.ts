import { describe, it, expect, beforeEach } from 'bun:test';
import { useAuthStore } from '../src/store/useAuthStore';

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it('starts unauthenticated or guest', () => {
    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it('sets authentication token and user data', () => {
    const mockUser = {
      id: 1,
      full_name: 'Amit Sharma',
      email: 'amitsharma@gmail.com',
      student_class: 'RPSC'
    };
    useAuthStore.getState().setAuth('jwt-xyz-123', mockUser);
    
    const state = useAuthStore.getState();
    expect(state.token).toBe('jwt-xyz-123');
    expect(state.user?.full_name).toBe('Amit Sharma');
    expect(state.isAuthenticated).toBe(true);
    expect(state.isGuest).toBe(false);
  });

  it('supports guest mode browsing (Decision 1A)', () => {
    useAuthStore.getState().continueAsGuest();
    const state = useAuthStore.getState();
    expect(state.isGuest).toBe(true);
    expect(state.isAuthenticated).toBe(false);
  });

  it('clears state on logout', () => {
    useAuthStore.getState().setAuth('token', { id: 2, full_name: 'Test', email: 't@t.com' });
    useAuthStore.getState().logout();
    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });
});

