import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MainTabParamList } from './types';
import { DashboardScreen } from '../screens/crm/DashboardScreen';
import { LeadsScreen } from '../screens/crm/LeadsScreen';
import { OpportunitiesScreen } from '../screens/crm/OpportunitiesScreen';
import { PropertiesScreen } from '../screens/crm/PropertiesScreen';
import { MoreHubScreen } from '../screens/MoreHubScreen';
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
        name="DashboardTab"
        component={DashboardScreen}
        options={{ tabBarLabel: 'Dashboard' }}
      />
      <Tab.Screen
        name="LeadsTab"
        component={LeadsScreen}
        options={{ tabBarLabel: 'Leads' }}
      />
      <Tab.Screen
        name="OpportunitiesTab"
        component={OpportunitiesScreen}
        options={{ tabBarLabel: 'Pipeline' }}
      />
      <Tab.Screen
        name="PropertiesTab"
        component={PropertiesScreen}
        options={{ tabBarLabel: 'Properties' }}
      />
      <Tab.Screen
        name="MoreTab"
        component={MoreHubScreen}
        options={{ tabBarLabel: 'More' }}
      />
    </Tab.Navigator>
  );
};

export default BottomTabNavigator;
