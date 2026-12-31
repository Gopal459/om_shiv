export interface PlanFeature {
  text: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanItem {
  id: string | number;
  name: string;
  name_hi?: string;
  slug: string;
  subtitle?: string;
  price: number;
  original_price?: number;
  discount_text?: string;
  currency: string;
  duration_text: string;
  validity_days: number;
  badge?: string;
  is_popular?: boolean;
  features: PlanFeature[];
}

