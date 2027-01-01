import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Franchise'>;

export const FranchiseScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Franchise & Partners"
    subtitle="Channel partners, outlets & payouts"
    description="Manage 4-tier channel partners, franchise outlets, deals, and claims."
    showBack
    navigation={navigation}
  />
);

export default FranchiseScreen;
