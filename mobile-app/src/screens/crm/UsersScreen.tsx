import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Users'>;

export const UsersScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Registered Users"
    subtitle="Website buyers, owners & sellers"
    description="Directory of registered website buyers, tenants, owners, and builders."
    showBack
    navigation={navigation}
  />
);

export default UsersScreen;
