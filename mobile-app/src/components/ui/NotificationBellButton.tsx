import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import * as ReactNavigation from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { colors } from '../../theme/colors';
import { BellIcon } from '../Icons';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/useAuthStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { NotificationService } from '../../services/NotificationService';

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  if (count > 99) {
    return '99+';
  }
  return String(Math.floor(count));
}

export interface NotificationBellButtonProps {
  tintColor?: string;
  badgeBorderColor?: string;
  style?: StyleProp<ViewStyle>;
}

const HAS_USE_NAVIGATION = typeof ReactNavigation.useNavigation === 'function';

export const NotificationBellButton: React.FC<NotificationBellButtonProps> = ({
  tintColor = colors.textPrimary,
  badgeBorderColor = colors.card,
  style,
}) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const navigation = HAS_USE_NAVIGATION
    ? ReactNavigation.useNavigation<NativeStackNavigationProp<RootStackParamList>>()
    : null;

  if (!isAuthenticated) {
    return null;
  }

  const badgeText = formatUnreadBadge(unreadCount);

  const handlePress = () => {
    if (navigation && typeof (navigation as any).navigate === 'function') {
      (navigation as any).navigate('Notifications');
    } else {
      NotificationService.navigateToTarget({ name: 'Notifications' });
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={handlePress}
      style={[styles.button, style]}
      accessibilityRole="button"
      accessibilityLabel={
        badgeText ? `Notifications, ${unreadCount} unread` : 'Notifications'
      }
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <BellIcon size={20} color={tintColor} />
      {badgeText ? (
        <View style={[styles.badge, { borderColor: badgeBorderColor }]}>
          <Text style={styles.badgeText} numberOfLines={1}>
            {badgeText}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.textWhite,
    fontSize: 9.5,
    fontWeight: '800',
    lineHeight: 12,
    textAlign: 'center',
  },
});

export default NotificationBellButton;
