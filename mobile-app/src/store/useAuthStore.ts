import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '../types/auth';
import { setAuthToken, clearAuthToken } from '../api/client';

const TOKEN_KEY = 'propira_access_token';
const USER_KEY = 'propira_user_data';

export interface AuthState {
  token: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  isHydrated: boolean;

  setAuth: (token: string, user: User) => void;
  updateUser: (partial: Partial<User>) => void;
  continueAsGuest: () => void;
  logout: () => void;
  setLoading: (loading: boolean) => void;
  hydrateAuth: () => Promise<string | null>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  isAuthenticated: false,
  isGuest: false,
  isLoading: false,
  isHydrated: false,

  setAuth: (token: string, user: User) => {
    setAuthToken(token);
    set({
      token,
      user,
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    });
    AsyncStorage.setItem(TOKEN_KEY, token).catch(() => { });
    AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => { });
  },

  updateUser: (partial: Partial<User>) => {
    const current = get().user;
    if (!current) return;
    const updated = { ...current, ...partial };
    set({ user: updated });
    AsyncStorage.setItem(USER_KEY, JSON.stringify(updated)).catch(() => { });
  },

  continueAsGuest: () => {
    clearAuthToken();
    set({
      token: null,
      user: null,
      isAuthenticated: false,
      isGuest: true,
      isLoading: false,
    });
  },

  logout: () => {
    clearAuthToken();
    set({
      token: null,
      user: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
    });
    AsyncStorage.removeItem(TOKEN_KEY).catch(() => { });
    AsyncStorage.removeItem(USER_KEY).catch(() => { });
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
        const savedUser = savedUserRaw ? (JSON.parse(savedUserRaw) as User) : null;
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
