import { create } from 'zustand';

interface DrawerState {
  isOpen: boolean;
  activeItemId: string;
  activeSubKey: string | null;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setActive: (itemId: string, subKey?: string | null) => void;
}

export const useDrawerStore = create<DrawerState>((set) => ({
  isOpen: false,
  activeItemId: 'DASHBOARD',
  activeSubKey: null,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((s) => ({ isOpen: !s.isOpen })),
  setActive: (itemId, subKey = null) => set({ activeItemId: itemId, activeSubKey: subKey }),
}));

export default useDrawerStore;

