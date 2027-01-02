import { describe, it, expect } from 'bun:test';
import { theme } from '../src/theme';

describe('Theme Configuration', () => {
  it('exports correct primary and accent brand colors', () => {
    expect(theme.colors.primary).toBe('#D7191F');
    expect(theme.colors.accent).toBe('#1E1E1E');
    expect(theme.colors.background).toBe('#F7F7F8');
    expect(theme.colors.success).toBe('#16A34A');
    expect(theme.colors.warning).toBe('#EF4444');
    expect(theme.colors.review).toBe('#8B5CF6');
  });

  it('exports typography sizes and weights', () => {
    expect(theme.typography.sizes.xs).toBe(12);
    expect(theme.typography.sizes.base).toBe(16);
    expect(theme.typography.weights.bold).toBe('700');
  });

  it('exports layout spacing tokens', () => {
    expect(theme.spacing.sm).toBe(8);
    expect(theme.spacing.md).toBe(16);
    expect(theme.spacing.lg).toBe(24);
  });
});
