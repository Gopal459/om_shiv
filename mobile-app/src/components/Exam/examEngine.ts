export const getOptionLabel = (index: number): string => {
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  return labels[index] || String(index + 1);
};

export interface ExamScoreSummary {
  totalQuestions: number;
  attempted: number;
  marked: number;
  unattempted: number;
}

export const calculateScoreSummary = (
  totalQuestions: number,
  attempted: number,
  marked: number,
  unattempted: number
): ExamScoreSummary => {
  return {
    totalQuestions,
    attempted,
    marked,
    unattempted,
  };
};

export interface WaitingRoomSummary {
  title: string;
  titleHi: string;
  category: string;
  paperCode: string;
  durationMinutes: number;
  questionsCount: number;
  totalMarks: number;
  marksPerCorrect: string;
  negativeMarks: number;
  candidateName: string;
  candidateRollNo: string;
}

export const buildWaitingRoomSummary = (params: {
  examId: string | number;
  meta?: any;
  questions?: any[];
  fallbackTitle?: string;
  fallbackQuestions?: number;
  fallbackDuration?: number;
  user?: { full_name?: string; name?: string; phone?: string } | null;
  year?: number;
}): WaitingRoomSummary => {
  const {
    examId,
    meta,
    questions = [],
    fallbackTitle = 'Mock Examination',
    fallbackQuestions = 15,
    fallbackDuration = 15,
    user,
    year = new Date().getFullYear(),
  } = params;

  const rawId = String(examId ?? '1');
  const questionsCount =
    questions.length > 0
      ? questions.length
      : Number(meta?.questions_count || fallbackQuestions) || 1;

  let totalMarks = Number(meta?.total_marks || 0);
  if (!totalMarks || totalMarks <= 0) {
    if (questions.length > 0) {
      totalMarks = questions.reduce(
        (sum: number, q: any) => sum + (Number(q?.marks) || 1),
        0
      );
    } else {
      totalMarks = questionsCount;
    }
  }

  const marksPerCorrect =
    questionsCount > 0 ? (totalMarks / questionsCount).toFixed(2) : '1.00';

  const negativeMarks =
    meta?.negative_marks !== undefined && meta?.negative_marks !== null
      ? Number(meta.negative_marks)
      : 0.33;

  const title = meta?.title || fallbackTitle;
  const titleHi = meta?.title_hi || title;
  const category =
    meta?.category?.name || meta?.category_name || 'Rajasthan State Competitive Exam';

  const candidateName = user?.full_name || user?.name || 'Registered Aspirant';
  const phoneDigits = String(user?.phone || '').replace(/\D/g, '');
  const candidateRollNo =
    phoneDigits.length >= 4
      ? `JPN-${year}-${phoneDigits.slice(-4)}-EX${rawId}`
      : `JPN-${year}-EXAM${rawId}`;

  return {
    title,
    titleHi,
    category,
    paperCode: `JPN-EXAM-${rawId.toUpperCase()}`,
    durationMinutes: Number(meta?.duration_minutes || fallbackDuration) || 15,
    questionsCount,
    totalMarks,
    marksPerCorrect,
    negativeMarks,
    candidateName,
    candidateRollNo,
  };
};

