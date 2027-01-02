import { Option } from './exam';

export interface DailyQuizItem {
  id: number | string;
  title: string;
  title_hi?: string;
  date: string; // YYYY-MM-DD
  questions_count: number;
  duration_minutes: number;
  category?: string;
  is_attempted?: boolean;
  score?: number;
}

export interface DailyQuizQuestion {
  id: string;
  text: string;
  text_hi?: string;
  options: Option[];
  explanation?: string;
}

