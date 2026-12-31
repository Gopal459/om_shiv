import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { Option } from '../../types/exam';
import { getOptionLabel } from './examEngine';
import { MathRenderer } from '../MathRenderer';

interface OptionSelectorProps {
  options: Option[];
  selectedOptionId?: string;
  onSelect: (optionId: string) => void;
  isHindi?: boolean;
}

export const OptionSelector: React.FC<OptionSelectorProps> = ({
  options,
  selectedOptionId,
  onSelect,
  isHindi = false,
}) => {
  return (
    <View style={styles.container}>
      {options.map((opt, idx) => {
        const isSelected = selectedOptionId === opt.id;
        const label = getOptionLabel(idx);
        const textToDisplay = (isHindi && opt.text_hi) ? opt.text_hi : opt.text;

        return (
          <TouchableOpacity
            key={opt.id}
            activeOpacity={0.8}
            onPress={() => onSelect(opt.id)}
            style={[
              styles.optionItem,
              isSelected && styles.selectedOptionItem,
            ]}
          >
            <View style={[styles.labelBadge, isSelected && styles.selectedLabelBadge]}>
              <Text style={[styles.labelText, isSelected && styles.selectedLabelText]}>
                {label}
              </Text>
            </View>

            <View style={styles.optionContent}>
              <MathRenderer
                content={textToDisplay}
                textStyle={[styles.optionText, isSelected && styles.selectedOptionText]}
              />
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 14,
  },
  optionItem: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: theme.borderRadius.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    ...theme.shadows.card,
  },
  selectedOptionItem: {
    borderColor: '#16A34A', // Green outline matching Screen 5
    backgroundColor: '#F0FDF4',
  },
  labelBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  selectedLabelBadge: {
    backgroundColor: '#16A34A',
    borderColor: '#16A34A',
  },
  labelText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  selectedLabelText: {
    color: '#FFFFFF',
  },
  optionContent: {
    flex: 1,
  },
  optionText: {
    fontSize: 15,
    color: theme.colors.textPrimary,
    lineHeight: 22,
    fontWeight: '500',
  },
  selectedOptionText: {
    fontWeight: '700',
    color: '#14532D',
  },
});

export default OptionSelector;

