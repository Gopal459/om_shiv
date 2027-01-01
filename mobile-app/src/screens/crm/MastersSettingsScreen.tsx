import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'MastersSettings'>;

export const MastersSettingsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Masters, Docs & Settings"
    subtitle="Property schema, knowledge docs & audit logs"
    description="Configure dynamic property masters, knowledge documents, and system settings."
    showBack
    navigation={navigation}
  />
);

export default MastersSettingsScreen;
