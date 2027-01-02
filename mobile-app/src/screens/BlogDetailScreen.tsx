import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, Image, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { LazyImage } from '../components/LazyImage';
import { LoadingView, ErrorView } from '../components/DataState';
import { stripHtml } from '../utils/html';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { useBookmarksStore } from '../store/useBookmarksStore';

/**
 * Mirrors website /blogs/[slug]/page.tsx
 * Renders live key_highlights, structured sections, content_html, practice_mcqs, and faq_list.
 */
export const BlogDetailScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { blog: initialBlog, slug } = route.params || {};
  const [blog, setBlog] = useState<any>(initialBlog || null);
  const [loading, setLoading] = useState(!initialBlog);
  const [error, setError] = useState<string | null>(null);
  const [mcqPicks, setMcqPicks] = useState<Record<number, number>>({});
  const { toggleBookmark, isBookmarked } = useBookmarksStore();

  const fetchBlog = useCallback(async () => {
    const key = slug || initialBlog?.slug || initialBlog?.id;
    if (!key) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.BLOGS.DETAIL.replace(':slug', String(key)));
      if (res.data) setBlog(res.data);
    } catch {
      if (!initialBlog) setError('Unable to load blog article.');
    } finally {
      setLoading(false);
    }
  }, [slug, initialBlog]);

  useEffect(() => {
    fetchBlog();
  }, [fetchBlog]);

  const bmId = `blog-${blog?.id || slug || '0'}`;
  const saved = isBookmarked(bmId);

  return (
    <View style={styles.container}>
      <Header
        title="Exam Blog"
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          blog ? (
            <TouchableOpacity
              onPress={() =>
                toggleBookmark({
                  id: bmId,
                  type: 'blog',
                  title: blog.title || blog.meta_title || 'Article',
                  subtitle: blog.read_time || '',
                  category: blog.category || 'Blog',
                  payload: blog,
                })
              }
            >
              <Text style={styles.star}>{saved ? '★' : '☆'}</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {loading ? (
        <LoadingView message="Loading article..." />
      ) : error || !blog ? (
        <ErrorView message={error || 'Article not found.'} onRetry={fetchBlog} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <LazyImage
            source={blog?.hero_image || blog?.thumbnail || blog?.cover_image}
            fallbackSource={require('../assets/ca_thumb_1.jpg')}
            style={styles.cover}
            borderRadius={14}
            resizeMode="cover"
          />

          <Text style={styles.cat}>
            {blog.category || 'Exam Guide'}
            {blog.read_time ? ` • ${blog.read_time}` : ''}
          </Text>
          <Text style={styles.title}>{blog.title || blog.meta_title}</Text>

          {/* Key Highlights */}
          {Array.isArray(blog.key_highlights) && blog.key_highlights.length > 0 && (
            <View style={styles.highlightBox}>
              <Text style={styles.highlightTitle}>Key Highlights</Text>
              {blog.key_highlights.map((h: string, i: number) => (
                <Text key={i} style={styles.highlightItem}>
                  • {stripHtml(h)}
                </Text>
              ))}
            </View>
          )}

          {/* Excerpt / Main HTML Content */}
          {blog.content_html || blog.content || blog.excerpt ? (
            <View style={styles.card}>
              <Text style={styles.body}>
                {stripHtml(blog.content_html || blog.content || blog.excerpt)}
              </Text>
            </View>
          ) : null}

          {/* Structured Sections */}
          {Array.isArray(blog.sections) &&
            blog.sections.map((sec: any, idx: number) => (
              <View key={idx} style={styles.card}>
                {sec.heading ? <Text style={styles.secHeading}>{sec.heading}</Text> : null}
                {Array.isArray(sec.paragraphs) &&
                  sec.paragraphs.map((p: string, pIdx: number) => (
                    <Text key={pIdx} style={styles.body}>
                      {stripHtml(p)}
                    </Text>
                  ))}
                {Array.isArray(sec.bullets) &&
                  sec.bullets.map((b: string, bIdx: number) => (
                    <Text key={bIdx} style={styles.bulletItem}>
                      • {stripHtml(b)}
                    </Text>
                  ))}
                {sec.content ? <Text style={styles.body}>{stripHtml(sec.content)}</Text> : null}
              </View>
            ))}

          {/* Interactive Practice MCQs */}
          {Array.isArray(blog.practice_mcqs) && blog.practice_mcqs.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.secHeading}>Practice MCQs</Text>
              {blog.practice_mcqs.map((mcq: any, qIdx: number) => {
                const picked = mcqPicks[qIdx];
                const correctIdx = mcq.correctIndex ?? mcq.correct_index ?? 0;
                return (
                  <View key={qIdx} style={styles.mcqBlock}>
                    <Text style={styles.mcqQ}>
                      Q{qIdx + 1}. {mcq.question}
                    </Text>
                    {Array.isArray(mcq.options) &&
                      mcq.options.map((opt: string, oIdx: number) => {
                        const isRight = picked !== undefined && oIdx === correctIdx;
                        const isWrong = picked === oIdx && oIdx !== correctIdx;
                        return (
                          <TouchableOpacity
                            key={oIdx}
                            style={[
                              styles.mcqOpt,
                              isRight && styles.mcqOptRight,
                              isWrong && styles.mcqOptWrong,
                            ]}
                            onPress={() => setMcqPicks((p) => ({ ...p, [qIdx]: oIdx }))}
                          >
                            <Text style={styles.mcqOptTxt}>{opt}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    {picked !== undefined && mcq.explanation ? (
                      <Text style={styles.mcqExp}>{stripHtml(mcq.explanation)}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}

          {/* FAQ List */}
          {Array.isArray(blog.faq_list) && blog.faq_list.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.secHeading}>Frequently Asked Questions</Text>
              {blog.faq_list.map((f: any, idx: number) => (
                <View key={idx} style={styles.faqItem}>
                  <Text style={styles.faqQ}>{f.q || f.question}</Text>
                  <Text style={styles.faqA}>{stripHtml(f.a || f.answer)}</Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  star: { fontSize: 22, color: theme.colors.accent },
  content: { padding: 16, paddingBottom: 36 },
  cover: { width: '100%', height: 180, borderRadius: 14, marginBottom: 14 },
  cat: { fontSize: 11, fontWeight: '800', color: theme.colors.primaryLight, textTransform: 'uppercase', marginBottom: 6 },
  title: { fontSize: 20, fontWeight: '800', color: theme.colors.textPrimary, lineHeight: 27, marginBottom: 14 },
  highlightBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  highlightTitle: { fontSize: 13.5, fontWeight: '800', color: '#92400E', marginBottom: 6 },
  highlightItem: { fontSize: 13, color: '#78350F', lineHeight: 20, marginBottom: 4 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  secHeading: { fontSize: 15.5, fontWeight: '800', color: theme.colors.primary, marginBottom: 8 },
  body: { fontSize: 14, color: theme.colors.textPrimary, lineHeight: 23, marginBottom: 8 },
  bulletItem: { fontSize: 13.5, color: '#334155', lineHeight: 21, marginBottom: 4 },
  mcqBlock: { marginBottom: 14 },
  mcqQ: { fontSize: 13.5, fontWeight: '700', color: theme.colors.textPrimary, marginBottom: 8 },
  mcqOpt: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F7F7F8',
    marginBottom: 6,
  },
  mcqOptRight: { borderColor: '#16A34A', backgroundColor: '#F0FDF4' },
  mcqOptWrong: { borderColor: '#EF4444', backgroundColor: '#FEF2F2' },
  mcqOptTxt: { fontSize: 13, color: theme.colors.textPrimary },
  mcqExp: { fontSize: 12, color: '#B51419', backgroundColor: '#FEF2F2', padding: 8, borderRadius: 6, marginTop: 4 },
  faqItem: { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 10, marginTop: 8 },
  faqQ: { fontSize: 13.5, fontWeight: '700', color: theme.colors.textPrimary },
  faqA: { fontSize: 13, color: '#475569', marginTop: 4, lineHeight: 19 },
});

export default BlogDetailScreen;
