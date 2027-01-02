import React from 'react';

export const View = (props: any) => React.createElement('View', props, props.children);
export const Text = (props: any) => React.createElement('Text', props, props.children);
export const TouchableOpacity = (props: any) => React.createElement('TouchableOpacity', props, props.children);
export const ScrollView = (props: any) => React.createElement('ScrollView', props, props.children);
export const FlatList = (props: any) => React.createElement('FlatList', props, props.children);
export const TextInput = (props: any) => React.createElement('TextInput', props, props.children);
export const Image = (props: any) => React.createElement('Image', props, props.children);
export const ImageBackground = (props: any) => React.createElement('ImageBackground', props, props.children);
export const Modal = (props: any) => React.createElement('Modal', props, props.children);
export const StatusBar = (props: any) => React.createElement('StatusBar', props);
export const RefreshControl = (props: any) => React.createElement('RefreshControl', props);
export const ActivityIndicator = (props: any) => React.createElement('ActivityIndicator', props);
export const Switch = (props: any) => React.createElement('Switch', props);
export const Alert = { alert: () => {} };
export const Linking = { openURL: async () => true, canOpenURL: async () => true };
export const I18nManager = { isRTL: false, allowRTL: () => {}, forceRTL: () => {} };
export const PermissionsAndroid = {
  PERMISSIONS: { POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS' },
  RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
  check: async () => true,
  request: async () => 'granted',
};
export const AppState = {
  currentState: 'active',
  addEventListener: (_type: string, _listener: (state: string) => void) => ({
    remove: () => {},
  }),
};
export const NativeModules: Record<string, any> = {
  NotificationHelperModule: {
    showLocalNotification: () => {},
    showLocalNotificationWithLink: () => {},
  },
};
export const Platform = { OS: 'ios', Version: 36, select: (obj: any) => obj.ios ?? obj.default };
export const Dimensions = { get: () => ({ width: 390, height: 844 }) };
export const InteractionManager = {
  runAfterInteractions: (cb: () => void) => {
    cb();
    return { cancel: () => {} };
  },
};
export const Easing = {
  inOut: (fn: any) => fn,
  out: (fn: any) => fn,
  ease: (t: number) => t,
  cubic: (t: number) => t,
  sin: (t: number) => t,
};
export const Animated = {
  Value: class {
    constructor(public _val: number) {}
    setValue(v: number) {
      this._val = v;
    }
    interpolate() {
      return this;
    }
  },
  View: (props: any) => React.createElement('AnimatedView', props, props.children),
  Text: (props: any) => React.createElement('AnimatedText', props, props.children),
  Image: (props: any) => React.createElement('AnimatedImage', props, props.children),
  timing: () => ({ start: (cb?: () => void) => cb?.(), stop: () => {} }),
  spring: () => ({ start: (cb?: () => void) => cb?.(), stop: () => {} }),
  delay: () => ({ start: (cb?: () => void) => cb?.(), stop: () => {} }),
  parallel: () => ({ start: () => {}, stop: () => {} }),
  sequence: () => ({ start: () => {}, stop: () => {} }),
  loop: () => ({ start: () => {}, stop: () => {} }),
  add: (a: any) => a,
};
export const StyleSheet = {
  create: (styles: any) => styles,
  absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
};

export default {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  TextInput,
  Image,
  ImageBackground,
  Modal,
  StatusBar,
  RefreshControl,
  ActivityIndicator,
  Switch,
  Alert,
  Linking,
  Platform,
  Dimensions,
  StyleSheet,
};
