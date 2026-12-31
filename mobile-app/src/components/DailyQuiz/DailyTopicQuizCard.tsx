import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { theme } from '../../theme';
import {
  FileQuestionIcon,
  ClockIcon,
  TrophyIcon,
  ArrowRightIcon,
} from '../Icons';
import {
  DailyTopicQuizRaw,
  formatDailyTopicQuizCard,
} from './quizHelpers';

interface DailyTopicQuizCardProps {
  quiz: DailyTopicQuizRaw;
  isHindi?: boolean;
  variant?: 'carousel' | 'full';
  onStart: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Matches website DailyQuizzesSection card 1:1:
 * - Top row: colored category pill on left, LIVE / FREE badge on right
 * - Bold 2-line title
 * - Hairline divider with #topic on left and quiz date on right
 * - Hairline divider with 3 colored icon stats (Qs • Mins • Marks)
 * - Full-width brand orange (#D7191F) "Start Quiz →" button
 */
export const DailyTopicQuizCard: React.FC<DailyTopicQuizCardProps> = ({
  quiz,
  isHindi = false,
  variant = 'carousel',
  onStart,
  style,
}) => {
  const data = formatDailyTopicQuizCard(quiz, isHindi);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onStart}
      style={[
        styles.card,
        variant === 'carousel' ? styles.cardCarousel : styles.cardFull,
        style,
      ]}
    >
      <View>
        {/* Top Row: Category Pill & LIVE / FREE Status Badge */}
        <View style={styles.headerRow}>
          <View
            style={[
              styles.catPill,
              {
                backgroundColor: data.categoryColors.bg,
                borderColor: data.categoryColors.border,
              },
            ]}
          >
            <Text
              style={[styles.catPillText, { color: data.categoryColors.text }]}
              numberOfLines={1}
            >
              {data.categoryLabel}
            </Text>
          </View>

          {data.isLive ? (
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>{data.statusLabel}</Text>
            </View>
          ) : (
            <View style={styles.freePill}>
              <Text style={styles.freePillText}>{data.statusLabel}</Text>
            </View>
          )}
        </View>

        {/* Quiz Title */}
        <Text style={styles.title} numberOfLines={2}>
          {data.title}
        </Text>

        {/* Sub-Topic & Quiz Date Strip */}
        <View style={styles.topicStrip}>
          <Text style={styles.topicText} numberOfLines={1}>
            {data.topicLabel}
          </Text>
          {data.dateLabel ? (
            <Text style={styles.dateText} numberOfLines={1}>
              {data.dateLabel}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Bottom Stats + Start Quiz CTA */}
      <View style={styles.footer}>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <FileQuestionIcon size={15} color="#D7191F" />
            <Text style={styles.statText}>{data.questionsLabel}</Text>
          </View>

          <Text style={styles.statDot}>•</Text>

          <View style={styles.statItem}>
            <ClockIcon size={15} color="#0891B2" />
            <Text style={styles.statText}>{data.durationLabel}</Text>
          </View>

          <Text style={styles.statDot}>•</Text>

          <View style={styles.statItem}>
            <TrophyIcon size={15} color="#F59E0B" />
            <Text style={styles.statText}>{data.marksLabel}</Text>
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onStart}
          style={styles.ctaBtn}
        >
          <Text style={styles.ctaBtnText}>{data.ctaLabel}</Text>
          <ArrowRightIcon size={15} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    justifyContent: 'space-between',
    ...theme.shadows.card,
  },
  cardCarousel: {
    width: 292,
  },
  cardFull: {
    width: '100%',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  catPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
    maxWidth: '68%',
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  livePillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#047857',
    letterSpacing: 0.5,
  },
  freePill: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  freePillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B51419',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 22,
    minHeight: 44,
  },
  topicStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  topicText: {
    flex: 1,
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  dateText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  footer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 14,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
  },
  statDot: {
    fontSize: 13,
    color: '#CBD5E1',
    fontWeight: '700',
  },
  ctaBtn: {
    width: '100%',
    backgroundColor: '#D7191F',
    borderRadius: 12,
    paddingVertical: 11.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ctaBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

export default DailyTopicQuizCard;

