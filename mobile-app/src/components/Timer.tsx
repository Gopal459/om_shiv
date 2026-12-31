import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '../theme';

export const formatTimer = (seconds: number): string => {
  const safeSec = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
};

export const getTimerColor = (seconds: number): string => {
  if (seconds < 300) return theme.colors.warning; // Red (< 5m)
  if (seconds < 600) return theme.colors.accent;  // Orange (< 10m)
  return theme.colors.primaryLight;               // Blue
};

interface TimerProps {
  secondsRemaining: number;
}

export const Timer: React.FC<TimerProps> = ({ secondsRemaining }) => {
  const color = getTimerColor(secondsRemaining);
  const timeStr = formatTimer(secondsRemaining);

  return (
    <View style={[styles.container, { borderColor: color }]}>
      <Text style={styles.clockIcon}>⏱</Text>
      <Text style={[styles.timeText, { color }]}>{timeStr}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
  },
  clockIcon: {
    fontSize: 14,
  },
  timeText: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});

export default Timer;

