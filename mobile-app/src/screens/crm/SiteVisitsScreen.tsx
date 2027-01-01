import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const SiteVisitsScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Site Visits"
    subtitle="Schedule & Outcomes"
    description="Track scheduled property visits, send reminders, and record outcomes."
    showBack
    navigation={navigation}
  />
);

export default SiteVisitsScreen;
