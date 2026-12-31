import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MainTabParamList } from './types';
import { HomeScreen } from '../screens/HomeScreen';
import { ExamsListScreen } from '../screens/ExamsListScreen';
import { DailyQuizScreen } from '../screens/DailyQuizScreen';
import { CurrentAffairsScreen } from '../screens/CurrentAffairsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { CustomTabBar } from './CustomTabBar';

const Tab = createBottomTabNavigator<MainTabParamList>();

export const BottomTabNavigator: React.FC = () => {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{ tabBarLabel: 'Home' }}
      />
      <Tab.Screen
        name="TestsTab"
        component={ExamsListScreen}
        options={{ tabBarLabel: 'Test Series' }}
      />
      <Tab.Screen
        name="QuizTab"
        component={DailyQuizScreen}
        options={{ tabBarLabel: 'Daily Quiz' }}
      />
      <Tab.Screen
        name="CurrentAffairsTab"
        component={CurrentAffairsScreen}
        options={{ tabBarLabel: 'Current Affairs' }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{ tabBarLabel: 'Profile' }}
      />
    </Tab.Navigator>
  );
};

export default BottomTabNavigator;
