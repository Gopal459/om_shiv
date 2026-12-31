/**
 * Calculate accuracy percentage safely.
 */
export const calculateAccuracy = (scored: number, total: number): string => {
  if (typeof total !== 'number' || isNaN(total) || total <= 0) return '0%';
  if (typeof scored !== 'number' || isNaN(scored) || scored <= 0) return '0%';
  const ratio = Math.round((scored / total) * 100);
  return `${Math.max(0, Math.min(100, isNaN(ratio) ? 0 : ratio))}%`;
};

/**
 * Calculate progress bar ratio percentage (0 - 100).
 */
export const getPerformancePercentage = (scored: number, total: number): number => {
  if (typeof total !== 'number' || isNaN(total) || total <= 0) return 0;
  if (typeof scored !== 'number' || isNaN(scored) || scored <= 0) return 0;
  const ratio = Math.round((scored / total) * 100);
  return Math.max(0, Math.min(100, isNaN(ratio) ? 0 : ratio));
};

/**
 * Parse a number or slash-formatted fraction string like "0 / 1" or "0.0 / 1.0".
 * @param val Number or string representation
 * @param part 'first' for numerator/first number, 'second' for denominator/second number
 */
export const parseSlashNumber = (
  val: unknown,
  part: 'first' | 'second' = 'first'
): number | null => {
  if (typeof val === 'number') {
    return isNaN(val) ? null : val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      const str = part === 'first' ? parts[0] : parts[1];
      const parsed = parseFloat(str?.trim() || '');
      return isNaN(parsed) ? null : parsed;
    }
    const parsed = parseFloat(trimmed);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
};

/**
 * Safely parse subject performance metrics from backend data,
 * handling strings like "0 / 1" (attempted) and "0.0 / 1.0" (score).
 */
export const parseSubjectScores = (
  sp: any
): { scored: number; total: number } => {
  if (!sp || typeof sp !== 'object') {
    return { scored: 0, total: 1 };
  }

  const scoredNum =
    parseSlashNumber(sp.correct) ??
    parseSlashNumber(sp.scored) ??
    parseSlashNumber(sp.score, 'first') ??
    0;

  const totalNum =
    parseSlashNumber(sp.total) ??
    parseSlashNumber(sp.attempted, 'second') ??
    parseSlashNumber(sp.score, 'second') ??
    parseSlashNumber(sp.attempted, 'first') ??
    1;

  const scored = Math.max(0, Math.round(scoredNum));
  const total = Math.max(scored, Math.round(totalNum > 0 ? totalNum : 1));

  return { scored, total };
};

export interface SubjectScoreItem {
  subject: string;
  scored: number;
  total: number;
  color: string;
  icon: string;
}

export interface ResolvedTestResultSummary {
  score: number;
  maxScore: number;
  accuracy: string;
  rank: string;
  title?: string;
  subjects: SubjectScoreItem[];
}

const SUBJECT_BAR_COLORS = ['#16A34A', '#D7191F', '#D7191F', '#8B5CF6', '#EF4444'];

/**
 * Normalizes score floats cleanly (e.g. 3.0 -> 3, 13.666 -> 13.7) without NaN.
 */
export const formatScoreNumber = (val: unknown): number => {
  const num = typeof val === 'number' ? val : parseSlashNumber(val, 'first');
  if (num === null || isNaN(num)) return 0;
  return Number.isInteger(num) ? num : Number(num.toFixed(1));
};

/**
 * Calculates accuracy (%) strictly from correct & incorrect counts.
 */
export const calculateAccuracyFromCounts = (
  correct: number,
  incorrect: number,
  fallbackPct?: number | null
): string => {
  const safeCorrect = typeof correct === 'number' && !isNaN(correct) ? Math.max(0, correct) : 0;
  const safeIncorrect = typeof incorrect === 'number' && !isNaN(incorrect) ? Math.max(0, incorrect) : 0;
  const attempted = safeCorrect + safeIncorrect;
  if (attempted > 0) {
    return `${Math.max(0, Math.min(100, Math.round((safeCorrect / attempted) * 100)))}%`;
  }
  if (typeof fallbackPct === 'number' && !isNaN(fallbackPct) && fallbackPct > 0) {
    return `${Math.max(0, Math.min(100, Math.round(fallbackPct)))}%`;
  }
  return '0%';
};

