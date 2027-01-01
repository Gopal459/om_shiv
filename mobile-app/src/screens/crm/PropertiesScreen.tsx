import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const PropertiesScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Properties"
    subtitle="Inventory Hub"
    description="Propira property inventory, listing status, and quick actions."
    navigation={navigation}
  />
);

export default PropertiesScreen;
