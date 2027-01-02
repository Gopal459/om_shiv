import React from 'react';
import { View, Text, ActivityIndicator, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../theme';

export const LoadingView: React.FC<{ message?: string }> = ({ message = 'Loading...' }) => (
  <View style={styles.box}>
    <ActivityIndicator size="large" color={theme.colors.primaryLight} />
    <Text style={styles.subtitle}>{message}</Text>
  </View>
);

export const EmptyView: React.FC<{
  title?: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({
  title = 'Nothing Available Yet',
  subtitle = 'Pull down to refresh or check back shortly.',
  actionLabel,
  onAction,
}) => (
  <View style={styles.box}>
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
    {actionLabel && onAction ? (
      <TouchableOpacity style={styles.btn} onPress={onAction}>
        <Text style={styles.btnText}>{actionLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export const ErrorView: React.FC<{
  message?: string;
  onRetry?: () => void;
}> = ({ message = 'Unable to connect to server. Please check your connection.', onRetry }) => (
  <View style={styles.box}>
    <Text style={styles.errorTitle}>Connection Issue</Text>
    <Text style={styles.subtitle}>{message}</Text>
    {onRetry ? (
      <TouchableOpacity style={styles.btn} onPress={onRetry}>
        <Text style={styles.btnText}>Retry</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#DC2626',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  btn: {
    marginTop: 16,
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});

