export type QuestionStatus = 'not_visited' | 'not_answered' | 'answered' | 'marked';

export interface Option {
  id: string;
  text: string;
  text_hi?: string;
  is_correct?: boolean;
}

export interface Question {
  id: string;
  text: string;
  text_hi?: string;
  options: Option[];
  image?: string;
  image_url?: string;
  marks?: number;
  negative_marks?: number;
  explanation?: string;
  explanation_hi?: string;
  section?: {
    id: number;
    name: string;
    name_hi?: string;
  };
}

export interface ExamCategory {
  id: number;
  name: string;
  name_hi?: string;
  slug: string;
  icon?: string;
  description?: string;
  scope?: 'rajasthan' | 'all_india' | string;
  display_order?: number;
}

export interface ExamType {
  id: number;
  category_id: number;
  name: string;
  name_hi?: string;
  slug: string;
  icon?: string;
  short_code?: string;
  description?: string;
}

export interface ExamItem {
  id: string | number;
  title: string;
  title_hi?: string;
  slug?: string;
  category_id?: number;
  exam_type_id?: number;
  duration_minutes: number;
  total_marks: number;
  total_questions: number;
  is_full_length?: boolean;
  pattern_text?: string;
  is_free?: boolean;
  status?: string;
}

export interface ExamAutosavePayload {
  exam_id: string;
  answers: Record<string, string>;
  time_remaining: number;
}

export interface ExamSubmitPayload {
  answers: Record<string, string>;
  time_spent: number;
}

export interface SubjectPerformance {
  subject: string;
  scored: number;
  total: number;
  accuracy: number;
}

export interface ExamResultResponse {
  exam_id: string;
  exam_title: string;
  total_score: number;
  max_score: number;
  accuracy: number;
  rank: number;
  total_candidates: number;
  total_correct: number;
  total_incorrect: number;
  total_unattempted: number;
  time_taken_seconds: number;
  subject_performance: SubjectPerformance[];
}

