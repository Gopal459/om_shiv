import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { TrophyCelebration } from '../components/Result/TrophyCelebration';
import { MetricCard } from '../components/Result/MetricCard';
import { SubjectProgressBar } from '../components/Result/SubjectProgressBar';
import {
  resolveTestResultSummary,
  ResolvedTestResultSummary,
} from '../components/Result/resultHelpers';
import { Button } from '../components/Button';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useAuthStore } from '../store/useAuthStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface TestResultScreenProps {
  route: any;
  navigation: any;
}

export const TestResultScreen: React.FC<TestResultScreenProps> = ({ route, navigation }) => {
  const { examId, attemptId, submitSummary } = route.params || {};
  const { user } = useAuthStore();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attemptAnswers, setAttemptAnswers] = useState<any[]>([]);
  const [resolvedAttemptId, setResolvedAttemptId] = useState<string | number | undefined>(attemptId);
  const [scoreData, setScoreData] = useState<ResolvedTestResultSummary | null>(null);

  const fetchResult = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resResult, perfResult] = await Promise.allSettled([
        examId
          ? apiClient.get(ENDPOINTS.ATTEMPTS.RESULT.replace(':examId', String(examId)))
          : Promise.resolve(null),
        apiClient.get(ENDPOINTS.STUDENT.PERFORMANCE, {
          params: {
            ...(user?.id ? { user_id: user.id } : {}),
            ...(attemptId ? { attempt_id: attemptId } : {}),
            ...(examId ? { exam_id: examId } : {}),
          },
        }),
      ]);

      const attemptResultData =
        resResult.status === 'fulfilled' && resResult.value?.data ? resResult.value.data : null;
      const dashboardPerfData =
        perfResult.status === 'fulfilled' && perfResult.value?.data ? perfResult.value.data : null;

      if (Array.isArray(attemptResultData?.answers)) {
        setAttemptAnswers(attemptResultData.answers);
      }
      if (!attemptId && dashboardPerfData?.active_test?.attempt_id) {
        setResolvedAttemptId(dashboardPerfData.active_test.attempt_id);
      }

      const resolved = resolveTestResultSummary({
        attemptResult: attemptResultData,
        dashboardPerf: dashboardPerfData,
        submitSummary,
      });

      setScoreData(resolved);
    } catch {
      if (submitSummary) {
        setScoreData(resolveTestResultSummary({ submitSummary }));
      } else {
        setError('Unable to load your test result from server.');
      }
    } finally {
      setLoading(false);
    }
  }, [examId, attemptId, user?.id, submitSummary]);

  useEffect(() => {
    fetchResult();
  }, [fetchResult]);

  return (
    <View style={styles.container}>
      <Header title="Test Result" showBack onBack={() => navigation.navigate('MainTabs')} />

      {loading ? (
        <LoadingView message="Calculating your scorecard..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchResult} />
      ) : !scoreData ? (
        <EmptyView
          title="No Test Attempt Found"
          subtitle="Sign in and submit a mock test or quiz to view your official scorecard."
          actionLabel="Browse Test Series"
          onAction={() => navigation.navigate('TestSeriesCatalog')}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <TrophyCelebration
            score={scoreData.score}
            totalMarks={scoreData.maxScore}
            title={scoreData.title}
          />

          <View style={styles.metricsRow}>
            <MetricCard
              label="Accuracy"
              value={scoreData.accuracy}
              icon="✓"
              iconBg="#DCFCE7"
              iconColor="#16A34A"
            />
            <MetricCard
              label="Score"
              value={scoreData.score}
              icon="★"
              iconBg="#CFFAFE"
              iconColor="#0891B2"
            />
            <MetricCard
              label="Rank"
              value={scoreData.rank}
              icon="#"
              iconBg="#FEE2E2"
              iconColor="#D7191F"
            />
          </View>

          <View style={styles.actionContainer}>
            <Button
              title="View Detailed Analysis"
              onPress={() =>
                navigation.navigate('ExamDetailedReport', {
                  attemptId: resolvedAttemptId || attemptId,
                })
              }
              variant="primary"
              style={styles.analysisBtn}
            />
            <Button
              title="Check Solutions"
              onPress={() => navigation.navigate('SolutionsReview', { examId, attemptAnswers })}
              variant="outline"
              style={styles.solutionsBtn}
            />
          </View>

          {scoreData.subjects.length > 0 && (
            <View style={styles.performanceCard}>
              <Text style={styles.sectionTitle}>Subject-wise Performance</Text>
              {scoreData.subjects.map((sub, idx) => (
                <SubjectProgressBar
                  key={idx}
                  subject={sub.subject}
                  scored={sub.scored}
                  total={sub.total}
                  color={sub.color}
                  icon={sub.icon}
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}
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
    paddingBottom: 36,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  actionContainer: {
    gap: 10,
    marginBottom: 22,
  },
  analysisBtn: {
    width: '100%',
  },
  solutionsBtn: {
    width: '100%',
  },
  performanceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 14,
  },
});

export default TestResultScreen;
