import React from 'react';
import { Text, StyleProp, TextStyle, StyleSheet } from 'react-native';

interface FormattedTextProps {
  text?: string | null;
  style?: StyleProp<TextStyle>;
  boldStyle?: StyleProp<TextStyle>;
  highlightStyle?: StyleProp<TextStyle>;
  italicStyle?: StyleProp<TextStyle>;
  underlineStyle?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

type TokenMatch = {
  type: 'bold' | 'highlight' | 'underline' | 'italic';
  start: number;
  end: number;
  inner: string;
};

/**
 * Finds the earliest inline formatting token in `input`.
 * Supports:
 *  - **bold**
 *  - ==highlight==
 *  - <u>underline</u>
 *  - *italic* (single asterisk, not touching another asterisk)
 */
const findNextToken = (input: string): TokenMatch | null => {
  const patterns: Array<{ type: TokenMatch['type']; regex: RegExp }> = [
    { type: 'bold', regex: /\*\*([^\n]+?)\*\*/ },
    { type: 'highlight', regex: /==([^=\n]+?)==/ },
    { type: 'underline', regex: /<u>([\s\S]+?)<\/u>/i },
  ];

  let best: TokenMatch | null = null;

  for (const { type, regex } of patterns) {
    const m = regex.exec(input);
    if (!m || m.index === undefined) continue;
    const candidate: TokenMatch = {
      type,
      start: m.index,
      end: m.index + m[0].length,
      inner: m[1],
    };
    if (!best || candidate.start < best.start) {
      best = candidate;
    }
  }

  // Single-asterisk italic (safe without regex lookbehind across all RN engines)
  const italicRegex = /(^|[^*])\*([^*\n]+?)\*(?!\*)/;
  const im = italicRegex.exec(input);
  if (im && im.index !== undefined) {
    const prefixLen = im[1].length;
    const candidate: TokenMatch = {
      type: 'italic',
      start: im.index + prefixLen,
      end: im.index + im[0].length,
      inner: im[2],
    };
    if (!best || candidate.start < best.start) {
      best = candidate;
    }
  }

  return best;
};

const renderNodes = (
  input: string,
  stylesMap: {
    bold: StyleProp<TextStyle>;
    highlight: StyleProp<TextStyle>;
    italic: StyleProp<TextStyle>;
    underline: StyleProp<TextStyle>;
  },
  keyPrefix = 'n',
  depth = 0
): React.ReactNode[] => {
  if (!input) return [];
  if (depth > 4) return [input];

  const nodes: React.ReactNode[] = [];
  let remaining = input;
  let segIdx = 0;

  while (remaining.length > 0) {
    const match = findNextToken(remaining);
    if (!match) {
      nodes.push(remaining);
      break;
    }

    if (match.start > 0) {
      nodes.push(remaining.slice(0, match.start));
    }

    const tokenStyle =
      match.type === 'bold'
        ? stylesMap.bold
        : match.type === 'highlight'
        ? stylesMap.highlight
        : match.type === 'underline'
        ? stylesMap.underline
        : stylesMap.italic;

    nodes.push(
      <Text key={`${keyPrefix}-${segIdx}`} style={tokenStyle}>
        {renderNodes(match.inner, stylesMap, `${keyPrefix}-${segIdx}`, depth + 1)}
      </Text>
    );

    remaining = remaining.slice(match.end);
    segIdx += 1;
  }

  return nodes;
};

/**
 * Renders Current Affairs / Study Notes inline formatting cleanly in React Native:
 * - **bold** -> bold dark text
 * - ==highlight== -> yellow study-note highlight
 * - <u>underline</u> -> underlined text
 * - *italic* -> italic text
 */
export const FormattedText: React.FC<FormattedTextProps> = ({
  text,
  style,
  boldStyle,
  highlightStyle,
  italicStyle,
  underlineStyle,
  numberOfLines,
}) => {
  if (!text) return null;

  const cleaned = String(text).replace(/^#{1,6}\s+/gm, '');

  const stylesMap = {
    bold: [defaultStyles.bold, boldStyle],
    highlight: [defaultStyles.highlight, highlightStyle],
    italic: [defaultStyles.italic, italicStyle],
    underline: [defaultStyles.underline, underlineStyle],
  };

  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {renderNodes(cleaned, stylesMap)}
    </Text>
  );
};

const defaultStyles = StyleSheet.create({
  bold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  highlight: {
    backgroundColor: '#FEF08A',
    color: '#0F172A',
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  underline: {
    textDecorationLine: 'underline',
  },
});

export default FormattedText;
