/**
 * Single source of truth for Propira helpline & WhatsApp contact numbers (WEB-019).
 * Prevents dummy numbers (98290 12345 / 99290 00000) or conflicting numbers on the same listing.
 */

const RAW_PHONE = (
  process.env.NEXT_PUBLIC_CONTACT_PHONE ||
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ||
  '+919672525555'
).trim();

const DIGITS = RAW_PHONE.replace(/\D/g, '');
const NORMALIZED_DIGITS = DIGITS.length === 10 ? `91${DIGITS}` : DIGITS || '919672525555';

export const PROPIRA_WHATSAPP_DIGITS = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || NORMALIZED_DIGITS
).replace(/\D/g, '');

export const PROPIRA_PHONE_E164 = `+${NORMALIZED_DIGITS}`;

export const PROPIRA_PHONE_DISPLAY =
  NORMALIZED_DIGITS.length === 12 && NORMALIZED_DIGITS.startsWith('91')
    ? `+91 ${NORMALIZED_DIGITS.slice(2, 7)} ${NORMALIZED_DIGITS.slice(7)}`
    : PROPIRA_PHONE_E164;

export function buildWhatsAppUrl(message: string): string {
  return `https://wa.me/${PROPIRA_WHATSAPP_DIGITS}?text=${encodeURIComponent(message)}`;
}
