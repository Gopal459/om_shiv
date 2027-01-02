import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { SubjectProgressBar } from '../components/Result/SubjectProgressBar';
import { parseSubjectScores } from '../components/Result/resultHelpers';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useAuthStore } from '../store/useAuthStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

const COLORS = ['#16A34A', '#D7191F', '#D7191F', '#8B5CF6', '#EF4444'];

/**
 * Mirrors website /exam-report, /exam-report/[attemptId], and /results
 * 100% live data from GET /dashboard/student-performance?attempt_id=...
 */
export const ExamDetailedReportScreen: React.FC<{ route?: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { user, isAuthenticated } = useAuthStore();
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | undefined>(
    route?.params?.attemptId ? String(route.params.attemptId) : undefined
  );
  const [report, setReport] = useState<any>(null);
  const [qFilter, setQFilter] = useState<'all' | 'correct' | 'incorrect' | 'unattempted'>('all');
  const [isHindi, setIsHindi] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchReport = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.STUDENT.PERFORMANCE, {
        params: {
          ...(user?.id ? { user_id: user.id } : {}),
          ...(selectedAttemptId ? { attempt_id: selectedAttemptId } : {}),
        },
      });
      setReport(res.data);
    } catch {
      setError('Unable to load detailed exam report from server.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.id, selectedAttemptId]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchReport();
    setRefreshing(false);
  };

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Header title="Detailed Exam Report" showBack onBack={() => navigation.goBack()} />
        <EmptyView
          title="Sign In Required"
          subtitle="Log in to view your detailed score analysis, topic breakdown, and rank list."
          actionLabel="Sign In"
          onAction={() => navigation.navigate('Login')}
        />
      </View>
    );
  }

  const kpi = report?.kpi_metrics;
  const activeTest = report?.active_test;
  const attempts: any[] = report?.attempted_exams || [];
  const subjects: any[] = report?.subject_performance || [];
  const timeMgmt = report?.time_management;
  const sw = report?.strengths_weaknesses;
  const topics: any[] = report?.topic_analysis || [];
  const leaderboard: any[] = report?.leaderboard || [];
  const questions: any[] = (report?.question_analysis || []).filter((q: any) => {
    if (qFilter === 'all') return true;
    return String(q.status || '').toLowerCase() === qFilter;
  });

  return (
    <View style={styles.container}>
      <Header
        title="Detailed Report"
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity onPress={() => setIsHindi(!isHindi)}>
            <Text style={styles.langToggle}>{isHindi ? 'ENG' : 'हिन्दी'}</Text>
          </TouchableOpacity>
        }
      />

      {loading ? (
        <LoadingView message="Loading exam analysis..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchReport} />
      ) : !report?.has_attempts || !kpi ? (
        <EmptyView
          title="No Exam Attempts Yet"
          subtitle="Attempt any mock test or daily quiz to generate your detailed performance report."
          actionLabel="Start a Mock Test"
          onAction={() => navigation.navigate('TestSeriesCatalog')}
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
        >
          {/* Attempt Switcher */}
          {attempts.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.attemptRow}
            >
              {attempts.map((a: any) => {
                const aid = String(a.attempt_id);
                const active =
                  aid === String(selectedAttemptId || activeTest?.attempt_id);
                return (
                  <TouchableOpacity
                    key={aid}
                    onPress={() => setSelectedAttemptId(aid)}
                    style={[styles.attemptChip, active && styles.attemptChipActive]}
                  >
                    <Text
                      style={[styles.attemptChipTxt, active && styles.attemptChipTxtActive]}
                      numberOfLines={1}
                    >
                      {a.exam_title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Active Test Header */}
          {activeTest && (
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>
                {isHindi && activeTest.title_hi ? activeTest.title_hi : activeTest.title}
              </Text>
              <Text style={styles.heroMeta}>
                {activeTest.date} • {activeTest.total_questions} Qs • {activeTest.duration}
              </Text>
              {activeTest.exam_id ? (
                <TouchableOpacity
                  style={styles.reattemptBtn}
                  onPress={() =>
                    navigation.navigate('WaitingRoom', {
                      examId: activeTest.exam_id,
                      title: activeTest.title,
                    })
                  }
                >
                  <Text style={styles.reattemptTxt}>Reattempt Test →</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {/* 6 KPI Cards */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiBox}>
              <Text style={styles.kpiVal}>
                {kpi.your_score}/{kpi.total_marks}
              </Text>
              <Text style={styles.kpiLbl}>Score ({Math.round(Number(kpi.percentage) || 0)}%)</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiVal, { color: '#16A34A' }]}>{kpi.correct_count}</Text>
              <Text style={styles.kpiLbl}>Correct</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiVal, { color: '#EF4444' }]}>{kpi.incorrect_count}</Text>
              <Text style={styles.kpiLbl}>Incorrect</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiVal, { color: '#64748B' }]}>{kpi.unattempted_count}</Text>
              <Text style={styles.kpiLbl}>Skipped</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiVal, { color: theme.colors.accent }]}>
                #{kpi.rank ?? '-'}
              </Text>
              <Text style={styles.kpiLbl}>Rank of {kpi.total_students ?? '-'}</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiVal, { color: theme.colors.primaryLight }]}>
                {kpi.percentile ?? 0}%ile
              </Text>
              <Text style={styles.kpiLbl}>Percentile</Text>
            </View>
          </View>

          {/* Subject Performance */}
          {subjects.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Subject-wise Performance</Text>
              {subjects.map((sp: any, idx: number) => {
                const { scored, total } = parseSubjectScores(sp);
                return (
                  <SubjectProgressBar
                    key={idx}
                    subject={sp.subject || `Subject ${idx + 1}`}
                    scored={scored}
                    total={total}
                    color={COLORS[idx % COLORS.length]}
                    icon="📘"
                  />
                );
              })}
            </View>
          )}

          {/* Time Management */}
          {timeMgmt && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Time Management</Text>
              <View style={styles.timeRow}>
                <View style={styles.timeCol}>
                  <Text style={styles.timeVal}>{timeMgmt.time_spent_str || '-'}</Text>
                  <Text style={styles.timeLbl}>Time Used</Text>
                </View>
                <View style={styles.timeCol}>
                  <Text style={styles.timeVal}>{timeMgmt.time_saved_str || '-'}</Text>
                  <Text style={styles.timeLbl}>Time Saved</Text>
                </View>
                <View style={styles.timeCol}>
                  <Text style={styles.timeVal}>{timeMgmt.total_time_str || '-'}</Text>
                  <Text style={styles.timeLbl}>Total Allowed</Text>
                </View>
              </View>
              {timeMgmt.feedback_message ? (
                <Text style={styles.feedbackTxt}>{timeMgmt.feedback_message}</Text>
              ) : null}
            </View>
          )}

          {/* Strengths & Weaknesses */}
          {sw && ((sw.strengths || []).length > 0 || (sw.areas_to_improve || []).length > 0) && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Strengths & Areas to Improve</Text>
              {(sw.strengths || []).map((s: string, i: number) => (
                <Text key={`s-${i}`} style={styles.strengthTxt}>
                  ✓ {s}
                </Text>
              ))}
              {(sw.areas_to_improve || []).map((w: string, i: number) => (
                <Text key={`w-${i}`} style={styles.weakTxt}>
                  ! {w}
                </Text>
              ))}
            </View>
          )}

          {/* Topic Analysis */}
          {topics.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Topic-wise Breakdown</Text>
              {topics.map((tp: any, idx: number) => (
                <View key={idx} style={styles.topicRow}>
                  <Text style={styles.topicName}>{tp.topic}</Text>
                  <Text style={styles.topicPct}>{Math.round(Number(tp.percent) || 0)}%</Text>
                </View>
              ))}
            </View>
          )}

          {/* Leaderboard */}
          {leaderboard.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Rank List (Top Performers)</Text>
              {leaderboard.slice(0, 10).map((row: any, i: number) => (
                <View
                  key={i}
                  style={[styles.lbRow, row.is_current_user && styles.lbRowSelf]}
                >
                  <Text style={styles.lbRank}>#{row.rank ?? i + 1}</Text>
                  <Text style={styles.lbName} numberOfLines={1}>
                    {row.name}
                    {row.is_current_user ? ' (You)' : ''}
                  </Text>
                  <Text style={styles.lbScore}>
                    {row.score}/{row.total_marks}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Question-wise Analysis */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Question-wise Analysis</Text>
            <View style={styles.qTabs}>
              {(['all', 'correct', 'incorrect', 'unattempted'] as const).map((st) => (
                <TouchableOpacity
                  key={st}
                  onPress={() => setQFilter(st)}
                  style={[styles.qTab, qFilter === st && styles.qTabActive]}
                >
                  <Text style={[styles.qTabTxt, qFilter === st && styles.qTabTxtActive]}>
                    {st.charAt(0).toUpperCase() + st.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {questions.length === 0 ? (
              <Text style={styles.emptyQ}>No questions match this filter.</Text>
            ) : (
              questions.map((q: any, idx: number) => (
                <View key={idx} style={styles.qItem}>
                  <Text style={styles.qPrompt}>
                    Q{q.num ?? idx + 1}. {isHindi && q.question_hi ? q.question_hi : q.question}
                  </Text>
                  <Text style={styles.qMeta}>
                    Your Answer: {isHindi && q.yourAnswer_hi ? q.yourAnswer_hi : q.yourAnswer || 'Skipped'}
                  </Text>
                  <Text style={styles.qCorrect}>
                    Correct: {isHindi && q.correctAnswer_hi ? q.correctAnswer_hi : q.correctAnswer}
                  </Text>
                  {q.explanation || q.explanation_hi ? (
                    <Text style={styles.qExp}>
                      {isHindi && q.explanation_hi ? q.explanation_hi : q.explanation}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  langToggle: { fontSize: 12, fontWeight: '800', color: theme.colors.primaryLight },
  content: { padding: 14, paddingBottom: 32 },
  attemptRow: { gap: 8, marginBottom: 12 },
  attemptChip: {
    maxWidth: 200,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  attemptChipActive: { backgroundColor: theme.colors.primaryLight, borderColor: theme.colors.primaryLight },
  attemptChipTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  attemptChipTxtActive: { color: '#FFFFFF' },
  heroCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800' },
  heroMeta: { color: '#FECACA', fontSize: 12, marginTop: 4 },
  reattemptBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  reattemptTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 10 },
  kpiBox: {
    width: '32%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
    marginBottom: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiVal: { fontSize: 16, fontWeight: '900', color: theme.colors.primary },
  kpiLbl: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 3, textAlign: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 10 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 8 },
  timeCol: { alignItems: 'center' },
  timeVal: { fontSize: 15, fontWeight: '800', color: theme.colors.primary },
  timeLbl: { fontSize: 10.5, color: theme.colors.textSecondary, marginTop: 2 },
  feedbackTxt: { fontSize: 12.5, color: '#334155', marginTop: 6, lineHeight: 18 },
  strengthTxt: { fontSize: 13, color: '#15803D', marginBottom: 4, fontWeight: '600' },
  weakTxt: { fontSize: 13, color: '#B45309', marginBottom: 4, fontWeight: '600' },
  topicRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  topicName: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, flex: 1 },
  topicPct: { fontSize: 13, fontWeight: '800', color: theme.colors.primaryLight },
  lbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  lbRowSelf: { backgroundColor: '#FEF2F2', borderRadius: 8 },
  lbRank: { width: 34, fontSize: 12.5, fontWeight: '900', color: theme.colors.accent },
  lbName: { flex: 1, fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  lbScore: { fontSize: 12.5, fontWeight: '800', color: theme.colors.primaryLight },
  qTabs: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  qTab: { flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F1F5F9', alignItems: 'center' },
  qTabActive: { backgroundColor: theme.colors.primaryLight },
  qTabTxt: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  qTabTxtActive: { color: '#FFFFFF' },
  emptyQ: { fontSize: 12.5, color: theme.colors.textSecondary, textAlign: 'center', paddingVertical: 14 },
  qItem: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    marginTop: 10,
  },
  qPrompt: { fontSize: 13.5, fontWeight: '700', color: theme.colors.textPrimary, lineHeight: 20 },
  qMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  qCorrect: { fontSize: 12, fontWeight: '700', color: '#16A34A', marginTop: 2 },
  qExp: {
    fontSize: 12,
    color: '#334155',
    backgroundColor: '#F7F7F8',
    padding: 8,
    borderRadius: 8,
    marginTop: 6,
    lineHeight: 18,
  },
});

export default ExamDetailedReportScreen;

