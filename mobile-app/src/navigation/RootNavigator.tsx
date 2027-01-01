import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { SplashScreen } from '../screens/SplashScreen';
import { AdminLoginScreen } from '../screens/auth/AdminLoginScreen';
import { BottomTabNavigator } from './BottomTabNavigator';
import { LeadDetailScreen } from '../screens/crm/LeadDetailScreen';
import { PropertyFormScreen } from '../screens/crm/PropertyFormScreen';
import { PropertyVerificationScreen } from '../screens/crm/PropertyVerificationScreen';
import { RecycleBinScreen } from '../screens/crm/RecycleBinScreen';
import { WebsiteFormsScreen } from '../screens/crm/WebsiteFormsScreen';
import { SiteVisitsScreen } from '../screens/crm/SiteVisitsScreen';
import { WhatsAppInboxScreen } from '../screens/crm/WhatsAppInboxScreen';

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
    </Stack.Navigator>
  );
};

export default RootNavigator;
