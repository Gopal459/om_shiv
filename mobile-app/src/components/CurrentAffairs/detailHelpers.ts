/**
 * Crash-safe Current Affairs detail formatting helpers.
 * Handles plain strings, HTML strings, bilingual objects, and backend Dict schemas
 * ({ label, value }, { heading, paragraphs, bullets, highlightBox, table }, { question, options, ... }).
 */

export const coerceText = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) {
    return val.map(coerceText).filter(Boolean).join('\n');
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const candidate =
      obj.text ??
      obj.value ??
      obj.label ??
      obj.title ??
      obj.name ??
      obj.content ??
      obj.body ??
      obj.option;
    if (candidate !== undefined && candidate !== null) {
      return coerceText(candidate);
    }
  }
  return '';
};

/**
 * Strips unsafe/layout HTML tags while preserving inline study-note formatting
 * (**bold**, ==highlight==, *italic*, <u>underline</u>) so FormattedText renders it properly.
 */
export const stripHtml = (raw: unknown): string => {
  const str = coerceText(raw);
  if (!str) return '';
  return str
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, '==$1==')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, '___U_OPEN___$1___U_CLOSE___')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/___U_OPEN___/g, '<u>')
    .replace(/___U_CLOSE___/g, '</u>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export interface FormattedKeyExamPoint {
  label: string;
  value: string;
}

export const formatKeyExamPoint = (
  pt: unknown,
  isHindi = false
): FormattedKeyExamPoint | null => {
  if (!pt) return null;
  if (typeof pt === 'string' || typeof pt === 'number') {
    const clean = stripHtml(pt);
    return clean ? { label: '', value: clean } : null;
  }
  if (typeof pt === 'object' && !Array.isArray(pt)) {
    const obj = pt as Record<string, unknown>;
    const rawLabel = isHindi
      ? obj.label_hi ?? obj.label ?? obj.title_hi ?? obj.title ?? obj.label_en
      : obj.label_en ?? obj.label ?? obj.title_en ?? obj.title ?? obj.label_hi;
    const rawValue = isHindi
      ? obj.value_hi ?? obj.value ?? obj.point_hi ?? obj.point ?? obj.text ?? obj.value_en
      : obj.value_en ?? obj.value ?? obj.point_en ?? obj.point ?? obj.text ?? obj.value_hi;

    const label = stripHtml(rawLabel);
    const value = stripHtml(rawValue);
    if (!label && !value) return null;
    return { label, value };
  }
  return null;
};

export interface FormattedHighlightBox {
  title: string;
  text: string;
}

export interface FormattedSectionTable {
  headers: string[];
  rows: string[][];
}

export interface FormattedArticleSection {
  heading: string;
  badge: string;
  paragraphs: string[];
  bullets: string[];
  highlightBox: FormattedHighlightBox | null;
  table: FormattedSectionTable | null;
}

const toCleanStringList = (raw: unknown): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => stripHtml(item)).filter(Boolean);
  }
  const single = stripHtml(raw);
  return single ? [single] : [];
};

const formatHighlightBox = (raw: unknown, isHindi: boolean): FormattedHighlightBox | null => {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const text = stripHtml(raw);
    return text ? { title: '', text } : null;
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const title = stripHtml(
      isHindi
        ? obj.title_hi ?? obj.title ?? obj.heading_hi ?? obj.heading ?? obj.title_en
        : obj.title_en ?? obj.title ?? obj.heading_en ?? obj.heading ?? obj.title_hi
    );
    const text = stripHtml(
      isHindi
        ? obj.text_hi ?? obj.text ?? obj.content_hi ?? obj.content ?? obj.text_en
        : obj.text_en ?? obj.text ?? obj.content_en ?? obj.content ?? obj.text_hi
    );
    if (!title && !text) return null;
    return { title, text };
  }
  return null;
};

const formatSectionTable = (raw: unknown): FormattedSectionTable | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const tbl = raw as Record<string, unknown>;
  const rawHeaders = Array.isArray(tbl.headers) ? tbl.headers : [];
  const rawRows = Array.isArray(tbl.rows) ? tbl.rows : [];
  if (rawHeaders.length === 0 && rawRows.length === 0) return null;

  const headers = rawHeaders.map((h) => stripHtml(h));
  const rows = rawRows.map((row) =>
    Array.isArray(row) ? row.map((cell) => stripHtml(cell)) : [stripHtml(row)]
  );

  return { headers, rows };
};

