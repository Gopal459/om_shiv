import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { NotificationService, navigationRef } from './src/services/NotificationService';
import { AppUpdatePrompt } from './src/components/AppUpdatePrompt';
import { InAppNotificationBanner } from './src/components/InAppNotificationBanner';
import { useAuthStore } from './src/store/useAuthStore';
import { theme } from './src/theme';

const linking = {
  prefixes: ['propira://'],
  config: {
    screens: {
      Login: 'auth/google',
    },
  },
};

export const App: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    NotificationService.init();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      NotificationService.syncTokenWithBackend();
    }
  }, [isAuthenticated]);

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
    </SafeAreaProvider>
  );
};

export default App;
