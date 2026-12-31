import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Linking, Alert } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { apiClient, getBaseUrl } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';
import { useAuthStore } from '../store/useAuthStore';

export const AdmitCardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { isAuthenticated } = useAuthStore();
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    apiClient
      .get(ENDPOINTS.EXAMS.ADMIT_CARDS)
      .then((res) => {
        if (Array.isArray(res.data)) setCards(res.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isAuthenticated]);

  const handleDownload = (card: any) => {
    const url = `${getBaseUrl()}${ENDPOINTS.EXAMS.ADMIT_CARD_DOWNLOAD.replace(':id', String(card.id))}`;
    Linking.openURL(url).catch(() => Alert.alert('Error', 'Unable to open admit card download link.'));
  };

  return (
    <View style={styles.container}>
      <Header title="Admit Cards" showBack onBack={() => navigation.goBack()} />

      {!isAuthenticated ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Sign In Required</Text>
          <Text style={styles.emptySub}>Log in to view and download your official exam admit cards.</Text>
          <TouchableOpacity style={styles.signBtn} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.signBtnText}>Sign In Now</Text>
          </TouchableOpacity>
        </View>
      ) : cards.length === 0 && !loading ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No Admit Cards Issued Yet</Text>
          <Text style={styles.emptySub}>
            When you register for a scheduled live scholarship or Olympiad exam, your admit card will appear here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={cards}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.title}>{item.exam_title || 'Examination Admit Card'}</Text>
              <Text style={styles.meta}>Roll No: {item.roll_number || 'Pending'}</Text>
              {item.exam_date ? <Text style={styles.meta}>Exam Date: {item.exam_date}</Text> : null}
              <TouchableOpacity style={styles.dlBtn} onPress={() => handleDownload(item)}>
                <Text style={styles.dlBtnText}>Download Admit Card PDF</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  list: {
    padding: 16,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  signBtn: {
    marginTop: 18,
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
  },
  signBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  meta: {
    fontSize: 12.5,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  dlBtn: {
    marginTop: 12,
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  dlBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});

export default AdmitCardScreen;

