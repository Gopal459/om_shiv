import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const OpportunitiesScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Opportunities"
    subtitle="Sales Pipeline"
    description="Today, open, missed, in-progress, and closed deal opportunities."
    navigation={navigation}
  />
);

export default OpportunitiesScreen;
