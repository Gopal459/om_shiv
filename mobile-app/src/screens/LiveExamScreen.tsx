import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  StatusBar,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Rect, Path } from 'react-native-svg';
import { theme } from '../theme';
import { LazyImage } from '../components/LazyImage';
import { MathRenderer } from '../components/MathRenderer';
import { SubmitModal } from '../components/Exam/SubmitModal';
import { LoadingView, ErrorView, EmptyView } from '../components/DataState';
import { useExamStore } from '../store/useExamStore';
import { useAuthStore } from '../store/useAuthStore';
import { stripHtml } from '../utils/html';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { Question } from '../types/exam';

interface LiveExamScreenProps {
  route: any;
  navigation: any;
}

const formatClock = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${h > 0 ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const GridPaletteIcon: React.FC = () => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Rect x="3" y="3" width="7.5" height="7.5" rx="1.2" stroke="#374151" strokeWidth="2" />
    <Rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2" stroke="#374151" strokeWidth="2" />
    <Rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2" stroke="#374151" strokeWidth="2" />
    <Rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.2" stroke="#374151" strokeWidth="2" />
  </Svg>
);

const ChevronDownMini: React.FC<{ color?: string; size?: number }> = ({
  color = '#FFFFFF',
  size = 13,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 9l6 6 6-6"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/**
 * Mirrors website /exam-live/[examId] (ExamScreen.tsx) 1:1:
 * - White header: Orange initial badge, exam title, cyan countdown timer pill, Grid Palette button
 * - Yellow (#F5A623) bar: Section tabs (#2B82D4 active), Question Paper modal button, English/Hindi selector
 * - Question header strip: Question N: | Question Type : SCQ + green info toggle
 * - Bordered numbered-circle options (1, 2, 3, 4) with green active highlight
 * - 2-row NTA CBT footer:
 *   Row 1: SAVE & NEXT | SAVE & MARK | CLEAR | MARK & NEXT
 *   Row 2: « Back | Next » | Submit
 * - Slide-over Question Palette modal with 5 NTA counters + section-grouped 5-column grid
 * - Full-screen Question Paper modal
 */
export const LiveExamScreen: React.FC<LiveExamScreenProps> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();
  const { examId, title = 'Live Exam', defaultLanguage = 'en' } = route.params || {};

  const [isHindi, setIsHindi] = useState(defaultLanguage === 'hi');
  const [examTitle, setExamTitle] = useState(title);
  const [examTitleHi, setExamTitleHi] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [showQuestionPaper, setShowQuestionPaper] = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showInfoStrip, setShowInfoStrip] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const initialDurationRef = useRef<number>(3600);
  const autoSubmittedRef = useRef<boolean>(false);

  const {
    questions,
    answers,
    status,
    currentQuestionIndex,
    timeRemaining,
    isSubmitting,
    initExam,
    answerQuestion,
    clearResponse,
    saveAndNext,
    saveAndMark,
    markAndNext,
    previousQuestion,
    nextQuestion,
    goToQuestion,
    setTimeRemaining,
    setSubmitting,
    resetExam,
  } = useExamStore();

  // Redirect unauthenticated users to Login before loading exam questions
  useEffect(() => {
    if (!isAuthenticated) {
      navigation.replace('Login', {
        redirectMessage: 'Please sign in to attempt this exam and save your scorecard.',
        nextRoute: {
          name: 'WaitingRoom',
          params: { examId, title },
        },
      });
    }
  }, [isAuthenticated, navigation, examId, title]);

  const loadQuestions = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    autoSubmittedRef.current = false;
    resetExam();

    let durationSec = 3600;
    let negativeMarks = 0.33;

    try {
      const [metaRes, qRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.EXAMS.DETAIL.replace(':id', String(examId))),
        apiClient.get(ENDPOINTS.EXAMS.QUESTIONS.replace(':id', String(examId))),
      ]);

      let resolvedTitle = title;
      let resolvedTitleHi: string | null = null;
      if (metaRes.status === 'fulfilled' && metaRes.value.data) {
        const meta = metaRes.value.data;
        if (meta.title) {
          resolvedTitle = meta.title;
          setExamTitle(meta.title);
        }
        if (meta.title_hi) {
          resolvedTitleHi = meta.title_hi;
          setExamTitleHi(meta.title_hi);
        }
        if (meta.duration_minutes) durationSec = Number(meta.duration_minutes) * 60;
        if (typeof meta.negative_marks === 'number') negativeMarks = meta.negative_marks;
      }

      const rawQ =
        qRes.status === 'fulfilled'
          ? Array.isArray(qRes.value.data)
            ? qRes.value.data
            : Array.isArray(qRes.value.data?.questions)
            ? qRes.value.data.questions
            : null
          : null;

      if (rawQ) {
        const normalized: Question[] = rawQ.map((q: any) => ({
          id: String(q.id),
          text: q.text || '',
          text_hi: q.text_hi || q.text || '',
          image_url: q.image_url || q.image,
          marks: q.marks ?? 1,
          negative_marks: q.negative_marks ?? negativeMarks,
          section: q.section || { id: 1, name: 'General' },
          options: Array.isArray(q.options)
            ? q.options.map((o: any) => ({
                id: String(o.id),
                text: o.text || '',
                text_hi: o.text_hi || o.text || '',
                is_correct: o.is_correct,
              }))
            : [],
        }));
        initialDurationRef.current = durationSec;
        initExam(String(examId), resolvedTitle, resolvedTitleHi, normalized, durationSec);
      } else {
        setError('Unable to load exam questions from server.');
      }
    } catch {
      setError('Unable to connect to exam server.');
    } finally {
      setLoading(false);
    }
  }, [examId, title, isAuthenticated, initExam, resetExam]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const handleConfirmSubmit = useCallback(async () => {
    const state = useExamStore.getState();
    if (state.isSubmitting) return;
    setSubmitting(true);
    try {
      const stringAnswers: Record<string, string> = {};
      for (const [k, v] of Object.entries(state.answers)) {
        if (v !== undefined && v !== null) stringAnswers[String(k)] = String(v);
      }
      const timeTaken = Math.max(0, initialDurationRef.current - state.timeRemaining);
      const res = await apiClient.post(
        ENDPOINTS.ATTEMPTS.SUBMIT.replace(':examId', String(examId)),
        {
          answers: stringAnswers,
          time_taken_seconds: timeTaken,
        }
      );
      const submittedAttemptId = res.data?.attempt_id || res.data?.id;
      const computedMaxMarks = questions.reduce((sum, q) => sum + (Number(q.marks) > 0 ? Number(q.marks) : 1), 0);
      setShowSubmitModal(false);
      navigation.replace('TestResult', {
        examId,
        attemptId: submittedAttemptId ? String(submittedAttemptId) : undefined,
        submitSummary: {
          score: typeof res.data?.score === 'number' ? res.data.score : undefined,
          total_marks:
            typeof res.data?.total_marks === 'number' && res.data.total_marks > 0
              ? res.data.total_marks
              : computedMaxMarks || undefined,
          correct_count: typeof res.data?.correct_count === 'number' ? res.data.correct_count : undefined,
          incorrect_count: typeof res.data?.incorrect_count === 'number' ? res.data.incorrect_count : undefined,
          skipped_count: typeof res.data?.skipped_count === 'number' ? res.data.skipped_count : undefined,
        },
      });
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      Alert.alert(
        'Submission Failed',
        typeof detail === 'string'
          ? detail
          : 'Please sign in or check your network connection to submit your exam.'
      );
    } finally {
      setSubmitting(false);
    }
  }, [examId, navigation, setSubmitting]);

  // Countdown Timer + Auto-submit when timer hits 0
  useEffect(() => {
    if (loading || questions.length === 0) return;
    if (timeRemaining <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleConfirmSubmit();
      }
      return;
    }
    const interval = setInterval(() => {
      setTimeRemaining(Math.max(0, timeRemaining - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [loading, questions.length, timeRemaining, setTimeRemaining, handleConfirmSubmit]);

  // Periodic Background Autosave every 15s
  useEffect(() => {
    if (loading || questions.length === 0) return;
    const autosaveTimer = setInterval(async () => {
      const state = useExamStore.getState();
      if (!examId || Object.keys(state.answers).length === 0) return;
      try {
        const stringAnswers: Record<string, string> = {};
        for (const [k, v] of Object.entries(state.answers)) {
          if (v !== undefined && v !== null) stringAnswers[String(k)] = String(v);
        }
        await apiClient.post(ENDPOINTS.STUDENT.AUTOSAVE.replace(':examId', String(examId)), {
          answers: stringAnswers,
        });
      } catch {
        // Silent background autosave
      }
    }, 15000);
    return () => clearInterval(autosaveTimer);
  }, [examId, loading, questions.length]);

  const promptExitExam = useCallback(() => {
    Alert.alert(
      isHindi ? 'परीक्षा छोड़ें?' : 'Exit Examination?',
      isHindi
        ? 'आपके सुरक्षित उत्तर सेव हैं। क्या आप परीक्षा छोड़कर वापस जाना चाहते हैं?'
        : 'Your saved responses are preserved. Are you sure you want to leave the test?',
      [
        { text: isHindi ? 'जारी रखें' : 'Resume', style: 'cancel' },
        {
          text: isHindi ? 'बाहर जाएं' : 'Exit Test',
          style: 'destructive',
          onPress: () => navigation.goBack(),
        },
      ]
    );
  }, [isHindi, navigation]);

  // Guard hardware back button on Android
  useEffect(() => {
    const sub = BackHandler?.addEventListener?.('hardwareBackPress', () => {
      if (isPaletteOpen) {
        setIsPaletteOpen(false);
        return true;
      }
      if (showQuestionPaper) {
        setShowQuestionPaper(false);
        return true;
      }
      promptExitExam();
      return true;
    });
    return () => sub?.remove?.();
  }, [isPaletteOpen, showQuestionPaper, promptExitExam]);

  const sections = useMemo(() => {
    const seen = new Map<number, string>();
    for (const q of questions) {
      const sid = q.section?.id ?? 1;
      const sname = q.section?.name || 'General';
      if (!seen.has(sid)) seen.set(sid, sname);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [questions]);

  const groupedQuestions = useMemo(() => {
    const groups: Record<
      string,
      { sectionName: string; questions: { q: Question; index: number }[] }
    > = {};
    questions.forEach((q, idx) => {
      const secName = q.section?.name || 'General';
      if (!groups[secName]) {
        groups[secName] = { sectionName: secName, questions: [] };
      }
      groups[secName].questions.push({ q, index: idx });
    });
    return Object.values(groups);
  }, [questions]);

  const paletteCounts = useMemo(() => {
    let notVisited = 0;
    let notAnswered = 0;
    let answered = 0;
    let markedOnly = 0;
    let answeredAndMarked = 0;

    for (const q of questions) {
      const s = status[q.id];
      const hasAns = Boolean(answers[q.id]);
      if (s === 'marked') {
        if (hasAns) answeredAndMarked += 1;
        else markedOnly += 1;
      } else if (s === 'answered') {
        answered += 1;
      } else if (s === 'not_answered') {
        notAnswered += 1;
      } else {
        notVisited += 1;
      }
    }

    return { notVisited, notAnswered, answered, markedOnly, answeredAndMarked };
  }, [questions, status, answers]);

  const handleSelectSection = (sectionId: number) => {
    const firstIdx = questions.findIndex((q) => (q.section?.id ?? 1) === sectionId);
    if (firstIdx >= 0) goToQuestion(firstIdx);
  };

  const handleReportQuestion = async () => {
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ || !reportReason.trim()) return;
    try {
      await apiClient.post(ENDPOINTS.STUDENT.REPORT_QUESTION, {
        exam_id: Number(examId) || examId,
        question_id: Number(currentQ.id) || currentQ.id,
        description: reportReason.trim(),
      });
      Alert.alert('Reported', 'Thank you! Our academic team will review this question.');
      setReportReason('');
      setReportModalOpen(false);
    } catch {
      Alert.alert('Error', 'Unable to submit report right now.');
    }
  };

  const currentQ = questions[currentQuestionIndex];
  const selectedOpt = currentQ ? answers[currentQ.id] : undefined;
  const activeSectionId = currentQ?.section?.id ?? sections[0]?.id ?? 1;
  const displayExamTitle = isHindi && examTitleHi ? examTitleHi : examTitle;
  const avatarInitial = (displayExamTitle || 'E').trim().charAt(0).toUpperCase();
  const isLowTime = timeRemaining > 0 && timeRemaining <= 300;
  const isFirstQ = currentQuestionIndex === 0;
  const isLastQ = currentQuestionIndex === questions.length - 1;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* ===== TOP HEADER ROW 1 (Exact Web ExamScreen Header) ===== */}
      <View style={[styles.headerRow1Wrap, { paddingTop: insets.top }]}>
        <View style={styles.headerRow1}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={promptExitExam}
            style={styles.headerLeft}
          >
            <View style={styles.orangeAvatar}>
              <Text style={styles.orangeAvatarTxt}>{avatarInitial}</Text>
            </View>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {displayExamTitle}
            </Text>
          </TouchableOpacity>

          {!loading && questions.length > 0 && (
            <View style={styles.headerRight}>
              <View style={[styles.timerPill, isLowTime && styles.timerPillLow]}>
                <Text style={styles.timerPillTxt}>{formatClock(timeRemaining)}</Text>
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsPaletteOpen(true)}
                style={styles.gridBtn}
              >
                <GridPaletteIcon />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      {loading ? (
        <LoadingView message={isHindi ? 'परीक्षा सत्र लोड हो रहा है...' : 'Loading exam questions...'} />
      ) : error ? (
        <ErrorView message={error} onRetry={loadQuestions} />
      ) : questions.length === 0 ? (
        <EmptyView
          title="No Questions Available"
          subtitle="This exam does not have published questions yet."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      ) : (
        <>
          {/* ===== TOP HEADER ROW 2 (Amber Bar: Section Tabs + Question Paper + Language) ===== */}
          <View style={styles.amberBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sectionTabsScroll}
            >
              {sections.map((sec) => {
                const active = sec.id === activeSectionId;
                return (
                  <TouchableOpacity
                    key={String(sec.id)}
                    activeOpacity={0.85}
                    onPress={() => handleSelectSection(sec.id)}
                    style={[
                      styles.sectionTab,
                      active ? styles.sectionTabActive : styles.sectionTabInactive,
                    ]}
                  >
                    <Text style={styles.sectionTabTxt} numberOfLines={1}>
                      {sec.name.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.amberRightControls}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setShowQuestionPaper(true)}
                style={styles.qPaperBtn}
              >
                <Text style={styles.qPaperBtnTxt}>
                  {isHindi ? 'प्रश्न पत्र' : 'Question Paper'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setShowLangPicker(true)}
                style={styles.langDropdownBtn}
              >
                <Text style={styles.langDropdownTxt}>
                  {isHindi ? 'Hindi' : 'English'}
                </Text>
                <ChevronDownMini color="#334155" size={12} />
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== QUESTION HEADER STRIP ===== */}
          <View style={styles.qHeaderStrip}>
            <Text style={styles.qHeaderLeft}>
              {isHindi ? `प्रश्न ${currentQuestionIndex + 1}:` : `Question ${currentQuestionIndex + 1}:`}
            </Text>

            <View style={styles.qHeaderRight}>
              <Text style={styles.qTypeLabel}>
                Question Type : <Text style={styles.qTypeBold}>SCQ</Text>
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowInfoStrip((prev) => !prev)}
                style={styles.greenChevronCircle}
              >
                <ChevronDownMini color="#FFFFFF" size={13} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Expandable Question Meta & Report Strip */}
          {showInfoStrip && currentQ ? (
            <View style={styles.infoStrip}>
              <Text style={styles.infoStripText}>
                Marks: +{currentQ.marks ?? 1}  •  Negative: -{currentQ.negative_marks ?? 0.33}
              </Text>
              <TouchableOpacity onPress={() => setReportModalOpen(true)}>
                <Text style={styles.reportLink}>Report Issue</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* ===== QUESTION BODY & BORDERED OPTIONS ===== */}
          <ScrollView
            style={styles.questionScroll}
            contentContainerStyle={styles.questionBody}
            showsVerticalScrollIndicator={false}
          >
            {currentQ ? (
              <>
                <MathRenderer
                  content={stripHtml(
                    isHindi && currentQ.text_hi ? currentQ.text_hi : currentQ.text
                  )}
                  style={styles.questionTextWrap}
                  textStyle={styles.questionText}
                />

                {currentQ.image_url ? (
                  <LazyImage
                    source={currentQ.image_url}
                    style={styles.questionImage}
                    resizeMode="contain"
                    borderRadius={8}
                  />
                ) : null}

                <View style={styles.optionsList}>
                  {currentQ.options.map((opt, idx) => {
                    const isSelected = selectedOpt === opt.id;
                    const optContent = stripHtml(
                      isHindi && opt.text_hi ? opt.text_hi : opt.text
                    );

                    return (
                      <TouchableOpacity
                        key={String(opt.id)}
                        activeOpacity={0.78}
                        onPress={() => answerQuestion(currentQ.id, opt.id)}
                        style={[
                          styles.optionRow,
                          isSelected && styles.optionRowSelected,
                        ]}
                      >
                        <View
                          style={[
                            styles.optionCircle,
                            isSelected && styles.optionCircleSelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.optionCircleTxt,
                              isSelected && styles.optionCircleTxtSelected,
                            ]}
                          >
                            {idx + 1}
                          </Text>
                        </View>

                        <View style={styles.optionTextWrap}>
                          <MathRenderer
                            content={optContent}
                            textStyle={styles.optionText}
                          />
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}
          </ScrollView>

          {/* ===== STICKY 2-ROW NTA CBT FOOTER ===== */}
          <View style={styles.footerWrap}>
            {/* Row 1: SAVE & NEXT | SAVE & MARK | CLEAR | MARK & NEXT */}
            <View style={styles.actionRow1}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={saveAndNext}
                style={[styles.cbtBtn, styles.btnSaveNext]}
              >
                <Text style={styles.cbtBtnWhiteTxt}>SAVE &amp; NEXT</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={saveAndMark}
                style={[styles.cbtBtn, styles.btnSaveMark]}
              >
                <Text style={styles.cbtBtnWhiteTxt}>SAVE &amp;{'\n'}MARK</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => currentQ && clearResponse(currentQ.id)}
                style={[styles.cbtBtn, styles.btnClear]}
              >
                <Text style={styles.cbtBtnDarkTxt}>CLEAR</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={markAndNext}
                style={[styles.cbtBtn, styles.btnMarkNext]}
              >
                <Text style={styles.cbtBtnWhiteTxt}>MARK &amp;{'\n'}NEXT</Text>
              </TouchableOpacity>
            </View>

            {/* Row 2: « Back | Next » | Submit */}
            <View
              style={[
                styles.actionRow2,
                { paddingBottom: Math.max(insets.bottom, 10) },
              ]}
            >
              <View style={styles.navBtnsGroup}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={previousQuestion}
                  disabled={isFirstQ}
                  style={[styles.navGhostBtn, isFirstQ && styles.navGhostDisabled]}
                >
                  <Text style={styles.navGhostTxt}>« Back</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={nextQuestion}
                  disabled={isLastQ}
                  style={[styles.navGhostBtn, isLastQ && styles.navGhostDisabled]}
                >
                  <Text style={styles.navGhostTxt}>Next »</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setShowSubmitModal(true)}
                style={styles.submitBtn}
              >
                <Text style={styles.submitBtnTxt}>Submit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}

      {/* ===== SLIDE-OVER QUESTION PALETTE MODAL (Matching Web Right Sidebar) ===== */}
      <Modal
        visible={isPaletteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPaletteOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <TouchableOpacity
            style={styles.drawerBackdrop}
            activeOpacity={1}
            onPress={() => setIsPaletteOpen(false)}
          />
          <View style={[styles.drawerPanel, { paddingTop: insets.top }]}>
            {/* Drawer Header */}
            <View style={styles.drawerHeader}>
              <View>
                <Text style={styles.drawerTitle}>Question Palette</Text>
                <Text style={styles.drawerCandidate} numberOfLines={1}>
                  {user?.full_name || 'Candidate'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsPaletteOpen(false)}
                style={styles.drawerCloseBtn}
              >
                <Text style={styles.drawerCloseTxt}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* 5 NTA Status Counters */}
            <View style={styles.paletteLegendGrid}>
              <View style={styles.legendCell}>
                <View style={[styles.legendCountBox, styles.boxNotVisited]}>
                  <Text style={styles.boxNotVisitedTxt}>{paletteCounts.notVisited}</Text>
                </View>
                <Text style={styles.legendCellTxt}>Not Visited</Text>
              </View>

              <View style={styles.legendCell}>
                <View style={[styles.legendCountBox, styles.boxNotAnswered]}>
                  <Text style={styles.boxWhiteTxt}>{paletteCounts.notAnswered}</Text>
                </View>
                <Text style={styles.legendCellTxt}>Not Answered</Text>
              </View>

              <View style={styles.legendCell}>
                <View style={[styles.legendCountBox, styles.boxAnswered]}>
                  <Text style={styles.boxWhiteTxt}>{paletteCounts.answered}</Text>
                </View>
                <Text style={styles.legendCellTxt}>Answered</Text>
              </View>

              <View style={styles.legendCell}>
                <View style={[styles.legendCountCircle, styles.boxMarked]}>
                  <Text style={styles.boxWhiteTxt}>{paletteCounts.markedOnly}</Text>
                </View>
                <Text style={styles.legendCellTxt}>Mark For Review</Text>
              </View>

              <View style={styles.legendCellFull}>
                <View style={[styles.legendCountCircle, styles.boxMarked]}>
                  <Text style={styles.boxWhiteTxt}>{paletteCounts.answeredAndMarked}</Text>
                  <View style={styles.greenMiniCheck}>
                    <Text style={styles.greenMiniCheckTxt}>✓</Text>
                  </View>
                </View>
                <Text style={styles.legendCellFullTxt}>
                  Answered &amp; Marked For Review (will be considered for evaluation)
                </Text>
              </View>
            </View>

            {/* Section-Wise 5-Column Question Grid */}
            <ScrollView
              style={styles.drawerGridScroll}
              contentContainerStyle={{ padding: 12, paddingBottom: 24 }}
              showsVerticalScrollIndicator={false}
            >
              {groupedQuestions.map((group) => {
                const isCurrentSec =
                  (currentQ?.section?.name || 'General') === group.sectionName;
                return (
                  <View
                    key={group.sectionName}
                    style={[
                      styles.drawerSecCard,
                      isCurrentSec && styles.drawerSecCardActive,
                    ]}
                  >
                    <View style={styles.drawerSecHeader}>
                      <Text style={styles.drawerSecTitle} numberOfLines={1}>
                        {group.sectionName.toUpperCase()}
                      </Text>
                      <Text style={styles.drawerSecCount}>{group.questions.length} Qs</Text>
                    </View>

                    <View style={styles.qGrid}>
                      {group.questions.map(({ q, index: idx }) => {
                        const s = status[q.id];
                        const isMarked = s === 'marked';
                        const isAnsAndMarked = isMarked && Boolean(answers[q.id]);
                        const isCurrent = currentQuestionIndex === idx;

                        return (
                          <TouchableOpacity
                            key={q.id}
                            activeOpacity={0.8}
                            onPress={() => {
                              goToQuestion(idx);
                              setIsPaletteOpen(false);
                            }}
                            style={[
                              styles.qGridItem,
                              s === 'not_answered' && styles.boxNotAnswered,
                              s === 'answered' && styles.boxAnswered,
                              isMarked && styles.qGridItemMarked,
                              isCurrent && styles.qGridItemCurrent,
                            ]}
                          >
                            <Text
                              style={[
                                styles.qGridItemTxt,
                                (s === 'not_answered' || s === 'answered' || isMarked) &&
                                  styles.boxWhiteTxt,
                              ]}
                            >
                              {idx + 1}
                            </Text>
                            {isAnsAndMarked ? (
                              <View style={styles.greenMiniCheck}>
                                <Text style={styles.greenMiniCheckTxt}>✓</Text>
                              </View>
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                );
              })}

              <TouchableOpacity
                style={styles.drawerExitBtn}
                onPress={() => {
                  setIsPaletteOpen(false);
                  promptExitExam();
                }}
              >
                <Text style={styles.drawerExitBtnTxt}>Pause / Exit Examination</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ===== FULL-SCREEN QUESTION PAPER MODAL ===== */}
      <Modal
        visible={showQuestionPaper}
        animationType="slide"
        onRequestClose={() => setShowQuestionPaper(false)}
      >
        <View style={[styles.qpModalContainer, { paddingTop: insets.top }]}>
          <View style={styles.qpHeader}>
            <Text style={styles.qpTitle}>
              {isHindi ? 'प्रश्न पत्र (Question Paper)' : 'Question Paper'}
            </Text>
            <TouchableOpacity
              onPress={() => setShowQuestionPaper(false)}
              style={styles.qpCloseBtn}
            >
              <Text style={styles.qpCloseTxt}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.qpScrollContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {groupedQuestions.map((group) => (
              <View key={group.sectionName} style={styles.qpSection}>
                <Text style={styles.qpSectionTitle}>{group.sectionName}</Text>
                <Text style={styles.qpSectionType}>SCQ</Text>

                {group.questions.map(({ q, index }) => (
                  <TouchableOpacity
                    key={q.id}
                    activeOpacity={0.85}
                    onPress={() => {
                      goToQuestion(index);
                      setShowQuestionPaper(false);
                    }}
                    style={styles.qpQuestionCard}
                  >
                    <Text style={styles.qpQNum}>Q{index + 1}</Text>
                    <MathRenderer
                      content={stripHtml(isHindi && q.text_hi ? q.text_hi : q.text)}
                      textStyle={styles.qpQText}
                    />
                    <View style={styles.qpOptions}>
                      {q.options.map((opt, optIdx) => {
                        const letter = String.fromCharCode(65 + optIdx);
                        return (
                          <View key={opt.id} style={styles.qpOptRow}>
                            <Text style={styles.qpOptLetter}>{letter}.</Text>
                            <Text style={styles.qpOptText}>
                              {stripHtml(isHindi && opt.text_hi ? opt.text_hi : opt.text)}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ))}

            <TouchableOpacity
              style={styles.qpBottomCloseBtn}
              onPress={() => setShowQuestionPaper(false)}
            >
              <Text style={styles.qpBottomCloseTxt}>Close Question Paper</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* ===== LANGUAGE PICKER MODAL ===== */}
      <Modal
        visible={showLangPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLangPicker(false)}
      >
        <TouchableOpacity
          style={styles.langModalBg}
          activeOpacity={1}
          onPress={() => setShowLangPicker(false)}
        >
          <View style={styles.langModalCard}>
            <Text style={styles.langModalTitle}>Paper Language</Text>
            <TouchableOpacity
              style={[styles.langModalOpt, !isHindi && styles.langModalOptActive]}
              onPress={() => {
                setIsHindi(false);
                setShowLangPicker(false);
              }}
            >
              <Text style={[styles.langModalOptTxt, !isHindi && styles.langModalOptTxtActive]}>
                English
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.langModalOpt, isHindi && styles.langModalOptActive]}
              onPress={() => {
                setIsHindi(true);
                setShowLangPicker(false);
              }}
            >
              <Text style={[styles.langModalOptTxt, isHindi && styles.langModalOptTxtActive]}>
                Hindi (हिन्दी)
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ===== SUBMIT CONFIRMATION MODAL ===== */}
      <SubmitModal
        visible={showSubmitModal}
        statusMap={status}
        onConfirm={handleConfirmSubmit}
        onCancel={() => setShowSubmitModal(false)}
        isSubmitting={isSubmitting}
      />

      {/* ===== REPORT QUESTION MODAL ===== */}
      <Modal
        visible={reportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalOpen(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report Question Issue</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Describe the typo or error in this question..."
              placeholderTextColor="#94A3B8"
              multiline
              value={reportReason}
              onChangeText={setReportReason}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setReportModalOpen(false)}
              >
                <Text style={styles.modalCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSubmit} onPress={handleReportQuestion}>
                <Text style={styles.modalSubmitTxt}>Submit Report</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  headerRow1Wrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  headerRow1: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  orangeAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orangeAvatarTxt: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timerPill: {
    backgroundColor: '#55C0ED',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 5,
  },
  timerPillLow: {
    backgroundColor: '#DC2626',
  },
  timerPillTxt: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  gridBtn: {
    width: 34,
    height: 34,
    borderRadius: 5,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  amberBar: {
    backgroundColor: '#F5A623',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 6,
  },
  sectionTabsScroll: {
    gap: 4,
    paddingRight: 8,
  },
  sectionTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  sectionTabActive: {
    backgroundColor: '#2B82D4',
  },
  sectionTabInactive: {
    backgroundColor: '#55C0ED',
  },
  sectionTabTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  amberRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 6,
  },
  qPaperBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    elevation: 1,
  },
  qPaperBtnTxt: {
    color: '#1E293B',
    fontSize: 11,
    fontWeight: '700',
  },
  langDropdownBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    borderRadius: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  langDropdownTxt: {
    color: '#1E293B',
    fontSize: 11,
    fontWeight: '600',
  },
  qHeaderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#D1D5DB',
  },
  qHeaderLeft: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  qHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qTypeLabel: {
    fontSize: 13.5,
    color: '#475569',
    fontWeight: '500',
  },
  qTypeBold: {
    fontWeight: '800',
    color: '#1E293B',
  },
  greenChevronCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: '#F7F7F8',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  infoStripText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  reportLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  questionScroll: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  questionBody: {
    padding: 16,
    paddingBottom: 28,
  },
  questionTextWrap: {
    marginBottom: 18,
  },
  questionText: {
    fontSize: 15.5,
    fontWeight: '500',
    color: '#0F172A',
    lineHeight: 23,
  },
  questionImage: {
    width: '100%',
    height: 170,
    marginBottom: 16,
    backgroundColor: '#F7F7F8',
  },
  optionsList: {
    marginTop: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    gap: 12,
  },
  optionRowSelected: {
    backgroundColor: '#F0FDF4',
  },
  optionCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.2,
    borderColor: '#9CA3AF',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCircleSelected: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  optionCircleTxt: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  optionCircleTxtSelected: {
    color: '#FFFFFF',
  },
  optionTextWrap: {
    flex: 1,
  },
  optionText: {
    fontSize: 15,
    color: '#1E293B',
    lineHeight: 22,
  },
  footerWrap: {
    borderTopWidth: 1,
    borderTopColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  actionRow1: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  cbtBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  btnSaveNext: {
    backgroundColor: '#4CAF50',
  },
  btnSaveMark: {
    backgroundColor: '#F5A623',
  },
  btnClear: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#9CA3AF',
  },
  btnMarkNext: {
    backgroundColor: '#2B82D4',
  },
  cbtBtnWhiteTxt: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 14,
  },
  cbtBtnDarkTxt: {
    color: '#334155',
    fontSize: 10.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  actionRow2: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 8,
    backgroundColor: '#F9FAFB',
  },
  navBtnsGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  navGhostBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  navGhostDisabled: {
    opacity: 0.45,
  },
  navGhostTxt: {
    color: '#1E293B',
    fontSize: 12,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: '#4CAF50',
    borderRadius: 5,
    paddingHorizontal: 24,
    paddingVertical: 9,
  },
  submitBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  /* Slide-Over Question Palette Drawer */
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerPanel: {
    width: '82%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    height: '100%',
    borderLeftWidth: 1,
    borderLeftColor: '#CBD5E1',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#F7F7F8',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  drawerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  drawerCandidate: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  drawerCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerCloseTxt: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
  },
  paletteLegendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  legendCell: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendCellFull: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  legendCountBox: {
    width: 28,
    height: 24,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendCountCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  boxNotVisited: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  boxNotVisitedTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4B5563',
  },
  boxNotAnswered: {
    backgroundColor: '#EF5350',
    borderColor: '#EF5350',
  },
  boxAnswered: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  boxMarked: {
    backgroundColor: '#9C27B0',
    borderColor: '#9C27B0',
  },
  boxWhiteTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  greenMiniCheck: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#22C55E',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  greenMiniCheckTxt: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontWeight: '900',
  },
  legendCellTxt: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
    flex: 1,
  },
  legendCellFullTxt: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#334155',
    flex: 1,
    lineHeight: 14,
  },
  drawerGridScroll: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  drawerSecCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  drawerSecCardActive: {
    borderColor: '#60A5FA',
  },
  drawerSecHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  drawerSecTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E293B',
    flex: 1,
    marginRight: 6,
  },
  drawerSecCount: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  qGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  qGridItem: {
    width: 42,
    height: 36,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  qGridItemMarked: {
    backgroundColor: '#9C27B0',
    borderColor: '#9C27B0',
    borderRadius: 18,
  },
  qGridItemCurrent: {
    borderWidth: 2.2,
    borderColor: '#D7191F',
  },
  qGridItemTxt: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
  },
  drawerExitBtn: {
    marginTop: 4,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  drawerExitBtnTxt: {
    color: '#DC2626',
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* Full-Screen Question Paper Modal */
  qpModalContainer: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  qpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  qpTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  qpCloseBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  qpCloseTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  qpScrollContent: {
    padding: 14,
  },
  qpSection: {
    marginBottom: 18,
  },
  qpSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  qpSectionType: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 10,
  },
  qpQuestionCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  qpQNum: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  qpQText: {
    fontSize: 14,
    color: '#1E293B',
    lineHeight: 21,
  },
  qpOptions: {
    marginTop: 10,
    gap: 6,
  },
  qpOptRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  qpOptLetter: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    width: 20,
  },
  qpOptText: {
    flex: 1,
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 19,
  },
  qpBottomCloseBtn: {
    backgroundColor: '#2B82D4',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  qpBottomCloseTxt: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },

  /* Language Picker Modal */
  langModalBg: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    padding: 36,
  },
  langModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
  },
  langModalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  langModalOpt: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 6,
    backgroundColor: '#F7F7F8',
  },
  langModalOptActive: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#2B82D4',
  },
  langModalOptTxt: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  langModalOptTxtActive: {
    color: '#2B82D4',
    fontWeight: '800',
  },

  /* Report Question Modal */
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    height: 90,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: theme.colors.textPrimary,
    marginBottom: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancel: {
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  modalCancelTxt: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  modalSubmit: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  modalSubmitTxt: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

export default LiveExamScreen;
