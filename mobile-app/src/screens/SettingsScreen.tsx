import React, { useEffect, useState } from 'react';
import { View, Text, Switch, ScrollView, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguageStore } from '../store/useLanguageStore';
import { AppUpdateService } from '../services/AppUpdateService';
import { NotificationService } from '../services/NotificationService';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

export const SettingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { isAuthenticated, logout } = useAuthStore();
  const { lang, setLang } = useLanguageStore();
  const isHindi = lang === 'hi';

  const [notifications, setNotifications] = useState(true);
  const [notifStatusText, setNotifStatusText] = useState('Checking...');
  const [syncingNotif, setSyncingNotif] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [versionLabel, setVersionLabel] = useState('1.0.5 (Build 6)');

  const refreshNotificationState = async (showAlert = false) => {
    setSyncingNotif(true);
    try {
      const st = await NotificationService.refreshSetup();
      const summary = st.hasToken
        ? `Ready (${st.tokenSynced ? 'Synced' : 'Local'} • ${st.topicSubscribed ? 'All Topics' : 'Direct'})`
        : st.lastError || 'Token pending';
      setNotifStatusText(summary);
      if (showAlert) {
        Alert.alert(
          'Push Notification Status',
          `Permission: ${st.permissionGranted ? 'Granted' : 'Check App Settings'}\n` +
          `FCM Token: ${st.hasToken ? st.tokenPreview : 'Not generated'}\n` +
          `Backend Sync: ${st.tokenSynced ? 'Connected' : 'Pending'}\n` +
          `Topic Subscription: ${st.topicSubscribed ? 'Subscribed (all_users)' : 'Pending'}` +
          (st.lastError ? `\nNote: ${st.lastError}` : '')
        );
      }
    } finally {
      setSyncingNotif(false);
    }
  };

  useEffect(() => {
    AppUpdateService.getInstalledVersion()
      .then((v) => {
        setVersionLabel(`${v.versionName} (Build ${v.versionCode})`);
      })
      .catch(() => { });
    const st = NotificationService.getStatus();
    if (st.hasToken) {
      setNotifStatusText(
        `Ready (${st.tokenSynced ? 'Synced' : 'Local'} • ${st.topicSubscribed ? 'All Topics' : 'Direct'})`
      );
    } else {
      refreshNotificationState(false);
    }
  }, []);

  const handleDeleteAccount = () => {
    Alert.alert(
      isHindi ? 'अकाउंट डिलीट करें?' : 'Delete Account?',
      isHindi
        ? 'क्या आप वाकई अपना propira अकाउंट और व्यक्तिगत डेटा स्थायी रूप से हटाना चाहते हैं? यह क्रिया वापस नहीं ली जा सकती।'
        : 'Are you sure you want to permanently delete your propira account and personal data? This action cannot be undone.',
      [
        { text: isHindi ? 'रद्द करें' : 'Cancel', style: 'cancel' },
        {
          text: isHindi ? 'हाँ, डिलीट करें' : 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await apiClient.delete(ENDPOINTS.AUTH.DELETE_ME);
              await logout();
              Alert.alert(
                isHindi ? 'अकाउंट हटाया गया' : 'Account Deleted',
                isHindi
                  ? 'आपका अकाउंट और व्यक्तिगत डेटा हटा दिया गया है।'
                  : 'Your account and personal information have been deleted.',
              );
              navigation.reset({
                index: 0,
                routes: [{ name: 'MainTabs', params: { screen: 'HomeTab' } }],
              });
            } catch {
              Alert.alert(
                isHindi ? 'त्रुटि' : 'Error',
                isHindi
                  ? 'अकाउंट डिलीट नहीं हो सका। कृपया बाद में पुनः प्रयास करें।'
                  : 'Unable to delete account right now. Please try again or contact support.',
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <Header title={isHindi ? 'सेटिंग्स' : 'Settings'} showBack onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{isHindi ? 'प्राथमिकताएं' : 'Preferences'}</Text>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.rowLabel}>Daily Quiz &amp; Exam Alerts</Text>
              <Text style={styles.rowSub}>Receive daily reminders &amp; new test alerts</Text>
            </View>
            <Switch
              value={notifications}
              onValueChange={(val) => {
                setNotifications(val);
                NotificationService.setNotificationsEnabled(val);
              }}
              trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
              thumbColor={notifications ? '#D7191F' : '#F7F7F8'}
            />
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={syncingNotif}
            onPress={() => refreshNotificationState(true)}
            style={styles.syncRow}
          >
            <Text style={styles.syncStatusText}>Push Status: {notifStatusText}</Text>
            <Text style={styles.syncBtnText}>{syncingNotif ? 'Syncing...' : 'Sync / Check'}</Text>
          </TouchableOpacity>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.rowLabel}>Prefer Hindi Language</Text>
              <Text style={styles.rowSub}>Show Hindi UI &amp; questions by default</Text>
            </View>
            <Switch
              value={isHindi}
              onValueChange={(val) => setLang(val ? 'hi' : 'en')}
              trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
              thumbColor={isHindi ? '#D7191F' : '#F7F7F8'}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>App Information</Text>
          <Text style={styles.meta}>propira Mobile • Version {versionLabel}</Text>
          <Text style={styles.meta}>Package: com.propira.app</Text>
        </View>

        {isAuthenticated && (
          <View style={[styles.card, styles.dangerCard]}>
            <Text style={styles.dangerTitle}>
              {isHindi ? 'अकाउंट व डेटा प्रबंधन' : 'Account & Data Control'}
            </Text>
            <Text style={styles.dangerSub}>
              {isHindi
                ? 'आप अपना अकाउंट और सभी व्यक्तिगत विवरण सीधे यहीं से स्थायी रूप से हटा सकते हैं।'
                : 'You can permanently delete your propira account and personal data directly from the app.'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={deleting}
              onPress={handleDeleteAccount}
              style={[styles.deleteBtn, deleting && { opacity: 0.6 }]}
            >
              <Text style={styles.deleteBtnText}>
                {deleting
                  ? isHindi
                    ? 'हटाया जा रहा है...'
                    : 'Deleting...'
                  : isHindi
                    ? 'मेरा अकाउंट डिलीट करें'
                    : 'Delete My Account'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.primary,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  rowSub: {
    fontSize: 11.5,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  meta: {
    fontSize: 12.5,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#F7F7F8',
    borderRadius: 10,
    marginBottom: 4,
  },
  syncStatusText: {
    flex: 1,
    fontSize: 11.5,
    color: theme.colors.textSecondary,
    fontWeight: '600',
    marginRight: 8,
  },
  syncBtnText: {
    fontSize: 12,
    color: theme.colors.primary,
    fontWeight: '800',
  },
  dangerCard: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  dangerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#991B1B',
    marginBottom: 6,
  },
  dangerSub: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 18,
    marginBottom: 12,
  },
  deleteBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  deleteBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

export default SettingsScreen;
