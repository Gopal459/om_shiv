export interface CookieConsentState {
  decided: boolean;
  analytics: boolean;
  ads: boolean;
  updatedAt?: string;
}

const STORAGE_KEY = 'propira_cookie_consent';

export function getCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (typeof parsed.decided !== 'boolean') return null;
    return {
      decided: parsed.decided,
      analytics: Boolean(parsed.analytics),
      ads: Boolean(parsed.ads),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function saveCookieConsent(prefs: { analytics: boolean; ads: boolean }): CookieConsentState {
  const next: CookieConsentState = {
    decided: true,
    analytics: Boolean(prefs.analytics),
    ads: Boolean(prefs.ads),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors in private browsing modes
    }
  }
  return next;
}
