import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { IndiaMapSvg } from '../Icons';

interface AllIndiaBannerProps {
  onPress: () => void;
}

export const AllIndiaBanner: React.FC<AllIndiaBannerProps> = ({ onPress }) => {
  return (
    <TouchableOpacity activeOpacity={0.88} onPress={onPress} style={styles.container}>
      <View style={styles.left}>
        <View style={styles.mapBox}>
          <IndiaMapSvg size={50} />
        </View>
        <View style={styles.textContainer}>
          <Text style={styles.title}>All India{'\n'}Government Exams</Text>
          <Text style={styles.exploreLink}>Explore Now →</Text>
        </View>
      </View>

      {/* Vibrant Orange Pill Action Button matching Screen 2 */}
      <View style={styles.orangePill}>
        <Text style={styles.pillArrows}>✦  →</Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#EBF5FF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#FECACA',
    marginTop: 6,
    marginBottom: 16,
    ...theme.shadows.card,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  mapBox: {
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 19,
  },
  exploreLink: {
    fontSize: 12,
    color: theme.colors.primaryLight,
    fontWeight: '700',
    marginTop: 4,
  },
  orangePill: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },
  pillArrows: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
});

export default AllIndiaBanner;
