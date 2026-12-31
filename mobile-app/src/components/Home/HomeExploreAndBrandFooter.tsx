import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import Svg, { Path, Rect, Line, Polygon } from 'react-native-svg';
import { theme } from '../../theme';

export interface ExploreCardConfig {
  id: 'blogs' | 'pricing' | 'pdfs';
  route: 'Blogs' | 'Subscription' | 'MonthlyPdfs';
  title: string;
  subtitle: string;
  ctaLabel: string;
  badge?: string;
  bg: string;
  border: string;
  iconBg: string;
  accentColor: string;
}

export const getExploreMoreCards = (isHindi = false): ExploreCardConfig[] => [
  {
    id: 'blogs',
    route: 'Blogs',
    title: isHindi ? 'एग्जाम ब्लॉग्स' : 'Exam Blogs',
    subtitle: isHindi ? 'रणनीति व टिप्स' : 'Strategy & Tips',
    ctaLabel: isHindi ? 'पढ़ें →' : 'Read →',
    bg: '#F8FAFF',
    border: '#FEE2E2',
    iconBg: '#D7191F',
    accentColor: '#B51419',
  },
  {
    id: 'pricing',
    route: 'Subscription',
    title: isHindi ? 'प्राइसिंग प्लान्स' : 'Pricing Plans',
    subtitle: isHindi ? 'ऑल एग्जाम पास' : 'All Exam Pass',
    ctaLabel: isHindi ? 'अनलॉक →' : 'Unlock →',
    badge: 'PRO',
    bg: '#FFF9F5',
    border: '#FECACA',
    iconBg: '#D7191F',
    accentColor: '#B51419',
  },
  {
    id: 'pdfs',
    route: 'MonthlyPdfs',
    title: isHindi ? 'मासिक PDFs' : 'Monthly PDFs',
    subtitle: isHindi ? 'करंट मैगज़ीन' : 'CA Magazines',
    ctaLabel: isHindi ? 'डाउनलोड →' : 'Get PDF →',
    bg: '#F3FCF8',
    border: '#A7F3D0',
    iconBg: '#059669',
    accentColor: '#047857',
  },
];

