export const validateCoupon = (coupon: string): boolean => {
  return coupon.trim().toUpperCase() === 'JOBPREP50';
};

export const calculateDiscountedPrice = (price: number, coupon: string): number => {
  if (validateCoupon(coupon)) {
    return Math.floor(price * 0.5);
  }
  return price;
};

