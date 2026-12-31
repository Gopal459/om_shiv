import { NativeModules, NativeEventEmitter, Platform, Linking } from 'react-native';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import {
  PlayUpdateInfo,
  RemoteVersionResponse,
  UpdateDecision,
  DEFAULT_PACKAGE_NAME,
  getPlayStoreUrl,
  pickPlayUpdateMode,
  evaluateRemoteVersionUpdate,
} from './updateHelpers';

interface InstalledAppVersion {
  versionCode: number;
  versionName: string;
  packageName: string;
}

export interface InstallProgressEvent {
  status: 'pending' | 'downloading' | 'downloaded' | 'installing' | 'installed' | 'failed' | 'canceled' | 'unknown';
  progress: number;
}

const getNativeModule = () =>
  Platform.OS === 'android' ? NativeModules?.InAppUpdateModule : null;

export const AppUpdateService = {
  async getInstalledVersion(): Promise<InstalledAppVersion> {
    const mod = getNativeModule();
    if (mod?.getAppVersion) {
      try {
        const res = await mod.getAppVersion();
        return {
          versionCode: Number(res?.versionCode) || 1,
          versionName: String(res?.versionName || '1.0.0'),
          packageName: String(res?.packageName || DEFAULT_PACKAGE_NAME),
        };
      } catch {
        // Fallback below
      }
    }
    return {
      versionCode: 1,
      versionName: '1.0.0',
      packageName: DEFAULT_PACKAGE_NAME,
    };
  },

  async checkPlayStoreUpdate(): Promise<PlayUpdateInfo> {
    const mod = getNativeModule();
    if (!mod?.checkForPlayUpdate) {
      return { status: 'unavailable' };
    }
    try {
      const info = await mod.checkForPlayUpdate();
      return (info || { status: 'unavailable' }) as PlayUpdateInfo;
    } catch {
      return { status: 'unavailable' };
    }
  },

  async startNativePlayUpdate(immediate: boolean): Promise<string> {
    const mod = getNativeModule();
    if (!mod?.startPlayUpdate) return 'unavailable';
    try {
      return await mod.startPlayUpdate(Boolean(immediate));
    } catch {
      return 'error';
    }
  },

  async completeNativePlayUpdate(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod?.completePlayUpdate) return false;
    try {
      return Boolean(await mod.completePlayUpdate());
    } catch {
      return false;
    }
  },

  async openPlayStorePage(customUrl?: string): Promise<void> {
    const mod = getNativeModule();
    if (mod?.openPlayStore && !customUrl) {
      try {
        const ok = await mod.openPlayStore();
        if (ok) return;
      } catch {
        // fallback to Linking
      }
    }
    const url = customUrl || getPlayStoreUrl(DEFAULT_PACKAGE_NAME);
    Linking.openURL(url).catch(() => { });
  },

  subscribeInstallProgress(callback: (evt: InstallProgressEvent) => void): () => void {
    const mod = getNativeModule();
    if (!mod) return () => { };
    const emitter = new NativeEventEmitter(mod);
    const sub = emitter.addListener('InAppUpdateState', (evt: InstallProgressEvent) => {
      if (evt) callback(evt);
    });
    return () => sub.remove();
  },

  /**
   * Unified update check:
   * 1) Queries Google Play In-App Updates SDK directly (automatic on Play Store releases)
   * 2) Falls back to backend /system/app-version for force-update or non-Play installs
   */
  async checkForUpdates(isHindi = false): Promise<UpdateDecision> {
    const installed = await this.getInstalledVersion();
    const playInfo = await this.checkPlayStoreUpdate();
    const playMode = pickPlayUpdateMode(playInfo);

    if (playMode !== 'none') {
      return {
        shouldPrompt: true,
        isForced: playMode === 'immediate',
        source: 'play_store',
        mode: playMode,
        latestVersionCode: Number(playInfo.availableVersionCode) || installed.versionCode + 1,
        playStoreUrl: getPlayStoreUrl(installed.packageName),
        notes: isHindi
          ? 'Google Play Store पर propira का नया और बेहतर वर्ज़न उपलब्ध है।'
          : 'A newer, improved version of propira is available on Google Play.',
      };
    }

    // Fallback to backend version endpoint
    try {
      const res = await apiClient.get<RemoteVersionResponse>(ENDPOINTS.SYSTEM.APP_VERSION, {
        timeout: 6000,
      });
      return evaluateRemoteVersionUpdate(installed.versionCode, res.data, isHindi);
    } catch {
      return {
        shouldPrompt: false,
        isForced: false,
        source: 'none',
        mode: 'none',
        latestVersionCode: installed.versionCode,
        playStoreUrl: getPlayStoreUrl(installed.packageName),
      };
    }
  },
};

export default AppUpdateService;

