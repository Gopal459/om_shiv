import { mock } from 'bun:test';
import { plugin } from 'bun';
import React from 'react';
import * as ReactNativeMock from '../__mocks__/react-native';

plugin({
  name: 'rn-asset-mock',
  setup(build) {
    build.onLoad({ filter: /\.(png|jpe?g|gif|webp|bmp)$/i }, () => ({
      contents: 'module.exports = 1;',
      loader: 'js',
    }));
  },
});

mock.module('react-native', () => ReactNativeMock);

const makeSvgEl = (name: string) => (props: any) => React.createElement(name, props, props.children);
mock.module('react-native-svg', () => ({
  __esModule: true,
  default: makeSvgEl('Svg'),
  Svg: makeSvgEl('Svg'),
  Path: makeSvgEl('Path'),
  Circle: makeSvgEl('Circle'),
  Rect: makeSvgEl('Rect'),
  G: makeSvgEl('G'),
  Line: makeSvgEl('Line'),
  Polyline: makeSvgEl('Polyline'),
  Polygon: makeSvgEl('Polygon'),
  Ellipse: makeSvgEl('Ellipse'),
  Text: makeSvgEl('SvgText'),
  Defs: makeSvgEl('Defs'),
  LinearGradient: makeSvgEl('LinearGradient'),
  Stop: makeSvgEl('Stop'),
}));

const memStore: Record<string, string> = {};
mock.module('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => memStore[k] ?? null,
    setItem: async (k: string, v: string) => { memStore[k] = v; },
    removeItem: async (k: string) => { delete memStore[k]; },
    clear: async () => { Object.keys(memStore).forEach((k) => delete memStore[k]); },
  },
}));

mock.module('react-native-safe-area-context', () => ({
  SafeAreaProvider: (props: any) => React.createElement('SafeAreaProvider', props, props.children),
  SafeAreaView: (props: any) => React.createElement('SafeAreaView', props, props.children),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

mock.module('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({
    isReady: () => false,
    navigate: () => {},
    getCurrentRoute: () => null,
  }),
  NavigationContainer: (props: any) => React.createElement('NavigationContainer', props, props.children),
}));
