import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowRightIcon } from '../Icons';

interface HeroBannerProps {
  isHindi?: boolean;
  onPress?: () => void;
  onExploreExams?: () => void;
}

/**
 * Modern Animated Hero Section for HomeScreen
 * Preserves propira's Rajasthan scenic identity with crisp text legibility,
 * staggered entrance animations, Ken Burns background motion, live pulse badge,
 * glossy CTA sheen sweep, and a frosted live stats strip.
 */
export const HeroBanner: React.FC<HeroBannerProps> = ({
  isHindi = false,
  onPress,
  onExploreExams,
}) => {
  // Staggered entrance values
  const badgeAnim = useRef(new Animated.Value(0)).current;
  const titleAnim = useRef(new Animated.Value(0)).current;
  const subtitleAnim = useRef(new Animated.Value(0)).current;
  const chipsAnim = useRef(new Animated.Value(0)).current;
  const ctaAnim = useRef(new Animated.Value(0)).current;
  const statsAnim = useRef(new Animated.Value(0)).current;

  // Ambient loop values
  const bgScale = useRef(new Animated.Value(1)).current;
  const livePulse = useRef(new Animated.Value(0)).current;
  const ctaSheen = useRef(new Animated.Value(-1)).current;
  const ctaPressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const enter = (val: Animated.Value, delayMs: number) =>
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(val, {
          toValue: 1,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

    const entrance = Animated.parallel([
      enter(badgeAnim, 0),
      enter(titleAnim, 90),
      enter(subtitleAnim, 170),
      enter(chipsAnim, 240),
      enter(ctaAnim, 320),
      enter(statsAnim, 400),
    ]);

    const bgLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bgScale, {
          toValue: 1.05,
          duration: 5500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bgScale, {
          toValue: 1,
          duration: 5500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(livePulse, {
          toValue: 1,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(livePulse, {
          toValue: 0,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    const sheenLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(1400),
        Animated.timing(ctaSheen, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(2400),
        Animated.timing(ctaSheen, {
          toValue: -1,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

    entrance.start();
    bgLoop.start();
    pulseLoop.start();
    sheenLoop.start();

    return () => {
      entrance.stop();
      bgLoop.stop();
      pulseLoop.stop();
      sheenLoop.stop();
    };
  }, [
    badgeAnim,
    titleAnim,
    subtitleAnim,
    chipsAnim,
    ctaAnim,
    statsAnim,
    bgScale,
    livePulse,
    ctaSheen,
  ]);

  const handlePrimaryPressIn = () => {
    Animated.spring(ctaPressScale, {
      toValue: 0.96,
      friction: 7,
      tension: 120,
      useNativeDriver: true,
    }).start();
  };

  const handlePrimaryPressOut = () => {
    Animated.spring(ctaPressScale, {
      toValue: 1,
      friction: 6,
      tension: 100,
      useNativeDriver: true,
    }).start();
  };

  const slideUpStyle = (val: Animated.Value, distance = 14) => ({
    opacity: val,
    transform: [
      {
        translateY: val.interpolate({
          inputRange: [0, 1],
          outputRange: [distance, 0],
        }),
      },
    ],
  });

  const liveDotScale = livePulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1.35],
  });
  const liveDotOpacity = livePulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1],
  });
  const sheenTranslateX = ctaSheen.interpolate({
    inputRange: [-1, 1],
    outputRange: [-140, 220],
  });

  const checks = isHindi
    ? ['मॉक टेस्ट', 'पिछले प्रश्न पत्र', 'डेली क्विज़', 'करंट अफेयर्स', 'विस्तृत विश्लेषण']
    : ['Mock Tests', 'Previous Year Papers', 'Daily Quiz', 'Current Affairs', 'Detailed Analysis'];

  const heroStats = isHindi
    ? [
      { val: '5L+', lbl: 'अभ्यर्थी' },
      { val: '500+', lbl: 'मॉक टेस्ट' },
      { val: '4.9 ★', lbl: 'रेटिंग' },
    ]
    : [
      { val: '5L+', lbl: 'Aspirants' },
      { val: '500+', lbl: 'Mock Tests' },
      { val: '4.9 ★', lbl: 'Rating' },
    ];

  return (
    <View style={styles.section}>
      {/* Scenic Background Artwork with Subtle Ken Burns Motion */}
      <Animated.Image
        source={require('../../assets/website_hero_art.jpg')}
        style={[styles.bgImage, { transform: [{ scale: bgScale }] }]}
        resizeMode="cover"
      />

      {/* Multi-Stop Legibility Scrim (guarantees crisp text contrast over scenic image) */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="heroHorizontalScrim" x1="0" y1="0" x2="1" y2="0.18">
              <Stop offset="0" stopColor="#ECF5FF" stopOpacity="0.98" />
              <Stop offset="0.46" stopColor="#F2F8FF" stopOpacity="0.93" />
              <Stop offset="0.72" stopColor="#FFF5F5" stopOpacity="0.62" />
              <Stop offset="1" stopColor="#FEE2E2" stopOpacity="0.22" />
            </LinearGradient>
            <LinearGradient id="heroBottomScrim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="0.62" stopColor="#FFF5F5" stopOpacity="0.18" />
              <Stop offset="1" stopColor="#FEF2F2" stopOpacity="0.88" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#heroHorizontalScrim)" />
          <Rect x="0" y="0" width="100" height="100" fill="url(#heroBottomScrim)" />
        </Svg>
      </View>

      <View style={styles.inner}>
        {/* 1. Animated Top Gold Trust Pill with Live Pulsing Dot */}
        <Animated.View style={[styles.topBadge, slideUpStyle(badgeAnim, 10)]}>
          <Animated.View
            style={[
              styles.liveDot,
              { opacity: liveDotOpacity, transform: [{ scale: liveDotScale }] },
            ]}
          />
          <Text style={styles.topBadgeIcon}>🏆</Text>
          <Text style={styles.topBadgeText}>
            {isHindi
              ? 'आपका सरकारी नौकरी तैयारी पार्टनर'
              : 'Your Government Job Preparation Partner'}
          </Text>
        </Animated.View>

        {/* 2. Two-Tone Bold Editorial Headline */}
        <Animated.View style={slideUpStyle(titleAnim, 14)}>
          <Text style={styles.titleNavy}>
            {isHindi ? 'राजस्थान सरकारी' : 'Rajasthan Government'}
          </Text>
          <View style={styles.orangeTitleWrap}>
            <Text style={styles.titleOrange}>
              {isHindi ? 'परीक्षा टेस्ट सीरीज़' : 'Exam Test Series'}
            </Text>
            <View style={styles.titleAccentBar} />
          </View>
        </Animated.View>

        {/* 3. Constrained High-Contrast Subtitle */}
        <Animated.View style={[styles.subtitleBox, slideUpStyle(subtitleAnim, 12)]}>
          <Text style={styles.subtitle}>
            {isHindi
              ? 'बेहतर कल के लिए आज अभ्यास करें — आपकी सफलता यहीं से शुरू होती है!'
              : 'Practice Today for a Better Tomorrow — Your Success Starts Here!'}
          </Text>
        </Animated.View>

        {/* 4. Modern Frosted Feature Chips with Circular Emerald Checkmarks */}
        <Animated.View style={[styles.checksWrap, slideUpStyle(chipsAnim, 12)]}>
          {checks.map((label, idx) => (
            <View key={idx} style={styles.checkItem}>
              <View style={styles.checkCircle}>
                <Text style={styles.checkIcon}>✓</Text>
              </View>
              <Text style={styles.checkLabel}>{label}</Text>
            </View>
          ))}
        </Animated.View>

        {/* 5. Dual Modern CTA Row with Animated Glossy Sheen on Primary Button */}
        <Animated.View style={[styles.ctaRow, slideUpStyle(ctaAnim, 14)]}>
          <Animated.View
            style={[styles.primaryCtaWrap, { transform: [{ scale: ctaPressScale }] }]}
          >
            <TouchableOpacity
              activeOpacity={0.92}
              onPress={onPress}
              onPressIn={handlePrimaryPressIn}
              onPressOut={handlePrimaryPressOut}
              style={styles.primaryCta}
            >
              <View style={styles.primaryCtaContent}>
                <Text style={styles.primaryCtaText}>
                  {isHindi ? 'फ्री टेस्ट शुरू करें' : 'Start Free Test'}
                </Text>
                <ArrowRightIcon size={16} color="#FFFFFF" />
              </View>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.ctaSheen,
                  {
                    transform: [
                      { translateX: sheenTranslateX },
                      { rotate: '-22deg' },
                    ],
                  },
                ]}
              />
            </TouchableOpacity>
          </Animated.View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onExploreExams || onPress}
            style={styles.secondaryCta}
          >
            <Text style={styles.secondaryCtaText}>
              {isHindi ? 'सभी परीक्षाएं देखें' : 'Explore All Exams'}
            </Text>
          </TouchableOpacity>
        </Animated.View>

        {/* 6. Compact Frosted Trust Stats Strip */}
        <Animated.View style={[styles.statsStrip, slideUpStyle(statsAnim, 12)]}>
          {heroStats.map((st, idx) => (
            <React.Fragment key={st.lbl}>
              <View style={styles.statCol}>
                <Text style={styles.statVal}>{st.val}</Text>
                <Text style={styles.statLbl}>{st.lbl}</Text>
              </View>
              {idx < heroStats.length - 1 && <View style={styles.statDivider} />}
            </React.Fragment>
          ))}
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    backgroundColor: '#EDF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#DCEAFE',
    position: 'relative',
    overflow: 'hidden',
  },
  bgImage: {
    position: 'absolute',
    top: -6,
    right: -48,
    bottom: -6,
    width: '118%',
    height: '104%',
  },
  inner: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 18,
    zIndex: 2,
  },
  topBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    gap: 6,
    marginBottom: 12,
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  topBadgeIcon: {
    fontSize: 13,
  },
  topBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  titleNavy: {
    fontSize: 27,
    fontWeight: '900',
    color: '#0A192F',
    lineHeight: 33,
    letterSpacing: -0.5,
  },
  orangeTitleWrap: {
    alignSelf: 'flex-start',
    marginBottom: 9,
  },
  titleOrange: {
    fontSize: 27,
    fontWeight: '900',
    color: '#D7191F',
    lineHeight: 33,
    letterSpacing: -0.5,
  },
  titleAccentBar: {
    width: 76,
    height: 3.5,
    borderRadius: 99,
    backgroundColor: '#FF8A00',
    marginTop: 4,
  },
  subtitleBox: {
    maxWidth: '84%',
    marginBottom: 13,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    lineHeight: 19.5,
  },
  checksWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 16,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  checkCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkIcon: {
    fontSize: 10,
    fontWeight: '900',
    color: '#059669',
  },
  checkLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  primaryCtaWrap: {
    flex: 1.05,
  },
  primaryCta: {
    backgroundColor: '#D7191F',
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#D7191F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 5,
  },
  primaryCtaContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  ctaSheen: {
    position: 'absolute',
    top: -16,
    bottom: -16,
    width: 34,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  secondaryCta: {
    flex: 1,
    height: 46,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1.3,
    borderColor: '#FECACA',
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  secondaryCtaText: {
    color: '#0A192F',
    fontSize: 13.5,
    fontWeight: '800',
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    paddingVertical: 9,
    paddingHorizontal: 8,
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 2,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 14.5,
    fontWeight: '900',
    color: '#0A192F',
  },
  statLbl: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },
});

export default HeroBanner;
