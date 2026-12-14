export const ALWAR_COLONIES: string[] = [
  'Alwar',
  'Scheme No. 1',
  'Scheme No. 2',
  'Scheme No. 3',
  'Scheme No. 4',
  'Scheme No. 5',
  'Scheme No. 6',
  'Scheme No. 7',
  'Scheme No. 8',
  'Scheme No. 9',
  'Scheme No. 10',
  'Aravali Vihar',
  'Kala Kuan',
  'Bhiwadi Road',
  'Tijara Road',
  'Vaishali Nagar',
  'Motidungri',
  'Mannaka',
  'Alwar Bypass',
  'Tapukara',
  'Neemrana',
  'Bhiwadi',
  'RIICO Industrial Area',
  'Matsya Industrial Area',
  'Behror',
  'Road No. 2',
  'Station Road',
  'Bhagat Singh Circle',
  'Malviya Nagar',
  'Lajpat Nagar',
  'Shastri Nagar',
];

const TYPO_ALIASES: Record<string, string> = {
  alwr: 'alwar',
  alwar: 'alwar',
  alvr: 'alwar',
  aravli: 'aravali vihar',
  aravali: 'aravali vihar',
  kalakuan: 'kala kuan',
  'kala kua': 'kala kuan',
  bhiwdi: 'bhiwadi road',
  bhiwadi: 'bhiwadi',
  tijra: 'tijara road',
  tijara: 'tijara road',
  tapukra: 'tapukara',
  tapukara: 'tapukara',
  neemrna: 'neemrana',
  neemrana: 'neemrana',
  vaishli: 'vaishali nagar',
  motidungri: 'motidungri',
  ricco: 'riico industrial area',
  riico: 'riico industrial area',
};

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return Math.abs(m - n);
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = tmp;
    }
  }
  return dp[n];
}

export interface SearchSuggestion {
  label: string;
  kind: 'Locality' | 'Project' | 'Type';
}

const TYPE_TERMS = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Plot', 'Flat', 'House', 'Villa', 'Shop', 'Land', 'PG'];

export function suggestLocalitiesAndProjects(
  rawQuery: string,
  extraProjects: string[] = [],
  limit = 7
): SearchSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  const pool: SearchSuggestion[] = [
    ...ALWAR_COLONIES.map((label) => ({ label, kind: 'Locality' as const })),
    ...TYPE_TERMS.map((label) => ({ label, kind: 'Type' as const })),
    ...Array.from(new Set(extraProjects.filter(Boolean))).map((label) => ({
      label,
      kind: 'Project' as const,
    })),
  ];

  if (!q) {
    return [
      'Scheme No. 3',
      'Aravali Vihar',
      'Kala Kuan',
      'Tijara Road',
      'Bhiwadi Road',
      'Vaishali Nagar',
      'Tapukara',
    ].map((label) => ({ label, kind: 'Locality' }));
  }

  // Normalize "scheme 3" -> "scheme no. 3"
  const schemeMatch = q.match(/^scheme\s*(\d{1,2})$/);
  const normalizedQ = schemeMatch
    ? `scheme no. ${schemeMatch[1]}`
    : TYPO_ALIASES[q] || q;

  const scored: { item: SearchSuggestion; score: number }[] = [];
  for (const item of pool) {
    const low = item.label.toLowerCase();
    if (low === normalizedQ) {
      scored.push({ item, score: 0 });
    } else if (low.startsWith(normalizedQ)) {
      scored.push({ item, score: 1 });
    } else if (low.includes(normalizedQ)) {
      scored.push({ item, score: 2 });
    } else {
      const words = low.split(/\s+/);
      const bestDist = Math.min(
        editDistance(normalizedQ, low.slice(0, Math.min(low.length, normalizedQ.length + 2))),
        ...words.map((w) => editDistance(normalizedQ, w))
      );
      const maxAllowed = normalizedQ.length <= 4 ? 1 : 2;
      if (bestDist <= maxAllowed) {
        scored.push({ item, score: 3 + bestDist });
      }
    }
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.item.label.localeCompare(b.item.label, undefined, { numeric: true, sensitivity: 'base' })
  );
  return scored.slice(0, limit).map((s) => s.item);
}
