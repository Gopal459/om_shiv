import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { QuestionStatus } from '../types/exam';

export interface PaletteStats {
  answered: number;
  marked: number;
  not_answered: number;
  not_visited: number;
  total: number;
}

export const calculatePaletteStats = (statusMap: Record<string, QuestionStatus>): PaletteStats => {
  let answered = 0;
  let marked = 0;
  let not_answered = 0;
  let not_visited = 0;

  Object.values(statusMap).forEach((st) => {
    if (st === 'answered') answered++;
    else if (st === 'marked') marked++;
    else if (st === 'not_answered') not_answered++;
    else if (st === 'not_visited') not_visited++;
  });

  return {
    answered,
    marked,
    not_answered,
    not_visited,
    total: Object.keys(statusMap).length,
  };
};

export const getStatusColor = (status: QuestionStatus): string => {
  switch (status) {
    case 'answered':
      return theme.colors.success;    // Green
    case 'marked':
      return theme.colors.review;     // Purple
    case 'not_answered':
      return theme.colors.warning;    // Red
    case 'not_visited':
    default:
      return theme.colors.unvisited;  // Gray
  }
};

interface QuestionPaletteProps {
  questionsCount: number;
  currentIndex: number;
  statusMap: Record<string, QuestionStatus>;
  questionIds: string[];
  onSelectQuestion: (index: number) => void;
  onClose?: () => void;
}

export const QuestionPalette: React.FC<QuestionPaletteProps> = ({
  questionsCount,
  currentIndex,
  statusMap,
  questionIds,
  onSelectQuestion,
}) => {
  const stats = calculatePaletteStats(statusMap);

  return (
    <View style={styles.container}>
      {/* Legend summary pills */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.success }]} />
          <Text style={styles.legendText}>Answered ({stats.answered})</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.warning }]} />
          <Text style={styles.legendText}>Unanswered ({stats.not_answered})</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.review }]} />
          <Text style={styles.legendText}>Review ({stats.marked})</Text>
        </View>
      </View>

      {/* Grid of question numbers */}
      <ScrollView contentContainerStyle={styles.grid}>
        {Array.from({ length: questionsCount }).map((_, idx) => {
          const qId = questionIds[idx];
          const st = statusMap[qId] || 'not_visited';
          const bg = getStatusColor(st);
          const isCurrent = idx === currentIndex;

          return (
            <TouchableOpacity
              key={idx}
              onPress={() => onSelectQuestion(idx)}
              style={[
                styles.numberCircle,
                { backgroundColor: bg },
                isCurrent && styles.currentCircle,
              ]}
            >
              <Text style={styles.numberText}>{idx + 1}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: 16,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'flex-start',
  },
  numberCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentCircle: {
    borderWidth: 2.5,
    borderColor: theme.colors.primaryDark,
  },
  numberText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});

export default QuestionPalette;

