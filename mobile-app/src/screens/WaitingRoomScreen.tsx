import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { theme } from '../theme';
import {
  BackIcon,
  ClockIcon,
  LockIcon,
  ArrowRightIcon,
  CheckCircleIcon,
} from '../components/Icons';
import { buildWaitingRoomSummary } from '../components/Exam/examEngine';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface WaitingRoomScreenProps {
  route: any;
  navigation: any;
}

/**
 * Mirrors website /exam/[examId]/waiting-room (WaitingRoom.tsx) 1:1:
 * - Portal Header (propira + CBT Assessment Portal + Encrypted Session + Live IST Clock + हिंदी/English toggle)
 * - Navy-to-Blue Hero Banner with Live Waiting Room pill, Paper Code, and 5 highlight stat pills
 * - Important Examination Guidelines:
 *   1. General Instructions
 *   2. Question Palette Legend (4 color-coded tiles)
 *   3. Marking Scheme & Negative Marking (3 colored cards)
 *   4. Proctoring & Security Guidelines (amber card)
 * - Candidate Profile (Verified, Roll No, Session ID, Test Mode, Server Latency)
 * - System Readiness Diagnostics (4 checks)
 * - Exam Support & Helpline (dark navy card)
 * - Declaration Agreement Checkbox + Sticky Footer with Start Exam Now CTA
 */
