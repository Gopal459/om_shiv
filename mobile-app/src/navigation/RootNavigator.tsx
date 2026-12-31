import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { SplashScreen } from '../screens/SplashScreen';
import { BottomTabNavigator } from './BottomTabNavigator';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { OtpScreen } from '../screens/auth/OtpScreen';
import { ExamCategoryDetailScreen } from '../screens/ExamCategoryDetailScreen';
import { ExamTypeDetailScreen } from '../screens/ExamTypeDetailScreen';
import { TestSeriesCatalogScreen } from '../screens/TestSeriesCatalogScreen';
import { ExamDetailScreen } from '../screens/ExamDetailScreen';
import { WaitingRoomScreen } from '../screens/WaitingRoomScreen';
import { LiveExamScreen } from '../screens/LiveExamScreen';
import { TestResultScreen } from '../screens/TestResultScreen';
import { ExamDetailedReportScreen } from '../screens/ExamDetailedReportScreen';
import { SolutionsReviewScreen } from '../screens/SolutionsReviewScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { PreviousPapersScreen } from '../screens/PreviousPapersScreen';
import { AllIndiaExamsScreen } from '../screens/AllIndiaExamsScreen';
import { SubscriptionScreen } from '../screens/SubscriptionScreen';
import { BookmarksScreen } from '../screens/BookmarksScreen';
import { ContactSupportScreen } from '../screens/ContactSupportScreen';
import { CurrentAffairsDetailScreen } from '../screens/CurrentAffairsDetailScreen';
import { RajasthanGkScreen } from '../screens/RajasthanGkScreen';
import { RajasthanGkDetailScreen } from '../screens/RajasthanGkDetailScreen';
import { MonthlyPdfsScreen } from '../screens/MonthlyPdfsScreen';
import { BlogsScreen } from '../screens/BlogsScreen';
import { BlogDetailScreen } from '../screens/BlogDetailScreen';
import { TestimonialsScreen } from '../screens/TestimonialsScreen';
import { AdmitCardScreen } from '../screens/AdmitCardScreen';
import { StaticInfoScreen } from '../screens/StaticInfoScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="Splash" component={SplashScreen} />
      <Stack.Screen name="MainTabs" component={BottomTabNavigator} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="Otp" component={OtpScreen} />
      <Stack.Screen name="ExamCategoryDetail" component={ExamCategoryDetailScreen} />
      <Stack.Screen name="ExamTypeDetail" component={ExamTypeDetailScreen} />
      <Stack.Screen name="TestSeriesCatalog" component={TestSeriesCatalogScreen} />
      <Stack.Screen name="ExamDetail" component={ExamDetailScreen} />
      <Stack.Screen name="WaitingRoom" component={WaitingRoomScreen} />
      <Stack.Screen name="LiveExam" component={LiveExamScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="TestResult" component={TestResultScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="ExamDetailedReport" component={ExamDetailedReportScreen} />
      <Stack.Screen name="SolutionsReview" component={SolutionsReviewScreen} />
      <Stack.Screen name="Dashboard" component={DashboardScreen} />
      <Stack.Screen name="PreviousPapers" component={PreviousPapersScreen} />
      <Stack.Screen name="AllIndiaExams" component={AllIndiaExamsScreen} />
      <Stack.Screen name="Subscription" component={SubscriptionScreen} />
      <Stack.Screen name="Bookmarks" component={BookmarksScreen} />
      <Stack.Screen name="ContactSupport" component={ContactSupportScreen} />
      <Stack.Screen name="CurrentAffairsDetail" component={CurrentAffairsDetailScreen} />
      <Stack.Screen name="RajasthanGk" component={RajasthanGkScreen} />
      <Stack.Screen name="RajasthanGkDetail" component={RajasthanGkDetailScreen} />
      <Stack.Screen name="MonthlyPdfs" component={MonthlyPdfsScreen} />
      <Stack.Screen name="Blogs" component={BlogsScreen} />
      <Stack.Screen name="BlogDetail" component={BlogDetailScreen} />
      <Stack.Screen name="Testimonials" component={TestimonialsScreen} />
      <Stack.Screen name="AdmitCard" component={AdmitCardScreen} />
      <Stack.Screen name="StaticInfo" component={StaticInfoScreen} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
    </Stack.Navigator>
  );
};

export default RootNavigator;
