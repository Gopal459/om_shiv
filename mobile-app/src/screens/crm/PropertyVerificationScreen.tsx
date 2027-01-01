import React from 'react';
import { PlaceholderScreen } from './PlaceholderScreen';

export const PropertyVerificationScreen: React.FC<any> = ({ navigation }) => (
  <PlaceholderScreen
    title="Property Verifications"
    subtitle="7-Step Field Verification"
    description="Assign verifiers, log owner calls, upload documents, and approve listings."
    showBack
    navigation={navigation}
  />
);

export default PropertyVerificationScreen;
