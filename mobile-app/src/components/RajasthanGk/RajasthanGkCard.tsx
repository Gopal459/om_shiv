import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { theme } from '../../theme';
import { ClockIcon } from '../Icons';

export interface RajasthanGkArticleItem {
  id: number | string;
  slug: string;
  subject: string;
  title: string;
  english_title?: string | null;
  read_time?: string | null;
  summary?: string | null;
  english_summary?: string | null;
  target_exams?: string[] | null;
  practice_mcqs?: any[] | null;
  mcqs_count?: number;
  views_count?: number;
  quiz_attempts_count?: number;
}

export const RAJASTHAN_GK_SUBJECTS = [
  { id: 'all', en: 'All Topics', hi: 'सभी विषय' },
  { id: 'history', en: 'History', hi: 'इतिहास' },
  { id: 'art-culture', en: 'Art & Culture', hi: 'कला एवं संस्कृति' },
  { id: 'geography', en: 'Geography', hi: 'भूगोल' },
  { id: 'polity', en: 'Polity', hi: 'राजव्यवस्था' },
  { id: 'economy', en: 'Economy', hi: 'अर्थव्यवस्था' },
  { id: 'misc', en: 'Miscellaneous', hi: 'विविध' },
] as const;

export const getRajasthanGkSubjectLabel = (subject?: string | null, isHindi = false): string => {
  const key = String(subject || 'misc').toLowerCase();
  const found = RAJASTHAN_GK_SUBJECTS.find((s) => s.id === key);
  if (found) return isHindi ? found.hi : found.en.toUpperCase();
  return key.replace(/-/g, ' ').toUpperCase();
};

const cleanSnippet = (raw?: string | null): string => {
  if (!raw) return '';
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/==/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

interface RajasthanGkCardProps {
  article: RajasthanGkArticleItem;
  isHindi?: boolean;
  variant?: 'carousel' | 'full';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Mirrors website /rajasthan-gk card 1:1:
 * - Top row: Warm orange Subject Pill + Read Time
 * - Bold title + 3-line summary snippet
 * - Bottom meta: Practice MCQs count (emerald) + Views & Quiz attempts
 * - Footer CTA: "Read Notes & Quiz →" / "नोट्स पढ़ें और क्विज़ दें →"
 */
export const RajasthanGkCard: React.FC<RajasthanGkCardProps> = ({
  article,
  isHindi = false,
  variant = 'full',
  onPress,
  style,
}) => {
  const title = String(
    (isHindi ? article.title : article.english_title || article.title) || 'Rajasthan GK'
  );
  const summary = cleanSnippet(
    isHindi
      ? article.summary || article.english_summary
      : article.english_summary || article.summary
  );
  const subjectLabel = getRajasthanGkSubjectLabel(article.subject, false);
  const readTime = String(article.read_time || '5 Min Read');
  const mcqsCount =
    typeof article.mcqs_count === 'number'
      ? article.mcqs_count
      : Array.isArray(article.practice_mcqs)
      ? article.practice_mcqs.length
      : 10;
  const views = Number(article.views_count ?? 0);
  const attempts = Number(article.quiz_attempts_count ?? 0);

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[
        styles.card,
        variant === 'carousel' ? styles.cardCarousel : styles.cardFull,
        style,
      ]}
    >
      {/* Top Meta Row: Subject Pill + Read Time */}
      <View style={styles.topRow}>
        <View style={styles.subjectPill}>
          <Text style={styles.subjectPillText} numberOfLines={1}>
            {subjectLabel}
          </Text>
        </View>
        <View style={styles.readTimeBox}>
          <ClockIcon size={12} color="#94A3B8" />
          <Text style={styles.readTimeText} numberOfLines={1}>
            {readTime}
          </Text>
        </View>
      </View>

      {/* Title & Summary */}
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      {summary ? (
        <Text style={styles.summary} numberOfLines={3}>
          {summary}
        </Text>
      ) : null}

      {/* Bottom Stats + CTA */}
      <View style={styles.footer}>
        <View style={styles.statsRow}>
          <Text style={styles.mcqText}>
            ? {mcqsCount} {isHindi ? 'प्रैक्टिस MCQs' : 'Practice MCQs'}
          </Text>
          <Text style={styles.viewsText}>
            👁 {views} • 📝 {attempts}
          </Text>
        </View>

        <View style={styles.ctaRow}>
          <Text style={styles.ctaText}>
            {isHindi ? 'नोट्स पढ़ें और क्विज़ दें' : 'Read Notes & Quiz'}
          </Text>
          <Text style={styles.ctaArrow}>→</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
    justifyContent: 'space-between',
    ...theme.shadows.card,
  },
  cardCarousel: {
    width: 276,
  },
  cardFull: {
    width: '100%',
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  subjectPill: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 7,
    maxWidth: '62%',
  },
  subjectPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B51419',
    letterSpacing: 0.4,
  },
  readTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  readTimeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 22,
    marginBottom: 6,
  },
  summary: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 19,
    marginBottom: 12,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mcqText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  viewsText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  ctaArrow: {
    fontSize: 15,
    fontWeight: '800',
    color: '#D7191F',
  },
});

export default RajasthanGkCard;

