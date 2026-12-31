import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Path, Stop } from 'react-native-svg';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { IndiaMapSvg } from '../components/Icons';
import { ExamCategoryCard, ExamCommissionItem } from '../components/Exams/ExamCategoryCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface AllIndiaExamsScreenProps {
  navigation: any;
}

/**
 * 100% live All India exam types & categories from GET /exam-types?category_slug=central & GET /exam-categories
 */
export const AllIndiaExamsScreen: React.FC<AllIndiaExamsScreenProps> = ({ navigation }) => {
  const [items, setItems] = useState<(ExamCommissionItem & { isExamType?: boolean; categoryId?: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAllIndia = useCallback(async () => {
    setError(null);
    try {
      const [typesRes, catsRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.TYPES, { params: { category_slug: 'central' } }),
        apiClient.get(ENDPOINTS.EXAMS.CATEGORIES),
      ]);

      if (typesRes.status === 'fulfilled' && Array.isArray(typesRes.value.data) && typesRes.value.data.length > 0) {
        setItems(
          typesRes.value.data.map((t: any) => ({
            id: t.id,
            slug: t.code || String(t.id),
            code: t.name,
            name: t.name,
            subTitle: t.subtitle || t.description || 'All India Examination',
            badge: t.icon,
            isExamType: true,
            categoryId: t.exam_category_id,
          }))
        );
      } else if (catsRes.status === 'fulfilled' && Array.isArray(catsRes.value.data)) {
        const centralCats = catsRes.value.data
          .filter((c: any) => c.pill_group === 'central' || c.slug === 'central')
          .map((c: any) => ({
            id: c.id,
            slug: c.slug,
            code: c.name,
            name: c.name,
            badge: c.badge,
            subTitle: c.full_name || c.description || '',
          }));
        setItems(centralCats);
      } else {
        setError('Unable to load All India exams from server.');
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllIndia();
  }, [fetchAllIndia]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAllIndia();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <Header title="All India Exams" showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message="Loading All India exams..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchAllIndia} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListHeaderComponent={
            <View style={styles.heroCard}>
              <View style={StyleSheet.absoluteFillObject}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 360 135">
                  <Defs>
                    <LinearGradient id="indHero" x1="0" y1="0" x2="1" y2="0.4">
                      <Stop offset="0" stopColor="#0B1E47" />
                      <Stop offset="0.6" stopColor="#B51419" />
                      <Stop offset="1" stopColor="#D7191F" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="360" height="135" fill="url(#indHero)" />
                  <Path d="M210 135 Q285 88 360 95 L360 135 Z" fill="#16A34A" opacity="0.85" />
                  <Path d="M235 0 Q300 40 360 28 L360 0 Z" fill="#D7191F" opacity="0.9" />
                </Svg>
              </View>

              <View style={styles.heroContent}>
                <Text style={styles.heroTitle}>All India{'\n'}Government Exams</Text>
                <Text style={styles.heroSubtitle}>One Platform. Multiple Opportunities.</Text>
              </View>

              <View style={styles.mapWrap}>
                <IndiaMapSvg size={78} />
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyView
              title="No All India Exams Available"
              subtitle="Browse the full test series catalog for all available exams."
              actionLabel="Open Test Series"
              onAction={() => navigation.navigate('TestSeriesCatalog')}
            />
          }
          renderItem={({ item }) => (
            <ExamCategoryCard
              item={item}
              onPress={() => {
                if (item.isExamType) {
                  navigation.navigate('ExamTypeDetail', {
                    categorySlug: 'central',
                    categoryId: item.categoryId,
                    typeSlug: item.slug,
                    examTypeId: item.id,
                    title: item.name,
                  });
                } else {
                  navigation.navigate('ExamCategoryDetail', {
                    categoryId: item.id,
                    categorySlug: item.slug || 'central',
                    title: item.name,
                    subtitle: item.subTitle,
                  });
                }
              }}
            />
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 },
  heroCard: {
    height: 132,
    borderRadius: 16,
    overflow: 'hidden',
    paddingHorizontal: 18,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0F172A',
    ...theme.shadows.card,
  },
  heroContent: { flex: 1, zIndex: 2, marginRight: 8 },
  heroTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', lineHeight: 24 },
  heroSubtitle: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '600', marginTop: 6 },
  mapWrap: { zIndex: 2, alignItems: 'center', justifyContent: 'center' },
});

export default AllIndiaExamsScreen;
