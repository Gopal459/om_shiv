import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { theme } from '../../theme';
import { PdfDocSvg } from '../Icons';
import { PaperItem, formatPaperMeta, DownloadManager } from '../../services/DownloadManager';

interface PaperDownloadCardProps {
  paper: PaperItem;
}

export const PaperDownloadCard: React.FC<PaperDownloadCardProps> = ({ paper }) => {
  const [downloading, setDownloading] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);

  const handleDownload = async (useSolution = false) => {
    setDownloading(true);
    try {
      await DownloadManager.downloadPaper(paper, undefined, useSolution);
      setIsDownloaded(true);
      if (!paper.pdf_url && !paper.solution_pdf_url) {
        Alert.alert('Download Ready', `${paper.title} queued for offline viewing.`);
      }
    } catch {
      Alert.alert('Error', 'Failed to open paper PDF. Please check your connection.');
    } finally {
      setDownloading(false);
    }
  };

  const metaStr = formatPaperMeta(paper.questions_count || 200, paper.file_size_mb, paper.pdf_size);

  return (
    <View style={styles.card}>
      {/* Crisp Red Folded PDF Icon matching Screen 7 */}
      <View style={styles.pdfWrap}>
        <PdfDocSvg size={38} />
      </View>

      {/* Title & Metadata */}
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {paper.title}
        </Text>
        {paper.subject ? (
          <Text style={styles.subTitle} numberOfLines={1}>
            {paper.subject}
          </Text>
        ) : null}
        <Text style={styles.meta}>{metaStr}</Text>
      </View>

      {/* Outlined Blue Download Button matching Screen 7 */}
      <View style={styles.actionsCol}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleDownload(false)}
          disabled={downloading}
          style={[styles.downloadBtn, isDownloaded && styles.downloadedBtn]}
        >
          {downloading ? (
            <ActivityIndicator size="small" color={theme.colors.primaryLight} />
          ) : (
            <Text style={[styles.downloadText, isDownloaded && styles.downloadedText]}>
              {isDownloaded ? 'Open PDF' : 'Download'}
            </Text>
          )}
        </TouchableOpacity>
        {paper.solution_pdf_url ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleDownload(true)}
            style={styles.solBtn}
          >
            <Text style={styles.solText}>Solution</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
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
  pdfWrap: {
    marginRight: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    marginRight: 10,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    lineHeight: 18,
  },
  subTitle: {
    fontSize: 11.5,
    color: '#475569',
    marginTop: 2,
    fontWeight: '500',
  },
  meta: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  actionsCol: {
    alignItems: 'flex-end',
    gap: 5,
  },
  downloadBtn: {
    borderWidth: 1.4,
    borderColor: theme.colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    minWidth: 86,
    alignItems: 'center',
  },
  downloadedBtn: {
    borderColor: '#16A34A',
    backgroundColor: '#F0FDF4',
  },
  downloadText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primaryLight,
  },
  downloadedText: {
    color: '#16A34A',
  },
  solBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#ECFDF5',
  },
  solText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#15803D',
  },
});

export default PaperDownloadCard;
