import axios, { AxiosInstance } from 'axios';
import { Platform } from 'react-native';

// Android emulator accesses host localhost via 10.0.2.2; iOS simulator / web / tests use localhost
const DEFAULT_HOST = Platform?.OS === 'android' ? '10.0.2.2' : 'localhost';
let currentBaseUrl = `https://api.propira.com/api/v1`;

export const getBaseUrl = (): string => currentBaseUrl;

export const getMediaBaseUrl = (): string => currentBaseUrl.replace(/\/api\/v1\/?$/, '');

export const resolveMediaUrl = (path?: string | null): string | null => {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${getMediaBaseUrl()}${clean}`;
};

export const setBaseUrl = (url: string): void => {
  currentBaseUrl = url;
  apiClient.defaults.baseURL = url;
};

export const apiClient: AxiosInstance = axios.create({
  baseURL: currentBaseUrl,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

export const setAuthToken = (token: string | null): void => {
  if (token) {
    apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common['Authorization'];
  }
};

export const clearAuthToken = (): void => {
  delete apiClient.defaults.headers.common['Authorization'];
};

// Response error interceptor
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      clearAuthToken();
      try {
        const { useAuthStore } = require('../store/useAuthStore');
        useAuthStore.getState().logout();
      } catch {
        // Safe fallback in test env
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
