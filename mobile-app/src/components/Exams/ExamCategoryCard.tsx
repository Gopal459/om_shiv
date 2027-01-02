import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { ExamBadgeSvg } from '../ExamBadges';
import { LazyImage } from '../LazyImage';
import { ChevronRightIcon } from '../Icons';

export interface ExamCommissionItem {
  id: number | string;
  slug?: string;
  code: string;
  name: string;
  subTitle: string;
  icon?: string;
  badge?: string | null;
  color?: string;
}

interface ExamCategoryCardProps {
  item: ExamCommissionItem;
  onPress: () => void;
}

export const ExamCategoryCard: React.FC<ExamCategoryCardProps> = ({ item, onPress }) => {
  const imgPath = item.badge || (item.icon && item.icon.includes('/') ? item.icon : null);

  return (
    <TouchableOpacity activeOpacity={0.78} onPress={onPress} style={styles.card}>
      <View style={styles.left}>
        <View style={styles.badgeWrap}>
          <LazyImage
            source={imgPath}
            style={styles.badgeImg}
            resizeMode="contain"
            borderRadius={20}
            fallbackNode={<ExamBadgeSvg code={item.code || item.name} size={40} />}
          />
        </View>
        <View style={styles.info}>
          <Text style={styles.code}>{item.code || item.name}</Text>
          <Text style={styles.subTitle} numberOfLines={1}>
            {item.subTitle || item.name}
          </Text>
        </View>
      </View>

      <ChevronRightIcon size={18} color="#94A3B8" />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  badgeWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
    overflow: 'hidden',
  },
  badgeImg: {
    width: 40,
    height: 40,
    backgroundColor: '#FFFFFF',
  },
  info: {
    flex: 1,
  },
  code: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  subTitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
});

export default ExamCategoryCard;
