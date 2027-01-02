import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { ExamBadgeSvg } from '../components/ExamBadges';
import { LazyImage } from '../components/LazyImage';
import { TestSeriesPackageCard } from '../components/Exams/TestSeriesPackageCard';
import {
  TestSeriesPackageRaw,
  SeriesPlanFilter,
  isImagePath,
  filterTestSeriesPackages,
  computeTestSeriesCatalogStats,
} from '../components/Exams/examHelpers';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface CategoryItem {
  id: number | string;
  slug: string;
  name: string;
  full_name?: string | null;
  badge?: string | null;
  icon?: string | null;
}

/**
 * 100% live Test Series Catalog fetched from:
 * - GET /exam-categories (dynamic category pills + emblem badges)
 * - GET /test-series (live published Test Series packages — same API & card UI as HomeScreen)
 */
export const TestSeriesCatalogScreen: React.FC<{ route?: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [selectedCat, setSelectedCat] = useState<string>(route?.params?.category || 'all');
  const [planFilter, setPlanFilter] = useState<SeriesPlanFilter>('all');
  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [seriesList, setSeriesList] = useState<TestSeriesPackageRaw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchCatalog = useCallback(async () => {
    setError(null);
    try {
      const [catsRes, seriesRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.CATEGORIES),
        apiClient.get(ENDPOINTS.TEST_SERIES.LIST, {
          params: {
            limit: 100,
            ...(selectedCat !== 'all' ? { category_slug: selectedCat } : {}),
          },
        }),
      ]);

      let loadedCats: CategoryItem[] = [];
      if (catsRes.status === 'fulfilled' && Array.isArray(catsRes.value.data)) {
        loadedCats = catsRes.value.data.map((c: any) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          full_name: c.full_name || c.description || c.name,
          badge: c.badge || null,
          icon: c.icon || null,
        }));
        setCategories(loadedCats);
      }

      if (seriesRes.status === 'fulfilled' && Array.isArray(seriesRes.value.data)) {
        const badgeBySlug = new Map<string, string>();
        for (const cat of loadedCats) {
          const b = cat.badge || cat.icon;
          if (cat.slug && isImagePath(b)) {
            badgeBySlug.set(cat.slug.toLowerCase(), b!);
          }
        }

        const enriched: TestSeriesPackageRaw[] = seriesRes.value.data.map((s: any) => {
          const slugKey = String(s.category_slug || '').toLowerCase();
          const catBadge = badgeBySlug.get(slugKey);
          return {
            ...s,
            badge: isImagePath(s.badge) ? s.badge : catBadge || s.badge,
          };
        });
        setSeriesList(enriched);
      } else {
        setError('Unable to load test series from server.');
      }
    } catch {
      setError('Unable to load test series from server.');
    } finally {
      setLoading(false);
    }
  }, [selectedCat]);

  useEffect(() => {
    setLoading(true);
    fetchCatalog();
  }, [fetchCatalog]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchCatalog();
    setRefreshing(false);
  };

  const activeCategoryObj = useMemo(
    () =>
      selectedCat === 'all'
        ? null
        : categories.find((c) => c.slug.toLowerCase() === selectedCat.toLowerCase()) || null,
    [categories, selectedCat]
  );

  const stats = useMemo(() => computeTestSeriesCatalogStats(seriesList), [seriesList]);

  const filteredSeries = useMemo(
    () => filterTestSeriesPackages(seriesList, { planFilter, search }),
    [seriesList, planFilter, search]
  );

  const handleOpenSeries = (item: TestSeriesPackageRaw) => {
    navigation.navigate('ExamDetail', {
      examId: item.category_id || item.id,
      categorySlug: item.category_slug || (selectedCat !== 'all' ? selectedCat : 'rpsc'),
      examTypeId: item.exam_type_id,
      seriesId: item.id,
      title: isHindi && item.title_hi ? item.title_hi : item.title,
      badge: isImagePath(item.badge) ? item.badge : undefined,
    });
  };

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'टेस्ट सीरीज़ कैटलॉग' : 'Test Series Catalog'}
        showBack
        onBack={() => navigation.goBack()}
      />

      {/* Dynamic Category Pills from GET /exam-categories */}
      <View style={styles.catBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          <TouchableOpacity
            onPress={() => {
              setSelectedCat('all');
              setPlanFilter('all');
            }}
            style={[styles.pill, selectedCat === 'all' && styles.pillActive]}
          >
            <Text style={[styles.pillText, selectedCat === 'all' && styles.pillTextActive]}>
              {isHindi ? 'सभी' : 'All'}
            </Text>
          </TouchableOpacity>

          {categories.map((c) => {
            const active = selectedCat.toLowerCase() === c.slug.toLowerCase();
            return (
              <TouchableOpacity
                key={String(c.slug)}
                onPress={() => {
                  setSelectedCat(c.slug);
                  setPlanFilter('all');
                }}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <LoadingView message={isHindi ? 'टेस्ट सीरीज़ लोड हो रही हैं...' : 'Loading test series...'} />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchCatalog} />
      ) : (
        <FlatList
          data={filteredSeries}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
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
              {/* Live Category Summary Card */}
              {activeCategoryObj ? (
                <View style={styles.summaryCard}>
                  <View style={styles.summaryTop}>
                    <LazyImage
                      source={activeCategoryObj.badge || activeCategoryObj.icon}
                      style={styles.summaryBadge}
                      resizeMode="contain"
                      borderRadius={22}
                      fallbackNode={<ExamBadgeSvg code={activeCategoryObj.name} size={42} />}
                    />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.summaryTitle}>
                        {activeCategoryObj.name} {isHindi ? 'टेस्ट सीरीज़' : 'Test Series'}
                      </Text>
                      <Text style={styles.summarySub} numberOfLines={1}>
                        {activeCategoryObj.full_name}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statChip}>
                      {isHindi ? 'सीरीज़' : 'Series'}: {stats.totalSeries}
                    </Text>
                    <Text style={styles.statChip}>
                      {isHindi ? 'मॉक टेस्ट' : 'Mock Tests'}: {stats.totalMockTests}
                    </Text>
                    <Text style={styles.statChip}>
                      {isHindi ? 'विषयवार' : 'Subject'}: {stats.totalSubjectTests}
                    </Text>
                  </View>
                </View>
              ) : null}

              {/* Search Input */}
              <TextInput
                style={styles.searchInput}
                placeholder={isHindi ? 'टेस्ट सीरीज़ खोजें...' : 'Search test series...'}
                placeholderTextColor="#94A3B8"
                value={search}
                onChangeText={setSearch}
              />

              {/* Live Plan Filter Chips */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subTabRow}
              >
                {(['all', 'free', 'paid'] as SeriesPlanFilter[]).map((k) => {
                  const labels: Record<SeriesPlanFilter, string> = {
                    all: `${isHindi ? 'सभी' : 'All'} (${stats.totalSeries})`,
                    free: `${isHindi ? 'निःशुल्क' : 'Free'} (${stats.freeCount})`,
                    paid: `${isHindi ? 'प्रो / पेड' : 'Pro'} (${stats.paidCount})`,
                  };
                  const active = planFilter === k;
                  return (
                    <TouchableOpacity
                      key={k}
                      onPress={() => setPlanFilter(k)}
                      style={[styles.subTab, active && styles.subTabActive]}
                    >
                      <Text style={[styles.subTabTxt, active && styles.subTabTxtActive]}>
                        {labels[k]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          }
          ListEmptyComponent={
            <EmptyView
              title={isHindi ? 'कोई टेस्ट सीरीज़ उपलब्ध नहीं है' : 'No Test Series Found'}
              subtitle={
                isHindi
                  ? 'इस श्रेणी या फ़िल्टर में कोई प्रकाशित टेस्ट सीरीज़ नहीं मिली।'
                  : 'No published test series matched this category or filter.'
              }
              actionLabel={isHindi ? 'सभी टेस्ट सीरीज़ देखें' : 'Show All Test Series'}
              onAction={() => {
                setSelectedCat('all');
                setPlanFilter('all');
                setSearch('');
              }}
            />
          }
          renderItem={({ item }) => (
            <TestSeriesPackageCard
              item={item}
              isHindi={isHindi}
              variant="full"
              onPress={() => handleOpenSeries(item)}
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
  catBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 10,
  },
  catScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  pillActive: {
    backgroundColor: theme.colors.primaryLight,
  },
  pillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  list: {
    padding: 14,
    paddingBottom: 28,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  summaryBadge: {
    width: 44,
    height: 44,
    backgroundColor: '#FFFFFF',
  },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  summarySub: {
    fontSize: 11.5,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statChip: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: theme.colors.textPrimary,
    marginBottom: 10,
  },
  subTabRow: {
    gap: 7,
    marginBottom: 14,
  },
  subTab: {
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  subTabActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  subTabTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  subTabTxtActive: {
    color: '#FFFFFF',
  },
});

export default TestSeriesCatalogScreen;
