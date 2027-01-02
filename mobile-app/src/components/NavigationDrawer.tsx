import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import { LogoBrand } from './LogoBrand';
import { ProfileMenuIcon, ChevronRightIcon } from './Icons';
import { useAuthStore } from '../store/useAuthStore';

interface NavigationDrawerProps {
  visible: boolean;
  onClose: () => void;
  navigation: any;
}

interface DrawerSection {
  title: string;
  items: {
    id: string;
    label: string;
    icon: string;
    route: string;
    params?: any;
  }[];
}

const DRAWER_SECTIONS: DrawerSection[] = [
  {
    title: 'EXAM PREPARATION',
    items: [
      { id: 'test-series', label: 'Test Series Catalog', icon: 'reports', route: 'TestSeriesCatalog' },
      { id: 'rajasthan-gk', label: 'Rajasthan GK Notes & MCQs', icon: 'notes', route: 'RajasthanGk' },
      { id: 'pyp', label: 'Previous Year Papers', icon: 'downloads', route: 'PreviousPapers' },
      { id: 'monthly-pdfs', label: 'Current Affairs Monthly PDFs', icon: 'notes', route: 'MonthlyPdfs' },
      { id: 'blogs', label: 'Exam Prep Blogs', icon: 'blogs', route: 'Blogs' },
    ],
  },
  {
    title: 'MY ACCOUNT',
    items: [
      { id: 'dashboard', label: 'Performance Dashboard', icon: 'reports', route: 'Dashboard' },
      { id: 'exam-report', label: 'Exam Results & Reports', icon: 'reports', route: 'ExamDetailedReport' },
      { id: 'bookmarks', label: 'Saved Bookmarks', icon: 'bookmarks', route: 'Bookmarks' },
      { id: 'plans', label: 'Premium Plans & Pricing', icon: 'purchases', route: 'Subscription' },
    ],
  },
  {
    title: 'MORE & SUPPORT',
    items: [
      { id: 'testimonials', label: 'Success Stories', icon: 'support', route: 'Testimonials' },
      { id: 'about', label: 'About propira', icon: 'notes', route: 'StaticInfo', params: { page: 'about' } },
      { id: 'faqs', label: 'FAQs', icon: 'faq', route: 'StaticInfo', params: { page: 'faqs' } },
      { id: 'contact', label: 'Contact & Help Support', icon: 'support', route: 'ContactSupport' },
      { id: 'privacy', label: 'Privacy Policy', icon: 'privacy', route: 'StaticInfo', params: { page: 'privacy' } },
      { id: 'terms', label: 'Terms & Conditions', icon: 'privacy', route: 'StaticInfo', params: { page: 'terms' } },
    ],
  },
];

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  visible,
  onClose,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();

  const handleNavigate = (route: string, params?: any) => {
    onClose();
    navigation.navigate(route, params);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.drawer, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
          {/* Top Brand Header */}
          <View style={styles.drawerHeader}>
            <LogoBrand size="sm" logoWidth={145} logoHeight={38} />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* User Banner */}
          <TouchableOpacity
            style={styles.userStrip}
            activeOpacity={0.85}
            onPress={() => handleNavigate(isAuthenticated ? 'ProfileTab' : 'Login')}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(user?.full_name || 'G').slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.userName} numberOfLines={1}>
                {isAuthenticated ? user?.full_name || 'Student' : 'Welcome, Aspirant'}
              </Text>
              <Text style={styles.userSub} numberOfLines={1}>
                {isAuthenticated ? user?.email || user?.phone : 'Tap to Sign In / Register →'}
              </Text>
            </View>
          </TouchableOpacity>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            {DRAWER_SECTIONS.map((sec) => (
              <View key={sec.title} style={styles.section}>
                <Text style={styles.sectionTitle}>{sec.title}</Text>
                {sec.items.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.row}
                    activeOpacity={0.7}
                    onPress={() => handleNavigate(item.route, item.params)}
                  >
                    <View style={styles.rowLeft}>
                      <ProfileMenuIcon name={item.icon} size={18} color="#334155" />
                      <Text style={styles.rowLabel}>{item.label}</Text>
                    </View>
                    <ChevronRightIcon size={16} color="#94A3B8" />
                  </TouchableOpacity>
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
        <Pressable style={styles.scrim} onPress={onClose} />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  drawer: {
    width: '82%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    height: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 16,
  },
  scrim: {
    flex: 1,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  userStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    margin: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  userSub: {
    fontSize: 11,
    color: theme.colors.primaryLight,
    fontWeight: '600',
    marginTop: 2,
  },
  scroll: {
    paddingHorizontal: 14,
    paddingBottom: 24,
  },
  section: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 6,
    marginLeft: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
});

export default NavigationDrawer;

