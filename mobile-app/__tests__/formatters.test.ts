import { describe, it, expect } from 'bun:test';
import {
  sanitizePhone,
  buildTelUrl,
  buildWhatsAppUrl,
  formatInrPrice,
  formatRelativeDate,
  safeList,
} from '../src/utils/formatters';

describe('Formatting and Safe List Helpers', () => {
  describe('sanitizePhone', () => {
    it('strips non-digit characters from formatted phone numbers', () => {
      expect(sanitizePhone('+91 98765-43210')).toBe('919876543210');
      expect(sanitizePhone('(011) 2345 6789')).toBe('01123456789');
      expect(sanitizePhone('9876543210')).toBe('9876543210');
    });

    it('returns empty string for null, undefined, or non-numeric input', () => {
      expect(sanitizePhone(null)).toBe('');
      expect(sanitizePhone(undefined)).toBe('');
      expect(sanitizePhone('')).toBe('');
      expect(sanitizePhone('   abc-def  ')).toBe('');
    });
  });

  describe('buildTelUrl', () => {
    it('returns null for empty or invalid phone inputs', () => {
      expect(buildTelUrl('')).toBeNull();
      expect(buildTelUrl(null)).toBeNull();
      expect(buildTelUrl(undefined)).toBeNull();
      expect(buildTelUrl('no-digits')).toBeNull();
    });

    it('builds valid tel URLs preserving international prefix when applicable', () => {
      expect(buildTelUrl('+91 98765-43210')).toBe('tel:+919876543210');
      expect(buildTelUrl('9876543210')).toBe('tel:9876543210');
    });
  });

  describe('buildWhatsAppUrl', () => {
    it('returns null when phone is missing or invalid', () => {
      expect(buildWhatsAppUrl('')).toBeNull();
      expect(buildWhatsAppUrl(null)).toBeNull();
    });

    it('prefixes 10-digit Indian numbers with 91 and encodes message text', () => {
      expect(buildWhatsAppUrl('9876543210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi');
      expect(buildWhatsAppUrl('+91 98765-43210', 'Hello & Welcome')).toBe(
        'https://wa.me/919876543210?text=Hello%20%26%20Welcome',
      );
      expect(buildWhatsAppUrl('09876543210')).toBe('https://wa.me/919876543210');
    });
  });

  describe('formatInrPrice', () => {
    it('formats Crores, Lakhs, and smaller INR amounts cleanly', () => {
      expect(formatInrPrice(12500000)).toBe('₹1.25 Cr');
      expect(formatInrPrice(10000000)).toBe('₹1 Cr');
      expect(formatInrPrice(4500000)).toBe('₹45 L');
      expect(formatInrPrice(1250000)).toBe('₹12.5 L');
      expect(formatInrPrice(25000)).toBe('₹25,000');
      expect(formatInrPrice(0)).toBe('₹0');
    });

    it('handles null, undefined, and NaN gracefully', () => {
      expect(formatInrPrice(null)).toBe('—');
      expect(formatInrPrice(undefined)).toBe('—');
      expect(formatInrPrice(Number.NaN)).toBe('—');
    });
  });

  describe('formatRelativeDate', () => {
    const now = new Date('2026-12-31T12:00:00.000Z');

    it('returns fallback for empty or invalid dates', () => {
      expect(formatRelativeDate(null, now)).toBe('—');
      expect(formatRelativeDate(undefined, now)).toBe('—');
      expect(formatRelativeDate('not-a-date', now)).toBe('—');
    });

    it('formats recent past timestamps accurately', () => {
      expect(formatRelativeDate('2026-12-31T11:59:40.000Z', now)).toBe('Just now');
      expect(formatRelativeDate('2026-12-31T11:45:00.000Z', now)).toBe('15m ago');
      expect(formatRelativeDate('2026-12-31T09:00:00.000Z', now)).toBe('3h ago');
      expect(formatRelativeDate('2026-12-30T10:00:00.000Z', now)).toBe('Yesterday');
      expect(formatRelativeDate('2026-12-27T12:00:00.000Z', now)).toBe('4d ago');
    });

    it('formats upcoming timestamps and older dates cleanly', () => {
      expect(formatRelativeDate('2026-12-31T14:00:00.000Z', now)).toBe('In 2h');
      expect(formatRelativeDate('2027-01-01T12:00:00.000Z', now)).toBe('Tomorrow');
      expect(formatRelativeDate('2026-11-10T10:00:00.000Z', now)).toMatch(/10 Nov 2026/);
    });
  });

  describe('safeList', () => {
    it('extracts arrays from direct arrays, standard wrapper keys, and nested data', () => {
      expect(safeList([1, 2, 3])).toEqual([1, 2, 3]);
      expect(safeList({ items: [1, 2] })).toEqual([1, 2]);
      expect(safeList({ data: { results: ['a', 'b'] } })).toEqual(['a', 'b']);
      expect(safeList({ custom: [10] }, ['custom'])).toEqual([10]);
    });

    it('returns empty array for null, undefined, or non-array payloads', () => {
      expect(safeList(null)).toEqual([]);
      expect(safeList(undefined)).toEqual([]);
      expect(safeList({})).toEqual([]);
      expect(safeList({ items: 'not-an-array' })).toEqual([]);
    });
  });
});
