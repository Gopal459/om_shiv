export interface UtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
}

const UTM_STORAGE_KEY = 'propira_utm_params';
const UTM_KEYS: (keyof UtmParams)[] = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
];

export function captureUtmParams(): UtmParams {
  if (typeof window === 'undefined') return {};
  try {
    const sp = new URLSearchParams(window.location.search);
    const fresh: UtmParams = {};
    let hasFresh = false;
    for (const key of UTM_KEYS) {
      const val = sp.get(key)?.trim();
      if (val) {
        fresh[key] = val.slice(0, 120);
        hasFresh = true;
      }
    }
    if (hasFresh) {
      sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const saved = sessionStorage.getItem(UTM_STORAGE_KEY);
    return saved ? (JSON.parse(saved) as UtmParams) : {};
  } catch {
    return {};
  }
}

export function getSavedUtmParams(): UtmParams {
  return captureUtmParams();
}

export function getReferralCodeCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(/(?:^|;\s*)am_ref=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}
