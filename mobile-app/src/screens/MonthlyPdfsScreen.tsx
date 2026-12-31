import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
  RefreshControl,
} from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { PdfDocSvg } from '../components/Icons';
import { LoadingView, EmptyView, ErrorView } from '../components/DataState';
import { apiClient, resolveMediaUrl } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

/**
 * Mirrors website /current-affairs/monthly-pdfs/page.tsx
 * 100% live data from GET /current-affairs/monthly-pdfs (zero dummy PDFs).
 */
export const MonthlyPdfsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [pdfs, setPdfs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchPdfs = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get(ENDPOINTS.CURRENT_AFFAIRS.MONTHLY_PDFS, {
        params: { limit: 36 },
      });
      setPdfs(Array.isArray(res.data) ? res.data : []);
    } catch {
      setError('Unable to load monthly PDFs from server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPdfs();
  }, [fetchPdfs]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPdfs();
    setRefreshing(false);
  };

  const handleDownload = async (pdf: any) => {
    try {
      await apiClient.post(
        ENDPOINTS.CURRENT_AFFAIRS.MONTHLY_PDF_DOWNLOAD.replace(':id', String(pdf.id))
      );
    } catch {
      // ignore counter error
    }
    const url = resolveMediaUrl(pdf.pdf_url || pdf.file_url);
    if (url) {
      Linking.openURL(url).catch(() => Alert.alert('Error', 'Unable to open PDF link.'));
    } else {
      Alert.alert('Unavailable', 'PDF file link is not attached for this item yet.');
    }
  };

  return (
    <View style={styles.container}>
      <Header title="Monthly Current Affairs PDFs" showBack onBack={() => navigation.goBack()} />

      {loading ? (
        <LoadingView message="Loading monthly PDFs..." />
      ) : error ? (
        <ErrorView message={error} onRetry={fetchPdfs} />
      ) : (
        <FlatList
          data={pdfs}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[theme.colors.primaryLight]}
            />
          }
          ListEmptyComponent={
            <EmptyView
              title="No Monthly PDFs Published Yet"
              subtitle="Monthly current affairs magazine PDFs will appear here as soon as they are uploaded."
              actionLabel="Browse Previous Papers"
              onAction={() => navigation.navigate('PreviousPapers')}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <PdfDocSvg size={38} />
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title || `${item.month} ${item.year} Current Affairs`}
                </Text>
                <Text style={styles.meta}>
                  {item.month} {item.year} • {item.file_size || 'PDF'}
                  {item.pages_count ? ` • ${item.pages_count} Pages` : ''}
                </Text>
              </View>
              <TouchableOpacity style={styles.btn} onPress={() => handleDownload(item)}>
                <Text style={styles.btnText}>Download</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  list: { padding: 14, paddingBottom: 28 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  info: { flex: 1, marginHorizontal: 12 },
  title: { fontSize: 13.5, fontWeight: '800', color: theme.colors.textPrimary, lineHeight: 19 },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 4 },
  btn: {
    borderWidth: 1.4,
    borderColor: theme.colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnText: { fontSize: 12, fontWeight: '700', color: theme.colors.primaryLight },
});

export default MonthlyPdfsScreen;
