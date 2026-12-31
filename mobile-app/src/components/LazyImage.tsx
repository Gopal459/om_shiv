import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Animated,
  StyleSheet,
  StyleProp,
  ImageStyle,
  ViewStyle,
  ImageResizeMode,
  InteractionManager,
  ImageSourcePropType,
} from 'react-native';
import { resolveImageSource } from '../utils/imageResolver';

interface LazyImageProps {
  /** Backend image path (/uploads/..., /images/..., https://...) or require(...) */
  source?: string | ImageSourcePropType | null;
  /** Optional fallback local asset or backend path if primary fails */
  fallbackSource?: string | ImageSourcePropType | null;
  /** Optional React node fallback (e.g. SVG crest or initials) if image cannot load */
  fallbackNode?: React.ReactNode;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  resizeMode?: ImageResizeMode;
  borderRadius?: number;
  /** Defer mounting image until after navigation/scroll interactions complete */
  defer?: boolean;
}

/**
 * Progressive Lazy-Loading Image Component
 * - Defers network image loading until UI interactions settle
 * - Shows subtle pulsing skeleton while image downloads
 * - Smoothly fades image in on load
 * - Automatically falls back to fallbackSource or fallbackNode on error
 */
export const LazyImage: React.FC<LazyImageProps> = ({
  source,
  fallbackSource,
  fallbackNode,
  style,
  containerStyle,
  resizeMode = 'cover',
  borderRadius = 0,
  defer = false,
}) => {
  const [readyToLoad, setReadyToLoad] = useState(!defer);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);
  const [fallbackErrored, setFallbackErrored] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.45)).current;

  const primaryResolved: ImageSourcePropType | null =
    typeof source === 'string' ? resolveImageSource(source) : source || null;

  const secondaryResolved: ImageSourcePropType | null =
    typeof fallbackSource === 'string'
      ? resolveImageSource(fallbackSource)
      : fallbackSource || null;

  // Reset error/load states whenever source changes
  useEffect(() => {
    setLoaded(false);
    setErrored(false);
    setFallbackErrored(false);
    opacity.setValue(0);
  }, [source, opacity]);

  // Defer image loading until after transitions/scroll frames settle (true lazy loading)
  useEffect(() => {
    if (!defer) {
      setReadyToLoad(true);
      return;
    }
    let mounted = true;
    const task = InteractionManager.runAfterInteractions(() => {
      if (mounted) setReadyToLoad(true);
    });
    return () => {
      mounted = false;
      task?.cancel?.();
    };
  }, [defer]);

  // Subtle skeleton pulse while loading
  useEffect(() => {
    if (loaded) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.85, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [loaded, pulse]);

  const activeSource = !errored ? primaryResolved : !fallbackErrored ? secondaryResolved : null;

  if (!activeSource) {
    return fallbackNode ? <>{fallbackNode}</> : <View style={[styles.placeholder, style, { borderRadius }]} />;
  }

  const handleLoadEnd = () => {
    setLoaded(true);
    Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  };

  const handleError = () => {
    if (!errored) {
      setErrored(true);
    } else {
      setFallbackErrored(true);
    }
  };

  return (
    <View style={[styles.container, style, containerStyle, { borderRadius }]}>
      {!loaded && (
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            styles.skeleton,
            { borderRadius, opacity: pulse },
          ]}
        />
      )}

      {readyToLoad && (
        <Animated.Image
          source={activeSource}
          resizeMode={resizeMode}
          onLoad={handleLoadEnd}
          onLoadEnd={handleLoadEnd}
          onError={handleError}
          style={[StyleSheet.absoluteFillObject, { width: '100%', height: '100%', borderRadius, opacity }]}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
  },
  skeleton: {
    backgroundColor: '#E2E8F0',
  },
  placeholder: {
    backgroundColor: '#F1F5F9',
  },
});

export default LazyImage;

