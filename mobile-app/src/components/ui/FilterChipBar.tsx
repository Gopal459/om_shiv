import React from 'react';
import { ScrollView, TouchableOpacity, Text, View, StyleSheet, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';

export interface FilterChipItem<T extends string = string> {
  key: T;
  label: string;
  count?: number;
}

export interface FilterChipBarProps<T extends string = string> {
  items: FilterChipItem<T>[];
  selectedKey: T;
  onSelect: (key: T) => void;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
}

export function FilterChipBar<T extends string = string>({
  items,
  selectedKey,
  onSelect,
  style,
  contentContainerStyle,
}: FilterChipBarProps<T>): React.ReactElement {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, style]}
      contentContainerStyle={[styles.container, contentContainerStyle]}
    >
      {items.map((item) => {
        const isActive = item.key === selectedKey;
        return (
          <TouchableOpacity
            key={item.key}
            activeOpacity={0.8}
            onPress={() => onSelect(item.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            style={[styles.chip, isActive ? styles.chipActive : styles.chipInactive]}
          >
            <Text style={[styles.label, isActive ? styles.labelActive : styles.labelInactive]}>
              {item.label}
            </Text>
            {typeof item.count === 'number' ? (
              <View style={[styles.countPill, isActive ? styles.countPillActive : styles.countPillInactive]}>
                <Text style={[styles.countText, isActive ? styles.countTextActive : styles.countTextInactive]}>
                  {item.count}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  container: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 1,
    gap: 6,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipInactive: {
    backgroundColor: colors.card,
    borderColor: colors.border,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  labelActive: {
    color: colors.textWhite,
  },
  labelInactive: {
    color: colors.textPrimary,
  },
  countPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 9999,
    minWidth: 20,
    alignItems: 'center',
  },
  countPillActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  countPillInactive: {
    backgroundColor: colors.borderLight,
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
  },
  countTextActive: {
    color: colors.textWhite,
  },
  countTextInactive: {
    color: colors.textSecondary,
  },
});

export default FilterChipBar;
