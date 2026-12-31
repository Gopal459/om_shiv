import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { isImagePath } from '../components/Exams/examHelpers';
import { PopularExamItem } from '../components/Home/PopularExams';

const HOME_CACHE_KEY = 'propira_home_cache_v2';

interface HomeCachePayload {
  categories: PopularExamItem[];
  latestSeries: any[];
  dailyQuizzes: any[];
  caArticles: any[];
  rajasthanGkArticles: any[];
  randomFact: any | null;
  testimonials: any[];
  updatedAt: number;
}

interface HomeState {
  categories: PopularExamItem[];
  latestSeries: any[];
  dailyQuizzes: any[];
  caArticles: any[];
  rajasthanGkArticles: any[];
  randomFact: any | null;
  testimonials: any[];
  loading: boolean;
  hasLoadedOnce: boolean;
  error: string | null;
  lastFetchedAt: number | null;
  hydrateHomeCache: () => Promise<boolean>;
  fetchHomeData: (options?: { force?: boolean; silent?: boolean }) => Promise<void>;
  shuffleRandomFact: () => Promise<void>;
}

let inFlightHomeFetch: Promise<void> | null = null;

const mapCategories = (rawList: any[]): {
  mapped: PopularExamItem[];
  catBadgeBySlug: Map<string, string>;
} => {
  const catBadgeBySlug = new Map<string, string>();
  for (const c of rawList) {
    if (c?.slug && isImagePath(c.badge)) {
      catBadgeBySlug.set(String(c.slug).toLowerCase(), c.badge);
    }
  }
  const mapped: PopularExamItem[] = rawList.map((c: any) => ({
    id: String(c.id),
    slug: c.slug,
    code: c.name,
    name: c.full_name || c.description || c.tag || c.name,
    icon: c.slug,
    badge: c.badge,
    color: '#FEF2F2',
  }));
  return { mapped, catBadgeBySlug };
};

/**
 * Strip heavy detail-only fields (sections, practice_mcqs, content, child_exams)
 * so AsyncStorage cache stays tiny (< 25KB) and never hits Android's CursorWindow limit.
 */
const slimSeriesForCache = (list: any[]) =>
  list.slice(0, 8).map((s: any) => ({
    id: s.id,
    title: s.title,
    title_hi: s.title_hi,
    description: s.description,
    description_hi: s.description_hi,
    image_url: s.image_url,
    img: s.img,
    badge: s.badge,
    category_id: s.category_id,
    category_name: s.category_name,
    category_slug: s.category_slug,
    exam_type_id: s.exam_type_id,
    exam_type_name: s.exam_type_name,
    exam_type_slug: s.exam_type_slug,
    mock_tests: s.mock_tests,
    subject_tests: s.subject_tests,
    total_tests: s.total_tests,
    lang: s.lang,
    price: s.price,
    old_price: s.old_price,
    discount: s.discount,
    student_class: s.student_class,
  }));

const slimCaForCache = (list: any[]) =>
  list.slice(0, 10).map((a: any) => ({
    id: a.id,
    slug: a.slug,
    title: a.title,
    english_title: a.english_title,
    category: a.category,
    tag: a.tag,
    tag_color: a.tag_color,
    date: a.date,
    day_and_time: a.day_and_time,
    read_time: a.read_time,
    thumbnail: a.thumbnail,
    hero_image: a.hero_image,
    summary: a.summary,
    english_summary: a.english_summary,
    target_exams: a.target_exams,
    pdf_url: a.pdf_url,
  }));

const slimRgkForCache = (list: any[]) =>
  list.slice(0, 10).map((a: any) => ({
    id: a.id,
    slug: a.slug,
    subject: a.subject,
    title: a.title,
    english_title: a.english_title,
    read_time: a.read_time,
    summary: a.summary,
    english_summary: a.english_summary,
    target_exams: a.target_exams,
    mcqs_count:
      typeof a.mcqs_count === 'number'
        ? a.mcqs_count
        : Array.isArray(a.practice_mcqs)
          ? a.practice_mcqs.length
          : 0,
    views_count: a.views_count ?? 0,
    quiz_attempts_count: a.quiz_attempts_count ?? 0,
  }));

const applySeriesBadges = (seriesList: any[], catBadgeBySlug: Map<string, string>) =>
  seriesList.map((s: any) => {
    const slugKey = String(s.category_slug || '').toLowerCase();
    return {
      ...s,
      badge: isImagePath(s.badge) ? s.badge : catBadgeBySlug.get(slugKey) || s.badge,
    };
  });

