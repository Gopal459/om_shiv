import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { ArrowRightIcon, BackIcon, ShieldCheckIcon, LockIcon, UsersIcon } from '../../components/Icons';
import {
  validateOtp,
  buildVerifyOtpPayload,
  extractAuthErrorMessage,
} from './authValidation';

interface OtpScreenProps {
  route: any;
  navigation: any;
}

export const OtpScreen: React.FC<OtpScreenProps> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { email, isLogin, registerPayload } = route.params || {
    email: '',
    isLogin: true,
  };
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resendCountdown, setResendCountdown] = useState(30);
  const setAuth = useAuthStore((s) => s.setAuth);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setTimeout(() => setResendCountdown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  const handleVerifyOtp = async () => {
    if (loading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    if (!validateOtp(otp)) {
      setErrorMsg('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setLoading(true);
    try {
      const payload = buildVerifyOtpPayload(email, otp);
      const res = await apiClient.post(ENDPOINTS.AUTH.VERIFY_OTP, payload);
      const { access_token, user } = res.data || {};
      if (!access_token) {
        setErrorMsg('Verification failed: missing session token.');
        return;
      }
      setAuth(access_token, user);
      navigation.replace('MainTabs');
    } catch (err: any) {
      setErrorMsg(
        extractAuthErrorMessage(err, 'Invalid or expired OTP. Please check your email.'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (loading || resendCountdown > 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (isLogin || !registerPayload) {
        await apiClient.post(ENDPOINTS.AUTH.LOGIN_SEND_OTP, {
          email: String(email || '').trim().toLowerCase(),
        });
      } else {
        await apiClient.post(ENDPOINTS.AUTH.REGISTER_SEND_OTP, registerPayload);
      }
      setResendCountdown(30);
      setInfoMsg(`A fresh 6-digit OTP was sent to ${email}`);
    } catch (err: any) {
      setErrorMsg(
        extractAuthErrorMessage(err, 'Failed to resend OTP. Please try again shortly.'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.screenRoot}>
      <View style={styles.topSkyWash} pointerEvents="none" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {navigation?.canGoBack?.() && (
            <View style={styles.topNavRow}>
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backBtn}
              >
                <BackIcon size={20} color="#0F172A" />
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.title}>Enter Verification Code</Text>
            <Text style={styles.subtitle}>
              We have sent a 6-digit OTP to your email:{' '}
              <Text style={styles.emailHighlight}>{email}</Text>
            </Text>

            {!!errorMsg && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            )}
            {!!infoMsg && !errorMsg && (
              <View style={styles.infoBanner}>
                <Text style={styles.infoText}>{infoMsg}</Text>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Enter 6-Digit OTP</Text>
              <TextInput
                style={styles.otpInput}
                placeholder="• • • • • •"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={(val) => {
                  setOtp(val.replace(/\D/g, '').slice(0, 6));
                  if (errorMsg) setErrorMsg(null);
                }}
                autoFocus
              />
            </View>

            <View style={styles.resendRow}>
              <Text style={styles.resendLabel}>Didn't receive code?</Text>
              {resendCountdown > 0 ? (
                <Text style={styles.resendTimer}>Resend in {resendCountdown}s</Text>
              ) : (
                <TouchableOpacity onPress={handleResend}>
                  <Text style={styles.resendAction}>Resend OTP</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              disabled={loading || otp.length < 6}
              onPress={handleVerifyOtp}
              style={[
                styles.primaryOrangeBtn,
                (loading || otp.length < 6) && styles.primaryOrangeBtnDisabled,
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.btnContent}>
                  <Text style={styles.primaryOrangeBtnText}>
                    {isLogin ? 'Verify & Login' : 'Verify & Register'}
                  </Text>
                  <ArrowRightIcon size={17} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>

            <View style={styles.trustRow}>
              <View style={styles.trustItem}>
                <View style={[styles.trustCircle, { backgroundColor: '#E7F8F0' }]}>
                  <ShieldCheckIcon size={17} color="#10B981" />
                </View>
                <Text style={styles.trustTitle}>Safe &amp; Secure</Text>
              </View>
              <View style={styles.trustItem}>
                <View style={[styles.trustCircle, { backgroundColor: '#EAF2FE' }]}>
                  <LockIcon size={16} color="#D7191F" />
                </View>
                <Text style={styles.trustTitle}>Quick Login</Text>
              </View>
              <View style={styles.trustItem}>
                <View style={[styles.trustCircle, { backgroundColor: '#FFF0EB' }]}>
                  <UsersIcon size={17} color="#D7191F" />
                </View>
                <Text style={styles.trustTitle}>2L+ Students</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#DCEEFD',
  },
  topSkyWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: '#CCE5FD',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  topNavRow: {
    marginBottom: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
    lineHeight: 19,
  },
  emailHighlight: {
    fontWeight: '800',
    color: '#0F172A',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 11,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  infoBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 11,
    padding: 10,
    marginBottom: 12,
  },
  infoText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#047857',
  },
  fieldGroup: {
    gap: 6,
    marginBottom: 12,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  otpInput: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D7191F',
    backgroundColor: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
    color: '#0F172A',
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  resendLabel: {
    fontSize: 12.5,
    color: '#64748B',
  },
  resendTimer: {
    fontSize: 12.5,
    color: '#94A3B8',
    fontWeight: '600',
  },
  resendAction: {
    fontSize: 12.5,
    color: '#D7191F',
    fontWeight: '800',
  },
  primaryOrangeBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#D7191F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  primaryOrangeBtnDisabled: {
    backgroundColor: '#FF9E80',
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryOrangeBtnText: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  trustRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
  },
  trustItem: {
    alignItems: 'center',
    gap: 5,
  },
  trustCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
});

export default OtpScreen;
