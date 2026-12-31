import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { ExamBadgeSvg } from '../components/ExamBadges';
import { LazyImage } from '../components/LazyImage';
import { ChevronRightIcon } from '../components/Icons';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface ExamCategoryDetailScreenProps {
  route: any;
  navigation: any;
}

export const ExamCategoryDetailScreen: React.FC<ExamCategoryDetailScreenProps> = ({
  route,
  navigation,
}) => {
  const { categoryId, categorySlug = 'rpsc', title = 'Exams', subtitle = '' } = route.params || {};

  const [category, setCategory] = useState<any>(null);
  const [examTypes, setExamTypes] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    setError(null);
    try {
      const [catRes, typesRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.CATEGORY_DETAIL.replace(':slug', String(categorySlug))),
        apiClient.get(ENDPOINTS.EXAMS.TYPES, { params: { category_slug: categorySlug } }),
      ]);

      if (catRes.status === 'fulfilled' && catRes.value.data) {
        setCategory(catRes.value.data);
      }

      if (typesRes.status === 'fulfilled' && Array.isArray(typesRes.value.data)) {
        setExamTypes(typesRes.value.data);
      } else if (catRes.status === 'rejected') {
        setError('Unable to load category details from server.');
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, [categorySlug]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const displayTitle = category?.name || title;
  const displaySub = category?.full_name || category?.description || subtitle;

  const visibleTypes = examTypes.filter((t) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(t.name || '').toLowerCase().includes(q) ||
      String(t.subtitle || '').toLowerCase().includes(q) ||
      String(t.description || '').toLowerCase().includes(q)
    );
  });

  return (
    <View style={styles.container}>
      <Header title={`${displayTitle} Exams`} showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message={`Loading ${displayTitle} exams...`} />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchData} />
      ) : (
        <FlatList
          data={visibleTypes}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListHeaderComponent={
            <>
              <View style={styles.banner}>
                <View style={styles.bannerTop}>
                  <View style={styles.bannerBadgeCircle}>
                    <LazyImage
                      source={category?.badge}
                      style={styles.bannerBadgeImg}
                      resizeMode="contain"
                      borderRadius={22}
                      fallbackNode={<ExamBadgeSvg code={displayTitle} size={46} />}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={styles.bannerTitle}>{displayTitle}</Text>
                    <Text style={styles.bannerSub}>{displaySub}</Text>
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statVal}>{category?.total_exam_types ?? examTypes.length}</Text>
                    <Text style={styles.statLbl}>Exam Types</Text>
                  </View>
                  <View style={styles.statDiv} />
                  <View style={styles.statBox}>
                    <Text style={styles.statVal}>{category?.total_exams_count ?? 0}</Text>
                    <Text style={styles.statLbl}>Mock Tests</Text>
                  </View>
                  <View style={styles.statDiv} />
                  <View style={styles.statBox}>
                    <Text style={styles.statVal}>{category?.total_papers_count ?? 0}</Text>
                    <Text style={styles.statLbl}>Solved Papers</Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.allSeriesBtn}
                  onPress={() =>
                    navigation.navigate('ExamDetail', {
                      examId: category?.id || categoryId || categorySlug,
                      categoryId: category?.id || categoryId,
                      categorySlug,
                      title: `${displayTitle} Test Series`,
                      badge: category?.badge,
                    })
                  }
                >
                  <Text style={styles.allSeriesBtnTxt}>Explore All {displayTitle} Test Series →</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                style={styles.searchInput}
                placeholder={`Search ${displayTitle} exam types...`}
                placeholderTextColor="#94A3B8"
                value={search}
                onChangeText={setSearch}
              />
            </>
          }
          ListEmptyComponent={
            <EmptyView
              title={`No specific exam types listed for ${displayTitle}`}
              subtitle="Browse the full test series or previous year papers directly."
              actionLabel="Open Test Series"
              onAction={() =>
                navigation.navigate('ExamDetail', {
                  examId: category?.id || categoryId || categorySlug,
                  categoryId: category?.id || categoryId,
                  categorySlug,
                  title: `${displayTitle} Test Series`,
                  badge: category?.badge,
                })
              }
            />
          }
          renderItem={({ item }) => (
            <View style={styles.typeCard}>
              <TouchableOpacity
                style={styles.typeMain}
                onPress={() =>
                  navigation.navigate('ExamTypeDetail', {
                    categorySlug,
                    categoryId: category?.id || categoryId,
                    typeSlug: item.code || String(item.id),
                    examTypeId: item.id,
                    title: item.name,
                  })
                }
              >
                <View style={styles.typeIconBox}>
                  <LazyImage
                    source={item.icon}
                    style={styles.typeIconImg}
                    resizeMode="contain"
                    borderRadius={10}
                    fallbackNode={<ExamBadgeSvg code={item.name} size={36} />}
                  />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.typeName}>{item.name}</Text>
                  {item.subtitle ? <Text style={styles.typeSub}>{item.subtitle}</Text> : null}
                  {item.description ? (
                    <Text style={styles.typeDesc} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}
                  <Text style={styles.typeCounts}>
                    {item.exams_count ?? 0} Tests • {item.papers_count ?? 0} Papers
                  </Text>
                </View>
                <ChevronRightIcon size={18} color="#94A3B8" />
              </TouchableOpacity>

              {/* 3 Website Action Buttons: View Hub | PYQ Papers | Test Series */}
              <View style={styles.quickRow}>
                <TouchableOpacity
                  style={styles.quickBtnLight}
                  onPress={() =>
                    navigation.navigate('ExamTypeDetail', {
                      categorySlug,
                      categoryId: category?.id || categoryId,
                      typeSlug: item.code || String(item.id),
                      examTypeId: item.id,
                      title: item.name,
                    })
                  }
                >
                  <Text style={styles.quickBtnLightTxt}>Syllabus & Info</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickBtnOutline}
                  onPress={() =>
                    navigation.navigate('PreviousPapers', {
                      categorySlug,
                      examTypeId: item.id,
                    })
                  }
                >
                  <Text style={styles.quickBtnOutlineText}>PYQ Papers</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickBtnPrimary}
                  onPress={() =>
                    navigation.navigate('ExamDetail', {
                      examId: category?.id || categoryId || item.id,
                      categoryId: category?.id || categoryId,
                      categorySlug,
                      examTypeId: item.id,
                      title: `${item.name} Test Series`,
                      badge: category?.badge || item.icon,
                    })
                  }
                >
                  <Text style={styles.quickBtnPrimaryText}>Test Series</Text>
                </TouchableOpacity>
              </View>
            </View>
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
  content: {
    padding: 16,
    paddingBottom: 28,
  },
  banner: {
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  bannerBadgeCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bannerBadgeImg: {
    width: 46,
    height: 46,
    backgroundColor: '#FFFFFF',
  },
  typeIconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  typeIconImg: {
    width: 38,
    height: 38,
    backgroundColor: '#F7F7F8',
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  bannerSub: {
    color: '#FECACA',
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statVal: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  statLbl: {
    color: '#CBD5E1',
    fontSize: 10.5,
    marginTop: 2,
  },
  statDiv: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  allSeriesBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  allSeriesBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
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
    marginBottom: 12,
  },
  typeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  typeMain: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  typeName: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  typeSub: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primaryLight,
    marginTop: 2,
  },
  typeDesc: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 17,
  },
  typeCounts: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#16A34A',
    marginTop: 6,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 7,
  },
  quickBtnLight: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickBtnLightTxt: {
    color: theme.colors.textPrimary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  quickBtnOutline: {
    flex: 1,
    borderWidth: 1.2,
    borderColor: theme.colors.primaryLight,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickBtnOutlineText: {
    color: theme.colors.primaryLight,
    fontSize: 11.5,
    fontWeight: '700',
  },
  quickBtnPrimary: {
    flex: 1,
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
});

export default ExamCategoryDetailScreen;
