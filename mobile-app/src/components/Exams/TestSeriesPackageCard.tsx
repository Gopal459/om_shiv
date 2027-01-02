import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { theme } from '../../theme';
import { LazyImage } from '../LazyImage';
import {
  TestSeriesPackageRaw,
  formatTestSeriesPackageMeta,
} from './examHelpers';

interface TestSeriesPackageCardProps {
  item: TestSeriesPackageRaw;
  isHindi?: boolean;
  variant?: 'carousel' | 'full';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Matches website LatestTestSeriesSection card 1:1:
 * - Full-width banner image with circular top-left emblem badge
 * - Bold single-line title
 * - Blue pill badges for Mock Tests & Subject Tests counts
 * - Total Tests | Bilingual meta line
 * - Subtle divider, price + struck-through old price + emerald discount badge
 * - Full-width brand orange "View Test Series" CTA button
 */
export const TestSeriesPackageCard: React.FC<TestSeriesPackageCardProps> = ({
  item,
  isHindi = false,
  variant = 'carousel',
  onPress,
  style,
}) => {
  const data = formatTestSeriesPackageMeta(item, isHindi);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      style={[
        styles.card,
        variant === 'carousel' ? styles.cardCarousel : styles.cardFull,
        style,
      ]}
    >
      {/* Top Banner Image + Circular Top-Left Emblem Badge */}
      <View style={styles.bannerWrap}>
        <LazyImage
          source={data.bannerImage}
          fallbackSource="/images/test-card-rpsc.png"
          style={styles.bannerImg}
          resizeMode="cover"
        />

        <View style={styles.badgeCircle}>
          <LazyImage
            source={data.badgeImage}
            fallbackSource="/images/badge-rpsc.png"
            style={styles.badgeImg}
            resizeMode="contain"
            borderRadius={16}
          />
        </View>
      </View>

      {/* Card Body */}
      <View style={styles.body}>
        <View>
          <Text style={styles.title} numberOfLines={1}>
            {data.title}
          </Text>

          {/* Pills: Mock Tests & Subject Tests */}
          <View style={styles.pillsRow}>
            <View style={styles.pill}>
              <Text style={styles.pillText}>{data.mockTestsLabel}</Text>
            </View>
            <View style={styles.pill}>
              <Text style={styles.pillText}>{data.subjectTestsLabel}</Text>
            </View>
          </View>

          {/* Meta: Total Tests | Bilingual */}
          <Text style={styles.metaText} numberOfLines={1}>
            {data.totalTestsLabel}
            <Text style={styles.metaPipe}>  |  </Text>
            {data.langLabel}
          </Text>
        </View>

        {/* Footer: Divider, Price Row & Full-Width CTA */}
        <View style={styles.footer}>
          <View style={styles.priceRow}>
            <Text style={styles.priceText}>{data.price}</Text>
            {data.oldPrice ? (
              <Text style={styles.oldPriceText}>{data.oldPrice}</Text>
            ) : null}
            {data.discount ? (
              <View style={styles.discountPill}>
                <Text style={styles.discountText}>{data.discount}</Text>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onPress}
            style={styles.ctaBtn}
          >
            <Text style={styles.ctaBtnText}>{data.ctaLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...theme.shadows.card,
  },
  cardCarousel: {
    width: 272,
  },
  cardFull: {
    width: '100%',
    marginBottom: 14,
  },
  bannerWrap: {
    width: '100%',
    height: 124,
    position: 'relative',
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  bannerImg: {
    width: '100%',
    height: 124,
  },
  badgeCircle: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
  },
  badgeImg: {
    width: 32,
    height: 32,
    backgroundColor: 'transparent',
  },
  body: {
    padding: 14,
    flex: 1,
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 21,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 9,
  },
  pill: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B51419',
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#64748B',
    marginTop: 10,
  },
  metaPipe: {
    color: '#94A3B8',
  },
  footer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  priceText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  oldPriceText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  discountPill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  discountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#047857',
  },
  ctaBtn: {
    width: '100%',
    backgroundColor: '#D7191F',
    borderRadius: 12,
    paddingVertical: 11.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

export default TestSeriesPackageCard;

