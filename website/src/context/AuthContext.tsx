'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { API_BASE } from '@/lib/api';
import { captureUtmParams } from '@/lib/utm';

export interface WebsiteUser {
  id: string;
  name: string;
  mobile: string;
  email: string;
  city: string;
  gender: string;
  user_role?: 'BUYER' | 'TENANT' | 'OWNER' | 'AGENT' | 'BUILDER';
  provider: 'whatsapp' | 'google' | 'facebook';
  whatsapp_verified: boolean;
  avatarUrl?: string;
}

export interface UserListingItem {
  id: number;
  title: string;
  transactionType: string;
  category: string;
  locality: string;
  expectedPrice: string;
  status: 'Under Review' | 'Active';
  createdAt: string;
}

export interface UserAlertItem {
  id: number;
  requirement: string;
  locality: string;
  budget: string;
  createdAt: string;
}

export interface UserNotificationItem {
  id: number;
  title: string;
  desc: string;
  time: string;
  unread: boolean;
}

interface AuthContextValue {
  user: WebsiteUser | null;
  token: string | null;
  ready: boolean;
  myListings: UserListingItem[];
  myAlerts: UserAlertItem[];
  notifications: UserNotificationItem[];
  loginSuccess: (user: WebsiteUser, token: string) => void;
  updateProfile: (patch: Partial<WebsiteUser>) => Promise<{ ok: boolean; error?: string }>;
  addListing: (item: Omit<UserListingItem, 'id' | 'status' | 'createdAt'>) => void;
  addAlert: (item: Omit<UserAlertItem, 'id' | 'createdAt'>) => Promise<{ ok: boolean; error?: string }>;
  markNotificationsRead: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  ready: false,
  myListings: [],
  myAlerts: [],
  notifications: [],
  loginSuccess: () => {},
  updateProfile: async () => ({ ok: false }),
  addListing: () => {},
  addAlert: async () => ({ ok: false }),
  markNotificationsRead: () => {},
  logout: () => {},
});

