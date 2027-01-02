import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import { ExamCategoryCard, ExamCommissionItem } from '../components/Exams/ExamCategoryCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface CategoryRecord extends ExamCommissionItem {
  pill_group?: string;
  tag?: string;
  total_tests?: string;
  total_papers?: string;
}

interface ExamsListScreenProps {
  navigation: any;
}

export const ExamsListScreen: React.FC<ExamsListScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const [selectedTab, setSelectedTab] = useState<'rajasthan' | 'all_india'>('rajasthan');
  const [selectedPill, setSelectedPill] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [pillGroups, setPillGroups] = useState<{ code: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchExams = useCallback(async () => {
    setError(null);
    try {
      const [catRes, pillRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.CATEGORIES),
        apiClient.get(ENDPOINTS.EXAMS.PILL_GROUPS),
      ]);

      if (catRes.status === 'fulfilled' && Array.isArray(catRes.value.data)) {
        const mapped: CategoryRecord[] = catRes.value.data.map((cat: any) => ({
          id: cat.id,
          slug: cat.slug,
          code: cat.name,
          name: cat.name,
          subTitle: cat.full_name || cat.description || '',
          badge: cat.badge,
          pill_group: cat.pill_group,
          tag: cat.tag,
          total_tests: cat.total_tests,
          total_papers: cat.total_papers,
        }));
        setCategories(mapped);
      } else {
        setError('Unable to load exam categories from server.');
      }

      if (pillRes.status === 'fulfilled' && Array.isArray(pillRes.value.data)) {
        setPillGroups(
          pillRes.value.data.map((p: any) => ({ code: String(p.code), name: String(p.name) }))
        );
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchExams();
    setRefreshing(false);
  };

  const filteredList = useMemo(() => {
    return categories.filter((c) => {
      const isCentral = c.pill_group === 'central' || c.slug === 'central';
      if (selectedTab === 'rajasthan' && isCentral) return false;
      if (selectedTab === 'all_india' && !isCentral) return false;
      if (selectedTab === 'rajasthan' && selectedPill !== 'all' && c.pill_group !== selectedPill) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.subTitle.toLowerCase().includes(q) ||
          String(c.tag || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [categories, selectedTab, selectedPill, search]);

  return (
    <View style={styles.container}>
      <View style={[styles.topHeaderWrap, { paddingTop: insets.top }]}>
        <View style={styles.topHeader}>
          <Text style={styles.headerTitle}>Exams</Text>
          <TouchableOpacity onPress={() => navigation.navigate('TestSeriesCatalog')}>
            <Text style={styles.catalogLink}>Test Series ›</Text>
          </TouchableOpacity>
        </View>

        {/* Segmented Control: Rajasthan | All India */}
        <View style={styles.segmentedOuter}>
          <View style={styles.segmentedTrack}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setSelectedTab('rajasthan');
                setSelectedPill('all');
              }}
              style={[styles.segmentBtn, selectedTab === 'rajasthan' && styles.activeSegmentBtn]}
            >
              <Text style={[styles.segmentText, selectedTab === 'rajasthan' && styles.activeSegmentText]}>
                Rajasthan
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setSelectedTab('all_india');
                setSelectedPill('all');
              }}
              style={[styles.segmentBtn, selectedTab === 'all_india' && styles.activeSegmentBtn]}
            >
              <Text style={[styles.segmentText, selectedTab === 'all_india' && styles.activeSegmentText]}>
                All India
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Search + Dynamic Pill Groups (matching web /exam-categories) */}
        <View style={styles.searchOuter}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search exams (RPSC, RSSB, CET, Patwari...)"
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {selectedTab === 'rajasthan' && pillGroups.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillRow}
          >
            <TouchableOpacity
              onPress={() => setSelectedPill('all')}
              style={[styles.pillChip, selectedPill === 'all' && styles.pillChipActive]}
            >
              <Text style={[styles.pillChipTxt, selectedPill === 'all' && styles.pillChipTxtActive]}>
                All
              </Text>
            </TouchableOpacity>
            {pillGroups
              .filter((p) => p.code !== 'central')
              .map((pg) => (
                <TouchableOpacity
                  key={pg.code}
                  onPress={() => setSelectedPill(pg.code)}
                  style={[styles.pillChip, selectedPill === pg.code && styles.pillChipActive]}
                >
                  <Text
                    style={[
                      styles.pillChipTxt,
                      selectedPill === pg.code && styles.pillChipTxtActive,
                    ]}
                  >
                    {pg.name}
                  </Text>
                </TouchableOpacity>
              ))}
          </ScrollView>
        )}
      </View>

      {loading ? (
        <LoadingView message="Loading exam categories..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchExams} />
      ) : (
        <FlatList
          data={filteredList}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListEmptyComponent={
            <EmptyView
              title="No Exams Found"
              subtitle="Try clearing your search or switching category filter."
              actionLabel="Reset Filter"
              onAction={() => {
                setSearch('');
                setSelectedPill('all');
              }}
            />
          }
          renderItem={({ item }) => (
            <ExamCategoryCard
              item={item}
              onPress={() =>
                navigation.navigate('ExamCategoryDetail', {
                  categoryId: item.id,
                  categorySlug: item.slug || item.code.toLowerCase(),
                  title: item.code,
                  subtitle: item.subTitle,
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
    backgroundColor: '#FFFFFF',
  },
  topHeaderWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  topHeader: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  catalogLink: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.primaryLight,
  },
  segmentedOuter: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    paddingTop: 4,
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 24,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 20,
  },
  activeSegmentBtn: {
    backgroundColor: theme.colors.primaryLight,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  activeSegmentText: {
    color: '#FFFFFF',
  },
  searchOuter: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchInput: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.textPrimary,
  },
  pillRow: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 6,
  },
  pillChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  pillChipActive: {
    backgroundColor: theme.colors.primary,
  },
  pillChipTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  pillChipTxtActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: 6,
    paddingBottom: 24,
  },
});

export default ExamsListScreen;
