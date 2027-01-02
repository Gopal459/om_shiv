import React, { useEffect, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import {
  DashboardTabIcon,
  LeadsTabIcon,
  PipelineTabIcon,
  PropertiesTabIcon,
  MoreTabIcon,
} from '../components/CrmIcons';
import { getTabBarMeta } from './tabBarHelpers';

interface TabIconRendererProps {
  routeName: string;
  focused: boolean;
}

const renderTabIcon = ({ routeName, focused }: TabIconRendererProps) => {
  const size = 20;
  const color = focused ? '#FFFFFF' : '#1E293B';
  const innerColor = '#B51419';

  switch (routeName) {
    case 'DashboardTab':
      return (
        <DashboardTabIcon
          size={size}
          color={color}
          filled={focused}
          innerColor={innerColor}
        />
      );
    case 'LeadsTab':
      return <LeadsTabIcon size={size} color={color} filled={false} />;
    case 'OpportunitiesTab':
      return <PipelineTabIcon size={size} color={color} filled={false} />;
    case 'PropertiesTab':
      return (
        <PropertiesTabIcon
          size={size}
          color={color}
          filled={false}
          innerColor={innerColor}
        />
      );
    case 'MoreTab':
    default:
      return <MoreTabIcon size={size} color={color} filled={focused} />;
  }
};

interface TabItemProps {
  routeName: string;
  label: string;
  gradientColors: [string, string];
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
      friction: 8,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [isFocused, focusAnim]);

  const capsuleScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  const gradId = `tabCapsule-${routeName}`;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel || label}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.82}
      style={[styles.tabButton, isFocused && styles.tabButtonActiveFlex]}
    >
      <Animated.View
        style={[
          styles.capsuleContainer,
          isFocused && styles.capsuleContainerActive,
          isFocused && { transform: [{ scale: capsuleScale }] },
        ]}
      >
        {isFocused ? (
          <View style={styles.activeCapsuleClip}>
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFillObject}>
              <Defs>
                <LinearGradient id={gradId} x1="0" y1="0" x2="0.2" y2="1">
                  <Stop offset="0" stopColor={gradientColors[0]} />
                  <Stop offset="1" stopColor={gradientColors[1]} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" rx="16" fill={`url(#${gradId})`} />
            </Svg>
          </View>
        ) : null}

        <View style={styles.iconWrap}>
          {renderTabIcon({ routeName, focused: isFocused })}
        </View>

        <Animated.Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[styles.label, isFocused ? styles.labelActive : styles.labelInactive]}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </TouchableOpacity>
  );
};

export const CustomTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.outerWrapper, { paddingBottom: bottomPad }]}>
      <View style={styles.floatingDock}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const meta = getTabBarMeta(route.name);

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
    backgroundColor: '#F5F6F8',
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#EAEEF3',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 10,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButtonActiveFlex: {
    flex: 1.18,
  },
  capsuleContainer: {
    width: '100%',
    minHeight: 54,
    borderRadius: 16,
    paddingVertical: 7,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  capsuleContainerActive: {
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 5,
  },
  activeCapsuleClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
    overflow: 'hidden',
  },
  iconWrap: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10.5,
    marginTop: 3,
    letterSpacing: -0.15,
    textAlign: 'center',
  },
  labelActive: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  labelInactive: {
    fontWeight: '500',
    color: '#334155',
  },
});

export default CustomTabBar;
