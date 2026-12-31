import React, { useEffect, useState, useCallback, useMemo } from 'react';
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
import { LazyImage } from '../components/LazyImage';
import {
  FileTextIcon,
  PercentIcon,
  TimerIcon,
  TrophyIcon,
  BarChartIcon,
  ArrowRightIcon,
  CalendarIcon,
  ClockIcon,
  RotateCcwIcon,
  ZapIcon,
  SparklesIcon,
} from '../components/Icons';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useAuthStore } from '../store/useAuthStore';
import { useBookmarksStore } from '../store/useBookmarksStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { RankListModal } from '../components/Dashboard/RankListModal';
import {
  StudentPerformanceDashboardResponse,
  AttemptedExamCard,
  AttemptFilterType,
  DASHBOARD_QUICK_SHORTCUTS,
  DASHBOARD_EXAM_SHORTCUTS,
  normalizeBestRank,
  formatDisplayPhone,
  formatScoreNumber,
  filterAttemptedExams,
} from '../components/Dashboard/dashboardHelpers';

/**
 * Mirrors website /dashboard (PerformanceDashboard.tsx) 1:1
 * 100% live data from GET /api/v1/dashboard/student-performance & GET /api/v1/dashboard/exam-leaderboard.
 */
export const DashboardScreen: React.FC<{ route?: any; navigation: any }> = ({
  navigation,
}) => {
  const { user, isAuthenticated } = useAuthStore();
  const bookmarkCount = useBookmarksStore((s) => s.items.length);

  const [filter, setFilter] = useState<AttemptFilterType>('all');
  const [data, setData] = useState<StudentPerformanceDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Rank List Modal state
  const [rankModalVisible, setRankModalVisible] = useState(false);
  const [selectedRankExam, setSelectedRankExam] = useState<AttemptedExamCard | null>(null);

  const fetchDashboard = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiClient.get<StudentPerformanceDashboardResponse>(
        ENDPOINTS.STUDENT.PERFORMANCE,
        {
          params: user?.id ? { user_id: user.id } : undefined,
        },
      );
      setData(res.data);
    } catch {
      setError('Unable to load your student dashboard. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Auto-refresh when returning from an exam/reattempt
  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('focus', () => {
      if (isAuthenticated) {
        fetchDashboard();
      }
    });
    return unsubscribe;
  }, [navigation, isAuthenticated, fetchDashboard]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDashboard();
    setRefreshing(false);
  };

  const openRankModal = (exam: AttemptedExamCard | null) => {
    setSelectedRankExam(exam);
    setRankModalVisible(true);
  };

  const attemptedExams = useMemo(
    () => (Array.isArray(data?.attempted_exams) ? data!.attempted_exams : []),
    [data],
  );

  const filteredAttempts = useMemo(
    () => filterAttemptedExams(attemptedExams, filter),
    [attemptedExams, filter],
  );

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Header title="Student Dashboard" showBack onBack={() => navigation.goBack()} />
        <EmptyView
          title="Sign In to View Your Dashboard"
          subtitle="Track your live mock test attempts, accuracy, All-Rajasthan rank, and detailed reports."
          actionLabel="Sign In Now"
          onAction={() => navigation.navigate('Login')}
        />
      </View>
    );
  }

  const profile = data?.user_profile;
  const studentName = profile?.full_name || user?.full_name || 'Student';
  const studentTarget = profile?.target_exam || profile?.student_class || user?.student_class || 'All Classes';
  const displayPhone = formatDisplayPhone(profile?.phone || user?.phone);
  const planBadge = profile?.plan_badge || '👑 Premium Student';
  const totalCompleted = profile?.total_completed_tests ?? attemptedExams.length;
  const avgScore = formatScoreNumber(profile?.avg_score_pct ?? 0);
  const totalTimeInvested = profile?.total_time_spent_str || '0s';
  const bestRank = normalizeBestRank(
    totalCompleted > 0 ? profile?.best_rank ?? attemptedExams[0]?.rank : '-',
  );
  const latestAttempt = attemptedExams[0] || null;

  return (
    <View style={styles.container}>
      <Header
        title="Student Dashboard"
        showBack
        onBack={() => navigation.goBack()}
      />

      {loading ? (
        <LoadingView message="Loading your performance dashboard..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchDashboard} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#D7191F']}
            />
          }
        >
          {/* Breadcrumb matching web Student Dashboard */}
          <View style={styles.breadcrumbRow}>
            <TouchableOpacity onPress={() => navigation.navigate('MainTabs')}>
              <Text style={styles.breadcrumbLink}>Home</Text>
            </TouchableOpacity>
            <Text style={styles.breadcrumbSep}>›</Text>
            <Text style={styles.breadcrumbCurrent}>Student Dashboard</Text>
          </View>
          {/* 1. STUDENT PROFILE CARD (mirrors web left sidebar profile card) */}
          <View style={styles.profileCard}>
            <View style={styles.profileTopRow}>
              <LazyImage
                source={profile?.avatar || '/images/student-rahul.png'}
                fallbackSource="/images/student-rahul.png"
                style={styles.avatar}
              />
              <View style={styles.profileInfo}>
                <Text style={styles.profileName} numberOfLines={1}>
                  {studentName}
                </Text>
                <Text style={styles.profileTarget} numberOfLines={1}>
                  {studentTarget}
                </Text>
                {!!displayPhone ? (
                  <Text style={styles.profilePhone}>{displayPhone}</Text>
                ) : profile?.email || user?.email ? (
                  <Text style={styles.profilePhone} numberOfLines={1}>
                    {profile?.email || user?.email}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.profileBadgesRow}>
              <View style={styles.premiumBadge}>
                <Text style={styles.premiumBadgeTxt}>{planBadge}</Text>
              </View>
              <View style={styles.testsGivenBadge}>
                <Text style={styles.testsGivenBadgeTxt}>
                  {totalCompleted} Tests Given
                </Text>
              </View>
            </View>

            {/* Quick Navigation Chips (mirrors web sidebar links) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickStrip}
            >
              {DASHBOARD_QUICK_SHORTCUTS.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate(item.route, item.params)}
                  style={[styles.quickChip, { backgroundColor: item.bg }]}
                >
                  <Text style={[styles.quickChipTxt, { color: item.accent }]}>
                    {item.label}
                  </Text>
                  {item.id === 'bookmarks' && bookmarkCount > 0 && (
                    <View style={styles.quickBadge}>
                      <Text style={styles.quickBadgeTxt}>{bookmarkCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* 2. OVERALL PERFORMANCE STRIP (4 KPI Metric Cards — exact screenshot style) */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <View style={[styles.kpiIconBox, { backgroundColor: '#FEF2F2' }]}>
                <FileTextIcon size={18} color="#D7191F" />
              </View>
              <View style={styles.kpiTextCol}>
                <Text style={styles.kpiLabel} numberOfLines={1}>
                  TOTAL ATTEMPTED
                </Text>
                <Text style={styles.kpiVal} numberOfLines={1}>
                  {totalCompleted}{' '}
                  <Text style={styles.kpiValUnit}>Exams</Text>
                </Text>
              </View>
            </View>

            <View style={styles.kpiCard}>
              <View style={[styles.kpiIconBox, { backgroundColor: '#ECFDF5' }]}>
                <PercentIcon size={18} color="#10B981" />
              </View>
              <View style={styles.kpiTextCol}>
                <Text style={styles.kpiLabel} numberOfLines={1}>
                  AVERAGE SCORE
                </Text>
                <Text style={[styles.kpiVal, { color: '#10B981' }]} numberOfLines={1}>
                  {avgScore}%
                </Text>
              </View>
            </View>

            <View style={styles.kpiCard}>
              <View style={[styles.kpiIconBox, { backgroundColor: '#F5F3FF' }]}>
                <TimerIcon size={18} color="#7C3AED" />
              </View>
              <View style={styles.kpiTextCol}>
                <Text style={styles.kpiLabel} numberOfLines={1}>
                  TOTAL TIME INVESTED
                </Text>
                <Text style={styles.kpiVal} numberOfLines={1}>
                  {totalTimeInvested}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => openRankModal(latestAttempt)}
              style={[styles.kpiCard, styles.kpiCardRank]}
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#FFFBEB' }]}>
                <TrophyIcon size={18} color="#F59E0B" />
              </View>
              <View style={styles.kpiTextCol}>
                <Text style={styles.kpiLabel} numberOfLines={1}>
                  BEST RANK
                </Text>
                <View style={styles.rankValRow}>
                  <Text style={styles.kpiVal} numberOfLines={1}>
                    {bestRank}
                  </Text>
                  <Text style={styles.liveRankCue}>Live →</Text>
                </View>
              </View>
            </TouchableOpacity>
          </View>

          {/* 3. LATEST EXAM RESULT HIGHLIGHT CALLOUT BANNER (Deep Royal Blue → Indigo) */}
          {latestAttempt && (
            <View style={styles.latestBanner}>
              <View style={styles.latestGlow} pointerEvents="none" />
              <View style={styles.latestTagRow}>
                <View style={styles.latestAmberPill}>
                  <Text style={styles.latestAmberTxt}>LATEST EXAM RESULT</Text>
                </View>
                <Text style={styles.latestCategoryTxt} numberOfLines={1}>
                  {latestAttempt.category_name}
                </Text>
              </View>

              <Text style={styles.latestTitle} numberOfLines={2}>
                {latestAttempt.exam_title}
              </Text>

              <Text style={styles.latestStatsLine}>
                Score:{' '}
                <Text style={styles.latestStrongWhite}>
                  {formatScoreNumber(latestAttempt.score)}/
                  {formatScoreNumber(latestAttempt.total_marks)}
                </Text>{' '}
                ({formatScoreNumber(latestAttempt.percentage)}%) • Live Rank:{' '}
                <Text style={styles.latestStrongAmber}>#{latestAttempt.rank}</Text> •
                Accuracy:{' '}
                <Text style={styles.latestStrongGreen}>
                  {latestAttempt.accuracy}%
                </Text>
              </Text>

              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() =>
                  navigation.navigate('ExamDetailedReport', {
                    attemptId: String(latestAttempt.attempt_id),
                  })
                }
                style={styles.openReportBtn}
              >
                <BarChartIcon size={15} color="#D7191F" />
                <Text style={styles.openReportBtnTxt}>
                  Open Active Exam Report
                </Text>
                <ArrowRightIcon size={15} color="#D7191F" />
              </TouchableOpacity>
            </View>
          )}

          {/* 4. MY ATTEMPTED EXAMS & TESTS SECTION CARD */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>My Attempted Exams &amp; Tests</Text>
                <View style={styles.countPill}>
                  <Text style={styles.countPillTxt}>
                    {attemptedExams.length} Tests Given
                  </Text>
                </View>
              </View>
              <Text style={styles.sectionSubtitle}>
                Tap "View Detailed Analysis" on any test to open its full performance
                report and question solutions.
              </Text>

              {/* Segmented Filter Bar */}
              <View style={styles.filterTrack}>
                <TouchableOpacity
                  onPress={() => setFilter('all')}
                  style={[styles.filterBtn, filter === 'all' && styles.filterBtnActive]}
                >
                  <Text
                    style={[
                      styles.filterBtnTxt,
                      filter === 'all' && styles.filterBtnTxtActive,
                    ]}
                  >
                    All ({attemptedExams.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setFilter('mock')}
                  style={[styles.filterBtn, filter === 'mock' && styles.filterBtnActive]}
                >
                  <Text
                    style={[
                      styles.filterBtnTxt,
                      filter === 'mock' && styles.filterBtnTxtActive,
                    ]}
                  >
                    Full Mocks
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setFilter('quiz')}
                  style={[styles.filterBtn, filter === 'quiz' && styles.filterBtnActive]}
                >
                  <Text
                    style={[
                      styles.filterBtnTxt,
                      filter === 'quiz' && styles.filterBtnTxtActive,
                    ]}
                    numberOfLines={1}
                  >
                    Quizzes &amp; Sectional
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Attempted Exam Cards List */}
            {filteredAttempts.length === 0 ? (
              <View style={styles.emptyBox}>
                <View style={styles.emptyIconCircle}>
                  <FileTextIcon size={24} color="#D7191F" />
                </View>
                <Text style={styles.emptyTitle}>
                  {attemptedExams.length === 0
                    ? 'No Tests Attempted Yet'
                    : 'No Tests Found in this Filter'}
                </Text>
                <Text style={styles.emptySub}>
                  {attemptedExams.length === 0
                    ? 'Start a mock test or daily quiz to track your live scores, accuracy, and rank here.'
                    : "You haven't taken any tests in this category yet. Explore available mock tests and practice papers."}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('TestSeriesCatalog')}
                  style={styles.browseBtn}
                >
                  <Text style={styles.browseBtnTxt}>Browse Test Series</Text>
                  <ArrowRightIcon size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.attemptsList}>
                {filteredAttempts.map((att) => (
                  <View key={String(att.attempt_id)} style={styles.attemptCard}>
                    {/* Header Badges */}
                    <View style={styles.attBadgeRow}>
                      <View style={styles.attCatPill}>
                        <Text style={styles.attCatTxt} numberOfLines={1}>
                          {att.category_name} • {att.exam_type}
                        </Text>
                      </View>
                      <View style={styles.attStatusPill}>
                        <Text style={styles.attStatusTxt}>
                          ✓ {att.status || 'Completed'}
                        </Text>
                      </View>
                    </View>

                    {/* Title */}
                    <Text style={styles.attTitle} numberOfLines={2}>
                      {att.exam_title}
                    </Text>

                    {/* Date & Duration Row */}
                    <View style={styles.attMetaRow}>
                      <View style={styles.attMetaItem}>
                        <CalendarIcon size={13} color="#94A3B8" />
                        <Text style={styles.attMetaTxt}>{att.date}</Text>
                      </View>
                      <Text style={styles.attMetaDot}>•</Text>
                      <View style={styles.attMetaItem}>
                        <ClockIcon size={13} color="#94A3B8" />
                        <Text style={styles.attMetaTxt}>
                          Duration: {att.duration}
                        </Text>
                      </View>
                    </View>

                    {/* 3-Column Metrics Well (Time Taken | Your Score | Live Rank) */}
                    <View style={styles.metricsWell}>
                      <View style={[styles.metricCol, styles.metricDivider]}>
                        <Text style={styles.metricHdr}>TIME TAKEN</Text>
                        <Text style={[styles.metricVal, { color: '#D7191F' }]}>
                          {att.time_taken_str}
                        </Text>
                        <Text style={styles.metricSub} numberOfLines={1}>
                          (Saved {att.time_saved_str})
                        </Text>
                      </View>

                      <View style={[styles.metricCol, styles.metricDivider]}>
                        <Text style={styles.metricHdr}>YOUR SCORE</Text>
                        <Text style={styles.metricVal}>
                          {formatScoreNumber(att.score)}
                          <Text style={styles.metricDenom}>
                            {' '}
                            / {formatScoreNumber(att.total_marks)}
                          </Text>
                        </Text>
                        <Text style={[styles.metricSub, { color: '#10B981', fontWeight: '800' }]}>
                          {formatScoreNumber(att.percentage)}%
                        </Text>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => openRankModal(att)}
                        style={styles.metricCol}
                      >
                        <Text style={styles.metricHdr}>LIVE RANK</Text>
                        <Text style={[styles.metricVal, { color: '#D97706' }]}>
                          #{att.rank}
                        </Text>
                        <Text style={[styles.metricSub, { color: '#475569', fontWeight: '700' }]} numberOfLines={1}>
                          {att.top_pct_badge}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Breakdown Strip */}
                    <View style={styles.breakdownRow}>
                      <Text style={[styles.breakdownTxt, { color: '#047857' }]}>
                        ✓ {att.correct_count} Correct
                      </Text>
                      <Text style={[styles.breakdownTxt, { color: '#E11D48' }]}>
                        ✕ {att.incorrect_count} Incorrect
                      </Text>
                      <Text style={[styles.breakdownTxt, { color: '#94A3B8' }]}>
                        ○ {att.skipped_count} Skipped
                      </Text>
                      <Text style={[styles.breakdownTxt, { color: '#D7191F' }]}>
                        {att.accuracy}% Accuracy
                      </Text>
                    </View>

                    {/* Action Buttons */}
                    <View style={styles.attActionsRow}>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() =>
                          navigation.navigate('ExamDetailedReport', {
                            attemptId: String(att.attempt_id),
                          })
                        }
                        style={styles.analysisBtn}
                      >
                        <BarChartIcon size={14} color="#D7191F" />
                        <Text style={styles.analysisBtnTxt}>
                          View Detailed Analysis
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() =>
                          navigation.navigate('WaitingRoom', {
                            examId: att.exam_id,
                            title: att.exam_title,
                          })
                        }
                        style={styles.reattemptBtn}
                      >
                        <RotateCcwIcon size={14} color="#64748B" />
                        <Text style={styles.reattemptBtnTxt}>Reattempt</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* 5. BOTTOM EXPLORE MORE ACTION CARDS (exact 2 cards from screenshot) */}
          <View style={styles.exploreStack}>
            <View style={styles.exploreCard}>
              <View style={styles.exploreLeft}>
                <View style={[styles.exploreIconBox, { backgroundColor: '#FFFBEB' }]}>
                  <ZapIcon size={20} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.exploreTitle}>Daily GK Quiz Challenge</Text>
                  <Text style={styles.exploreSub}>
                    Attempt today's 10-minute speed quiz.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() =>
                  navigation.navigate('MainTabs', { screen: 'QuizTab' })
                }
                style={[styles.exploreCta, { backgroundColor: '#F59E0B' }]}
              >
                <Text style={styles.exploreCtaTxt}>Start Quiz</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.exploreCard}>
              <View style={styles.exploreLeft}>
                <View style={[styles.exploreIconBox, { backgroundColor: '#F5F3FF' }]}>
                  <SparklesIcon size={20} color="#7C3AED" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.exploreTitle}>
                    Previous Years Solved Papers
                  </Text>
                  <Text style={styles.exploreSub}>
                    Practice official RPSC/RSSB questions.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigation.navigate('PreviousPapers')}
                style={[styles.exploreCta, { backgroundColor: '#7C3AED' }]}
              >
                <Text style={styles.exploreCtaTxt}>View PYQs</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 6. EXAMS QUICK STRIP (mirrors web sidebar EXAMS section) */}
          <View style={styles.examsStripCard}>
            <Text style={styles.examsStripHdr}>EXPLORE EXAMS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.examsChipRow}
            >
              {DASHBOARD_EXAM_SHORTCUTS.map((ex) => (
                <TouchableOpacity
                  key={ex.slug}
                  activeOpacity={0.8}
                  onPress={() =>
                    navigation.navigate('TestSeriesCatalog', { category: ex.slug })
                  }
                  style={styles.examShortcutChip}
                >
                  <LazyImage
                    source={ex.badge}
                    fallbackSource="/images/badge-rpsc.png"
                    style={styles.examChipImg}
                  />
                  <Text style={styles.examChipTxt}>{ex.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </ScrollView>
      )}

      {/* Live All-Rajasthan Rank List Modal */}
      <RankListModal
        visible={rankModalVisible}
        onClose={() => setRankModalVisible(false)}
        selectedExam={selectedRankExam || latestAttempt}
        initialLeaderboard={data?.leaderboard || []}
        userName={studentName}
        userAvatar={profile?.avatar}
        bestRank={profile?.best_rank}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  content: {
    padding: 14,
    paddingBottom: 34,
    gap: 14,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: -4,
  },
  breadcrumbLink: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  breadcrumbSep: {
    fontSize: 12,
    color: '#94A3B8',
  },
  breadcrumbCurrent: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D7191F',
  },
  // Profile Card
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    ...theme.shadows.card,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: '#D7191F',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  profileTarget: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  profilePhone: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  profileBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 11,
  },
  premiumBadge: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  premiumBadgeTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  testsGivenBadge: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  testsGivenBadgeTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B51419',
  },
  quickStrip: {
    gap: 8,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  quickChipTxt: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  quickBadge: {
    backgroundColor: '#E11D48',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  quickBadgeTxt: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  // 4 KPI Cards
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  kpiCard: {
    width: '48.6%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...theme.shadows.card,
  },
  kpiCardRank: {
    borderColor: '#FDE68A',
  },
  kpiIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  kpiTextCol: {
    flex: 1,
  },
  kpiLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  kpiVal: {
    fontSize: 16.5,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  kpiValUnit: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  rankValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 1,
  },
  liveRankCue: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#D97706',
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  // Latest Exam Result Highlight Banner
  latestBanner: {
    backgroundColor: '#B51419',
    borderRadius: 18,
    padding: 16,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 5,
  },
  latestGlow: {
    position: 'absolute',
    right: -30,
    top: -30,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(99, 102, 241, 0.35)',
  },
  latestTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  latestAmberPill: {
    backgroundColor: '#FBBF24',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  latestAmberTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 0.4,
  },
  latestCategoryTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FECACA',
    flex: 1,
  },
  latestTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 23,
  },
  latestStatsLine: {
    fontSize: 12,
    color: '#FEE2E2',
    marginTop: 6,
    lineHeight: 18,
  },
  latestStrongWhite: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  latestStrongAmber: {
    color: '#FCD34D',
    fontWeight: '900',
  },
  latestStrongGreen: {
    color: '#6EE7B7',
    fontWeight: '900',
  },
  openReportBtn: {
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openReportBtnTxt: {
    fontSize: 13,
    fontWeight: '900',
    color: '#D7191F',
  },
  // My Attempted Exams Section Card
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
    ...theme.shadows.card,
  },
  sectionHeader: {
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  countPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  countPillTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D7191F',
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 16.5,
  },
  filterTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    marginTop: 12,
    gap: 3,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: 'center',
  },
  filterBtnActive: {
    backgroundColor: '#D7191F',
  },
  filterBtnTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  filterBtnTxtActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 12,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 5,
    lineHeight: 17,
  },
  browseBtn: {
    marginTop: 14,
    backgroundColor: '#D7191F',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  browseBtnTxt: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  // Individual Attempt Card
  attemptsList: {
    gap: 12,
  },
  attemptCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    padding: 14,
  },
  attBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  attCatPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    flexShrink: 1,
  },
  attCatTxt: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
  },
  attStatusPill: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  attStatusTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#047857',
  },
  attTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 20,
  },
  attMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 6,
    marginBottom: 12,
  },
  attMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  attMetaTxt: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
  attMetaDot: {
    fontSize: 11,
    color: '#CBD5E1',
  },
  metricsWell: {
    flexDirection: 'row',
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginBottom: 11,
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  metricDivider: {
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  metricHdr: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  metricVal: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 3,
  },
  metricDenom: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94A3B8',
  },
  metricSub: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginTop: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 12,
    gap: 4,
  },
  breakdownTxt: {
    fontSize: 11,
    fontWeight: '700',
  },
  attActionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  analysisBtn: {
    flex: 1.4,
    backgroundColor: '#FEF2F2',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  analysisBtnTxt: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D7191F',
  },
  reattemptBtn: {
    flex: 0.85,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  reattemptBtnTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  // Explore More Cards
  exploreStack: {
    gap: 10,
  },
  exploreCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...theme.shadows.card,
  },
  exploreLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exploreIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  exploreTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  exploreSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  exploreCta: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  exploreCtaTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  // Exams Quick Strip
  examsStripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 13,
  },
  examsStripHdr: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  examsChipRow: {
    gap: 8,
  },
  examShortcutChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  examChipImg: {
    width: 18,
    height: 18,
    borderRadius: 4,
  },
  examChipTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
});

export default DashboardScreen;
