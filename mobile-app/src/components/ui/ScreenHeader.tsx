import React, { useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  StatusBar,
  Platform,
} from 'react-native';
import * as ReactNavigation from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polygon, Text as SvgText } from 'react-native-svg';
import { colors } from '../../theme/colors';
import { BackIcon, MenuIcon } from '../Icons';
import { useDrawerStore } from '../../store/useDrawerStore';
import { NotificationBellButton } from './NotificationBellButton';

export const DARK_BRAND_BG = '#141C27';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  onMenuPress?: () => void;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  hideBell?: boolean;
  variant?: 'light' | 'brand' | 'darkBrand';
  /** Extra bottom space on darkBrand so a rounded white sheet can overlap cleanly */
  overlapBottomPad?: number;
  style?: ViewStyle;
}

const PropiraCompactDarkLogo: React.FC = () => (
  <Svg width={88} height={32} viewBox="0 0 230 78" fill="none">
    <Path
      d="M36 16V5H194V16"
      stroke="#CBD5E1"
      strokeWidth="4.4"
      strokeLinecap="square"
    />
    <SvgText
      x="10"
      y="43"
      fill="#E11D24"
      fontSize="31"
      fontWeight="900"
      letterSpacing="2.1"
    >
      PROPIRA
    </SvgText>
    <SvgText
      x="56"
      y="56"
      fill="#F8FAFC"
      fontSize="10.4"
      fontWeight="600"
      letterSpacing="0.15"
    >
      Your Local Property Expert
    </SvgText>
    <Path
      d="M36 50V72H82V63H196"
      stroke="#CBD5E1"
      strokeWidth="4.4"
      strokeLinecap="square"
    />
  </Svg>
);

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
  overlapBottomPad = 20,
  style,
}) => {
  const insets = useSafeAreaInsets();
  const openDrawer = useDrawerStore((s) => s.open);
  const isDarkBrand = variant === 'darkBrand';
  const isBrand = variant === 'brand';
  const isDarkTextBg = isBrand || isDarkBrand;
  const iconColor = isDarkTextBg ? colors.textWhite : colors.textPrimary;
  const handleMenuTap = onMenuPress ?? openDrawer;

  const useFocusOrMountEffect = ReactNavigation.useFocusEffect ?? useEffect;

  useFocusOrMountEffect(
    useCallback(() => {
      StatusBar.setBarStyle(isDarkTextBg ? 'light-content' : 'dark-content', true);
      if (Platform.OS === 'android') {
        const bg = isDarkBrand
          ? DARK_BRAND_BG
          : isBrand
            ? colors.primary
            : colors.card;
        StatusBar.setBackgroundColor(bg, true);
      }
    }, [isDarkBrand, isBrand, isDarkTextBg]),
  );

  if (isDarkBrand) {
    return (
      <View
        style={[
          styles.wrapperDarkBrand,
          { paddingTop: insets.top + 6, paddingBottom: overlapBottomPad },
          style,
        ]}
      >
        {/* Subtle bottom-right angled crimson architectural ribbon matching Dashboard hero */}
        <View pointerEvents="none" style={styles.darkRibbonWrap}>
          <Svg width={150} height={48} viewBox="0 0 150 48" fill="none">
            <Polygon points="28,48 150,10 150,34 86,48" fill="#D7191F" />
            <Polygon points="86,48 150,32 150,48" fill="#9E0F14" />
          </Svg>
        </View>

        <View style={styles.darkRow}>
          <View style={styles.darkLeftCluster}>
            {leftAction ? (
              leftAction
            ) : showBack ? (
              <TouchableOpacity
                onPress={onBack}
                activeOpacity={0.78}
                style={styles.darkGlassBtn}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <BackIcon size={19} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleMenuTap}
                activeOpacity={0.78}
                style={styles.darkGlassBtn}
                accessibilityRole="button"
                accessibilityLabel="Open menu"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MenuIcon size={19} color="#FFFFFF" />
              </TouchableOpacity>
            )}

            <View style={styles.darkLogoWrap}>
              <PropiraCompactDarkLogo />
            </View>

            <View style={styles.darkDivider} />

            <View style={styles.darkTitleCol}>
              <Text
                style={styles.darkTitle}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  style={styles.darkSubtitle}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.darkRightActions}>
            {!hideBell ? (
              <NotificationBellButton
                tintColor="#FFFFFF"
                badgeBorderColor={DARK_BRAND_BG}
                style={styles.darkBellBtn}
              />
            ) : null}
            {rightAction}
          </View>
        </View>
      </View>
    );
  }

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
  wrapperDarkBrand: {
    backgroundColor: DARK_BRAND_BG,
    position: 'relative',
    overflow: 'hidden',
  },
  darkRibbonWrap: {
    position: 'absolute',
    right: 0,
    bottom: 0,
  },
  darkRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 8,
  },
  darkLeftCluster: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  darkGlassBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkBellBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  darkLogoWrap: {
    marginLeft: 7,
  },
  darkDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginHorizontal: 8,
  },
  darkTitleCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  darkTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.25,
  },
  darkSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: '#CBD5E1',
    marginTop: 1,
  },
  darkRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 7,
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
