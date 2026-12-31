import React, { useState } from 'react';
import { View, Text, Modal, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { theme } from '../../theme';
import { Button } from '../Button';
import { PlanItem } from '../../types/plan';
import { calculateDiscountedPrice, validateCoupon } from './subscriptionHelpers';

interface CheckoutModalProps {
  visible: boolean;
  plan: PlanItem | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  visible,
  plan,
  onClose,
  onSuccess,
}) => {
  if (!plan) return null;

  const [coupon, setCoupon] = useState('JOBPREP50');
  const [couponApplied, setCouponApplied] = useState(true);
  const [processing, setProcessing] = useState(false);

  const finalPrice = couponApplied ? calculateDiscountedPrice(plan.price, coupon) : plan.price;

  const handleApplyCoupon = () => {
    if (validateCoupon(coupon)) {
      setCouponApplied(true);
      Alert.alert('Coupon Applied', '50% Flat Discount applied successfully!');
    } else {
      setCouponApplied(false);
      Alert.alert('Invalid Code', 'Please enter a valid coupon code (e.g. JOBPREP50)');
    }
  };

  const handleConfirmOrder = async () => {
    setProcessing(true);
    await new Promise((r) => setTimeout(r, 600));
    setProcessing(false);
    onSuccess();
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>

          <View style={styles.crownCircle}>
            <Text style={styles.crownEmoji}>👑</Text>
          </View>

          <Text style={styles.planTitle}>{plan.name} Pass</Text>
          <Text style={styles.planSubtitle}>Full Access to All Government Test Series</Text>

          {/* Coupon Code Input Pill matching Web App */}
          <View style={styles.couponContainer}>
            <TextInput
              style={styles.couponInput}
              value={coupon}
              onChangeText={setCoupon}
              autoCapitalize="characters"
              placeholder="ENTER COUPON"
            />
            <TouchableOpacity onPress={handleApplyCoupon} style={styles.applyBtn}>
              <Text style={styles.applyText}>Apply</Text>
            </TouchableOpacity>
          </View>

          {couponApplied && (
            <Text style={styles.appliedSuccess}>✓ Coupon JOBPREP50 applied! Flat 50% off</Text>
          )}

          {/* Final Payable Amount */}
          <View style={styles.amountRow}>
            <Text style={styles.payableLabel}>Total Payable Amount:</Text>
            <Text style={styles.payableAmount}>₹{finalPrice}</Text>
          </View>

          <Button
            title={`Pay ₹${finalPrice} & Activate Now`}
            onPress={handleConfirmOrder}
            variant="accent"
            loading={processing}
            style={styles.payBtn}
          />

          <Text style={styles.trustFooter}>
            🔒 256-bit Secure Checkout • 100% Refund Guarantee
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modal: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.xl,
    padding: 24,
    alignItems: 'center',
    position: 'relative',
    ...theme.shadows.modal,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 16,
    padding: 6,
  },
  closeText: {
    fontSize: 16,
    color: theme.colors.textMuted,
    fontWeight: '700',
  },
  crownCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  crownEmoji: {
    fontSize: 32,
  },
  planTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  planSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
  },
  couponContainer: {
    flexDirection: 'row',
    width: '100%',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.colors.accent,
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#FEF2F2',
    marginBottom: 6,
  },
  couponInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.accentDark,
    letterSpacing: 2,
  },
  applyBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 6,
    margin: 4,
  },
  applyText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  appliedSuccess: {
    fontSize: 11,
    color: theme.colors.success,
    fontWeight: '700',
    marginBottom: 14,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 14,
  },
  payableLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  payableAmount: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.textPrimary,
  },
  payBtn: {
    width: '100%',
    marginTop: 6,
  },
  trustFooter: {
    fontSize: 10,
    color: theme.colors.textMuted,
    marginTop: 14,
  },
});

export default CheckoutModal;

