import { describe, it, expect } from 'bun:test';
import { getAppManifest } from '../src/appConfig';

describe('App Manifest and Configuration', () => {
  it('defines correct app name and package bundle identifier', () => {
    const manifest = getAppManifest();
    expect(manifest.name).toBe('propira');
    expect(manifest.displayName).toBe('propira');
    expect(manifest.package).toBe('com.propira.app');
    expect(manifest.version).toBe('1.0.0');
  });

  it('declares 12 core screens in navigation registry', () => {
    const manifest = getAppManifest();
    expect(manifest.screens.length).toBeGreaterThanOrEqual(12);
    expect(manifest.screens).toContain('Splash');
    expect(manifest.screens).toContain('Home');
    expect(manifest.screens).toContain('Exams');
    expect(manifest.screens).toContain('ExamDetail');
    expect(manifest.screens).toContain('LiveExam');
    expect(manifest.screens).toContain('TestResult');
    expect(manifest.screens).toContain('PreviousPapers');
    expect(manifest.screens).toContain('DailyQuiz');
    expect(manifest.screens).toContain('CurrentAffairs');
    expect(manifest.screens).toContain('AllIndiaExams');
    expect(manifest.screens).toContain('Profile');
    expect(manifest.screens).toContain('Subscription');
  });
});