/**
 * Normalizes rank display cleanly (e.g. "1" -> "#1", avoids "##1", keeps "%ile" badges).
 */
export const formatRankDisplay = (rawRank: unknown, totalStudents?: unknown): string => {
  if (rawRank === null || rawRank === undefined) return '-';
  const str = String(rawRank).trim();
  if (!str || str === '-' || str.toLowerCase() === 'none' || str.toLowerCase() === 'null') {
    return '-';
  }
  if (str.includes('%')) return str;
  const cleaned = str.replace(/^#+/, '').trim();
  if (!cleaned) return '-';

  const totNum = parseSlashNumber(totalStudents, 'first');
  if (/^\d+$/.test(cleaned) && totNum && totNum > 1) {
    return `#${cleaned} / ${Math.round(totNum)}`;
  }
  return `#${cleaned}`;
};

/**
 * Resolves consistent Score, MaxScore, Accuracy, Rank, Title and Subject Breakdown
 * across /attempts/:examId/result, /dashboard/student-performance, and submitSummary.
 */
export const resolveTestResultSummary = ({
  attemptResult,
  dashboardPerf,
  submitSummary,
}: {
  attemptResult?: any;
  dashboardPerf?: any;
  submitSummary?: {
    score?: number;
    total_marks?: number;
    correct_count?: number;
    incorrect_count?: number;
    skipped_count?: number;
  };
}): ResolvedTestResultSummary | null => {
  const kpi = dashboardPerf?.kpi_metrics;
  const rawSubjects = Array.isArray(dashboardPerf?.subject_performance)
    ? dashboardPerf.subject_performance
    : [];

  const subjects: SubjectScoreItem[] = rawSubjects.map((sp: any, idx: number) => {
    const { scored: subScored, total: subTotal } = parseSubjectScores(sp);
    return {
      subject: sp.subject || sp.name || `Subject ${idx + 1}`,
      scored: subScored,
      total: subTotal,
      color: SUBJECT_BAR_COLORS[idx % SUBJECT_BAR_COLORS.length],
      icon: '📘',
    };
  });

  const hasValidAttemptResult =
    Boolean(attemptResult) && attemptResult.status !== 'pending_declaration';

  const hasValidDashboardKpi =
    Boolean(kpi) && dashboardPerf?.has_attempts !== false;

  if (!hasValidAttemptResult && !hasValidDashboardKpi && !submitSummary && subjects.length === 0) {
    return null;
  }

  // Sum subject totals/correct/score as a reliable fallback if primary attempt result was pending
  let sumSubCorrect = 0;
  let sumSubAttempted = 0;
  let sumSubScore = 0;
  let sumSubMaxScore = 0;
  for (const sp of rawSubjects) {
    const corr = parseSlashNumber(sp?.correct) ?? parseSlashNumber(sp?.scored) ?? 0;
    const att = parseSlashNumber(sp?.attempted, 'first') ?? corr;
    const sc = parseSlashNumber(sp?.score, 'first') ?? corr;
    const maxSc = parseSlashNumber(sp?.score, 'second') ?? parseSlashNumber(sp?.total) ?? parseSlashNumber(sp?.attempted, 'second') ?? 0;
    sumSubCorrect += Math.max(0, corr);
    sumSubAttempted += Math.max(0, att);
    sumSubScore += sc;
    sumSubMaxScore += Math.max(0, maxSc);
  }

  const dScore = hasValidAttemptResult && typeof attemptResult.score === 'number' ? attemptResult.score : null;
  const kpiScore = hasValidDashboardKpi && typeof kpi.your_score === 'number' ? kpi.your_score : null;
  const subScore = submitSummary && typeof submitSummary.score === 'number' ? submitSummary.score : null;

  let resolvedScore =
    (dScore !== null && dScore !== 0 ? dScore : null) ??
    (kpiScore !== null && kpiScore !== 0 ? kpiScore : null) ??
    (subScore !== null && subScore !== 0 ? subScore : null) ??
    (sumSubScore > 0 ? sumSubScore : null) ??
    (sumSubCorrect > 0 ? sumSubCorrect : null) ??
    dScore ??
    kpiScore ??
    subScore ??
    0;
  resolvedScore = formatScoreNumber(resolvedScore);

  const candidateMaxScores = [
    typeof attemptResult?.total_marks === 'number' && attemptResult.total_marks > 0 ? attemptResult.total_marks : 0,
    typeof kpi?.total_marks === 'number' && kpi.total_marks > 0 ? kpi.total_marks : 0,
    typeof submitSummary?.total_marks === 'number' && submitSummary.total_marks > 0 ? submitSummary.total_marks : 0,
    sumSubMaxScore > 0 ? sumSubMaxScore : 0,
    subjects.reduce((acc, s) => acc + s.total, 0),
  ];
  const resolvedMaxScore = formatScoreNumber(
    candidateMaxScores.find((v) => v > 0) || Math.max(resolvedScore, 100)
  );

  // Resolve correct / incorrect counts consistently with whichever source holds the graded answers
  const dCorrect = hasValidAttemptResult && typeof attemptResult.correct_count === 'number' ? attemptResult.correct_count : 0;
  const dIncorrect = hasValidAttemptResult && typeof attemptResult.incorrect_count === 'number' ? attemptResult.incorrect_count : 0;
  const kpiCorrect = hasValidDashboardKpi && typeof kpi.correct_count === 'number' ? kpi.correct_count : 0;
  const kpiIncorrect = hasValidDashboardKpi && typeof kpi.incorrect_count === 'number' ? kpi.incorrect_count : 0;
  const sCorrect = typeof submitSummary?.correct_count === 'number' ? submitSummary.correct_count : 0;
  const sIncorrect = typeof submitSummary?.incorrect_count === 'number' ? submitSummary.incorrect_count : 0;

  let finalCorrect = dCorrect;
  let finalIncorrect = dIncorrect;
  if (dCorrect + dIncorrect === 0) {
    if (kpiCorrect + kpiIncorrect > 0) {
      finalCorrect = kpiCorrect;
      finalIncorrect = kpiIncorrect;
    } else if (sCorrect + sIncorrect > 0) {
      finalCorrect = sCorrect;
      finalIncorrect = sIncorrect;
    } else if (sumSubCorrect > 0) {
      finalCorrect = sumSubCorrect;
      finalIncorrect = Math.max(0, sumSubAttempted - sumSubCorrect);
    }
  }

  const accuracy = calculateAccuracyFromCounts(
    finalCorrect,
    finalIncorrect,
    resolvedScore > 0 && resolvedMaxScore > 0 ? (resolvedScore / resolvedMaxScore) * 100 : null
  );

  const rawRank =
    (attemptResult?.rank !== undefined && attemptResult?.rank !== null && String(attemptResult.rank).trim() !== '' && String(attemptResult.rank) !== '-'
      ? attemptResult.rank
      : null) ??
    (kpi?.rank && kpi.rank !== '-' && kpi.rank !== 'None' ? kpi.rank : null) ??
    (kpi?.top_pct_badge ? String(kpi.top_pct_badge).replace(/^✓\s*/, '') : null) ??
    (typeof kpi?.percentile === 'number' && kpi.percentile > 0 ? `${Math.round(kpi.percentile)}%ile` : null);

  const rank = formatRankDisplay(rawRank, kpi?.total_students);

  const pct = resolvedMaxScore > 0 ? (resolvedScore / resolvedMaxScore) * 100 : 0;
  let celebrationTitle: string | undefined;
  if (kpi?.performance_badge) {
    const cleanBadge = String(kpi.performance_badge).replace(/^✓\s*/, '').trim();
    if (!(resolvedScore > 0 && cleanBadge.toLowerCase().includes('keep practicing'))) {
      celebrationTitle = cleanBadge;
    }
  }
  if (!celebrationTitle) {
    celebrationTitle = pct >= 80 ? 'Outstanding!' : pct >= 50 ? 'Good Effort!' : resolvedScore > 0 ? 'Good Start!' : 'Keep Practicing!';
  }

  return {
    score: resolvedScore,
    maxScore: resolvedMaxScore,
    accuracy,
    rank,
    title: celebrationTitle,
    subjects,
  };
};
