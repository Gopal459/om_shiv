import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  Dimensions,
  Animated,
  Easing,
} from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../store/useAuthStore';
import { apiClient } from '../api/client';
import { ADMIN_ENDPOINTS } from '../api/endpoints';
import { AdminUser } from '../types/auth';
import { getHomeRouteForRole } from '../utils/permissions';

const { width: SCREEN_W } = Dimensions.get('window');
const LOGO_WIDTH = Math.min(SCREEN_W * 0.78, 305);
const LOGO_HEIGHT = Math.round(LOGO_WIDTH * (714 / 1255));
// Exact aspect ratio of the Alwar heritage panorama asset (1188 x 852) so full width displays without side cropping
const ALWAR_PANORAMA_ASPECT = 852 / 1188;

interface SplashScreenProps {
  navigation: any;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { setAuth, logout, hydrateAuth } = useAuthStore();

  // Choreographed entrance animations
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const logoTranslateY = useRef(new Animated.Value(20)).current;
  const logoFloat = useRef(new Animated.Value(0)).current;
  const shimmerX = useRef(new Animated.Value(-1)).current;

  const fortOpacity = useRef(new Animated.Value(0)).current;
  const fortScale = useRef(new Animated.Value(1.035)).current;
  const fortTranslateY = useRef(new Animated.Value(18)).current;

  const orangeWaveTranslateY = useRef(new Animated.Value(55)).current;
  const orangeWaveTranslateX = useRef(new Animated.Value(20)).current;
  const blueWaveTranslateY = useRef(new Animated.Value(68)).current;
  const blueWaveTranslateX = useRef(new Animated.Value(-16)).current;
  const waveOpacity = useRef(new Animated.Value(0)).current;

  const sloganOpacity = useRef(new Animated.Value(0)).current;
  const sloganTranslateY = useRef(new Animated.Value(18)).current;

  const dot1 = useRef(new Animated.Value(0.35)).current;
  const dot2 = useRef(new Animated.Value(0.35)).current;
  const dot3 = useRef(new Animated.Value(0.35)).current;

