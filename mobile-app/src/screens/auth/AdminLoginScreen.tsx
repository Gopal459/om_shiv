import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Image,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { AdminLoginResponse, RequestOtpResponse } from '../../types/auth';
import { getHomeRouteForRole } from '../../utils/permissions';
import { colors } from '../../theme/colors';
import { LockIcon, ShieldCheckIcon } from '../../components/Icons';
import {
  KeyRoundIcon,
  PhoneIcon,
  UserOutlineIcon,
  AlertCircleIcon,
  EyeIcon,
  EyeOffIcon,
} from '../../components/CrmIcons';

import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';

type LoginMode = 'PASSWORD' | 'OTP';

type AdminLoginScreenProps = NativeStackScreenProps<RootStackParamList, 'Login'>;

const extractApiError = (err: any, fallback: string): string => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  const msg = err?.response?.data?.message || err?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
};

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  navigation,
  route,
}) => {
  const insets = useSafeAreaInsets();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [loginMode, setLoginMode] = useState<LoginMode>('PASSWORD');

  // Password login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // OTP login state
  const [mobile, setMobile] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [otp, setOtp] = useState('');
  const [channel, setChannel] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>(() =>
    route?.params?.reason === 'session_expired'
      ? 'Your session has expired. Please sign in again.'
      : '',
  );

  useEffect(() => {
    if (route?.params?.reason === 'session_expired') {
      setError('Your session has expired. Please sign in again.');
    }
  }, [route?.params?.reason]);

  const completeLogin = (data: AdminLoginResponse) => {
    if (!data?.access_token || !data?.user) {
      throw new Error('Invalid authentication response from server.');
    }
    setAuth(data.access_token, data.user);
    const homeRoute = getHomeRouteForRole(data.user);
    if (homeRoute === 'PropertyVerification') {
      navigation.reset({
        index: 1,
        routes: [{ name: 'MainTabs' }, { name: 'PropertyVerification' }],
      });
    } else if (homeRoute === 'CPPortal') {
      navigation.reset({
        index: 1,
        routes: [{ name: 'MainTabs' }, { name: 'CPPortal' }],
      });
    } else {
      navigation.replace('MainTabs');
    }
  };

  const handlePasswordLogin = async () => {
    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setError('Please enter your username, email, or employee ID.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post<AdminLoginResponse>(
        ADMIN_ENDPOINTS.AUTH.LOGIN,
        { username: trimmedUser, password },
      );
      completeLogin(res.data);
    } catch (err: any) {
      setError(extractApiError(err, 'Unable to sign in. Please verify your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    const cleanedMobile = mobile.replace(/\D/g, '').slice(-10);
    if (cleanedMobile.length !== 10) {
      setError('Please enter a valid 10-digit registered mobile number.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post<RequestOtpResponse>(
        ADMIN_ENDPOINTS.AUTH.REQUEST_OTP,
        { mobile: cleanedMobile },
      );
      setMobile(cleanedMobile);
      setSessionId(res.data.session_id);
      setChannel(res.data.channel || 'WHATSAPP');
    } catch (err: any) {
      setError(extractApiError(err, 'Failed to send OTP. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const trimmedOtp = otp.replace(/\D/g, '');
    if (trimmedOtp.length < 4) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post<AdminLoginResponse>(
        ADMIN_ENDPOINTS.AUTH.VERIFY_OTP,
        { session_id: sessionId, otp: trimmedOtp },
      );
      completeLogin(res.data);
    } catch (err: any) {
      setError(extractApiError(err, 'Invalid or expired OTP. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (mode: LoginMode) => {
    setLoginMode(mode);
    setError('');
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top + 28, 44),
              paddingBottom: Math.max(insets.bottom + 24, 32),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Brand Header */}
          <View style={styles.brandHeader}>
            <View style={styles.logoCard}>
              <Image
                source={require('../../assets/splash_logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.brandTitle}>
              Propira <Text style={styles.brandTitleAccent}>CRM</Text>
            </Text>
            <Text style={styles.brandSubtitle}>
              Enterprise Real Estate Engine & Admin Portal
            </Text>
          </View>

          {/* Auth Card */}
          <View style={styles.card}>
            {/* Segmented Mode Switcher */}
            <View style={styles.segmentedControl}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => switchMode('PASSWORD')}
                style={[
                  styles.segmentButton,
                  loginMode === 'PASSWORD' && styles.segmentButtonActive,
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: loginMode === 'PASSWORD' }}
              >
                <KeyRoundIcon
                  size={15}
                  color={loginMode === 'PASSWORD' ? colors.textWhite : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentLabel,
                    loginMode === 'PASSWORD' && styles.segmentLabelActive,
                  ]}
                >
                  Admin / Staff
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => switchMode('OTP')}
                style={[
                  styles.segmentButton,
                  loginMode === 'OTP' && styles.segmentButtonActive,
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: loginMode === 'OTP' }}
              >
                <PhoneIcon
                  size={15}
                  color={loginMode === 'OTP' ? colors.textWhite : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentLabel,
                    loginMode === 'OTP' && styles.segmentLabelActive,
                  ]}
                >
                  WhatsApp OTP
                </Text>
              </TouchableOpacity>
            </View>

            {/* Error Banner */}
            {error ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AlertCircleIcon size={18} color="#B91C1C" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* PASSWORD MODE */}
            {loginMode === 'PASSWORD' ? (
              <View style={styles.form}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Username / Email / Employee ID</Text>
                  <View style={styles.inputWrapper}>
                    <UserOutlineIcon size={17} color={colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      value={username}
                      onChangeText={(t) => {
                        setUsername(t);
                        if (error) setError('');
                      }}
                      placeholder="e.g. admin or EMP-0001"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="next"
                      editable={!loading}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Password</Text>
                  <View style={styles.inputWrapper}>
                    <LockIcon size={16} color={colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      value={password}
                      onChangeText={(t) => {
                        setPassword(t);
                        if (error) setError('');
                      }}
                      placeholder="••••••••"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      onSubmitEditing={handlePasswordLogin}
                      editable={!loading}
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword((prev) => !prev)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOffIcon size={18} color={colors.textSecondary} />
                      ) : (
                        <EyeIcon size={18} color={colors.textSecondary} />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={loading}
                  onPress={handlePasswordLogin}
                  style={[styles.primaryButton, loading && styles.buttonDisabled]}
                >
                  {loading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color={colors.textWhite} />
                      <Text style={styles.primaryButtonText}>AUTHENTICATING...</Text>
                    </View>
                  ) : (
                    <Text style={styles.primaryButtonText}>SIGN IN TO ADMIN CONSOLE</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : !sessionId ? (
              /* OTP STEP 1: REQUEST */
              <View style={styles.form}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Registered 10-Digit Mobile Number</Text>
                  <View style={styles.inputWrapper}>
                    <PhoneIcon size={16} color={colors.textMuted} />
                    <Text style={styles.countryPrefix}>+91</Text>
                    <TextInput
                      style={styles.input}
                      value={mobile}
                      onChangeText={(t) => {
                        setMobile(t.replace(/[^\d]/g, '').slice(0, 10));
                        if (error) setError('');
                      }}
                      placeholder="9829012345"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="phone-pad"
                      maxLength={10}
                      returnKeyType="done"
                      onSubmitEditing={handleRequestOtp}
                      editable={!loading}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={loading}
                  onPress={handleRequestOtp}
                  style={[styles.primaryButton, loading && styles.buttonDisabled]}
                >
                  {loading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color={colors.textWhite} />
                      <Text style={styles.primaryButtonText}>SENDING OTP...</Text>
                    </View>
                  ) : (
                    <Text style={styles.primaryButtonText}>SEND WHATSAPP OTP</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              /* OTP STEP 2: VERIFY */
              <View style={styles.form}>
                <View style={styles.infoBanner}>
                  <Text style={styles.infoBannerText}>
                    OTP sent via {channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS Fallback'} to +91 {mobile}
                  </Text>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Enter 6-Digit Verification Code</Text>
                  <TextInput
                    style={styles.otpInput}
                    value={otp}
                    onChangeText={(t) => {
                      setOtp(t.replace(/[^\d]/g, '').slice(0, 6));
                      if (error) setError('');
                    }}
                    placeholder="123456"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={6}
                    returnKeyType="done"
                    onSubmitEditing={handleVerifyOtp}
                    editable={!loading}
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={loading}
                  onPress={handleVerifyOtp}
                  style={[styles.primaryButton, loading && styles.buttonDisabled]}
                >
                  {loading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color={colors.textWhite} />
                      <Text style={styles.primaryButtonText}>VERIFYING...</Text>
                    </View>
                  ) : (
                    <Text style={styles.primaryButtonText}>VERIFY & ENTER CONSOLE</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setSessionId('');
                    setOtp('');
                    setError('');
                  }}
                  disabled={loading}
                  style={styles.linkButton}
                >
                  <Text style={styles.linkButtonText}>Use a different mobile number</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Security Footer */}
            <View style={styles.securityFooter}>
              <ShieldCheckIcon size={15} color={colors.emerald} />
              <Text style={styles.securityText}>
                Role-Based Permissions & TLS 256-Bit Encryption
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoCard: {
    backgroundColor: colors.card,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
    marginBottom: 14,
  },
  logoImage: {
    width: 150,
    height: 54,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  brandTitleAccent: {
    color: colors.primary,
  },
  brandSubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 4,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 20,
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  segmentButtonActive: {
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  segmentLabelActive: {
    color: colors.textWhite,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#B91C1C',
    lineHeight: 18,
  },
  infoBanner: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoBannerText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#15803D',
    textAlign: 'center',
  },
  form: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
    gap: 10,
  },
  countryPrefix: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    paddingRight: 4,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    paddingVertical: 10,
  },
  otpInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    minHeight: 54,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.textPrimary,
    paddingHorizontal: 16,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: colors.textWhite,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  linkButton: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  linkButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
  securityFooter: {
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  securityText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.textSecondary,
  },
});

export default AdminLoginScreen;
