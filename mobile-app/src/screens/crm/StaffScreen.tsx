import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Staff'>;

export const StaffScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Staff & Access Rules"
    subtitle="Roster, roles, permissions & routing"
    description="Manage employees, RBAC roles, permission matrix, and lead assignment rules."
    showBack
    navigation={navigation}
  />
);

export default StaffScreen;
