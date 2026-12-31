import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { ExamBadgeSvg } from '../components/ExamBadges';
import { LazyImage } from '../components/LazyImage';
import { TestSeriesCard, TestSeriesCardItem } from '../components/Exams/TestSeriesCard';
import {
  extractChildTestsFromSeriesResponse,
  isImagePath,
  resolveSeriesBadgeImage,
} from '../components/Exams/examHelpers';
import { PaperDownloadCard } from '../components/PYP/PaperDownloadCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { PaperItem } from '../services/DownloadManager';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface ExamDetailScreenProps {
  route: any;
  navigation: any;
}

export const ExamDetailScreen: React.FC<ExamDetailScreenProps> = ({ route, navigation }) => {
  const {
    categorySlug = 'rpsc',
    categoryId,
    examId,
    examTypeId,
    seriesId,
    title = 'Test Series',
  } = route.params || {};

  const badgeCode = title.split(' ')[0] || categorySlug.toUpperCase();
  const [activeFilter, setActiveFilter] = useState<'mock' | 'subject' | 'pyp'>('mock');
  const [mockTests, setMockTests] = useState<TestSeriesCardItem[]>([]);
  const [subjectTests, setSubjectTests] = useState<TestSeriesCardItem[]>([]);
  const [pypList, setPypList] = useState<PaperItem[]>([]);
  const [heroBadge, setHeroBadge] = useState<string | null>(
    isImagePath(route.params?.badge)
      ? route.params.badge
      : resolveSeriesBadgeImage(null, categorySlug)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { isAuthenticated, isGuest } = useAuthStore();
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const fetchDetailData = useCallback(async () => {
    setError(null);
    try {
      const fetchSeriesData = async () => {
        if (seriesId) {
          const res = await apiClient.get(
            ENDPOINTS.TEST_SERIES.DETAIL.replace(':id', String(seriesId))
          );
          return res.data;
        }

        const resolvedCatId =
          categoryId ?? (typeof examId === 'number' ? examId : undefined);
        const primaryParams: Record<string, any> = {
          ...(resolvedCatId ? { category_id: resolvedCatId } : { category_slug: categorySlug }),
          ...(examTypeId ? { exam_type_id: examTypeId } : {}),
          limit: 50,
        };
        const res = await apiClient.get(ENDPOINTS.TEST_SERIES.LIST, {
          params: primaryParams,
        });
        if (Array.isArray(res.data) && res.data.length > 0) {
          return res.data;
        }
        if (examTypeId) {
          const fallbackRes = await apiClient.get(ENDPOINTS.TEST_SERIES.LIST, {
            params: { category_slug: categorySlug, limit: 50 },
          });
          return fallbackRes.data;
        }
        return res.data;
      };

      const [tsRes, pypRes] = await Promise.allSettled([
        fetchSeriesData(),
        apiClient.get(ENDPOINTS.PREVIOUS_PAPERS.LIST, {
          params: examTypeId ? { exam_type_id: examTypeId } : { category_slug: categorySlug },
        }),
      ]);

      if (tsRes.status === 'fulfilled' && tsRes.value) {
        const extracted = extractChildTestsFromSeriesResponse(tsRes.value, isHindi);
        if (extracted.heroBadge) {
          setHeroBadge(extracted.heroBadge);
        }
        setMockTests(extracted.mockTests);
        setSubjectTests(extracted.subjectTests);
        if (extracted.mockTests.length === 0 && extracted.subjectTests.length > 0) {
          setActiveFilter((prev) => (prev === 'mock' ? 'subject' : prev));
        }
      } else {
        setError('Unable to load tests from server.');
      }

      if (pypRes.status === 'fulfilled' && Array.isArray(pypRes.value.data)) {
        setPypList(
          pypRes.value.data.map((p: any) => ({
            id: String(p.id),
            category: p.category_name || categorySlug.toUpperCase(),
            year: String(p.year || ''),
            title: p.title,
            subject: p.subject,
            questions_count: p.total_questions || 0,
            file_size_mb: 0,
            pdf_size: p.pdf_size,
            pdf_url: p.pdf_url,
            solution_pdf_url: p.solution_pdf_url,
          }))
        );
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, [categorySlug, categoryId, examId, examTypeId, seriesId, isHindi]);

  useEffect(() => {
    fetchDetailData();
  }, [fetchDetailData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDetailData();
    setRefreshing(false);
  };

  const handleStartTest = (test: TestSeriesCardItem) => {
    const examParams = {
      examId: test.id,
      title: test.title,
      totalQuestions: test.total_questions,
      durationMinutes: test.duration_minutes,
    };

    if (!isAuthenticated) {
      navigation.navigate('Login', {
        redirectMessage: 'Please sign in to attempt this exam and save your scorecard.',
        nextRoute: { name: 'WaitingRoom', params: examParams },
      });
      return;
    }

    navigation.navigate('WaitingRoom', examParams);
  };

  const activeList = activeFilter === 'mock' ? mockTests : subjectTests;

  return (
    <View style={styles.container}>
      <Header title={title} showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message="Loading test series..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchDetailData} />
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
          {/* Scenic Hero Banner */}
          <View style={styles.heroCard}>
            <Image
              source={require('../assets/rajasthan_palace.jpg')}
              style={styles.heroBg}
              resizeMode="cover"
            />
            <View style={StyleSheet.absoluteFillObject}>
              <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id="detailGrad" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#0B1E47" stopOpacity="0.96" />
                    <Stop offset="0.62" stopColor="#132F6B" stopOpacity="0.82" />
                    <Stop offset="1" stopColor="#B51419" stopOpacity="0.22" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100" height="100" fill="url(#detailGrad)" />
              </Svg>
            </View>

            <View style={styles.heroInner}>
              <View style={styles.emblemWrap}>
                <LazyImage
                  source={heroBadge}
                  style={{ width: 56, height: 56, backgroundColor: '#FFFFFF' }}
                  resizeMode="contain"
                  borderRadius={28}
                  fallbackNode={<ExamBadgeSvg code={badgeCode} size={56} />}
                />
              </View>
              <View style={styles.heroTextContainer}>
                <Text style={styles.heroCode}>{badgeCode}</Text>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {title}
                </Text>
              </View>
            </View>
          </View>

          {/* Real Live Counts (zero fake 24/15/10 numbers) */}
          <View style={styles.statsCard}>
            <View style={styles.statCol}>
              <Text style={styles.statNum}>{mockTests.length}</Text>
              <Text style={styles.statLabel}>Mock Tests</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statNum}>{subjectTests.length}</Text>
              <Text style={styles.statLabel}>Subject Tests</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statNum}>{pypList.length}</Text>
              <Text style={styles.statLabel}>Previous Papers</Text>
            </View>
          </View>

          {/* 3 Feature Highlight Cards */}
          <View style={styles.featuresRow}>
            <View style={styles.featureCard}>
              <View style={[styles.featureIconBox, { backgroundColor: '#FEF2F2' }]}>
                <Text style={styles.featureIconText}>📋</Text>
              </View>
              <Text style={styles.featureText}>Latest Pattern</Text>
            </View>
            <View style={styles.featureCard}>
              <View style={[styles.featureIconBox, { backgroundColor: '#ECFDF5' }]}>
                <Text style={styles.featureIconText}>📈</Text>
              </View>
              <Text style={styles.featureText}>Detailed Analysis</Text>
            </View>
            <View style={styles.featureCard}>
              <View style={[styles.featureIconBox, { backgroundColor: '#FEF2F2' }]}>
                <Text style={styles.featureIconText}>अ/A</Text>
              </View>
              <Text style={styles.featureText}>Bilingual{'\n'}(Hindi/English)</Text>
            </View>
          </View>

          {/* Filter Tabs */}
          <View style={styles.tabBar}>
            {(['mock', 'subject', 'pyp'] as const).map((tabKey) => {
              const label =
                tabKey === 'mock'
                  ? `Mock (${mockTests.length})`
                  : tabKey === 'subject'
                  ? `Subject (${subjectTests.length})`
                  : `PYP (${pypList.length})`;
              const isActive = activeFilter === tabKey;
              return (
                <TouchableOpacity
                  key={tabKey}
                  activeOpacity={0.85}
                  onPress={() => setActiveFilter(tabKey)}
                  style={[styles.tabItem, isActive && styles.activeTabItem]}
                >
                  <Text style={[styles.tabText, isActive && styles.activeTabText]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {activeFilter === 'pyp' ? (
            pypList.length === 0 ? (
              <EmptyView
                title="No Previous Year Papers Found"
                subtitle="Explore all previous year papers in the library."
                actionLabel="Open PYP Library"
                onAction={() => navigation.navigate('PreviousPapers')}
              />
            ) : (
              pypList.map((paper) => <PaperDownloadCard key={String(paper.id)} paper={paper} />)
            )
          ) : activeList.length === 0 ? (
            <EmptyView
              title={`No ${activeFilter === 'mock' ? 'Mock' : 'Subject'} Tests Published Yet`}
              subtitle="Switch tabs or check back soon for new tests."
            />
          ) : (
            activeList.map((t) => (
              <TestSeriesCard key={String(t.id)} test={t} onStart={() => handleStartTest(t)} />
            ))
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
    padding: 14,
    paddingBottom: 32,
  },
  heroCard: {
    height: 112,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 12,
    backgroundColor: theme.colors.primary,
    ...theme.shadows.card,
  },
  heroBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  heroInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    zIndex: 2,
  },
  emblemWrap: {
    marginRight: 14,
  },
  heroTextContainer: {
    flex: 1,
  },
  heroCode: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  heroTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#E2E8F0',
    marginTop: 2,
  },
  statsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    flexDirection: 'row',
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'space-around',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statCol: {
    alignItems: 'center',
    flex: 1,
  },
  statNum: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  statLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  statDivider: {
    width: 1,
    height: '60%',
    backgroundColor: '#E2E8F0',
  },
  featuresRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  featureCard: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  featureIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  featureIconText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#B51419',
  },
  featureText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    textAlign: 'center',
    lineHeight: 14,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    padding: 4,
    borderRadius: 24,
    marginBottom: 14,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 20,
  },
  activeTabItem: {
    backgroundColor: theme.colors.primaryLight,
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  activeTabText: {
    color: '#FFFFFF',
  },
});

export default ExamDetailScreen;
