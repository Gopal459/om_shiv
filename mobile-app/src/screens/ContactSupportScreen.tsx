import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Modal,
  Linking,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { CheckCircleIcon, ChevronRightIcon } from '../components/Icons';
import {
  TARGET_EXAM_OPTIONS,
  QUERY_TYPE_OPTIONS,
  ContactOption,
  validateAndBuildContactPayload,
  extractApiErrorMessage,
} from '../components/About/contactHelpers';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

export const ContactSupportScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user } = useAuthStore();
  const { lang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [name, setName] = useState(user?.full_name || '');
  const [mobile, setMobile] = useState(user?.phone ? String(user.phone).slice(-10) : '');
  const [email, setEmail] = useState(user?.email || '');
  const [exam, setExam] = useState('RPSC RAS');
  const [queryType, setQueryType] = useState('Test Series Access');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [pickerType, setPickerType] = useState<'exam' | 'query' | null>(null);

  const selectedExamObj =
    TARGET_EXAM_OPTIONS.find((o) => o.value === exam) || TARGET_EXAM_OPTIONS[0];
  const selectedQueryObj =
    QUERY_TYPE_OPTIONS.find((o) => o.value === queryType) || QUERY_TYPE_OPTIONS[0];

  const handleSubmit = async () => {
    const check = validateAndBuildContactPayload(
      { name, mobile, email, exam, queryType, message },
      isHindi
    );

    if (!check.valid || !check.payload) {
      Alert.alert(
        isHindi ? 'आवश्यक जानकारी' : 'Required Fields',
        check.error || 'Please fill in all required fields.'
      );
      return;
    }

    setLoading(true);
    try {
      await apiClient.post(ENDPOINTS.CONTACT.SUBMIT, check.payload);
      setSubmitted(true);
      setName(user?.full_name || '');
      setMobile(user?.phone ? String(user.phone).slice(-10) : '');
      setEmail(user?.email || '');
      setExam('RPSC RAS');
      setQueryType('Test Series Access');
      setMessage('');
    } catch (err: any) {
      Alert.alert(
        isHindi ? 'त्रुटि' : 'Submission Error',
        extractApiErrorMessage(err, isHindi)
      );
    } finally {
      setLoading(false);
    }
  };

  const quickFaqs = [
    {
      q: isHindi
        ? 'पेमेंट कट गया परंतु टेस्ट सीरीज सक्रिय नहीं हुई?'
        : 'Payment deducted but test series is not active?',
      a: isHindi
        ? 'प्रायः बैंक सर्वर में 5-10 मिनट का विलंब होता है। प्रोफाइल में जाकर लॉगआउट करके पुनः लॉगिन करें। यदि समस्या बनी रहे तो अपनी ट्रांजेक्शन आईडी हमारे सपोर्ट पर भेजें।'
        : 'Bank servers sometimes take 5-10 minutes to sync. Try logging out and signing in again. If the issue persists, share your transaction ID via the contact form.',
    },
    {
      q: isHindi
        ? 'क्या टेस्ट मोबाइल और लैपटॉप दोनों पर चलेगा?'
        : 'Can I attempt tests on both Mobile and Laptop?',
      a: isHindi
        ? 'हाँ! propira मोबाइल ऐप और वेबसाइट दोनों पर उपलब्ध है। आप किसी भी डिवाइस पर निर्बाध परीक्षा दे सकते हैं।'
        : 'Yes! propira works seamlessly on both mobile app and desktop web browsers with synced progress.',
    },
    {
      q: isHindi
        ? 'क्या टेस्ट को पुनः हल (Re-attempt) किया जा सकता है?'
        : 'Can a submitted test be reviewed or re-attempted?',
      a: isHindi
        ? 'हाँ, एक बार सबमिट करने के बाद आप कभी भी विस्तृत समाधान व विश्लेषण देख सकते हैं और रिवीजन हेतु टेस्ट को दोबारा हल कर सकते हैं।'
        : 'Yes, after submitting you can review detailed bilingual solutions and analytics anytime and re-attempt tests for revision.',
    },
  ];

  const activePickerOptions: ContactOption[] =
    pickerType === 'exam' ? TARGET_EXAM_OPTIONS : QUERY_TYPE_OPTIONS;

  return (
    <View style={styles.container}>
      <Header
        title={isHindi ? 'संपर्क करें' : 'Contact Us'}
        showBack
        onBack={() => navigation.goBack()}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 1. Hero Header (Exact match to website /contact) */}
          <View style={styles.heroWrap}>
            <View style={StyleSheet.absoluteFillObject}>
              <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id="contactHeroGrad" x1="0" y1="0" x2="1" y2="0.3">
                    <Stop offset="0" stopColor="#1E1E1E" />
                    <Stop offset="0.52" stopColor="#0E2445" />
                    <Stop offset="1" stopColor="#B51419" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100" height="100" fill="url(#contactHeroGrad)" />
              </Svg>
            </View>

            <View style={styles.heroInner}>
              <View style={styles.heroPill}>
                <Text style={styles.heroPillTxt}>
                  ✨  {isHindi ? '24x7 समर्पित छात्र सहायता केंद्र • Helpdesk' : '24x7 Dedicated Student Helpdesk'}
                </Text>
              </View>

              <Text style={styles.heroTitle}>
                {isHindi ? 'संपर्क करें (Contact Us)' : 'Contact Us'}
              </Text>
              <Text style={styles.heroSub}>
                {isHindi
                  ? 'टेस्ट सीरीज़, पेमेंट सहायता, तकनीकी प्रश्न या परीक्षा मार्गदर्शन के लिए सीधे हमारी सपोर्ट टीम से जुड़ें।'
                  : 'Connect directly with our support team for any test series, payment assistance, technical queries, or exam guidance.'}
              </Text>
            </View>
          </View>

          {/* 2. Top 3 Direct Contact Cards (overlapping hero) */}
          <View style={styles.overlapCardsWrap}>
            {/* Helpline Card */}
            <View style={styles.infoCard}>
              <View style={[styles.infoIconBox, { backgroundColor: '#FEF2F2', borderColor: '#FEE2E2' }]}>
                <Text style={styles.infoEmoji}>📞</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoTitle}>
                  {isHindi ? 'हेल्पलाइन व व्हाट्सएप' : 'Helpline & WhatsApp'}
                </Text>
                <Text style={styles.infoDesc}>
                  {isHindi
                    ? 'सोमवार से शनिवार: 9:00 AM - 8:00 PM'
                    : 'Monday to Saturday: 9:00 AM - 8:00 PM'}
                </Text>
              </View>
            </View>

            {/* Email Card */}
            <View style={styles.infoCard}>
              <View style={[styles.infoIconBox, { backgroundColor: '#FEF2F2', borderColor: '#FEE2E2' }]}>
                <Text style={styles.infoEmoji}>✉️</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoTitle}>
                  {isHindi ? 'आधिकारिक ईमेल सहायता' : 'Official Email Support'}
                </Text>
                <Text style={styles.infoDesc}>
                  {isHindi ? '24 घंटे के भीतर विस्तृत उत्तर' : 'Detailed response within 24 hours'}
                </Text>
                <View style={styles.emailActionRow}>
                  <Text style={styles.emailValue}>propira@gmail.com</Text>
                  <TouchableOpacity
                    onPress={() => Linking.openURL('mailto:propira@gmail.com')}
                  >
                    <Text style={styles.emailActionLink}>
                      {isHindi ? 'ईमेल करें' : 'Email Us'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.billingNote}>
                  Billing &amp; Queries: propira@gmail.com
                </Text>
              </View>
            </View>

            {/* Office Address Card */}
            <View style={styles.infoCard}>
              <View style={[styles.infoIconBox, { backgroundColor: '#ECFDF5', borderColor: '#D1FAE5' }]}>
                <Text style={styles.infoEmoji}>📍</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoTitle}>
                  {isHindi ? 'मुख्य कार्यालय (Alwar Office)' : 'Head Office (Alwar Office)'}
                </Text>
                <Text style={styles.infoDesc}>propira</Text>
                <Text style={styles.addressTxt}>Alwar, Rajasthan - 302015</Text>
              </View>
            </View>
          </View>

          <View style={styles.bodyPad}>
            {/* 3. Contact Form Card */}
            <View style={styles.formCard}>
              <Text style={styles.formEyebrow}>SEND A MESSAGE</Text>
              <Text style={styles.formHeading}>
                {isHindi ? 'अपनी समस्या या प्रश्न साझा करें' : 'Share Your Query or Feedback'}
              </Text>
              <Text style={styles.formSub}>
                {isHindi
                  ? 'फॉर्म भरें, हमारी सपोर्ट टीम त्वरित रूप से आपके पंजीकृत नंबर या ईमेल पर संपर्क करेगी।'
                  : 'Fill out the form below and our support team will reach out promptly on your registered number or email.'}
              </Text>

              {submitted ? (
                <View style={styles.successBox}>
                  <View style={styles.successIconCircle}>
                    <CheckCircleIcon size={26} color="#059669" />
                  </View>
                  <Text style={styles.successTitle}>
                    {isHindi
                      ? 'संदेश सफलतापूर्वक प्राप्त हुआ!'
                      : 'Message Received Successfully!'}
                  </Text>
                  <Text style={styles.successDesc}>
                    {isHindi
                      ? 'धन्यवाद! हमारी सहायता टीम जल्द ही आपके संपर्क विवरण पर जवाब देगी।'
                      : 'Thank you! Our support team will respond to your contact details shortly.'}
                  </Text>
                  <TouchableOpacity
                    style={styles.successResetBtn}
                    onPress={() => setSubmitted(false)}
                  >
                    <Text style={styles.successResetTxt}>
                      {isHindi ? 'अन्य संदेश भेजें' : 'Send Another Message'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'पूरा नाम' : 'Full Name'} *
                    </Text>
                    <TextInput
                      style={styles.input}
                      placeholder={isHindi ? 'उदा. गोपाल शर्मा' : 'e.g. Gopal Sharma'}
                      placeholderTextColor="#94A3B8"
                      value={name}
                      onChangeText={setName}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'मोबाइल नंबर' : 'Mobile Number'} *
                    </Text>
                    <TextInput
                      style={styles.input}
                      placeholder={isHindi ? '10-अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                      maxLength={10}
                      value={mobile}
                      onChangeText={setMobile}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'ईमेल पता (वैकल्पिक)' : 'Email Address (Optional)'}
                    </Text>
                    <TextInput
                      style={styles.input}
                      placeholder="your.email@example.com"
                      placeholderTextColor="#94A3B8"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      value={email}
                      onChangeText={setEmail}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'लक्षित परीक्षा (Target Exam)' : 'Target Exam'}
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      style={styles.selectInput}
                      onPress={() => setPickerType('exam')}
                    >
                      <Text style={styles.selectValue} numberOfLines={1}>
                        {isHindi ? selectedExamObj.labelHi : selectedExamObj.labelEn}
                      </Text>
                      <Text style={styles.selectArrow}>▾</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'प्रश्न का प्रकार (Query Type)' : 'Query Type'}
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      style={styles.selectInput}
                      onPress={() => setPickerType('query')}
                    >
                      <Text style={styles.selectValue} numberOfLines={1}>
                        {isHindi ? selectedQueryObj.labelHi : selectedQueryObj.labelEn}
                      </Text>
                      <Text style={styles.selectArrow}>▾</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>
                      {isHindi ? 'संदेश विवरण' : 'Message Details'} *
                    </Text>
                    <TextInput
                      style={[styles.input, styles.textArea]}
                      placeholder={
                        isHindi
                          ? 'कृपया अपनी समस्या या प्रश्न का संक्षेप में विवरण लिखें...'
                          : 'Please briefly describe your question or issue...'
                      }
                      placeholderTextColor="#94A3B8"
                      multiline
                      numberOfLines={4}
                      value={message}
                      onChangeText={setMessage}
                    />
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.86}
                    disabled={loading}
                    onPress={handleSubmit}
                    style={[styles.submitBtn, loading && { opacity: 0.6 }]}
                  >
                    {loading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnTxt}>
                        ✈️  {isHindi ? 'संदेश भेजें (Send Message)' : 'Send Message'}
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>

            {/* 4. Quick Help FAQs Card */}
            <View style={styles.faqCard}>
              <Text style={styles.faqHeading}>
                ❓  {isHindi ? 'अक्सर पूछे जाने वाले त्वरित समाधान' : 'Quick Help Solutions'}
              </Text>

              {quickFaqs.map((item, idx) => (
                <View key={idx} style={styles.faqBox}>
                  <Text style={styles.faqQ}>{item.q}</Text>
                  <Text style={styles.faqA}>{item.a}</Text>
                </View>
              ))}

              <TouchableOpacity
                style={styles.allFaqsLink}
                onPress={() => navigation.navigate('StaticInfo', { page: 'faqs' })}
              >
                <Text style={styles.allFaqsTxt}>
                  {isHindi
                    ? 'सभी अक्सर पूछे जाने वाले प्रश्न देखें (View All FAQs)'
                    : 'View All Frequently Asked Questions'}
                </Text>
                <ChevronRightIcon size={15} color="#D7191F" />
              </TouchableOpacity>
            </View>

            {/* 5. Direct Support / Student Satisfaction Banner */}
            <View style={styles.supportBanner}>
              <View style={StyleSheet.absoluteFillObject}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                  <Defs>
                    <LinearGradient id="contactSupportGrad" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0" stopColor="#1E1E1E" />
                      <Stop offset="1" stopColor="#B51419" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100" height="100" fill="url(#contactSupportGrad)" />
                </Svg>
              </View>

              <View style={styles.supportBannerInner}>
                <Text style={styles.supportBadge}>🛡️  100% STUDENT SATISFACTION</Text>
                <Text style={styles.supportTitle}>
                  {isHindi
                    ? 'राजस्थान के अभ्यर्थियों का सच्चा साथी'
                    : 'True Companion of Rajasthan Aspirants'}
                </Text>
                <Text style={styles.supportDesc}>
                  {isHindi
                    ? 'हम छात्रों की हर समस्या को प्राथमिकता देते हैं। किसी भी असुविधा पर सीधे हमारे एकेडमिक मेंटर्स से बात करें।'
                    : 'We prioritize every student query. Reach out directly to our academic mentors for any assistance.'}
                </Text>
                <TouchableOpacity
                  style={styles.telegramBtn}
                  onPress={() => Linking.openURL('https://t.me/propira')}
                >
                  <Text style={styles.telegramBtnTxt}>
                    {isHindi ? 'टेलीग्राम कम्युनिटी से जुड़ें ↗' : 'Join Telegram Community ↗'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Dropdown Picker Modal for Target Exam & Query Type */}
      <Modal
        visible={pickerType !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerType(null)}
      >
        <TouchableOpacity
          style={styles.pickerOverlay}
          activeOpacity={1}
          onPress={() => setPickerType(null)}
        >
          <View style={styles.pickerCard}>
            <Text style={styles.pickerTitle}>
              {pickerType === 'exam'
                ? isHindi
                  ? 'लक्षित परीक्षा चुनें'
                  : 'Select Target Exam'
                : isHindi
                  ? 'प्रश्न का प्रकार चुनें'
                  : 'Select Query Type'}
            </Text>

            {activePickerOptions.map((opt) => {
              const isSelected =
                pickerType === 'exam' ? exam === opt.value : queryType === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.pickerRow, isSelected && styles.pickerRowActive]}
                  onPress={() => {
                    if (pickerType === 'exam') setExam(opt.value);
                    else setQueryType(opt.value);
                    setPickerType(null);
                  }}
                >
                  <Text style={[styles.pickerRowTxt, isSelected && styles.pickerRowTxtActive]}>
                    {isHindi ? opt.labelHi : opt.labelEn}
                  </Text>
                  {isSelected ? <Text style={styles.pickerCheck}>✓</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  scrollContent: {
    paddingBottom: 36,
  },
  heroWrap: {
    position: 'relative',
    overflow: 'hidden',
  },
  heroInner: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 42,
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  heroPillTxt: {
    color: '#FB923C',
    fontSize: 11,
    fontWeight: '800',
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  heroSub: {
    color: '#CBD5E1',
    fontSize: 13.5,
    lineHeight: 21,
  },
  overlapCardsWrap: {
    paddingHorizontal: 16,
    marginTop: -24,
    gap: 10,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    ...theme.shadows.card,
  },
  infoIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoEmoji: {
    fontSize: 19,
  },
  infoTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  infoDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  emailActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 8,
  },
  emailValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  emailActionLink: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D7191F',
  },
  billingNote: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 3,
  },
  addressTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#334155',
    marginTop: 4,
  },
  bodyPad: {
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 18,
    marginBottom: 16,
    ...theme.shadows.card,
  },
  formEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B51419',
    letterSpacing: 1,
  },
  formHeading: {
    fontSize: 19,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 4,
  },
  formSub: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 19,
    marginTop: 4,
    marginBottom: 16,
  },
  field: {
    marginBottom: 13,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: '#0F172A',
  },
  selectInput: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectValue: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0F172A',
    marginRight: 8,
  },
  selectArrow: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '700',
  },
  textArea: {
    height: 104,
    textAlignVertical: 'top',
  },
  submitBtn: {
    backgroundColor: '#D7191F',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitBtnTxt: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  successIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#065F46',
    textAlign: 'center',
    marginBottom: 6,
  },
  successDesc: {
    fontSize: 12.5,
    color: '#047857',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 14,
  },
  successResetBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  successResetTxt: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  faqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 18,
    marginBottom: 16,
    ...theme.shadows.card,
  },
  faqHeading: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 12,
  },
  faqBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 13,
    marginBottom: 10,
  },
  faqQ: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 4,
  },
  faqA: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  allFaqsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  allFaqsTxt: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  supportBanner: {
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  supportBannerInner: {
    padding: 18,
  },
  supportBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FB923C',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  supportTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  supportDesc: {
    fontSize: 12.5,
    color: '#CBD5E1',
    lineHeight: 19,
    marginBottom: 14,
  },
  telegramBtn: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  telegramBtnTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  pickerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
  },
  pickerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
    backgroundColor: '#F7F7F8',
  },
  pickerRowActive: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  pickerRowTxt: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
    flex: 1,
  },
  pickerRowTxtActive: {
    color: '#B51419',
    fontWeight: '800',
  },
  pickerCheck: {
    color: '#D7191F',
    fontSize: 15,
    fontWeight: '900',
    marginLeft: 8,
  },
});

export default ContactSupportScreen;
