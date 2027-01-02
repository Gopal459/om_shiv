import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BOOKMARKS_KEY = 'propira_bookmarks_v2';

export interface BookmarkEntry {
  id: string;
  type: 'question' | 'current_affairs' | 'blog';
  title: string;
  subtitle?: string;
  category: string;
  correctAnswer?: string;
  payload?: any;
  savedAt: string;
}

interface BookmarksState {
  items: BookmarkEntry[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  toggleBookmark: (entry: Omit<BookmarkEntry, 'savedAt'>) => void;
  removeBookmark: (id: string) => void;
  isBookmarked: (id: string) => boolean;
}

export const useBookmarksStore = create<BookmarksState>((set, get) => ({
  items: [],
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          set({ items: parsed, hydrated: true });
          return;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    set({ hydrated: true });
  },

  toggleBookmark: (entry) => {
    const existing = get().items.find((i) => i.id === entry.id);
    const next = existing
      ? get().items.filter((i) => i.id !== entry.id)
      : [{ ...entry, savedAt: new Date().toISOString() }, ...get().items];
    set({ items: next });
    AsyncStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next)).catch(() => { });
  },

  removeBookmark: (id) => {
    const next = get().items.filter((i) => i.id !== id);
    set({ items: next });
    AsyncStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next)).catch(() => { });
  },

  isBookmarked: (id) => get().items.some((i) => i.id === id),
}));

export default useBookmarksStore;
