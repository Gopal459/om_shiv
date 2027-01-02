import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import {
  TestSeriesActionIcon,
  PrevPapersActionIcon,
  DailyQuizActionIcon,
  CurrentAffairsActionIcon,
} from '../Icons';

export interface QuickActionItem {
  id: string;
  title: string;
  icon: string;
  color: string;
  bgColor: string;
  targetScreen: string;
}

export const getQuickActionsConfig = (): QuickActionItem[] => [
  {
    id: 'test-series',
    title: 'Test Series',
    icon: 'test-series',
    color: '#FFFFFF',
    bgColor: '#2B7FFF', // Solid Vibrant Blue matching Screen 2
    targetScreen: 'TestSeriesCatalog',
  },
  {
    id: 'pyp',
    title: 'Previous Papers',
    icon: 'pyp',
    color: '#FFFFFF',
    bgColor: '#EF5350', // Solid Coral Red matching Screen 2
    targetScreen: 'PreviousPapers',
  },
  {
    id: 'daily-quiz',
    title: 'Daily Quiz',
    icon: 'daily-quiz',
    color: '#FFFFFF',
    bgColor: '#14B8A6', // Solid Teal Green matching Screen 2
    targetScreen: 'QuizTab',
  },
  {
    id: 'current-affairs',
    title: 'Current Affairs',
    icon: 'current-affairs',
    color: '#FFFFFF',
    bgColor: '#D7191F', // Solid Royal Blue matching Screen 2
    targetScreen: 'CurrentAffairsTab',
  },
];

const renderActionIcon = (id: string) => {
  switch (id) {
    case 'test-series':
      return <TestSeriesActionIcon size={25} color="#FFFFFF" />;
    case 'pyp':
      return <PrevPapersActionIcon size={25} color="#FFFFFF" />;
    case 'daily-quiz':
      return <DailyQuizActionIcon size={25} color="#FFFFFF" />;
    case 'current-affairs':
    default:
      return <CurrentAffairsActionIcon size={25} color="#FFFFFF" />;
  }
};

interface QuickActionsProps {
  onNavigate: (screen: string) => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({ onNavigate }) => {
  const actions = getQuickActionsConfig();

  return (
    <View style={styles.container}>
      {actions.map((act) => (
        <TouchableOpacity
          key={act.id}
          activeOpacity={0.82}
          onPress={() => onNavigate(act.targetScreen)}
          style={styles.actionCard}
        >
          <View style={[styles.iconBox, { backgroundColor: act.bgColor }]}>
            {renderActionIcon(act.id)}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {act.title}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 14,
  },
  actionCard: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 3,
  },
  iconBox: {
    width: 54,
    height: 54,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 4,
  },
  title: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
    lineHeight: 14,
  },
});

export default QuickActions;
