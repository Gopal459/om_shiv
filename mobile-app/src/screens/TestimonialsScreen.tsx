import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { Button } from '../components/Button';
import { LazyImage } from '../components/LazyImage';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

const EXAM_FILTERS = ['All', 'RPSC', 'Police', 'REET', 'Patwari', 'CET'];

/**
 * Mirrors website /testimonials/page.tsx
 * 100% live data from GET /testimonials & POST /testimonials/submit (exact backend fields: name, role, review, exam_category, rating).
 */
export const TestimonialsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [stories, setStories] = useState<any[]>([]);
  const [selectedCat, setSelectedCat] = useState('All');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [examCat, setExamCat] = useState('RPSC');
  const [review, setReview] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchStories = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.TESTIMONIALS.LIST, {
        params: { include_inactive: false },
      });
      setStories(Array.isArray(res.data) ? res.data : []);
    } catch {
      setError('Unable to load student stories from server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStories();
  }, [fetchStories]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchStories();
    setRefreshing(false);
  };

  const visibleStories = useMemo(() => {
    return stories.filter((s) => {
      if (
        selectedCat !== 'All' &&
        !String(s.exam_category || s.role || '').toLowerCase().includes(selectedCat.toLowerCase())
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.role || '').toLowerCase().includes(q) ||
          String(s.review || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [stories, selectedCat, search]);

  const handleSubmit = async () => {
    if (!name.trim() || !review.trim()) {
      Alert.alert('Required', 'Please enter your name and review.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post(ENDPOINTS.TESTIMONIALS.SUBMIT, {
        name: name.trim(),
        role: role.trim() || `${examCat} Aspirant`,
        avatar: '/images/avatar-amit.png',
        rating: 5,
        review: review.trim(),
        exam_category: examCat,
        badge: `Verified - ${examCat}`,
        is_featured: false,
        status: 'inactive',
        is_active: false,
        display_order: 999,
      });
      Alert.alert(
        'Story Submitted!',
        'Thank you! Your success story has been submitted for admin review.'
      );
      setShowForm(false);
      setName('');
      setRole('');
      setReview('');
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      Alert.alert('Submission Failed', typeof detail === 'string' ? detail : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Header
        title="Success Stories"
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity onPress={() => setShowForm(!showForm)}>
            <Text style={styles.shareBtn}>{showForm ? 'Close' : '+ Share'}</Text>
          </TouchableOpacity>
        }
      />

      <View style={styles.topArea}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search student stories..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {EXAM_FILTERS.map((c) => {
            const active = selectedCat === c;
            return (
              <TouchableOpacity
                key={c}
                onPress={() => setSelectedCat(c)}
                style={[styles.catPill, active && styles.catPillActive]}
              >
                <Text style={[styles.catTxt, active && styles.catTxtActive]}>{c}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <LoadingView message="Loading student stories..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchStories} />
      ) : (
        <FlatList
          data={visibleStories}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListHeaderComponent={
            showForm ? (
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>Share Your Success Story</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Your Name *"
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={setName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Selected / Target Role (e.g. RPSC RAS Selected)"
                  placeholderTextColor="#94A3B8"
                  value={role}
                  onChangeText={setRole}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Exam Category (e.g. RPSC, Patwari, CET)"
                  placeholderTextColor="#94A3B8"
                  value={examCat}
                  onChangeText={setExamCat}
                />
                <TextInput
                  style={[styles.input, { height: 84, textAlignVertical: 'top' }]}
                  placeholder="How did propira help you? *"
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={review}
                  onChangeText={setReview}
                />
                <Button title="Submit Review" onPress={handleSubmit} loading={submitting} variant="primary" />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyView
              title="No Stories Match This Filter"
              subtitle="Try selecting another exam category."
              actionLabel="Show All"
              onAction={() => {
                setSelectedCat('All');
                setSearch('');
              }}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.topRow}>
                <LazyImage
                  source={item.avatar}
                  style={{ width: 42, height: 42, marginRight: 10 }}
                  borderRadius={21}
                  resizeMode="cover"
                  fallbackNode={
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {String(item.name || 'S').slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.exam}>{item.role}</Text>
                </View>
                <Text style={styles.stars}>{'★'.repeat(item.rating || 5)}</Text>
              </View>
              <Text style={styles.msg}>"{item.review}"</Text>
              {item.badge ? <Text style={styles.badgeTag}>{item.badge}</Text> : null}
            </View>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  shareBtn: { fontSize: 12.5, fontWeight: '800', color: theme.colors.primaryLight },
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
    marginBottom: 8,
  },
  catRow: { paddingHorizontal: 14, gap: 7 },
  catPill: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F1F5F9' },
  catPillActive: { backgroundColor: theme.colors.primaryLight },
  catTxt: { fontSize: 11.5, fontWeight: '700', color: theme.colors.textSecondary },
  catTxtActive: { color: '#FFFFFF' },
  list: { padding: 16, paddingBottom: 28 },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  formTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 12 },
  input: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: theme.colors.textPrimary,
    marginBottom: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  name: { fontSize: 14.5, fontWeight: '800', color: theme.colors.textPrimary },
  exam: { fontSize: 11.5, color: '#16A34A', fontWeight: '700' },
  stars: { color: '#F59E0B', fontSize: 13 },
  msg: { fontSize: 13.5, color: '#334155', lineHeight: 20, fontStyle: 'italic' },
  badgeTag: {
    marginTop: 8,
    alignSelf: 'flex-start',
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.primaryLight,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
});

export default TestimonialsScreen;
