import { describe, it, expect } from 'bun:test';
import { ENDPOINTS } from '../src/api/endpoints';
import { resolveMediaUrl } from '../src/api/client';
import { resolveImageSource } from '../src/utils/imageResolver';
import { formatPaperMeta } from '../src/services/DownloadManager';
import { useBookmarksStore } from '../src/store/useBookmarksStore';
import { getAppManifest } from '../src/appConfig';
import { getAboutPageContent } from '../src/components/About/aboutContent';
import {
  validateAndBuildContactPayload,
  extractApiErrorMessage,
} from '../src/components/About/contactHelpers';
import { resolveLegalDocument } from '../src/components/About/legalContent';

describe('Web-to-Mobile Parity & API Alignment', () => {
  it('defines all FastAPI web endpoints for full feature parity', () => {
    expect(ENDPOINTS.TEST_SERIES.LIST).toBe('/test-series');
    expect(ENDPOINTS.TEST_SERIES.CATALOG).toBe('/test-series/catalog');
    expect(ENDPOINTS.DAILY_QUIZ.LIST).toBe('/daily-quiz');
    expect(ENDPOINTS.DAILY_QUIZ.FEATURED).toBe('/daily-quiz/featured');
    expect(ENDPOINTS.DAILY_QUIZ.USER_PROGRESS).toBe('/daily-quiz/user-progress');
    expect(ENDPOINTS.DAILY_QUIZ.LEADERBOARD).toBe('/daily-quiz/leaderboard');
    expect(ENDPOINTS.CURRENT_AFFAIRS.MONTHLY_PDFS).toBe('/current-affairs/monthly-pdfs');
    expect(ENDPOINTS.BLOGS.LIST).toBe('/blogs');
    expect(ENDPOINTS.TESTIMONIALS.LIST).toBe('/testimonials');
    expect(ENDPOINTS.EXAMS.ADMIT_CARDS).toBe('/exams/me/admit-cards');
    expect(ENDPOINTS.AUTH.UPDATE_ME).toBe('/auth/me/update');
  });

  it('resolves relative upload media paths to full backend URLs', () => {
    expect(resolveMediaUrl('/uploads/img.png')).toContain('/uploads/img.png');
    expect(resolveMediaUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(resolveMediaUrl(null)).toBeNull();
  });

  it('resolves /uploads/ to backend media host and /images/ to bundled web assets or web host', () => {
    const uploadSrc = resolveImageSource('/uploads/blogs/test.png') as any;
    expect(uploadSrc?.uri).toContain('/uploads/blogs/test.png');

    const bundledBadge = resolveImageSource('/images/badge-rpsc.png');
    expect(bundledBadge).toBeTruthy();

    const remoteUrl = resolveImageSource('https://cdn.propira.com/a.png') as any;
    expect(remoteUrl?.uri).toBe('https://cdn.propira.com/a.png');

    expect(resolveImageSource('')).toBeNull();
  });

  it('formats paper metadata safely for both numeric size and backend string pdf_size', () => {
    expect(formatPaperMeta(200, 12.5)).toBe('200 Questions • PDF (12.5 MB)');
    expect(formatPaperMeta(150, undefined, '4.2 MB')).toBe('150 Questions • PDF (4.2 MB)');
  });

  it('toggles and persists bookmarks in useBookmarksStore', () => {
    const store = useBookmarksStore.getState();
    store.toggleBookmark({
      id: 'test-ca-99',
      type: 'current_affairs',
      title: 'Rajasthan Budget 2025',
      category: 'Rajasthan',
    });
    expect(useBookmarksStore.getState().isBookmarked('test-ca-99')).toBe(true);
    useBookmarksStore.getState().removeBookmark('test-ca-99');
    expect(useBookmarksStore.getState().isBookmarked('test-ca-99')).toBe(false);
  });

  it('registers all new web-parity screens in app manifest', () => {
    const manifest = getAppManifest();
    expect(manifest.screens).toContain('WaitingRoom');
    expect(manifest.screens).toContain('TestSeriesCatalog');
    expect(manifest.screens).toContain('Dashboard');
    expect(manifest.screens).toContain('Blogs');
    expect(manifest.screens).toContain('MonthlyPdfs');
    expect(manifest.screens).toContain('Testimonials');
    expect(manifest.screens).toContain('AdmitCard');
    expect(manifest.screens).toContain('StaticInfo');
  });

  it('provides website /about page data (stats, mission, vision, 6 strengths, 4 milestones) in EN and HI', () => {
    const enAbout = getAboutPageContent(false);
    expect(enAbout.stats.length).toBe(4);
    expect(enAbout.stats[0].value).toBe('5,00,000+');
    expect(enAbout.coreStrengths.length).toBe(6);
    expect(enAbout.milestones.map((m) => m.year)).toEqual(['2023', '2024', '2025', '2026']);

    const hiAbout = getAboutPageContent(true);
    expect(hiAbout.headerTitle).toBe('हमारे बारे में');
    expect(hiAbout.mission.title).toBe('हमारा मिशन');
    expect(hiAbout.vision.title).toBe('हमारा विज़न');
  });

  it('validates and builds Contact Us payload matching backend POST /contact schema', () => {
    const missing = validateAndBuildContactPayload({
      name: '',
      mobile: '9876543210',
      email: '',
      exam: 'RPSC RAS',
      queryType: 'Test Series Access',
      message: 'Help needed',
    });
    expect(missing.valid).toBe(false);

    const okWithoutEmail = validateAndBuildContactPayload({
      name: 'Gopal Sharma',
      mobile: '98765-43210',
      email: '',
      exam: 'Rajasthan Patwari',
      queryType: 'Payment & Billing',
      message: 'Need test series activation help',
    });
    expect(okWithoutEmail.valid).toBe(true);
    expect(okWithoutEmail.payload).toEqual({
      name: 'Gopal Sharma',
      mobile: '9876543210',
      email: null,
      exam: 'Rajasthan Patwari',
      query_type: 'Payment & Billing',
      message: 'Need test series activation help',
    });

    expect(
      extractApiErrorMessage({ response: { data: { detail: [{ msg: 'Invalid mobile' }] } } })
    ).toBe('Invalid mobile');
  });

  it('resolves Privacy Policy (6 sections) & Terms (7 sections) from API or defaults', () => {
    expect(ENDPOINTS.SYSTEM.LEGAL).toBe('/system/legal/:slug');

    const privacy = resolveLegalDocument('privacy');
    expect(privacy.slug).toBe('privacy-policy');
    expect(privacy.sections.length).toBe(6);

    const terms = resolveLegalDocument('terms');
    expect(terms.slug).toBe('terms');
    expect(terms.sections.length).toBe(7);

    const fromApi = resolveLegalDocument('terms', {
      title: 'Updated Terms',
      sections: [{ id: 's1', title: '1. Custom Rule', content: ['Hello'] }],
    });
    expect(fromApi.title).toBe('Updated Terms');
    expect(fromApi.sections.length).toBe(1);
  });
});

