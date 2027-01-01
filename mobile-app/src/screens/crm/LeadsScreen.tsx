import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const LeadsScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Leads"
    subtitle="Buyer, Rent & PG CRM"
    description="Lead pipeline, assignments, and follow-up management."
    navigation={navigation}
  />
);

export default LeadsScreen;
