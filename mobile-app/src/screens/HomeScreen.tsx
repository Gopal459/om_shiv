import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  StatusBar,
  InteractionManager,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import { HeroBanner } from '../components/Home/HeroBanner';
import { PopularExams } from '../components/Home/PopularExams';
import { HomeExploreAndBrandFooter } from '../components/Home/HomeExploreAndBrandFooter';
import { TestSeriesPackageCard } from '../components/Exams/TestSeriesPackageCard';
import { DailyTopicQuizCard } from '../components/DailyQuiz/DailyTopicQuizCard';
import { ArticleCard } from '../components/CurrentAffairs/ArticleCard';
import { filterArticlesByCategory } from '../components/CurrentAffairs/affairsHelpers';
import {
  RajasthanGkCard,
  RAJASTHAN_GK_SUBJECTS,
} from '../components/RajasthanGk/RajasthanGkCard';
import { LogoBrand } from '../components/LogoBrand';
import { LazyImage } from '../components/LazyImage';
import {
  MenuIcon,
  TestSeriesActionIcon,
  PrevPapersActionIcon,
  DailyQuizActionIcon,
  CurrentAffairsActionIcon,
} from '../components/Icons';
import { NavigationDrawer } from '../components/NavigationDrawer';
import { ErrorView } from '../components/DataState';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { useHomeStore } from '../store/useHomeStore';

interface HomeScreenProps {
  navigation: any;
}

