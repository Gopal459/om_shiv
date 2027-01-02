const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const DEFAULT_LIST_KEYS = [
  'items',
  'data',
  'results',
  'rows',
  'list',
  'records',
  'leads',
  'properties',
  'opportunities',
  'callbacks',
  'visits',
  'siteVisits',
  'conversations',
  'messages',
  'staff',
  'users',
];

/**
 * Strips all non-numeric characters from a phone number string.
 */
export function sanitizePhone(raw?: string | null): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.replace(/\D/g, '');
}

/**
 * Builds a `tel:` URI for dialing a phone number, or `null` when invalid.
 */
export function buildTelUrl(raw?: string | null): string | null {
  const digits = sanitizePhone(raw);
  if (!digits) {
    return null;
  }

  const trimmed = (raw ?? '').trim();
  if (trimmed.startsWith('+') || (digits.length === 12 && digits.startsWith('91'))) {
    return `tel:+${digits}`;
  }
  return `tel:${digits}`;
}

/**
 * Builds a `https://wa.me/...` WhatsApp deep link, normalizing 10-digit Indian numbers.
 */
export function buildWhatsAppUrl(raw?: string | null, text?: string): string | null {
  const digits = sanitizePhone(raw);
  if (!digits) {
    return null;
  }

  let waNumber = digits;
  if (digits.length === 10) {
    waNumber = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    waNumber = `91${digits.slice(1)}`;
  }

  const base = `https://wa.me/${waNumber}`;
  if (text && text.trim().length > 0) {
    return `${base}?text=${encodeURIComponent(text)}`;
  }
  return base;
}

/**
 * Formats an INR amount using Indian numbering units (Cr, L, or comma-separated INR).
 */
export function formatInrPrice(price?: number | null): string {
  if (price === null || price === undefined || typeof price !== 'number' || !Number.isFinite(price)) {
    return '—';
  }
  if (price === 0) {
    return '₹0';
  }

  const sign = price < 0 ? '-' : '';
  const abs = Math.abs(price);

  if (abs >= 1_00_00_000) {
    const crores = Number((abs / 1_00_00_000).toFixed(2));
    return `${sign}₹${crores} Cr`;
  }

  if (abs >= 1_00_000) {
    const lakhs = Number((abs / 1_00_000).toFixed(2));
    return `${sign}₹${lakhs} L`;
  }

  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

/**
 * Formats an ISO timestamp into a concise relative string (past or upcoming).
 */
export function formatRelativeDate(iso?: string | null, now: Date = new Date()): string {
  if (!iso || typeof iso !== 'string') {
    return '—';
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  const diffMs = now.getTime() - date.getTime();
  const absMs = Math.abs(diffMs);
  const isFuture = diffMs < 0;

  if (absMs < 60_000) {
    return isFuture ? 'Soon' : 'Just now';
  }

  const mins = Math.floor(absMs / 60_000);
  if (mins < 60) {
    return isFuture ? `In ${mins}m` : `${mins}m ago`;
  }

  const hours = Math.floor(absMs / 3_600_000);
  if (hours < 24) {
    return isFuture ? `In ${hours}h` : `${hours}h ago`;
  }

  const days = Math.floor(absMs / 86_400_000);
  if (days === 1) {
    return isFuture ? 'Tomorrow' : 'Yesterday';
  }
  if (days < 7) {
    return isFuture ? `In ${days}d` : `${days}d ago`;
  }

  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * Safely extracts an array from varied API response envelopes without throwing.
 */
export function safeList<T = unknown>(res: unknown, keys?: string[]): T[] {
  if (Array.isArray(res)) {
    return res as T[];
  }
  if (!res || typeof res !== 'object') {
    return [];
  }

  const record = res as Record<string, unknown>;
  const candidateKeys = keys && keys.length > 0 ? keys : DEFAULT_LIST_KEYS;

  for (const key of candidateKeys) {
    const val = record[key];
    if (Array.isArray(val)) {
      return val as T[];
    }
  }

  if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
    const nested = record.data as Record<string, unknown>;
    for (const key of candidateKeys) {
      const val = nested[key];
      if (Array.isArray(val)) {
        return val as T[];
      }
    }
  }

  return [];
}
