import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { colors } from '../../theme/colors';

export type StatusTone =
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'purple'
  | 'neutral';

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  size?: 'sm' | 'md';
  showDot?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

const TONE_PALETTE: Record<StatusTone, { bg: string; text: string; border: string; dot: string }> = {
  primary: {
    bg: '#FEF2F2',
    text: colors.primary,
    border: '#FECACA',
    dot: colors.primary,
  },
  success: {
    bg: '#F0FDF4',
    text: '#15803D',
    border: '#BBF7D0',
    dot: colors.success,
  },
  warning: {
    bg: '#FFFBEB',
    text: '#B45309',
    border: '#FDE68A',
    dot: colors.gold,
  },
  danger: {
    bg: '#FEF2F2',
    text: '#B91C1C',
    border: '#FECACA',
    dot: colors.primary,
  },
  info: {
    bg: '#EFF6FF',
    text: '#1D4ED8',
    border: '#BFDBFE',
    dot: '#2563EB',
  },
  purple: {
    bg: '#F5F3FF',
    text: '#6D28D9',
    border: '#DDD6FE',
    dot: colors.review,
  },
  neutral: {
    bg: '#F1F5F9',
    text: colors.textSecondary,
    border: colors.border,
    dot: colors.textMuted,
  },
};

const STATUS_TONE_MAP: Record<string, StatusTone> = {
  approved: 'success',
  verified: 'success',
  active: 'success',
  converted: 'success',
  won: 'success',
  completed: 'success',
  done: 'success',
  sent: 'success',
  delivered: 'success',
  read: 'success',
  qualified: 'success',
  published: 'success',

  pending: 'warning',
  scheduled: 'warning',
  in_progress: 'warning',
  follow_up: 'warning',
  callback: 'warning',
  negotiation: 'warning',
  review: 'warning',
  queued: 'warning',
  rescheduled: 'warning',

  rejected: 'danger',
  lost: 'danger',
  failed: 'danger',
  cancelled: 'danger',
  canceled: 'danger',
  overdue: 'danger',
  blocked: 'danger',
  hot: 'danger',
  deleted: 'danger',

  new: 'info',
  open: 'info',
  contacted: 'info',
  site_visit: 'info',
  assigned: 'info',
  warm: 'info',

  vip: 'purple',
  featured: 'purple',
  ai: 'purple',

  urgent: 'primary',
  priority: 'primary',
};

export function resolveStatusTone(label: string): StatusTone {
  const normalized = label.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return STATUS_TONE_MAP[normalized] ?? 'neutral';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone,
  size = 'md',
  showDot = true,
  style,
  textStyle,
}) => {
  const resolvedTone = tone ?? resolveStatusTone(label);
  const palette = TONE_PALETTE[resolvedTone];
  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        isSmall ? styles.badgeSm : styles.badgeMd,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      {showDot ? <View style={[styles.dot, { backgroundColor: palette.dot }]} /> : null}
      <Text
        style={[
          styles.text,
          isSmall ? styles.textSm : styles.textMd,
          { color: palette.text },
          textStyle,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 9999,
    borderWidth: 1,
    gap: 5,
  },
  badgeSm: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeMd: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontWeight: '600',
  },
  textSm: {
    fontSize: 11,
  },
  textMd: {
    fontSize: 12,
  },
});

export default StatusBadge;
