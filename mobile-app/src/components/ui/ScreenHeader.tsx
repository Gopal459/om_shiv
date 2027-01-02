import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { BackIcon, MenuIcon } from '../Icons';
import { useDrawerStore } from '../../store/useDrawerStore';
import { NotificationBellButton } from './NotificationBellButton';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  onMenuPress?: () => void;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  hideBell?: boolean;
  variant?: 'light' | 'brand';
  style?: ViewStyle;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  onMenuPress,
  leftAction,
  rightAction,
  hideBell = false,
  variant = 'light',
  style,
}) => {
  const insets = useSafeAreaInsets();
  const openDrawer = useDrawerStore((s) => s.open);
  const isBrand = variant === 'brand';
  const iconColor = isBrand ? colors.textWhite : colors.textPrimary;
  const handleMenuTap = onMenuPress ?? openDrawer;

  return (
    <View
      style={[
        styles.wrapper,
        isBrand ? styles.wrapperBrand : styles.wrapperLight,
        { paddingTop: insets.top },
        style,
      ]}
    >
      <View style={styles.row}>
        <View style={styles.sideSlot}>
          {leftAction ? (
            leftAction
          ) : showBack ? (
            <TouchableOpacity
              onPress={onBack}
              activeOpacity={0.75}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <BackIcon size={22} color={iconColor} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleMenuTap}
              activeOpacity={0.75}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Open menu"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MenuIcon size={22} color={iconColor} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.titleBlock}>
          <Text
            style={[styles.title, isBrand && styles.titleBrand]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.subtitle, isBrand && styles.subtitleBrand]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={[styles.sideSlot, styles.rightSlot]}>
          <View style={styles.rightActionsRow}>
            {!hideBell ? (
              <NotificationBellButton
                tintColor={iconColor}
                badgeBorderColor={isBrand ? colors.primary : colors.card}
              />
            ) : null}
            {rightAction}
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderBottomWidth: 1,
  },
  wrapperLight: {
    backgroundColor: colors.card,
    borderBottomColor: colors.border,
  },
  wrapperBrand: {
    backgroundColor: colors.primary,
    borderBottomColor: colors.primaryDark,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  sideSlot: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  rightSlot: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  rightActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  titleBrand: {
    color: colors.textWhite,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 1,
  },
  subtitleBrand: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
});

export default ScreenHeader;
