'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { API_BASE } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

interface WishlistContextValue {
  wishlistIds: number[];
  toggleWishlist: (id: number) => void;
  isWishlisted: (id: number) => boolean;
}

const WishlistContext = createContext<WishlistContextValue>({
  wishlistIds: [],
  toggleWishlist: () => {},
  isWishlisted: () => false,
});

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, ready } = useAuth();
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const storageKey = user?.id ? `Propira_wishlist_${user.id}` : 'Propira_wishlist_guest';

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setWishlistIds(parsed.filter((n) => typeof n === 'number'));
        } else {
          setWishlistIds([]);
        }
      } else {
        setWishlistIds([]);
      }
    } catch {
      setWishlistIds([]);
    }

    if (user && token) {
      fetch(`${API_BASE}/v1/public/account/state`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!cancelled && Array.isArray(data?.wishlist_ids)) {
            const ids = data.wishlist_ids.filter((n: unknown) => typeof n === 'number');
            setWishlistIds(ids);
            try {
              localStorage.setItem(storageKey, JSON.stringify(ids));
            } catch {}
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [user, token, ready, storageKey]);

  const toggleWishlist = (id: number) => {
    const willSave = !wishlistIds.includes(id);
    setToastMsg(willSave ? 'Saved to Saved Properties' : 'Removed from Saved Properties');
    setTimeout(() => setToastMsg(null), 2000);
    setWishlistIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    if (user && token) {
      fetch(`${API_BASE}/v1/public/account/wishlist/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ property_id: id }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (Array.isArray(data?.wishlist_ids)) {
            setWishlistIds(data.wishlist_ids);
            try {
              localStorage.setItem(storageKey, JSON.stringify(data.wishlist_ids));
            } catch {}
          }
        })
        .catch(() => {});
    }
  };

  const isWishlisted = (id: number) => wishlistIds.includes(id);

  return (
    <WishlistContext.Provider value={{ wishlistIds, toggleWishlist, isWishlisted }}>
      {children}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-bold shadow-lg pointer-events-none"
        >
          {toastMsg}
        </div>
      )}
    </WishlistContext.Provider>
  );
};

export function useWishlist() {
  return useContext(WishlistContext);
}
