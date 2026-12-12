'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const RECENT_KEY = 'propira_recent_viewed_v1';
const COMPARE_KEY = 'propira_compare_v1';
const MAX_RECENT = 12;
const MAX_COMPARE = 4;

interface PropertyActivityContextValue {
  recentIds: number[];
  compareIds: number[];
  recordViewed: (id: number) => void;
  clearRecent: () => void;
  toggleCompare: (id: number) => void;
  removeCompare: (id: number) => void;
  clearCompare: () => void;
  isCompared: (id: number) => boolean;
}

const PropertyActivityContext = createContext<PropertyActivityContextValue>({
  recentIds: [],
  compareIds: [],
  recordViewed: () => {},
  clearRecent: () => {},
  toggleCompare: () => {},
  removeCompare: () => {},
  clearCompare: () => {},
  isCompared: () => false,
});

function readIds(key: string): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

export const PropertyActivityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [recentIds, setRecentIds] = useState<number[]>([]);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  useEffect(() => {
    setRecentIds(readIds(RECENT_KEY).slice(0, MAX_RECENT));
    setCompareIds(readIds(COMPARE_KEY).slice(0, MAX_COMPARE));
  }, []);

  const recordViewed = useCallback((id: number) => {
    if (!id || !Number.isFinite(id)) return;
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, MAX_RECENT);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecentIds([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // ignore
    }
  }, []);

  const toggleCompare = useCallback((id: number) => {
    if (!id || !Number.isFinite(id)) return;
    setCompareIds((prev) => {
      let next: number[];
      if (prev.includes(id)) {
        next = prev.filter((x) => x !== id);
      } else if (prev.length >= MAX_COMPARE) {
        next = [...prev.slice(1), id];
      } else {
        next = [...prev, id];
      }
      try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const removeCompare = useCallback((id: number) => {
    setCompareIds((prev) => {
      const next = prev.filter((x) => x !== id);
      try {
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    try {
      localStorage.removeItem(COMPARE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const isCompared = useCallback((id: number) => compareIds.includes(id), [compareIds]);

  return (
    <PropertyActivityContext.Provider
      value={{
        recentIds,
        compareIds,
        recordViewed,
        clearRecent,
        toggleCompare,
        removeCompare,
        clearCompare,
        isCompared,
      }}
    >
      {children}
    </PropertyActivityContext.Provider>
  );
};

export const usePropertyActivity = () => useContext(PropertyActivityContext);
