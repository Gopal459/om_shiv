import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { theme } from '../../theme';
import { LightbulbGlowSvg } from '../Icons';
import { LazyImage } from '../LazyImage';

interface QuizBannerCardProps {
  title?: string;
  subtitle?: string;
  imageUrl?: string | null;
  onStart: () => void;
}

export const QuizBannerCard: React.FC<QuizBannerCardProps> = ({
  title = 'Daily Quiz',
  subtitle = 'Boost Your Preparation',
  imageUrl,
  onStart,
}) => {
  return (
    <View style={styles.wrapper}>
      <View style={styles.card}>
        <View style={StyleSheet.absoluteFillObject}>
          <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id="dqGrad" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#0D2359" />
                <Stop offset="0.55" stopColor="#B51419" />
                <Stop offset="1" stopColor="#B51419" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill="url(#dqGrad)" />
          </Svg>
        </View>

        <View style={styles.left}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          <Text style={styles.info}>1 New Quiz Everyday</Text>
        </View>

        <View style={styles.right}>
          <LazyImage
            source={imageUrl}
            style={{ width: 76, height: 76, backgroundColor: 'rgba(255,255,255,0.12)' }}
            resizeMode="contain"
            borderRadius={16}
            fallbackNode={<LightbulbGlowSvg size={76} />}
          />
        </View>
      </View>

      {/* Overlapping Golden-Orange Start Quiz Button matching Screen 8 */}
      <TouchableOpacity activeOpacity={0.88} onPress={onStart} style={styles.ctaButton}>
        <Text style={styles.ctaText}>Start Quiz</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 22,
    position: 'relative',
  },
  card: {
    borderRadius: 18,
    overflow: 'hidden',
    paddingVertical: 22,
    paddingHorizontal: 20,
    paddingBottom: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#B51419',
    ...theme.shadows.card,
  },
  left: {
    flex: 1,
    marginRight: 8,
    zIndex: 2,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: '#E2E8F0',
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 5,
  },
  info: {
    color: '#FCA5A5',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  right: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  ctaButton: {
    position: 'absolute',
    right: 16,
    bottom: -14,
    backgroundColor: '#F59E0B',
    paddingVertical: 11,
    paddingHorizontal: 28,
    borderRadius: 24,
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 4,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});

export default QuizBannerCard;
