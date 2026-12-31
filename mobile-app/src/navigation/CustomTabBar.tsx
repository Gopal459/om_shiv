import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import {
  HomeTabIcon,
  TestsTabIcon,
  QuizTabIcon,
  CurrentAffairsTabIcon,
  ProfileTabIcon,
} from '../components/Icons';
import { useLanguageStore } from '../store/useLanguageStore';
import { getTabBarMeta } from './tabBarHelpers';

interface TabIconRendererProps {
  routeName: string;
  focused: boolean;
}

const renderTabIcon = ({ routeName, focused }: TabIconRendererProps) => {
  const size = focused ? 19 : 20;
  const color = focused ? '#FFFFFF' : '#64748B';
  const innerColor = '#B51419';

  switch (routeName) {
    case 'HomeTab':
      return <HomeTabIcon size={size} color={color} filled={focused} />;
    case 'TestsTab':
      return <TestsTabIcon size={size} color={color} filled={focused} innerColor={innerColor} />;
    case 'QuizTab':
      return <QuizTabIcon size={size} color={color} filled={focused} innerColor={innerColor} />;
    case 'CurrentAffairsTab':
      return (
        <CurrentAffairsTabIcon
          size={size}
          color={color}
          filled={focused}
          innerColor={innerColor}
        />
      );
    case 'ProfileTab':
    default:
      return <ProfileTabIcon size={size} color={color} filled={focused} />;
  }
};

interface TabItemProps {
  routeName: string;
  label: string;
  gradientColors: [string, string];
  activeTint: string;
  isFocused: boolean;
  accessibilityLabel?: string;
  testID?: string;
  onPress: () => void;
  onLongPress: () => void;
}

const TabItem: React.FC<TabItemProps> = ({
  routeName,
  label,
  gradientColors,
  activeTint,
  isFocused,
  accessibilityLabel,
  testID,
  onPress,
  onLongPress,
}) => {
  const focusAnim = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(focusAnim, {
      toValue: isFocused ? 1 : 0,
      friction: 7,
      tension: 130,
      useNativeDriver: true,
    }).start();
  }, [isFocused, focusAnim]);

  const pillScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.82, 1],
  });

  const labelScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1.02],
  });

  const gradId = `tabPill-${routeName}`;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel || label}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.8}
      style={styles.tabButton}
    >
      <View style={styles.pillSlot}>
        {isFocused && (
          <Animated.View
            style={[
              styles.activePillShadow,
              {
                opacity: focusAnim,
                transform: [{ scale: pillScale }],
              },
            ]}
          >
            <View style={styles.activePillClip}>
              <Svg width={48} height={30} style={StyleSheet.absoluteFillObject}>
                <Defs>
                  <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={gradientColors[0]} />
                    <Stop offset="1" stopColor={gradientColors[1]} />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="48" height="30" rx="15" fill={`url(#${gradId})`} />
                <Rect
                  x="10"
                  y="2.2"
                  width="28"
                  height="1.6"
                  rx="0.8"
                  fill="rgba(255, 255, 255, 0.28)"
                />
              </Svg>
            </View>
          </Animated.View>
        )}

        <Animated.View style={{ transform: [{ scale: isFocused ? pillScale : 1 }] }}>
          {renderTabIcon({ routeName, focused: isFocused })}
        </Animated.View>
      </View>

      <Animated.Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        style={[
          styles.label,
          isFocused
            ? [styles.labelActive, { color: activeTint }]
            : styles.labelInactive,
          { transform: [{ scale: labelScale }] },
        ]}
      >
        {label}
      </Animated.Text>

      <View style={styles.indicatorRow}>
        {isFocused ? <View style={styles.activeDotBar} /> : null}
      </View>
    </TouchableOpacity>
  );
};

export const CustomTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const lang = useLanguageStore((s) => s.lang);
  const isHindi = lang === 'hi';
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.outerWrapper, { paddingBottom: bottomPad }]}>
      <View style={styles.floatingDock}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const meta = getTabBarMeta(route.name, isHindi);

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <TabItem
              key={route.key}
              routeName={route.name}
              label={meta.label}
              gradientColors={meta.gradientColors}
              activeTint={meta.activeTint}
              isFocused={isFocused}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    backgroundColor: '#F7F7F8',
    paddingHorizontal: 12,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#1E1E1E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 10,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  pillSlot: {
    width: 48,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  activePillShadow: {
    position: 'absolute',
    width: 48,
    height: 30,
    borderRadius: 15,
    shadowColor: '#D7191F',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  activePillClip: {
    width: 48,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
  },
  label: {
    fontSize: 9.5,
    marginTop: 4,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  labelActive: {
    fontWeight: '800',
  },
  labelInactive: {
    fontWeight: '600',
    color: '#64748B',
  },
  indicatorRow: {
    height: 3,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDotBar: {
    width: 14,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#D7191F',
  },
});

export default CustomTabBar;

