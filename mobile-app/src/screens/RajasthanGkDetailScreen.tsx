import React, { useEffect, useState, useMemo, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { FormattedText } from '../components/CurrentAffairs/FormattedText';
import {
  RajasthanGkCard,
  RajasthanGkArticleItem,
  getRajasthanGkSubjectLabel,
} from '../components/RajasthanGk/RajasthanGkCard';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { useBookmarksStore } from '../store/useBookmarksStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { useHomeStore } from '../store/useHomeStore';
import {
  stripHtml,
  formatKeyExamPoint,
  formatArticleSection,
  formatPracticeMcq,
} from '../components/CurrentAffairs/detailHelpers';

interface RajasthanGkDetailScreenProps {
  route: any;
  navigation: any;
}

export const RajasthanGkDetailScreen: React.FC<RajasthanGkDetailScreenProps> = ({
  route,
  navigation,
}) => {
  const { article: initialArticle, slug, id } = route?.params || {};
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [article, setArticle] = useState<any>(initialArticle || null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(
    !(initialArticle?.sections && initialArticle.sections.length > 0)
  );
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  const [nextTopics, setNextTopics] = useState<RajasthanGkArticleItem[]>([]);
  const quizAttemptSentRef = useRef(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const preloadedRgk = useHomeStore((s) => s.rajasthanGkArticles);
  const { toggleBookmark, isBookmarked } = useBookmarksStore();

  useEffect(() => {
    const lookup = slug || initialArticle?.slug || id || initialArticle?.id;
    setMcqAnswers({});
    quizAttemptSentRef.current = false;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (!lookup) {
      setLoadingDetail(false);
      return;
    }
    let mounted = true;
    apiClient
      .get(ENDPOINTS.RAJASTHAN_GK.DETAIL.replace(':slug', encodeURIComponent(String(lookup))), {
        params: { increment_views: true },
      })
      .then((res) => {
        if (mounted && res.data && typeof res.data === 'object') {
          setArticle(res.data);
        }
      })
      .catch(() => {
        // Keep initialArticle passed from list/home
      })
      .finally(() => {
        if (mounted) setLoadingDetail(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug, id, initialArticle?.slug, initialArticle?.id]);

  // Load related / next Rajasthan GK topics to show at the bottom of the page
  useEffect(() => {
    let mounted = true;
    const currentId = String(article?.id ?? id ?? '');
    const currentSlug = String(article?.slug ?? slug ?? '');
    const subject = article?.subject;

    const filterOthers = (list: any[]): RajasthanGkArticleItem[] => {
      const seen = new Set<string>();
      const out: RajasthanGkArticleItem[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const itemId = String(item.id ?? '');
        const itemSlug = String(item.slug ?? '');
        if ((currentId && itemId === currentId) || (currentSlug && itemSlug === currentSlug)) {
          continue;
        }
        const key = itemId || itemSlug;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item as RajasthanGkArticleItem);
      }
      return out;
    };

    // Seed immediately from cached Home store while fetching fresh same-subject topics
    if (Array.isArray(preloadedRgk) && preloadedRgk.length > 0) {
      const sameSub = subject
        ? preloadedRgk.filter((a: any) => String(a?.subject || '').toLowerCase() === String(subject).toLowerCase())
        : [];
      const combined = filterOthers([...sameSub, ...preloadedRgk]).slice(0, 6);
      if (combined.length > 0) setNextTopics(combined);
    }

    const fetchNextTopics = async () => {
      try {
        const sameSubjectPromise = subject
          ? apiClient
              .get(ENDPOINTS.RAJASTHAN_GK.LIST, { params: { subject, limit: 8, offset: 0 } })
              .then((r) => (Array.isArray(r.data) ? r.data : []))
              .catch(() => [])
          : Promise.resolve([]);

        const latestPromise = apiClient
          .get(ENDPOINTS.RAJASTHAN_GK.LIST, { params: { limit: 10, offset: 0 } })
          .then((r) => (Array.isArray(r.data) ? r.data : []))
          .catch(() => []);

        const [sameSubjectList, latestList] = await Promise.all([
          sameSubjectPromise,
          latestPromise,
        ]);

        if (!mounted) return;
        const merged = filterOthers([...sameSubjectList, ...latestList]).slice(0, 6);
        if (merged.length > 0) {
          setNextTopics(merged);
        }
      } catch {
        // Keep seeded topics
      }
    };

    fetchNextTopics();
    return () => {
      mounted = false;
    };
  }, [article?.id, article?.slug, article?.subject, id, slug, preloadedRgk]);

  const bmId = `rgk-${article?.id || slug || id || '0'}`;
  const saved = isBookmarked(bmId);

  const displayTitle = String(
    (isHindi
      ? article?.title
      : article?.english_title || article?.title) ||
      (isHindi ? 'राजस्थान GK नोट्स' : 'Rajasthan GK Notes')
  );

  const subjectLabel = getRajasthanGkSubjectLabel(article?.subject, isHindi);
  const readTime = String(article?.read_time || '5 Min Read');
  const viewsCount = Number(article?.views_count ?? 0);

  const targetExams: string[] = Array.isArray(article?.target_exams)
    ? article.target_exams.filter(Boolean)
    : [];

  const quickSummary = useMemo(() => {
    const raw = isHindi
      ? article?.summary || article?.english_summary
      : article?.english_summary || article?.summary;
    return stripHtml(raw || '');
  }, [article?.summary, article?.english_summary, isHindi]);

  const cleanBody = useMemo(() => stripHtml(article?.content || ''), [article?.content]);

  const keyFacts = useMemo(() => {
    const raw = article?.key_facts ?? article?.keyFacts;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((pt) => formatKeyExamPoint(pt, isHindi))
      .filter((pt): pt is NonNullable<typeof pt> => pt !== null);
  }, [article?.key_facts, article?.keyFacts, isHindi]);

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

  const handleSelectOption = (qIdx: number, oIdx: number) => {
    setMcqAnswers((prev) => ({ ...prev, [qIdx]: oIdx }));
    if (!quizAttemptSentRef.current) {
      quizAttemptSentRef.current = true;
      const lookup = article?.slug || slug || article?.id || id;
      if (lookup) {
        apiClient
          .post(
            ENDPOINTS.RAJASTHAN_GK.QUIZ_ATTEMPT.replace(
              ':slug',
              encodeURIComponent(String(lookup))
            )
          )
          .catch(() => {});
      }
    }
  };

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'राजस्थान GK' : 'Rajasthan GK'}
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
                subtitle: subjectLabel,
                category: 'Rajasthan GK',
                payload: article,
              })
            }
          >
            <Text style={styles.saveBtn}>{saved ? '★' : '☆'}</Text>
          </TouchableOpacity>
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Card */}
        <View style={styles.headerCard}>
          <View style={styles.metaRow}>
            <View style={styles.subjectBadge}>
              <Text style={styles.subjectBadgeText}>{subjectLabel}</Text>
            </View>
            <Text style={styles.metaText}>⏱ {readTime}</Text>
            <Text style={styles.metaText}>• 👁 {viewsCount}</Text>
          </View>

          <Text style={styles.title}>{displayTitle}</Text>

          {targetExams.length > 0 && (
            <View style={styles.examsRow}>
              {targetExams.map((ex, idx) => (
                <View key={`${ex}-${idx}`} style={styles.examChip}>
                  <Text style={styles.examChipTxt}>{ex}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Key Exam Facts */}
        {keyFacts.length > 0 && (
          <View style={styles.pointsCard}>
            <Text style={styles.pointsTitle}>
              {isHindi ? '✨ परीक्षा के मुख्य तथ्य (Key Facts)' : '✨ Key Exam Facts'}
            </Text>
            {keyFacts.map((pt, i) => (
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

        {/* Executive Summary */}
        {quickSummary ? (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>
              {isHindi ? '📌 त्वरित सारांश (Quick Study Note)' : '📌 Quick Study Summary'}
            </Text>
            <FormattedText text={quickSummary} style={styles.summaryText} />
          </View>
        ) : null}

        {loadingDetail && sections.length === 0 && !cleanBody ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="small" color={theme.colors.primaryLight} />
            <Text style={styles.loaderTxt}>
              {isHindi ? 'विस्तृत नोट्स लोड हो रहे हैं...' : 'Loading detailed notes...'}
            </Text>
          </View>
        ) : null}

        {/* Fallback Raw Body (only when structured sections are absent) */}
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

        {/* Structured Sections */}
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
                      style={[styles.tableRow, rIdx % 2 === 1 && styles.tableRowAlt]}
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
              {isHindi
                ? `अभ्यास प्रश्न (${practiceMcqs.length} Practice MCQs)`
                : `Practice MCQs (${practiceMcqs.length})`}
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
                        onPress={() => handleSelectOption(qIdx, oIdx)}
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

        {/* Read Next Topics / More Rajasthan GK Cards */}
        {nextTopics.length > 0 && (
          <View style={styles.nextTopicsSection}>
            <View style={styles.nextTopicsHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.nextTopicsTitle}>
                  {isHindi ? 'अगले टॉपिक पढ़ें' : 'Read Next Topics'}
                </Text>
                <Text style={styles.nextTopicsSub}>
                  {isHindi
                    ? 'अन्य महत्वपूर्ण राजस्थान GK नोट्स एवं प्रैक्टिस MCQs'
                    : 'More exam-oriented Rajasthan GK notes & practice MCQs'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate('RajasthanGk', {
                    subject: article?.subject || undefined,
                  })
                }
              >
                <Text style={styles.nextTopicsViewAll}>
                  {isHindi ? 'सभी देखें →' : 'View All →'}
                </Text>
              </TouchableOpacity>
            </View>

            {nextTopics.map((item) => (
              <RajasthanGkCard
                key={String(item.id ?? item.slug)}
                article={item}
                isHindi={isHindi}
                variant="full"
                onPress={() => {
                  const params = {
                    article: item,
                    slug: item.slug || String(item.id),
                  };
                  if (typeof navigation.push === 'function') {
                    navigation.push('RajasthanGkDetail', params);
                  } else {
                    navigation.navigate('RajasthanGkDetail', params);
                  }
                }}
              />
            ))}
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
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  subjectBadge: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subjectBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B51419',
  },
  metaText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    color: theme.colors.textPrimary,
    lineHeight: 27,
  },
  examsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  examChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  examChipTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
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
  loaderBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 28,
  },
  loaderTxt: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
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
  nextTopicsSection: {
    marginTop: 14,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  nextTopicsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  nextTopicsTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: theme.colors.textPrimary,
  },
  nextTopicsSub: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  nextTopicsViewAll: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.primaryLight,
  },
});

export default RajasthanGkDetailScreen;

