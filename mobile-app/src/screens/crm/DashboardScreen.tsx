import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const DashboardScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Dashboard"
    subtitle="Propira Admin CRM"
    description="Executive KPIs, leads funnel, and daily performance overview."
    navigation={navigation}
  />
);

export default DashboardScreen;
