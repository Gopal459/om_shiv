import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const WebsiteFormsScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Website Forms"
    subtitle="Callbacks, Problems & Inquiries"
    description="Manage incoming callback requests, reported issues, and website inquiries."
    showBack
    navigation={navigation}
  />
);

export default WebsiteFormsScreen;
