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
  ActivityIndicator,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import {
  RajasthanGkCard,
  RajasthanGkArticleItem,
  RAJASTHAN_GK_SUBJECTS,
} from '../components/RajasthanGk/RajasthanGkCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useLanguageStore } from '../store/useLanguageStore';
import { useHomeStore } from '../store/useHomeStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface RajasthanGkScreenProps {
  route?: any;
  navigation: any;
}

const PAGE_SIZE = 12;

/**
 * Mirrors website /rajasthan-gk with true infinite scroll pagination,
 * subject tabs, live search, and instant navigation to RajasthanGkDetail.
 */
export const RajasthanGkScreen: React.FC<RajasthanGkScreenProps> = ({ route, navigation }) => {
  const initialSubject = route?.params?.subject || 'all';
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';
  const preloadedRgk = useHomeStore((s) => s.rajasthanGkArticles);

  const [activeSubject, setActiveSubject] = useState<string>(initialSubject);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [articles, setArticles] = useState<RajasthanGkArticleItem[]>(() =>
    initialSubject === 'all' && Array.isArray(preloadedRgk) && preloadedRgk.length > 0
      ? preloadedRgk
      : []
  );
  const [loading, setLoading] = useState(
    () => !(initialSubject === 'all' && Array.isArray(preloadedRgk) && preloadedRgk.length > 0)
  );
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const offsetRef = useRef<number>(articles.length);
  const isFetchingMoreRef = useRef<boolean>(false);

  // Debounce search input by 350ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (reset: boolean) => {
      const nextOffset = reset ? 0 : offsetRef.current;
      if (!reset) {
        if (isFetchingMoreRef.current || !hasMore) return;
        isFetchingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setError(null);
      }

      try {
        const params: Record<string, any> = {
          limit: PAGE_SIZE,
          offset: nextOffset,
        };
        if (activeSubject !== 'all') params.subject = activeSubject;
        if (debouncedSearch) params.search = debouncedSearch;

        const res = await apiClient.get(ENDPOINTS.RAJASTHAN_GK.LIST, { params });
        const list: RajasthanGkArticleItem[] = Array.isArray(res.data) ? res.data : [];

        if (reset) {
          setArticles(list);
          offsetRef.current = list.length;
        } else {
          setArticles((prev) => {
            const seen = new Set(prev.map((a) => String(a.id)));
            const fresh = list.filter((a) => !seen.has(String(a.id)));
            return [...prev, ...fresh];
          });
          offsetRef.current = nextOffset + list.length;
        }
        setHasMore(list.length >= PAGE_SIZE);
      } catch {
        if (reset && articles.length === 0) {
          setError(
            isHindi
              ? 'राजस्थान GK नोट्स लोड नहीं हो सके। कृपया पुनः प्रयास करें।'
              : 'Unable to load Rajasthan GK notes. Please try again.'
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        isFetchingMoreRef.current = false;
      }
    },
    [activeSubject, debouncedSearch, hasMore, isHindi, articles.length]
  );

  // Reload from offset 0 whenever subject or search changes
  useEffect(() => {
    setLoading(articles.length === 0 || activeSubject !== 'all' || !!debouncedSearch);
    setHasMore(true);
    offsetRef.current = 0;
    fetchPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubject, debouncedSearch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setHasMore(true);
    offsetRef.current = 0;
    fetchPage(true);
  }, [fetchPage]);

  const onEndReached = useCallback(() => {
    if (!loading && !refreshing && !loadingMore && hasMore) {
      fetchPage(false);
    }
  }, [loading, refreshing, loadingMore, hasMore, fetchPage]);

  const renderHeader = () => (
    <View>
      {/* Dark Navy Hero Banner matching website /rajasthan-gk */}
      <View style={styles.heroCard}>
        <View style={styles.heroPill}>
          <Text style={styles.heroPillTxt}>
            ✨ {isHindi ? 'टॉपिक-वाइज राजस्थान सामान्य ज्ञान' : 'Topic-Wise Rajasthan GK'}
          </Text>
        </View>
        <Text style={styles.heroTitle}>
          {isHindi
            ? 'राजस्थान GK — संपूर्ण टॉपिक-वाइज नोट्स एवं MCQs'
            : 'Rajasthan GK — Complete Topic-Wise Notes & MCQs'}
        </Text>
        <Text style={styles.heroSub}>
          {isHindi
            ? 'RPSC RAS, RSSB CET, पटवारी, REET और पुलिस परीक्षाओं के लिए इतिहास, भूगोल, कला-संस्कृति, राजव्यवस्था और अर्थव्यवस्था के सटीक नोट्स।'
            : 'Exam-focused notes for History, Geography, Art & Culture, Polity & Economy for RPSC RAS, RSSB CET, Patwari, REET & Police.'}
        </Text>
        <TextInput
          style={styles.searchInput}
          placeholder={isHindi ? 'टॉपिक खोजें (जैसे मेवाड़, दुर्ग)...' : 'Search topics (e.g. Mewar, Forts)...'}
          placeholderTextColor="#94A3B8"
          value={searchInput}
          onChangeText={setSearchInput}
          returnKeyType="search"
        />
      </View>

      {/* Subject Filter Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsRow}
      >
        {RAJASTHAN_GK_SUBJECTS.map((sub) => {
          const active = activeSubject === sub.id;
          return (
            <TouchableOpacity
              key={sub.id}
              activeOpacity={0.82}
              onPress={() => setActiveSubject(sub.id)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabTxt, active && styles.tabTxtActive]}>
                {isHindi ? sub.hi : sub.en}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderFooter = () => {
    if (loadingMore) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator size="small" color={theme.colors.primaryLight} />
          <Text style={styles.footerTxt}>
            {isHindi ? 'और टॉपिक लोड हो रहे हैं...' : 'Loading more topics...'}
          </Text>
        </View>
      );
    }
    if (!hasMore && articles.length > 0) {
      return (
        <View style={styles.footerLoader}>
          <Text style={styles.footerDoneTxt}>
            {isHindi ? 'सभी टॉपिक दिखाए जा चुके हैं' : 'You have reached the end'}
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'राजस्थान GK' : 'Rajasthan GK'}
        showBack
        onBack={() => navigation.goBack()}
      />

      {loading && articles.length === 0 ? (
        <View style={{ flex: 1 }}>
          {renderHeader()}
          <LoadingView
            message={isHindi ? 'राजस्थान GK नोट्स लोड हो रहे हैं...' : 'Loading Rajasthan GK notes...'}
          />
        </View>
      ) : error && articles.length === 0 ? (
        <View style={{ flex: 1 }}>
          {renderHeader()}
          <ErrorView message={error} onRetry={() => fetchPage(true)} />
        </View>
      ) : (
        <FlatList
          data={articles}
          keyExtractor={(item, idx) => String(item?.id ?? item?.slug ?? idx)}
          ListHeaderComponent={renderHeader}
          ListFooterComponent={renderFooter}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListEmptyComponent={
            <EmptyView
              title={isHindi ? 'कोई टॉपिक नहीं मिला' : 'No Topics Found'}
              subtitle={
                isHindi
                  ? 'कृपया दूसरा विषय चुनें या खोज शब्द बदलें।'
                  : 'Try choosing another subject or clearing your search.'
              }
              actionLabel={isHindi ? 'सभी विषय देखें' : 'Show All Topics'}
              onAction={() => {
                setActiveSubject('all');
                setSearchInput('');
              }}
            />
          }
          renderItem={({ item }) => (
            <RajasthanGkCard
              article={item}
              isHindi={isHindi}
              variant="full"
              onPress={() =>
                navigation.navigate('RajasthanGkDetail', {
                  article: item,
                  slug: item.slug || String(item.id),
                })
              }
            />
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  listContent: {
    padding: 14,
    paddingBottom: 32,
  },
  heroCard: {
    backgroundColor: '#0A1935',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  heroPillTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDE68A',
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 25,
    marginBottom: 6,
  },
  heroSub: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 18,
    marginBottom: 12,
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
  },
  tabsRow: {
    gap: 8,
    paddingBottom: 14,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7.5,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabActive: {
    backgroundColor: '#D7191F',
    borderColor: '#D7191F',
  },
  tabTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  tabTxtActive: {
    color: '#FFFFFF',
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  footerTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  footerDoneTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
  },
});

export default RajasthanGkScreen;

