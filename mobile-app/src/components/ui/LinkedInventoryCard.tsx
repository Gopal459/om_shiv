import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { resolveMediaUrl } from '../../api/client';
import { PropertiesTabIcon } from '../CrmIcons';
import { colors } from '../../theme/colors';

export interface LinkedPropertyLike {
  id?: number | string | null;
  property_id?: number | string | null;
  propertyid_no?: string | null;
  title?: string | null;
  status_label?: string | null;
  expected_price?: number | string | null;
  area?: string | number | null;
  area_unit_label?: string | null;
  location?: string | null;
  thumbnail?: string | null;
  image?: string | null;
  public_url?: string | null;
}

export interface LinkedInventoryCardProps {
  property: LinkedPropertyLike;
  label?: string;
  onOpenInCrm?: (propertyId: number | string) => void;
}

const ExternalLinkSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 14,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const formatWebsitePrice = (raw?: number | string | null): string | null => {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num >= 10_000_000) {
    return `₹ ${Number((num / 10_000_000).toFixed(2))} Crore`;
  }
  if (num >= 100_000) {
    return `₹ ${Number((num / 100_000).toFixed(2))} Lakh`;
  }
  return `₹ ${Math.round(num).toLocaleString('en-IN')}`;
};

export const LinkedInventoryCard: React.FC<LinkedInventoryCardProps> = ({
  property,
  label = 'Linked Inventory',
  onOpenInCrm,
}) => {
  const propId = property.property_id ?? property.id;
  const thumbUri = resolveMediaUrl(property.thumbnail || property.image || null);
  const priceText = formatWebsitePrice(property.expected_price);
  const areaText =
    property.area && String(property.area).trim() !== '0'
      ? [String(property.area).trim(), property.area_unit_label?.trim()]
          .filter(Boolean)
          .join(' ')
      : null;

  const websiteUrl =
    property.public_url && property.public_url.trim().length > 0
      ? property.public_url.startsWith('http')
        ? property.public_url.trim()
        : `https://propira.com${property.public_url.startsWith('/') ? '' : '/'}${property.public_url.trim()}`
      : propId
        ? `https://propira.com/properties/${propId}`
        : null;

  const handleOpenWebsite = () => {
    if (!websiteUrl) return;
    Linking.openURL(websiteUrl).catch(() => {
      Alert.alert('Unable to open link', websiteUrl);
    });
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.sectionLabel}>{label}</Text> : null}

      <View style={styles.card}>
        <View style={styles.topRow}>
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={styles.thumbImg} resizeMode="cover" />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <PropertiesTabIcon size={22} color={colors.primary} />
            </View>
          )}

          <View style={styles.infoCol}>
            <View style={styles.badgeRow}>
              {property.propertyid_no ? (
                <View style={styles.codePill}>
                  <Text style={styles.codePillText}>{property.propertyid_no}</Text>
                </View>
              ) : null}
              {property.status_label ? (
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>{property.status_label}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.title} numberOfLines={2}>
              {property.title || 'Linked Property'}
            </Text>

            <View style={styles.metaRow}>
              {priceText ? <Text style={styles.priceText}>{priceText}</Text> : null}
              {areaText ? <Text style={styles.metaText}>• {areaText}</Text> : null}
              {property.location ? (
                <Text style={styles.metaText} numberOfLines={1}>
                  • {property.location}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {(propId && onOpenInCrm) || websiteUrl ? (
          <View style={styles.actionsRow}>
            {propId && onOpenInCrm ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => onOpenInCrm(propId)}
                style={styles.crmBtn}
                accessibilityRole="button"
                accessibilityLabel="Open in CRM"
              >
                <PropertiesTabIcon size={15} color="#FFFFFF" />
                <Text style={styles.crmBtnText}>Open in CRM</Text>
              </TouchableOpacity>
            ) : null}

            {websiteUrl ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={handleOpenWebsite}
                style={styles.webBtn}
                accessibilityRole="button"
                accessibilityLabel="Open on Website"
              >
                <ExternalLinkSvg size={14} color={colors.primary} />
                <Text style={styles.webBtnText}>Open on Website</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 12,
  },
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  card: {
    backgroundColor: '#FFF5F5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  thumbImg: {
    width: 58,
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  thumbPlaceholder: {
    width: 58,
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  codePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  codePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.3,
  },
  statusPill: {
    backgroundColor: '#DCFCE7',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.textPrimary,
    lineHeight: 20,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  priceText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#059669',
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#475569',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(254, 202, 202, 0.75)',
  },
  crmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 6,
  },
  crmBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  webBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 6,
  },
  webBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});

export default LinkedInventoryCard;