const AUTH_KEY = 'Propira_member_auth';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<WebsiteUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [myListings, setMyListings] = useState<UserListingItem[]>([]);
  const [myAlerts, setMyAlerts] = useState<UserAlertItem[]>([]);
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [ready, setReady] = useState(false);

  const syncFromServer = async (authToken: string) => {
    try {
      const res = await fetch(`${API_BASE}/v1/public/account/state`, {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setUser(null);
        setToken(null);
        setMyListings([]);
        setMyAlerts([]);
        setNotifications([]);
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(AUTH_KEY);
        }
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.user) {
        setUser(data.user);
      }
      if (Array.isArray(data?.alerts)) {
        setMyAlerts(data.alerts);
      }
      let nextNotifs = notifications;
      if (Array.isArray(data?.notifications) && data.notifications.length > 0) {
        const existingIds = new Set(notifications.map((n) => n.id));
        const incoming = (data.notifications as UserNotificationItem[]).filter(
          (n) => !existingIds.has(n.id)
        );
        if (incoming.length > 0) {
          nextNotifs = [...incoming, ...notifications];
          setNotifications(nextNotifs);
        }
      }
      persist({
        user: data?.user || user,
        token: authToken,
        myListings,
        myAlerts: Array.isArray(data?.alerts) ? data.alerts : myAlerts,
        notifications: nextNotifs,
      });
    } catch {
      // ignore network error
    }
  };

  useEffect(() => {
    captureUtmParams();
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.user && parsed?.token) {
          setUser(parsed.user);
          setToken(parsed.token);
          if (Array.isArray(parsed.myListings)) setMyListings(parsed.myListings);
          if (Array.isArray(parsed.myAlerts)) setMyAlerts(parsed.myAlerts);
          if (Array.isArray(parsed.notifications)) setNotifications(parsed.notifications);
          void syncFromServer(parsed.token);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setReady(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = (next: {
    user: WebsiteUser | null;
    token: string | null;
    myListings: UserListingItem[];
    myAlerts: UserAlertItem[];
    notifications: UserNotificationItem[];
  }) => {
    try {
      if (!next.user) {
        localStorage.removeItem(AUTH_KEY);
      } else {
        localStorage.setItem(AUTH_KEY, JSON.stringify(next));
      }
    } catch {
      // ignore
    }
  };

  const loginSuccess = (newUser: WebsiteUser, newToken: string) => {
    const initialNotifs: UserNotificationItem[] = [
      {
        id: Date.now(),
        title:
          newUser.provider === 'whatsapp'
            ? 'WhatsApp OTP Verified'
            : `Signed in with ${newUser.provider === 'google' ? 'Google' : 'Facebook'}`,
        desc: `Welcome to Propira.com, ${newUser.name}! Your account is active.`,
        time: 'Just now',
        unread: true,
      },
    ];
    setUser(newUser);
    setToken(newToken);
    setNotifications(initialNotifs);
    persist({
      user: newUser,
      token: newToken,
      myListings,
      myAlerts,
      notifications: initialNotifs,
    });
    void syncFromServer(newToken);
  };

  const updateProfile = async (
    patch: Partial<WebsiteUser>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!user) return { ok: false, error: 'Not signed in.' };
    const previous = user;
    const updated = { ...user, ...patch };
    setUser(updated);
    persist({ user: updated, token, myListings, myAlerts, notifications });
    if (!token) return { ok: true };
    try {
      const r = await fetch(`${API_BASE}/v1/public/account/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: patch.name,
          email: patch.email,
          city: patch.city,
          gender: patch.gender,
          mobile: patch.mobile,
          user_role: patch.user_role,
          avatar_url: patch.avatarUrl,
        }),
      });
      const res = await r.json().catch(() => null);
      if (!r.ok) {
        setUser(previous);
        persist({ user: previous, token, myListings, myAlerts, notifications });
        const detail =
          typeof res?.detail === 'string'
            ? res.detail
            : Array.isArray(res?.detail) && res.detail[0]?.msg
              ? String(res.detail[0].msg)
              : 'Failed to update profile.';
        return { ok: false, error: detail };
      }
      if (res?.user) {
        setUser(res.user);
        persist({ user: res.user, token, myListings, myAlerts, notifications });
      }
      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  const addListing = (item: Omit<UserListingItem, 'id' | 'status' | 'createdAt'>) => {
    const nextListing: UserListingItem = {
      ...item,
      id: Date.now(),
      status: 'Under Review',
      createdAt: 'Just now',
    };
    const nextListings = [nextListing, ...myListings];
    const nextNotifs: UserNotificationItem[] = [
      {
        id: Date.now() + 1,
        title: 'Property Submitted for Verification',
        desc: `${item.title} in ${item.locality} has been sent to our Propira verification team.`,
        time: 'Just now',
        unread: true,
      },
      ...notifications,
    ];
    setMyListings(nextListings);
    setNotifications(nextNotifs);
    persist({ user, token, myListings: nextListings, myAlerts, notifications: nextNotifs });
  };

  const addAlert = async (
    item: Omit<UserAlertItem, 'id' | 'createdAt'>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!token) {
      return { ok: false, error: 'Please sign in again to save your requirement alert.' };
    }
    try {
      const r = await fetch(`${API_BASE}/v1/public/account/alerts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          requirement: item.requirement,
          locality: item.locality,
          budget: item.budget,
        }),
      });
      const res = await r.json().catch(() => null);
      if (!r.ok) {
        const detail =
          typeof res?.detail === 'string'
            ? res.detail
            : 'Failed to save alert on server.';
        return { ok: false, error: detail };
      }
      const nextAlerts: UserAlertItem[] = Array.isArray(res?.alerts)
        ? res.alerts
        : [
            {
              ...item,
              id: Date.now(),
              createdAt: 'Just now',
            },
            ...myAlerts,
          ];
      const nextNotifs: UserNotificationItem[] = [
        {
          id: Date.now() + 2,
          title: 'Requirement Alert Activated',
          desc: `You will receive WhatsApp & in-app alerts for ${item.requirement} in ${item.locality}.`,
          time: 'Just now',
          unread: true,
        },
        ...notifications,
      ];
      setMyAlerts(nextAlerts);
      setNotifications(nextNotifs);
      persist({ user, token, myListings, myAlerts: nextAlerts, notifications: nextNotifs });
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Could not connect to the server (network/CORS error). Please try again.',
      };
    }
  };

  const markNotificationsRead = () => {
    const read = notifications.map((n) => ({ ...n, unread: false }));
    setNotifications(read);
    persist({ user, token, myListings, myAlerts, notifications: read });
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    setMyListings([]);
    setMyAlerts([]);
    setNotifications([]);
    persist({ user: null, token: null, myListings: [], myAlerts: [], notifications: [] });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        ready,
        myListings,
        myAlerts,
        notifications,
        loginSuccess,
        updateProfile,
        addListing,
        addAlert,
        markNotificationsRead,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  return useContext(AuthContext);
}
