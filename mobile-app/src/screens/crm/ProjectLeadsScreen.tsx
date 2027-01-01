import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'ProjectLeads'>;

export const ProjectLeadsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Project Leads CRM"
    subtitle="Builder enquiries & follow-ups"
    description="Manage project-level leads, call logs, reschedules, and transfers."
    showBack
    navigation={navigation}
  />
);

export default ProjectLeadsScreen;
