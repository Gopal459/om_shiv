import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ScrollView,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { QuizBannerCard } from '../components/DailyQuiz/QuizBannerCard';
import { DailyTopicQuizCard } from '../components/DailyQuiz/DailyTopicQuizCard';
import { DailyTopicQuizRaw } from '../components/DailyQuiz/quizHelpers';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface DailyQuizExtended extends DailyTopicQuizRaw {
  image_url?: string | null;
}

interface DailyQuizScreenProps {
  navigation: any;
}

/**
 * Mirrors website /daily-quiz/page.tsx
 * 100% live API data from /daily-quiz, /featured, /categories, /user-progress, /leaderboard.
 */
export const DailyQuizScreen: React.FC<DailyQuizScreenProps> = ({ navigation }) => {
  const { user, isAuthenticated } = useAuthStore();
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';
  const [quizzes, setQuizzes] = useState<DailyQuizExtended[]>([]);
  const [featured, setFeatured] = useState<DailyQuizExtended | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [progress, setProgress] = useState<any>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDailyQuizzes = useCallback(async () => {
    setError(null);
    try {
      const [listRes, featRes, catRes, progRes, lbRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.DAILY_QUIZ.LIST, {
          params: {
            sort: 'latest',
            limit: 30,
            ...(selectedCategory !== 'all' ? { category: selectedCategory } : {}),
          },
        }),
        apiClient.get(ENDPOINTS.DAILY_QUIZ.FEATURED),
        apiClient.get(ENDPOINTS.DAILY_QUIZ.CATEGORIES),
        apiClient.get(ENDPOINTS.DAILY_QUIZ.USER_PROGRESS, {
          params: user?.id ? { user_id: user.id } : undefined,
        }),
        apiClient.get(ENDPOINTS.DAILY_QUIZ.LEADERBOARD, {
          params: { limit: 10, ...(user?.id ? { user_id: user.id } : {}) },
        }),
      ]);

      if (listRes.status === 'fulfilled' && Array.isArray(listRes.value.data)) {
        setQuizzes(
          listRes.value.data.map((q: any) => ({
            id: q.id,
            exam_id: q.exam_id ?? q.id,
            quiz_date: q.quiz_date || q.date || null,
            date: q.quiz_date || q.date || '',
            title: q.title || q.hindi_title,
            hindi_title: q.hindi_title || null,
            category: q.category,
            category_label: q.category_label || null,
            category_color: q.category_color || null,
            is_today: Boolean(q.is_today),
            status: q.status || 'free',
            topics: Array.isArray(q.topics) ? q.topics : [],
            questions_count: q.questions_count || 15,
            duration_minutes: q.duration_minutes || 15,
            total_marks: q.total_marks ?? q.questions_count ?? 15,
            image_url: q.image_url || q.thumbnail || null,
          }))
        );
      } else {
        setError('Unable to load daily quizzes from server.');
      }

      if (featRes.status === 'fulfilled' && featRes.value.data) {
        const f = featRes.value.data;
        setFeatured({
          id: f.id,
          exam_id: f.exam_id ?? f.id,
          quiz_date: f.quiz_date || f.date || null,
          date: f.quiz_date || f.date || '',
          title: f.title,
          hindi_title: f.hindi_title || null,
          category: f.category,
          category_label: f.category_label || null,
          category_color: f.category_color || null,
          is_today: Boolean(f.is_today),
          status: f.status || 'free',
          topics: Array.isArray(f.topics) ? f.topics : [],
          questions_count: f.questions_count || 15,
          duration_minutes: f.duration_minutes || 15,
          total_marks: f.total_marks ?? f.questions_count ?? 15,
          image_url: f.image_url || f.thumbnail || null,
        });
      }

      if (catRes.status === 'fulfilled' && Array.isArray(catRes.value.data)) {
        const seen = new Set<string>();
        const deduped: { id: string; name: string }[] = [];
        for (const c of catRes.value.data) {
          const cid = String(c.id).toLowerCase();
          if (!seen.has(cid)) {
            seen.add(cid);
            deduped.push({ id: cid, name: c.name || String(c.id) });
          }
        }
        if (!seen.has('all')) deduped.unshift({ id: 'all', name: 'All' });
        setCategories(deduped);
      }

      if (progRes.status === 'fulfilled' && progRes.value.data) {
        setProgress(progRes.value.data);
      }

      if (lbRes.status === 'fulfilled' && Array.isArray(lbRes.value.data)) {
        setLeaderboard(lbRes.value.data);
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, user?.id]);

  useEffect(() => {
    fetchDailyQuizzes();
  }, [fetchDailyQuizzes]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDailyQuizzes();
    setRefreshing(false);
  };

  const launchQuiz = (q?: DailyQuizExtended | null) => {
    const target = q || featured || quizzes[0];
    if (!target) return;
    const examParams = {
      examId: target.exam_id ?? target.id,
      title: target.title,
      totalQuestions: target.questions_count || 10,
      durationMinutes: target.duration_minutes || 15,
    };
    if (!isAuthenticated) {
      navigation.navigate('Login', {
        redirectMessage: isHindi
          ? 'परीक्षा शुरू करने के लिए कृपया लॉगिन करें।'
          : 'Please sign in to attempt this exam and save your scorecard.',
        nextRoute: { name: 'WaitingRoom', params: examParams },
      });
      return;
    }
    navigation.navigate('WaitingRoom', examParams);
  };

  return (
    <View style={styles.container}>
      <Header
        title="Daily Quiz"
        hideLeft
        rightAction={
          leaderboard.length > 0 ? (
            <TouchableOpacity onPress={() => setShowLeaderboard(!showLeaderboard)}>
              <Text style={styles.rankToggle}>{showLeaderboard ? 'Quizzes' : 'Ranks'}</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {loading ? (
        <LoadingView message="Loading daily quizzes..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchDailyQuizzes} />
      ) : (
        <FlatList
          data={quizzes}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListHeaderComponent={
            <>
              <QuizBannerCard
                title="Daily Quiz"
                subtitle={featured?.title || 'Boost Your Preparation'}
                imageUrl={featured?.image_url || '/images/quiz_today_badge.png'}
                onStart={() => launchQuiz(featured || quizzes[0])}
              />

              {progress && (
                <View style={styles.progressBar}>
                  <View style={styles.progItem}>
                    <Text style={styles.progVal}>{progress.streak_days ?? 0}d</Text>
                    <Text style={styles.progLbl}>Streak</Text>
                  </View>
                  <View style={styles.progDiv} />
                  <View style={styles.progItem}>
                    <Text style={styles.progVal}>{progress.quizzes_taken ?? 0}</Text>
                    <Text style={styles.progLbl}>Attempted</Text>
                  </View>
                  <View style={styles.progDiv} />
                  <View style={styles.progItem}>
                    <Text style={styles.progVal}>{Math.round(progress.accuracy ?? 0)}%</Text>
                    <Text style={styles.progLbl}>Accuracy</Text>
                  </View>
                </View>
              )}

              {categories.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.catRow}
                >
                  {categories.map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        onPress={() => setSelectedCategory(cat.id)}
                        style={[styles.catChip, active && styles.activeCatChip]}
                      >
                        <Text style={[styles.catChipText, active && styles.activeCatChipText]}>
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {showLeaderboard && leaderboard.length > 0 && (
                <View style={styles.lbCard}>
                  <Text style={styles.lbTitle}>Today's Leaderboard</Text>
                  {leaderboard.map((entry: any, i: number) => (
                    <View key={i} style={styles.lbRow}>
                      <Text style={styles.lbRank}>#{entry.rank ?? i + 1}</Text>
                      <Text style={styles.lbName} numberOfLines={1}>
                        {entry.name || entry.full_name}
                        {entry.is_current_user ? ' (You)' : ''}
                      </Text>
                      <Text style={styles.lbScore}>{entry.score ?? 0} pts</Text>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.sectionTitle}>Daily Quizzes</Text>
            </>
          }
          ListEmptyComponent={
            <EmptyView
              title="No Quizzes Found"
              subtitle="Try selecting another category."
              actionLabel="Show All"
              onAction={() => setSelectedCategory('all')}
            />
          }
          renderItem={({ item }) => (
            <DailyTopicQuizCard
              quiz={item}
              isHindi={isHindi}
              variant="full"
              onStart={() => launchQuiz(item)}
            />
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 28 },
  rankToggle: { fontSize: 12.5, fontWeight: '700', color: theme.colors.primaryLight },
  progressBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  progItem: { flex: 1, alignItems: 'center' },
  progVal: { fontSize: 15, fontWeight: '800', color: theme.colors.primary },
  progLbl: { fontSize: 10.5, color: theme.colors.textSecondary, marginTop: 2 },
  progDiv: { width: 1, backgroundColor: '#E2E8F0' },
  catRow: { gap: 8, marginBottom: 14 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activeCatChip: { backgroundColor: theme.colors.primaryLight, borderColor: theme.colors.primaryLight },
  catChipText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  activeCatChipText: { color: '#FFFFFF' },
  lbCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  lbTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  lbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  lbRank: { width: 30, fontSize: 12.5, fontWeight: '800', color: theme.colors.accent },
  lbName: { flex: 1, fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary },
  lbScore: { fontSize: 12.5, fontWeight: '800', color: theme.colors.primaryLight },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 12, marginTop: 4 },
});

export default DailyQuizScreen;