export const formatArticleSection = (
  sec: unknown,
  index = 0,
  isHindi = false
): FormattedArticleSection | null => {
  if (!sec) return null;
  if (typeof sec === 'string') {
    const text = stripHtml(sec);
    return text
      ? { heading: '', badge: '', paragraphs: [text], bullets: [], highlightBox: null, table: null }
      : null;
  }
  if (typeof sec !== 'object' || Array.isArray(sec)) return null;

  const s = sec as Record<string, unknown>;
  const rawHeading = isHindi
    ? s.heading_hi ?? s.heading ?? s.title_hi ?? s.title ?? s.heading_en
    : s.heading_en ?? s.heading ?? s.title_en ?? s.title ?? s.heading_hi;

  const rawBadge = isHindi
    ? s.badge_hi ?? s.badge ?? s.badge_en
    : s.badge_en ?? s.badge ?? s.badge_hi;

  const rawParagraphs = isHindi
    ? s.paragraphs_hi ?? s.paragraphs ?? s.content_hi ?? s.content ?? s.body_hi ?? s.body ?? s.paragraphs_en
    : s.paragraphs_en ?? s.paragraphs ?? s.content_en ?? s.content ?? s.body_en ?? s.body ?? s.paragraphs_hi;

  const rawBullets = isHindi
    ? s.bullets_hi ?? s.bullets ?? s.bullet_points_hi ?? s.bullet_points ?? s.bullets_en
    : s.bullets_en ?? s.bullets ?? s.bullet_points_en ?? s.bullet_points ?? s.bullets_hi;

  const rawHighlight = isHindi
    ? s.highlightBox_hi ?? s.highlightBox ?? s.highlight_box_hi ?? s.highlight_box ?? s.highlightBox_en
    : s.highlightBox_en ?? s.highlightBox ?? s.highlight_box_en ?? s.highlight_box ?? s.highlightBox_hi;

  const rawTable = isHindi
    ? s.table_hi ?? s.table ?? s.table_en
    : s.table_en ?? s.table ?? s.table_hi;

  const heading = stripHtml(rawHeading);
  const badge = stripHtml(rawBadge);
  const paragraphs = toCleanStringList(rawParagraphs);
  const bullets = toCleanStringList(rawBullets);
  const highlightBox = formatHighlightBox(rawHighlight, isHindi);
  const table = formatSectionTable(rawTable);

  if (!heading && paragraphs.length === 0 && bullets.length === 0 && !highlightBox && !table) {
    return null;
  }

  return {
    heading: heading || (index >= 0 ? '' : ''),
    badge,
    paragraphs,
    bullets,
    highlightBox,
    table,
  };
};

export interface FormattedPracticeMcq {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const formatPracticeMcq = (
  mcq: unknown,
  isHindi = false
): FormattedPracticeMcq | null => {
  if (!mcq || typeof mcq !== 'object' || Array.isArray(mcq)) return null;
  const m = mcq as Record<string, unknown>;

  const question = stripHtml(
    isHindi
      ? m.question_hi ?? m.question ?? m.question_en
      : m.question_en ?? m.question ?? m.question_hi
  );
  if (!question) return null;

  const rawOpts = isHindi
    ? m.options_hi ?? m.options ?? m.options_en
    : m.options_en ?? m.options ?? m.options_hi;

  const options = Array.isArray(rawOpts)
    ? rawOpts.map((opt) => stripHtml(opt)).filter(Boolean)
    : [];

  const rawCorrect =
    m.correct_index ?? m.correctIndex ?? m.answer_index ?? m.correct_option_index ?? 0;
  const parsedCorrect = typeof rawCorrect === 'number' ? rawCorrect : parseInt(String(rawCorrect), 10);
  const correctIndex = !isNaN(parsedCorrect) && parsedCorrect >= 0 ? parsedCorrect : 0;

  const explanation = stripHtml(
    isHindi
      ? m.explanation_hi ?? m.explanation ?? m.explanation_en
      : m.explanation_en ?? m.explanation ?? m.explanation_hi
  );

  return {
    question,
    options,
    correctIndex,
    explanation,
  };
};
