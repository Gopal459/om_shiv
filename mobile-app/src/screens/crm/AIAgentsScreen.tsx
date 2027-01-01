import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'AIAgents'>;

export const AIAgentsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="AI Agents & HITL"
    subtitle="Agents control, approvals & Propira Guide"
    description="Monitor AI agents, review HITL approvals, and manage Propira Guide."
    showBack
    navigation={navigation}
  />
);

export default AIAgentsScreen;
