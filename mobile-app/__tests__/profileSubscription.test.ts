import { describe, it, expect } from 'bun:test';
import { calculateDiscountedPrice, validateCoupon } from '../src/components/Subscription/subscriptionHelpers';

describe('Subscription and Coupon Logic', () => {
  it('validates official promo coupon code JOBPREP50', () => {
    expect(validateCoupon('JOBPREP50')).toBe(true);
    expect(validateCoupon('jobprep50')).toBe(true);
    expect(validateCoupon('INVALID')).toBe(false);
  });

  it('calculates 50% discount price with valid coupon', () => {
    expect(calculateDiscountedPrice(1199, 'JOBPREP50')).toBe(599);
    expect(calculateDiscountedPrice(299, 'JOBPREP50')).toBe(149);
    expect(calculateDiscountedPrice(599, 'INVALID')).toBe(599);
  });
});

