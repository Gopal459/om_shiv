import { describe, it, expect } from 'bun:test';
import { TAB_BAR_ITEMS, getTabBarMeta } from '../src/navigation/tabBarHelpers';
import { MainTabParamList } from '../src/navigation/types';

describe('Propira CRM Bottom Tab Bar Configuration', () => {
  const routes: (keyof MainTabParamList)[] = [
    'DashboardTab',
    'LeadsTab',
    'OpportunitiesTab',
    'PropertiesTab',
    'MoreTab',
  ];

  it('defines clear labels and Propira crimson gradient for all 5 CRM tabs', () => {
    for (const route of routes) {
      const meta = getTabBarMeta(route);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.gradientColors).toEqual(['#D7191F', '#B51419']);
      expect(meta.activeTint).toBe('#D7191F');
    }

    expect(getTabBarMeta('DashboardTab').label).toBe('Dashboard');
    expect(getTabBarMeta('LeadsTab').label).toBe('Leads');
    expect(getTabBarMeta('OpportunitiesTab').label).toBe('Pipeline');
    expect(getTabBarMeta('PropertiesTab').label).toBe('Properties');
    expect(getTabBarMeta('MoreTab').label).toBe('More');
  });

  it('covers all 5 MainTabParamList routes cleanly and falls back safely for unknown routes', () => {
    expect(Object.keys(TAB_BAR_ITEMS)).toEqual(routes);
    expect(Object.keys(TAB_BAR_ITEMS)).toHaveLength(5);

    const unknown = getTabBarMeta('CustomTab');
    expect(unknown.label).toBe('CustomTab');
    expect(unknown.gradientColors).toEqual(['#D7191F', '#B51419']);
    expect(unknown.activeTint).toBe('#D7191F');
  });
});
