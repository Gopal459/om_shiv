import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuthStore } from '../store/useAuthStore';
import {
  canAccessNavItem,
  canAccessSubItem,
  hasPermission,
  isSuperAdmin,
} from '../utils/permissions';
import { RootStackParamList } from '../navigation/types';
import { ScreenHeader, StatusBadge } from '../components/ui';
import { colors } from '../theme/colors';
import {
  BarChartIcon,
  ChevronRightIcon,
  FileTextIcon,
  ProfileMenuIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
} from '../components/Icons';
import {
  InboxIcon,
  KeyRoundIcon,
  LayersIcon,
  LogOutIcon,
  MapPinIcon,
  MessageSquareIcon,
  PropertiesTabIcon,
  TrashIcon,
  UserOutlineIcon,
} from '../components/CrmIcons';

interface ModuleTile {
  key: string;
  title: string;
  subtitle: string;
  route: keyof RootStackParamList;
  iconBg: string;
  icon: React.ReactNode;
  visible: boolean;
}

interface ModuleSection {
  key: string;
  title: string;
  tiles: ModuleTile[];
}

const formatRoleLabel = (role?: string | null): string => {
  if (!role) return 'Staff';
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

const getInitials = (name?: string | null): string => {
  if (!name || !name.trim()) return 'PR';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const MoreHubScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const superAdmin = isSuperAdmin(user);

  const sections: ModuleSection[] = [
    {
      key: 'crm_modules',
      title: 'CRM MODULES',
      tiles: [
        {
          key: 'website_forms',
          title: 'Website Forms',
          subtitle: 'Callbacks, reported problems & website inquiries',
          route: 'WebsiteForms',
          iconBg: '#FEF2F2',
          icon: <InboxIcon size={20} color={colors.primary} />,
          visible: canAccessNavItem(user, 'WEBSITE_FORMS'),
        },
        {
          key: 'site_visits',
          title: 'Site Visits',
          subtitle: 'Scheduled visits, reminders & field outcomes',
          route: 'SiteVisits',
          iconBg: '#EFF6FF',
          icon: <MapPinIcon size={20} color="#2563EB" />,
          visible:
            superAdmin ||
            canAccessNavItem(user, 'LEADS') ||
            canAccessNavItem(user, 'OPPORTUNITIES'),
        },
        {
          key: 'whatsapp_inbox',
          title: 'WhatsApp Inbox',
          subtitle: 'Team conversations & customer messaging',
          route: 'WhatsAppInbox',
          iconBg: '#F0FDF4',
          icon: <MessageSquareIcon size={20} color={colors.success} />,
          visible: canAccessNavItem(user, 'WHATSAPP_INBOX'),
        },
        {
          key: 'property_verifications',
          title: 'Property Verifications',
          subtitle: '7-step field verification & listing approvals',
          route: 'PropertyVerification',
          iconBg: '#FFFBEB',
          icon: <ShieldCheckIcon size={20} color="#D97706" />,
          visible: superAdmin || hasPermission(user, 'properties', 'verify'),
        },
        {
          key: 'recycle_bin',
          title: 'Recycle Bin',
          subtitle: 'Soft-deleted properties & one-tap restore',
          route: 'RecycleBin',
          iconBg: '#FEF2F2',
          icon: <TrashIcon size={20} color="#B91C1C" />,
          visible: superAdmin || hasPermission(user, 'properties', 'recycle_bin'),
        },
      ],
    },
    {
      key: 'operations_portals',
      title: 'PROJECTS, PARTNERS & AI',
      tiles: [
        {
          key: 'projects',
          title: 'Builder Projects',
          subtitle: 'Launches, towers & project enquiries',
          route: 'Projects',
          iconBg: '#EFF6FF',
          icon: <PropertiesTabIcon size={20} color="#1D4ED8" />,
          visible: canAccessNavItem(user, 'PROJECTS'),
        },
        {
          key: 'project_leads',
          title: 'Project Leads CRM',
          subtitle: 'Builder project leads, follow-ups & transfers',
          route: 'ProjectLeads',
          iconBg: '#EEF2FF',
          icon: <BarChartIcon size={20} color="#4F46E5" />,
          visible: canAccessSubItem(user, 'PROJECTS', '/projects/leads'),
        },
        {
          key: 'franchise',
          title: 'Franchise & Partners',
          subtitle: '4-tier channel partners, outlets & payouts',
          route: 'Franchise',
          iconBg: '#ECFEFF',
          icon: <LayersIcon size={20} color="#0891B2" />,
          visible: canAccessNavItem(user, 'FRANCHISE'),
        },
        {
          key: 'cp_portal',
          title: 'Channel Partner Portal',
          subtitle: 'Registered clients, protection & CP listings',
          route: 'CPPortal',
          iconBg: '#F0FDF4',
          icon: <KeyRoundIcon size={20} color="#15803D" />,
          visible: canAccessNavItem(user, 'CP_PORTAL'),
        },
        {
          key: 'staff',
          title: 'Staff & Access Rules',
          subtitle: 'Employee roster, roles, permissions & routing',
          route: 'Staff',
          iconBg: '#F8FAFC',
          icon: <UsersIcon size={20} color="#0F172A" />,
          visible: canAccessNavItem(user, 'STAFF'),
        },
        {
          key: 'ai_agents',
          title: 'AI Agents & HITL',
          subtitle: 'Agent controls, approvals & Propira Guide',
          route: 'AIAgents',
          iconBg: '#F5F3FF',
          icon: <SparklesIcon size={20} color="#7C3AED" />,
          visible: canAccessNavItem(user, 'AI_AGENTS'),
        },
      ],
    },
    {
      key: 'content_settings',
      title: 'CONTENT, USERS & SETTINGS',
      tiles: [
        {
          key: 'users',
          title: 'Registered Users',
          subtitle: 'Website buyers, owners, agents & activity',
          route: 'Users',
          iconBg: '#EFF6FF',
          icon: <UserOutlineIcon size={20} color="#2563EB" />,
          visible: canAccessNavItem(user, 'USERS'),
        },
        {
          key: 'blogs',
          title: 'Blog & Insights',
          subtitle: 'Articles, AI drafts & comment moderation',
          route: 'Blogs',
          iconBg: '#FFF7ED',
          icon: <FileTextIcon size={20} color="#EA580C" />,
          visible: canAccessNavItem(user, 'BLOG'),
        },
        {
          key: 'information_cms',
          title: 'Information & CMS',
          subtitle: 'Ad banners, feedback, testimonials & facilities',
          route: 'InformationCms',
          iconBg: '#FDF2F8',
          icon: <ProfileMenuIcon name="notes" size={20} color="#DB2777" />,
          visible: canAccessNavItem(user, 'INFORMATION'),
        },
        {
          key: 'masters_settings',
          title: 'Masters, Docs & Settings',
          subtitle: 'Dynamic masters, RAG docs & system settings',
          route: 'MastersSettings',
          iconBg: '#F1F5F9',
          icon: <ProfileMenuIcon name="settings" size={20} color="#334155" />,
          visible: canAccessNavItem(user, 'SETTINGS'),
        },
      ],
    },
  ];

  const visibleSections = sections
    .map((section) => ({
      ...section,
      tiles: section.tiles.filter((tile) => tile.visible),
    }))
    .filter((section) => section.tiles.length > 0);

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of Propira CRM?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: () => {
            navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
            logout();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="More" subtitle="CRM Modules & Account" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* User Profile Header Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {user?.name || 'Propira Staff'}
            </Text>
            <View style={styles.badgeRow}>
              <StatusBadge
                label={formatRoleLabel(user?.role)}
                tone={superAdmin ? 'primary' : 'info'}
                size="sm"
              />
              {user?.employee_id ? (
                <Text style={styles.employeeId}>ID: {user.employee_id}</Text>
              ) : null}
            </View>
            {user?.department || user?.mobile ? (
              <Text style={styles.profileMeta} numberOfLines={1}>
                {[user?.department, user?.mobile].filter(Boolean).join(' • ')}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Permission-Gated CRM & Admin Modules */}
        {visibleSections.length > 0 ? (
          visibleSections.map((section) => (
            <View key={section.key}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <View style={styles.listCard}>
                {section.tiles.map((tile, index) => (
                  <TouchableOpacity
                    key={tile.key}
                    activeOpacity={0.75}
                    onPress={() => navigation.navigate(tile.route as any)}
                    style={[
                      styles.tileRow,
                      index < section.tiles.length - 1 && styles.tileRowBorder,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={tile.title}
                  >
                    <View style={[styles.tileIconBox, { backgroundColor: tile.iconBg }]}>
                      {tile.icon}
                    </View>
                    <View style={styles.tileTextCol}>
                      <Text style={styles.tileTitle}>{tile.title}</Text>
                      <Text style={styles.tileSubtitle} numberOfLines={1}>
                        {tile.subtitle}
                      </Text>
                    </View>
                    <ChevronRightIcon size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))
        ) : (
          <View style={styles.listCard}>
            <View style={styles.emptyModules}>
              <Text style={styles.emptyModulesText}>
                No additional modules are enabled for your role.
              </Text>
            </View>
          </View>
        )}

        {/* Sign Out */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleSignOut}
          style={styles.signOutButton}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          <LogOutIcon size={18} color={colors.primary} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 22,
    gap: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.primary,
  },
  profileInfo: {
    flex: 1,
    gap: 5,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  employeeId: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  profileMeta: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  listCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 22,
    overflow: 'hidden',
  },
  tileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  tileRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  tileIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTextCol: {
    flex: 1,
    gap: 2,
  },
  tileTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tileSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  emptyModules: {
    padding: 18,
    alignItems: 'center',
  },
  emptyModulesText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    minHeight: 50,
    gap: 8,
  },
  signOutText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.primary,
  },
});

export default MoreHubScreen;
