import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Linking,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { LazyImage } from '../components/LazyImage';
import { TestSeriesPackageCard } from '../components/Exams/TestSeriesPackageCard';
import {
  ExamTypeContentTab,
  isImagePath,
  resolveExamTypeSectionContent,
} from '../components/Exams/examHelpers';
import { PaperDownloadCard } from '../components/PYP/PaperDownloadCard';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { useLanguageStore } from '../store/useLanguageStore';
import { stripHtml } from '../utils/html';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

const HUB_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'test_series', label: 'Test Series' },
  { key: 'pyp', label: 'Previous Papers' },
  { key: 'syllabus', label: 'Syllabus' },
  { key: 'pattern', label: 'Exam Pattern' },
  { key: 'eligibility', label: 'Eligibility' },
  { key: 'dates', label: 'Important Dates' },
  { key: 'prep', label: 'Preparation' },
  { key: 'faqs', label: 'FAQs' },
] as const;

type HubTabKey = (typeof HUB_TABS)[number]['key'];

/**
 * Mirrors website /category/[slug]/[typeSlug]/page.tsx
 * 100% live data from /exam-types/:code, /exam-categories/:slug, /test-series, and /previous-papers,
 * with website-matched structured section views when optional rich-HTML fields are null in DB.
 */
export const ExamTypeDetailScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { categorySlug = 'rpsc', categoryId, typeSlug, examTypeId, title = 'Exam Hub' } =
    route.params || {};
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [activeTab, setActiveTab] = useState<HubTabKey>('overview');
  const [examType, setExamType] = useState<any>(null);
  const [categoryInfo, setCategoryInfo] = useState<any>(null);
  const [seriesList, setSeriesList] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchHub = useCallback(async () => {
    setError(null);
    try {
      const lookup = typeSlug || examTypeId;
      const typeRes = await apiClient.get(
        ENDPOINTS.EXAMS.TYPE_DETAIL.replace(':code', String(lookup))
      );
      const et = typeRes.data;
      setExamType(et);

      const catId = et?.exam_category_id || categoryId;
      const etId = et?.id || examTypeId;
      const resolvedSlug = et?.category_slug || categorySlug;

      const [catRes, tsRes, pypRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.CATEGORY_DETAIL.replace(':slug', String(resolvedSlug))),
        apiClient.get(ENDPOINTS.TEST_SERIES.LIST, {
          params: {
            ...(catId ? { category_id: catId } : { category_slug: resolvedSlug }),
            ...(etId ? { exam_type_id: etId } : {}),
          },
        }),
        apiClient.get(ENDPOINTS.PREVIOUS_PAPERS.LIST, {
          params: etId ? { exam_type_id: etId } : { category_slug: resolvedSlug },
        }),
      ]);

      let catBadge: string | null = null;
      if (catRes.status === 'fulfilled' && catRes.value.data) {
        setCategoryInfo(catRes.value.data);
        if (isImagePath(catRes.value.data.badge)) {
          catBadge = catRes.value.data.badge;
        }
      }

      if (tsRes.status === 'fulfilled' && Array.isArray(tsRes.value.data)) {
        setSeriesList(
          tsRes.value.data.map((s: any) => ({
            ...s,
            badge: isImagePath(s.badge) ? s.badge : catBadge || s.badge,
          }))
        );
      }
      if (pypRes.status === 'fulfilled' && Array.isArray(pypRes.value.data)) {
        setPapers(pypRes.value.data);
      }
    } catch {
      setError('Unable to load exam hub details from server.');
    } finally {
      setLoading(false);
    }
  }, [typeSlug, examTypeId, categoryId, categorySlug]);

  useEffect(() => {
    fetchHub();
  }, [fetchHub]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchHub();
    setRefreshing(false);
  };

  const examName = examType?.name || title;
  const conductingBody =
    categoryInfo?.name || examType?.category_name || categorySlug.toUpperCase();

  const renderSectionTab = (tab: ExamTypeContentTab, heading: string, apiHtml?: string | null) => {
    const resolved = resolveExamTypeSectionContent(tab, examName, apiHtml);

    if (resolved.source === 'api') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{heading}</Text>
          <Text style={styles.richText}>{resolved.apiText}</Text>
        </View>
      );
    }

    if (tab === 'syllabus') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{examName} Syllabus</Text>
          <Text style={styles.sectionSubtitle}>Official syllabus and topic-wise breakdown</Text>
          <Text style={styles.richText}>{resolved.syllabusIntro}</Text>

          {resolved.syllabusPapers.map((paper, idx) => (
            <View key={idx} style={styles.innerBox}>
              <Text style={styles.innerBoxTitle}>{paper.title}</Text>
              {paper.bullets.map((b, bIdx) => (
                <View key={bIdx} style={styles.bulletRow}>
                  <Text style={styles.bulletDot}>•</Text>
                  <Text style={styles.bulletText}>{b}</Text>
                </View>
              ))}
              {paper.description ? (
                <Text style={styles.innerBoxDesc}>{paper.description}</Text>
              ) : null}
            </View>
          ))}
        </View>
      );
    }

    if (tab === 'pattern') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{examName} Exam Pattern</Text>
          <Text style={styles.sectionSubtitle}>Paper distribution, total marks & negative marking</Text>
          <Text style={styles.richText}>{resolved.patternIntro}</Text>

          <View style={styles.tableBox}>
            <View style={[styles.tableRow, styles.tableHeader]}>
              <Text style={[styles.tableCellPaper, styles.tableHeaderText]}>Paper</Text>
              <Text style={[styles.tableCell, styles.tableHeaderText]}>Qs</Text>
              <Text style={[styles.tableCell, styles.tableHeaderText]}>Marks</Text>
              <Text style={[styles.tableCell, styles.tableHeaderText]}>Time</Text>
            </View>
            {resolved.patternRows.map((row, idx) => (
              <View key={idx} style={styles.tableRow}>
                <Text style={[styles.tableCellPaper, styles.tablePaperName]}>{row.paper}</Text>
                <Text style={styles.tableCell}>{row.questions}</Text>
                <Text style={[styles.tableCell, styles.tableMarks]}>{row.marks}</Text>
                <Text style={styles.tableCell}>{row.duration}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    }

    if (tab === 'eligibility') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Eligibility Criteria for {examName}</Text>
          <Text style={styles.sectionSubtitle}>Educational qualifications, age limit & relaxations</Text>
          {resolved.eligibilityBlocks.map((blk, idx) => (
            <View key={idx} style={styles.innerBox}>
              <Text style={styles.innerBoxTitle}>{blk.title}</Text>
              <Text style={styles.innerBoxDesc}>{blk.body}</Text>
            </View>
          ))}
        </View>
      );
    }

    if (tab === 'dates') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{examName} Important Dates</Text>
          <Text style={styles.sectionSubtitle}>Official schedule of notifications, applications & exams</Text>
          {resolved.importantDates.map((item, idx) => (
            <View key={idx} style={styles.dateRow}>
              <View style={styles.dateLeft}>
                <View style={[styles.dateDot, { backgroundColor: item.dotColor }]} />
                <Text style={styles.dateLabel}>{item.label}</Text>
              </View>
              <View style={styles.datePill}>
                <Text style={styles.datePillTxt}>{item.date}</Text>
              </View>
            </View>
          ))}
        </View>
      );
    }

    if (tab === 'prep') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Preparation Strategy for {examName}</Text>
          <Text style={styles.sectionSubtitle}>Step-by-step guidance from toppers & educators</Text>
          {resolved.prepTips.map((tip, idx) => (
            <View key={idx} style={styles.innerBox}>
              <Text style={styles.innerBoxTitle}>{tip.title}</Text>
              <Text style={styles.innerBoxDesc}>{tip.desc}</Text>
            </View>
          ))}
        </View>
      );
    }

    return (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Frequently Asked Questions ({examName})</Text>
        <Text style={styles.sectionSubtitle}>Common queries regarding exam rules & pattern</Text>
        {resolved.faqs.map((faq, idx) => (
          <View key={idx} style={styles.innerBox}>
            <Text style={styles.innerBoxTitle}>{faq.question}</Text>
            <Text style={styles.innerBoxDesc}>{faq.answer}</Text>
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Header title={examName} showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message="Loading exam details..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchHub} />
      ) : (
        <>
          {/* Sticky 9-section horizontal subnav matching website */}
          <View style={styles.tabsWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsScroll}
            >
              {HUB_TABS.map((t) => {
                const active = activeTab === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    onPress={() => setActiveTab(t.key)}
                    style={[styles.tabPill, active && styles.tabPillActive]}
                  >
                    <Text style={[styles.tabTxt, active && styles.tabTxtActive]}>{t.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.colors.primaryLight]}
              />
            }
          >
            {/* Hero Summary */}
            <View style={styles.hero}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {examType?.icon ? (
                  <View style={styles.heroIconWrap}>
                    <LazyImage
                      source={examType.icon}
                      style={{ width: 40, height: 40, backgroundColor: '#FFFFFF' }}
                      resizeMode="contain"
                      borderRadius={8}
                    />
                  </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle}>{examName}</Text>
                  {examType?.subtitle ? <Text style={styles.heroSub}>{examType.subtitle}</Text> : null}
                </View>
              </View>
              <View style={styles.heroStats}>
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>{examType?.exams_count ?? seriesList.length}</Text>
                  <Text style={styles.heroStatLbl}>Tests</Text>
                </View>
                <View style={styles.heroStatDiv} />
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>{examType?.papers_count ?? papers.length}</Text>
                  <Text style={styles.heroStatLbl}>PYQ Papers</Text>
                </View>
              </View>
            </View>

            {activeTab === 'overview' && (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>About {examName}</Text>
                  <Text style={styles.richText}>
                    {stripHtml(examType?.overview_content) ||
                      examType?.description ||
                      `${examName} is conducted by ${conductingBody} for state government recruitment. Practice full-length mock tests, subject-wise tests, and solved previous year papers on propira.`}
                  </Text>

                  <View style={styles.highlightsGrid}>
                    <View style={styles.highlightTile}>
                      <Text style={styles.highlightLbl}>Conducting Body</Text>
                      <Text style={styles.highlightVal} numberOfLines={1}>{conductingBody}</Text>
                    </View>
                    <View style={styles.highlightTile}>
                      <Text style={styles.highlightLbl}>Language</Text>
                      <Text style={styles.highlightVal}>Hindi & English</Text>
                    </View>
                    <View style={styles.highlightTile}>
                      <Text style={styles.highlightLbl}>Exam Mode</Text>
                      <Text style={styles.highlightVal}>Offline / CBT</Text>
                    </View>
                    <View style={styles.highlightTile}>
                      <Text style={styles.highlightLbl}>Job Location</Text>
                      <Text style={styles.highlightVal}>Rajasthan State</Text>
                    </View>
                  </View>

                  {categoryInfo?.official_website_url ? (
                    <TouchableOpacity
                      style={styles.portalBtn}
                      onPress={() => Linking.openURL(categoryInfo.official_website_url)}
                    >
                      <Text style={styles.portalBtnTxt}>Visit Official Portal →</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <View style={styles.quickJumpRow}>
                  <TouchableOpacity
                    style={styles.quickJumpCard}
                    onPress={() => setActiveTab('syllabus')}
                  >
                    <Text style={styles.quickJumpTitle}>Syllabus</Text>
                    <Text style={styles.quickJumpSub}>Topic Breakdown →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.quickJumpCard}
                    onPress={() => setActiveTab('pattern')}
                  >
                    <Text style={styles.quickJumpTitle}>Exam Pattern</Text>
                    <Text style={styles.quickJumpSub}>Marking Scheme →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.quickJumpCard, styles.quickJumpCardAccent]}
                    onPress={() => setActiveTab('test_series')}
                  >
                    <Text style={[styles.quickJumpTitle, { color: '#FFFFFF' }]}>Test Series</Text>
                    <Text style={[styles.quickJumpSub, { color: '#FEE2E2' }]}>Start Practice →</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {activeTab === 'test_series' &&
              (seriesList.length === 0 ? (
                <EmptyView
                  title="No Test Series Yet"
                  subtitle="Browse all test series in this category."
                  actionLabel="Open Category Catalog"
                  onAction={() =>
                    navigation.navigate('TestSeriesCatalog', { category: categorySlug })
                  }
                />
              ) : (
                seriesList.map((s) => (
                  <TestSeriesPackageCard
                    key={String(s.id)}
                    item={s}
                    isHindi={isHindi}
                    variant="full"
                    onPress={() =>
                      navigation.navigate('ExamDetail', {
                        examId: s.category_id || s.id,
                        categoryId: s.category_id || examType?.exam_category_id || categoryId,
                        categorySlug: s.category_slug || categorySlug,
                        examTypeId: s.exam_type_id || examType?.id,
                        seriesId: s.id,
                        title: isHindi && s.title_hi ? s.title_hi : s.title,
                        badge: isImagePath(s.badge) ? s.badge : undefined,
                      })
                    }
                  />
                ))
              ))}

            {activeTab === 'pyp' &&
              (papers.length === 0 ? (
                <EmptyView
                  title="No Previous Papers Yet"
                  subtitle="Explore all previous year papers in the library."
                  actionLabel="All Previous Papers"
                  onAction={() => navigation.navigate('PreviousPapers', { categorySlug })}
                />
              ) : (
                papers.map((p) => (
                  <PaperDownloadCard
                    key={String(p.id)}
                    paper={{
                      id: p.id,
                      category: p.category_name || categorySlug.toUpperCase(),
                      year: p.year,
                      title: p.title,
                      subject: p.subject,
                      questions_count: p.total_questions || 0,
                      file_size_mb: 0,
                      pdf_size: p.pdf_size,
                      pdf_url: p.pdf_url,
                      solution_pdf_url: p.solution_pdf_url,
                    }}
                  />
                ))
              ))}

            {activeTab === 'syllabus' &&
              renderSectionTab('syllabus', `${examName} Syllabus`, examType?.syllabus_content)}
            {activeTab === 'pattern' &&
              renderSectionTab('pattern', `${examName} Exam Pattern`, examType?.exam_pattern_content)}
            {activeTab === 'eligibility' &&
              renderSectionTab('eligibility', 'Eligibility Criteria', examType?.eligibility_content)}
            {activeTab === 'dates' &&
              renderSectionTab('dates', 'Important Dates', examType?.dates_content)}
            {activeTab === 'prep' &&
              renderSectionTab('prep', 'Preparation Strategy', examType?.preparation_content)}
            {activeTab === 'faqs' &&
              renderSectionTab('faqs', 'Frequently Asked Questions', examType?.faq_content)}
          </ScrollView>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  tabsWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 10,
  },
  tabsScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
  },
  tabPillActive: {
    backgroundColor: theme.colors.primaryLight,
  },
  tabTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  tabTxtActive: {
    color: '#FFFFFF',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  hero: {
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  heroIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  heroSub: {
    color: '#FECACA',
    fontSize: 12.5,
    marginTop: 4,
  },
  heroStats: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 12,
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  heroStatVal: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  heroStatLbl: {
    color: '#CBD5E1',
    fontSize: 11,
  },
  heroStatDiv: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: theme.colors.primary,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginBottom: 10,
  },
  richText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 21,
  },
  innerBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
  },
  innerBoxTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 5,
  },
  innerBoxDesc: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 19,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 3,
  },
  bulletDot: {
    fontSize: 13,
    color: '#D7191F',
    fontWeight: '800',
    lineHeight: 19,
  },
  bulletText: {
    flex: 1,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 19,
  },
  tableBox: {
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  tableHeader: {
    backgroundColor: '#F7F7F8',
    borderTopWidth: 0,
  },
  tableHeaderText: {
    fontWeight: '800',
    color: '#334155',
    fontSize: 11.5,
  },
  tableCellPaper: {
    flex: 2,
    fontSize: 12,
    color: '#0F172A',
    paddingRight: 6,
  },
  tablePaperName: {
    fontWeight: '700',
  },
  tableCell: {
    flex: 1,
    fontSize: 11.5,
    color: '#475569',
    textAlign: 'center',
  },
  tableMarks: {
    fontWeight: '800',
    color: '#D7191F',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#F7F7F8',
    borderRadius: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
  },
  dateLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  dateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dateLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  datePill: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  datePillTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D7191F',
  },
  highlightsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  highlightTile: {
    width: '48.5%',
    backgroundColor: '#F7F7F8',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  highlightLbl: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '600',
  },
  highlightVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  portalBtn: {
    marginTop: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  portalBtnTxt: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  quickJumpRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  quickJumpCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickJumpCardAccent: {
    backgroundColor: '#D7191F',
    borderColor: '#D7191F',
  },
  quickJumpTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  quickJumpSub: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#D7191F',
    marginTop: 4,
  },
});

export default ExamTypeDetailScreen;
