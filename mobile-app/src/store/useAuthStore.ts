import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AdminUser } from '../types/auth';
import { apiClient, setAuthToken, clearAuthToken } from '../api/client';
import { useNotificationStore } from './useNotificationStore';

const TOKEN_KEY = 'access_token';
const USER_KEY = 'admin_user';

export interface AuthState {
  token: string | null;
  user: AdminUser | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  // Backward-compatible legacy flags kept until Task 4 switches navigation
  isGuest: boolean;
  isLoading: boolean;

  setAuth: (token: string, user: AdminUser) => void;
  updateUser: (partial: Partial<AdminUser>) => void;
  hydrateAuth: () => Promise<string | null>;
  logout: () => void;
  continueAsGuest: () => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  isAuthenticated: false,
  isHydrated: false,
  isGuest: false,
  isLoading: false,

  setAuth: (token: string, user: AdminUser) => {
    setAuthToken(token);
    set({
      token,
      user,
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    });
    AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
    AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => {});
  },

  updateUser: (partial: Partial<AdminUser>) => {
    const current = get().user;
    if (!current) return;
    const updated: AdminUser = { ...current, ...partial };
    set({ user: updated });
    AsyncStorage.setItem(USER_KEY, JSON.stringify(updated)).catch(() => {});
  },

  continueAsGuest: () => {
    // Admin CRM app requires authenticated staff login; retained as no-op for legacy callers until Task 4
    clearAuthToken();
    set({
      token: null,
      user: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
    });
  },

  logout: () => {
    const prevToken = get().token;
    const hadActiveAuthHeader = Boolean(
      apiClient.defaults.headers.common?.['Authorization']
    );

    clearAuthToken();
    set({
      token: null,
      user: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
    });
    useNotificationStore.getState().reset();
    AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
    AsyncStorage.removeItem(USER_KEY).catch(() => {});

    if (prevToken && hadActiveAuthHeader) {
      try {
        const { NotificationService } = require('../services/NotificationService');
        NotificationService.unregisterTokenFromBackend(prevToken).catch(() => {});
      } catch {
        // Safe fallback in isolated test environments
      }
    }
  },

  setLoading: (isLoading: boolean) => set({ isLoading }),

  hydrateAuth: async () => {
    try {
      const [savedToken, savedUserRaw] = await Promise.all([
        AsyncStorage.getItem(TOKEN_KEY),
        AsyncStorage.getItem(USER_KEY),
      ]);
      if (savedToken) {
        setAuthToken(savedToken);
        let savedUser: AdminUser | null = null;
        if (savedUserRaw) {
          try {
            savedUser = JSON.parse(savedUserRaw) as AdminUser;
          } catch {
            savedUser = null;
          }
        }
        set({
          token: savedToken,
          user: savedUser,
          isAuthenticated: true,
          isGuest: false,
          isHydrated: true,
        });
        return savedToken;
      }
    } catch {
      // Ignore storage read errors
    }
    set({ isHydrated: true });
    return null;
  },
}));

export default useAuthStore;
