import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Projects'>;

export const ProjectsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Builder Projects"
    subtitle="Launches, towers & enquiries"
    description="Builder projects directory and project enquiries workspace."
    showBack
    navigation={navigation}
  />
);

export default ProjectsScreen;
