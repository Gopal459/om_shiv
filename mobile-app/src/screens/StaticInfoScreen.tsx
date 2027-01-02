import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Linking,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { ArrowRightIcon, CheckCircleIcon } from '../components/Icons';
import { getAboutPageContent } from '../components/About/aboutContent';
import {
  DEFAULT_LEGAL_DOCUMENTS,
  LegalDocumentData,
  resolveLegalDocument,
} from '../components/About/legalContent';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

type StaticPageKey = 'about' | 'faqs' | 'privacy' | 'terms';

const FAQS_DATA = [
  {
    q: 'Are propira mock tests based on the latest RPSC & RSSB pattern?',
    a: 'Yes! Every full-length and subject-wise mock test is curated by Rajasthan exam specialists strictly following the latest 2025-2026 syllabus and negative marking rules.',
  },
  {
    q: 'Are questions available in both Hindi and English?',
    a: 'Yes, all test series, daily quizzes, and previous year papers support instant bilingual switching between Hindi and English.',
  },
  {
    q: 'Can I download Previous Year Papers & Current Affairs PDFs?',
    a: 'Yes, you can download authentic Previous Year Papers and Monthly Current Affairs PDF compilations directly from the app.',
  },
  {
    q: 'How is my All-Rajasthan rank calculated?',
    a: 'Your score and accuracy are benchmarked in real time against all candidates who attempted the same test on propira Web & Mobile.',
  },
  {
    q: 'What happens if my internet disconnects during a live CBT exam?',
    a: 'Your selected answers are automatically synced every 15 seconds to our servers so your exam progress stays safe.',
  },
];

