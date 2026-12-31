import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { LockIcon } from '../components/Icons';
import { PlanTierCard } from '../components/Subscription/PlanTierCard';
import { CheckoutModal } from '../components/Subscription/CheckoutModal';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { PlanItem } from '../types/plan';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

interface SubscriptionScreenProps {
  navigation: any;
}

/**
 * Mirrors website /pricing/page.tsx & /plans/page.tsx
 * 100% live data from GET /plans & GET /testimonials?featured_only=true&limit=3 (zero dummy plans).
 */
export const SubscriptionScreen: React.FC<SubscriptionScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [testimonials, setTestimonials] = useState<any[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | number | null>(null);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchPlans = useCallback(async () => {
    setError(null);
    try {
      const [planRes, testiRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.PLANS.LIST, { params: { include_inactive: false } }),
        apiClient.get(ENDPOINTS.TESTIMONIALS.LIST, {
          params: { featured_only: true, limit: 3 },
        }),
      ]);

      if (planRes.status === 'fulfilled' && Array.isArray(planRes.value.data)) {
        const normalized: PlanItem[] = planRes.value.data.map((p: any) => ({
          id: String(p.id),
          name: p.name,
          slug: p.slug,
          price: Number(p.price ?? 0),
          original_price: Number(p.original_price ?? 0) || undefined,
          discount_text: p.discount_text || p.badge || undefined,
          currency: p.currency || '₹',
          duration_text: p.duration_text || `${p.validity_days || 0} Days`,
          validity_days: Number(p.validity_days ?? 0),
          is_popular: Boolean(p.is_popular),
          features: Array.isArray(p.features)
            ? p.features.map((f: any) =>
                typeof f === 'string'
                  ? { text: f, included: true }
                  : { text: f.text || String(f), included: f.included !== false }
              )
            : [],
        }));
        setPlans(normalized);
        const popular = normalized.find((p) => p.is_popular) || normalized.find((p) => p.price > 0) || normalized[0];
        if (popular) setSelectedPlanId(popular.id);
      } else {
        setError('Unable to load subscription plans from server.');
      }

      if (testiRes.status === 'fulfilled' && Array.isArray(testiRes.value.data)) {
        setTestimonials(testiRes.value.data);
      }
    } catch {
      setError('Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPlans();
    setRefreshing(false);
  };

  const currentSelectedPlan =
    plans.find((p) => String(p.id) === String(selectedPlanId)) || plans[0] || null;

  const handlePaymentSuccess = () => {
    setShowCheckoutModal(false);
    Alert.alert(
      'Subscription Activated!',
      `Congratulations! You now have access to ${currentSelectedPlan?.name || 'Premium'}.`,
      [{ text: 'Start Learning', onPress: () => navigation.navigate('MainTabs') }]
    );
  };

  return (
    <View style={styles.container}>
      <Header title="Get Premium Access" showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message="Loading subscription plans..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchPlans} />
      ) : plans.length === 0 ? (
        <EmptyView title="No Plans Available" subtitle="Please check back shortly." />
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.colors.primaryLight]}
              />
            }
          >
            <Text style={styles.subtitle}>
              Unlock all test series, previous papers, quizzes and current affairs
            </Text>

            {/* Horizontal / Grid Live Plan Cards */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.plansScroll}
            >
              {plans.map((p) => (
                <View key={String(p.id)} style={styles.planCardWrap}>
                  <PlanTierCard
                    plan={p}
                    isSelected={String(p.id) === String(currentSelectedPlan?.id)}
                    onSelect={() => setSelectedPlanId(p.id)}
                  />
                </View>
              ))}
            </ScrollView>

            {/* Selected Plan Full Features */}
            {currentSelectedPlan && currentSelectedPlan.features.length > 0 && (
              <View style={styles.featuresCard}>
                <Text style={styles.featuresTitle}>
                  Included in {currentSelectedPlan.name} ({currentSelectedPlan.duration_text})
                </Text>
                {currentSelectedPlan.features.map((f, i) => (
                  <Text key={i} style={styles.featRow}>
                    {f.included ? '✓' : '✕'}  {f.text}
                  </Text>
                ))}
              </View>
            )}

            {/* Promo Banner matching website /pricing */}
            <View style={styles.promoBox}>
              <Text style={styles.promoTitle}>Use Code JOBPREP50 at Checkout</Text>
              <Text style={styles.promoSub}>Extra savings on Rajasthan & All India Exam Passes</Text>
            </View>

            {/* Featured Student Testimonials (live from /testimonials) */}
            {testimonials.length > 0 && (
              <View style={styles.testiSec}>
                <Text style={styles.featuresTitle}>What Our Students Say</Text>
                {testimonials.map((t: any) => (
                  <View key={String(t.id)} style={styles.testiCard}>
                    <Text style={styles.testiQuote}>"{t.review}"</Text>
                    <Text style={styles.testiAuthor}>
                      — {t.name} ({t.role})
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>

          {currentSelectedPlan && (
            <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => {
                  if (currentSelectedPlan.price <= 0) {
                    navigation.navigate('TestSeriesCatalog');
                  } else {
                    setShowCheckoutModal(true);
                  }
                }}
                style={styles.buyNowBtn}
              >
                <Text style={styles.buyNowText}>
                  {currentSelectedPlan.price <= 0
                    ? 'Get Started Free'
                    : `Buy Now • ₹${currentSelectedPlan.price.toLocaleString('en-IN')}`}
                </Text>
              </TouchableOpacity>
              <View style={styles.trustRow}>
                <LockIcon size={12} color="#64748B" />
                <Text style={styles.trustText}>Secure Payment | Instant Access | Cancel Anytime</Text>
              </View>
            </View>
          )}

          {currentSelectedPlan && (
            <CheckoutModal
              visible={showCheckoutModal}
              plan={currentSelectedPlan}
              onClose={() => setShowCheckoutModal(false)}
              onSuccess={handlePaymentSuccess}
            />
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 120 },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  plansScroll: { paddingTop: 12, paddingBottom: 8, gap: 6 },
  planCardWrap: { width: 158 },
  featuresCard: {
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  featuresTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    marginBottom: 10,
  },
  featRow: { fontSize: 12.5, color: '#334155', marginBottom: 6, lineHeight: 18 },
  promoBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 13,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
  },
  promoTitle: { fontSize: 13.5, fontWeight: '800', color: '#C2410C' },
  promoSub: { fontSize: 11.5, color: '#9A3412', marginTop: 3 },
  testiSec: { marginTop: 16 },
  testiCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  testiQuote: { fontSize: 12.5, color: '#334155', fontStyle: 'italic', lineHeight: 18 },
  testiAuthor: { fontSize: 11.5, fontWeight: '700', color: theme.colors.primary, marginTop: 6 },
  stickyFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  buyNowBtn: {
    backgroundColor: theme.colors.accent,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    elevation: 4,
  },
  buyNowText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 10,
  },
  trustText: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '500' },
});

export default SubscriptionScreen;
