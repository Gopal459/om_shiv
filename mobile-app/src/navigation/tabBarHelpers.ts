import { MainTabParamList } from './types';

export interface TabBarItemMeta {
  routeName: keyof MainTabParamList;
  labelEn: string;
  labelHi: string;
  gradientColors: [string, string];
  activeTint: string;
}

export const TAB_BAR_ITEMS: Record<keyof MainTabParamList, TabBarItemMeta> = {
  HomeTab: {
    routeName: 'HomeTab',
    labelEn: 'Home',
    labelHi: 'होम',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  TestsTab: {
    routeName: 'TestsTab',
    labelEn: 'Test Series',
    labelHi: 'टेस्ट सीरीज़',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  QuizTab: {
    routeName: 'QuizTab',
    labelEn: 'Daily Quiz',
    labelHi: 'डेली क्विज़',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  CurrentAffairsTab: {
    routeName: 'CurrentAffairsTab',
    labelEn: 'Current Affairs',
    labelHi: 'करंट अफेयर्स',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
  ProfileTab: {
    routeName: 'ProfileTab',
    labelEn: 'Profile',
    labelHi: 'प्रोफ़ाइल',
    gradientColors: ['#D7191F', '#B51419'],
    activeTint: '#D7191F',
  },
};

/**
 * Resolve concise, non-truncating tab label and gradient metadata.
 */
export const getTabBarMeta = (
  routeName: string,
  isHindi = false,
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
    label: isHindi ? item.labelHi : item.labelEn,
    gradientColors: item.gradientColors,
    activeTint: item.activeTint,
  };
};
