import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  StatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuthStore } from '../store/useAuthStore';
import { isSuperAdmin } from '../utils/permissions';
import { RootStackParamList } from '../navigation/types';
import { ScreenHeader, StatusBadge, DARK_BRAND_BG } from '../components/ui';
import { AdminMenuList } from '../components/AdminMenuList';
import { LogOutIcon } from '../components/CrmIcons';
import { colors } from '../theme/colors';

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

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of Propira Admin?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: () => {
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          logout();
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
      <ScreenHeader
        variant="darkBrand"
        overlapBottomPad={24}
        title="Menu"
        subtitle="Propira Admin Modules"
      />

      <View style={styles.bodySheet}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
        {/* Compact User Header */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {user?.name || 'Admin User'}
            </Text>
            <View style={styles.badgeRow}>
              <StatusBadge
                label={formatRoleLabel(user?.role)}
                tone={superAdmin ? 'primary' : 'info'}
                size="sm"
              />
              {user?.employee_id ? (
                <Text style={styles.empId}>ID: {user.employee_id}</Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Unified Propira Accordion Menu (matches slide-over drawer) */}
        <View style={styles.menuCard}>
          <AdminMenuList />
        </View>

        {/* Sign Out */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleSignOut}
          style={styles.signOutBtn}
          accessibilityRole="button"
          accessibilityLabel="Sign Out"
        >
          <LogOutIcon size={18} color={colors.primary} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 28,
    gap: 12,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  profileInfo: {
    flex: 1,
    gap: 4,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  empId: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 14,
    gap: 8,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
});

export default MoreHubScreen;
