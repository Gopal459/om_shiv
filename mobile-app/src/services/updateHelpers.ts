export interface PlayUpdateInfo {
  status: 'downloaded' | 'in_progress' | 'update_available' | 'up_to_date' | 'unavailable';
  availableVersionCode?: number;
  updatePriority?: number;
  stalenessDays?: number;
  isImmediateAllowed?: boolean;
  isFlexibleAllowed?: boolean;
}

export interface RemoteVersionResponse {
  platform?: string;
  package_name?: string;
  latest_version_code: number;
  min_version_code: number;
  latest_version_name?: string;
  force_update?: boolean;
  release_notes?: string;
  release_notes_hi?: string;
  play_store_url?: string;
}

export interface UpdateDecision {
  shouldPrompt: boolean;
  isForced: boolean;
  source: 'play_store' | 'backend' | 'none';
  mode: 'immediate' | 'flexible' | 'store_redirect' | 'restart_ready' | 'none';
  latestVersionCode: number;
  latestVersionName?: string;
  notes?: string;
  playStoreUrl: string;
}

export const DEFAULT_PACKAGE_NAME = 'com.propira.app';

export const getPlayStoreUrl = (packageName = DEFAULT_PACKAGE_NAME): string =>
  `https://play.google.com/store/apps/details?id=${packageName || DEFAULT_PACKAGE_NAME}`;

/**
 * Decide whether Google Play native update should be Immediate (fullscreen blocking)
 * or Flexible (background download + restart banner).
 */
export const pickPlayUpdateMode = (
  info: PlayUpdateInfo
): 'immediate' | 'flexible' | 'restart_ready' | 'none' => {
  if (!info) return 'none';
  if (info.status === 'downloaded') return 'restart_ready';
  if (info.status === 'in_progress') {
    return info.isImmediateAllowed ? 'immediate' : 'none';
  }
  if (info.status !== 'update_available') return 'none';

  const priority = Number(info.updatePriority ?? 0);
  const staleness = Number(info.stalenessDays ?? 0);

  if (info.isImmediateAllowed && (priority >= 4 || staleness >= 7)) {
    return 'immediate';
  }
  if (info.isFlexibleAllowed) {
    return 'flexible';
  }
  if (info.isImmediateAllowed) {
    return 'immediate';
  }
  return 'none';
};

/**
 * Evaluate backend fallback /system/app-version against installed Android versionCode.
 */
export const evaluateRemoteVersionUpdate = (
  installedVersionCode: number,
  remote: RemoteVersionResponse | null | undefined,
  isHindi = false
): UpdateDecision => {
  const defaultUrl = getPlayStoreUrl(remote?.package_name || DEFAULT_PACKAGE_NAME);
  if (!remote || typeof remote.latest_version_code !== 'number') {
    return {
      shouldPrompt: false,
      isForced: false,
      source: 'none',
      mode: 'none',
      latestVersionCode: installedVersionCode,
      playStoreUrl: defaultUrl,
    };
  }

  const latestCode = Number(remote.latest_version_code) || 0;
  const minCode = Number(remote.min_version_code) || 0;
  const isOutdated = latestCode > installedVersionCode;
  const isBelowMin = minCode > installedVersionCode;
  const isForced = Boolean(isBelowMin || (isOutdated && remote.force_update));

  if (!isOutdated && !isBelowMin) {
    return {
      shouldPrompt: false,
      isForced: false,
      source: 'none',
      mode: 'none',
      latestVersionCode: latestCode,
      latestVersionName: remote.latest_version_name,
      playStoreUrl: remote.play_store_url || defaultUrl,
    };
  }

  return {
    shouldPrompt: true,
    isForced,
    source: 'backend',
    mode: 'store_redirect',
    latestVersionCode: latestCode,
    latestVersionName: remote.latest_version_name,
    notes: isHindi
      ? remote.release_notes_hi || remote.release_notes
      : remote.release_notes || remote.release_notes_hi,
    playStoreUrl: remote.play_store_url || defaultUrl,
  };
};

