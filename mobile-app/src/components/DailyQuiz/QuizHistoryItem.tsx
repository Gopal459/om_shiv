import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { parseDateBadge } from './quizHelpers';
import { LazyImage } from '../LazyImage';

export interface QuizHistoryData {
  id: string | number;
  date: string;
  title: string;
  questions_count: number;
  image_url?: string | null;
}

interface QuizHistoryItemProps {
  item: QuizHistoryData;
  onAttempt: () => void;
}

export const QuizHistoryItem: React.FC<QuizHistoryItemProps> = ({ item, onAttempt }) => {
  const badge = parseDateBadge(item.date);

  return (
    <View style={styles.card}>
      {/* Quiz Thumbnail or Date Badge on Left */}
      {item.image_url ? (
        <View style={styles.thumbWrap}>
          <LazyImage
            source={item.image_url}
            style={styles.thumbImg}
            resizeMode="cover"
            borderRadius={8}
            fallbackNode={
              <View style={styles.dateBadgeInner}>
                <Text style={styles.dayText}>{badge.day}</Text>
                <Text style={styles.monthText}>{badge.month}</Text>
              </View>
            }
          />
        </View>
      ) : (
        <View style={styles.dateBadge}>
          <Text style={styles.dayText}>{badge.day}</Text>
          <Text style={styles.monthText}>{badge.month}</Text>
        </View>
      )}

      {/* Quiz Details */}
      <View style={styles.details}>
        <Text style={styles.title} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={styles.subMeta}>{item.questions_count || 10} Questions</Text>
      </View>

      {/* Attempt Button */}
      <TouchableOpacity activeOpacity={0.8} onPress={onAttempt} style={styles.attemptBtn}>
        <Text style={styles.attemptText}>Attempt</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  dateBadge: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
    marginRight: 14,
  },
  thumbWrap: {
    width: 46,
    height: 46,
    marginRight: 14,
    borderRadius: 8,
    overflow: 'hidden',
  },
  thumbImg: {
    width: 46,
    height: 46,
    backgroundColor: '#FEF2F2',
  },
  dateBadgeInner: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  dayText: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.accent,
  },
  monthText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.accentDark,
    textTransform: 'uppercase',
  },
  details: {
    flex: 1,
    marginRight: 10,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  subMeta: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  attemptBtn: {
    borderWidth: 1.5,
    borderColor: theme.colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  attemptText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primaryLight,
  },
});

export default QuizHistoryItem;

