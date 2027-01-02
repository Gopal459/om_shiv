import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { NavigationDrawer } from '../components/NavigationDrawer';
import {
  ProfileMenuIcon,
  ChevronRightIcon,
  FileTextIcon,
  PercentIcon,
  ZapIcon,
  ArrowRightIcon,
} from '../components/Icons';
import { useAuthStore } from '../store/useAuthStore';
import { useBookmarksStore } from '../store/useBookmarksStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { formatDisplayPhone } from '../components/Dashboard/dashboardHelpers';

interface ProfileScreenProps {
  navigation: any;
}

interface ProfileMenuSection {
  title: string;
  items: {
    id: string;
    label: string;
    subtitle: string;
    icon: string;
    iconBg: string;
    iconColor: string;
    screen: string;
    badge?: string;
    badgeBg?: string;
    badgeColor?: string;
  }[];
}

/**
 * Modern propira Profile Screen
 * 100% live user profile & progress stats from FastAPI.
 */
export const ProfileScreen: React.FC<ProfileScreenProps> = ({ navigation }) => {
  const { user, isAuthenticated, logout } = useAuthStore();
  const bookmarkCount = useBookmarksStore((s) => s.items.length);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({
    testsAttempted: 0,
    averageScore: '0%',
    studyStreak: '0 Days',
    planBadge: '👑 Premium Student',
    targetExam: '',
  });

  const fetchPerformance = useCallback(async () => {
    if (!isAuthenticated) {
      setStats({
        testsAttempted: 0,
        averageScore: '0%',
        studyStreak: '0 Days',
        planBadge: 'Free Aspirant',
        targetExam: '',
      });
      return;
    }
    try {
      const [perfRes, quizProgRes] = await Promise.allSettled([
        apiClient.get(ENDPOINTS.STUDENT.PERFORMANCE, {
          params: user?.id ? { user_id: user.id } : undefined,
        }),
        apiClient.get(ENDPOINTS.DAILY_QUIZ.USER_PROGRESS, {
          params: user?.id ? { user_id: user.id } : undefined,
        }),
      ]);

      let attempted = 0;
      let avgPct = 0;
      let streak = 0;
      let planBadge = '👑 Premium Student';
      let targetExam = user?.student_class || '';

      if (perfRes.status === 'fulfilled' && perfRes.value.data) {
        const up = perfRes.value.data.user_profile || perfRes.value.data;
        if (typeof up.total_completed_tests === 'number') attempted = up.total_completed_tests;
        if (typeof up.avg_score_pct === 'number') avgPct = Math.round(up.avg_score_pct);
        if (up.plan_badge) planBadge = String(up.plan_badge);
        if (up.target_exam || up.student_class) {
          targetExam = String(up.target_exam || up.student_class);
        }
      }

      if (quizProgRes.status === 'fulfilled' && quizProgRes.value.data) {
        const qp = quizProgRes.value.data;
        if (typeof qp.streak_days === 'number') streak = qp.streak_days;
      }

      setStats({
        testsAttempted: attempted,
        averageScore: `${avgPct}%`,
        studyStreak: `${streak} ${streak === 1 ? 'Day' : 'Days'}`,
        planBadge,
        targetExam,
      });
    } catch {
      // Keep safe defaults on network failure
    }
  }, [isAuthenticated, user?.id, user?.student_class]);

  useEffect(() => {
    fetchPerformance();
  }, [fetchPerformance]);

  useEffect(() => {
    const unsub = navigation?.addListener?.('focus', () => {
      fetchPerformance();
    });
    return unsub;
  }, [navigation, fetchPerformance]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPerformance();
    setRefreshing(false);
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to log out of propira?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => {
          logout();
          const parentNav = navigation.getParent?.();
          if (parentNav?.reset) {
            parentNav.reset({
              index: 0,
              routes: [{ name: 'MainTabs', params: { screen: 'HomeTab' } }],
            });
          } else if (navigation.navigate) {
            navigation.navigate('HomeTab');
          }
        },
      },
    ]);
  };

  const displayName = isAuthenticated ? user?.full_name || 'Student' : 'Guest Aspirant';
  const displaySub = isAuthenticated
    ? user?.email || formatDisplayPhone(user?.phone) || ''
    : 'Sign in to sync your mock tests, scores & ranks';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const menuSections: ProfileMenuSection[] = [
    {
      title: 'LEARNING & ANALYTICS',
      items: [
        {
          id: 'reports',
          label: 'My Performance & Reports',
          subtitle: 'Student dashboard, rank & accuracy',
          icon: 'reports',
          iconBg: '#FEF2F2',
          iconColor: '#D7191F',
          screen: 'Dashboard',
        },
        {
          id: 'detailed',
          label: 'Latest Exam Report',
          subtitle: 'Question-wise solutions & analysis',
          icon: 'reports',
          iconBg: '#EEF2FF',
          iconColor: '#4F46E5',
          screen: 'ExamDetailedReport',
        },
        {
          id: 'bookmarks',
          label: 'Saved Bookmarks',
          subtitle: 'Important questions & current affairs',
          icon: 'bookmarks',
          iconBg: '#FFF1F2',
          iconColor: '#E11D48',
          screen: 'Bookmarks',
          badge: bookmarkCount > 0 ? String(bookmarkCount) : undefined,
          badgeBg: '#FFE4E6',
          badgeColor: '#BE123C',
        },
        {
          id: 'downloads',
          label: 'Previous Year Papers',
          subtitle: 'Official RPSC, RSSB & CET solved PDFs',
          icon: 'downloads',
          iconBg: '#F0F9FF',
          iconColor: '#0284C7',
          screen: 'PreviousPapers',
        },
        {
          id: 'notes',
          label: 'Exam Prep Blogs',
          subtitle: 'Strategy, syllabus & topper tips',
          icon: 'notes',
          iconBg: '#ECFDF5',
          iconColor: '#059669',
          screen: 'Blogs',
        },
      ],
    },
    {
      title: 'ACCOUNT & SUPPORT',
      items: [
        {
          id: 'purchases',
          label: 'Plans & Subscriptions',
          subtitle: 'All-Rajasthan mock test passes',
          icon: 'purchases',
          iconBg: '#FFFBEB',
          iconColor: '#D97706',
          screen: 'Subscription',
          badge: 'PRO',
          badgeBg: '#FFF0EB',
          badgeColor: '#D7191F',
        },
        {
          id: 'settings',
          label: 'Settings',
          subtitle: 'Language, alerts & app preferences',
          icon: 'settings',
          iconBg: '#F1F5F9',
          iconColor: '#475569',
          screen: 'Settings',
        },
        {
          id: 'support',
          label: 'Help & Support',
          subtitle: 'Reach out to propira support',
          icon: 'support',
          iconBg: '#F5F3FF',
          iconColor: '#7C3AED',
          screen: 'ContactSupport',
        },
      ],
    },
  ];

  return (
    <View style={styles.container}>
      <Header title="My Profile" onMenuPress={() => setDrawerOpen(true)} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#D7191F']}
          />
        }
      >
        {/* 1. Modern Deep-Navy Profile Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroOrbTop} pointerEvents="none" />
          <View style={styles.heroOrbBottom} pointerEvents="none" />

          <View style={styles.heroTopRow}>
            <View style={styles.avatarRing}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>{initials || 'JP'}</Text>
              </View>
            </View>

            <View style={styles.userInfo}>
              <Text style={styles.userName} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={styles.userEmail} numberOfLines={1}>
                {displaySub}
              </Text>
              {isAuthenticated && !!stats.targetExam && (
                <Text style={styles.userTarget} numberOfLines={1}>
                  Target: {stats.targetExam}
                </Text>
              )}
            </View>

            {!isAuthenticated ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigation.navigate('Login')}
                style={styles.signInBtn}
              >
                <Text style={styles.signInText}>Sign In</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigation.navigate('EditProfile')}
                style={styles.editBtn}
              >
                <Text style={styles.editText}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          {isAuthenticated && (
            <View style={styles.heroFooterRow}>
              <View style={styles.heroBadges}>
                <View style={styles.premiumPill}>
                  <Text style={styles.premiumPillTxt}>{stats.planBadge}</Text>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigation.navigate('Dashboard')}
                style={styles.dashboardPillBtn}
              >
                <Text style={styles.dashboardPillTxt}>Dashboard</Text>
                <ArrowRightIcon size={13} color="#D7191F" />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* 2. Live Progress Summary Strip (3 Colored KPI Tiles) */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => navigation.navigate('Dashboard')}
          style={styles.progressCard}
        >
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>My Progress</Text>
            <Text style={styles.progressViewAll}>View Analytics →</Text>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statTile}>
              <View style={[styles.statIconWrap, { backgroundColor: '#FEF2F2' }]}>
                <FileTextIcon size={16} color="#D7191F" />
              </View>
              <Text style={styles.statNum}>{stats.testsAttempted}</Text>
              <Text style={styles.statLabel}>Tests Given</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statTile}>
              <View style={[styles.statIconWrap, { backgroundColor: '#ECFDF5' }]}>
                <PercentIcon size={16} color="#10B981" />
              </View>
              <Text style={[styles.statNum, { color: '#059669' }]}>
                {stats.averageScore}
              </Text>
              <Text style={styles.statLabel}>Avg Score</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statTile}>
              <View style={[styles.statIconWrap, { backgroundColor: '#FEF2F2' }]}>
                <ZapIcon size={16} color="#D7191F" />
              </View>
              <Text style={[styles.statNum, { color: '#B51419' }]}>
                {stats.studyStreak}
              </Text>
              <Text style={styles.statLabel}>Study Streak</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* 3. Grouped Menu Sections (Admit Cards removed) */}
        {menuSections.map((section) => (
          <View key={section.title} style={styles.sectionWrap}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.menuCard}>
              {section.items.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.72}
                  onPress={() => navigation.navigate(item.screen)}
                  style={[
                    styles.menuRow,
                    idx === section.items.length - 1 && styles.lastMenuRow,
                  ]}
                >
                  <View style={[styles.menuIconBox, { backgroundColor: item.iconBg }]}>
                    <ProfileMenuIcon
                      name={item.icon}
                      size={18}
                      color={item.iconColor}
                    />
                  </View>

                  <View style={styles.menuTextCol}>
                    <Text style={styles.menuLabel}>{item.label}</Text>
                    <Text style={styles.menuSub} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  </View>

                  {item.badge && (
                    <View
                      style={[
                        styles.menuBadge,
                        { backgroundColor: item.badgeBg || '#FEF2F2' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.menuBadgeTxt,
                          { color: item.badgeColor || '#D7191F' },
                        ]}
                      >
                        {item.badge}
                      </Text>
                    </View>
                  )}

                  <ChevronRightIcon size={16} color="#94A3B8" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}

        {/* 4. Quick Legal & Info Pills */}
        <View style={styles.legalRow}>
          {(
            [
              { page: 'about', label: 'About' },
              { page: 'faqs', label: 'FAQs' },
              { page: 'privacy', label: 'Privacy' },
              { page: 'terms', label: 'Terms' },
            ] as const
          ).map((link) => (
            <TouchableOpacity
              key={link.page}
              activeOpacity={0.75}
              onPress={() => navigation.navigate('StaticInfo', { page: link.page })}
              style={styles.legalChip}
            >
              <Text style={styles.legalChipTxt}>{link.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 5. Log Out Button */}
        {isAuthenticated && (
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={handleLogout}
            style={styles.logoutBtn}
          >
            <Text style={styles.logoutText}>Log Out of propira</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.versionFoot}>propira • Prepare Smart, Get Selected</Text>
      </ScrollView>

      <NavigationDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navigation={navigation}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F8',
  },
  content: {
    padding: 14,
    paddingBottom: 36,
    gap: 14,
  },
  // Hero Card
  heroCard: {
    backgroundColor: '#B51419',
    borderRadius: 20,
    padding: 16,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#B51419',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  heroOrbTop: {
    position: 'absolute',
    right: -28,
    top: -32,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(99, 102, 241, 0.32)',
  },
  heroOrbBottom: {
    position: 'absolute',
    left: -24,
    bottom: -44,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255, 87, 34, 0.18)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 2.5,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginRight: 13,
  },
  avatarCircle: {
    flex: 1,
    borderRadius: 26,
    backgroundColor: '#D7191F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  userInfo: {
    flex: 1,
    paddingRight: 8,
  },
  userName: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'capitalize',
  },
  userEmail: {
    fontSize: 12,
    color: '#FEE2E2',
    marginTop: 2,
  },
  userTarget: {
    fontSize: 11,
    color: '#FCA5A5',
    fontWeight: '600',
    marginTop: 3,
  },
  editBtn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 10,
  },
  editText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  signInBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  signInText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
    gap: 8,
  },
  heroBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  premiumPill: {
    backgroundColor: 'rgba(251, 191, 36, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  premiumPillTxt: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FDE68A',
  },
  dashboardPillBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dashboardPillTxt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  // Progress Card
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  progressTitle: {
    fontSize: 14.5,
    fontWeight: '900',
    color: '#0F172A',
  },
  progressViewAll: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#D7191F',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
  },
  statIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statNum: {
    fontSize: 16.5,
    fontWeight: '900',
    color: '#0F172A',
  },
  statLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 44,
    backgroundColor: '#E2E8F0',
  },
  // Grouped Sections
  sectionWrap: {
    gap: 7,
  },
  sectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.7,
    paddingHorizontal: 4,
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...theme.shadows.card,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  lastMenuRow: {
    borderBottomWidth: 0,
  },
  menuIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  menuTextCol: {
    flex: 1,
  },
  menuLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  menuSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1.5,
  },
  menuBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  menuBadgeTxt: {
    fontSize: 10,
    fontWeight: '900',
  },
  // Legal Pills
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  legalChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 99,
  },
  legalChipTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  // Logout
  logoutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  logoutText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#DC2626',
  },
  versionFoot: {
    textAlign: 'center',
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
    marginTop: 2,
  },
});

export default ProfileScreen;
