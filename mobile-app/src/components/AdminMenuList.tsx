import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useAuthStore } from '../store/useAuthStore';
import { useDrawerStore } from '../store/useDrawerStore';
import { canAccessNavItem, canAccessSubItem } from '../utils/permissions';
import { navigationRef } from '../services/NotificationService';
import { colors } from '../theme/colors';
import {
  ChevronRightIcon,
  FileTextIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
} from './Icons';
import {
  DashboardTabIcon,
  InboxIcon,
  KeyRoundIcon,
  LeadsTabIcon,
  MessageSquareIcon,
  PipelineTabIcon,
  PropertiesTabIcon,
  UserOutlineIcon,
} from './CrmIcons';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface MenuSubItem {
  key: string;
  label: string;
  permPath: string;
  onNavigate: () => void;
}

interface MenuItemConfig {
  id: string;
  label: string;
  badge?: string;
  badgeStyle?: 'red' | 'blue' | 'green' | 'softRed';
  renderIcon: (color: string) => React.ReactNode;
  onNavigate?: () => void;
  subItems?: MenuSubItem[];
}

const ChevronDownSmall: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 9l6 6 6-6"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const InfoCircleIcon: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.8} />
    <Path d="M12 16v-4M12 8h.01" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

const HandshakeSvgIcon: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M11 17l-1.5 1.5a2.12 2.12 0 0 1-3 0L3 15l5-5 3 2 3-2 5 5-3.5 3.5a2.12 2.12 0 0 1-3 0L11 17z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path d="M8 10V7a4 4 0 0 1 8 0v3" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>
);

