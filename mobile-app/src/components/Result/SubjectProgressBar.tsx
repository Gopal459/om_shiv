import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { getPerformancePercentage } from './resultHelpers';

interface SubjectProgressBarProps {
  subject: string;
  scored: number;
  total: number;
  color?: string;
  icon?: string;
}

export const SubjectProgressBar: React.FC<SubjectProgressBarProps> = ({
  subject,
  scored,
  total,
  color = '#D7191F',
  icon = '📚',
}) => {
  const safeScored = typeof scored === 'number' && !isNaN(scored) ? Math.max(0, scored) : 0;
  const safeTotal = typeof total === 'number' && !isNaN(total) && total > 0 ? total : Math.max(1, safeScored);
  const percentage = getPerformancePercentage(safeScored, safeTotal);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.subjectRow}>
          <Text style={styles.icon}>{icon}</Text>
          <Text style={styles.subjectName}>{subject}</Text>
        </View>
        <Text style={styles.scoreText}>
          {safeScored} / {safeTotal}
        </Text>
      </View>

      {/* Progress Track */}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${percentage}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  subjectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  icon: {
    fontSize: 14,
  },
  subjectName: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  scoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
});

export default SubjectProgressBar;
