const SESSION_EXPIRED_EVENT = 'propira:session-expired';
let interceptorInstalled = false;

export function clearCrmSession(): void {
  try {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  } catch {
    // Ignore storage access errors
  }
}

export function triggerSessionExpired(): void {
  clearCrmSession();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    if (!window.location.pathname.startsWith('/login')) {
      window.location.replace('/login?reason=session_expired');
    }
  }
}

export function onSessionExpired(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SESSION_EXPIRED_EVENT, handler);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
}

export function installGlobalAuthFetchInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await originalFetch(input, init);
    if (response.status === 401) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const isLoginRequest =
        url.includes('/v1/auth/admin/login') || url.includes('/v1/auth/admin/verify-2fa');
      if (!isLoginRequest) {
        triggerSessionExpired();
      }
    }
    return response;
  };
}