const ExploreIcon: React.FC<{ id: ExploreCardConfig['id'] }> = ({ id }) => {
  if (id === 'blogs') {
    return (
      <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
        <Path
          d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <Line x1="8" y1="8" x2="16" y2="8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        <Line x1="8" y1="12" x2="14" y2="12" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      </Svg>
    );
  }
  if (id === 'pricing') {
    return (
      <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
        <Polygon
          points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="3" width="16" height="18" rx="2.5" stroke="#FFFFFF" strokeWidth="2" />
      <Path d="M12 8v7M9 12.5L12 15.5l3-3" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
};

interface HomeExploreAndBrandFooterProps {
  isHindi?: boolean;
  onNavigate: (route: ExploreCardConfig['route']) => void;
}

export const HomeExploreAndBrandFooter: React.FC<HomeExploreAndBrandFooterProps> = ({
  isHindi = false,
  onNavigate,
}) => {
  const cards = getExploreMoreCards(isHindi);

  // Smooth native-driver animations for the oversized modern propira brand footer
  const shimmerX = useRef(new Animated.Value(-160)).current;
  const floatOrb = useRef(new Animated.Value(0)).current;
  const heartScale = useRef(new Animated.Value(1)).current;
  const livePulse = useRef(new Animated.Value(0.45)).current;
  const enterOpacity = useRef(new Animated.Value(0)).current;
  const enterY = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    const enterAnim = Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.timing(enterY, {
        toValue: 0,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    enterAnim.start();

    const shimmerAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerX, {
          toValue: 340,
          duration: 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(1400),
        Animated.timing(shimmerX, {
          toValue: -160,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );

    const orbAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(floatOrb, {
          toValue: 1,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatOrb, {
          toValue: 0,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const heartAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(heartScale, { toValue: 1.26, duration: 240, useNativeDriver: true }),
        Animated.timing(heartScale, { toValue: 1.0, duration: 220, useNativeDriver: true }),
        Animated.timing(heartScale, { toValue: 1.18, duration: 200, useNativeDriver: true }),
        Animated.timing(heartScale, { toValue: 1.0, duration: 240, useNativeDriver: true }),
        Animated.delay(1400),
      ])
    );

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(livePulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(livePulse, { toValue: 0.4, duration: 900, useNativeDriver: true }),
      ])
    );

    shimmerAnim.start();
    orbAnim.start();
    heartAnim.start();
    pulseAnim.start();

    return () => {
      enterAnim.stop();
      shimmerAnim.stop();
      orbAnim.stop();
      heartAnim.stop();
      pulseAnim.stop();
    };
  }, [enterOpacity, enterY, shimmerX, floatOrb, heartScale, livePulse]);

  const orbTopTranslate = floatOrb.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -10],
  });

  const orbBottomTranslate = floatOrb.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 10],
  });

  return (
    <View style={styles.wrapper}>
      {/* Part 1: Redesigned 3-Card Explore More Grid */}
      <View style={styles.exploreSection}>
        <View style={styles.exploreHeader}>
          <Text style={styles.exploreTitle}>
            {isHindi ? 'और एक्सप्लोर करें' : 'Explore More'}
          </Text>
          <Text style={styles.exploreSub}>
            {isHindi
              ? 'आपकी तैयारी को और मजबूत बनाने के लिए'
              : 'Smart resources to boost your selection'}
          </Text>
        </View>

        <View style={styles.cardsRow}>
          {cards.map((card) => (
            <TouchableOpacity
              key={card.id}
              activeOpacity={0.86}
              onPress={() => onNavigate(card.route)}
              style={[
                styles.card,
                { backgroundColor: card.bg, borderColor: card.border },
              ]}
            >
              {card.badge ? (
                <View style={styles.proTag}>
                  <Text style={styles.proTagTxt}>{card.badge}</Text>
                </View>
              ) : null}

              <View style={[styles.iconTile, { backgroundColor: card.iconBg }]}>
                <ExploreIcon id={card.id} />
              </View>

              <Text style={styles.cardTitle} numberOfLines={1}>
                {card.title}
              </Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {card.subtitle}
              </Text>

              <Text style={[styles.cardCta, { color: card.accentColor }]}>
                {card.ctaLabel}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Part 2: Modern Oversized Animated propira Brand Footer */}
      <Animated.View
        style={[
          styles.brandFooter,
          { opacity: enterOpacity, transform: [{ translateY: enterY }] },
        ]}
      >
        {/* Ambient Floating Decorative Orbs */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ambientOrbBlue,
            { transform: [{ translateY: orbTopTranslate }] },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ambientOrbOrange,
            { transform: [{ translateY: orbBottomTranslate }] },
          ]}
        />

        {/* Editorial Eyebrow */}
        <Text style={styles.brandEyebrow}>
          {isHindi ? 'बड़े सपने • सटीक तैयारी' : 'DREAM BIG. PRACTICE SMART.'}
        </Text>

        {/* Oversized Wordmark with Animated Light Shimmer Sweep */}
        <View style={styles.wordmarkClip}>
          <Text
            style={styles.wordmarkText}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            <Text style={styles.wordmarkPrimary}>JobPrep</Text>
            <Text style={styles.wordmarkAccent}>Nova</Text>
          </Text>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.shimmerBeam,
              { transform: [{ translateX: shimmerX }, { skewX: '-22deg' }] },
            ]}
          />
        </View>

        {/* Dual-Tone Brand Accent Bar */}
        <View style={styles.accentBarRow}>
          <View style={styles.accentBarBlue} />
          <View style={styles.accentBarOrange} />
        </View>

        {/* Tagline */}
        <Text style={styles.brandTagline}>
          {isHindi
            ? 'राजस्थान का सबसे आधुनिक परीक्षा तैयारी प्लेटफॉर्म'
            : "Rajasthan's Smartest Exam Prep Companion"}
        </Text>

        {/* Craft Credit with Animated Heartbeat */}


        {/* Subtle Live Status Micro-Pill */}
        <View style={styles.trustPill}>
          <Animated.View style={[styles.liveDot, { opacity: livePulse }]} />
          <Text style={styles.trustPillText}>
            {isHindi
              ? 'लाइव CBT टेस्ट • द्विभाषी • दैनिक अभ्यास'
              : 'Live CBT Exams • Bilingual • Daily Practice'}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 4,
  },
  exploreSection: {
    paddingTop: 16,
    paddingBottom: 18,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  exploreHeader: {
    marginBottom: 12,
  },
  exploreTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  exploreSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  card: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 10,
    position: 'relative',
    ...theme.shadows.card,
  },
  proTag: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#D7191F',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  proTagTxt: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  cardSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  cardCta: {
    fontSize: 10.5,
    fontWeight: '800',
    marginTop: 9,
  },
  brandFooter: {
    backgroundColor: '#F7F7F8',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 32,
    paddingBottom: 38,
    paddingHorizontal: 22,
    overflow: 'hidden',
    position: 'relative',
  },
  ambientOrbBlue: {
    position: 'absolute',
    top: -26,
    right: -24,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
  },
  ambientOrbOrange: {
    position: 'absolute',
    bottom: -30,
    left: -26,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 87, 34, 0.08)',
  },
  brandEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1.8,
    marginBottom: 6,
  },
  wordmarkClip: {
    position: 'relative',
    overflow: 'hidden',
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  wordmarkText: {
    fontSize: 80,
    fontWeight: '900',
    letterSpacing: -1.4,
    lineHeight: 50,
  },
  wordmarkPrimary: {
    color: '#1E293B',
  },
  wordmarkAccent: {
    color: '#D7191F',
  },
  shimmerBeam: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    width: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  accentBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    marginBottom: 12,
  },
  accentBarBlue: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D7191F',
  },
  accentBarOrange: {
    width: 22,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D7191F',
  },
  brandTagline: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
    lineHeight: 20,
  },
  craftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  craftText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  heartEmoji: {
    fontSize: 13,
  },
  trustPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  trustPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
});

export default HomeExploreAndBrandFooter;

