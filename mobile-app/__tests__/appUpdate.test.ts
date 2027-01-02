import { describe, it, expect } from 'bun:test';
import {
  pickPlayUpdateMode,
  evaluateRemoteVersionUpdate,
  getPlayStoreUrl,
} from '../src/services/updateHelpers';
import { ENDPOINTS } from '../src/api/endpoints';

describe('Google Play In-App Update & Version Check Helpers', () => {
  it('picks correct Play Store native update mode based on priority, staleness, and availability', () => {
    expect(pickPlayUpdateMode({ status: 'up_to_date' })).toBe('none');
    expect(pickPlayUpdateMode({ status: 'unavailable' })).toBe('none');
    expect(pickPlayUpdateMode({ status: 'downloaded' })).toBe('restart_ready');

    expect(
      pickPlayUpdateMode({
        status: 'update_available',
        updatePriority: 5,
        isImmediateAllowed: true,
        isFlexibleAllowed: true,
      }),
    ).toBe('immediate');

    expect(
      pickPlayUpdateMode({
        status: 'update_available',
        stalenessDays: 8,
        isImmediateAllowed: true,
        isFlexibleAllowed: true,
      }),
    ).toBe('immediate');

    expect(
      pickPlayUpdateMode({
        status: 'update_available',
        updatePriority: 2,
        stalenessDays: 1,
        isImmediateAllowed: true,
        isFlexibleAllowed: true,
      }),
    ).toBe('flexible');
  });

  it('evaluates remote backend version checks for optional and forced Play Store updates', () => {
    const upToDate = evaluateRemoteVersionUpdate(2, {
      latest_version_code: 2,
      min_version_code: 1,
      latest_version_name: '1.0.1',
    });
    expect(upToDate.shouldPrompt).toBe(false);
    expect(upToDate.mode).toBe('none');

    const optional = evaluateRemoteVersionUpdate(
      1,
      {
        latest_version_code: 2,
        min_version_code: 1,
        latest_version_name: '1.0.1',
        force_update: false,
        release_notes: 'Faster home screen',
        release_notes_hi: 'तेज़ होम स्क्रीन',
      },
      true,
    );
    expect(optional.shouldPrompt).toBe(true);
    expect(optional.isForced).toBe(false);
    expect(optional.mode).toBe('store_redirect');
    expect(optional.notes).toBe('तेज़ होम स्क्रीन');

    const forced = evaluateRemoteVersionUpdate(1, {
      latest_version_code: 3,
      min_version_code: 2,
      latest_version_name: '1.0.2',
      force_update: false,
    });
    expect(forced.shouldPrompt).toBe(true);
    expect(forced.isForced).toBe(true);
  });

  it('builds valid Play Store URL and registers /system/app-version endpoint', () => {
    expect(getPlayStoreUrl('com.propira.app')).toBe(
      'https://play.google.com/store/apps/details?id=com.propira.app',
    );
    expect(ENDPOINTS.SYSTEM.APP_VERSION).toBe('/system/app-version');
  });
});

