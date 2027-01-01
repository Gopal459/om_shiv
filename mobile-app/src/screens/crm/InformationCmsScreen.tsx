import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'InformationCms'>;

export const InformationCmsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Information & CMS"
    subtitle="Ad banners, feedback, testimonials & pages"
    description="Manage ad banners, verified feedback, testimonials, facilities, and CMS pages."
    showBack
    navigation={navigation}
  />
);

export default InformationCmsScreen;
