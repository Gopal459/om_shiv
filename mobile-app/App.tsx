import React, { useEffect, useRef } from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { NotificationService, navigationRef } from './src/services/NotificationService';
import { AppUpdatePrompt } from './src/components/AppUpdatePrompt';
import { InAppNotificationBanner } from './src/components/InAppNotificationBanner';
import { AdminSideDrawer } from './src/components/AdminSideDrawer';
import { useAuthStore } from './src/store/useAuthStore';
import { theme } from './src/theme';

const linking = {
  prefixes: ['propira://'],
  config: {
    screens: {
      Login: 'login',
      MainTabs: 'app',
      LeadDetail: 'leads/:leadId',
      PropertyVerification: 'verifications',
      WhatsAppInbox: 'whatsapp',
    },
  },
};

export const App: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const wasAuthenticatedRef = useRef<boolean>(isAuthenticated);

  useEffect(() => {
    NotificationService.init();
  }, []);

  // Reactive logout: when a mid-session 401 clears auth state, reset navigation to Login
  useEffect(() => {
    if (isHydrated && wasAuthenticatedRef.current && !isAuthenticated) {
      if (navigationRef.isReady()) {
        const currentRoute = navigationRef.getCurrentRoute()?.name;
        if (currentRoute && currentRoute !== 'Login' && currentRoute !== 'Splash') {
          navigationRef.reset({
            index: 0,
            routes: [{ name: 'Login', params: { reason: 'session_expired' } }],
          });
        }
      }
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated, isHydrated]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.card} />
      <NavigationContainer
        ref={navigationRef}
        linking={linking}
        onReady={() => NotificationService.flushPendingNavigation()}
      >
        <RootNavigator />
      </NavigationContainer>
      <InAppNotificationBanner />
      <AppUpdatePrompt />
      {isAuthenticated ? <AdminSideDrawer /> : null}
    </SafeAreaProvider>
  );
};

export default App;
