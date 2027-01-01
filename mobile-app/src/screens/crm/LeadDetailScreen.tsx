import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const LeadDetailScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Lead Details"
    subtitle="Activity & Stage Actions"
    description="Full lead profile, call logs, WhatsApp actions, and stage updates."
    showBack
    navigation={navigation}
  />
);

export default LeadDetailScreen;
