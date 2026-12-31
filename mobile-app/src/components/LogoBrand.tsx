/**
 * LogoBrand - Official propira brand logo components
 * Uses the exact transparent cropped logo from the design system.
 */
import React from 'react';
import { View, Image, StyleSheet } from 'react-native';

interface LogoBrandProps {
  /** Size preset: 'sm' = app header, 'md' = auth cards, 'lg' = splash screen */
  size?: 'sm' | 'md' | 'lg';
  logoWidth?: number;
  logoHeight?: number;
}

const SIZE_MAP = {
  sm: { width: 152, height: 40 },
  md: { width: 210, height: 55 },
  lg: { width: 268, height: 70 },
};

export const LogoBrand: React.FC<LogoBrandProps> = ({
  size = 'md',
  logoWidth,
  logoHeight,
}) => {
  const dims = SIZE_MAP[size];
  return (
    <View style={styles.container}>
      <Image
        source={require('../assets/logo_header.png')}
        style={{ width: logoWidth ?? dims.width, height: logoHeight ?? dims.height }}
        resizeMode="contain"
      />
    </View>
  );
};

interface LogoIconProps {
  size?: number;
}

export const LogoIcon: React.FC<LogoIconProps> = ({ size = 110 }) => (
  <Image
    source={require('../assets/logo_icon.png')}
    style={{ width: size, height: size, borderRadius: size * 0.22 }}
    resizeMode="contain"
  />
);

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default LogoBrand;
