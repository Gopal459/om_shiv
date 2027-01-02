import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { theme } from '../theme';

interface BadgeProps {
  label: string;
  variant?: 'primary' | 'accent' | 'success' | 'warning' | 'neutral';
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export const Badge: React.FC<BadgeProps> = ({ label, variant = 'primary', style, textStyle }) => {
  const getColors = () => {
    switch (variant) {
      case 'accent':
        return { bg: '#FEF2F2', text: theme.colors.accent, border: '#FECACA' };
      case 'success':
        return { bg: '#F0FDF4', text: theme.colors.success, border: '#BBF7D0' };
      case 'warning':
        return { bg: '#FEF2F2', text: theme.colors.warning, border: '#FECACA' };
      case 'neutral':
        return { bg: '#F1F5F9', text: theme.colors.textSecondary, border: '#E2E8F0' };
      case 'primary':
      default:
        return { bg: '#FEF2F2', text: theme.colors.primaryLight, border: '#FECACA' };
    }
  };

  const { bg, text, border } = getColors();

  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: border }, style]}>
      <Text style={[styles.text, { color: text }, textStyle]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default Badge;

