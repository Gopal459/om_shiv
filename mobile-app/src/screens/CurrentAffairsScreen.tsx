import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { NavigationDrawer } from '../components/NavigationDrawer';
import { ArticleCard } from '../components/CurrentAffairs/ArticleCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { CurrentAffairsArticle } from '../types/currentAffairs';
import { filterArticlesByCategory } from '../components/CurrentAffairs/affairsHelpers';
import { useLanguageStore } from '../store/useLanguageStore';
import { useHomeStore } from '../store/useHomeStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface CurrentAffairsScreenProps {
  navigation: any;
}

const CATEGORIES = [
  { id: 'latest', label: 'Latest', labelHi: 'नवीनतम' },
  { id: 'rajasthan', label: 'Rajasthan', labelHi: 'राजस्थान' },
  { id: 'national', label: 'National', labelHi: 'राष्ट्रीय' },
  { id: 'international', label: 'International', labelHi: 'अंतर्राष्ट्रीय' },
  { id: 'economy', label: 'Economy', labelHi: 'अर्थव्यवस्था' },
  { id: 'science-tech', label: 'Science', labelHi: 'विज्ञान' },
  { id: 'sports', label: 'Sports', labelHi: 'खेलकूद' },
];

const normalizeArticles = (list: any[]) =>
  list
    .filter((a) => a && typeof a === 'object')
    .map((a: any) => ({
      ...a,
      published_date: a.date || a.day_and_time || '',
      category: String(a.category || '').toLowerCase(),
    }));

/**
 * Mirrors website /current-affairs/page.tsx & /current-affairs/all
 * 100% live data from GET /current-affairs (seeded immediately from Splash preload).
 */
export const CurrentAffairsScreen: React.FC<CurrentAffairsScreenProps> = ({ navigation }) => {
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';
  const preloadedCa = useHomeStore((s) => s.caArticles);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('latest');
  const [search, setSearch] = useState('');
  const [articles, setArticles] = useState<any[]>(() =>
    Array.isArray(preloadedCa) && preloadedCa.length > 0 ? normalizeArticles(preloadedCa) : []
  );
  const [loading, setLoading] = useState(() => !(Array.isArray(preloadedCa) && preloadedCa.length > 0));
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const hasArticlesRef = useRef(Array.isArray(preloadedCa) && preloadedCa.length > 0);

  useEffect(() => {
    if (!hasArticlesRef.current && Array.isArray(preloadedCa) && preloadedCa.length > 0) {
      hasArticlesRef.current = true;
      setArticles(normalizeArticles(preloadedCa));
      setLoading(false);
    }
  }, [preloadedCa]);

  const fetchArticles = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.CURRENT_AFFAIRS.LIST, {
        params: {
          limit: 50,
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      if (Array.isArray(res.data)) {
        const normalized = normalizeArticles(res.data);
        hasArticlesRef.current = normalized.length > 0;
        setArticles(normalized);
      } else if (!hasArticlesRef.current) {
        setArticles([]);
      }
    } catch {
      if (!hasArticlesRef.current) {
        setError('Unable to load current affairs from server.');
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    fetchArticles();
  }, [fetchArticles]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchArticles();
    setRefreshing(false);
  };

  const filteredArticles = filterArticlesByCategory(
    articles as CurrentAffairsArticle[],
    selectedCategory
  );

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'करंट अफेयर्स' : 'Current Affairs'}
        onMenuPress={() => setDrawerOpen(true)}
        rightAction={
          <TouchableOpacity onPress={() => navigation.navigate('MonthlyPdfs')}>
            <Text style={styles.pdfHeaderBtn}>PDFs</Text>
          </TouchableOpacity>
        }
      />

      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
          {CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                activeOpacity={0.82}
                onPress={() => setSelectedCategory(cat.id)}
                style={[styles.tab, isActive && styles.activeTab]}
              >
                <Text style={[styles.tabText, isActive && styles.activeTabText]}>
                  {isHindi ? cat.labelHi : cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.topControls}>
        <TextInput
          style={styles.searchInput}
          placeholder={isHindi ? 'करंट अफेयर्स खोजें...' : 'Search current affairs...'}
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={fetchArticles}
        />
      </View>

      {loading ? (
        <LoadingView message={isHindi ? 'करंट अफेयर्स लोड हो रहे हैं...' : 'Loading current affairs...'} />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchArticles} />
      ) : (
        <FlatList
          data={filteredArticles}
          keyExtractor={(item, idx) => String(item?.id ?? item?.slug ?? idx)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          initialNumToRender={5}
          maxToRenderPerBatch={5}
          windowSize={5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListEmptyComponent={
            <EmptyView
              title="No Current Affairs Published Yet"
              subtitle="Pull down to refresh or explore Daily Quizzes & Exam Blogs while new articles are published."
              actionLabel="Explore Daily Quiz"
              onAction={() => navigation.navigate('QuizTab')}
            />
          }
          renderItem={({ item, index }) => (
            <ArticleCard
              article={item as any}
              index={index}
              isHindi={isHindi}
              variant="full"
              onPress={() => {
                if (!item) return;
                navigation.navigate('CurrentAffairsDetail', {
                  article: item,
                  slug: (item as any).slug || String(item.id || ''),
                });
              }}
            />
          )}
        />
      )}

      <NavigationDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navigation={navigation}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  pdfHeaderBtn: { fontSize: 12.5, fontWeight: '800', color: theme.colors.primaryLight },
  tabsWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 10,
  },
  tabsRow: { paddingHorizontal: 14, gap: 7 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
  },
  activeTab: { backgroundColor: theme.colors.primaryLight },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  activeTabText: { color: '#FFFFFF' },
  topControls: { paddingHorizontal: 14, paddingTop: 10 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.textPrimary,
  },
  listContent: { padding: 14, paddingBottom: 28 },
});

export default CurrentAffairsScreen;
