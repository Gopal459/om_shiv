import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ScreenHeader, EmptyState } from '../../components/ui';
import { colors } from '../../theme/colors';

export interface PlaceholderScreenProps {
  title: string;
  subtitle?: string;
  description: string;
  showBack?: boolean;
  navigation?: any;
}

export const PlaceholderScreen: React.FC<PlaceholderScreenProps> = ({
  title,
  subtitle,
  description,
  showBack = false,
  navigation,
}) => {
  return (
    <View style={styles.container}>
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        showBack={showBack}
        onBack={() => navigation?.goBack?.()}
      />
      <View style={styles.body}>
        <EmptyState title={title} description={description} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
});

export default PlaceholderScreen;