export const WaitingRoomScreen: React.FC<WaitingRoomScreenProps> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();
  const { lang, setLang } = useLanguageStore();

  const {
    examId,
    title = 'Mock Examination',
    totalQuestions = 15,
    durationMinutes = 15,
  } = route.params || {};

  const [defaultLang, setDefaultLang] = useState<'en' | 'hi'>(lang === 'hi' ? 'hi' : 'en');
  const [meta, setMeta] = useState<any>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(examId));
  const [agreed, setAgreed] = useState(false);
  const [clockText, setClockText] = useState('');

  const isHindi = defaultLang === 'hi';

  const handleLangToggle = (next: 'en' | 'hi') => {
    setDefaultLang(next);
    setLang(next);
  };

  // Live IST Clock matching website top bar
  useEffect(() => {
    const tick = () => {
      try {
        const now = new Date();
        setClockText(
          now.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          })
        );
      } catch {
        setClockText('IST Live');
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  // Redirect unauthenticated users to Login before allowing exam access
  useEffect(() => {
    if (!isAuthenticated) {
      navigation.replace('Login', {
        redirectMessage: isHindi
          ? 'परीक्षा शुरू करने के लिए कृपया लॉगिन करें।'
          : 'Please sign in to attempt this exam and save your scorecard.',
        nextRoute: {
          name: 'WaitingRoom',
          params: { examId, title, totalQuestions, durationMinutes },
        },
      });
    }
  }, [isAuthenticated, isHindi, navigation, examId, title, totalQuestions, durationMinutes]);

  // Fetch both /exams/:id and /exams/:id/questions for live counts & marking scheme
  useEffect(() => {
    if (!isAuthenticated || !examId) {
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);

    Promise.allSettled([
      apiClient.get(ENDPOINTS.EXAMS.DETAIL.replace(':id', String(examId))),
      apiClient.get(ENDPOINTS.EXAMS.QUESTIONS.replace(':id', String(examId))),
    ])
      .then(([metaRes, qRes]) => {
        if (!mounted) return;
        if (metaRes.status === 'fulfilled' && metaRes.value.data) {
          setMeta(metaRes.value.data);
        }
        if (qRes.status === 'fulfilled' && qRes.value.data) {
          const payload = qRes.value.data;
          if (Array.isArray(payload)) setQuestions(payload);
          else if (Array.isArray(payload.questions)) setQuestions(payload.questions);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [examId, isAuthenticated]);

  const summary = useMemo(
    () =>
      buildWaitingRoomSummary({
        examId: examId ?? '1',
        meta,
        questions,
        fallbackTitle: title,
        fallbackQuestions: totalQuestions,
        fallbackDuration: durationMinutes,
        user,
      }),
    [examId, meta, questions, title, totalQuestions, durationMinutes, user]
  );

  const displayTitle = isHindi ? summary.titleHi : summary.title;

  const handleStart = () => {
    if (!isAuthenticated) {
      navigation.replace('Login', {
        redirectMessage: isHindi
          ? 'परीक्षा शुरू करने के लिए कृपया लॉगिन करें।'
          : 'Please sign in to attempt this exam and save your scorecard.',
        nextRoute: {
          name: 'WaitingRoom',
          params: { examId, title, totalQuestions, durationMinutes },
        },
      });
      return;
    }
    if (!agreed) return;
    navigation.replace('LiveExam', {
      examId,
      title: displayTitle,
      defaultLanguage: defaultLang,
    });
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* 1. TOP PORTAL NAVIGATION BAR */}
      <View style={[styles.topBarWrap, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <View style={styles.topBarLeft}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <BackIcon size={18} color="#334155" />
            </TouchableOpacity>
            <View>
              <Text style={styles.brandWordmark}>
                <Text style={{ color: '#0F172A' }}>JobPrep</Text>
                <Text style={{ color: '#D7191F' }}>Nova</Text>
              </Text>
              <Text style={styles.portalSubBadge}>CBT ASSESSMENT PORTAL</Text>
            </View>
          </View>

          {/* Language Toggle */}
          <View style={styles.langSwitch}>
            <TouchableOpacity
              onPress={() => handleLangToggle('hi')}
              style={[styles.langBtn, isHindi && styles.langBtnActive]}
            >
              <Text style={[styles.langTxt, isHindi && styles.langTxtActive]}>हिंदी</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleLangToggle('en')}
              style={[styles.langBtn, !isHindi && styles.langBtnActive]}
            >
              <Text style={[styles.langTxt, !isHindi && styles.langTxtActive]}>English</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Sub-strip: Encrypted Session + Live IST Clock */}
        <View style={styles.statusSubStrip}>
          <View style={styles.encryptedPill}>
            <LockIcon size={11} color="#059669" />
            <Text style={styles.encryptedTxt}>
              {isHindi ? 'सुरक्षित सत्र' : 'Encrypted Session'}
            </Text>
          </View>
          <View style={styles.clockPill}>
            <ClockIcon size={12} color="#D7191F" />
            <Text style={styles.clockTxt}>{clockText || 'IST Live'}</Text>
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 2. EXAM HERO BANNER (Navy-to-Blue Gradient matching Website) */}
        <View style={styles.heroWrap}>
          <View style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
              <Defs>
                <LinearGradient id="waitingHeroGrad" x1="0" y1="0" x2="1" y2="0.2">
                  <Stop offset="0" stopColor="#1E1E1E" />
                  <Stop offset="0.55" stopColor="#0D2F5F" />
                  <Stop offset="1" stopColor="#B51419" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill="url(#waitingHeroGrad)" />
            </Svg>
          </View>

          <View style={styles.heroInner}>
            <View style={styles.heroBadgeRow}>
              <View style={styles.liveWaitingPill}>
                <View style={styles.liveWaitingDot} />
                <Text style={styles.liveWaitingTxt}>
                  {isHindi ? 'लाइव परीक्षा प्रतीक्षा कक्ष' : 'LIVE EXAMINATION WAITING ROOM'}
                </Text>
              </View>
              <Text style={styles.heroCategoryTxt} numberOfLines={1}>
                {summary.category}
              </Text>
            </View>

            <Text style={styles.heroTitle}>{displayTitle}</Text>
            <Text style={styles.heroSubtitle}>
              {displayTitle} • {isHindi ? 'पेपर कोड' : 'Paper Code'}:{' '}
              <Text style={styles.paperCodeTxt}>{summary.paperCode}</Text>
            </Text>

            {/* 5 Quick Highlight Stat Pills */}
            <View style={styles.heroPillsWrap}>
              <View style={styles.heroStatPill}>
                <ClockIcon size={13} color="#22D3EE" />
                <Text style={styles.heroStatPillTxt}>
                  {summary.durationMinutes} {isHindi ? 'मिनट' : 'Minutes'}
                </Text>
              </View>

              <View style={styles.heroStatPill}>
                <Text style={styles.heroStatEmoji}>📄</Text>
                <Text style={styles.heroStatPillTxt}>
                  {summary.questionsCount} {isHindi ? 'प्रश्न' : 'Questions'}
                </Text>
              </View>

              <View style={styles.heroStatPill}>
                <Text style={styles.heroStatEmoji}>🏅</Text>
                <Text style={styles.heroStatPillTxt}>
                  {isHindi ? 'पूर्णांक' : 'Max Marks'}: {summary.totalMarks}
                </Text>
              </View>

              <View style={styles.heroStatPill}>
                <Text style={styles.heroStatEmoji}>⚠️</Text>
                <Text style={styles.heroStatPillTxt}>
                  {isHindi ? 'नकारात्मक अंकन' : 'Negative'}: -{summary.negativeMarks}
                </Text>
              </View>

              <View style={styles.heroStatPill}>
                <Text style={styles.heroStatEmoji}>🌐</Text>
                <Text style={styles.heroStatPillTxt}>
                  {isHindi ? 'माध्यम: द्विभाषी (हिंदी / Eng)' : 'Medium: Bilingual (Hindi / Eng)'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Main Content Padding */}
        <View style={styles.bodyPad}>
          {/* Section Header: Important Examination Guidelines */}
          <View style={styles.guidelinesHeader}>
            <View style={styles.guidelinesTitleRow}>
              <View style={styles.guidelinesIconBox}>
                <Text style={{ fontSize: 13 }}>📝</Text>
              </View>
              <Text style={styles.guidelinesHeading}>
                {isHindi
                  ? 'अभ्यर्थियों के लिए महत्वपूर्ण परीक्षा निर्देश'
                  : 'Important Examination Guidelines'}
              </Text>
            </View>
            <Text style={styles.platformSub}>propira CBT Platform</Text>
          </View>

          {/* CARD 1: 1. GENERAL INSTRUCTIONS */}
          <View style={styles.card}>
            <Text style={styles.cardSectionHeading}>
              📄  {isHindi ? '1. सामान्य परीक्षा निर्देश' : '1. GENERAL INSTRUCTIONS'}
            </Text>

            <View style={styles.instrRow}>
              <View style={styles.numBadge}>
                <Text style={styles.numBadgeTxt}>1</Text>
              </View>
              <Text style={styles.instrText}>
                {isHindi
                  ? `परीक्षा की कुल समयावधि ${summary.durationMinutes} मिनट है। स्क्रीन के शीर्ष-दाएं कोने पर सर्वर आधारित काउंटडाउन टाइमर प्रदर्शित होगा। निर्धारित समय समाप्त होते ही परीक्षा स्वतः सबमिट (Auto Submit) हो जाएगी।`
                  : `The total duration of the examination is ${summary.durationMinutes} minutes. A server-synchronized countdown timer will be displayed at the top right corner. The test will be submitted automatically upon timer completion.`}
              </Text>
            </View>

            <View style={styles.instrRow}>
              <View style={styles.numBadge}>
                <Text style={styles.numBadgeTxt}>2</Text>
              </View>
              <Text style={styles.instrText}>
                {isHindi
                  ? 'प्रत्येक प्रश्न के 4 विकल्प (A, B, C, D) होंगे। अपना उत्तर सुरक्षित करने के लिए विकल्प चुनने के बाद "Save & Next" बटन पर क्लिक करना अनिवार्य है।'
                  : 'Each question has 4 options (A, B, C, D). To save your response, you must select an option and click the "Save & Next" button.'}
              </Text>
            </View>

            <View style={[styles.instrRow, { marginBottom: 0 }]}>
              <View style={styles.numBadge}>
                <Text style={styles.numBadgeTxt}>3</Text>
              </View>
              <Text style={styles.instrText}>
                {isHindi
                  ? 'यदि आप किसी प्रश्न का उत्तर बाद में दोबारा देखना चाहते हैं, तो "Mark for Review" बटन का प्रयोग करें। परीक्षा समाप्त होने पर यदि आपने विकल्प चुनकर मार्क किया है, तो उसका मूल्यांकन किया जाएगा।'
                  : 'If you wish to revisit a question later, use the "Mark for Review" button. If an option was selected, it will be evaluated during final score calculation.'}
              </Text>
            </View>
          </View>

          {/* CARD 2: 2. QUESTION PALETTE LEGEND */}
          <View style={styles.card}>
            <Text style={styles.cardSectionHeading}>
              ❓  {isHindi ? '2. प्रश्न पैलेट रंग संकेत प्रणाली' : '2. QUESTION PALETTE LEGEND'}
            </Text>

            <View style={styles.legendList}>
              <View style={[styles.legendTile, { backgroundColor: '#F7F7F8', borderColor: '#E2E8F0' }]}>
                <View style={[styles.legendNumBox, styles.legendNotVisited]}>
                  <Text style={[styles.legendNumTxt, { color: '#475569' }]}>1</Text>
                </View>
                <Text style={[styles.legendLabel, { color: '#334155' }]}>
                  {isHindi
                    ? 'अभी तक प्रश्न नहीं देखा (Not Visited)'
                    : 'You have not visited the question yet.'}
                </Text>
              </View>

              <View style={[styles.legendTile, { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' }]}>
                <View style={[styles.legendNumBox, { backgroundColor: '#F43F5E' }]}>
                  <Text style={styles.legendNumTxt}>2</Text>
                </View>
                <Text style={[styles.legendLabel, { color: '#881337' }]}>
                  {isHindi
                    ? 'प्रश्न देखा किंतु उत्तर नहीं दिया (Not Answered)'
                    : 'You have not answered the question.'}
                </Text>
              </View>

              <View style={[styles.legendTile, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                <View style={[styles.legendNumBox, { backgroundColor: '#10B981' }]}>
                  <Text style={styles.legendNumTxt}>3</Text>
                </View>
                <Text style={[styles.legendLabel, { color: '#064E3B' }]}>
                  {isHindi
                    ? 'उत्तर सफलतापूर्वक दे दिया गया (Answered)'
                    : 'You have answered the question.'}
                </Text>
              </View>

              <View style={[styles.legendTile, { backgroundColor: '#FAF5FF', borderColor: '#E9D5FF' }]}>
                <View style={[styles.legendNumBox, { backgroundColor: '#9333EA' }]}>
                  <Text style={styles.legendNumTxt}>4</Text>
                </View>
                <Text style={[styles.legendLabel, { color: '#581C87' }]}>
                  {isHindi
                    ? 'पुनर्विचार हेतु चिह्नित (Marked for Review)'
                    : 'You have marked question for review.'}
                </Text>
              </View>
            </View>
          </View>

          {/* CARD 3: 3. MARKING SCHEME & NEGATIVE MARKING */}
          <View style={styles.card}>
            <Text style={styles.cardSectionHeading}>
              🏅  {isHindi ? '3. अंकन योजना एवं नकारात्मक अंकन' : '3. MARKING SCHEME & NEGATIVE MARKING'}
            </Text>

            <View style={styles.markingGrid}>
              <View style={[styles.markingCard, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                <Text style={[styles.markingTag, { color: '#047857' }]}>
                  {isHindi ? 'सही उत्तर' : 'CORRECT ANSWER'}
                </Text>
                <Text style={[styles.markingValue, { color: '#047857' }]}>
                  +{summary.marksPerCorrect} {isHindi ? 'अंक' : 'Marks'}
                </Text>
                <Text style={[styles.markingDesc, { color: '#059669' }]}>
                  {isHindi ? 'प्रत्येक सही उत्तर हेतु' : 'For each correct answer'}
                </Text>
              </View>

              <View style={[styles.markingCard, { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' }]}>
                <Text style={[styles.markingTag, { color: '#BE123C' }]}>
                  {isHindi ? 'गलत उत्तर' : 'NEGATIVE MARKING'}
                </Text>
                <Text style={[styles.markingValue, { color: '#BE123C' }]}>
                  -{summary.negativeMarks} {isHindi ? 'अंक' : 'Marks'}
                </Text>
                <Text style={[styles.markingDesc, { color: '#E11D48' }]}>
                  {isHindi ? 'नकारात्मक अंकन' : 'Penalty for wrong answer'}
                </Text>
              </View>

              <View style={[styles.markingCard, { backgroundColor: '#F7F7F8', borderColor: '#E2E8F0' }]}>
                <Text style={[styles.markingTag, { color: '#64748B' }]}>
                  {isHindi ? 'अनुत्तरित' : 'UNANSWERED'}
                </Text>
                <Text style={[styles.markingValue, { color: '#334155' }]}>
                  0.00 {isHindi ? 'अंक' : 'Marks'}
                </Text>
                <Text style={[styles.markingDesc, { color: '#94A3B8' }]}>
                  {isHindi ? 'कोई अंक नहीं कटेगा' : 'No negative marks'}
                </Text>
              </View>
            </View>
          </View>

          {/* CARD 4: 4. PROCTORING & SECURITY GUIDELINES */}
          <View style={styles.proctoringCard}>
            <Text style={styles.proctoringHeading}>
              🛡️  {isHindi ? '4. सुरक्षा एवं तकनीकी सावधानियां' : '4. PROCTORING & SECURITY GUIDELINES'}
            </Text>
            <Text style={styles.proctoringBullet}>
              • {isHindi
                ? 'परीक्षार्थी परीक्षा के दौरान ऐप को बंद (Minimize) न करें अथवा अन्य ऐप पर न जाएं।'
                : 'Do not minimize the app or switch to other apps/tabs during the examination.'}
            </Text>
            <Text style={styles.proctoringBullet}>
              • {isHindi
                ? 'बैक (Back) बटन दबाने या ऐप रीलोड करने से परीक्षा स्वतः सबमिट या समाप्त हो सकती है।'
                : 'Pressing the Back button or force-reloading may cause the test to auto-submit or terminate.'}
            </Text>
            <Text style={[styles.proctoringBullet, { marginBottom: 0 }]}>
              • {isHindi
                ? 'रफ कार्य के लिए केवल सादे कागज और पेन का प्रयोग करने की अनुमति है।'
                : 'Only plain scratch paper and pen are permitted for rough work.'}
            </Text>
          </View>

          {/* CARD 5: CANDIDATE PROFILE */}
          <View style={styles.card}>
            <View style={styles.cardHeaderSpread}>
              <Text style={[styles.cardSectionHeading, { marginBottom: 0, paddingBottom: 0, borderBottomWidth: 0 }]}>
                👤  {isHindi ? 'अभ्यर्थी सत्यापन' : 'CANDIDATE PROFILE'}
              </Text>
              <View style={styles.verifiedPill}>
                <Text style={styles.verifiedPillTxt}>
                  {isHindi ? 'सत्यापित ✓' : 'Verified ✓'}
                </Text>
              </View>
            </View>
            <View style={styles.divider} />

            <View style={styles.candidateRow}>
              <View style={styles.candidateAvatar}>
                <Text style={styles.candidateAvatarTxt}>
                  {summary.candidateName.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.candidateName} numberOfLines={1}>
                  {summary.candidateName}
                </Text>
                <Text style={styles.candidateRoll}>{summary.candidateRollNo}</Text>
                <Text style={styles.candidateSub}>
                  {isHindi ? 'राज्य परीक्षार्थी • राजस्थान' : 'State Candidate • Rajasthan'}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLbl}>{isHindi ? 'सत्र आईडी:' : 'Session ID:'}</Text>
              <Text style={styles.infoValMono}>JPN-SES-8924</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLbl}>{isHindi ? 'परीक्षा मोड:' : 'Test Mode:'}</Text>
              <Text style={styles.infoVal}>{isHindi ? 'ऑनलाइन सीबीटी' : 'Online CBT'}</Text>
            </View>
            <View style={[styles.infoRow, { marginBottom: 0 }]}>
              <Text style={styles.infoLbl}>{isHindi ? 'सर्वर विलंबता:' : 'Server Latency:'}</Text>
              <Text style={[styles.infoVal, { color: '#059669' }]}>
                {isHindi ? '12 मिलीसेकंड (उत्कृष्ट)' : '12 ms (Optimal)'}
              </Text>
            </View>
          </View>


          {/* CARD 7: EXAM SUPPORT & HELPLINE */}
          <View style={styles.helplineCard}>
            <Text style={styles.helplineHeading}>
              ❓  {isHindi ? 'परीक्षा हेल्पलाइन (Exam Support)' : 'EXAM SUPPORT & HELPLINE'}
            </Text>
            <Text style={styles.helplineDesc}>
              {isHindi
                ? 'यदि आपको परीक्षा शुरू करने में कोई तकनीकी समस्या आ रही है, तो तुरंत अपने परीक्षा समन्वयक से संपर्क करें।'
                : 'If you encounter any technical difficulty before starting the exam, please contact your exam coordinator immediately.'}
            </Text>
            <View style={styles.helplinePill}>
              <Text style={styles.helplinePillTxt}>
                {isHindi
                  ? 'Email Now: propira@gmail.com'
                  : 'Email Now: propira@gmail.com'}
              </Text>
            </View>
          </View>

          {/* DECLARATION AGREEMENT CHECKBOX */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setAgreed((prev) => !prev)}
            style={styles.declarationCard}
          >
            <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>
              {agreed ? <Text style={styles.checkMark}>✓</Text> : null}
            </View>
            <Text style={styles.declarationText}>
              {isHindi
                ? 'मैंने उपर्युक्त सभी निर्देशों एवं नियमों को भली-भांति पढ़ और समझ लिया है। मैं घोषणा करता/करती हूँ कि मैं परीक्षा के समस्त नियमों का पूर्णतः पालन करूँगा/करूँगी।'
                : 'I have read and understood all the instructions above and agree to abide by the examination rules and proctoring guidelines.'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* STICKY BOTTOM CTA FOOTER */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.footerStatusRow}>
          <CheckCircleIcon size={14} color={agreed ? '#059669' : '#94A3B8'} />
          <Text style={styles.footerStatusTxt} numberOfLines={1}>
            {agreed
              ? isHindi
                ? 'नियम स्वीकृत • परीक्षा प्रारंभ करने हेतु तैयार'
                : 'Instructions accepted • Ready to start examination'
              : isHindi
                ? 'कृपया ऊपर दिए गए चेकबॉक्स पर टिक करें'
                : 'Please check the declaration box above to proceed'}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.86}
          disabled={!agreed || loading}
          onPress={handleStart}
          style={[
            styles.startBtn,
            (!agreed || loading) && styles.startBtnDisabled,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Text style={[styles.startBtnTxt, !agreed && styles.startBtnTxtDisabled]}>
                {isHindi ? 'परीक्षा शुरू करें (Start Exam Now)' : 'Start Exam Now'}
              </Text>
              <ArrowRightIcon size={16} color={agreed ? '#FFFFFF' : '#94A3B8'} />
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  topBarWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7F7F8',
  },
  brandWordmark: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  portalSubBadge: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#B51419',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  langBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  langBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  langTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  langTxtActive: {
    color: '#D7191F',
  },
  statusSubStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 9,
  },
  encryptedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  encryptedTxt: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#047857',
  },
  clockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 10,
  },
  clockTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  scrollContent: {
    paddingBottom: 120,
  },
  heroWrap: {
    position: 'relative',
    overflow: 'hidden',
  },
  heroInner: {
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  liveWaitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DC2626',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  liveWaitingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  liveWaitingTxt: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  heroCategoryTxt: {
    color: '#FBBF24',
    fontSize: 11.5,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 26,
  },
  heroSubtitle: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
    marginBottom: 14,
  },
  paperCodeTxt: {
    color: '#FCD34D',
    fontWeight: '800',
  },
  heroPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  heroStatEmoji: {
    fontSize: 12,
  },
  heroStatPillTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  bodyPad: {
    padding: 16,
  },
  guidelinesHeader: {
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  guidelinesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  guidelinesIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guidelinesHeading: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '900',
    color: '#0F172A',
  },
  platformSub: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 4,
    marginLeft: 36,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 14,
    ...theme.shadows.card,
  },
  cardSectionHeading: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 0.4,
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  instrRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 11,
  },
  numBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  numBadgeTxt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  instrText: {
    flex: 1,
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 19,
    fontWeight: '500',
  },
  legendList: {
    gap: 9,
  },
  legendTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  legendNumBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendNotVisited: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  legendNumTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  legendLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  markingGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  markingCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  markingTag: {
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'center',
  },
  markingValue: {
    fontSize: 14.5,
    fontWeight: '900',
    marginTop: 4,
    textAlign: 'center',
  },
  markingDesc: {
    fontSize: 9.5,
    fontWeight: '600',
    marginTop: 3,
    textAlign: 'center',
  },
  proctoringCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  proctoringHeading: {
    fontSize: 12,
    fontWeight: '900',
    color: '#78350F',
    letterSpacing: 0.4,
    marginBottom: 9,
  },
  proctoringBullet: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 19,
    fontWeight: '500',
    marginBottom: 6,
  },
  cardHeaderSpread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  verifiedPill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedPillTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#065F46',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  candidateAvatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#B51419',
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateAvatarTxt: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  candidateName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  candidateRoll: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D7191F',
    marginTop: 2,
  },
  candidateSub: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  infoLbl: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  infoVal: {
    fontSize: 12,
    color: '#0F172A',
    fontWeight: '800',
  },
  infoValMono: {
    fontSize: 12,
    color: '#0F172A',
    fontWeight: '800',
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginBottom: 8,
  },
  diagLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  diagBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  diagBadgeTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  helplineCard: {
    backgroundColor: '#0D2F5F',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  helplineHeading: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  helplineDesc: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  helplinePill: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  helplinePillTxt: {
    color: '#FCD34D',
    fontSize: 11.5,
    fontWeight: '700',
  },
  declarationCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#FECACA',
    padding: 15,
    marginBottom: 6,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: '#FFFFFF',
  },
  checkboxChecked: {
    backgroundColor: '#D7191F',
    borderColor: '#D7191F',
  },
  checkMark: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
  },
  declarationText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 19,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 8,
  },
  footerStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerStatusTxt: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  startBtn: {
    width: '100%',
    backgroundColor: '#D7191F',
    borderRadius: 14,
    paddingVertical: 13.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  startBtnDisabled: {
    backgroundColor: '#E2E8F0',
  },
  startBtnTxt: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '900',
  },
  startBtnTxtDisabled: {
    color: '#94A3B8',
  },
});

export default WaitingRoomScreen;
