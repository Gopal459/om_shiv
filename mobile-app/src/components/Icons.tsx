import React from 'react';
import Svg, { Path, Circle, Rect, G, Line, Polyline, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
  filled?: boolean;
  innerColor?: string;
}

export const MenuIcon: React.FC<IconProps> = ({ size = 22, color = '#0F172A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="3" y1="6" x2="21" y2="6" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    <Line x1="3" y1="12" x2="21" y2="12" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    <Line x1="3" y1="18" x2="21" y2="18" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
  </Svg>
);

export const BackIcon: React.FC<IconProps> = ({ size = 22, color = '#0F172A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M19 12H5M5 12L11 18M5 12L11 6" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const BellIcon: React.FC<IconProps> = ({ size = 22, color = '#0F172A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path d="M13.73 21a2 2 0 0 1-3.46 0" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ size = 18, color = '#94A3B8' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M9 6l6 6-6 6" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ClockIcon: React.FC<IconProps> = ({ size = 18, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth="2" />
    <Path d="M12 7v5l3 2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const FileQuestionIcon: React.FC<IconProps> = ({ size = 15, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path d="M14 2v6h6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path
      d="M9.75 12.25a2.25 2.25 0 1 1 3.25 2.02c-.55.28-1 .73-1 1.35"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <Circle cx="12" cy="18.2" r="0.9" fill={color} />
  </Svg>
);

export const TrophyIcon: React.FC<IconProps> = ({ size = 15, color = '#F59E0B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M6 4h12v5a6 6 0 0 1-12 0V4Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path d="M12 15v5M8 20h8" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const CalendarIcon: React.FC<IconProps> = ({ size = 12, color = '#CBD5E1' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="3" y="4" width="18" height="18" rx="2.5" stroke={color} strokeWidth="2" />
    <Line x1="16" y1="2" x2="16" y2="6" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Line x1="8" y1="2" x2="8" y2="6" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Line x1="3" y1="10" x2="21" y2="10" stroke={color} strokeWidth="2" />
  </Svg>
);

export const ArrowRightIcon: React.FC<IconProps> = ({ size = 15, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 12h14M13 6l6 6-6 6"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ size = 15, color = '#475569' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const CheckCircleIcon: React.FC<IconProps> = ({ size = 14, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 13l4 4L19 7" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const LockIcon: React.FC<IconProps> = ({ size = 13, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="5" y="11" width="14" height="10" rx="2" stroke={color} strokeWidth="2" />
    <Path d="M8 11V7a4 4 0 0 1 8 0v4" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

export const MailIcon: React.FC<IconProps> = ({ size = 16, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="2" y="4" width="20" height="16" rx="2.5" stroke={color} strokeWidth="2" />
    <Path d="M22 7l-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const GoogleLogoIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <Path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <Path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
    <Path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
  </Svg>
);

export const ShieldCheckIcon: React.FC<IconProps> = ({ size = 18, color = '#10B981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M9 12l2 2 4-4" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const UsersIcon: React.FC<IconProps> = ({ size = 18, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Circle cx="9" cy="7" r="4" stroke={color} strokeWidth="2" />
    <Path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ChevronDownIcon: React.FC<IconProps> = ({ size = 16, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M6 9l6 6 6-6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const BarChartIcon: React.FC<IconProps> = ({ size = 16, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="18" y1="20" x2="18" y2="10" stroke={color} strokeWidth="2.3" strokeLinecap="round" />
    <Line x1="12" y1="20" x2="12" y2="4" stroke={color} strokeWidth="2.3" strokeLinecap="round" />
    <Line x1="6" y1="20" x2="6" y2="14" stroke={color} strokeWidth="2.3" strokeLinecap="round" />
  </Svg>
);

export const RotateCcwIcon: React.FC<IconProps> = ({ size = 15, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M3 12a9 9 0 1 0 3-6.7L3 8" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M3 3v5h5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const PercentIcon: React.FC<IconProps> = ({ size = 18, color = '#10B981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="19" y1="5" x2="5" y2="19" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    <Circle cx="6.5" cy="6.5" r="2.5" stroke={color} strokeWidth="2" />
    <Circle cx="17.5" cy="17.5" r="2.5" stroke={color} strokeWidth="2" />
  </Svg>
);

export const TimerIcon: React.FC<IconProps> = ({ size = 18, color = '#7C3AED' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="10" y1="2" x2="14" y2="2" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Line x1="12" y1="14" x2="15" y2="11" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Circle cx="12" cy="14" r="8" stroke={color} strokeWidth="2" />
  </Svg>
);

export const FileTextIcon: React.FC<IconProps> = ({ size = 18, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M14 2v6h6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Line x1="8" y1="13" x2="16" y2="13" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Line x1="8" y1="17" x2="13" y2="17" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

export const ZapIcon: React.FC<IconProps> = ({ size = 18, color = '#D97706' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M13 2L3 14h9l-1 8 10-12h-9l1-8Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const SparklesIcon: React.FC<IconProps> = ({ size = 18, color = '#7C3AED' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9L19 15Z" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const SearchIcon: React.FC<IconProps> = ({ size = 15, color = '#94A3B8' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth="2" />
    <Line x1="20" y1="20" x2="16.65" y2="16.65" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

/* ===== Bottom Navigation Tab Icons (matching Design Screens 2, 3, 9, 10, 11) ===== */

export const HomeTabIcon: React.FC<IconProps> = ({ size = 22, color = '#64748B', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3 10.5L12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5H15v-6.5h-6v6.5H4.5A1.5 1.5 0 0 1 3 20v-9.5Z"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
  </Svg>
);

export const TestsTabIcon: React.FC<IconProps> = ({
  size = 22,
  color = '#64748B',
  filled = false,
  innerColor = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect
      x="4"
      y="3"
      width="16"
      height="18"
      rx="2.5"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Line x1="8" y1="8.5" x2="16" y2="8.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="8" y1="12.5" x2="16" y2="12.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="8" y1="16.5" x2="12.5" y2="16.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
);

export const QuizTabIcon: React.FC<IconProps> = ({
  size = 22,
  color = '#64748B',
  filled = false,
  innerColor = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Path
      d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4"
      stroke={filled ? innerColor : color}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <Circle cx="12" cy="16.8" r="1" fill={filled ? innerColor : color} />
  </Svg>
);

export const CurrentAffairsTabIcon: React.FC<IconProps> = ({
  size = 22,
  color = '#64748B',
  filled = false,
  innerColor = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect
      x="3"
      y="4"
      width="18"
      height="16"
      rx="2.5"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Rect x="6.5" y="7.5" width="5" height="4.5" rx="0.8" fill={filled ? innerColor : color} />
    <Line x1="13.5" y1="8.5" x2="17.5" y2="8.5" stroke={filled ? innerColor : color} strokeWidth="1.7" strokeLinecap="round" />
    <Line x1="13.5" y1="11.5" x2="17.5" y2="11.5" stroke={filled ? innerColor : color} strokeWidth="1.7" strokeLinecap="round" />
    <Line x1="6.5" y1="15.5" x2="17.5" y2="15.5" stroke={filled ? innerColor : color} strokeWidth="1.7" strokeLinecap="round" />
  </Svg>
);

export const ProfileTabIcon: React.FC<IconProps> = ({ size = 22, color = '#64748B', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="8" r="4" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Path
      d="M4.5 20c0-3.6 3.4-6 7.5-6s7.5 2.4 7.5 6"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </Svg>
);

/* ===== Quick Actions Icons (Solid White inside Colorful Squares - Screen 2) ===== */

export const TestSeriesActionIcon: React.FC<IconProps> = ({ size = 26, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="4" y="3" width="16" height="18" rx="2.5" stroke={color} strokeWidth="2" />
    <Path d="M8 8h8M8 12h8M8 16h5" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

export const PrevPapersActionIcon: React.FC<IconProps> = ({ size = 26, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="6" y="4" width="13" height="16" rx="2" stroke={color} strokeWidth="2" />
    <Path d="M4 8v10a2 2 0 0 0 2 2h9" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Line x1="9.5" y1="9" x2="15.5" y2="9" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="9.5" y1="13" x2="15.5" y2="13" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
);

export const DailyQuizActionIcon: React.FC<IconProps> = ({ size = 26, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 2.5L4.5 6v6c0 4.8 3.2 8.9 7.5 10 4.3-1.1 7.5-5.2 7.5-10V6L12 2.5Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    <Path d="M10.5 10a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.9.6-.9 1.1v.3" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Circle cx="12" cy="15.8" r="1" fill={color} />
  </Svg>
);

export const CurrentAffairsActionIcon: React.FC<IconProps> = ({ size = 26, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke={color} strokeWidth="2" />
    <Rect x="6.5" y="7.5" width="4.5" height="4.5" rx="0.6" fill={color} />
    <Line x1="13" y1="8.5" x2="17.5" y2="8.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="13" y1="11.5" x2="17.5" y2="11.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="6.5" y1="15.5" x2="17.5" y2="15.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
);

/* ===== Special Graphics matching Design Screens 2, 6, 7, 8, 10 ===== */

export const PdfDocSvg: React.FC<{ size?: number }> = ({ size = 40 }) => (
  <Svg width={size} height={size * 1.15} viewBox="0 0 40 46" fill="none">
    <Path
      d="M6 2h19l11 11v29a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z"
      fill="#EF4444"
    />
    <Path d="M25 2l11 11h-8a3 3 0 0 1-3-3V2Z" fill="#FCA5A5" />
    <Rect x="6" y="24" width="28" height="13" rx="2.5" fill="#B91C1C" />
    <SvgText
      x="20"
      y="33.5"
      fill="#FFFFFF"
      fontSize="9.5"
      fontWeight="800"
      textAnchor="middle"
    >
      PDF
    </SvgText>
  </Svg>
);

export const TrophySvg: React.FC<{ size?: number }> = ({ size = 96 }) => (
  <Svg width={size} height={size} viewBox="0 0 120 120" fill="none">
    <Defs>
      <LinearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#FDE047" />
        <Stop offset="0.5" stopColor="#F59E0B" />
        <Stop offset="1" stopColor="#D97706" />
      </LinearGradient>
    </Defs>
    {/* Confetti dots */}
    <Circle cx="20" cy="28" r="4" fill="#EF4444" />
    <Circle cx="102" cy="24" r="3.5" fill="#EF4444" />
    <Circle cx="98" cy="54" r="4" fill="#10B981" />
    <Circle cx="18" cy="60" r="3.5" fill="#D7191F" />
    <Rect x="32" y="14" width="6" height="6" rx="1" fill="#A855F7" transform="rotate(25 32 14)" />
    <Rect x="84" y="16" width="6" height="6" rx="1" fill="#F59E0B" transform="rotate(-20 84 16)" />
    {/* Trophy handles */}
    <Path d="M36 36H26c-2 0-3 2-3 5 0 9 5 17 15 19" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" fill="none" />
    <Path d="M84 36h10c2 0 3 2 3 5 0 9-5 17-15 19" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" fill="none" />
    {/* Trophy cup */}
    <Path
      d="M36 28h48v24c0 15-10.5 26-24 26S36 67 36 52V28Z"
      fill="url(#goldGrad)"
    />
    {/* Highlight shine */}
    <Path d="M44 34v18c0 8 4 14 10 17" stroke="#FEF9C3" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />
    {/* Stem */}
    <Rect x="54" y="76" width="12" height="16" fill="#D97706" />
    {/* Base */}
    <Path d="M42 92h36l4 10H38l4-10Z" fill="#B51419" />
    <Rect x="35" y="102" width="50" height="6" rx="3" fill="#0F172A" />
  </Svg>
);

export const IndiaMapSvg: React.FC<{ size?: number }> = ({ size = 56 }) => (
  <Svg width={size} height={size} viewBox="0 0 80 86" fill="none">
    <Defs>
      <LinearGradient id="indiaGrad" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#0D9488" />
        <Stop offset="1" stopColor="#0284C7" />
      </LinearGradient>
    </Defs>
    <Path
      d="M35 6l7 2 4 6-3 6 5 4 9 1 6 6 8-2 4 5-5 6-5-1-3 5-6 1-4 8-6 10-7 13-4 4-4-6-5-13-6-11-3-8-7-4-2-6 5-3 6 2 3-5-3-7 5-5 7-2 1-7 4-3Z"
      fill="url(#indiaGrad)"
    />
    <Circle cx="36" cy="40" r="3" fill="#FFFFFF" opacity="0.7" />
  </Svg>
);

export const LightbulbGlowSvg: React.FC<{ size?: number }> = ({ size = 68 }) => (
  <Svg width={size} height={size} viewBox="0 0 80 80" fill="none">
    <Circle cx="40" cy="36" r="28" fill="#FDE047" opacity="0.16" />
    <Circle cx="40" cy="36" r="20" fill="#FDE047" opacity="0.22" />
    {/* Rays */}
    <Line x1="40" y1="6" x2="40" y2="13" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
    <Line x1="16" y1="16" x2="21" y2="21" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
    <Line x1="64" y1="16" x2="59" y2="21" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
    <Line x1="10" y1="36" x2="17" y2="36" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
    <Line x1="63" y1="36" x2="70" y2="36" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
    {/* Bulb body */}
    <Path
      d="M40 18c-9.9 0-18 7.8-18 17.5 0 6.2 3.3 11.6 8.3 14.7 1.3.8 2.2 2.2 2.4 3.8h14.6c.2-1.6 1.1-3 2.4-3.8 5-3.1 8.3-8.5 8.3-14.7C58 25.8 49.9 18 40 18Z"
      fill="#FACC15"
    />
    <Path d="M35 34c1.5-3 3.5-4.5 5-4.5s3.5 1.5 5 4.5" stroke="#FEF9C3" strokeWidth="2.4" strokeLinecap="round" />
    {/* Base */}
    <Rect x="33" y="55" width="14" height="5" rx="2" fill="#94A3B8" />
    <Rect x="35" y="61" width="10" height="4" rx="2" fill="#64748B" />
  </Svg>
);

/* ===== Profile Menu Icons (Clean Outline Monochrome matching Screen 11) ===== */

export const ProfileMenuIcon: React.FC<{ name: string; size?: number; color?: string }> = ({
  name,
  size = 20,
  color = '#475569',
}) => {
  switch (name) {
    case 'purchases':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 8h12l1 12H5L6 8Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M9 8V6a3 3 0 0 1 6 0v2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );
    case 'reports':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="4" y="3" width="16" height="18" rx="2" stroke={color} strokeWidth="1.8" />
          <Path d="M8 15v-3M12 15V9M16 15v-5" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </Svg>
      );
    case 'bookmarks':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 4h12v17l-6-4-6 4V4Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        </Svg>
      );
    case 'downloads':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 4v11m0 0l-4-4m4 4l4-4" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );
    case 'notes':
    case 'blogs':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="4" y="3" width="16" height="18" rx="2" stroke={color} strokeWidth="1.8" />
          <Line x1="8" y1="8" x2="16" y2="8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <Line x1="8" y1="12" x2="16" y2="12" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <Line x1="8" y1="16" x2="12" y2="16" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );
    case 'settings':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth="1.8" />
          <Path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );
    case 'admit_card':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3" y="5" width="18" height="14" rx="2" stroke={color} strokeWidth="1.8" />
          <Circle cx="9" cy="11" r="2" stroke={color} strokeWidth="1.6" />
          <Line x1="13.5" y1="10" x2="18" y2="10" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <Line x1="13.5" y1="13.5" x2="17" y2="13.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );
    case 'privacy':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3L5 6v6c0 4.5 3 8.2 7 9.5 4-1.3 7-5 7-9.5V6l-7-3Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M9.5 12l2 2 3.5-4" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'faq':
    case 'support':
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.8" />
          <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.3" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <Circle cx="12" cy="16.8" r="1" fill={color} />
        </Svg>
      );
  }
};

