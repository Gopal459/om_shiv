import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  HomeTab: undefined;
  TestsTab: undefined;
  QuizTab: undefined;
  CurrentAffairsTab: undefined;
  ProfileTab: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Login: {
    mode?: 'login' | 'signup';
    redirectMessage?: string;
    nextRoute?: { name: keyof RootStackParamList; params?: any };
  } | undefined;
  Register: undefined;
  Otp: { email: string; isLogin: boolean; registerPayload?: any };
  ExamCategoryDetail: { categoryId?: string | number; categorySlug?: string; title?: string; subtitle?: string };
  ExamTypeDetail: { categorySlug?: string; categoryId?: string | number; typeSlug?: string; examTypeId?: string | number; title?: string };
  TestSeriesCatalog: { category?: string } | undefined;
  ExamDetail: { examId: string | number; categoryId?: string | number; categorySlug?: string; examTypeId?: string | number; seriesId?: string | number; title: string; badge?: string };
  WaitingRoom: { examId: string | number; title?: string; totalQuestions?: number; durationMinutes?: number };
  LiveExam: { examId: string | number; title: string; defaultLanguage?: 'en' | 'hi' };
  TestResult: {
    examId?: string | number;
    attemptId?: string;
    submitSummary?: {
      score?: number;
      total_marks?: number;
      correct_count?: number;
      incorrect_count?: number;
      skipped_count?: number;
    };
  };
  ExamDetailedReport: { attemptId?: string } | undefined;
  SolutionsReview: { examId?: string | number; attemptAnswers?: any[] };
  Dashboard: { attemptId?: string } | undefined;
  PreviousPapers: { categorySlug?: string; examTypeId?: string | number } | undefined;
  AllIndiaExams: undefined;
  Subscription: undefined;
  Bookmarks: undefined;
  ContactSupport: undefined;
  CurrentAffairsDetail: { article?: any; slug?: string; id?: string | number };
  RajasthanGk: { subject?: string } | undefined;
  RajasthanGkDetail: { article?: any; slug?: string; id?: string | number };
  MonthlyPdfs: undefined;
  Blogs: undefined;
  BlogDetail: { blog?: any; slug?: string };
  Testimonials: undefined;
  AdmitCard: undefined;
  StaticInfo: { page: 'about' | 'faqs' | 'privacy' | 'terms' };
  EditProfile: undefined;
  Settings: undefined;
};
