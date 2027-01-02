import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { TrophySvg } from '../Icons';

interface TrophyCelebrationProps {
  score: number;
  totalMarks: number;
  title?: string;
}

export const TrophyCelebration: React.FC<TrophyCelebrationProps> = ({ score, totalMarks, title }) => {
  const safeScore = typeof score === 'number' && !isNaN(score) ? score : 0;
  const safeTotal = typeof totalMarks === 'number' && !isNaN(totalMarks) && totalMarks > 0 ? totalMarks : 100;
  const pct = safeTotal > 0 ? (safeScore / safeTotal) * 100 : 0;

  const celebrationTitle =
    title ||
    (pct >= 80 ? 'Outstanding!' : pct >= 50 ? 'Good Effort!' : pct > 0 ? 'Good Start!' : 'Keep Practicing!');

  return (
    <View style={styles.container}>
      <TrophySvg size={108} />
      <Text style={styles.congrats}>{celebrationTitle}</Text>
      <Text style={styles.scoreText}>
        You scored <Text style={styles.scoreHighlight}>{safeScore}</Text> / {safeTotal}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  congrats: {
    fontSize: 23,
    fontWeight: '900',
    color: theme.colors.textPrimary,
    marginTop: 6,
  },
  scoreText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    marginTop: 5,
  },
  scoreHighlight: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.accent,
  },
});

export default TrophyCelebration;
