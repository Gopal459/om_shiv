import React, { useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { MathRenderer } from '../components/MathRenderer';
import { useBookmarksStore } from '../store/useBookmarksStore';

export const BookmarksScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { items, hydrate, removeBookmark } = useBookmarksStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <View style={styles.container}>
      <Header title="Saved Bookmarks" showBack onBack={() => navigation.goBack()} />

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No Bookmarks Saved</Text>
          <Text style={styles.emptySubtitle}>
            Questions, Current Affairs articles, and Blogs you save will appear here offline.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                if (item.type === 'current_affairs' && item.payload) {
                  navigation.navigate('CurrentAffairsDetail', { article: item.payload });
                } else if (item.type === 'blog' && item.payload) {
                  navigation.navigate('BlogDetail', { blog: item.payload });
                }
              }}
              style={styles.card}
            >
              <View style={styles.cardTop}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.category}</Text>
                </View>
                <TouchableOpacity onPress={() => removeBookmark(item.id)}>
                  <Text style={styles.removeText}>Remove</Text>
                </TouchableOpacity>
              </View>

              <MathRenderer content={item.title} style={styles.prompt} />

              {item.correctAnswer ? (
                <View style={styles.answerRow}>
                  <Text style={styles.ansLabel}>Correct: </Text>
                  <Text style={styles.ansVal}>{item.correctAnswer}</Text>
                </View>
              ) : item.subtitle ? (
                <Text style={styles.subText}>{item.subtitle}</Text>
              ) : null}
            </TouchableOpacity>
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
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...theme.shadows.card,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.primaryLight,
  },
  removeText: {
    fontSize: 11.5,
    color: theme.colors.warning,
    fontWeight: '700',
  },
  prompt: {
    marginBottom: 10,
  },
  answerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    padding: 8,
    borderRadius: 6,
  },
  ansLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  ansVal: {
    fontSize: 12,
    fontWeight: '800',
    color: '#15803D',
  },
  subText: {
    fontSize: 11.5,
    color: theme.colors.textSecondary,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
});

export default BookmarksScreen;
