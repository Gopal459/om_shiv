import React from 'react';
import Svg, { Path, Circle, Rect, Line, Polyline } from 'react-native-svg';

export interface CrmIconProps {
  size?: number;
  color?: string;
  filled?: boolean;
  innerColor?: string;
}

/* ===== Bottom Navigation CRM Tab Icons ===== */

export const DashboardTabIcon: React.FC<CrmIconProps> = ({
  size = 20,
  color = '#64748B',
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect
      x="3"
      y="3"
      width="7.5"
      height="8.5"
      rx="1.8"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Rect
      x="13.5"
      y="3"
      width="7.5"
      height="5.5"
      rx="1.8"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Rect
      x="13.5"
      y="11.5"
      width="7.5"
      height="9.5"
      rx="1.8"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Rect
      x="3"
      y="14.5"
      width="7.5"
      height="6.5"
      rx="1.8"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
  </Svg>
);

export const LeadsTabIcon: React.FC<CrmIconProps> = ({
  size = 20,
  color = '#64748B',
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle
      cx="9.5"
      cy="7.5"
      r="3.5"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
    />
    <Path
      d="M3 19.5c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <Path
      d="M16.5 4.8a3.2 3.2 0 0 1 0 5.4M18 14.5c1.8.6 3 2.1 3 4.5"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </Svg>
);

export const PipelineTabIcon: React.FC<CrmIconProps> = ({
  size = 20,
  color = '#64748B',
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3 5h18l-6.5 7.5v5.5l-5 2.5v-8L3 5Z"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
  </Svg>
);

export const PropertiesTabIcon: React.FC<CrmIconProps> = ({
  size = 20,
  color = '#64748B',
  filled = false,
  innerColor = '#B51419',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <Path
      d="M15 9h3a2 2 0 0 1 2 2v10"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <Line x1="2" y1="21" x2="22" y2="21" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    <Line x1="8" y1="7.5" x2="11" y2="7.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="8" y1="11.5" x2="11" y2="11.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
    <Line x1="8" y1="15.5" x2="11" y2="15.5" stroke={filled ? innerColor : color} strokeWidth="1.8" strokeLinecap="round" />
  </Svg>
);

export const MoreTabIcon: React.FC<CrmIconProps> = ({
  size = 20,
  color = '#64748B',
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="6" cy="6" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="12" cy="6" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="18" cy="6" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="6" cy="12" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="12" cy="12" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="18" cy="12" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="6" cy="18" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="12" cy="18" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
    <Circle cx="18" cy="18" r="2.2" fill={filled ? color : 'none'} stroke={color} strokeWidth="1.9" />
  </Svg>
);

/* ===== Auth & More Hub Icons ===== */

export const KeyRoundIcon: React.FC<CrmIconProps> = ({ size = 16, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="8.5" cy="15.5" r="4.5" stroke={color} strokeWidth="2" />
    <Path d="M12 12l8-8M17 7l2.5 2.5M14.5 9.5L17 12" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const PhoneIcon: React.FC<CrmIconProps> = ({ size = 16, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const UserOutlineIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="8" r="4" stroke={color} strokeWidth="2" />
    <Path d="M4 20c0-3.6 3.6-6 8-6s8 2.4 8 6" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

export const AlertCircleIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#B91C1C' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth="2" />
    <Line x1="12" y1="7.5" x2="12" y2="12.5" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <Circle cx="12" cy="16.2" r="1" fill={color} />
  </Svg>
);

export const EyeIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth="2" />
  </Svg>
);

export const EyeOffIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.2 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Line x1="2" y1="2" x2="22" y2="22" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </Svg>
);

export const InboxIcon: React.FC<CrmIconProps> = ({ size = 20, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="22 12 16 12 14 15 10 15 8 12 2 12" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
  </Svg>
);

export const MapPinIcon: React.FC<CrmIconProps> = ({ size = 20, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 1 1 18 0Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    <Circle cx="12" cy="10" r="3" stroke={color} strokeWidth="2" />
  </Svg>
);

export const MessageSquareIcon: React.FC<CrmIconProps> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
  </Svg>
);

export const TrashIcon: React.FC<CrmIconProps> = ({ size = 20, color = '#B91C1C' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="3 6 5 6 21 6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const LogOutIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#D7191F' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const LayersIcon: React.FC<CrmIconProps> = ({ size = 18, color = '#64748B' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 2L2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
