import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { SplashScreen } from '../screens/SplashScreen';
import { AdminLoginScreen } from '../screens/auth/AdminLoginScreen';
import { BottomTabNavigator } from './BottomTabNavigator';
import { NotificationsScreen } from '../screens/crm/NotificationsScreen';
import { LeadDetailScreen } from '../screens/crm/LeadDetailScreen';
import { PropertyFormScreen } from '../screens/crm/PropertyFormScreen';
import { PropertyVerificationScreen } from '../screens/crm/PropertyVerificationScreen';
import { RecycleBinScreen } from '../screens/crm/RecycleBinScreen';
import { WebsiteFormsScreen } from '../screens/crm/WebsiteFormsScreen';
import { SiteVisitsScreen } from '../screens/crm/SiteVisitsScreen';
import { WhatsAppInboxScreen } from '../screens/crm/WhatsAppInboxScreen';
import { ProjectsScreen } from '../screens/crm/ProjectsScreen';
import { ProjectLeadsScreen } from '../screens/crm/ProjectLeadsScreen';
import { FranchiseScreen } from '../screens/crm/FranchiseScreen';
import { CPPortalScreen } from '../screens/crm/CPPortalScreen';
import { StaffScreen } from '../screens/crm/StaffScreen';
import { AIAgentsScreen } from '../screens/crm/AIAgentsScreen';
import { UsersScreen } from '../screens/crm/UsersScreen';
import { BlogsScreen } from '../screens/crm/BlogsScreen';
import { InformationCmsScreen } from '../screens/crm/InformationCmsScreen';
import { MastersSettingsScreen } from '../screens/crm/MastersSettingsScreen';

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
      <Stack.Screen name="Login" component={AdminLoginScreen} />
      <Stack.Screen name="MainTabs" component={BottomTabNavigator} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="LeadDetail" component={LeadDetailScreen} />
      <Stack.Screen name="PropertyForm" component={PropertyFormScreen} />
      <Stack.Screen
        name="PropertyVerification"
        component={PropertyVerificationScreen}
      />
      <Stack.Screen name="RecycleBin" component={RecycleBinScreen} />
      <Stack.Screen name="WebsiteForms" component={WebsiteFormsScreen} />
      <Stack.Screen name="SiteVisits" component={SiteVisitsScreen} />
      <Stack.Screen name="WhatsAppInbox" component={WhatsAppInboxScreen} />
      <Stack.Screen name="Projects" component={ProjectsScreen} />
      <Stack.Screen name="ProjectLeads" component={ProjectLeadsScreen} />
      <Stack.Screen name="Franchise" component={FranchiseScreen} />
      <Stack.Screen name="CPPortal" component={CPPortalScreen} />
      <Stack.Screen name="Staff" component={StaffScreen} />
      <Stack.Screen name="AIAgents" component={AIAgentsScreen} />
      <Stack.Screen name="Users" component={UsersScreen} />
      <Stack.Screen name="Blogs" component={BlogsScreen} />
      <Stack.Screen name="InformationCms" component={InformationCmsScreen} />
      <Stack.Screen name="MastersSettings" component={MastersSettingsScreen} />
    </Stack.Navigator>
  );
};

export default RootNavigator;
