import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const PropertyFormScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Property Form"
    subtitle="Add or Edit Listing"
    description="Create or edit property listings with dynamic masters and media upload."
    showBack
    navigation={navigation}
  />
);

export default PropertyFormScreen;
