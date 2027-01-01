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
  hasPermission,
  isSuperAdmin,
} from '../utils/permissions';
import { RootStackParamList } from '../navigation/types';
import { ScreenHeader, StatusBadge } from '../components/ui';
import { colors } from '../theme/colors';
import { ChevronRightIcon, ShieldCheckIcon } from '../components/Icons';
import {
  InboxIcon,
  MapPinIcon,
  MessageSquareIcon,
  TrashIcon,
  LogOutIcon,
  LayersIcon,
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

const PHASE_2_ROADMAP = [
  {
    key: 'projects',
    title: 'Builder Projects & Project Leads',
    subtitle: 'Manage builder launches, towers & project enquiries',
  },
  {
    key: 'staff',
    title: 'Staff Directory & Permissions',
    subtitle: 'Employee roster, roles & RBAC matrix',
  },
  {
    key: 'franchise',
    title: 'Franchise & Channel Partners',
    subtitle: 'CP portal, outlets & onboarding requests',
  },
  {
    key: 'ai_agents',
    title: 'AI Agents & HITL Approvals',
    subtitle: 'Autonomous workflows & human-in-the-loop review',
  },
];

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

  const allModuleTiles: ModuleTile[] = [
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
  ];
  const moduleTiles = allModuleTiles.filter((tile) => tile.visible);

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

        {/* Phase 1 CRM Modules */}
        <Text style={styles.sectionTitle}>CRM MODULES</Text>
        <View style={styles.listCard}>
          {moduleTiles.length > 0 ? (
            moduleTiles.map((tile, index) => (
              <TouchableOpacity
                key={tile.key}
                activeOpacity={0.75}
                onPress={() => navigation.navigate(tile.route as any)}
                style={[
                  styles.tileRow,
                  index < moduleTiles.length - 1 && styles.tileRowBorder,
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
            ))
          ) : (
            <View style={styles.emptyModules}>
              <Text style={styles.emptyModulesText}>
                No additional modules are enabled for your role.
              </Text>
            </View>
          )}
        </View>

        {/* Phase 2 Upcoming Roadmap */}
        <Text style={styles.sectionTitle}>COMING IN PHASE 2</Text>
        <View style={styles.listCard}>
          {PHASE_2_ROADMAP.map((item, index) => (
            <View
              key={item.key}
              style={[
                styles.roadmapRow,
                index < PHASE_2_ROADMAP.length - 1 && styles.tileRowBorder,
              ]}
            >
              <View style={styles.roadmapIconBox}>
                <LayersIcon size={17} color={colors.textMuted} />
              </View>
              <View style={styles.tileTextCol}>
                <Text style={styles.roadmapTitle}>{item.title}</Text>
                <Text style={styles.tileSubtitle} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <StatusBadge label="Soon" tone="neutral" size="sm" showDot={false} />
            </View>
          ))}
        </View>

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
  roadmapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
    opacity: 0.85,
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
  roadmapIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.background,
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
  roadmapTitle: {
    fontSize: 14,
    fontWeight: '600',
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
