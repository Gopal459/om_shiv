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
import { theme } from '../theme';
import { Header } from '../components/Header';
import { PaperDownloadCard } from '../components/PYP/PaperDownloadCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { PaperItem } from '../services/DownloadManager';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface PreviousPapersScreenProps {
  route?: any;
  navigation: any;
}

/**
 * Mirrors website /previous-papers/page.tsx
 * 100% live data from GET /exam-categories + GET /previous-papers
 */
export const PreviousPapersScreen: React.FC<PreviousPapersScreenProps> = ({ route, navigation }) => {
  const initialSlug = route?.params?.categorySlug ? String(route.params.categorySlug).toLowerCase() : 'all';
  const initialExamTypeId = route?.params?.examTypeId;

  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([
    { slug: 'all', name: 'All' },
  ]);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSlug);
  const [solutionFilter, setSolutionFilter] = useState<'all' | 'solved' | 'unsolved'>('all');
  const [search, setSearch] = useState('');
  const [papers, setPapers] = useState<(PaperItem & { has_solution?: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      const [catRes, pypRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.CATEGORIES),
        apiClient.get(ENDPOINTS.PREVIOUS_PAPERS.LIST, {
          params: {
            ...(selectedSlug !== 'all' ? { category_slug: selectedSlug } : {}),
            ...(initialExamTypeId ? { exam_type_id: initialExamTypeId } : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
          },
        }),
      ]);

      if (catRes.status === 'fulfilled' && Array.isArray(catRes.value.data)) {
        setCategories([
          { slug: 'all', name: 'All' },
          ...catRes.value.data.map((c: any) => ({ slug: String(c.slug), name: String(c.name) })),
        ]);
      }

      if (pypRes.status === 'fulfilled' && Array.isArray(pypRes.value.data)) {
        setPapers(
          pypRes.value.data.map((p: any) => ({
            id: p.id,
            category: p.category_name || p.category_slug || 'Exam',
            year: p.year || '',
            title: p.title,
            subject: p.subject || p.shift || '',
            questions_count: p.total_questions || 0,
            file_size_mb: 0,
            pdf_size: p.pdf_size,
            pdf_url: p.pdf_url,
            solution_pdf_url: p.solution_pdf_url,
            has_solution: Boolean(p.has_solution || p.solution_pdf_url),
          }))
        );
      } else {
        setError('Unable to load previous year papers from server.');
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, [selectedSlug, initialExamTypeId, search]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  const visiblePapers = useMemo(() => {
    return papers.filter((p) => {
      if (solutionFilter === 'solved') return Boolean(p.has_solution);
      if (solutionFilter === 'unsolved') return !p.has_solution;
      return true;
    });
  }, [papers, solutionFilter]);

  return (
    <View style={styles.container}>
      <Header title="Previous Year Papers" showBack onBack={() => navigation.goBack()} />

      {/* Dynamic Exam Category Filter Pills */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
          {categories.map((cat) => {
            const isActive = selectedSlug === cat.slug;
            return (
              <TouchableOpacity
                key={cat.slug}
                activeOpacity={0.82}
                onPress={() => setSelectedSlug(cat.slug)}
                style={[styles.pill, isActive && styles.activePill]}
              >
                <Text style={[styles.pillText, isActive && styles.activePillText]}>{cat.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Search + Solved/Unsolved Filter */}
      <View style={styles.controlsWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by year, exam or subject..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={fetchAll}
        />
        <View style={styles.subTabs}>
          {(['all', 'solved', 'unsolved'] as const).map((st) => (
            <TouchableOpacity
              key={st}
              onPress={() => setSolutionFilter(st)}
              style={[styles.subTab, solutionFilter === st && styles.subTabActive]}
            >
              <Text style={[styles.subTabTxt, solutionFilter === st && styles.subTabTxtActive]}>
                {st === 'all' ? 'All Papers' : st === 'solved' ? 'Solved' : 'Unsolved'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <LoadingView message="Loading previous year papers..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchAll} />
      ) : (
        <FlatList
          data={visiblePapers}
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
              title="No Previous Papers Found"
              subtitle="Try switching the category or clearing your search."
              actionLabel="Show All Papers"
              onAction={() => {
                setSelectedSlug('all');
                setSolutionFilter('all');
                setSearch('');
              }}
            />
          }
          renderItem={({ item }) => <PaperDownloadCard paper={item} />}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  tabsWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 10,
  },
  tabsRow: { paddingHorizontal: 14, gap: 8 },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  activePill: { backgroundColor: theme.colors.primaryLight },
  pillText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.textSecondary },
  activePillText: { color: '#FFFFFF' },
  controlsWrap: { paddingHorizontal: 14, paddingTop: 10 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: theme.colors.textPrimary,
    marginBottom: 8,
  },
  subTabs: { flexDirection: 'row', gap: 8 },
  subTab: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  subTabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  subTabTxt: { fontSize: 11.5, fontWeight: '700', color: theme.colors.textSecondary },
  subTabTxtActive: { color: '#FFFFFF' },
  listContent: { padding: 14, paddingBottom: 28 },
});

export default PreviousPapersScreen;
