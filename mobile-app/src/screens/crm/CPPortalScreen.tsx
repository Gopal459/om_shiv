import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'CPPortal'>;

export const CPPortalScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Channel Partner Portal"
    subtitle="Registered clients, listings & commissions"
    description="Self-service portal for channel partners to register clients and submit listings."
    showBack
    navigation={navigation}
  />
);

export default CPPortalScreen;