export const useHomeStore = create<HomeState>((set, get) => ({
  categories: [],
  latestSeries: [],
  dailyQuizzes: [],
  caArticles: [],
  rajasthanGkArticles: [],
  randomFact: null,
  testimonials: [],
  loading: true,
  hasLoadedOnce: false,
  error: null,
  lastFetchedAt: null,

  hydrateHomeCache: async () => {
    try {
      const raw = await AsyncStorage.getItem(HOME_CACHE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Partial<HomeCachePayload>;
      const hasData =
        (Array.isArray(parsed.categories) && parsed.categories.length > 0) ||
        (Array.isArray(parsed.latestSeries) && parsed.latestSeries.length > 0) ||
        (Array.isArray(parsed.dailyQuizzes) && parsed.dailyQuizzes.length > 0) ||
        (Array.isArray(parsed.caArticles) && parsed.caArticles.length > 0);

      if (!hasData) return false;

      // Do not overwrite fresher network data if already fetched
      if (get().lastFetchedAt) return true;

      set({
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        latestSeries: Array.isArray(parsed.latestSeries) ? parsed.latestSeries : [],
        dailyQuizzes: Array.isArray(parsed.dailyQuizzes) ? parsed.dailyQuizzes : [],
        caArticles: Array.isArray(parsed.caArticles) ? parsed.caArticles : [],
        rajasthanGkArticles: Array.isArray(parsed.rajasthanGkArticles) ? parsed.rajasthanGkArticles : [],
        randomFact: parsed.randomFact || null,
        testimonials: Array.isArray(parsed.testimonials) ? parsed.testimonials : [],
        loading: false,
        hasLoadedOnce: true,
        error: null,
      });
      return true;
    } catch {
      return false;
    }
  },

  fetchHomeData: async (options) => {
    const force = options?.force ?? false;
    const silent = options?.silent ?? false;

    if (inFlightHomeFetch && !force) {
      return inFlightHomeFetch;
    }

    const state = get();
    if (!silent && !state.hasLoadedOnce) {
      set({ loading: true, error: null });
    } else {
      set({ error: null });
    }

    const persistCache = (now: number) => {
      const current = get();
      const snapshot: HomeCachePayload = {
        categories: current.categories,
        latestSeries: slimSeriesForCache(current.latestSeries),
        dailyQuizzes: current.dailyQuizzes.slice(0, 8),
        caArticles: slimCaForCache(current.caArticles),
        rajasthanGkArticles: slimRgkForCache(current.rajasthanGkArticles),
        randomFact: current.randomFact,
        testimonials: current.testimonials.slice(0, 8),
        updatedAt: now,
      };
      AsyncStorage.setItem(HOME_CACHE_KEY, JSON.stringify(snapshot)).catch(() => { });
    };

    const fetchViaAggregatedFeed = async (): Promise<'ok' | 'unsupported' | 'failed'> => {
      try {
        const res = await apiClient.get(ENDPOINTS.HOME.FEED, { timeout: 10000 });
        const data = res?.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          return 'unsupported';
        }
        const rawCats = Array.isArray(data.categories) ? data.categories : [];
        const { mapped, catBadgeBySlug } = mapCategories(rawCats);
        const rawSeries = Array.isArray(data.latest_series) ? data.latest_series : [];
        const rawQuizzes = Array.isArray(data.daily_quizzes) ? data.daily_quizzes : [];
        const rawCa = Array.isArray(data.current_affairs) ? data.current_affairs : [];
        const rawRgk = Array.isArray(data.rajasthan_gk) ? data.rajasthan_gk : [];
        const rawTesti = Array.isArray(data.testimonials) ? data.testimonials : [];

        const hasAny =
          mapped.length > 0 ||
          rawSeries.length > 0 ||
          rawQuizzes.length > 0 ||
          rawCa.length > 0 ||
          rawRgk.length > 0;

        if (!hasAny) return 'failed';

        const now = Date.now();
        set({
          categories: mapped,
          latestSeries: applySeriesBadges(rawSeries, catBadgeBySlug),
          dailyQuizzes: rawQuizzes,
          caArticles: rawCa,
          rajasthanGkArticles: rawRgk.length > 0 ? rawRgk : get().rajasthanGkArticles,
          randomFact: data.random_fact || get().randomFact,
          testimonials: rawTesti,
          loading: false,
          hasLoadedOnce: true,
          lastFetchedAt: now,
          error: null,
        });
        persistCache(now);

        // If older /home-feed didn't include rajasthan_gk yet, fetch it silently in background
        if (!Array.isArray(data.rajasthan_gk)) {
          apiClient
            .get(ENDPOINTS.RAJASTHAN_GK.LIST, { params: { limit: 10, offset: 0 } })
            .then((r) => {
              if (Array.isArray(r.data) && r.data.length > 0) {
                set({ rajasthanGkArticles: r.data });
                persistCache(Date.now());
              }
            })
            .catch(() => { });
        }
        return 'ok';
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 404 || status === 405 || status === 501) {
          return 'unsupported';
        }
        return 'failed';
      }
    };

    const fetchViaLegacyEndpoints = async (): Promise<boolean> => {
      let anySuccess = false;
      let catBadgeBySlug = new Map<string, string>();

      const catPromise = apiClient
        .get(ENDPOINTS.EXAMS.CATEGORIES)
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            const { mapped, catBadgeBySlug: map } = mapCategories(res.data);
            catBadgeBySlug = map;
            set((prev) => ({
              categories: mapped,
              latestSeries: applySeriesBadges(prev.latestSeries, map),
              loading: false,
              hasLoadedOnce: true,
              error: null,
            }));
          }
        })
        .catch(() => { });

      const seriesPromise = apiClient
        .get(ENDPOINTS.TEST_SERIES.LIST, { params: { limit: 10 } })
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            set({
              latestSeries: applySeriesBadges(res.data, catBadgeBySlug),
              loading: false,
              hasLoadedOnce: true,
              error: null,
            });
          }
        })
        .catch(() => { });

      const quizPromise = apiClient
        .get(ENDPOINTS.DAILY_QUIZ.LIST, { params: { sort: 'latest', limit: 8 } })
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            set({
              dailyQuizzes: res.data,
              loading: false,
              hasLoadedOnce: true,
              error: null,
            });
          }
        })
        .catch(() => { });

      const affairsPromise = apiClient
        .get(ENDPOINTS.CURRENT_AFFAIRS.LIST, { params: { limit: 12 } })
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            set({
              caArticles: res.data,
              loading: false,
              hasLoadedOnce: true,
              error: null,
            });
          }
        })
        .catch(() => { });

      const rgkPromise = apiClient
        .get(ENDPOINTS.RAJASTHAN_GK.LIST, { params: { limit: 10, offset: 0 } })
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            set({
              rajasthanGkArticles: res.data,
              loading: false,
              hasLoadedOnce: true,
              error: null,
            });
          }
        })
        .catch(() => { });

      const factPromise = apiClient
        .get(ENDPOINTS.CURRENT_AFFAIRS.RANDOM_FACT)
        .then((res) => {
          if (res.data && (res.data.question || res.data.solution)) {
            anySuccess = true;
            set({ randomFact: res.data });
          }
        })
        .catch(() => { });

      const testiPromise = apiClient
        .get(ENDPOINTS.TESTIMONIALS.LIST, { params: { include_inactive: false, limit: 8 } })
        .then((res) => {
          if (Array.isArray(res.data)) {
            anySuccess = true;
            set({ testimonials: res.data });
          }
        })
        .catch(() => { });

      await Promise.allSettled([
        catPromise,
        seriesPromise,
        quizPromise,
        affairsPromise,
        rgkPromise,
        factPromise,
        testiPromise,
      ]);

      return anySuccess;
    };

    const run = async () => {
      // 1. Primary path: 1 ultra-fast Redis-cached aggregated /home-feed call
      let feedResult = await fetchViaAggregatedFeed();
      if (feedResult === 'ok') return;

      // Retry once quickly on transient network hiccup before falling back
      if (feedResult === 'failed') {
        await new Promise((r) => setTimeout(r, 800));
        feedResult = await fetchViaAggregatedFeed();
        if (feedResult === 'ok') return;
      }

      // 2. Fallback path: 6 individual endpoints (for older backend deployments)
      const anySuccess = await fetchViaLegacyEndpoints();
      const current = get();

      if (!anySuccess && !current.hasLoadedOnce) {
        set({
          loading: false,
          error: 'Could not connect to propira server. Pull down to retry.',
        });
      } else {
        const now = Date.now();
        set({
          loading: false,
          hasLoadedOnce: anySuccess || current.hasLoadedOnce,
          lastFetchedAt: anySuccess ? now : current.lastFetchedAt,
        });
        if (anySuccess) {
          persistCache(now);
        }
      }
    };

    inFlightHomeFetch = run().finally(() => {
      inFlightHomeFetch = null;
    });

    return inFlightHomeFetch;
  },

  shuffleRandomFact: async () => {
    try {
      const res = await apiClient.get(ENDPOINTS.CURRENT_AFFAIRS.RANDOM_FACT);
      if (res.data) set({ randomFact: res.data });
    } catch {
      // ignore
    }
  },
}));

export default useHomeStore;
