'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export interface WebsiteUser {
  id: string;
  name: string;
  mobile: string;
  email: string;
  city: string;
  gender: string;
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
  updateProfile: (patch: Partial<WebsiteUser>) => void;
  addListing: (item: Omit<UserListingItem, 'id' | 'status' | 'createdAt'>) => void;
  addAlert: (item: Omit<UserAlertItem, 'id' | 'createdAt'>) => void;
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
  updateProfile: () => {},
  addListing: () => {},
  addAlert: () => {},
  markNotificationsRead: () => {},
  logout: () => {},
});

const AUTH_KEY = 'alwarmap_member_auth';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<WebsiteUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [myListings, setMyListings] = useState<UserListingItem[]>([]);
  const [myAlerts, setMyAlerts] = useState<UserAlertItem[]>([]);
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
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
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setReady(true);
    }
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
        desc: `Welcome to AlwarMap.com, ${newUser.name}! Your account is active.`,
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
  };

  const updateProfile = (patch: Partial<WebsiteUser>) => {
    if (!user) return;
    const updated = { ...user, ...patch };
    setUser(updated);
    persist({ user: updated, token, myListings, myAlerts, notifications });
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
        desc: `${item.title} in ${item.locality} has been sent to our AlwarMap verification team.`,
        time: 'Just now',
        unread: true,
      },
      ...notifications,
    ];
    setMyListings(nextListings);
    setNotifications(nextNotifs);
    persist({ user, token, myListings: nextListings, myAlerts, notifications: nextNotifs });
  };

  const addAlert = (item: Omit<UserAlertItem, 'id' | 'createdAt'>) => {
    const nextAlert: UserAlertItem = {
      ...item,
      id: Date.now(),
      createdAt: 'Just now',
    };
    const nextAlerts = [nextAlert, ...myAlerts];
    const nextNotifs: UserNotificationItem[] = [
      {
        id: Date.now() + 2,
        title: 'Requirement Alert Activated',
        desc: `You will receive WhatsApp & email alerts for ${item.requirement} in ${item.locality}.`,
        time: 'Just now',
        unread: true,
      },
      ...notifications,
    ];
    setMyAlerts(nextAlerts);
    setNotifications(nextNotifs);
    persist({ user, token, myListings, myAlerts: nextAlerts, notifications: nextNotifs });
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
