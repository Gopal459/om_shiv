import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const RecycleBinScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Recycle Bin"
    subtitle="Deleted Inventory"
    description="Review soft-deleted properties and restore listings to active inventory."
    showBack
    navigation={navigation}
  />
);

export default RecycleBinScreen;
