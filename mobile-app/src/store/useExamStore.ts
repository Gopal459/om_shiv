import { create } from 'zustand';
import { Question, QuestionStatus } from '../types/exam';

export interface ExamState {
  examId: string | null;
  examTitle: string;
  examTitleHi: string | null;
  questions: Question[];
  answers: Record<string, string>;
  status: Record<string, QuestionStatus>;
  currentQuestionIndex: number;
  durationInSeconds: number;
  timeRemaining: number;
  isSubmitting: boolean;

  initExam: (
    examId: string,
    examTitle: string,
    examTitleHi: string | null,
    questions: Question[],
    durationInSeconds: number
  ) => void;
  answerQuestion: (questionId: string, optionId: string) => void;
  clearResponse: (questionId: string) => void;
  markForReview: (questionId: string) => void;
  saveAndNext: () => void;
  saveAndMark: () => void;
  markAndNext: () => void;
  goToQuestion: (index: number) => void;
  nextQuestion: () => void;
  previousQuestion: () => void;
  setTimeRemaining: (seconds: number) => void;
  setSubmitting: (isSubmitting: boolean) => void;
  resetExam: () => void;
}

export const useExamStore = create<ExamState>((set, get) => ({
  examId: null,
  examTitle: '',
  examTitleHi: null,
  questions: [],
  answers: {},
  status: {},
  currentQuestionIndex: 0,
  durationInSeconds: 0,
  timeRemaining: 0,
  isSubmitting: false,

  initExam: (examId, examTitle, examTitleHi, questions, durationInSeconds) => {
    const initialStatus: Record<string, QuestionStatus> = {};
    questions.forEach((q, idx) => {
      initialStatus[q.id] = idx === 0 ? 'not_answered' : 'not_visited';
    });

    set({
      examId,
      examTitle,
      examTitleHi,
      questions,
      answers: {},
      status: initialStatus,
      currentQuestionIndex: 0,
      durationInSeconds,
      timeRemaining: durationInSeconds,
      isSubmitting: false,
    });
  },

  answerQuestion: (questionId, optionId) => {
    set((state) => {
      const currentStatus = state.status[questionId];
      return {
        answers: { ...state.answers, [questionId]: optionId },
        status: {
          ...state.status,
          [questionId]: currentStatus === 'marked' ? 'marked' : 'answered',
        },
      };
    });
  },

  clearResponse: (questionId) => {
    set((state) => {
      const newAnswers = { ...state.answers };
      delete newAnswers[questionId];
      return {
        answers: newAnswers,
        status: {
          ...state.status,
          [questionId]: 'not_answered',
        },
      };
    });
  },

  markForReview: (questionId) => {
    set((state) => {
      const isAlreadyMarked = state.status[questionId] === 'marked';
      const hasAnswer = Boolean(state.answers[questionId]);
      const nextStatus: QuestionStatus = isAlreadyMarked
        ? (hasAnswer ? 'answered' : 'not_answered')
        : 'marked';

      return {
        status: {
          ...state.status,
          [questionId]: nextStatus,
        },
      };
    });
  },

  saveAndNext: () => {
    const { currentQuestionIndex, questions, status, answers } = get();
    const currentQuestion = questions[currentQuestionIndex];
    const newStatus = { ...status };
    if (currentQuestion) {
      newStatus[currentQuestion.id] = answers[currentQuestion.id] ? 'answered' : 'not_answered';
    }
    const nextIdx = currentQuestionIndex + 1;
    if (nextIdx < questions.length) {
      const nextQuestion = questions[nextIdx];
      if (newStatus[nextQuestion.id] === 'not_visited') {
        newStatus[nextQuestion.id] = 'not_answered';
      }
      set({
        currentQuestionIndex: nextIdx,
        status: newStatus,
      });
    } else {
      set({ status: newStatus });
    }
  },

  saveAndMark: () => {
    const { currentQuestionIndex, questions, status } = get();
    const currentQuestion = questions[currentQuestionIndex];
    const newStatus = { ...status };
    if (currentQuestion) {
      newStatus[currentQuestion.id] = 'marked';
    }
    const nextIdx = currentQuestionIndex + 1;
    if (nextIdx < questions.length) {
      const nextQuestion = questions[nextIdx];
      if (newStatus[nextQuestion.id] === 'not_visited') {
        newStatus[nextQuestion.id] = 'not_answered';
      }
      set({
        currentQuestionIndex: nextIdx,
        status: newStatus,
      });
    } else {
      set({ status: newStatus });
    }
  },

  markAndNext: () => {
    get().saveAndMark();
  },

  goToQuestion: (index: number) => {
    const { questions, status } = get();
    if (index >= 0 && index < questions.length) {
      const targetQuestion = questions[index];
      const newStatus = { ...status };
      if (newStatus[targetQuestion.id] === 'not_visited') {
        newStatus[targetQuestion.id] = 'not_answered';
      }
      set({
        currentQuestionIndex: index,
        status: newStatus,
      });
    }
  },

  nextQuestion: () => {
    const { currentQuestionIndex, questions } = get();
    if (currentQuestionIndex + 1 < questions.length) {
      get().goToQuestion(currentQuestionIndex + 1);
    }
  },

  previousQuestion: () => {
    const { currentQuestionIndex } = get();
    if (currentQuestionIndex > 0) {
      get().goToQuestion(currentQuestionIndex - 1);
    }
  },

  setTimeRemaining: (seconds: number) => set({ timeRemaining: seconds }),

  setSubmitting: (isSubmitting: boolean) => set({ isSubmitting }),

  resetExam: () =>
    set({
      examId: null,
      examTitle: '',
      examTitleHi: null,
      questions: [],
      answers: {},
      status: {},
      currentQuestionIndex: 0,
      durationInSeconds: 0,
      timeRemaining: 0,
      isSubmitting: false,
    }),
}));

export default useExamStore;

