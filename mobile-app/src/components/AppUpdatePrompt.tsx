import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  AppState,
  AppStateStatus,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { theme } from '../theme';
import { useLanguageStore } from '../store/useLanguageStore';
import { AppUpdateService, InstallProgressEvent } from '../services/AppUpdateService';
import { UpdateDecision } from '../services/updateHelpers';

const SNOOZE_KEY = 'propira_update_snooze_v1';
const SNOOZE_DURATION_MS = 6 * 60 * 60 * 1000; // 6 hours

export const AppUpdatePrompt: React.FC = () => {
  const lang = useLanguageStore((s) => s.lang);
  const isHindi = lang === 'hi';

  const [decision, setDecision] = useState<UpdateDecision | null>(null);
  const [visible, setVisible] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [readyToRestart, setReadyToRestart] = useState(false);

  const checkingRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const isSnoozed = async (versionCode: number): Promise<boolean> => {
    try {
      const raw = await AsyncStorage.getItem(SNOOZE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return (
        Number(parsed?.versionCode) === versionCode &&
        Date.now() - Number(parsed?.timestamp || 0) < SNOOZE_DURATION_MS
      );
    } catch {
      return false;
    }
  };

  const runUpdateCheck = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    try {
      const res = await AppUpdateService.checkForUpdates(isHindi);
      if (!res.shouldPrompt) return;

      if (res.mode === 'restart_ready') {
        setDecision(res);
        setReadyToRestart(true);
        setDownloading(false);
        setVisible(true);
        return;
      }

      if (res.mode === 'immediate' && res.source === 'play_store') {
        const flowResult = await AppUpdateService.startNativePlayUpdate(true);
        if (flowResult === 'started' || flowResult === 'canceled') {
          return;
        }
        // Fallback to modal if native flow couldn't start
      }

      if (!res.isForced && (await isSnoozed(res.latestVersionCode))) {
        return;
      }

      setDecision(res);
      setReadyToRestart(false);
      setVisible(true);
    } finally {
      checkingRef.current = false;
    }
  }, [isHindi]);

  useEffect(() => {
    const timer = setTimeout(() => {
      runUpdateCheck();
    }, 2800);

    const unsubProgress = AppUpdateService.subscribeInstallProgress(
      (evt: InstallProgressEvent) => {
        if (evt.status === 'downloading' || evt.status === 'pending') {
          setDownloading(true);
          setDownloadProgress(evt.progress || 0);
        } else if (evt.status === 'downloaded') {
          setDownloading(false);
          setReadyToRestart(true);
          setVisible(true);
        } else if (evt.status === 'failed' || evt.status === 'canceled') {
          setDownloading(false);
        }
      }
    );

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        runUpdateCheck();
      }
      appStateRef.current = nextState;
    });

    return () => {
      clearTimeout(timer);
      unsubProgress();
      appStateSub.remove();
    };
  }, [runUpdateCheck]);

  const handleLater = async () => {
    if (!decision || decision.isForced) return;
    setVisible(false);
    try {
      await AsyncStorage.setItem(
        SNOOZE_KEY,
        JSON.stringify({
          versionCode: decision.latestVersionCode,
          timestamp: Date.now(),
        })
      );
    } catch {
      // ignore
    }
  };

  const handleUpdateAction = async () => {
    if (readyToRestart) {
      const ok = await AppUpdateService.completeNativePlayUpdate();
      if (!ok) {
        await AppUpdateService.openPlayStorePage(decision?.playStoreUrl);
      }
      return;
    }

    if (decision?.source === 'play_store') {
      const flowStatus = await AppUpdateService.startNativePlayUpdate(
        Boolean(decision.isForced)
      );
      if (flowStatus === 'started') {
        if (!decision.isForced) {
          setDownloading(true);
          setVisible(false);
        }
        return;
      }
    }

    await AppUpdateService.openPlayStorePage(decision?.playStoreUrl);
  };

  if (!visible && !readyToRestart) {
    return null;
  }

  const isForced = Boolean(decision?.isForced);
  const titleText = readyToRestart
    ? isHindi
      ? 'अपडेट इंस्टॉल करने के लिए तैयार है!'
      : 'Update Ready to Install!'
    : isForced
      ? isHindi
        ? 'नया अपडेट आवश्यक है'
        : 'App Update Required'
      : isHindi
        ? 'नया अपडेट उपलब्ध है!'
        : 'New Update Available!';

  const bodyText = readyToRestart
    ? isHindi
      ? 'नवीनतम propira वर्ज़न डाउनलोड हो चुका है। बदलाव लागू करने के लिए ऐप रीस्टार्ट करें।'
      : 'The latest version of propira has finished downloading. Restart now to apply the update.'
    : decision?.notes ||
    (isHindi
      ? 'बेहतर परफॉर्मेंस और नए फीचर्स के लिए Google Play Store से ऐप अपडेट करें।'
      : 'Update propira on Google Play for the latest features, mock tests, and fixes.');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isForced) handleLater();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {readyToRestart
                ? isHindi
                  ? '✓ डाउनलोड पूर्ण'
                  : '✓ DOWNLOAD COMPLETE'
                : decision?.latestVersionName
                  ? `v${decision.latestVersionName}`
                  : 'GOOGLE PLAY UPDATE'}
            </Text>
          </View>

          <Text style={styles.title}>{titleText}</Text>
          <Text style={styles.desc}>{bodyText}</Text>

          {downloading && (
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${downloadProgress}%` }]} />
              </View>
              <Text style={styles.progressTxt}>
                {isHindi ? `डाउनलोड हो रहा है... ${downloadProgress}%` : `Downloading... ${downloadProgress}%`}
              </Text>
            </View>
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.primaryBtn}
            onPress={handleUpdateAction}
          >
            <Text style={styles.primaryBtnText}>
              {readyToRestart
                ? isHindi
                  ? 'रीस्टार्ट और अपडेट करें'
                  : 'Restart & Install Now'
                : isHindi
                  ? 'अभी अपडेट करें'
                  : 'Update Now'}
            </Text>
          </TouchableOpacity>

          {!isForced && !readyToRestart && (
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.laterBtn}
              onPress={handleLater}
            >
              <Text style={styles.laterBtnText}>
                {isHindi ? 'बाद में याद दिलाएं' : 'Remind Me Later'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.modal,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: theme.colors.primaryLight,
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    color: theme.colors.textPrimary,
    marginBottom: 8,
  },
  desc: {
    fontSize: 13.5,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: 18,
  },
  progressWrap: {
    marginBottom: 16,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primaryLight,
    borderRadius: 4,
  },
  progressTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.primaryLight,
    marginTop: 6,
  },
  primaryBtn: {
    backgroundColor: theme.colors.primaryLight,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  laterBtn: {
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 6,
  },
  laterBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
});

export default AppUpdatePrompt;

