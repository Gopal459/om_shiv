import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '../theme';

export interface MathSegment {
  type: 'text' | 'math';
  content: string;
}

export const parseMathSegments = (input: string): MathSegment[] => {
  if (!input) return [];

  const segments: MathSegment[] = [];
  // Regex matches \[ ... \] or \( ... \) or $$ ... $$
  const regex = /\\\[(.*?)\\\]|\\\((.*?)\\\)|\$\$(.*?)\$\$/gs;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }

    const mathContent = match[1] || match[2] || match[3] || '';
    segments.push({
      type: 'math',
      content: mathContent.trim(),
    });

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
};

interface MathRendererProps {
  content: string;
  style?: object;
  textStyle?: object;
}

export const MathRenderer: React.FC<MathRendererProps> = ({ content, style, textStyle }) => {
  const segments = parseMathSegments(content);

  return (
    <View style={[styles.container, style]}>
      <Text style={[styles.baseText, textStyle]}>
        {segments.map((seg, idx) => {
          if (seg.type === 'math') {
            return (
              <Text key={idx} style={styles.mathText}>
                {` ${seg.content} `}
              </Text>
            );
          }
          return <Text key={idx}>{seg.content}</Text>;
        })}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  baseText: {
    fontSize: theme.typography.sizes.base,
    color: theme.colors.textPrimary,
    lineHeight: 24,
  },
  mathText: {
    fontStyle: 'italic',
    fontWeight: '600',
    color: theme.colors.primary,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
});

export default MathRenderer;

