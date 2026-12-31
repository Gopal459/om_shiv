import { describe, it, expect } from 'bun:test';
import { TAB_BAR_ITEMS, getTabBarMeta } from '../src/navigation/tabBarHelpers';
import { MainTabParamList } from '../src/navigation/types';

describe('Bottom Tab Bar Configuration', () => {
  const routes: (keyof MainTabParamList)[] = [
    'HomeTab',
    'TestsTab',
    'QuizTab',
    'CurrentAffairsTab',
    'ProfileTab',
  ];

  it('defines clear English labels for all 5 tabs in the mobile dock', () => {
    for (const route of routes) {
      const meta = getTabBarMeta(route, false);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.gradientColors).toHaveLength(2);
      expect(meta.activeTint).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    expect(getTabBarMeta('HomeTab', false).label).toBe('Home');
    expect(getTabBarMeta('TestsTab', false).label).toBe('Test Series');
    expect(getTabBarMeta('QuizTab', false).label).toBe('Daily Quiz');
    expect(getTabBarMeta('CurrentAffairsTab', false).label).toBe('Current Affairs');
    expect(getTabBarMeta('ProfileTab', false).label).toBe('Profile');
  });

  it('provides clear localized Hindi labels when Hindi mode is active', () => {
    expect(getTabBarMeta('HomeTab', true).label).toBe('होम');
    expect(getTabBarMeta('TestsTab', true).label).toBe('टेस्ट सीरीज़');
    expect(getTabBarMeta('QuizTab', true).label).toBe('डेली क्विज़');
    expect(getTabBarMeta('CurrentAffairsTab', true).label).toBe('करंट अफेयर्स');
    expect(getTabBarMeta('ProfileTab', true).label).toBe('प्रोफ़ाइल');
  });

  it('covers all 5 MainTabParamList routes cleanly and falls back safely for unknown routes', () => {
    expect(Object.keys(TAB_BAR_ITEMS)).toHaveLength(5);
    const unknown = getTabBarMeta('CustomTab', false);
    expect(unknown.label).toBe('CustomTab');
    expect(unknown.gradientColors).toEqual(['#D7191F', '#B51419']);
  });
});

