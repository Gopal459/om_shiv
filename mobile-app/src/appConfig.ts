export interface AppManifest {
  name: string;
  displayName: string;
  package: string;
  version: string;
  screens: string[];
}

export const getAppManifest = (): AppManifest => ({
  name: 'propira',
  displayName: 'propira',
  package: 'com.propira.app',
  version: '1.0.0',
  screens: [
    'Splash',
    'Home',
    'Exams',
    'ExamCategoryDetail',
    'ExamTypeDetail',
    'TestSeriesCatalog',
    'ExamDetail',
    'WaitingRoom',
    'LiveExam',
    'TestResult',
    'ExamDetailedReport',
    'SolutionsReview',
    'Dashboard',
    'PreviousPapers',
    'DailyQuiz',
    'CurrentAffairs',
    'CurrentAffairsDetail',
    'MonthlyPdfs',
    'AllIndiaExams',
    'Blogs',
    'BlogDetail',
    'Testimonials',
    'AdmitCard',
    'Profile',
    'EditProfile',
    'Settings',
    'Subscription',
    'Login',
    'Register',
    'Otp',
    'Bookmarks',
    'ContactSupport',
    'StaticInfo',
  ],
});
