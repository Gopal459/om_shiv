import { ImageSourcePropType } from 'react-native';
import { getMediaBaseUrl } from '../api/client';

const WEB_ASSETS_BASE_URL = 'https://propira.com';

/**
 * Bundled static web images (mirrors frontend/student-app/public/images/)
 * so backend responses returning "/images/..." render instantly on mobile
 * without 404ing against FastAPI port 8000.
 */
const LOCAL_WEB_IMAGES: Record<string, ImageSourcePropType> = {
  '/images/badge-rpsc.png': require('../assets/web/badge-rpsc.png'),
  '/images/badge-rssb.png': require('../assets/web/badge-rssb.png'),
  '/images/badge-cet.png': require('../assets/web/badge-cet.png'),
  '/images/badge-patwari.png': require('../assets/web/badge-patwari.png'),
  '/images/badge-police.png': require('../assets/web/badge-police.png'),
  '/images/badge-reet.png': require('../assets/web/badge-reet.png'),
  '/images/badge-vdo.png': require('../assets/web/badge-vdo.png'),
  '/images/badge-all-india.png': require('../assets/web/badge-all-india.png'),

  '/images/icon-exam-1st-grade.png': require('../assets/web/icon-exam-1st-grade.png'),
  '/images/icon-exam-2nd-grade.png': require('../assets/web/icon-exam-2nd-grade.png'),
  '/images/icon-exam-aeo.png': require('../assets/web/icon-exam-aeo.png'),
  '/images/icon-exam-librarian.png': require('../assets/web/icon-exam-librarian.png'),
  '/images/icon-exam-ras.png': require('../assets/web/icon-exam-ras.png'),
  '/images/icon-exam-si.png': require('../assets/web/icon-exam-si.png'),

  '/images/test-card-rpsc.png': require('../assets/web/test-card-rpsc.png'),
  '/images/test-card-rssb.png': require('../assets/web/test-card-rssb.png'),
  '/images/test-card-patwari.png': require('../assets/web/test-card-patwari.png'),
  '/images/test-card-police.png': require('../assets/web/test-card-police.png'),

  '/images/avatar-priya.png': require('../assets/web/avatar-priya.png'),
  '/images/avatar-amit.png': require('../assets/web/avatar-amit.png'),
  '/images/avatar-neha.png': require('../assets/web/avatar-neha.png'),
  '/images/student-rahul.png': require('../assets/web/student-rahul.png'),
  '/images/student-pooja.png': require('../assets/web/student-pooja.png'),
  '/images/avatar_user_1.png': require('../assets/web/avatar_user_1.png'),
  '/images/avatar_user_2.png': require('../assets/web/avatar_user_2.png'),
  '/images/avatar_user_3.png': require('../assets/web/avatar_user_3.png'),
  '/images/avatar_user_4.png': require('../assets/web/avatar_user_4.png'),
  '/images/avatar_user_5.png': require('../assets/web/avatar_user_5.png'),

  '/images/quiz_today_badge.png': require('../assets/web/quiz_today_badge.png'),
};

/**
 * Resolves any backend image path into a React Native ImageSourcePropType:
 * - Full URL (https://... or http://...) -> remote { uri }
 * - /uploads/... -> FastAPI backend { uri: http://10.0.2.2:8000/uploads/... }
 * - /images/... -> Bundled local asset if available, else student-app web URL
 */
export const resolveImageSource = (path?: string | null): ImageSourcePropType | null => {
  if (!path || typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (!trimmed) return null;

  // 1. Absolute remote URL (CDN / R2 / external)
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return { uri: trimmed, cache: 'force-cache' } as ImageSourcePropType;
  }

  // Normalize leading slash
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  // 2. Backend uploaded media (/uploads/...)
  if (normalized.startsWith('/uploads/')) {
    return {
      uri: `${getMediaBaseUrl()}${normalized}`,
      cache: 'force-cache',
    } as ImageSourcePropType;
  }

  // 3. Static web assets (/images/...)
  if (LOCAL_WEB_IMAGES[normalized]) {
    return LOCAL_WEB_IMAGES[normalized];
  }

  if (normalized.startsWith('/images/')) {
    return {
      uri: `${WEB_ASSETS_BASE_URL}${normalized}`,
      cache: 'force-cache',
    } as ImageSourcePropType;
  }

  // 4. Fallback relative path -> backend media host
  return {
    uri: `${getMediaBaseUrl()}${normalized}`,
    cache: 'force-cache',
  } as ImageSourcePropType;
};

export default resolveImageSource;

