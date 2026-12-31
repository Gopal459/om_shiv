import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { Button } from '../Button';
import { formatTestDuration } from './examHelpers';

export interface TestSeriesCardItem {
  id: string | number;
  title: string;
  pattern?: string;
  total_questions: number;
  duration_minutes: number;
  is_free?: boolean;
}

interface TestSeriesCardProps {
  test: TestSeriesCardItem;
  onStart: () => void;
}

export const TestSeriesCard: React.FC<TestSeriesCardProps> = ({ test, onStart }) => {
  const durationText = formatTestDuration(test.duration_minutes || 60);
  const pattern = test.pattern || 'Latest Pattern';
  const questionsCount = Number(test.total_questions || 0);
  const metaParts = [
    pattern,
    ...(questionsCount > 0 ? [`${questionsCount} Questions`] : []),
    durationText,
  ];

  return (
    <View style={styles.card}>
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>
            {test.title}
          </Text>
          {test.is_free && (
            <View style={styles.freeBadge}>
              <Text style={styles.freeText}>FREE</Text>
            </View>
          )}
        </View>

        <Text style={styles.meta}>
          {metaParts.join(' • ')}
        </Text>
      </View>

      <Button
        title="Start Test"
        onPress={onStart}
        variant="primary"
        size="sm"
        style={styles.startBtn}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.lg,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  content: {
    flex: 1,
    marginRight: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    flex: 1,
  },
  freeBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  freeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#16A34A',
  },
  meta: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 6,
  },
  startBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
});

export default TestSeriesCard;

