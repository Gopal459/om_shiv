import { describe, it, expect } from 'bun:test';
import { formatTimer, getTimerColor } from '../src/components/Timer';
import { parseMathSegments } from '../src/components/MathRenderer';
import { calculatePaletteStats } from '../src/components/QuestionPalette';

describe('UI Component Logic', () => {
  describe('Timer Component Helpers', () => {
    it('formats seconds to HH:MM:SS format matching CBT design', () => {
      expect(formatTimer(8130)).toBe('02:15:30');
      expect(formatTimer(3600)).toBe('01:00:00');
      expect(formatTimer(45)).toBe('00:00:45');
    });

    it('returns appropriate color according to remaining time thresholds', () => {
      expect(getTimerColor(1000)).toBe('#EF4444'); // Normal primaryLight
      expect(getTimerColor(500)).toBe('#1E1E1E');  // Warning accent (< 10m)
      expect(getTimerColor(180)).toBe('#EF4444');  // Danger red (< 5m)
    });
  });

  describe('MathRenderer Segment Parser', () => {
    it('splits mixed text and LaTeX formula tokens correctly', () => {
      const input = 'Solve for x: \\( x^2 + 5x + 6 = 0 \\) and find the roots.';
      const segments = parseMathSegments(input);
      expect(segments.length).toBe(3);
      expect(segments[0]).toEqual({ type: 'text', content: 'Solve for x: ' });
      expect(segments[1]).toEqual({ type: 'math', content: 'x^2 + 5x + 6 = 0' });
      expect(segments[2]).toEqual({ type: 'text', content: ' and find the roots.' });
    });

    it('handles purely textual questions without crashing', () => {
      const input = 'निम्नलिखित में से कौन-सा दुर्ग राजस्थान में स्थित है?';
      const segments = parseMathSegments(input);
      expect(segments.length).toBe(1);
      expect(segments[0]).toEqual({ type: 'text', content: input });
    });
  });

  describe('QuestionPalette Stats Calculator', () => {
    it('aggregates question counts by status correctly', () => {
      const statusMap = {
        q1: 'answered' as const,
        q2: 'answered' as const,
        q3: 'marked' as const,
        q4: 'not_answered' as const,
        q5: 'not_visited' as const,
      };
      const stats = calculatePaletteStats(statusMap);
      expect(stats.answered).toBe(2);
      expect(stats.marked).toBe(1);
      expect(stats.not_answered).toBe(1);
      expect(stats.not_visited).toBe(1);
      expect(stats.total).toBe(5);
    });
  });
});

