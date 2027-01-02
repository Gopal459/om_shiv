import React from 'react';
import { View, Text, Modal, StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { Button } from '../Button';
import { calculatePaletteStats } from '../QuestionPalette';
import { QuestionStatus } from '../../types/exam';

interface SubmitModalProps {
  visible: boolean;
  statusMap: Record<string, QuestionStatus>;
  onConfirm: () => void;
  onCancel: () => void;
  isSubmitting?: boolean;
}

export const SubmitModal: React.FC<SubmitModalProps> = ({
  visible,
  statusMap,
  onConfirm,
  onCancel,
  isSubmitting = false,
}) => {
  const stats = calculatePaletteStats(statusMap);

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          <Text style={styles.title}>Submit Examination?</Text>
          <Text style={styles.subtitle}>
            Are you sure you want to finish this test session? Your responses will be evaluated instantly.
          </Text>

          {/* Stats Breakdown */}
          <View style={styles.statsBox}>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Total Questions:</Text>
              <Text style={styles.statVal}>{stats.total}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: theme.colors.success }]}>Answered:</Text>
              <Text style={[styles.statVal, { color: theme.colors.success }]}>{stats.answered}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: theme.colors.warning }]}>Unanswered:</Text>
              <Text style={[styles.statVal, { color: theme.colors.warning }]}>{stats.not_answered + stats.not_visited}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: theme.colors.review }]}>Marked for Review:</Text>
              <Text style={[styles.statVal, { color: theme.colors.review }]}>{stats.marked}</Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.btnRow}>
            <Button
              title="Resume Test"
              onPress={onCancel}
              variant="outline"
              disabled={isSubmitting}
              style={styles.actionBtn}
            />
            <Button
              title="Yes, Submit"
              onPress={onConfirm}
              variant="primary"
              loading={isSubmitting}
              style={styles.actionBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: theme.borderRadius.xl,
    padding: 24,
    ...theme.shadows.modal,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 18,
  },
  statsBox: {
    backgroundColor: '#F7F7F8',
    borderRadius: theme.borderRadius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    gap: 8,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  statVal: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.textPrimary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionBtn: {
    flex: 1,
  },
});

export default SubmitModal;