const CA_TABS = [
  { id: 'all', label: 'All', labelHi: 'सभी' },
  { id: 'rajasthan', label: 'Rajasthan', labelHi: 'राजस्थान' },
  { id: 'national', label: 'National', labelHi: 'राष्ट्रीय' },
  { id: 'economy', label: 'Economy', labelHi: 'अर्थव्यवस्था' },
  { id: 'science-tech', label: 'Science', labelHi: 'विज्ञान' },
  { id: 'international', label: 'World', labelHi: 'अंतर्राष्ट्रीय' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();
  const { lang, setLang, hydrateLang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const {
    categories,
    latestSeries,
    dailyQuizzes,
    caArticles,
    rajasthanGkArticles,
    randomFact,
    testimonials,
    loading,
    hasLoadedOnce,
    lastFetchedAt,
    error,
    hydrateHomeCache,
    fetchHomeData,
    shuffleRandomFact,
  } = useHomeStore();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [caFilter, setCaFilter] = useState('all');
  const [rgkFilter, setRgkFilter] = useState('all');
  const [belowFoldReady, setBelowFoldReady] = useState(hasLoadedOnce);

  useEffect(() => {
    hydrateLang();
  }, [hydrateLang]);

  useEffect(() => {
    const missingCoreData =
      categories.length === 0 ||
      latestSeries.length === 0 ||
      dailyQuizzes.length === 0 ||
      caArticles.length === 0;

    if (!hasLoadedOnce) {
      hydrateHomeCache().then(() => {
        fetchHomeData();
      });
    } else if (missingCoreData && (!lastFetchedAt || Date.now() - lastFetchedAt > 15000)) {
      fetchHomeData({ silent: true });
    }
  }, [
    hasLoadedOnce,
    lastFetchedAt,
    categories.length,
    latestSeries.length,
    dailyQuizzes.length,
    caArticles.length,
    hydrateHomeCache,
    fetchHomeData,
  ]);

  useEffect(() => {
    if (belowFoldReady) return;
    let mounted = true;
    const task = InteractionManager.runAfterInteractions(() => {
      if (mounted) setBelowFoldReady(true);
    });
    return () => {
      mounted = false;
      task?.cancel?.();
    };
  }, [belowFoldReady]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchHomeData({ force: true });
    setRefreshing(false);
  };

  const shuffleFact = () => {
    shuffleRandomFact();
  };

  const filteredCa = filterArticlesByCategory(caArticles, caFilter);
  const filteredRgk =
    rgkFilter === 'all'
      ? rajasthanGkArticles
      : rajasthanGkArticles.filter(
        (item: any) => String(item?.subject || '').toLowerCase() === rgkFilter
      );

  const featureStrip = [
    {
      id: 'ts',
      title: isHindi ? 'टेस्ट सीरीज़' : 'Test Series',
      sub: isHindi ? 'अध्याय व संपूर्ण टेस्ट' : 'Chapter & Full Tests',
      bg: '#FEF2F2',
      border: '#FEE2E2',
      iconBg: '#D7191F',
      icon: <TestSeriesActionIcon size={17} color="#FFFFFF" />,
      route: 'TestSeriesCatalog',
    },
    {
      id: 'pyp',
      title: isHindi ? 'पिछले प्रश्न पत्र' : 'Previous Papers',
      sub: isHindi ? 'हल सहित प्रश्न पत्र' : 'Solved Papers',
      bg: '#FFF1F2',
      border: '#FFE4E6',
      iconBg: '#E11D48',
      icon: <PrevPapersActionIcon size={17} color="#FFFFFF" />,
      route: 'PreviousPapers',
    },
    {
      id: 'dq',
      title: isHindi ? 'डेली क्विज़' : 'Daily Quiz',
      sub: isHindi ? 'विषयवार अभ्यास' : 'Topic-wise Practice',
      bg: '#ECFDF5',
      border: '#D1FAE5',
      iconBg: '#059669',
      icon: <DailyQuizActionIcon size={17} color="#FFFFFF" />,
      route: 'QuizTab',
    },
    {
      id: 'ca',
      title: isHindi ? 'करंट अफेयर्स' : 'Current Affairs',
      sub: isHindi ? 'दैनिक अपडेट' : 'Daily Updates',
      bg: '#FAF5FF',
      border: '#F3E8FF',
      iconBg: '#9333EA',
      icon: <CurrentAffairsActionIcon size={17} color="#FFFFFF" />,
      route: 'CurrentAffairsTab',
    },
    {
      id: 'res',
      title: isHindi ? 'विश्लेषण' : 'Analysis',
      sub: isHindi ? 'विस्तृत रिपोर्ट' : 'Detailed Reports',
      bg: '#FFFBEB',
      border: '#FEF3C7',
      iconBg: '#F59E0B',
      icon: <Text style={styles.stripEmoji}>📊</Text>,
      route: 'Dashboard',
    },
    {
      id: 'bi',
      title: isHindi ? 'द्विभाषी' : 'Bilingual',
      sub: isHindi ? 'हिन्दी व अंग्रेजी' : 'Hindi & English',
      bg: '#F0F9FF',
      border: '#E0F2FE',
      iconBg: '#0284C7',
      icon: <Text style={styles.stripEmoji}>🌐</Text>,
      route: null,
    },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Website-Matched Top Navbar */}
      <View style={[styles.headerWrapper, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.menuBtn}
              onPress={() => setDrawerOpen(true)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MenuIcon size={22} color="#0F172A" />
            </TouchableOpacity>
            <LogoBrand size="sm" logoWidth={128} logoHeight={34} />
          </View>

          <View style={styles.headerRight}>
            <View style={styles.langSwitch}>
              <TouchableOpacity
                onPress={() => setLang('en')}
                style={[styles.langBtn, !isHindi && styles.langBtnActive]}
              >
                <Text style={[styles.langTxt, !isHindi && styles.langTxtActive]}>EN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLang('hi')}
                style={[styles.langBtn, isHindi && styles.langBtnActive]}
              >
                <Text style={[styles.langTxt, isHindi && styles.langTxtActive]}>हिं</Text>
              </TouchableOpacity>
            </View>

            {isAuthenticated ? (
              <TouchableOpacity
                style={styles.userPill}
                onPress={() => navigation.navigate('ProfileTab')}
              >
                <Text style={styles.userPillTxt}>
                  {(user?.full_name || 'U').slice(0, 2).toUpperCase()}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.authBtns}>
                <TouchableOpacity
                  style={styles.loginBtn}
                  onPress={() => navigation.navigate('Login')}
                >
                  <Text style={styles.loginBtnTxt}>Login</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.signupBtn}
                  onPress={() => navigation.navigate('Register')}
                >
                  <Text style={styles.signupBtnTxt}>Sign Up</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primaryLight]}
          />
        }
      >
        {/* 1. Website Hero Section */}
        <HeroBanner
          isHindi={isHindi}
          onPress={() => navigation.navigate('TestSeriesCatalog')}
          onExploreExams={() => navigation.navigate('TestsTab')}
        />

        {error && !hasLoadedOnce ? (
          <ErrorView message={error} onRetry={() => fetchHomeData({ force: true })} />
        ) : (
          <>
            {/* 2. Popular Exam Categories Carousel (Preloaded on Splash + Skeleton Lazy-Load) */}
            <PopularExams
              items={categories}
              loading={loading}
              isHindi={isHindi}
              onSelectExam={(exam) =>
                navigation.navigate('ExamCategoryDetail', {
                  categoryId: exam.id,
                  categorySlug: exam.slug || exam.code.toLowerCase(),
                  title: exam.code,
                  subtitle: exam.name,
                })
              }
              onViewAll={() => navigation.navigate('TestsTab')}
            />

            {/* 3. Website 6 Colorful Feature Strip Cards */}
            <View style={styles.stripGrid}>
              {featureStrip.map((f) => (
                <TouchableOpacity
                  key={f.id}
                  activeOpacity={0.82}
                  onPress={() => {
                    if (f.route) navigation.navigate(f.route);
                    else setLang(isHindi ? 'en' : 'hi');
                  }}
                  style={[styles.stripCard, { backgroundColor: f.bg, borderColor: f.border }]}
                >
                  <View style={[styles.stripIcon, { backgroundColor: f.iconBg }]}>{f.icon}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stripTitle} numberOfLines={1}>
                      {f.title}
                    </Text>
                    <Text style={styles.stripSub} numberOfLines={1}>
                      {f.sub}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            {belowFoldReady && (
              <>
                {/* 4. Latest Test Series Carousel with Lazy-Loaded Card Images */}
                {latestSeries.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <View style={styles.sectionHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sectionTitle}>
                          {isHindi ? 'नवीनतम टेस्ट सीरीज़' : 'Latest Test Series'}
                        </Text>
                        <Text style={styles.sectionSub}>
                          {isHindi
                            ? 'नवीनतम परीक्षा पैटर्न पर आधारित मॉक टेस्ट'
                            : 'Mock tests designed on the latest exam pattern'}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => navigation.navigate('TestSeriesCatalog')}>
                        <Text style={styles.viewAllText}>
                          {isHindi ? 'सभी देखें →' : 'View All →'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <FlatList
                      horizontal
                      data={latestSeries}
                      keyExtractor={(s, idx) => String(s?.id ?? idx)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hCarousel}
                      initialNumToRender={3}
                      maxToRenderPerBatch={3}
                      windowSize={5}
                      renderItem={({ item: s }) => (
                        <TestSeriesPackageCard
                          item={s}
                          isHindi={isHindi}
                          variant="carousel"
                          onPress={() =>
                            navigation.navigate('ExamDetail', {
                              examId: s.category_id || s.id,
                              categorySlug: s.category_slug || 'rpsc',
                              examTypeId: s.exam_type_id,
                              seriesId: s.id,
                              title: isHindi && s.title_hi ? s.title_hi : s.title,
                            })
                          }
                        />
                      )}
                    />
                  </View>
                )}

                {/* 5. Latest Daily Topic Quizzes Carousel (matching web DailyQuizzesSection) */}
                {dailyQuizzes.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <View style={styles.sectionHeader}>
                      <View style={{ flex: 1 }}>
                        <View style={styles.amberPill}>
                          <Text style={styles.amberPillTxt}>
                            ⚡ {isHindi ? 'दैनिक क्विज़' : 'Daily Quizzes'}
                          </Text>
                        </View>
                        <Text style={styles.sectionTitle}>
                          {isHindi ? 'नवीनतम विषयवार क्विज़' : 'Latest Daily Topic Quizzes'}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => navigation.navigate('QuizTab')}>
                        <Text style={styles.viewAllText}>
                          {isHindi ? 'सभी क्विज़ →' : 'View All →'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <FlatList
                      horizontal
                      data={dailyQuizzes}
                      keyExtractor={(q, idx) => String(q?.id ?? idx)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hCarousel}
                      initialNumToRender={3}
                      maxToRenderPerBatch={3}
                      windowSize={5}
                      renderItem={({ item: q }) => (
                        <DailyTopicQuizCard
                          quiz={q}
                          isHindi={isHindi}
                          variant="carousel"
                          onStart={() => {
                            const examParams = {
                              examId: q.exam_id ?? q.id,
                              title: isHindi && q.hindi_title ? q.hindi_title : q.title,
                              totalQuestions: q.questions_count,
                              durationMinutes: q.duration_minutes,
                            };
                            if (!isAuthenticated) {
                              navigation.navigate('Login', {
                                redirectMessage: isHindi
                                  ? 'परीक्षा शुरू करने के लिए कृपया लॉगिन करें।'
                                  : 'Please sign in to attempt this exam and save your scorecard.',
                                nextRoute: { name: 'WaitingRoom', params: examParams },
                              });
                              return;
                            }
                            navigation.navigate('WaitingRoom', examParams);
                          }}
                        />
                      )}
                    />
                  </View>
                )}

                {/* 6. Current Affairs Carousel (matching web CurrentAffairsSection) */}
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sectionTitle}>
                        {isHindi ? 'करंट अफेयर्स' : 'Current Affairs'}
                      </Text>
                      <Text style={styles.sectionSub}>
                        {isHindi
                          ? 'राजस्थान व राष्ट्रीय समाचार परीक्षा दृष्टिकोण से'
                          : 'Exam-focused Rajasthan & National daily updates'}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => navigation.navigate('CurrentAffairsTab')}>
                      <Text style={styles.viewAllText}>
                        {isHindi ? 'सभी पढ़ें →' : 'View All →'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.caTabsRow}
                  >
                    {CA_TABS.map((tab) => {
                      const active = caFilter === tab.id;
                      return (
                        <TouchableOpacity
                          key={tab.id}
                          onPress={() => setCaFilter(tab.id)}
                          style={[styles.caTab, active && styles.caTabActive]}
                        >
                          <Text style={[styles.caTabTxt, active && styles.caTabTxtActive]}>
                            {isHindi ? tab.labelHi : tab.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {filteredCa.length > 0 ? (
                    <FlatList
                      horizontal
                      data={filteredCa.slice(0, 8)}
                      keyExtractor={(art, idx) => String(art?.id ?? art?.slug ?? idx)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hCarousel}
                      initialNumToRender={3}
                      maxToRenderPerBatch={3}
                      windowSize={5}
                      renderItem={({ item: art, index }) => (
                        <ArticleCard
                          article={art}
                          index={index}
                          isHindi={isHindi}
                          variant="carousel"
                          onPress={() => {
                            if (!art) return;
                            navigation.navigate('CurrentAffairsDetail', {
                              article: art,
                              slug: art.slug || String(art.id || ''),
                            });
                          }}
                        />
                      )}
                    />
                  ) : (
                    <View style={styles.caEmpty}>
                      <Text style={styles.caEmptyTxt}>
                        {loading
                          ? isHindi
                            ? 'करंट अफेयर्स लोड हो रहे हैं...'
                            : 'Loading current affairs updates...'
                          : isHindi
                            ? 'इस श्रेणी में अभी कोई करंट अफेयर्स प्रकाशित नहीं हुआ है।'
                            : 'No current affairs articles published in this category yet.'}
                      </Text>
                      <TouchableOpacity onPress={() => navigation.navigate('MonthlyPdfs')}>
                        <Text style={styles.caPdfLink}>Browse Monthly CA PDFs →</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {randomFact && (
                    <View style={styles.factCard}>
                      <View style={styles.factHeader}>
                        <Text style={styles.factBadge}>
                          {String(randomFact.exam_tag || 'EXAM FACT & SOLUTION')}
                        </Text>
                        <TouchableOpacity onPress={shuffleFact}>
                          <Text style={styles.factShuffle}>Next ↻</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.factQ}>
                        {String(
                          (isHindi
                            ? randomFact.question_hi || randomFact.question
                            : randomFact.question_en || randomFact.question) || ''
                        )}
                      </Text>
                      {randomFact.correct_answer_en || randomFact.solution || randomFact.solution_hi ? (
                        <Text style={styles.factA}>
                          {String(
                            (isHindi
                              ? randomFact.solution_hi ||
                              randomFact.correct_answer_hi ||
                              randomFact.solution
                              : randomFact.solution_en ||
                              randomFact.correct_answer_en ||
                              randomFact.solution) || ''
                          )}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>

                {/* 6.5. Rajasthan GK Topic-Wise Notes & MCQs Carousel */}
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.amberPill}>
                        <Text style={styles.amberPillTxt}>
                          ✨ {isHindi ? 'टॉपिक-वाइज राजस्थान GK' : 'Topic-Wise Rajasthan GK'}
                        </Text>
                      </View>
                      <Text style={styles.sectionTitle}>
                        {isHindi ? 'राजस्थान GK नोट्स एवं MCQs' : 'Rajasthan GK Notes & MCQs'}
                      </Text>
                      <Text style={styles.sectionSub}>
                        {isHindi
                          ? 'इतिहास, भूगोल, कला-संस्कृति, राजव्यवस्था और अर्थव्यवस्था'
                          : 'History, Geography, Art & Culture, Polity & Economy'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        navigation.navigate('RajasthanGk', {
                          subject: rgkFilter !== 'all' ? rgkFilter : undefined,
                        })
                      }
                    >
                      <Text style={styles.viewAllText}>
                        {isHindi ? 'सभी पढ़ें →' : 'View All →'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.caTabsRow}
                  >
                    {RAJASTHAN_GK_SUBJECTS.map((sub) => {
                      const active = rgkFilter === sub.id;
                      return (
                        <TouchableOpacity
                          key={sub.id}
                          onPress={() => setRgkFilter(sub.id)}
                          style={[styles.caTab, active && styles.caTabActive]}
                        >
                          <Text style={[styles.caTabTxt, active && styles.caTabTxtActive]}>
                            {isHindi ? sub.hi : sub.en}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {filteredRgk.length > 0 ? (
                    <FlatList
                      horizontal
                      data={filteredRgk.slice(0, 8)}
                      keyExtractor={(art, idx) => String(art?.id ?? art?.slug ?? idx)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hCarousel}
                      initialNumToRender={3}
                      maxToRenderPerBatch={3}
                      windowSize={5}
                      renderItem={({ item: art }) => (
                        <RajasthanGkCard
                          article={art}
                          isHindi={isHindi}
                          variant="carousel"
                          onPress={() => {
                            if (!art) return;
                            navigation.navigate('RajasthanGkDetail', {
                              article: art,
                              slug: art.slug || String(art.id || ''),
                            });
                          }}
                        />
                      )}
                    />
                  ) : (
                    <View style={styles.caEmpty}>
                      <Text style={styles.caEmptyTxt}>
                        {loading
                          ? isHindi
                            ? 'राजस्थान GK नोट्स लोड हो रहे हैं...'
                            : 'Loading Rajasthan GK notes...'
                          : isHindi
                            ? 'इस विषय के सभी टॉपिक देखने के लिए नीचे क्लिक करें।'
                            : 'Tap below to browse all Rajasthan GK topics.'}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          navigation.navigate('RajasthanGk', {
                            subject: rgkFilter !== 'all' ? rgkFilter : undefined,
                          })
                        }
                      >
                        <Text style={styles.caPdfLink}>
                          {isHindi ? 'सभी राजस्थान GK नोट्स देखें →' : 'Explore All Rajasthan GK →'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {/* 7. Student Testimonials Carousel with Lazy-Loaded Student Avatar Photos */}
                {testimonials.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <View style={styles.sectionHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sectionTitle}>
                          {isHindi ? 'छात्रों की सफलता की कहानियां' : 'What Our Students Say'}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => navigation.navigate('Testimonials')}>
                        <Text style={styles.viewAllText}>
                          {isHindi ? 'सभी देखें →' : 'View All →'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <FlatList
                      horizontal
                      data={testimonials}
                      keyExtractor={(t, idx) => String(t?.id ?? idx)}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hCarousel}
                      initialNumToRender={3}
                      maxToRenderPerBatch={3}
                      windowSize={5}
                      renderItem={({ item: t }) => (
                        <View style={styles.testiCard}>
                          <View style={styles.testiTop}>
                            <LazyImage
                              source={t.avatar}
                              style={styles.testiAvatarImg}
                              borderRadius={20}
                              resizeMode="cover"
                              fallbackNode={
                                <View style={styles.testiAvatar}>
                                  <Text style={styles.testiAvatarTxt}>
                                    {String(t.name || 'S').slice(0, 2).toUpperCase()}
                                  </Text>
                                </View>
                              }
                            />
                            <View style={{ flex: 1, marginLeft: 10 }}>
                              <Text style={styles.testiName} numberOfLines={1}>
                                {isHindi && t.name_hi ? t.name_hi : t.name}
                              </Text>
                              <Text style={styles.testiRole} numberOfLines={1}>
                                {isHindi && t.role_hi ? t.role_hi : t.role}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.testiStars}>{'★'.repeat(t.rating || 5)}</Text>
                          <Text style={styles.testiQuote} numberOfLines={3}>
                            "{isHindi && t.review_hi ? t.review_hi : t.review}"
                          </Text>
                        </View>
                      )}
                    />
                  </View>
                )}

                {/* 8. Redesigned Explore More Cards + Animated Oversized propira Brand Footer */}
                <HomeExploreAndBrandFooter
                  isHindi={isHindi}
                  onNavigate={(route) => navigation.navigate(route)}
                />
              </>
            )}
          </>
        )}
      </ScrollView>

      <NavigationDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navigation={navigation}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  headerWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  header: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  menuBtn: { padding: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    padding: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  langBtn: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 14 },
  langBtnActive: { backgroundColor: '#FFFFFF' },
  langTxt: { fontSize: 10.5, fontWeight: '700', color: '#64748B' },
  langTxtActive: { color: '#D7191F' },
  authBtns: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  loginBtn: {
    borderWidth: 1.2,
    borderColor: '#D7191F',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 16,
  },
  loginBtnTxt: { fontSize: 11, fontWeight: '700', color: '#D7191F' },
  signupBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  signupBtnTxt: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  userPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPillTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  scrollContent: { paddingBottom: 0 },
  stripGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 18,
  },
  stripCard: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 9,
    gap: 9,
  },
  stripIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  stripEmoji: { fontSize: 15 },
  stripTitle: { fontSize: 12.5, fontWeight: '800', color: '#0F172A' },
  stripSub: { fontSize: 10, color: '#64748B', marginTop: 1 },
  sectionBlock: {
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 17.5, fontWeight: '800', color: '#0F172A' },
  sectionSub: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  viewAllText: { fontSize: 12.5, fontWeight: '700', color: '#D7191F' },
  hCarousel: { paddingHorizontal: 16, gap: 11, paddingBottom: 4 },
  amberPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    marginBottom: 4,
  },
  amberPillTxt: { fontSize: 10, fontWeight: '800', color: '#B45309' },
  caTabsRow: { paddingHorizontal: 16, gap: 7, marginBottom: 12 },
  caTab: {
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  caTabActive: { backgroundColor: '#D7191F', borderColor: '#D7191F' },
  caTabTxt: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  caTabTxtActive: { color: '#FFFFFF' },
  caEmpty: {
    marginHorizontal: 16,
    backgroundColor: '#F7F7F8',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  caEmptyTxt: { fontSize: 12.5, color: '#64748B', textAlign: 'center' },
  caPdfLink: { fontSize: 12.5, fontWeight: '800', color: '#D7191F', marginTop: 8 },
  factCard: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  factHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  factBadge: { fontSize: 10.5, fontWeight: '800', color: '#92400E' },
  factShuffle: { fontSize: 11.5, fontWeight: '700', color: '#D7191F' },
  factQ: { fontSize: 13.5, fontWeight: '700', color: '#0F172A', lineHeight: 19 },
  factA: { fontSize: 12.5, fontWeight: '700', color: '#15803D', marginTop: 6 },
  testiCard: {
    width: 252,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  testiTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  testiAvatarImg: { width: 40, height: 40 },
  testiAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  testiAvatarTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  testiName: { fontSize: 13.5, fontWeight: '800', color: '#0F172A' },
  testiRole: { fontSize: 11, color: '#16A34A', fontWeight: '700' },
  testiStars: { color: '#F59E0B', fontSize: 12.5, marginBottom: 5 },
  testiQuote: { fontSize: 12, color: '#334155', lineHeight: 17, fontStyle: 'italic' },
});

export default HomeScreen;
