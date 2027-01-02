import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
  AppState,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import {
  BackIcon,
  MailIcon,
  GoogleLogoIcon,
  ArrowRightIcon,
  ShieldCheckIcon,
  LockIcon,
  UsersIcon,
  ChevronDownIcon,
  CheckCircleIcon,
} from '../../components/Icons';
import {
  DEFAULT_TARGET_EXAM_OPTIONS,
  TargetExamOption,
  sanitizeIndianPhone,
  validateAuthDetails,
  validateOtp,
  buildLoginOtpPayload,
  buildSignupOtpPayload,
  buildVerifyOtpPayload,
  extractAuthErrorMessage,
  extractGoogleSessionFromDeepLink,
} from './authValidation';

interface LoginScreenProps {
  navigation: any;
  route?: any;
  initialMode?: 'login' | 'signup';
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  navigation,
  route,
  initialMode,
}) => {
  const insets = useSafeAreaInsets();
  const routeMode = route?.params?.mode as 'login' | 'signup' | undefined;
  const redirectMessage = route?.params?.redirectMessage as string | undefined;
  const nextRoute = route?.params?.nextRoute as
    | { name: string; params?: any }
    | undefined;

  const [mode, setMode] = useState<'login' | 'signup'>(
    initialMode || routeMode || 'login',
  );
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form fields (1:1 parity with web /login)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [studentClass, setStudentClass] = useState('All Classes');
  const [otp, setOtp] = useState('');
  const [resendCountdown, setResendCountdown] = useState(30);

  // Target exam options & picker modal
  const [examOptions, setExamOptions] = useState<TargetExamOption[]>(
    DEFAULT_TARGET_EXAM_OPTIONS,
  );
  const [showExamPicker, setShowExamPicker] = useState(false);

  // Google OAuth state
  const [googlePendingSessionId, setGooglePendingSessionId] = useState<string | null>(null);
  const [showGoogleSetupModal, setShowGoogleSetupModal] = useState(false);
  const googlePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeGoogleSessionRef = useRef<string | null>(null);

  const setAuth = useAuthStore((s) => s.setAuth);
  const continueAsGuest = useAuthStore((s) => s.continueAsGuest);

  // Sync mode when route param changes
  useEffect(() => {
    if (routeMode === 'signup' || routeMode === 'login') {
      setMode(routeMode);
      setStep('details');
      setErrorMsg(null);
    }
  }, [routeMode]);

  // Fetch /classes from API if available, preserving website's 6 options as defaults
  useEffect(() => {
    let mounted = true;
    apiClient
      .get(ENDPOINTS.EXAMS.CLASSES)
      .then((res) => {
        if (!mounted) return;
        const list = Array.isArray(res.data) ? res.data : [];
        if (list.length > 0) {
          const mapped: TargetExamOption[] = list
            .filter((item: any) => item?.name)
            .map((item: any) => ({
              value: String(item.name),
              label: String(item.name),
            }));
          if (mapped.length > 0) {
            // Keep default "All Classes" option at top if not present
            const hasAll = mapped.some((o) => o.value === 'All Classes');
            setExamOptions(
              hasAll
                ? mapped
                : [DEFAULT_TARGET_EXAM_OPTIONS[0], ...mapped],
            );
          }
        }
      })
      .catch(() => {
        // Keep DEFAULT_TARGET_EXAM_OPTIONS
      });
    return () => {
      mounted = false;
    };
  }, []);

  // OTP resend 30-second countdown
  useEffect(() => {
    if (step !== 'otp' || resendCountdown <= 0) return;
    const timer = setTimeout(() => {
      setResendCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [step, resendCountdown]);

  const stopGooglePolling = useCallback(() => {
    if (googlePollRef.current) {
      clearInterval(googlePollRef.current);
      googlePollRef.current = null;
    }
    activeGoogleSessionRef.current = null;
    setGooglePendingSessionId(null);
  }, []);

  const completeAuthNavigation = useCallback(() => {
    if (nextRoute?.name) {
      if (navigation?.reset) {
        navigation.reset({
          index: 1,
          routes: [
            { name: 'MainTabs' },
            { name: nextRoute.name, params: nextRoute.params },
          ],
        });
      } else {
        navigation.replace(nextRoute.name, nextRoute.params);
      }
      return;
    }

    if (navigation?.reset) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'MainTabs' }],
      });
    } else {
      navigation.replace('MainTabs');
    }
  }, [navigation, nextRoute]);

  const checkGoogleSession = useCallback(
    async (sessionId: string) => {
      try {
        const url = ENDPOINTS.AUTH.GOOGLE_MOBILE_SESSION.replace(
          ':sessionId',
          encodeURIComponent(sessionId),
        );
        const res = await apiClient.get(url);
        const data = res.data || {};

        if (data.status === 'completed' && data.access_token) {
          stopGooglePolling();
          setIsLoading(false);
          const userData = data.user || {
            id: 0,
            full_name: 'Student',
            email: '',
            role: 'student',
            is_active: true,
          };
          setAuth(data.access_token, userData);
          completeAuthNavigation();
        } else if (data.status === 'error' || data.status === 'expired') {
          stopGooglePolling();
          setIsLoading(false);
          setErrorMsg(
            data.detail || 'Google Sign-In did not complete. Please try again.',
          );
        }
      } catch {
        // Ignore transient network poll errors while browser is open
      }
    },
    [completeAuthNavigation, setAuth, stopGooglePolling],
  );

  // Check if session passed directly via route params (e.g. from React Navigation deep link)
  useEffect(() => {
    const routeSession = route?.params?.session;
    if (routeSession) {
      checkGoogleSession(String(routeSession));
    }
  }, [route?.params?.session, checkGoogleSession]);

  // Listen for deep links (propira://auth/google?session=...) and app foreground resume
  useEffect(() => {
    const handleDeepLink = (event: { url: string }) => {
      const parsed = extractGoogleSessionFromDeepLink(event.url);
      if (parsed.sessionId) {
        checkGoogleSession(parsed.sessionId);
      } else if (parsed.error) {
        stopGooglePolling();
        setIsLoading(false);
        setErrorMsg(parsed.error);
      }
    };

    const linkSub =
      typeof Linking.addEventListener === 'function'
        ? Linking.addEventListener('url', handleDeepLink)
        : null;

    Linking.getInitialURL()
      .then((url) => {
        if (url) handleDeepLink({ url });
      })
      .catch(() => { });

    const appStateSub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (nextState) => {
          if (nextState === 'active' && activeGoogleSessionRef.current) {
            checkGoogleSession(activeGoogleSessionRef.current);
          }
        })
        : null;

    return () => {
      linkSub?.remove?.();
      appStateSub?.remove?.();
      if (googlePollRef.current) {
        clearInterval(googlePollRef.current);
        googlePollRef.current = null;
      }
    };
  }, [checkGoogleSession, stopGooglePolling]);

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setStep('details');
    setOtp('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handlePhoneChange = (text: string) => {
    setPhone(sanitizeIndianPhone(text));
    if (errorMsg) setErrorMsg(null);
  };

  const handleSendOtp = async () => {
    if (isLoading) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = validateAuthDetails(mode, {
      full_name: fullName,
      email,
      phone,
      student_class: studentClass,
    });

    if (!validation.valid) {
      setErrorMsg(validation.error || 'Please fill in all required fields.');
      return;
    }

    setIsLoading(true);
    try {
      const endpoint =
        mode === 'login'
          ? ENDPOINTS.AUTH.LOGIN_SEND_OTP
          : ENDPOINTS.AUTH.REGISTER_SEND_OTP;

      const payload =
        mode === 'login'
          ? buildLoginOtpPayload(email)
          : buildSignupOtpPayload({
            full_name: fullName,
            email,
            phone,
            student_class: studentClass,
          });

      await apiClient.post(endpoint, payload);
      setStep('otp');
      setOtp('');
      setResendCountdown(30);
      setSuccessMsg(`OTP sent successfully to your email: ${payload.email}`);
    } catch (err: any) {
      setErrorMsg(
        extractAuthErrorMessage(
          err,
          'Failed to send OTP. Please check your details and try again.',
        ),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (isLoading) return;
    setErrorMsg(null);

    if (!validateOtp(otp)) {
      setErrorMsg('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setIsLoading(true);
    try {
      const payload = buildVerifyOtpPayload(email, otp);
      const res = await apiClient.post(ENDPOINTS.AUTH.VERIFY_OTP, payload);
      const data = res.data || {};

      if (!data.access_token) {
        setErrorMsg('Verification succeeded but no session token was returned.');
        return;
      }

      setAuth(
        data.access_token,
        data.user || {
          id: 0,
          full_name: fullName.trim() || 'Student',
          email: payload.email,
          phone: sanitizeIndianPhone(phone),
          role: 'student',
          is_active: true,
        },
      );

      completeAuthNavigation();
    } catch (err: any) {
      setErrorMsg(
        extractAuthErrorMessage(
          err,
          'Invalid or expired OTP. Please check your email.',
        ),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isLoading) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      const res = await apiClient.post(ENDPOINTS.AUTH.GOOGLE_MOBILE_INIT, {
        student_class: studentClass || 'All Classes',
      });
      const data = res.data || {};

      if (!data.enabled || !data.auth_url || !data.session_id) {
        setIsLoading(false);
        setShowGoogleSetupModal(true);
        return;
      }

      const sessionId = String(data.session_id);
      activeGoogleSessionRef.current = sessionId;
      setGooglePendingSessionId(sessionId);

      // Start polling every 2s so sign-in finishes automatically on browser return
      if (googlePollRef.current) clearInterval(googlePollRef.current);
      googlePollRef.current = setInterval(() => {
        if (activeGoogleSessionRef.current) {
          checkGoogleSession(activeGoogleSessionRef.current);
        }
      }, 2000);

      await Linking.openURL(data.auth_url);
      setIsLoading(false);
    } catch (err: any) {
      stopGooglePolling();
      setIsLoading(false);
      setErrorMsg(
        extractAuthErrorMessage(
          err,
          'Unable to start Google Sign-In right now. Please try Email OTP.',
        ),
      );
    }
  };

  const handleGuest = () => {
    stopGooglePolling();
    continueAsGuest();
    navigation.replace('MainTabs');
  };

  const selectedExamLabel =
    examOptions.find((opt) => opt.value === studentClass)?.label ||
    studentClass ||
    'All Rajasthan Exams (General)';

  const canGoBack = navigation?.canGoBack?.() ?? false;

  return (
    <View style={styles.screenRoot}>
      {/* Soft Sky-Blue Backdrop Layers matching website hero gradient */}
      <View style={styles.topSkyWash} pointerEvents="none" />
      <View style={styles.bottomSkyWash} pointerEvents="none" />

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + (canGoBack ? 10 : 22),
              paddingBottom: Math.max(insets.bottom + 24, 32),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Optional Back Row */}
          {canGoBack && (
            <View style={styles.topNavRow}>
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backBtn}
                activeOpacity={0.75}
              >
                <BackIcon size={20} color="#0F172A" />
              </TouchableOpacity>
            </View>
          )}

          {/* Main Floating White Auth Card (matches website /login card 1:1) */}
          <View style={styles.card}>
            {/* 1. Top Flush Folder-Style Tabs: Login | Sign Up */}
            <View style={styles.tabsHeader}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => switchMode('login')}
                style={[
                  styles.tabButton,
                  mode === 'login' ? styles.tabButtonActive : styles.tabButtonInactive,
                ]}
              >
                <Text
                  style={[
                    styles.tabText,
                    mode === 'login' ? styles.tabTextActive : styles.tabTextInactive,
                  ]}
                >
                  Login
                </Text>
                {mode === 'login' && <View style={styles.tabIndicator} />}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => switchMode('signup')}
                style={[
                  styles.tabButton,
                  mode === 'signup' ? styles.tabButtonActive : styles.tabButtonInactive,
                ]}
              >
                <Text
                  style={[
                    styles.tabText,
                    mode === 'signup' ? styles.tabTextActive : styles.tabTextInactive,
                  ]}
                >
                  Sign Up
                </Text>
                {mode === 'signup' && <View style={styles.tabIndicator} />}
              </TouchableOpacity>
            </View>

            {/* Card Inner Body */}
            <View style={styles.cardBody}>
              {/* Optional Redirect Notice Banner */}
              {!!redirectMessage && (
                <View style={styles.noticeBanner}>
                  <View style={styles.noticeIconBox}>
                    <ShieldCheckIcon size={15} color="#FFFFFF" />
                  </View>
                  <Text style={styles.noticeText}>{redirectMessage}</Text>
                </View>
              )}

              {/* 2. Title & Branded Subtitle */}
              <View style={styles.titleBlock}>
                <Text style={styles.title}>
                  {step === 'otp'
                    ? 'Enter Verification Code'
                    : mode === 'login'
                      ? 'Welcome Back!'
                      : 'Create Your Account!'}
                </Text>
                {step === 'otp' ? (
                  <Text style={styles.subtitle}>
                    We have sent a 6-digit OTP to your email:{' '}
                    <Text style={styles.brandNavy}>{email.trim().toLowerCase()}</Text>
                  </Text>
                ) : mode === 'login' ? (
                  <Text style={styles.subtitle}>
                    Login to continue your preparation journey with{' '}
                    <Text style={styles.brandNavy}>Job</Text>
                    <Text style={styles.brandOrange}>Prep</Text>
                    <Text style={styles.brandNavy}>Nova</Text>.
                  </Text>
                ) : (
                  <Text style={styles.subtitle}>
                    Join 2 Lakh+ students preparing with{' '}
                    <Text style={styles.brandNavy}>Job</Text>
                    <Text style={styles.brandOrange}>Prep</Text>
                    <Text style={styles.brandNavy}>Nova</Text>.
                  </Text>
                )}
              </View>

              {/* 3. Segmented Auth Method Options (Email & Google) */}
              {step === 'details' && (
                <View style={styles.methodRow}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setErrorMsg(null)}
                    style={[styles.methodBtn, styles.methodBtnEmailActive]}
                  >
                    <MailIcon size={17} color="#D7191F" />
                    <Text style={styles.methodBtnEmailText}>Email</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleGoogleLogin}
                    disabled={isLoading}
                    style={[styles.methodBtn, styles.methodBtnGoogle]}
                  >
                    <GoogleLogoIcon size={17} />
                    <Text style={styles.methodBtnGoogleText}>Google</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Google OAuth Waiting Banner */}
              {googlePendingSessionId && (
                <View style={styles.googleWaitBanner}>
                  <ActivityIndicator size="small" color="#D7191F" />
                  <View style={styles.flexOne}>
                    <Text style={styles.googleWaitTitle}>
                      Completing Google Sign-In...
                    </Text>
                    <Text style={styles.googleWaitSub}>
                      Finish selecting your Google account in the browser, then return here.
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={stopGooglePolling}
                    style={styles.googleCancelBtn}
                  >
                    <Text style={styles.googleCancelTxt}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Inline Validation / API Error Alert */}
              {!!errorMsg && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              )}

              {/* Inline Success Info (e.g. OTP sent) */}
              {!!successMsg && step === 'otp' && !errorMsg && (
                <View style={styles.successBanner}>
                  <Text style={styles.successText}>{successMsg}</Text>
                </View>
              )}

              {/* 4. Step 1: Details Form OR Step 2: OTP Form */}
              {step === 'details' ? (
                <View style={styles.formStack}>
                  {/* Signup Field 1: Full Name */}
                  {mode === 'signup' && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>
                        Full Name <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Enter your full name"
                        placeholderTextColor="#94A3B8"
                        value={fullName}
                        onChangeText={(val) => {
                          setFullName(val);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        autoCapitalize="words"
                        returnKeyType="next"
                      />
                    </View>
                  )}

                  {/* Email Address (Required for both Login & Sign Up) */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      Email Address <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <TextInput
                      style={styles.input}
                      placeholder="name@gmail.com"
                      placeholderTextColor="#94A3B8"
                      value={email}
                      onChangeText={(val) => {
                        setEmail(val);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType={mode === 'login' ? 'done' : 'next'}
                      onSubmitEditing={mode === 'login' ? handleSendOtp : undefined}
                    />
                    <View style={styles.helperRow}>
                      <MailIcon size={13} color="#D7191F" />
                      <Text style={styles.helperText}>
                        OTP will be sent to this email address
                      </Text>
                    </View>
                  </View>

                  {/* Signup Field 3: Mobile Number with +91 box */}
                  {mode === 'signup' && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>
                        Mobile Number <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <View style={styles.phoneRow}>
                        <View style={styles.countryCodeBox}>
                          <Text style={styles.countryCodeText}>+91</Text>
                        </View>
                        <TextInput
                          style={[styles.input, styles.phoneInput]}
                          placeholder="Enter 10-digit mobile number"
                          placeholderTextColor="#94A3B8"
                          value={phone}
                          onChangeText={handlePhoneChange}
                          keyboardType="phone-pad"
                          maxLength={10}
                        />
                      </View>
                    </View>
                  )}

                  {/* Signup Field 4: Target Exam / Stream Dropdown */}
                  {mode === 'signup' && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>
                        Target Exam / Stream <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setShowExamPicker(true)}
                        style={styles.selectBox}
                      >
                        <Text style={styles.selectValueText} numberOfLines={1}>
                          {selectedExamLabel}
                        </Text>
                        <ChevronDownIcon size={16} color="#475569" />
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Primary Submit Button (Solid Orange matching screenshots) */}
                  <TouchableOpacity
                    activeOpacity={0.88}
                    disabled={isLoading}
                    onPress={handleSendOtp}
                    style={[
                      styles.primaryOrangeBtn,
                      isLoading && styles.primaryOrangeBtnLoading,
                    ]}
                  >
                    {isLoading ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <View style={styles.primaryBtnContent}>
                        <Text style={styles.primaryOrangeBtnText}>Send OTP</Text>
                        <ArrowRightIcon size={17} color="#FFFFFF" />
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                /* Step 2: Inline OTP Verification matching web /login */
                <View style={styles.formStack}>
                  <View style={styles.otpDestBanner}>
                    <Text style={styles.otpDestText} numberOfLines={2}>
                      Code sent to:{' '}
                      <Text style={styles.otpDestEmail}>
                        {email.trim().toLowerCase()}
                      </Text>
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setStep('details');
                        setOtp('');
                        setErrorMsg(null);
                      }}
                    >
                      <Text style={styles.changeEmailText}>Change Email</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Enter 6-Digit OTP</Text>
                    <TextInput
                      style={styles.otpInput}
                      placeholder="• • • • • •"
                      placeholderTextColor="#94A3B8"
                      value={otp}
                      onChangeText={(val) => {
                        setOtp(val.replace(/\D/g, '').slice(0, 6));
                        if (errorMsg) setErrorMsg(null);
                      }}
                      keyboardType="number-pad"
                      maxLength={6}
                      autoFocus
                    />
                  </View>

                  <View style={styles.resendRow}>
                    <Text style={styles.resendLabel}>Didn't receive code?</Text>
                    {resendCountdown > 0 ? (
                      <Text style={styles.resendTimerText}>
                        Resend in {resendCountdown}s
                      </Text>
                    ) : (
                      <TouchableOpacity onPress={handleSendOtp} disabled={isLoading}>
                        <Text style={styles.resendActionText}>Resend OTP</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.88}
                    disabled={isLoading || otp.length < 6}
                    onPress={handleVerifyOtp}
                    style={[
                      styles.primaryOrangeBtn,
                      (isLoading || otp.length < 6) && styles.primaryOrangeBtnLoading,
                    ]}
                  >
                    {isLoading ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <View style={styles.primaryBtnContent}>
                        <Text style={styles.primaryOrangeBtnText}>
                          {mode === 'login' ? 'Verify & Login' : 'Verify & Register'}
                        </Text>
                        <ArrowRightIcon size={17} color="#FFFFFF" />
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* 5. Terms & Conditions / Privacy Policy Note */}
              <Text style={styles.termsText}>
                By continuing, you agree to our{' '}
                <Text
                  style={styles.termsLink}
                  onPress={() => navigation.navigate('StaticInfo', { page: 'terms' })}
                >
                  Terms &amp; Conditions
                </Text>{' '}
                and{' '}
                <Text
                  style={styles.termsLink}
                  onPress={() => navigation.navigate('StaticInfo', { page: 'privacy' })}
                >
                  Privacy Policy
                </Text>
                .
              </Text>

              {/* 6. New to propira / Already have an account Box */}
              <View style={styles.switchBox}>
                <View style={styles.switchBoxLeft}>
                  {mode === 'login' ? (
                    <Text style={styles.switchBoxTitle}>
                      New to <Text style={styles.brandNavy}>Job</Text>
                      <Text style={styles.brandOrange}>Prep</Text>
                      <Text style={styles.brandNavy}>Nova</Text>?
                    </Text>
                  ) : (
                    <Text style={styles.switchBoxTitle}>
                      Already have an account?
                    </Text>
                  )}
                  <Text style={styles.switchBoxSub}>
                    {mode === 'login'
                      ? 'Create an account to get access to free tests, quizzes and more.'
                      : 'Sign in to access your saved tests and results.'}
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                  style={styles.switchPillBtn}
                >
                  <Text style={styles.switchPillText}>
                    {mode === 'login' ? 'Create New Account →' : 'Login to Account →'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* 7. 3 Trust Badges inside card bottom */}
              <View style={styles.trustRow}>
                <View style={styles.trustItem}>
                  <View style={[styles.trustIconCircle, { backgroundColor: '#E7F8F0' }]}>
                    <ShieldCheckIcon size={18} color="#10B981" />
                  </View>
                  <Text style={styles.trustTitle}>Safe &amp; Secure</Text>
                  <Text style={styles.trustSub}>Your data is protected</Text>
                </View>

                <View style={styles.trustItem}>
                  <View style={[styles.trustIconCircle, { backgroundColor: '#EAF2FE' }]}>
                    <LockIcon size={17} color="#D7191F" />
                  </View>
                  <Text style={styles.trustTitle}>Quick Login</Text>
                  <Text style={styles.trustSub}>Get started in seconds</Text>
                </View>

                <View style={styles.trustItem}>
                  <View style={[styles.trustIconCircle, { backgroundColor: '#FFF0EB' }]}>
                    <UsersIcon size={18} color="#D7191F" />
                  </View>
                  <Text style={styles.trustTitle}>Join 2L+ Students</Text>
                  <Text style={styles.trustSub}>Across Rajasthan &amp; India</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Hidden: Subtle Guest Browse Option below the floating card
          <TouchableOpacity
            onPress={handleGuest}
            style={styles.guestButton}
            activeOpacity={0.75}
          >
            <Text style={styles.guestText}>Continue as Guest Aspirant →</Text>
          </TouchableOpacity>
          */}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Target Exam / Stream Picker Modal */}
      <Modal
        visible={showExamPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowExamPicker(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowExamPicker(false)}
        >
          <Pressable style={styles.pickerCard} onPress={() => { }}>
            <Text style={styles.pickerTitle}>Select Target Exam / Stream</Text>
            <ScrollView style={styles.pickerList} showsVerticalScrollIndicator={false}>
              {examOptions.map((opt) => {
                const selected = opt.value === studentClass;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    activeOpacity={0.75}
                    onPress={() => {
                      setStudentClass(opt.value);
                      setShowExamPicker(false);
                    }}
                    style={[
                      styles.pickerOption,
                      selected && styles.pickerOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        selected && styles.pickerOptionTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {selected && <CheckCircleIcon size={16} color="#D7191F" />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              onPress={() => setShowExamPicker(false)}
              style={styles.pickerCloseBtn}
            >
              <Text style={styles.pickerCloseText}>Close</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Google Setup Guide Modal (shown only if GOOGLE_CLIENT_ID is missing on backend) */}
      <Modal
        visible={showGoogleSetupModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowGoogleSetupModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowGoogleSetupModal(false)}
        >
          <Pressable style={styles.pickerCard} onPress={() => { }}>
            <View style={styles.googleModalHeader}>
              <View style={styles.googleModalIconBox}>
                <GoogleLogoIcon size={20} />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.pickerTitle}>Google Sign-In Activation</Text>
                <Text style={styles.googleModalSub}>OAuth 2.0 Client Credentials</Text>
              </View>
            </View>
            <Text style={styles.googleModalBody}>
              Google OAuth is not configured on the backend yet. Please set{' '}
              <Text style={styles.brandNavy}>GOOGLE_CLIENT_ID</Text> and{' '}
              <Text style={styles.brandNavy}>GOOGLE_CLIENT_SECRET</Text> in{' '}
              <Text style={styles.termsLink}>backend/.env</Text> or continue using Email OTP.
            </Text>
            <TouchableOpacity
              onPress={() => setShowGoogleSetupModal(false)}
              style={styles.googleModalGotItBtn}
            >
              <Text style={styles.googleModalGotItText}>Got It</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#DCEEFD',
  },
  flexOne: {
    flex: 1,
  },
  topSkyWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: '#CCE5FD',
  },
  bottomSkyWash: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '38%',
    backgroundColor: '#EAF3FD',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  topNavRow: {
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
    overflow: 'hidden',
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 8,
  },
  tabsHeader: {
    flexDirection: 'row',
    backgroundColor: '#F7F7F8',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
  },
  tabButtonInactive: {
    backgroundColor: '#F7F7F8',
  },
  tabText: {
    fontSize: 15.5,
    letterSpacing: -0.2,
  },
  tabTextActive: {
    color: '#D7191F',
    fontWeight: '800',
  },
  tabTextInactive: {
    color: '#64748B',
    fontWeight: '700',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 22,
    right: 22,
    height: 3,
    borderRadius: 99,
    backgroundColor: '#D7191F',
  },
  cardBody: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 20,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    padding: 11,
    marginBottom: 14,
  },
  noticeIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B51419',
    lineHeight: 17,
  },
  titleBlock: {
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 23,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 5,
    lineHeight: 19,
  },
  brandNavy: {
    fontWeight: '800',
    color: '#0A192F',
  },
  brandOrange: {
    fontWeight: '800',
    color: '#D7191F',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  methodBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  methodBtnEmailActive: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1.75,
    borderColor: '#D7191F',
  },
  methodBtnEmailText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#D7191F',
  },
  methodBtnGoogle: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  methodBtnGoogleText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  googleWaitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  googleWaitTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B51419',
  },
  googleWaitSub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
    lineHeight: 15,
  },
  googleCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  googleCancelTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#DC2626',
    lineHeight: 17,
  },
  successBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  successText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#047857',
    lineHeight: 17,
  },
  formStack: {
    gap: 13,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  requiredStar: {
    color: '#F43F5E',
  },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 14.5,
    fontWeight: '500',
    color: '#0F172A',
  },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  helperText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D7191F',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryCodeBox: {
    width: 60,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F7F7F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryCodeText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#334155',
  },
  phoneInput: {
    flex: 1,
  },
  selectBox: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectValueText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '500',
    color: '#1E293B',
    marginRight: 8,
  },
  primaryOrangeBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#D7191F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  primaryOrangeBtnLoading: {
    backgroundColor: '#FF9E80',
    shadowOpacity: 0.12,
  },
  primaryBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryOrangeBtnText: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  otpDestBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  otpDestText: {
    flex: 1,
    fontSize: 12,
    color: '#B51419',
    lineHeight: 17,
  },
  otpDestEmail: {
    fontWeight: '800',
    color: '#0F172A',
  },
  changeEmailText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D7191F',
  },
  otpInput: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D7191F',
    backgroundColor: '#FFFFFF',
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 10,
    color: '#0F172A',
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resendLabel: {
    fontSize: 12.5,
    color: '#64748B',
  },
  resendTimerText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#94A3B8',
  },
  resendActionText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  termsText: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
    marginTop: 14,
  },
  termsLink: {
    color: '#D7191F',
    fontWeight: '700',
  },
  switchBox: {
    marginTop: 14,
    padding: 13,
    borderRadius: 16,
    backgroundColor: '#F0F6FE',
    borderWidth: 1,
    borderColor: '#D8E8FC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchBoxLeft: {
    flex: 1,
  },
  switchBoxTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  switchBoxSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
    lineHeight: 15.5,
  },
  switchPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#D7191F',
    backgroundColor: '#FFFFFF',
    flexShrink: 0,
  },
  switchPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  trustRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 4,
    gap: 6,
  },
  trustItem: {
    flex: 1,
    alignItems: 'center',
  },
  trustIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  trustTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  trustSub: {
    fontSize: 10,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
    lineHeight: 13.5,
  },
  guestButton: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 6,
  },
  guestText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  pickerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '72%',
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  pickerList: {
    maxHeight: 320,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  pickerOptionActive: {
    backgroundColor: '#FEF2F2',
  },
  pickerOptionText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
    marginRight: 8,
  },
  pickerOptionTextActive: {
    color: '#D7191F',
    fontWeight: '800',
  },
  pickerCloseBtn: {
    marginTop: 10,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  pickerCloseText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
  },
  googleModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  googleModalIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleModalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: -6,
  },
  googleModalBody: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 20,
    marginBottom: 16,
  },
  googleModalGotItBtn: {
    backgroundColor: '#D7191F',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  googleModalGotItText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13.5,
  },
});

export default LoginScreen;
