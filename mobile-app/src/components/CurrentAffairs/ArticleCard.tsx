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
import { CalendarIcon, ClockIcon, DownloadIcon } from '../Icons';
import {
  CurrentAffairsCardRaw,
  formatCurrentAffairsCard,
} from './affairsHelpers';

const FALLBACK_THUMBS = [
  require('../../assets/rajasthan_fort.jpg'),
  require('../../assets/rajasthan_palace.jpg'),
  require('../../assets/ca_thumb_1.jpg'),
  require('../../assets/ca_thumb_2.jpg'),
];

interface ArticleCardProps {
  article: CurrentAffairsCardRaw;
  index?: number;
  isHindi?: boolean;
  variant?: 'carousel' | 'full';
  onPress: () => void;
  onDownloadPdf?: (pdfUrl: string) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Matches website CurrentAffairsSection card 1:1:
 * - Top banner thumbnail with category tag badge (top-left) & date pill (bottom-right)
 * - Target exam chips
 * - Bold 2-line title + 2-line summary snippet
 * - Footer divider with read time & "MCQs Included" emerald pill
 * - Soft-orange "Read Article" CTA button (+ optional PDF download button)
 */
export const ArticleCard: React.FC<ArticleCardProps> = ({
  article,
  index = 0,
  isHindi = false,
  variant = 'full',
  onPress,
  onDownloadPdf,
  style,
}) => {
  const fallbackSource = FALLBACK_THUMBS[index % FALLBACK_THUMBS.length];
  const data = formatCurrentAffairsCard(article, isHindi);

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
      {/* Top Banner Thumbnail with Category Badge & Date Badge */}
      <View style={styles.bannerWrap}>
        <LazyImage
          source={data.thumbnailPath || fallbackSource}
          fallbackSource={fallbackSource}
          style={styles.bannerImg}
          resizeMode="cover"
        />

        {/* Top-Left Category Tag Pill */}
        <View
          style={[
            styles.categoryBadge,
            {
              backgroundColor: data.tagColors.bg,
              borderColor: data.tagColors.border,
            },
          ]}
        >
          <Text
            style={[styles.categoryBadgeText, { color: data.tagColors.text }]}
            numberOfLines={1}
          >
            {data.categoryLabel}
          </Text>
        </View>

        {/* Bottom-Right Date Pill */}
        <View style={styles.dateBadge}>
          <CalendarIcon size={11} color="#CBD5E1" />
          <Text style={styles.dateBadgeText} numberOfLines={1}>
            {data.dateLabel}
          </Text>
        </View>
      </View>

      {/* Card Body */}
      <View style={styles.body}>
        <View>
          {/* Target Exams Chips */}
          <View style={styles.examsRow}>
            {data.targetExams.map((exam, idx) => (
              <View key={`${exam}-${idx}`} style={styles.examChip}>
                <Text style={styles.examChipText} numberOfLines={1}>
                  {exam}
                </Text>
              </View>
            ))}
            {data.extraExamsCount > 0 ? (
              <Text style={styles.extraExamsText}>+{data.extraExamsCount}</Text>
            ) : null}
          </View>

          {/* Title */}
          <Text style={styles.title} numberOfLines={2}>
            {data.title}
          </Text>

          {/* Short Summary Snippet */}
          {data.summary ? (
            <Text style={styles.summary} numberOfLines={2}>
              {data.summary}
            </Text>
          ) : null}
        </View>

        {/* Footer: Read Time, MCQs Included & Read Article CTA */}
        <View style={styles.footer}>
          <View style={styles.metaRow}>
            <View style={styles.readTimeBox}>
              <ClockIcon size={13} color="#94A3B8" />
              <Text style={styles.readTimeText}>{data.readTimeLabel}</Text>
            </View>

            <View style={styles.mcqBadge}>
              <Text style={styles.mcqBadgeText}>{data.mcqsLabel}</Text>
            </View>
          </View>

          <View style={styles.ctaRow}>
            <View style={styles.readBtn}>
              <Text style={styles.readBtnText}>{data.readMoreLabel}</Text>
            </View>

            {data.pdfUrl && onDownloadPdf ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => onDownloadPdf(data.pdfUrl!)}
                style={styles.pdfBtn}
              >
                <DownloadIcon size={15} color="#475569" />
              </TouchableOpacity>
            ) : null}
          </View>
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
    width: 278,
  },
  cardFull: {
    width: '100%',
    marginBottom: 14,
  },
  bannerWrap: {
    width: '100%',
    height: 132,
    position: 'relative',
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  bannerImg: {
    width: '100%',
    height: 132,
  },
  categoryBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderWidth: 1,
    maxWidth: '62%',
  },
  categoryBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  dateBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
  },
  dateBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  body: {
    padding: 14,
    flex: 1,
    justifyContent: 'space-between',
  },
  examsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginBottom: 7,
  },
  examChip: {
    backgroundColor: '#F1F5F9',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  examChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  extraExamsText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 20,
  },
  summary: {
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 17,
    marginTop: 6,
  },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  readTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  readTimeText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
  },
  mcqBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#D1FAE5',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  mcqBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#047857',
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  readBtn: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 11,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  pdfBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
});

export default ArticleCard;
