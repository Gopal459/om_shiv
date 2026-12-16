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
  'Bhiwadi Road',
  'Tijara Road',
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
  'Lajpat Nagar',
  'Shastri Nagar',
];

const TYPO_ALIASES: Record<string, string> = {
  alwr: 'alwar',
  alwar: 'alwar',
  alvr: 'alwar',
  aravli: 'aravali vihar',
  aravali: 'aravali vihar',
  bhiwdi: 'bhiwadi road',
  bhiwadi: 'bhiwadi',
  tijra: 'tijara road',
  tijara: 'tijara road',
  tapukra: 'tapukara',
  tapukara: 'tapukara',
  neemrna: 'neemrana',
  neemrana: 'neemrana',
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
  kind: 'Locality' | 'Project' | 'Type' | 'BHK + Colony';
  bhk?: number;
  locality?: string;
}

const TYPE_TERMS = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Plot', 'Flat', 'House', 'Villa', 'Shop', 'Land', 'PG'];

function normalizeColonyQuery(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\bscheme\s*(?:no\.?\s*)?(\d{1,2})\b/g, 'scheme no. $1');
  return TYPO_ALIASES[cleaned] || cleaned;
}

function scoreMatches(normalizedQ: string, items: SearchSuggestion[]): SearchSuggestion[] {
  const scored: { item: SearchSuggestion; score: number }[] = [];
  for (const item of items) {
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
  return scored.map((s) => s.item);
}

export function suggestLocalitiesAndProjects(
  rawQuery: string,
  extraProjects: string[] = [],
  limit = 7,
  liveLocalities?: string[]
): SearchSuggestion[] {
  const q = rawQuery.trim().toLowerCase();

  // Only suggest colonies that have live listings when liveLocalities is loaded.
  const activeColonies =
    liveLocalities && liveLocalities.length > 0
      ? Array.from(new Set(liveLocalities.filter(Boolean)))
      : ALWAR_COLONIES;

  const localityItems: SearchSuggestion[] = activeColonies.map((label) => ({
    label,
    kind: 'Locality' as const,
    locality: label,
  }));

  const projectItems: SearchSuggestion[] = Array.from(new Set(extraProjects.filter(Boolean))).map(
    (label) => ({
      label,
      kind: 'Project' as const,
    })
  );

  if (!q) {
    return localityItems.slice(0, limit);
  }

  // Detect BHK + colony phrase (e.g. "2 bhk scheme 3", "3bhk in tijara", "2 bhk")
  const bhkPhraseMatch = q.match(/^([1-4])\s*\+?\s*bhk(?:\s+(?:in\s+)?(.*))?$/i);
  if (bhkPhraseMatch) {
    const bhkNum = Number(bhkPhraseMatch[1]);
    const restRaw = (bhkPhraseMatch[2] || '').trim();
    const bhkLabel = `${bhkNum} BHK`;

    if (restRaw) {
      const normRest = normalizeColonyQuery(restRaw);
      const matchedColonies = scoreMatches(normRest, localityItems).slice(0, limit - 1);
      const phrases: SearchSuggestion[] = matchedColonies.map((c) => ({
        label: `${bhkLabel} in ${c.label}`,
        kind: 'BHK + Colony',
        bhk: bhkNum,
        locality: c.label,
      }));
      // Also include the exact typed phrase if no live colony matched closely
      if (phrases.length === 0) {
        const prettyRest = normRest.replace(/\b\w/g, (ch) => ch.toUpperCase());
        phrases.push({
          label: `${bhkLabel} in ${prettyRest}`,
          kind: 'BHK + Colony',
          bhk: bhkNum,
          locality: prettyRest,
        });
      }
      return phrases.slice(0, limit);
    }

    // Just "2 bhk" -> suggest "2 BHK" + top live colonies combined
    const topPhrases: SearchSuggestion[] = [
      { label: bhkLabel, kind: 'Type', bhk: bhkNum },
      ...localityItems.slice(0, Math.max(1, limit - 1)).map((c) => ({
        label: `${bhkLabel} in ${c.label}`,
        kind: 'BHK + Colony' as const,
        bhk: bhkNum,
        locality: c.label,
      })),
    ];
    return topPhrases.slice(0, limit);
  }

  // Detect Type + colony phrase (e.g. "plot scheme 8", "flat in tijara", "pg near ...")
  const typePhraseMatch = q.match(/^(plot|flat|house|villa|shop|land|pg)\s+(?:in\s+|near\s+)?(.+)$/i);
  if (typePhraseMatch) {
    const typeWord = typePhraseMatch[1].toUpperCase() === 'PG'
      ? 'PG'
      : typePhraseMatch[1][0].toUpperCase() + typePhraseMatch[1].slice(1).toLowerCase();
    const normRest = normalizeColonyQuery(typePhraseMatch[2]);
    const matchedColonies = scoreMatches(normRest, localityItems).slice(0, limit);
    if (matchedColonies.length > 0) {
      return matchedColonies.map((c) => ({
        label: `${typeWord} in ${c.label}`,
        kind: 'BHK + Colony' as const,
        locality: c.label,
      }));
    }
  }

  const normalizedQ = normalizeColonyQuery(q);
  const pool: SearchSuggestion[] = [
    ...localityItems,
    ...TYPE_TERMS.map((label) => ({ label, kind: 'Type' as const })),
    ...projectItems,
  ];

  return scoreMatches(normalizedQ, pool).slice(0, limit);
}
