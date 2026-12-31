import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const LANG_KEY = 'propira_lang';

interface LanguageState {
  lang: 'en' | 'hi';
  setLang: (lang: 'en' | 'hi') => void;
  toggleLang: () => void;
  hydrateLang: () => Promise<void>;
}

export const useLanguageStore = create<LanguageState>((set, get) => ({
  lang: 'en',

  setLang: (lang) => {
    set({ lang });
    AsyncStorage.setItem(LANG_KEY, lang).catch(() => { });
  },

  toggleLang: () => {
    const next = get().lang === 'en' ? 'hi' : 'en';
    set({ lang: next });
    AsyncStorage.setItem(LANG_KEY, next).catch(() => { });
  },

  hydrateLang: async () => {
    try {
      const saved = await AsyncStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'hi') set({ lang: saved });
    } catch {
      // ignore
    }
  },
}));

export default useLanguageStore;