  // Run smooth entrance & ambient animations
  useEffect(() => {
    const entrance = Animated.parallel([
      // 1. Logo pop-in with gentle spring
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 620,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 7,
          tension: 52,
          useNativeDriver: true,
        }),
        Animated.timing(logoTranslateY, {
          toValue: 0,
          duration: 620,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),

      // 2. Rajasthan palace panorama fade & Ken Burns settle
      Animated.sequence([
        Animated.delay(160),
        Animated.parallel([
          Animated.timing(fortOpacity, {
            toValue: 1,
            duration: 760,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(fortScale, {
            toValue: 1,
            duration: 1450,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(fortTranslateY, {
            toValue: 0,
            duration: 780,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),

      // 3. Layered orange & royal-blue waves glide in
      Animated.sequence([
        Animated.delay(240),
        Animated.parallel([
          Animated.timing(waveOpacity, {
            toValue: 1,
            duration: 520,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(orangeWaveTranslateY, {
            toValue: 0,
            duration: 680,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(orangeWaveTranslateX, {
            toValue: 0,
            duration: 680,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(blueWaveTranslateY, {
            toValue: 0,
            duration: 740,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(blueWaveTranslateX, {
            toValue: 0,
            duration: 740,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),

      // 4. Footer slogan glide up
      Animated.sequence([
        Animated.delay(520),
        Animated.parallel([
          Animated.timing(sloganOpacity, {
            toValue: 1,
            duration: 520,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(sloganTranslateY, {
            toValue: 0,
            duration: 520,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    // Ambient logo gentle hover
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(logoFloat, {
          toValue: -5,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(logoFloat, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    // Subtle shimmer pass across the logo
    const shimmerAnim = Animated.sequence([
      Animated.delay(650),
      Animated.timing(shimmerX, {
        toValue: 1,
        duration: 850,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    ]);

    // Pulsing 3-dot loader
    const pulseDot = (val: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(val, {
            toValue: 1,
            duration: 380,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.35,
            duration: 380,
            useNativeDriver: true,
          }),
        ]),
      );

    const d1 = pulseDot(dot1, 0);
    const d2 = pulseDot(dot2, 160);
    const d3 = pulseDot(dot3, 320);

    entrance.start();
    floatLoop.start();
    shimmerAnim.start();
    d1.start();
    d2.start();
    d3.start();

    return () => {
      entrance.stop();
      floatLoop.stop();
      shimmerAnim.stop();
      d1.stop();
      d2.stop();
      d3.stop();
    };
  }, [
    logoOpacity,
    logoScale,
    logoTranslateY,
    logoFloat,
    shimmerX,
    fortOpacity,
    fortScale,
    fortTranslateY,
    waveOpacity,
    orangeWaveTranslateY,
    orangeWaveTranslateX,
    blueWaveTranslateY,
    blueWaveTranslateX,
    sloganOpacity,
    sloganTranslateY,
    dot1,
    dot2,
    dot3,
  ]);

  // Hydrate auth & navigate smoothly after splash animation completes
  useEffect(() => {
    let mounted = true;
    const transitionOut = (onDone: () => void) => {
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        if (mounted) onDone();
      });
    };

    const bootstrap = async () => {
      const authPromise: Promise<AdminUser | null> = hydrateAuth().then(async (savedToken) => {
        if (!savedToken) return null;
        try {
          const res = await apiClient.get(ADMIN_ENDPOINTS.AUTH.ME);
          const verifiedUser: AdminUser | null = res.data?.user || res.data || null;
          if (mounted && verifiedUser) {
            setAuth(savedToken, verifiedUser);
            return verifiedUser;
          }
        } catch {
          // Expired or invalid admin session -> clear stored credentials
          if (mounted) {
            logout();
          }
        }
        return null;
      });

      const minSplashDelay = new Promise((res) => setTimeout(res, 1800));

      const [verifiedUser] = await Promise.all([authPromise, minSplashDelay]);

      if (!mounted) return;

      if (!verifiedUser) {
        transitionOut(() => navigation.replace('Login'));
        return;
      }

      const homeRoute = getHomeRouteForRole(verifiedUser);
      transitionOut(() => {
        if (homeRoute === 'PropertyVerification') {
          navigation.reset({
            index: 1,
            routes: [{ name: 'MainTabs' }, { name: 'PropertyVerification' }],
          });
        } else if (homeRoute === 'CPPortal') {
          navigation.reset({
            index: 1,
            routes: [{ name: 'MainTabs' }, { name: 'CPPortal' }],
          });
        } else {
          navigation.replace('MainTabs');
        }
      });
    };

    bootstrap();
    return () => {
      mounted = false;
    };
  }, [navigation, setAuth, logout, hydrateAuth, screenOpacity]);

  const shimmerTranslateX = shimmerX.interpolate({
    inputRange: [-1, 1],
    outputRange: [-LOGO_WIDTH * 1.1, LOGO_WIDTH * 1.1],
  });

  const fortHeight = Math.round(SCREEN_W * ALWAR_PANORAMA_ASPECT);
  const waveHeight = 168;
  const fortBottomOffset = 98;
  const scenicHeight = fortHeight + fortBottomOffset;

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Top Pure White Branding Area */}
      <View style={[styles.topBrandArea, { paddingTop: insets.top + 18 }]}>
        <Animated.View
          style={[
            styles.logoContainer,
            {
              opacity: logoOpacity,
              transform: [
                { translateY: Animated.add(logoTranslateY, logoFloat) },
                { scale: logoScale },
              ],
            },
          ]}
        >
          <Animated.Image
            source={require('../assets/splash_logo.png')}
            style={{ width: LOGO_WIDTH, height: LOGO_HEIGHT }}
            resizeMode="contain"
          />
          {/* Subtle diagonal white sheen sweeping over the logo */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.logoShimmer,
              {
                transform: [
                  { translateX: shimmerTranslateX },
                  { rotate: '-20deg' },
                ],
              },
            ]}
          />
        </Animated.View>
      </View>

      {/* Bottom Half: Alwar Chhatri, City Palace & Sagar Lake Panorama + Seamless White Fade + Dual Sweeping Waves */}
      <View style={[styles.bottomScenicWrap, { height: scenicHeight }]}>
        {/* Animated Alwar Heritage Panorama (Full Width, Zero Horizontal Crop) */}
        <Animated.Image
          source={require('../assets/rajasthan_palace.jpg')}
          style={[
            styles.fortImage,
            {
              width: SCREEN_W,
              height: fortHeight,
              bottom: fortBottomOffset,
              opacity: fortOpacity,
              transform: [
                { translateY: fortTranslateY },
                { scale: fortScale },
              ],
            },
          ]}
          resizeMode="cover"
        />

        {/* Seamless White Top Fade so Sky & Hills Emerge Naturally from White Background */}
        <View style={styles.topWhiteFade} pointerEvents="none">
          <Svg width={SCREEN_W} height={48} viewBox="0 0 390 48" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="skyFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                <Stop offset="0.42" stopColor="#FFFFFF" stopOpacity="0.65" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="390" height="48" fill="url(#skyFade)" />
          </Svg>
        </View>

        {/* Sweeping Charcoal-Slate Back Wave (Right Side) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.waveLayer,
            {
              height: waveHeight,
              opacity: waveOpacity,
              transform: [
                { translateY: orangeWaveTranslateY },
                { translateX: orangeWaveTranslateX },
              ],
            },
          ]}
        >
          <Svg width={SCREEN_W + 24} height={waveHeight} viewBox="0 0 414 168" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="orangeRibbon" x1="0" y1="0.5" x2="1" y2="0.1">
                <Stop offset="0" stopColor="#1E1E1E" />
                <Stop offset="0.55" stopColor="#334155" />
                <Stop offset="1" stopColor="#475569" />
              </LinearGradient>
            </Defs>
            <Path
              d="M105 98 Q255 54 414 18 L414 168 L90 168 Z"
              fill="url(#orangeRibbon)"
            />
          </Svg>
        </Animated.View>

        {/* Sweeping Propira Crimson Foreground Waves */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.waveLayer,
            {
              height: waveHeight,
              opacity: waveOpacity,
              transform: [
                { translateY: blueWaveTranslateY },
                { translateX: blueWaveTranslateX },
              ],
            },
          ]}
        >
          <Svg width={SCREEN_W + 24} height={waveHeight} viewBox="0 0 414 168" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="skyBlueRibbon" x1="0" y1="0" x2="0.9" y2="0.8">
                <Stop offset="0" stopColor="#EF4444" />
                <Stop offset="0.55" stopColor="#D7191F" />
                <Stop offset="1" stopColor="#B51419" />
              </LinearGradient>
              <LinearGradient id="deepRoyalWave" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#D7191F" />
                <Stop offset="0.5" stopColor="#B51419" />
                <Stop offset="1" stopColor="#8E1014" />
              </LinearGradient>
            </Defs>
            {/* Left-to-right bright crimson ribbon sweep */}
            <Path
              d="M0 28 Q140 54 270 76 T414 88 L414 168 L0 168 Z"
              fill="url(#skyBlueRibbon)"
            />
            {/* Glossy foreground deep Propira red wave */}
            <Path
              d="M0 54 Q130 42 260 60 T414 66 L414 168 L0 168 Z"
              fill="url(#deepRoyalWave)"
            />
          </Svg>
        </Animated.View>

        {/* Footer Slogan + Subtle Animated Dots */}
        <Animated.View
          style={[
            styles.footerTextBox,
            {
              paddingBottom: Math.max(insets.bottom + 14, 24),
              opacity: sloganOpacity,
              transform: [{ translateY: sloganTranslateY }],
            },
          ]}
        >
          <Text style={styles.sloganLine}>Your Local</Text>
          <Text style={styles.sloganLine}>Property Expert</Text>

          <View style={styles.dotsRow}>
            <Animated.View style={[styles.dot, { opacity: dot1 }]} />
            <Animated.View style={[styles.dot, styles.dotOrange, { opacity: dot2 }]} />
            <Animated.View style={[styles.dot, { opacity: dot3 }]} />
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'space-between',
  },
  topBrandArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: '#FFFFFF',
    zIndex: 2,
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoShimmer: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 58,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  bottomScenicWrap: {
    width: '100%',
    position: 'relative',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  fortImage: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  topWhiteFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 48,
    zIndex: 2,
  },
  waveLayer: {
    position: 'absolute',
    left: -12,
    right: -12,
    bottom: 0,
    zIndex: 3,
  },
  footerTextBox: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 0,
    zIndex: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sloganLine: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.25,
    lineHeight: 25,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.22)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FCA5A5',
  },
  dotOrange: {
    width: 14,
    backgroundColor: '#FFFFFF',
  },
});

export default SplashScreen;
