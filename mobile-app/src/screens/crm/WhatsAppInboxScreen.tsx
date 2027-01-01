import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const WhatsAppInboxScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="WhatsApp Inbox"
    subtitle="Team Messaging"
    description="View WhatsApp conversations, send replies, and monitor delivery status."
    showBack
    navigation={navigation}
  />
);

export default WhatsAppInboxScreen;
