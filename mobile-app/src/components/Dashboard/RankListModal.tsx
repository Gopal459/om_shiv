import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import { LazyImage } from '../LazyImage';
import { TrophyIcon, SearchIcon } from '../Icons';
import {
  AttemptedExamCard,
  ExamLeaderboardItem,
  LeaderboardFilterTab,
  filterLeaderboardItems,
  getTopThreePodium,
  parseNumericRank,
  formatScoreNumber,
} from './dashboardHelpers';

interface RankListModalProps {
  visible: boolean;
  onClose: () => void;
  selectedExam: AttemptedExamCard | null;
  initialLeaderboard?: ExamLeaderboardItem[];
  userName: string;
  userAvatar?: string | null;
  bestRank?: string | number | null;
}

export const RankListModal: React.FC<RankListModalProps> = ({
  visible,
  onClose,
  selectedExam,
  initialLeaderboard = [],
  userName,
  userAvatar,
  bestRank,
}) => {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<ExamLeaderboardItem[]>(initialLeaderboard);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<LeaderboardFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!visible) return;
    setFilterTab('all');
    setSearchQuery('');

    let active = true;
    const loadLeaderboard = async () => {
      setLoading(true);
      try {
        const res = await apiClient.get(ENDPOINTS.STUDENT.EXAM_LEADERBOARD, {
          params: {
            ...(selectedExam?.attempt_id ? { attempt_id: selectedExam.attempt_id } : {}),
            ...(selectedExam?.exam_id ? { exam_id: selectedExam.exam_id } : {}),
          },
        });
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setItems(list.length > 0 ? list : initialLeaderboard);
      } catch {
        if (active) setItems(initialLeaderboard);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadLeaderboard();
    return () => {
      active = false;
    };
  }, [visible, selectedExam?.attempt_id, selectedExam?.exam_id, initialLeaderboard]);

  const userRankStr = selectedExam?.rank || String(bestRank || '1').replace(/^#+/, '');
  const numericUserRank = parseNumericRank(userRankStr);
  const totalStudents = selectedExam?.total_students || String(Math.max(items.length, 1));
  const totalMarks = selectedExam?.total_marks ?? items[0]?.total_marks ?? 100;

  const podium = useMemo(() => getTopThreePodium(items), [items]);
  const filtered = useMemo(
    () => filterLeaderboardItems(items, filterTab, searchQuery, numericUserRank),
    [items, filterTab, searchQuery, numericUserRank],
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              marginTop: insets.top + 18,
              paddingBottom: Math.max(insets.bottom + 12, 16),
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <View style={styles.headerBadges}>
                <View style={styles.liveTag}>
                  <TrophyIcon size={11} color="#0F172A" />
                  <Text style={styles.liveTagTxt}>LIVE ALL RAJASTHAN LEADERBOARD</Text>
                </View>
                <View style={styles.candTag}>
                  <Text style={styles.candTagTxt}>{totalStudents} Candidates</Text>
                </View>
              </View>
              <Text style={styles.headerTitle} numberOfLines={2}>
                {selectedExam?.exam_title || 'Rajasthan Exam Leaderboard'}
              </Text>
              <Text style={styles.headerSub}>
                राज्य स्तरीय मेरिट सूची एवं प्राप्तांक विश्लेषण
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnTxt}>✕</Text>
            </TouchableOpacity>
          </View>

          {loading && items.length === 0 ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#D7191F" />
              <Text style={styles.loadingTxt}>Loading live rank list...</Text>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Current User Live Standing Banner */}
              <View style={styles.meBanner}>
                <View style={styles.meLeft}>
                  <LazyImage
                    source={userAvatar || '/images/student-rahul.png'}
                    fallbackSource="/images/student-rahul.png"
                    style={styles.meAvatar}
                  />
                  <View style={{ flex: 1 }}>
                    <View style={styles.meNameRow}>
                      <Text style={styles.meName} numberOfLines={1}>
                        {userName}
                      </Text>
                      <View style={styles.meYouPill}>
                        <Text style={styles.meYouTxt}>YOU</Text>
                      </View>
                    </View>
                    <Text style={styles.meStats}>
                      Score: {formatScoreNumber(selectedExam?.score)}/{formatScoreNumber(totalMarks)} • Acc:{' '}
                      {selectedExam?.accuracy ?? 0}% • {selectedExam?.time_taken_str || '0s'}
                    </Text>
                  </View>
                </View>

                <View style={styles.meRankCol}>
                  <Text style={styles.meRankLbl}>YOUR RANK</Text>
                  <Text style={styles.meRankVal}>#{userRankStr}</Text>
                  <Text style={styles.meRankOutOf}>of {totalStudents}</Text>
                </View>
              </View>

              {/* Top 3 Podium */}
              {(podium.rank1 || podium.rank2 || podium.rank3) && (
                <View style={styles.podiumRow}>
                  {/* Rank 2 */}
                  {podium.rank2 && (
                    <View style={styles.podiumCard}>
                      <Text style={styles.podiumMedal}>🥈</Text>
                      <Text style={styles.podiumRankLbl}>RANK #2</Text>
                      <Text style={styles.podiumName} numberOfLines={1}>
                        {podium.rank2.name}
                      </Text>
                      <Text style={styles.podiumCity} numberOfLines={1}>
                        {podium.rank2.city || 'Rajasthan'}
                      </Text>
                      <Text style={styles.podiumScore}>
                        {formatScoreNumber(podium.rank2.score)}/{formatScoreNumber(podium.rank2.total_marks || totalMarks)}
                      </Text>
                      <Text style={styles.podiumAcc}>{podium.rank2.accuracy}% Acc</Text>
                    </View>
                  )}

                  {/* Rank 1 */}
                  {podium.rank1 && (
                    <View style={[styles.podiumCard, styles.podiumGold]}>
                      <Text style={styles.podiumMedal}>🥇</Text>
                      <Text style={[styles.podiumRankLbl, { color: '#B45309' }]}>
                        TOPPER #1
                      </Text>
                      <Text style={styles.podiumName} numberOfLines={1}>
                        {podium.rank1.name}
                      </Text>
                      <Text style={[styles.podiumCity, { color: '#B45309' }]} numberOfLines={1}>
                        {podium.rank1.city || 'Rajasthan'}
                      </Text>
                      <Text style={styles.podiumScore}>
                        {formatScoreNumber(podium.rank1.score)}/{formatScoreNumber(podium.rank1.total_marks || totalMarks)}
                      </Text>
                      <Text style={styles.podiumAcc}>
                        {podium.rank1.accuracy}% • {podium.rank1.time_taken_str}
                      </Text>
                    </View>
                  )}

                  {/* Rank 3 */}
                  {podium.rank3 && (
                    <View style={styles.podiumCard}>
                      <Text style={styles.podiumMedal}>🥉</Text>
                      <Text style={[styles.podiumRankLbl, { color: '#B45309' }]}>
                        RANK #3
                      </Text>
                      <Text style={styles.podiumName} numberOfLines={1}>
                        {podium.rank3.name}
                      </Text>
                      <Text style={styles.podiumCity} numberOfLines={1}>
                        {podium.rank3.city || 'Rajasthan'}
                      </Text>
                      <Text style={styles.podiumScore}>
                        {formatScoreNumber(podium.rank3.score)}/{formatScoreNumber(podium.rank3.total_marks || totalMarks)}
                      </Text>
                      <Text style={styles.podiumAcc}>{podium.rank3.accuracy}% Acc</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Filter Tabs */}
              <View style={styles.tabTrack}>
                {(
                  [
                    { key: 'all', label: 'All Candidates' },
                    { key: 'top10', label: 'Top 10' },
                    { key: 'around_me', label: 'Around Me' },
                  ] as const
                ).map((t) => (
                  <TouchableOpacity
                    key={t.key}
                    onPress={() => setFilterTab(t.key)}
                    style={[styles.tabPill, filterTab === t.key && styles.tabPillActive]}
                  >
                    <Text
                      style={[
                        styles.tabPillTxt,
                        filterTab === t.key && styles.tabPillTxtActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Search Input */}
              <View style={styles.searchWrap}>
                <SearchIcon size={15} color="#94A3B8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search candidate or city..."
                  placeholderTextColor="#94A3B8"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {!!searchQuery && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Text style={styles.clearSearch}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Ranked Candidate List */}
              <View style={styles.listBox}>
                {filtered.length === 0 ? (
                  <Text style={styles.emptyTxt}>
                    No candidates found matching "{searchQuery}"
                  </Text>
                ) : (
                  filtered.map((row, idx) => (
                    <View
                      key={`${row.rank}-${row.name}-${idx}`}
                      style={[styles.row, row.is_current_user && styles.rowMe]}
                    >
                      <View style={styles.rowRankWrap}>
                        <Text
                          style={[
                            styles.rowRankTxt,
                            row.is_current_user && { color: '#D7191F' },
                          ]}
                        >
                          {row.rank === 1
                            ? '🥇'
                            : row.rank === 2
                            ? '🥈'
                            : row.rank === 3
                            ? '🥉'
                            : `#${row.rank}`}
                        </Text>
                      </View>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <View style={styles.rowNameLine}>
                          <Text
                            style={[
                              styles.rowName,
                              row.is_current_user && { color: '#B51419' },
                            ]}
                            numberOfLines={1}
                          >
                            {row.name}
                          </Text>
                          {row.is_current_user && (
                            <View style={styles.youTag}>
                              <Text style={styles.youTagTxt}>YOU</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.rowSub}>
                          {row.city || 'Rajasthan'} • {row.time_taken_str}
                        </Text>
                      </View>
                      <View style={styles.rowRight}>
                        <Text style={styles.rowScore}>
                          {formatScoreNumber(row.score)}/{formatScoreNumber(row.total_marks || totalMarks)}
                        </Text>
                        <Text style={styles.rowAcc}>{row.accuracy}% Acc</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          )}

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerInfo}>
              Highest: <Text style={styles.footerStrong}>{formatScoreNumber(podium.rank1?.score)}</Text> •
              Your Rank: <Text style={[styles.footerStrong, { color: '#D7191F' }]}>#{userRankStr}</Text>
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.footerCloseBtn}>
              <Text style={styles.footerCloseTxt}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  headerBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FBBF24',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  liveTagTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 0.3,
  },
  candTag: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  candTagTxt: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 22,
  },
  headerSub: {
    fontSize: 11,
    color: '#FECACA',
    marginTop: 3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnTxt: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingTxt: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  body: {
    padding: 15,
    gap: 14,
  },
  meBanner: {
    backgroundColor: '#B51419',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  meLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  meAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#FCD34D',
  },
  meNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  meName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  meYouPill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  meYouTxt: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  meStats: {
    fontSize: 11,
    color: '#FEE2E2',
    marginTop: 3,
  },
  meRankCol: {
    alignItems: 'flex-end',
    paddingLeft: 10,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.2)',
  },
  meRankLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#FECACA',
  },
  meRankVal: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FCD34D',
    lineHeight: 26,
  },
  meRankOutOf: {
    fontSize: 9.5,
    color: '#FEE2E2',
  },
  podiumRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch',
  },
  podiumCard: {
    flex: 1,
    backgroundColor: '#F7F7F8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    alignItems: 'center',
  },
  podiumGold: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderWidth: 1.5,
  },
  podiumMedal: {
    fontSize: 20,
    marginBottom: 3,
  },
  podiumRankLbl: {
    fontSize: 9,
    fontWeight: '900',
    color: '#64748B',
    letterSpacing: 0.3,
  },
  podiumName: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 3,
  },
  podiumCity: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginTop: 1,
  },
  podiumScore: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 6,
  },
  podiumAcc: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#059669',
    marginTop: 2,
  },
  tabTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    padding: 3,
    borderRadius: 12,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: '#D7191F',
  },
  tabPillTxt: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  tabPillTxtActive: {
    color: '#FFFFFF',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
    paddingVertical: 0,
  },
  clearSearch: {
    fontSize: 13,
    color: '#94A3B8',
    paddingHorizontal: 4,
  },
  listBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  emptyTxt: {
    textAlign: 'center',
    paddingVertical: 24,
    fontSize: 12.5,
    color: '#94A3B8',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  rowMe: {
    backgroundColor: '#FEF2F2',
    borderLeftWidth: 4,
    borderLeftColor: '#D7191F',
  },
  rowRankWrap: {
    width: 38,
    alignItems: 'center',
  },
  rowRankTxt: {
    fontSize: 13,
    fontWeight: '900',
    color: '#475569',
  },
  rowNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
  },
  youTag: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  youTagTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  rowSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
  },
  rowScore: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  rowAcc: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#059669',
    marginTop: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#F7F7F8',
  },
  footerInfo: {
    fontSize: 11.5,
    color: '#64748B',
  },
  footerStrong: {
    fontWeight: '800',
    color: '#0F172A',
  },
  footerCloseBtn: {
    backgroundColor: '#D7191F',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  footerCloseTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});

