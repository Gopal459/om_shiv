import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { Question } from '../../types/exam';
import { MathRenderer } from '../MathRenderer';

interface QuestionCardProps {
  question: Question;
  index: number;
  totalQuestions: number;
  isMarked: boolean;
  onToggleMark: () => void;
  isHindi: boolean;
  onToggleLanguage: () => void;
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  index,
  isMarked,
  onToggleMark,
  isHindi,
  onToggleLanguage,
}) => {
  const qNum = index + 1;
  const marks = question.marks || 1;
  const negMarks = question.negative_marks || 0.33;
  const text = (isHindi && question.text_hi) ? question.text_hi : question.text;

  return (
    <View style={styles.card}>
      {/* Top Question Meta Row matching Screen 5 */}
      <View style={styles.metaRow}>
        <View style={styles.leftMeta}>
          <Text style={styles.qNum}>Q. {qNum}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{marks} Mark</Text>
          </View>
          <Text style={styles.posScore}>+{marks}</Text>
          <Text style={styles.negScore}>-{negMarks}</Text>
        </View>

        <View style={styles.rightActions}>
          <TouchableOpacity onPress={onToggleLanguage} style={styles.langBtn}>
            <Text style={styles.langText}>{isHindi ? 'ENG' : 'HIN'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onToggleMark}
            style={[styles.reviewBtn, isMarked && styles.activeReviewBtn]}
          >
            <Text style={[styles.reviewText, isMarked && styles.activeReviewText]}>
              {isMarked ? '★ Marked' : '☆ Review'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Question Prompt with MathRenderer */}
      <View style={styles.promptArea}>
        <MathRenderer content={text} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 14,
  },
  leftMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qNum: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  badge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primaryLight,
  },
  posScore: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.success,
  },
  negScore: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.warning,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  langText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  reviewBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  activeReviewBtn: {
    backgroundColor: theme.colors.review,
    borderColor: theme.colors.review,
  },
  reviewText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.review,
  },
  activeReviewText: {
    color: '#FFFFFF',
  },
  promptArea: {
    minHeight: 50,
  },
});

export default QuestionCard;

