import { MainTabParamList } from './types';

export interface TabBarItemMeta {
  routeName: keyof MainTabParamList;
  label: string;
  gradientColors: [string, string];
  activeTint: string;
}

export const TAB_BAR_ITEMS: Record<keyof MainTabParamList, TabBarItemMeta> = {
  DashboardTab: {
    routeName: 'DashboardTab',
    label: 'Dashboard',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  LeadsTab: {
    routeName: 'LeadsTab',
    label: 'Leads',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  OpportunitiesTab: {
    routeName: 'OpportunitiesTab',
    label: 'Pipeline',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  PropertiesTab: {
    routeName: 'PropertiesTab',
    label: 'Properties',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  MoreTab: {
    routeName: 'MoreTab',
    label: 'More',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
};

/**
 * Resolve concise, non-truncating CRM tab label and Propira crimson gradient metadata.
 */
export const getTabBarMeta = (
  routeName: string,
): { label: string; gradientColors: [string, string]; activeTint: string } => {
  const item = TAB_BAR_ITEMS[routeName as keyof MainTabParamList];
  if (!item) {
    return {
      label: routeName,
      gradientColors: ['#D7191F', '#B51419'],
      activeTint: '#D7191F',
    };
  }
  return {
    label: item.label,
    gradientColors: item.gradientColors,
    activeTint: item.activeTint,
  };
};
