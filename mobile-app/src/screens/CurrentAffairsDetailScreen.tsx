import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { LazyImage } from '../components/LazyImage';
import { FormattedText } from '../components/CurrentAffairs/FormattedText';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { useBookmarksStore } from '../store/useBookmarksStore';
import { useLanguageStore } from '../store/useLanguageStore';
import {
  stripHtml,
  formatKeyExamPoint,
  formatArticleSection,
  formatPracticeMcq,
} from '../components/CurrentAffairs/detailHelpers';

interface CurrentAffairsDetailScreenProps {
  route: any;
  navigation: any;
}

export const CurrentAffairsDetailScreen: React.FC<CurrentAffairsDetailScreenProps> = ({
  route,
  navigation,
}) => {
  const { article: initialArticle, slug, id } = route?.params || {};
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [article, setArticle] = useState<any>(initialArticle || null);
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  const { toggleBookmark, isBookmarked } = useBookmarksStore();

  useEffect(() => {
    const lookup = slug || initialArticle?.slug || id || initialArticle?.id;
    if (!lookup) return;
    let mounted = true;
    apiClient
      .get(ENDPOINTS.CURRENT_AFFAIRS.DETAIL.replace(':slug', encodeURIComponent(String(lookup))), {
        params: { increment_views: true },
      })
      .then((res) => {
        if (mounted && res.data && typeof res.data === 'object') {
          setArticle(res.data);
        }
      })
      .catch(() => {
        // Keep initialArticle passed from list
      });
    return () => {
      mounted = false;
    };
  }, [slug, id, initialArticle?.slug, initialArticle?.id]);

  const bmId = `ca-${article?.id || slug || id || '0'}`;
  const saved = isBookmarked(bmId);

  const displayTitle = String(
    (isHindi
      ? article?.title
      : article?.english_title || article?.englishTitle || article?.title) ||
      (isHindi ? 'करंट अफेयर्स लेख' : 'Article')
  );

  const displayDate = String(
    article?.date || article?.published_date || article?.day_and_time || (isHindi ? 'नवीनतम' : 'Latest')
  );

  const displayCategory = String(article?.tag || article?.category || 'NEWS').toUpperCase();

  // Single-language summary matching website Quick Study Note
  const quickSummary = useMemo(() => {
    const raw = isHindi
      ? article?.summary || article?.english_summary || article?.englishSummary
      : article?.english_summary || article?.englishSummary || article?.summary;
    return stripHtml(raw || '');
  }, [article?.summary, article?.english_summary, article?.englishSummary, isHindi]);

  // Fallback raw body content (only rendered when structured sections are absent)
  const cleanBody = useMemo(() => {
    const raw = isHindi
      ? article?.content
      : article?.content_en || article?.content;
    return stripHtml(raw || '');
  }, [article?.content, article?.content_en, isHindi]);

  const keyExamPoints = useMemo(() => {
    const raw = article?.key_exam_points ?? article?.keyExamPoints;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((pt) => formatKeyExamPoint(pt, isHindi))
      .filter((pt): pt is NonNullable<typeof pt> => pt !== null);
  }, [article?.key_exam_points, article?.keyExamPoints, isHindi]);

  const sections = useMemo(() => {
    const raw = article?.sections;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((sec, idx) => formatArticleSection(sec, idx, isHindi))
      .filter((sec): sec is NonNullable<typeof sec> => sec !== null);
  }, [article?.sections, isHindi]);

  const practiceMcqs = useMemo(() => {
    const raw = article?.practice_mcqs ?? article?.practiceMCQs;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((mcq) => formatPracticeMcq(mcq, isHindi))
      .filter((mcq): mcq is NonNullable<typeof mcq> => mcq !== null);
  }, [article?.practice_mcqs, article?.practiceMCQs, isHindi]);

  // Match list card & website image priority: thumbnail first, then hero_image, then image_url
  const heroImageSource =
    article?.thumbnail ||
    initialArticle?.thumbnail ||
    article?.hero_image ||
    article?.image_url;

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'करंट अफेयर्स' : 'Current Affairs'}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={() =>
              article &&
              toggleBookmark({
                id: bmId,
                type: 'current_affairs',
                title: displayTitle,
                subtitle: displayDate,
                category: String(article.category || 'Current Affairs'),
                payload: article,
              })
            }
          >
            <Text style={styles.saveBtn}>{saved ? '★' : '☆'}</Text>
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LazyImage
          source={heroImageSource}
          fallbackSource={require('../assets/rajasthan_fort.jpg')}
          style={styles.heroImg}
          borderRadius={14}
          resizeMode="cover"
        />

        <View style={styles.metaRow}>
          <View style={styles.catBadge}>
            <Text style={styles.catText}>{displayCategory}</Text>
          </View>
          <Text style={styles.dateText}>{displayDate}</Text>
          {article?.read_time ? <Text style={styles.dateText}>• {String(article.read_time)}</Text> : null}
        </View>

        <Text style={styles.title}>{displayTitle}</Text>

        {/* Key Exam Points (handles {label, value} dicts, **bold**, ==highlight==, <u>underline</u>) */}
        {keyExamPoints.length > 0 && (
          <View style={styles.pointsCard}>
            <Text style={styles.pointsTitle}>
              {isHindi ? 'परीक्षा के मुख्य बिंदु' : 'Key Exam Points'}
            </Text>
            {keyExamPoints.map((pt, i) => (
              <View key={i} style={styles.pointRow}>
                <Text style={styles.pointBullet}>•</Text>
                <FormattedText
                  text={pt.label ? `**${pt.label}:** ${pt.value}` : pt.value}
                  style={[styles.pointItem, styles.pointFlex]}
                  boldStyle={styles.pointLabel}
                  highlightStyle={styles.pointHighlight}
                />
              </View>
            ))}
          </View>
        )}

        {/* Executive Summary / Quick Study Note (single language matching user selection) */}
        {quickSummary ? (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>
              {isHindi ? '📌 त्वरित सारांश (Quick Study Note)' : '📌 Executive Summary'}
            </Text>
            <FormattedText text={quickSummary} style={styles.summaryText} />
          </View>
        ) : null}

        {/* Fallback Main Body (only when structured sections are absent) */}
        {cleanBody && sections.length === 0 ? (
          <View style={styles.bodyCard}>
            {cleanBody.split(/\n{2,}/).map((para, pIdx) => (
              <FormattedText
                key={`body-p-${pIdx}`}
                text={para.trim()}
                style={[styles.bodyText, pIdx > 0 && styles.paraGap]}
              />
            ))}
          </View>
        ) : null}

        {/* Structured Sections (heading, badge, paragraphs[], bullets[], highlightBox, table) */}
        {sections.map((sec, idx) => (
          <View key={idx} style={styles.bodyCard}>
            {sec.badge ? (
              <View style={styles.secBadge}>
                <Text style={styles.secBadgeText}>{sec.badge}</Text>
              </View>
            ) : null}

            {sec.heading ? <Text style={styles.secHeading}>{sec.heading}</Text> : null}

            {sec.paragraphs.map((p, pIdx) => (
              <FormattedText
                key={`p-${pIdx}`}
                text={p}
                style={[styles.bodyText, pIdx > 0 && styles.paraGap]}
              />
            ))}

            {sec.bullets.length > 0 && (
              <View style={styles.bulletsCard}>
                {sec.bullets.map((b, bIdx) => (
                  <View key={`b-${bIdx}`} style={[styles.bulletRow, bIdx > 0 && styles.bulletGap]}>
                    <Text style={styles.bulletDot}>•</Text>
                    <FormattedText text={b} style={styles.bulletItem} />
                  </View>
                ))}
              </View>
            )}

            {sec.highlightBox ? (
              <View style={styles.highlightBox}>
                {sec.highlightBox.title ? (
                  <Text style={styles.highlightTitle}>💡 {sec.highlightBox.title}</Text>
                ) : null}
                {sec.highlightBox.text ? (
                  <FormattedText
                    text={sec.highlightBox.text}
                    style={styles.highlightText}
                    boldStyle={styles.highlightBold}
                    highlightStyle={styles.highlightMark}
                  />
                ) : null}
              </View>
            ) : null}

            {sec.table && (sec.table.headers.length > 0 || sec.table.rows.length > 0) ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={true}
                style={styles.tableScroll}
              >
                <View style={styles.tableContainer}>
                  {sec.table.headers.length > 0 && (
                    <View style={styles.tableHeaderRow}>
                      {sec.table.headers.map((h, hIdx) => (
                        <View
                          key={`th-${hIdx}`}
                          style={[styles.tableCell, hIdx === 0 && styles.tableFirstCell]}
                        >
                          <Text style={styles.tableHeaderText}>{h}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {sec.table.rows.map((row, rIdx) => (
                    <View
                      key={`tr-${rIdx}`}
                      style={[
                        styles.tableRow,
                        rIdx % 2 === 1 && styles.tableRowAlt,
                      ]}
                    >
                      {row.map((cell, cIdx) => (
                        <View
                          key={`td-${rIdx}-${cIdx}`}
                          style={[styles.tableCell, cIdx === 0 && styles.tableFirstCell]}
                        >
                          <FormattedText
                            text={cell}
                            style={[
                              styles.tableCellText,
                              cIdx === 0 && styles.tableFirstCellText,
                            ]}
                          />
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            ) : null}
          </View>
        ))}

        {/* Interactive Practice MCQs */}
        {practiceMcqs.length > 0 && (
          <View style={styles.mcqSection}>
            <Text style={styles.mcqHeader}>
              {isHindi ? 'अभ्यास प्रश्न (Practice MCQs)' : 'Practice MCQs'}
            </Text>
            {practiceMcqs.map((mcq, qIdx) => {
              const picked = mcqAnswers[qIdx];
              const correctIdx = mcq.correctIndex;
              return (
                <View key={qIdx} style={styles.mcqCard}>
                  <FormattedText
                    text={`Q${qIdx + 1}. ${mcq.question}`}
                    style={styles.mcqQ}
                  />
                  {mcq.options.map((opt, oIdx) => {
                    const isPicked = picked === oIdx;
                    const isRight = picked !== undefined && oIdx === correctIdx;
                    const isWrong = isPicked && oIdx !== correctIdx;
                    return (
                      <TouchableOpacity
                        key={oIdx}
                        activeOpacity={0.8}
                        style={[
                          styles.mcqOpt,
                          isRight && styles.mcqOptRight,
                          isWrong && styles.mcqOptWrong,
                        ]}
                        onPress={() => setMcqAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      >
                        <FormattedText text={opt} style={styles.mcqOptText} />
                      </TouchableOpacity>
                    );
                  })}
                  {picked !== undefined && mcq.explanation ? (
                    <View style={styles.expBox}>
                      <Text style={styles.expLabel}>
                        {isHindi ? 'व्याख्या:' : 'Explanation:'}
                      </Text>
                      <FormattedText text={mcq.explanation} style={styles.expText} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  saveBtn: {
    fontSize: 22,
    color: theme.colors.accent,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  heroImg: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 14,
    marginBottom: 14,
    backgroundColor: '#E2E8F0',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  catBadge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: theme.colors.primaryLight,
  },
  dateText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    lineHeight: 27,
    marginBottom: 14,
  },
  pointsCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pointsTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 8,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  pointBullet: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
    marginRight: 6,
    lineHeight: 21,
  },
  pointFlex: {
    flex: 1,
  },
  pointItem: {
    fontSize: 13.5,
    color: '#78350F',
    lineHeight: 21,
  },
  pointLabel: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#78350F',
    lineHeight: 21,
  },
  pointHighlight: {
    backgroundColor: '#FDE68A',
    color: '#78350F',
    fontWeight: '800',
  },
  summaryCard: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#D7191F',
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  summaryLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#B51419',
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  summaryText: {
    fontSize: 14,
    color: '#1E293B',
    lineHeight: 23,
  },
  bodyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  secBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 5,
    marginBottom: 6,
  },
  secBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#C2410C',
    textTransform: 'uppercase',
  },
  secHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.primary,
    lineHeight: 23,
    marginBottom: 10,
  },
  bodyText: {
    fontSize: 14.5,
    color: theme.colors.textPrimary,
    lineHeight: 24,
  },
  paraGap: {
    marginTop: 10,
  },
  bulletsCard: {
    marginTop: 12,
    backgroundColor: '#FFFDF7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bulletGap: {
    marginTop: 7,
  },
  bulletDot: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    marginRight: 8,
    lineHeight: 23,
  },
  bulletItem: {
    flex: 1,
    fontSize: 14,
    color: '#1E293B',
    lineHeight: 23,
  },
  highlightBox: {
    marginTop: 12,
    backgroundColor: '#FFFBEB',
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 12,
    borderRadius: 10,
  },
  highlightTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  highlightText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#78350F',
    lineHeight: 21,
  },
  highlightBold: {
    fontWeight: '800',
    color: '#78350F',
  },
  highlightMark: {
    backgroundColor: '#FDE68A',
    color: '#78350F',
    fontWeight: '800',
  },
  tableScroll: {
    marginTop: 14,
  },
  tableContainer: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    minWidth: '100%',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#1E1E1E',
  },
  tableRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  tableRowAlt: {
    backgroundColor: '#F7F7F8',
  },
  tableCell: {
    minWidth: 130,
    maxWidth: 220,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  tableFirstCell: {
    minWidth: 115,
    maxWidth: 170,
  },
  tableHeaderText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 17,
  },
  tableCellText: {
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 19,
  },
  tableFirstCellText: {
    fontWeight: '700',
    color: '#0F172A',
  },
  mcqSection: {
    marginTop: 6,
  },
  mcqHeader: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 10,
  },
  mcqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mcqQ: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    lineHeight: 21,
    marginBottom: 10,
  },
  mcqOpt: {
    padding: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 7,
    backgroundColor: '#F7F7F8',
  },
  mcqOptRight: {
    borderColor: '#16A34A',
    backgroundColor: '#F0FDF4',
  },
  mcqOptWrong: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  mcqOptText: {
    fontSize: 13.5,
    color: theme.colors.textPrimary,
    lineHeight: 20,
  },
  expBox: {
    marginTop: 6,
    backgroundColor: '#F7F7F8',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  expLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.primary,
    marginBottom: 2,
  },
  expText: {
    fontSize: 12.5,
    color: theme.colors.textSecondary,
    lineHeight: 19,
  },
});

export default CurrentAffairsDetailScreen;
