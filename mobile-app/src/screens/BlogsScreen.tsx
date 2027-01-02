import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { LazyImage } from '../components/LazyImage';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

const BLOG_CATEGORIES = ['All', 'Rajasthan GK', 'Strategy', 'Syllabus', 'Subject Tips', 'Topper Advice', 'Exam Updates'];

/**
 * Mirrors website /blogs/page.tsx
 * 100% live data from GET /blogs?limit=50 (zero dummy fallback blogs).
 */
export const BlogsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [blogs, setBlogs] = useState<any[]>([]);
  const [selectedCat, setSelectedCat] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchBlogs = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.BLOGS.LIST, {
        params: {
          limit: 50,
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      const items = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setBlogs(items);
    } catch {
      setError('Unable to load blogs from server.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    fetchBlogs();
  }, [fetchBlogs]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchBlogs();
    setRefreshing(false);
  };

  const visibleBlogs = useMemo(() => {
    if (selectedCat === 'All') return blogs;
    return blogs.filter((b) => String(b.category || '').toLowerCase() === selectedCat.toLowerCase());
  }, [blogs, selectedCat]);

  return (
    <View style={styles.container}>
      <Header title="Exam Prep Blogs" showBack onBack={() => navigation.goBack()} />

      <View style={styles.topArea}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search exam guides, strategies & syllabus..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={fetchBlogs}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
        >
          {BLOG_CATEGORIES.map((cat) => {
            const active = selectedCat === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setSelectedCat(cat)}
                style={[styles.catPill, active && styles.catPillActive]}
              >
                <Text style={[styles.catTxt, active && styles.catTxtActive]}>{cat}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <LoadingView message="Loading exam blogs..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchBlogs} />
      ) : (
        <FlatList
          data={visibleBlogs}
          keyExtractor={(item, idx) => String(item.id || item.slug || idx)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListEmptyComponent={
            <EmptyView
              title="No Blogs Found"
              subtitle="Try switching category or clearing your search."
              actionLabel="Show All Blogs"
              onAction={() => {
                setSelectedCat('All');
                setSearch('');
              }}
            />
          }
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item, index }) => (
            <TouchableOpacity
              activeOpacity={0.86}
              style={styles.card}
              onPress={() => navigation.navigate('BlogDetail', { blog: item, slug: item.slug })}
            >
              <LazyImage
                source={item.thumbnail || item.hero_image || item.cover_image}
                fallbackSource={
                  index % 2 === 0
                    ? require('../assets/ca_thumb_1.jpg')
                    : require('../assets/ca_thumb_2.jpg')
                }
                style={styles.cover}
                resizeMode="cover"
              />
                <View style={styles.cardBody}>
                  <View style={styles.metaLine}>
                    <Text style={styles.cat}>{item.category || item.tag || 'Guide'}</Text>
                    {item.read_time ? <Text style={styles.readTime}>{item.read_time}</Text> : null}
                  </View>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title || item.meta_title}
                  </Text>
                  {item.excerpt || item.meta_description ? (
                    <Text style={styles.excerpt} numberOfLines={2}>
                      {item.excerpt || item.meta_description}
                    </Text>
                  ) : null}
                  <Text style={styles.date}>
                    {item.views ? `${item.views} views • ` : ''}
                    {item.likes ? `${item.likes} likes` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  topArea: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingTop: 10,
    paddingBottom: 10,
  },
  searchInput: {
    marginHorizontal: 14,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.textPrimary,
    marginBottom: 9,
  },
  catRow: { paddingHorizontal: 14, gap: 7 },
  catPill: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F1F5F9' },
  catPillActive: { backgroundColor: theme.colors.primaryLight },
  catTxt: { fontSize: 11.5, fontWeight: '700', color: theme.colors.textSecondary },
  catTxtActive: { color: '#FFFFFF' },
  list: { padding: 14, paddingBottom: 28 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  cover: { width: '100%', height: 148, backgroundColor: '#E2E8F0' },
  cardBody: { padding: 14 },
  metaLine: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  cat: { fontSize: 11, fontWeight: '800', color: theme.colors.primaryLight, textTransform: 'uppercase' },
  readTime: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600' },
  title: { fontSize: 15.5, fontWeight: '800', color: theme.colors.textPrimary, lineHeight: 21 },
  excerpt: { fontSize: 12.5, color: theme.colors.textSecondary, marginTop: 5, lineHeight: 18 },
  date: { fontSize: 11, color: '#94A3B8', marginTop: 8, fontWeight: '600' },
});

export default BlogsScreen;
