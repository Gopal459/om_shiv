import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { CheckCircleIcon } from '../Icons';
import { PlanItem } from '../../types/plan';

interface PlanTierCardProps {
  plan: PlanItem;
  isSelected: boolean;
  onSelect: () => void;
}

export const PlanTierCard: React.FC<PlanTierCardProps> = ({ plan, isSelected, onSelect }) => {
  const isOrangeBadge = isSelected || plan.is_popular;

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onSelect}
      style={[styles.card, isSelected && styles.selectedCard]}
    >
      {/* Most Popular Top Ribbon matching Screen 12 */}
      {plan.is_popular && (
        <View style={styles.popularBadge}>
          <Text style={styles.popularText}>Most Popular</Text>
        </View>
      )}

      <Text style={styles.duration} numberOfLines={1}>
        {plan.name}
      </Text>

      <View style={styles.priceRow}>
        <Text style={styles.currency}>₹</Text>
        <Text style={styles.price}>{Number(plan.price || 0).toLocaleString('en-IN')}</Text>
      </View>

      {plan.original_price ? (
        <Text style={styles.originalPrice}>₹{Number(plan.original_price).toLocaleString('en-IN')}</Text>
      ) : null}

      {plan.discount_text ? (
        <View style={[styles.discountBadge, isOrangeBadge ? styles.discountOrange : styles.discountGreen]}>
          <Text style={styles.discountText}>{plan.discount_text}</Text>
        </View>
      ) : null}

      {/* Feature Checkmarks List matching Screen 12 */}
      <View style={styles.featuresList}>
        {(plan.features || []).slice(0, 4).map((f: any, idx: number) => (
          <View key={idx} style={styles.featureItem}>
            <CheckCircleIcon size={11} color="#16A34A" />
            <Text style={styles.featureText} numberOfLines={2}>
              {typeof f === 'string' ? f : f.text}
            </Text>
          </View>
        ))}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 14,
    marginHorizontal: 3,
    borderWidth: 1.4,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    position: 'relative',
    ...theme.shadows.card,
  },
  selectedCard: {
    borderColor: theme.colors.accent,
    borderWidth: 2,
    backgroundColor: '#FFFDF9',
  },
  popularBadge: {
    position: 'absolute',
    top: -11,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  popularText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
  },
  duration: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginTop: 6,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 6,
  },
  currency: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  price: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.textPrimary,
  },
  originalPrice: {
    fontSize: 11,
    color: theme.colors.textMuted,
    textDecorationLine: 'line-through',
    marginTop: 2,
  },
  discountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 5,
    marginBottom: 10,
  },
  discountGreen: {
    backgroundColor: '#16A34A',
  },
  discountOrange: {
    backgroundColor: theme.colors.accent,
  },
  discountText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  featuresList: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    gap: 6,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  featureText: {
    fontSize: 9.5,
    color: '#334155',
    fontWeight: '500',
    flex: 1,
    lineHeight: 13,
  },
});

export default PlanTierCard;