export const StaticInfoScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const page: StaticPageKey = route?.params?.page || 'about';
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';
  const about = getAboutPageContent(isHindi);

  const [search, setSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalDoc, setLegalDoc] = useState<LegalDocumentData | null>(
    page === 'privacy' || page === 'terms' ? DEFAULT_LEGAL_DOCUMENTS[page] : null
  );
  const scrollRef = useRef<ScrollView | null>(null);
  const sectionPositionsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (page !== 'privacy' && page !== 'terms') {
      setLegalDoc(null);
      return;
    }
    let mounted = true;
    setLegalDoc(DEFAULT_LEGAL_DOCUMENTS[page]);
    const slug = page === 'privacy' ? 'privacy-policy' : 'terms';
    apiClient
      .get(ENDPOINTS.SYSTEM.LEGAL.replace(':slug', slug))
      .then((res) => {
        if (mounted && res.data) {
          setLegalDoc(resolveLegalDocument(page, res.data));
        }
      })
      .catch(() => {
        // Keep website-matched default document seamlessly
      });
    return () => {
      mounted = false;
    };
  }, [page]);

  const titleMap: Record<StaticPageKey, string> = {
    about: about.headerTitle,
    faqs: 'Frequently Asked Questions',
    privacy: isHindi ? 'गोपनीयता नीति' : 'Privacy Policy',
    terms: isHindi ? 'नियम एवं शर्तें' : 'Terms & Conditions',
  };

  const filteredFaqs = FAQS_DATA.filter(
    (f) =>
      !search.trim() ||
      f.q.toLowerCase().includes(search.toLowerCase()) ||
      f.a.toLowerCase().includes(search.toLowerCase())
  );

  const isHeroPage = page === 'about' || page === 'privacy' || page === 'terms';

  const scrollToLegalSection = (sectionId: string) => {
    const y = sectionPositionsRef.current[sectionId];
    if (typeof y === 'number' && scrollRef.current) {
      scrollRef.current.scrollTo({ y: Math.max(0, y - 12), animated: true });
    }
  };

  return (
    <View style={styles.container}>
      <Header title={titleMap[page]} showBack onBack={() => navigation.goBack()} />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={isHeroPage ? styles.aboutScroll : styles.content}
        showsVerticalScrollIndicator={false}
      >
        {page === 'about' && (
          <>
            {/* 1. Hero Banner (Exact match to website /about) */}
            <View style={styles.heroWrap}>
              <View style={StyleSheet.absoluteFillObject}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                  <Defs>
                    <LinearGradient id="aboutHeroGrad" x1="0" y1="0" x2="1" y2="0.3">
                      <Stop offset="0" stopColor="#1E1E1E" />
                      <Stop offset="0.52" stopColor="#0E2445" />
                      <Stop offset="1" stopColor="#B51419" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100" height="100" fill="url(#aboutHeroGrad)" />
                </Svg>
              </View>

              <View style={styles.heroInner}>
                <View style={styles.heroPill}>
                  <Text style={styles.heroPillTxt}>✨  {about.heroPill}</Text>
                </View>

                <Text style={styles.heroHeading}>
                  <Text style={styles.heroHeadingWhite}>{about.heroTitlePrefix}</Text>
                  <Text style={styles.heroHeadingAccent}>{about.heroTitleAccent}</Text>
                </Text>

                <Text style={styles.heroSub}>{about.heroSubtitle}</Text>

                <View style={styles.heroCtaRow}>
                  <TouchableOpacity
                    activeOpacity={0.86}
                    style={styles.heroPrimaryBtn}
                    onPress={() => navigation.navigate('TestSeriesCatalog')}
                  >
                    <Text style={styles.heroPrimaryBtnTxt}>{about.ctaExplore}</Text>
                    <ArrowRightIcon size={15} color="#FFFFFF" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={styles.heroGhostBtn}
                    onPress={() => navigation.navigate('ContactSupport')}
                  >
                    <Text style={styles.heroGhostBtnTxt}>{about.ctaContact}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* 2. Key Stats Ribbon (overlapping hero) */}
            <View style={styles.statsOverlapWrap}>
              <View style={styles.statsCard}>
                {about.stats.map((s, idx) => (
                  <View key={idx} style={styles.statCell}>
                    <Text style={styles.statValue}>{s.value}</Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                    <Text style={styles.statSub}>{s.sub}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.aboutBody}>
              {/* 3. Mission & Vision Cards */}
              <View style={styles.missionCard}>
                <View style={[styles.mvIconBox, { backgroundColor: '#FEE2E2' }]}>
                  <Text style={styles.mvEmoji}>🎯</Text>
                </View>
                <Text style={styles.mvTitle}>{about.mission.title}</Text>
                <Text style={styles.mvBody}>{about.mission.body}</Text>
                <View style={styles.mvBullets}>
                  {about.mission.bullets.map((b, idx) => (
                    <View key={idx} style={styles.mvBulletRow}>
                      <CheckCircleIcon size={15} color="#059669" />
                      <Text style={styles.mvBulletTxt}>{b}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.visionCard}>
                <View style={[styles.mvIconBox, { backgroundColor: '#FEE2E2' }]}>
                  <Text style={styles.mvEmoji}>🏅</Text>
                </View>
                <Text style={styles.mvTitle}>{about.vision.title}</Text>
                <Text style={styles.mvBody}>{about.vision.body}</Text>
                <View style={styles.mvBullets}>
                  {about.vision.bullets.map((b, idx) => (
                    <View key={idx} style={styles.mvBulletRow}>
                      <CheckCircleIcon size={15} color="#059669" />
                      <Text style={styles.mvBulletTxt}>{b}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* 4. Core Strengths Section */}
              <View style={styles.sectionHeadingBlock}>
                <View style={styles.sectionBadgePill}>
                  <Text style={styles.sectionBadgeTxt}>🏅  {about.strengthsBadge}</Text>
                </View>
                <Text style={styles.sectionTitle}>{about.strengthsHeading}</Text>
                <Text style={styles.sectionSub}>{about.strengthsSubtitle}</Text>
              </View>

              {about.coreStrengths.map((item) => (
                <View key={item.id} style={styles.strengthCard}>
                  <View style={styles.strengthIconBox}>
                    <Text style={styles.strengthEmoji}>{item.emoji}</Text>
                  </View>
                  <Text style={styles.strengthTitle}>{item.title}</Text>
                  <Text style={styles.strengthTitleHi}>{item.titleHi}</Text>
                  <Text style={styles.strengthDesc}>{item.desc}</Text>
                </View>
              ))}

              {/* 5. Milestones Timeline */}
              <View style={styles.milestonesWrap}>
                <View style={StyleSheet.absoluteFillObject}>
                  <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                    <Defs>
                      <LinearGradient id="milestonesGrad" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#1E1E1E" />
                        <Stop offset="1" stopColor="#B51419" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="100" height="100" fill="url(#milestonesGrad)" />
                  </Svg>
                </View>

                <View style={styles.milestonesInner}>
                  <Text style={styles.milestonesEyebrow}>{about.milestonesEyebrow}</Text>
                  <Text style={styles.milestonesHeading}>{about.milestonesHeading}</Text>

                  {about.milestones.map((m) => (
                    <View key={m.year} style={styles.milestoneItem}>
                      <Text style={styles.milestoneYear}>{m.year}</Text>
                      <Text style={styles.milestoneTitle}>{m.title}</Text>
                      <Text style={styles.milestoneDesc}>{m.desc}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* 6. Bottom Call-to-Action Card */}
              <View style={styles.bottomCtaCard}>
                <Text style={styles.bottomCtaTitle}>{about.bottomCtaTitle}</Text>
                <Text style={styles.bottomCtaSub}>{about.bottomCtaSubtitle}</Text>

                <View style={styles.bottomCtaRow}>
                  <TouchableOpacity
                    activeOpacity={0.86}
                    style={styles.bottomPrimaryBtn}
                    onPress={() => navigation.navigate('TestSeriesCatalog')}
                  >
                    <Text style={styles.bottomPrimaryBtnTxt}>{about.bottomCtaPrimary}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={styles.bottomSecondaryBtn}
                    onPress={() => navigation.navigate('MainTabs', { screen: 'QuizTab' })}
                  >
                    <Text style={styles.bottomSecondaryBtnTxt}>{about.bottomCtaSecondary}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </>
        )}

        {page === 'faqs' && (
          <>
            <TextInput
              style={styles.searchInput}
              placeholder="Search FAQs..."
              placeholderTextColor="#94A3B8"
              value={search}
              onChangeText={setSearch}
            />
            {filteredFaqs.map((item, idx) => {
              const expanded = openFaq === idx;
              return (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.85}
                  onPress={() => setOpenFaq(expanded ? null : idx)}
                  style={styles.faqCard}
                >
                  <View style={styles.faqHeader}>
                    <Text style={styles.faqQ}>{item.q}</Text>
                    <Text style={styles.faqToggle}>{expanded ? '−' : '+'}</Text>
                  </View>
                  {expanded && <Text style={styles.faqA}>{item.a}</Text>}
                </TouchableOpacity>
              );
            })}
          </>
        )}

        {(page === 'privacy' || page === 'terms') && legalDoc && (
          <>
            {/* 1. Hero Header matching website /privacy-policy & /terms */}
            <View style={styles.heroWrap}>
              <View style={StyleSheet.absoluteFillObject}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                  <Defs>
                    <LinearGradient id="legalHeroGrad" x1="0" y1="0" x2="1" y2="0.3">
                      <Stop offset="0" stopColor="#1E1E1E" />
                      <Stop offset="0.52" stopColor="#0E2445" />
                      <Stop offset="1" stopColor="#B51419" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100" height="100" fill="url(#legalHeroGrad)" />
                </Svg>
              </View>

              <View style={[styles.heroInner, { paddingBottom: 26 }]}>
                <View style={styles.heroPill}>
                  <Text style={styles.heroPillTxt}>
                    {page === 'privacy' ? '🛡️' : '⚖️'}  {legalDoc.badge}
                  </Text>
                </View>

                <Text style={styles.heroHeading}>
                  <Text style={styles.heroHeadingWhite}>{legalDoc.title} </Text>
                  <Text style={styles.heroHeadingAccent}>{legalDoc.title_accent}</Text>
                </Text>

                <Text style={[styles.heroSub, { marginBottom: 10 }]}>{legalDoc.subtitle}</Text>
                <Text style={styles.legalMetaNote}>{legalDoc.meta_note}</Text>
              </View>
            </View>

            <View style={styles.aboutBody}>
              {/* 2. Quick Navigation Index Card */}
              <View style={styles.quickNavCard}>
                <Text style={styles.quickNavHeading}>
                  📄  {page === 'privacy' ? 'QUICK NAVIGATION' : 'QUICK NAVIGATION (विषय सूची)'}
                </Text>
                <View style={styles.quickNavList}>
                  {legalDoc.sections.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      activeOpacity={0.75}
                      onPress={() => scrollToLegalSection(s.id)}
                      style={styles.quickNavItem}
                    >
                      <Text style={styles.quickNavItemTxt}>{s.title}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* 3. Main Legal Document Card */}
              <View style={styles.legalDocCard}>
                {legalDoc.sections.map((sec, sIdx) => (
                  <View
                    key={sec.id}
                    onLayout={(e) => {
                      sectionPositionsRef.current[sec.id] = e.nativeEvent.layout.y + 340;
                    }}
                    style={[
                      styles.legalSectionBlock,
                      sIdx === legalDoc.sections.length - 1 && { marginBottom: 16 },
                    ]}
                  >
                    <View style={styles.legalSecTitleRow}>
                      <CheckCircleIcon
                        size={17}
                        color={page === 'privacy' ? '#059669' : '#D7191F'}
                      />
                      <Text style={styles.legalSecTitle}>{sec.title}</Text>
                    </View>

                    {sec.content.map((p, pIdx) => (
                      <Text key={pIdx} style={styles.legalPara}>
                        {p}
                      </Text>
                    ))}
                  </View>
                ))}

                {/* Compliance / DPO Contact Box */}
                <View style={styles.legalContactBox}>
                  <Text style={styles.legalContactTitle}>{legalDoc.contact_title}</Text>
                  {legalDoc.contact_lines.map((line, idx) => (
                    <Text key={idx} style={styles.legalContactLine}>
                      {line}
                    </Text>
                  ))}
                  <TouchableOpacity
                    onPress={() => Linking.openURL('mailto:propira@gmail.com')}
                    style={{ marginTop: 6 }}
                  >
                    <Text style={styles.legalEmailBtn}>propira@gmail.com →</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* 4. Cross-Link Card (Privacy <-> Terms) */}
              <View style={styles.crossLinkCard}>
                <Text style={styles.crossLinkSub}>
                  {page === 'privacy'
                    ? 'सेवाओं के कानूनी नियम व शर्तों के लिए हमारा यूज़र एग्रीमेंट देखें:'
                    : 'अपनी व्यक्तिगत डेटा सुरक्षा नीति जानने के लिए गोपनीयता नीति पढ़ें:'}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.crossLinkBtn}
                  onPress={() =>
                    navigation.replace('StaticInfo', {
                      page: page === 'privacy' ? 'terms' : 'privacy',
                    })
                  }
                >
                  <Text style={styles.crossLinkBtnTxt}>
                    {page === 'privacy'
                      ? 'नियम एवं शर्तें (Terms & Conditions) →'
                      : 'गोपनीयता नीति (Privacy Policy) →'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  aboutScroll: {
    paddingBottom: 36,
  },
  heroWrap: {
    position: 'relative',
    overflow: 'hidden',
  },
  heroInner: {
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 46,
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 14,
  },
  heroPillTxt: {
    color: '#FB923C',
    fontSize: 11,
    fontWeight: '800',
  },
  heroHeading: {
    fontSize: 25,
    fontWeight: '900',
    lineHeight: 33,
    marginBottom: 12,
  },
  heroHeadingWhite: {
    color: '#FFFFFF',
  },
  heroHeadingAccent: {
    color: '#FBBF24',
  },
  heroSub: {
    color: '#CBD5E1',
    fontSize: 13.5,
    lineHeight: 21,
    marginBottom: 20,
  },
  heroCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroPrimaryBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  heroPrimaryBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  heroGhostBtn: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  heroGhostBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  statsOverlapWrap: {
    paddingHorizontal: 16,
    marginTop: -26,
  },
  statsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 14,
    paddingHorizontal: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    ...theme.shadows.card,
  },
  statCell: {
    width: '50%',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#D7191F',
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E293B',
    marginTop: 3,
    textAlign: 'center',
  },
  statSub: {
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 2,
    textAlign: 'center',
  },
  aboutBody: {
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  missionCard: {
    backgroundColor: '#F4F8FF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    padding: 18,
    marginBottom: 14,
  },
  visionCard: {
    backgroundColor: '#FFF8F3',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 18,
    marginBottom: 22,
  },
  mvIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  mvEmoji: {
    fontSize: 20,
  },
  mvTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 8,
  },
  mvBody: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 20,
    marginBottom: 12,
  },
  mvBullets: {
    gap: 8,
  },
  mvBulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mvBulletTxt: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#334155',
  },
  sectionHeadingBlock: {
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionBadgePill: {
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 8,
  },
  sectionBadgeTxt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#334155',
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    lineHeight: 25,
  },
  sectionSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  strengthCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 12,
    ...theme.shadows.card,
  },
  strengthIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  strengthEmoji: {
    fontSize: 19,
  },
  strengthTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  strengthTitleHi: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B51419',
    marginTop: 2,
    marginBottom: 6,
  },
  strengthDesc: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 19,
  },
  milestonesWrap: {
    borderRadius: 22,
    overflow: 'hidden',
    position: 'relative',
    marginTop: 10,
    marginBottom: 18,
  },
  milestonesInner: {
    padding: 18,
  },
  milestonesEyebrow: {
    color: '#FB923C',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  milestonesHeading: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  milestoneItem: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  milestoneYear: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FB923C',
    marginBottom: 4,
  },
  milestoneTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  milestoneDesc: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  bottomCtaCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  bottomCtaTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 6,
  },
  bottomCtaSub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  bottomCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  bottomPrimaryBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bottomPrimaryBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  bottomSecondaryBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bottomSecondaryBtnTxt: {
    color: '#1E293B',
    fontSize: 13,
    fontWeight: '700',
  },
  legalMetaNote: {
    fontSize: 11.5,
    color: '#94A3B8',
    fontWeight: '600',
  },
  quickNavCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 14,
    ...theme.shadows.card,
  },
  quickNavHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  quickNavList: {
    gap: 4,
  },
  quickNavItem: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F7F7F8',
  },
  quickNavItemTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  legalDocCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 18,
    marginBottom: 14,
    ...theme.shadows.card,
  },
  legalSectionBlock: {
    marginBottom: 20,
  },
  legalSecTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  legalSecTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 21,
  },
  legalPara: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 21,
    marginBottom: 8,
  },
  legalContactBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginTop: 4,
  },
  legalContactTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  legalContactLine: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 19,
  },
  legalEmailBtn: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  crossLinkCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  crossLinkSub: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 10,
    lineHeight: 18,
  },
  crossLinkBtn: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  crossLinkBtnTxt: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1E293B',
  },

  /* Existing styles for FAQs */
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  heading: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.primary,
    marginBottom: 8,
    marginTop: 6,
  },
  para: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 22,
    marginBottom: 12,
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 13.5,
    color: theme.colors.textPrimary,
    marginBottom: 12,
  },
  faqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  faqQ: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginRight: 10,
  },
  faqToggle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.primaryLight,
  },
  faqA: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 20,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
});

export default StaticInfoScreen;
