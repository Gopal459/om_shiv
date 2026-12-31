import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { useExamStore } from '../store/useExamStore';
import { useBookmarksStore } from '../store/useBookmarksStore';
import { MathRenderer } from '../components/MathRenderer';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface SolutionsReviewScreenProps {
  route: any;
  navigation: any;
}

interface ReviewQuestion {
  id: string;
  text: string;
  options: { id: string; text: string }[];
  selectedOptionId?: string;
  correctOptionId?: string;
  explanation?: string;
  subject?: string;
}

export const SolutionsReviewScreen: React.FC<SolutionsReviewScreenProps> = ({ route, navigation }) => {
  const { examId, attemptAnswers } = route?.params || {};
  const { questions, answers } = useExamStore();
  const { toggleBookmark, isBookmarked } = useBookmarksStore();
  const [reviewItems, setReviewItems] = useState<ReviewQuestion[]>([]);

  useEffect(() => {
    const hydrateSolutions = async () => {
      // Build answer lookup map from route params or live API
      let answerMap: Record<string, { correct_option_id?: string; selected_option_id?: string; explanation?: string }> = {};

      if (Array.isArray(attemptAnswers)) {
        for (const a of attemptAnswers) {
          answerMap[String(a.question_id)] = {
            correct_option_id: a.correct_option_id ? String(a.correct_option_id) : undefined,
            selected_option_id: a.selected_option_id ? String(a.selected_option_id) : undefined,
          };
        }
      }

      if (examId && Object.keys(answerMap).length === 0) {
        try {
          const res = await apiClient.get(ENDPOINTS.ATTEMPTS.RESULT.replace(':examId', String(examId)));
          if (Array.isArray(res.data?.answers)) {
            for (const a of res.data.answers) {
              answerMap[String(a.question_id)] = {
                correct_option_id: a.correct_option_id ? String(a.correct_option_id) : undefined,
                selected_option_id: a.selected_option_id ? String(a.selected_option_id) : undefined,
              };
            }
          }
        } catch {
          // Ignore if offline
        }
      }

      // Also attempt to pull rich question_analysis (with explanations) from student-performance
      try {
        const perfRes = await apiClient.get(ENDPOINTS.STUDENT.PERFORMANCE);
        const qa = perfRes.data?.question_analysis;
        if (Array.isArray(qa) && qa.length > 0 && questions.length === 0) {
          setReviewItems(
            qa.map((item: any, idx: number) => ({
              id: String(item.question_id || idx),
              text: item.question_text || item.text || '',
              options: Array.isArray(item.options)
                ? item.options.map((o: any) => ({ id: String(o.id), text: o.text }))
                : [],
              selectedOptionId: item.selected_option_id ? String(item.selected_option_id) : undefined,
              correctOptionId: item.correct_option_id ? String(item.correct_option_id) : undefined,
              explanation: item.explanation,
              subject: item.subject || 'General Knowledge',
            }))
          );
          return;
        }
        if (Array.isArray(qa)) {
          for (const item of qa) {
            const qid = String(item.question_id || item.id);
            answerMap[qid] = {
              ...answerMap[qid],
              correct_option_id: item.correct_option_id ? String(item.correct_option_id) : answerMap[qid]?.correct_option_id,
              explanation: item.explanation || answerMap[qid]?.explanation,
            };
          }
        }
      } catch {
        // Offline / guest
      }

      setReviewItems(
        questions.map((q) => {
          const qid = String(q.id);
          const apiEntry = answerMap[qid];
          const fallbackCorrect = q.options.find((o) => o.is_correct)?.id || q.options[0]?.id;
          return {
            id: qid,
            text: q.text,
            options: q.options.map((o) => ({ id: String(o.id), text: o.text })),
            selectedOptionId: apiEntry?.selected_option_id || (answers[q.id] ? String(answers[q.id]) : undefined),
            correctOptionId: apiEntry?.correct_option_id || (fallbackCorrect ? String(fallbackCorrect) : undefined),
            explanation: apiEntry?.explanation || q.explanation,
            subject: q.section?.name || 'General Knowledge',
          };
        })
      );
    };

    hydrateSolutions();
  }, [examId, attemptAnswers, questions, answers]);

  return (
    <View style={styles.container}>
      <Header title="Detailed Solutions" showBack onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {reviewItems.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No Solutions Loaded Yet</Text>
            <Text style={styles.emptySub}>Attempt a mock test or daily quiz to review detailed answers and explanations.</Text>
          </View>
        ) : (
          reviewItems.map((q, idx) => {
            const isCorrect = !!q.selectedOptionId && q.selectedOptionId === q.correctOptionId;
            const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
            const saved = isBookmarked(`q-${q.id}`);

            return (
              <View key={q.id} style={styles.card}>
                <View style={styles.qHeader}>
                  <Text style={styles.qNum}>Question {idx + 1}</Text>
                  <View style={styles.headerRight}>
                    <TouchableOpacity
                      onPress={() =>
                        toggleBookmark({
                          id: `q-${q.id}`,
                          type: 'question',
                          title: q.text,
                          correctAnswer: correctOpt?.text,
                          category: q.subject || 'General Knowledge',
                        })
                      }
                      style={styles.bmBtn}
                    >
                      <Text style={styles.bmText}>{saved ? '★ Saved' : '☆ Save'}</Text>
                    </TouchableOpacity>
                    <View
                      style={[
                        styles.resultBadge,
                        { backgroundColor: isCorrect ? '#DCFCE7' : q.selectedOptionId ? '#FEE2E2' : '#F1F5F9' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.resultText,
                          { color: isCorrect ? '#16A34A' : q.selectedOptionId ? '#EF4444' : '#64748B' },
                        ]}
                      >
                        {isCorrect ? '✓ Correct' : q.selectedOptionId ? '✕ Incorrect' : '○ Skipped'}
                      </Text>
                    </View>
                  </View>
                </View>

                <MathRenderer content={q.text} style={styles.prompt} />

                <View style={styles.optionsList}>
                  {q.options.map((opt) => {
                    const isUserPick = opt.id === q.selectedOptionId;
                    const isThisCorrect = opt.id === q.correctOptionId;

                    let border = '#E2E8F0';
                    let bg = '#FFFFFF';
                    if (isThisCorrect) {
                      border = '#16A34A';
                      bg = '#F0FDF4';
                    } else if (isUserPick && !isThisCorrect) {
                      border = '#EF4444';
                      bg = '#FEF2F2';
                    }

                    return (
                      <View key={opt.id} style={[styles.optRow, { borderColor: border, backgroundColor: bg }]}>
                        <Text style={styles.optText}>{opt.text}</Text>
                        {isThisCorrect && <Text style={styles.correctTick}>✓ Correct</Text>}
                        {isUserPick && !isThisCorrect && <Text style={styles.wrongTick}>✕ Your Pick</Text>}
                      </View>
                    );
                  })}
                </View>

                {q.explanation ? (
                  <View style={styles.explanationBox}>
                    <Text style={styles.expTitle}>Explanation</Text>
                    <Text style={styles.expText}>{q.explanation}</Text>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    marginTop: 40,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  qHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bmBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  bmText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  qNum: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  resultBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  resultText: {
    fontSize: 11,
    fontWeight: '700',
  },
  prompt: {
    marginBottom: 12,
  },
  optionsList: {
    gap: 8,
    marginBottom: 12,
  },
  optRow: {
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optText: {
    fontSize: 13.5,
    color: theme.colors.textPrimary,
    flex: 1,
  },
  correctTick: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
    marginLeft: 8,
  },
  wrongTick: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EF4444',
    marginLeft: 8,
  },
  explanationBox: {
    backgroundColor: '#FEF2F2',
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.primaryLight,
  },
  expTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.primary,
    marginBottom: 4,
  },
  expText: {
    fontSize: 12.5,
    color: theme.colors.textPrimary,
    lineHeight: 19,
  },
});

export default SolutionsReviewScreen;
