import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import { NotificationService, IncomingPushMessage } from '../services/NotificationService';

export const InAppNotificationBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const [banner, setBanner] = useState<IncomingPushMessage | null>(null);
  const translateY = useRef(new Animated.Value(-160)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<IncomingPushMessage[]>([]);
  const showingRef = useRef(false);

  const showBanner = (msg: IncomingPushMessage) => {
    showingRef.current = true;
    setBanner(msg);
    translateY.setValue(-160);
    Animated.spring(translateY, {
      toValue: 0,
      friction: 7,
      tension: 90,
      useNativeDriver: true,
    }).start();

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      dismissBanner();
    }, 12000);
  };

  const dismissBanner = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    Animated.timing(translateY, {
      toValue: -160,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      showingRef.current = false;
      const next = queueRef.current.shift();
      if (next) {
        showBanner(next);
      } else {
        setBanner(null);
      }
    });
  };

  useEffect(() => {
    const unsub = NotificationService.onForegroundMessage((msg) => {
      if (showingRef.current) {
        queueRef.current.push(msg);
      } else {
        showBanner(msg);
      }
    });

    return () => {
      unsub();
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [translateY]);

  if (!banner) return null;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { top: Math.max(insets.top + 8, 16), transform: [{ translateY }] },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.92}
        style={styles.card}
        onPress={() => {
          const target = banner.target ?? ({ name: 'Notifications' } as const);
          dismissBanner();
          NotificationService.navigateToTarget(target);
        }}
      >
        <View style={styles.iconBox}>
          <Image
            source={require('../assets/logo_icon.png')}
            style={styles.logoImg}
            resizeMode="contain"
          />
        </View>
        <View style={styles.textWrap}>
          <Text style={styles.title} numberOfLines={1}>
            {banner.title}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {banner.body}
          </Text>
        </View>
        <TouchableOpacity
          onPress={dismissBanner}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.closeBtn}
        >
          <Text style={styles.closeTxt}>✕</Text>
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 12,
    gap: 10,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  logoImg: {
    width: 34,
    height: 34,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  body: {
    fontSize: 12,
    color: '#CBD5E1',
    marginTop: 2,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 4,
  },
  closeTxt: {
    fontSize: 14,
    fontWeight: '700',
    color: '#94A3B8',
  },
});

export default InAppNotificationBanner;

