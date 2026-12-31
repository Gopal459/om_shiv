import React from 'react';
import Svg, { Circle, Path, Rect, Polygon, Line, Text as SvgText, G } from 'react-native-svg';

interface ExamBadgeProps {
  code?: string;
  size?: number;
}

/**
 * Crisp heraldic/emblem SVG badges matching propira Exam Prep App UI.png
 * Screens 2, 3, 4 & 10.
 */
export const ExamBadgeSvg: React.FC<ExamBadgeProps> = ({ code = 'RPSC', size = 44 }) => {
  const key = code.toLowerCase().trim();

  // RPSC: Gold & crimson circular seal emblem
  if (key.includes('rpsc')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="22" fill="#F59E0B" stroke="#B45309" strokeWidth="2" />
        <Circle cx="24" cy="24" r="17" fill="#DC2626" stroke="#FEF3C7" strokeWidth="1.5" />
        <Polygon points="24,11 27,19 35,19 29,24 31,32 24,27 17,32 19,24 13,19 21,19" fill="#FEF3C7" />
        <Circle cx="24" cy="23" r="4" fill="#F59E0B" />
      </Svg>
    );
  }

  // RSSB: Green laurel wreath & golden emblem
  if (key.includes('rssb') || key.includes('rsmssb')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#F0FDF4" stroke="#16A34A" strokeWidth="2" />
        <Path d="M14 33c-3-4-4-11-1-17 1 4 3 7 6 9" stroke="#15803D" strokeWidth="2.8" strokeLinecap="round" />
        <Path d="M34 33c3-4 4-11 1-17-1 4-3 7-6 9" stroke="#15803D" strokeWidth="2.8" strokeLinecap="round" />
        <Path d="M24 13l5 7-5 12-5-12 5-7Z" fill="#D97706" />
        <Circle cx="24" cy="21" r="3" fill="#FEF3C7" />
      </Svg>
    );
  }

  // CET: Royal blue scalloped seal with CET text
  if (key.includes('cet')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#B51419" stroke="#FCA5A5" strokeWidth="2" />
        <Circle cx="24" cy="24" r="15" fill="#FFFFFF" />
        <SvgText x="24" y="28" fill="#B51419" fontSize="11.5" fontWeight="900" textAnchor="middle">
          CET
        </SvgText>
      </Svg>
    );
  }

  // Patwari: Golden urn / revenue emblem
  if (key.includes('patwari')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF3C7" stroke="#D97706" strokeWidth="2" />
        <Path d="M16 17h16l-2 15H18l-2-15Z" fill="#D97706" />
        <Path d="M20 13h8v4h-8v-4Z" fill="#B45309" />
        <Rect x="15" y="33" width="18" height="3.5" rx="1.5" fill="#92400E" />
        <Circle cx="24" cy="24" r="3.5" fill="#FEF3C7" />
      </Svg>
    );
  }

  // VDO: Red shield crest
  if (key.includes('vdo')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF2F2" stroke="#DC2626" strokeWidth="2" />
        <Path d="M24 10l11 4.5v9.5c0 6.5-4.5 11.5-11 14-6.5-2.5-11-7.5-11-14v-9.5L24 10Z" fill="#DC2626" />
        <Path d="M24 15l6 2.5v5.5c0 3.8-2.5 6.8-6 8.2-3.5-1.4-6-4.4-6-8.2v-5.5L24 15Z" fill="#FFFFFF" />
        <Circle cx="24" cy="23" r="3" fill="#DC2626" />
      </Svg>
    );
  }

  // Police: Crimson & gold police star crest
  if (key.includes('police')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF2F2" stroke="#B91C1C" strokeWidth="2" />
        <Path d="M24 9l10 5v10c0 6-4.3 11.2-10 13.5C18.3 35.2 14 30 14 24V14l10-5Z" fill="#B91C1C" />
        <Polygon points="24,14 26.3,19.8 32.5,20.2 27.7,24.2 29.2,30.2 24,27 18.8,30.2 20.3,24.2 15.5,20.2 21.7,19.8" fill="#FACC15" />
      </Svg>
    );
  }

  // REET: Golden teaching / book crest
  if (key.includes('reet') || key.includes('teach')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FFFBEB" stroke="#D97706" strokeWidth="2" />
        <Path d="M12 20l12-6 12 6-12 6-12-6Z" fill="#B45309" />
        <Path d="M16 23.5v7.5c0 2 3.6 4 8 4s8-2 8-4v-7.5" stroke="#D97706" strokeWidth="2.4" fill="none" />
        <Line x1="36" y1="20" x2="36" y2="30" stroke="#F59E0B" strokeWidth="2.2" />
      </Svg>
    );
  }

  // LDC: Navy classic emblem
  if (key.includes('ldc')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
        <Rect x="15" y="13" width="18" height="22" rx="2" fill="#FFFFFF" />
        <Line x1="19" y1="19" x2="29" y2="19" stroke="#B51419" strokeWidth="2.2" strokeLinecap="round" />
        <Line x1="19" y1="24" x2="29" y2="24" stroke="#B51419" strokeWidth="2.2" strokeLinecap="round" />
        <Line x1="19" y1="29" x2="25" y2="29" stroke="#D7191F" strokeWidth="2.2" strokeLinecap="round" />
      </Svg>
    );
  }

  // JEN: Engineering gear emblem
  if (key.includes('jen') || key.includes('eng')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF3C7" stroke="#CA8A04" strokeWidth="2" />
        <Circle cx="24" cy="24" r="10" stroke="#854D0E" strokeWidth="4" strokeDasharray="5 3" />
        <Circle cx="24" cy="24" r="4.5" fill="#CA8A04" />
      </Svg>
    );
  }

  // Lab Assistant: Purple science flask emblem
  if (key.includes('lab')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#F3E8FF" stroke="#7E22CE" strokeWidth="2" />
        <Path d="M20 12h8v7l6 12a3 3 0 0 1-2.7 4.3H16.7A3 3 0 0 1 14 31l6-12v-7Z" fill="#9333EA" />
        <Rect x="18.5" y="11" width="11" height="2.8" rx="1.4" fill="#581C87" />
        <Circle cx="22" cy="29" r="1.8" fill="#F3E8FF" />
        <Circle cx="27" cy="27" r="1.4" fill="#F3E8FF" />
      </Svg>
    );
  }

  // UPSC: Ashoka pillar / Lion capital bronze emblem
  if (key.includes('upsc')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF3C7" stroke="#B45309" strokeWidth="2" />
        <Path d="M18 14h12l-1 14H19l-1-14Z" fill="#92400E" />
        <Rect x="15" y="29" width="18" height="4" rx="1.5" fill="#B45309" />
        <Rect x="13" y="34" width="22" height="3" rx="1.5" fill="#78350F" />
        <Circle cx="24" cy="21" r="3" fill="#FDE047" />
      </Svg>
    );
  }

  // SSC: Crimson & gold seal
  if (key.includes('ssc')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#B51419" stroke="#FECACA" strokeWidth="2" />
        <Circle cx="24" cy="24" r="15" fill="#FFFFFF" />
        <SvgText x="24" y="28" fill="#C2410C" fontSize="11.5" fontWeight="900" textAnchor="middle">
          SSC
        </SvgText>
      </Svg>
    );
  }

  // Banking: Royal blue bank columns
  if (key.includes('bank') || key.includes('ibps') || key.includes('sbi')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#B51419" stroke="#FECACA" strokeWidth="2" />
        <Polygon points="24,11 36,18 12,18" fill="#FFFFFF" />
        <Rect x="15" y="20" width="3.5" height="11" fill="#FFFFFF" />
        <Rect x="22.2" y="20" width="3.5" height="11" fill="#FFFFFF" />
        <Rect x="29.5" y="20" width="3.5" height="11" fill="#FFFFFF" />
        <Rect x="12" y="32" width="24" height="3" rx="1" fill="#FCA5A5" />
      </Svg>
    );
  }

  // Railway: Red railway emblem
  if (key.includes('rail') || key.includes('rrb')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#DC2626" stroke="#FECACA" strokeWidth="2" />
        <Rect x="15" y="13" width="18" height="17" rx="3.5" fill="#FFFFFF" />
        <Rect x="18" y="16" width="12" height="6" rx="1.5" fill="#DC2626" />
        <Circle cx="19" cy="26" r="1.8" fill="#DC2626" />
        <Circle cx="29" cy="26" r="1.8" fill="#DC2626" />
        <Line x1="17" y1="34" x2="31" y2="34" stroke="#FEF2F2" strokeWidth="2.2" strokeLinecap="round" />
      </Svg>
    );
  }

  // State PSC: Gold emblem
  if (key.includes('psc') || key.includes('state')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2" />
        <Path d="M24 12l9 4v8c0 5.5-3.8 9.8-9 12-5.2-2.2-9-6.5-9-12v-8l9-4Z" fill="#FFFFFF" />
        <SvgText x="24" y="26.5" fill="#B45309" fontSize="8.5" fontWeight="900" textAnchor="middle">
          PSC
        </SvgText>
      </Svg>
    );
  }

  // All India Central: Teal India silhouette seal
  if (key.includes('central') || key.includes('all india')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#F0FDFA" stroke="#0D9488" strokeWidth="2" />
        <Path
          d="M22 10l4 1 2 4-2 3 3 2 5 1 3 3-3 4-3 1-3 5-4 6-2 2-2-3-3-7-3-5-2-4 3-2 3 1 2-3-2-4 3-3 4-1Z"
          fill="#0D9488"
        />
      </Svg>
    );
  }

  // High Court: Gold & crimson judiciary scales emblem
  if (key.includes('high court') || key.includes('court') || key.includes('judiciary')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FEF3C7" stroke="#D97706" strokeWidth="2" />
        <Circle cx="24" cy="24" r="15" fill="#B91C1C" />
        <Line x1="24" y1="14" x2="24" y2="33" stroke="#FDE047" strokeWidth="2.2" />
        <Line x1="16" y1="18" x2="32" y2="18" stroke="#FDE047" strokeWidth="2.2" />
        <Path d="M14 25h5l-2.5-6L14 25Z" fill="#FEF3C7" />
        <Path d="M29 25h5l-2.5-6L29 25Z" fill="#FEF3C7" />
        <Rect x="19" y="32" width="10" height="2.5" rx="1" fill="#FDE047" />
      </Svg>
    );
  }

  // Pashu Parichar: Gold animal husbandry crest
  if (key.includes('pashu')) {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <Circle cx="24" cy="24" r="21" fill="#FFFBEB" stroke="#D97706" strokeWidth="2" />
        <Path d="M16 18h16l-2 14H18l-2-14Z" fill="#D97706" />
        <Circle cx="24" cy="16" r="4.5" fill="#B45309" />
        <Rect x="15" y="33" width="18" height="3" rx="1.5" fill="#92400E" />
      </Svg>
    );
  }

  // Default: Navy-blue shield with initials
  const label = code.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'EX';
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Circle cx="24" cy="24" r="21" fill="#FEF2F2" stroke="#D7191F" strokeWidth="2" />
      <G>
        <SvgText x="24" y="28" fill="#B51419" fontSize="12" fontWeight="800" textAnchor="middle">
          {label}
        </SvgText>
      </G>
    </Svg>
  );
};

export default ExamBadgeSvg;

