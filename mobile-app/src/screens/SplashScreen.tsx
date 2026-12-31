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
import { useBookmarksStore } from '../store/useBookmarksStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { useHomeStore } from '../store/useHomeStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const LOGO_WIDTH = Math.min(SCREEN_W * 0.78, 305);
const LOGO_HEIGHT = Math.round(LOGO_WIDTH * (714 / 1255));

interface SplashScreenProps {
  navigation: any;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { setAuth, continueAsGuest, hydrateAuth } = useAuthStore();
  const hydrateBookmarks = useBookmarksStore((s) => s.hydrate);
  const hydrateLang = useLanguageStore((s) => s.hydrateLang);
  const hydrateHomeCache = useHomeStore((s) => s.hydrateHomeCache);
  const fetchHomeData = useHomeStore((s) => s.fetchHomeData);

  // Choreographed entrance animations
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const logoTranslateY = useRef(new Animated.Value(20)).current;
  const logoFloat = useRef(new Animated.Value(0)).current;
  const shimmerX = useRef(new Animated.Value(-1)).current;

  const fortOpacity = useRef(new Animated.Value(0)).current;
  const fortScale = useRef(new Animated.Value(1.09)).current;
  const fortTranslateY = useRef(new Animated.Value(28)).current;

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
      // Immediately start hydrating cache, language, bookmarks & preloading Home APIs in parallel
      hydrateHomeCache();
      const preloadPromise = fetchHomeData({ silent: true });

      const authPromise = hydrateAuth().then(async (savedToken) => {
        if (!savedToken) return false;
        try {
          const res = await apiClient.get(ENDPOINTS.AUTH.ME);
          if (mounted && res.data) {
            setAuth(savedToken, res.data);
            return true;
          }
        } catch {
          // Expired token -> fall back to guest browsing
        }
        return false;
      });

      const minSplashDelay = new Promise((res) => setTimeout(res, 2100));
      const cappedPreload = Promise.race([
        preloadPromise,
        new Promise((res) => setTimeout(res, 2300)),
      ]);

      const [isLoggedIn] = await Promise.all([
        authPromise,
        hydrateBookmarks(),
        hydrateLang(),
        cappedPreload,
        minSplashDelay,
      ]);

      if (!mounted) return;

      if (!isLoggedIn) {
        continueAsGuest();
      }
      transitionOut(() => navigation.replace('MainTabs'));
    };

    bootstrap();
    return () => {
      mounted = false;
    };
  }, [
    navigation,
    setAuth,
    continueAsGuest,
    hydrateAuth,
    hydrateBookmarks,
    hydrateLang,
    hydrateHomeCache,
    fetchHomeData,
    screenOpacity,
  ]);

  const shimmerTranslateX = shimmerX.interpolate({
    inputRange: [-1, 1],
    outputRange: [-LOGO_WIDTH * 1.1, LOGO_WIDTH * 1.1],
  });

  const scenicHeight = Math.round(SCREEN_H * 0.49);
  const waveHeight = 195;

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

      {/* Bottom Half: Rajasthan Palace Panorama + Seamless White Fade + Dual Sweeping Waves */}
      <View style={[styles.bottomScenicWrap, { height: scenicHeight }]}>
        {/* Animated Rajasthan Fort / Palace Image */}
        <Animated.Image
          source={require('../assets/rajasthan_palace.jpg')}
          style={[
            styles.fortImage,
            {
              opacity: fortOpacity,
              transform: [
                { translateY: fortTranslateY },
                { scale: fortScale },
              ],
            },
          ]}
          resizeMode="cover"
        />

        {/* Seamless White Top Fade so Domes Emerge Naturally from White Background */}
        <View style={styles.topWhiteFade} pointerEvents="none">
          <Svg width={SCREEN_W} height={95} viewBox="0 0 390 95" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="skyFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                <Stop offset="0.38" stopColor="#FFFFFF" stopOpacity="0.88" />
                <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0.35" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="390" height="95" fill="url(#skyFade)" />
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
          <Svg width={SCREEN_W + 24} height={waveHeight} viewBox="0 0 414 195" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="orangeRibbon" x1="0" y1="0.5" x2="1" y2="0.1">
                <Stop offset="0" stopColor="#1E1E1E" />
                <Stop offset="0.55" stopColor="#334155" />
                <Stop offset="1" stopColor="#475569" />
              </LinearGradient>
            </Defs>
            <Path
              d="M110 112 Q255 62 414 16 L414 195 L90 195 Z"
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
          <Svg width={SCREEN_W + 24} height={waveHeight} viewBox="0 0 414 195" preserveAspectRatio="none">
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
              d="M0 16 Q135 58 265 92 T414 108 L414 195 L0 195 Z"
              fill="url(#skyBlueRibbon)"
            />
            {/* Glossy foreground deep Propira red wave */}
            <Path
              d="M0 64 Q125 46 250 74 T414 82 L414 195 L0 195 Z"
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
    width: '100%',
    height: '82%',
    marginTop: 8,
  },
  topWhiteFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 95,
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