const ProjectsBuildingIcon: React.FC<{ color: string }> = ({ color }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Rect x="4" y="3" width="10" height="18" rx="1.5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M14 9h5a1 1 0 0 1 1 1v11h-6M7.5 7h3M7.5 11h3M7.5 15h3M16.5 13h1M16.5 17h1"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

const navTo = (routeName: string, params?: Record<string, any>) => {
  if (navigationRef.isReady()) {
    (navigationRef as any).navigate(routeName, params);
  }
};

const navToTab = (tabName: string) => {
  if (navigationRef.isReady()) {
    (navigationRef as any).navigate('MainTabs', { screen: tabName });
  }
};

interface AdminMenuListProps {
  onItemSelected?: () => void;
}

export const AdminMenuList: React.FC<AdminMenuListProps> = ({ onItemSelected }) => {
  const user = useAuthStore((s) => s.user);
  const activeItemId = useDrawerStore((s) => s.activeItemId);
  const activeSubKey = useDrawerStore((s) => s.activeSubKey);
  const setActive = useDrawerStore((s) => s.setActive);

  const [expandedId, setExpandedId] = useState<string | null>(
    activeItemId !== 'DASHBOARD' ? activeItemId : 'LEADS',
  );

  const menuItems = useMemo<MenuItemConfig[]>(() => {
    const allItems: MenuItemConfig[] = [
      {
        id: 'DASHBOARD',
        label: 'Dashboard',
        renderIcon: (c) => <DashboardTabIcon size={20} color={c} />,
        onNavigate: () => navToTab('DashboardTab'),
      },
      {
        id: 'WEBSITE_FORMS',
        label: 'Website Forms',
        renderIcon: (c) => <InboxIcon size={20} color={c} />,
        subItems: [
          {
            key: 'wf_callbacks',
            label: 'Request A Callback',
            permPath: '/website-forms?tab=callbacks',
            onNavigate: () => navTo('WebsiteForms', { initialTab: 'callbacks' }),
          },
          {
            key: 'wf_problems',
            label: 'Report A Problem',
            permPath: '/website-forms?tab=problems',
            onNavigate: () => navTo('WebsiteForms', { initialTab: 'problems' }),
          },
          {
            key: 'wf_inquiries',
            label: 'Inquiries',
            permPath: '/website-forms?tab=inquiries',
            onNavigate: () => navTo('WebsiteForms', { initialTab: 'inquiries' }),
          },
        ],
      },
      {
        id: 'LEADS',
        label: 'Leads',
        badge: 'Active',
        badgeStyle: 'red',
        renderIcon: (c) => <LeadsTabIcon size={20} color={c} />,
        subItems: [
          {
            key: 'leads_buy',
            label: 'Buyer',
            permPath: '/leads?type=buy',
            onNavigate: () => navToTab('LeadsTab'),
          },
          {
            key: 'leads_rent',
            label: 'Rent',
            permPath: '/leads?type=rent',
            onNavigate: () => navToTab('LeadsTab'),
          },
          {
            key: 'leads_pg',
            label: 'PG',
            permPath: '/leads?type=pg',
            onNavigate: () => navToTab('LeadsTab'),
          },
          {
            key: 'leads_create',
            label: 'Create Lead',
            permPath: '/leads?action=create',
            onNavigate: () => navToTab('LeadsTab'),
          },
          {
            key: 'leads_site_visits',
            label: 'Site Visits',
            permPath: '/site-visits',
            onNavigate: () => navTo('SiteVisits'),
          },
        ],
      },
      {
        id: 'OPPORTUNITIES',
        label: 'Opportunities',
        renderIcon: (c) => <PipelineTabIcon size={20} color={c} />,
        subItems: [
          {
            key: 'opp_new',
            label: 'New Opportunity',
            permPath: '/opportunities?tab=new',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_today',
            label: 'Today Opportunity',
            permPath: '/opportunities?tab=today',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_open',
            label: 'Open Opportunity',
            permPath: '/opportunities?tab=open',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_missing',
            label: 'Missing Opportunity',
            permPath: '/opportunities?tab=missing',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_in_progress',
            label: 'In-Progress',
            permPath: '/opportunities?tab=in_progress',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_closed',
            label: 'Closed',
            permPath: '/opportunities?tab=closed',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
          {
            key: 'opp_all',
            label: 'All Opportunity',
            permPath: '/opportunities?tab=all',
            onNavigate: () => navToTab('OpportunitiesTab'),
          },
        ],
      },
      {
        id: 'PROPERTY',
        label: 'Inventory',
        renderIcon: (c) => <PropertiesTabIcon size={20} color={c} />,
        subItems: [
          {
            key: 'prop_new_assign',
            label: 'New & Assign Inventory',
            permPath: '/properties?tab=new_assign',
            onNavigate: () => navToTab('PropertiesTab'),
          },
          {
            key: 'prop_verify_live',
            label: 'Verify & Live Inventory',
            permPath: '/properties?tab=verify_live',
            onNavigate: () => navTo('PropertyVerification'),
          },
          {
            key: 'prop_done',
            label: 'Verification Done',
            permPath: '/properties?tab=verification_done',
            onNavigate: () => navToTab('PropertiesTab'),
          },
          {
            key: 'prop_expired',
            label: 'Expired Inventory',
            permPath: '/properties?tab=expired',
            onNavigate: () => navToTab('PropertiesTab'),
          },
          {
            key: 'prop_deleted',
            label: 'Delete Inventory',
            permPath: '/properties?tab=deleted',
            onNavigate: () => navTo('RecycleBin'),
          },
          {
            key: 'prop_sold',
            label: 'Sold Inventory',
            permPath: '/properties?tab=sold',
            onNavigate: () => navToTab('PropertiesTab'),
          },
          {
            key: 'prop_request_live',
            label: 'Request Live Inventory',
            permPath: '/properties?tab=request_live',
            onNavigate: () => navToTab('PropertiesTab'),
          },
          {
            key: 'prop_add',
            label: 'Add Inventory',
            permPath: '/properties/create',
            onNavigate: () => navTo('PropertyForm', { mode: 'create' }),
          },
        ],
      },
      {
        id: 'PROJECTS',
        label: 'Projects',
        renderIcon: (c) => <ProjectsBuildingIcon color={c} />,
        subItems: [
          {
            key: 'proj_all',
            label: 'All Projects',
            permPath: '/projects',
            onNavigate: () => navTo('Projects', { initialTab: 'projects' }),
          },
          {
            key: 'proj_enquiries',
            label: 'Project Enquiries',
            permPath: '/projects/enquiries',
            onNavigate: () => navTo('Projects', { initialTab: 'enquiries' }),
          },
          {
            key: 'proj_leads',
            label: 'Project Leads CRM',
            permPath: '/projects/leads',
            onNavigate: () => navTo('ProjectLeads'),
          },
        ],
      },
      {
        id: 'STAFF',
        label: 'Panel User',
        badge: 'Admin',
        badgeStyle: 'blue',
        renderIcon: (c) => <UsersIcon size={20} color={c} />,
        subItems: [
          {
            key: 'staff_roster',
            label: 'Staff Directory',
            permPath: '/staff?tab=roster',
            onNavigate: () => navTo('Staff', { initialTab: 'roster' }),
          },
          {
            key: 'staff_roles',
            label: 'Role Management',
            permPath: '/staff?tab=roles',
            onNavigate: () => navTo('Staff', { initialTab: 'roles' }),
          },
          {
            key: 'staff_perms',
            label: 'Permissions Matrix',
            permPath: '/staff?tab=permissions',
            onNavigate: () => navTo('Staff', { initialTab: 'permissions' }),
          },
          {
            key: 'staff_rules',
            label: 'Lead Assign Rules',
            permPath: '/staff?tab=rules',
            onNavigate: () => navTo('Staff', { initialTab: 'rules' }),
          },
        ],
      },
      {
        id: 'BLOG',
        label: 'Blog',
        renderIcon: (c) => <FileTextIcon size={20} color={c} />,
        onNavigate: () => navTo('Blogs'),
      },
      {
        id: 'USERS',
        label: 'Users',
        renderIcon: (c) => <UserOutlineIcon size={20} color={c} />,
        onNavigate: () => navTo('Users'),
      },
      {
        id: 'FRANCHISE',
        label: 'Franchise',
        renderIcon: (c) => <HandshakeSvgIcon color={c} />,
        subItems: [
          {
            key: 'fran_partners',
            label: 'Channel Partners',
            permPath: '/franchise?type=partners',
            onNavigate: () => navTo('Franchise'),
          },
          {
            key: 'fran_outlets',
            label: 'Franchise Outlets',
            permPath: '/franchise?type=outlets',
            onNavigate: () => navTo('Franchise'),
          },
          {
            key: 'fran_requests',
            label: 'Website Requests',
            permPath: '/franchise?type=requests',
            onNavigate: () => navTo('Franchise'),
          },
        ],
      },
      {
        id: 'CP_PORTAL',
        label: 'CP Self-Service',
        renderIcon: (c) => <ShieldCheckIcon size={20} color={c} />,
        onNavigate: () => navTo('CPPortal'),
      },
      {
        id: 'WHATSAPP_INBOX',
        label: 'WhatsApp Inbox',
        badge: 'LIVE',
        badgeStyle: 'green',
        renderIcon: (c) => <MessageSquareIcon size={20} color={c} />,
        onNavigate: () => navTo('WhatsAppInbox'),
      },
      {
        id: 'AI_AGENTS',
        label: 'AI Agents',
        badge: '16 AI',
        badgeStyle: 'softRed',
        renderIcon: (c) => <SparklesIcon size={20} color={c} />,
        subItems: [
          {
            key: 'ai_overview',
            label: 'Agent Overview',
            permPath: '/ai-agents',
            onNavigate: () => navTo('AIAgents', { initialTab: 'agents' }),
          },
          {
            key: 'ai_whatsapp',
            label: 'WhatsApp Inbox',
            permPath: '/whatsapp-inbox',
            onNavigate: () => navTo('WhatsAppInbox'),
          },
          {
            key: 'ai_approvals',
            label: 'AI Approvals',
            permPath: '/ai-approvals',
            onNavigate: () => navTo('AIAgents', { initialTab: 'approvals' }),
          },
          {
            key: 'ai_guide',
            label: 'Propira Guide',
            permPath: '/ai-guide',
            onNavigate: () => navTo('AIAgents', { initialTab: 'guide' }),
          },
        ],
      },
      {
        id: 'INFORMATION',
        label: 'Information',
        renderIcon: (c) => <InfoCircleIcon color={c} />,
        subItems: [
          {
            key: 'info_pages',
            label: 'Website Pages',
            permPath: '/website-pages',
            onNavigate: () => navTo('InformationCms', { initialTab: 'pages' }),
          },
          {
            key: 'info_banners',
            label: 'Ad Banners',
            permPath: '/ad-banners',
            onNavigate: () => navTo('InformationCms', { initialTab: 'banners' }),
          },
          {
            key: 'info_feedback',
            label: 'Feedback',
            permPath: '/feedback',
            onNavigate: () => navTo('InformationCms', { initialTab: 'feedback' }),
          },
          {
            key: 'info_testimonials',
            label: 'Testimonials',
            permPath: '/testimonials',
            onNavigate: () => navTo('InformationCms', { initialTab: 'testimonials' }),
          },
          {
            key: 'info_facilities',
            label: 'Property Facilities',
            permPath: '/facilities',
            onNavigate: () => navTo('InformationCms', { initialTab: 'facilities' }),
          },
        ],
      },
      {
        id: 'SETTINGS',
        label: 'Settings',
        renderIcon: (c) => <KeyRoundIcon size={20} color={c} />,
        subItems: [
          {
            key: 'set_system',
            label: 'System Settings',
            permPath: '/settings',
            onNavigate: () => navTo('MastersSettings', { initialTab: 'settings' }),
          },
          {
            key: 'set_masters',
            label: 'Property Masters',
            permPath: '/masters',
            onNavigate: () => navTo('MastersSettings', { initialTab: 'masters' }),
          },
          {
            key: 'set_docs',
            label: 'Documents',
            permPath: '/documents',
            onNavigate: () => navTo('MastersSettings', { initialTab: 'documents' }),
          },
          {
            key: 'set_audit',
            label: 'Security Audit Logs',
            permPath: '/settings',
            onNavigate: () => navTo('MastersSettings', { initialTab: 'audit' }),
          },
        ],
      },
    ];

    return allItems
      .filter((item) => canAccessNavItem(user, item.id))
      .map((item) => {
        if (!item.subItems) return item;
        const allowedSubs = item.subItems.filter((sub) =>
          canAccessSubItem(user, item.id, sub.permPath),
        );
        return { ...item, subItems: allowedSubs };
      })
      .filter((item) => !item.subItems || item.subItems.length > 0);
  }, [user]);

  const handleParentPress = (item: MenuItemConfig) => {
    if (item.subItems && item.subItems.length > 0) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setExpandedId((prev) => (prev === item.id ? null : item.id));
    } else if (item.onNavigate) {
      setActive(item.id, null);
      onItemSelected?.();
      item.onNavigate();
    }
  };

  const handleSubPress = (item: MenuItemConfig, sub: MenuSubItem) => {
    setActive(item.id, sub.key);
    onItemSelected?.();
    sub.onNavigate();
  };

  const renderBadge = (badge: string, styleType: MenuItemConfig['badgeStyle']) => {
    const pillStyle =
      styleType === 'red'
        ? styles.badgeRed
        : styleType === 'blue'
          ? styles.badgeBlue
          : styleType === 'green'
            ? styles.badgeGreen
            : styles.badgeSoftRed;
    const textStyle =
      styleType === 'red'
        ? styles.badgeTextWhite
        : styleType === 'blue'
          ? styles.badgeTextBlue
          : styleType === 'green'
            ? styles.badgeTextGreen
            : styles.badgeTextRed;

    return (
      <View style={[styles.badge, pillStyle]}>
        <Text style={[styles.badgeText, textStyle]}>{badge}</Text>
      </View>
    );
  };

  return (
    <View style={styles.list}>
      {menuItems.map((item) => {
        const hasSubs = Boolean(item.subItems && item.subItems.length > 0);
        const isExpanded = hasSubs && expandedId === item.id;
        const isActive = activeItemId === item.id || isExpanded;
        const iconColor = isActive ? colors.primary : '#475569';

        return (
          <View key={item.id} style={styles.itemGroup}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleParentPress(item)}
              style={[styles.parentRow, isActive && styles.parentRowActive]}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              {isActive ? <View style={styles.activeLeftBar} /> : null}
              <View style={styles.iconWrap}>{item.renderIcon(iconColor)}</View>
              <Text
                style={[styles.parentLabel, isActive && styles.parentLabelActive]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              {item.badge ? renderBadge(item.badge, item.badgeStyle) : null}
              {hasSubs ? (
                <View style={styles.chevronWrap}>
                  {isExpanded ? (
                    <ChevronDownSmall color={colors.primary} />
                  ) : (
                    <ChevronRightIcon size={16} color="#94A3B8" />
                  )}
                </View>
              ) : null}
            </TouchableOpacity>

            {isExpanded && item.subItems ? (
              <View style={styles.subListWrap}>
                <View style={styles.subVerticalLine} />
                <View style={styles.subItemsCol}>
                  {item.subItems.map((sub) => {
                    const isSubActive = activeSubKey === sub.key;
                    return (
                      <TouchableOpacity
                        key={sub.key}
                        activeOpacity={0.7}
                        onPress={() => handleSubPress(item, sub)}
                        style={styles.subRow}
                        accessibilityRole="button"
                        accessibilityLabel={sub.label}
                      >
                        <View
                          style={[
                            styles.radioCircle,
                            isSubActive && styles.radioCircleActive,
                          ]}
                        >
                          {isSubActive ? <View style={styles.radioInnerDot} /> : null}
                        </View>
                        <Text
                          style={[
                            styles.subLabel,
                            isSubActive && styles.subLabelActive,
                          ]}
                          numberOfLines={1}
                        >
                          {sub.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  list: {
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  itemGroup: {
    marginBottom: 4,
  },
  parentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    position: 'relative',
    overflow: 'hidden',
  },
  parentRowActive: {
    backgroundColor: '#FEF2F2',
  },
  activeLeftBar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 4,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  iconWrap: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  parentLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#1E293B',
  },
  parentLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  chevronWrap: {
    marginLeft: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginLeft: 6,
  },
  badgeRed: {
    backgroundColor: colors.primary,
  },
  badgeSoftRed: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  badgeBlue: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  badgeGreen: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeTextWhite: {
    color: '#FFFFFF',
  },
  badgeTextBlue: {
    color: '#2563EB',
  },
  badgeTextGreen: {
    color: '#059669',
  },
  badgeTextRed: {
    color: colors.primary,
  },
  subListWrap: {
    flexDirection: 'row',
    paddingLeft: 18,
    paddingTop: 6,
    paddingBottom: 6,
  },
  subVerticalLine: {
    width: 1.5,
    backgroundColor: '#E2E8F0',
    borderRadius: 1,
    marginRight: 22,
  },
  subItemsCol: {
    flex: 1,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingVertical: 6,
    paddingRight: 8,
  },
  radioCircle: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.6,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  radioCircleActive: {
    borderColor: colors.primary,
  },
  radioInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  subLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
  },
  subLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});

export default AdminMenuList;
