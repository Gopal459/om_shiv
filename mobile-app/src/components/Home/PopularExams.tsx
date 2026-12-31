import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Animated,
  StyleSheet,
} from 'react-native';
import { theme } from '../../theme';
import { ExamBadgeSvg } from '../ExamBadges';
import { LazyImage } from '../LazyImage';

export interface PopularExamItem {
  id: string;
  slug?: string;
  code: string;
  name: string;
  icon: string;
  badge?: string | null;
  color: string;
}

export const getPopularExamsConfig = (): PopularExamItem[] => [
  { id: 'rpsc', slug: 'rpsc', code: 'RPSC', name: 'Rajasthan Public Service Commission', icon: 'rpsc', badge: '/images/badge-rpsc.png', color: '#FEF3C7' },
  { id: 'rssb', slug: 'rssb', code: 'RSSB', name: 'Rajasthan Staff Selection Board', icon: 'rssb', badge: '/images/badge-rssb.png', color: '#DCFCE7' },
  { id: 'cet', slug: 'cet', code: 'CET', name: 'Common Eligibility Test', icon: 'cet', badge: '/images/badge-cet.png', color: '#FEE2E2' },
  { id: 'patwari', slug: 'patwari', code: 'Patwari', name: 'Rajasthan Patwari Exam', icon: 'patwari', badge: '/images/badge-patwari.png', color: '#FEF3C7' },
  { id: 'vdo', slug: 'vdo', code: 'VDO', name: 'Village Development Officer', icon: 'vdo', badge: '/images/badge-vdo.png', color: '#FEE2E2' },
  { id: 'police', slug: 'police', code: 'Police', name: 'Rajasthan Police Constable & SI', icon: 'police', badge: '/images/badge-police.png', color: '#FEE2E2' },
];

interface PopularExamsProps {
  items: PopularExamItem[];
  loading?: boolean;
  isHindi?: boolean;
  onSelectExam: (exam: PopularExamItem) => void;
  onViewAll: () => void;
}

const PopularExamsSkeleton: React.FC = () => {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.9, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.carousel}
    >
      {[0, 1, 2, 3].map((idx) => (
        <Animated.View key={idx} style={[styles.skeletonCard, { opacity: pulse }]}>
          <View style={styles.skeletonCircle} />
          <View style={styles.skeletonTitle} />
          <View style={styles.skeletonSub} />
        </Animated.View>
      ))}
    </ScrollView>
  );
};

/**
 * Matches website ExamCategoriesSection.tsx 1:1 with true virtualized FlatList + LazyImage loading
 * for backend-uploaded (/uploads/...) and web (/images/...) category badge images.
 */
export const PopularExams: React.FC<PopularExamsProps> = ({
  items,
  loading = false,
  isHindi = false,
  onSelectExam,
  onViewAll,
}) => {
  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.sectionTitle}>
            {isHindi ? 'लोकप्रिय परीक्षा श्रेणियां' : 'Popular Exam Categories'}
          </Text>
          <Text style={styles.sectionSub}>
            {isHindi
              ? 'अपनी परीक्षा चुनें और सर्वश्रेष्ठ टेस्ट सीरीज़ के साथ तैयारी शुरू करें'
              : 'Choose your exam and start preparing with the best test series'}
          </Text>
        </View>
        <TouchableOpacity onPress={onViewAll} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.viewAllText}>
            {isHindi ? 'सभी परीक्षाएं →' : 'View All Exams →'}
          </Text>
        </TouchableOpacity>
      </View>

      {loading && items.length === 0 ? (
        <PopularExamsSkeleton />
      ) : items.length === 0 ? (
        <Text style={styles.emptyText}>No exam categories available.</Text>
      ) : (
        <FlatList
          horizontal
          data={items}
          keyExtractor={(item) => item.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carousel}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.84}
              onPress={() => onSelectExam(item)}
              style={styles.card}
            >
              <View style={styles.badgeCircle}>
                <LazyImage
                  source={item.badge}
                  style={styles.badgeImg}
                  resizeMode="contain"
                  borderRadius={20}
                  fallbackNode={<ExamBadgeSvg code={item.code} size={40} />}
                />
              </View>
              <Text style={styles.code} numberOfLines={1}>
                {item.code}
              </Text>
              <Text style={styles.desc} numberOfLines={2}>
                {item.name}
              </Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  sectionSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#D7191F',
  },
  skeletonCard: {
    width: 142,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  skeletonCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E2E8F0',
    marginBottom: 10,
  },
  skeletonTitle: {
    width: 72,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
    marginBottom: 6,
  },
  skeletonSub: {
    width: 98,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F1F5F9',
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 20,
  },
  carousel: {
    paddingHorizontal: 16,
    gap: 10,
    paddingBottom: 4,
  },
  card: {
    width: 142,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  badgeCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
    overflow: 'hidden',
  },
  badgeImg: {
    width: 44,
    height: 44,
    backgroundColor: '#FFFFFF',
  },
  code: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
    textAlign: 'center',
  },
  desc: {
    fontSize: 10.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 14,
  },
});

export default PopularExams;
