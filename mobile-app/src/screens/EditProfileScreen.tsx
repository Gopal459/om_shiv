import React, { useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, Alert } from 'react-native';
import { theme } from '../theme';
import { Header } from '../components/Header';
import { Button } from '../components/Button';
import { useAuthStore } from '../store/useAuthStore';
import { apiClient } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

export const EditProfileScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user, updateUser } = useAuthStore();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [city, setCity] = useState(user?.city || 'Jaipur');
  const [state, setState] = useState(user?.state || 'Rajasthan');
  const [targetExam, setTargetExam] = useState(user?.student_class || 'RPSC');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert('Required', 'Full name cannot be empty.');
      return;
    }
    setSaving(true);
    const payload = {
      full_name: fullName.trim(),
      phone: phone.replace(/\D/g, ''),
      city: city.trim(),
      state: state.trim(),
      student_class: targetExam.trim(),
    };
    try {
      const res = await apiClient.patch(ENDPOINTS.AUTH.UPDATE_ME, payload);
      updateUser(res.data || payload);
      Alert.alert('Profile Updated', 'Your profile details have been saved.');
      navigation.goBack();
    } catch {
      updateUser(payload);
      Alert.alert('Saved Locally', 'Your changes have been saved on this device.');
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <Header title="Edit Profile" showBack onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.field}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput style={styles.input} value={fullName} onChangeText={setFullName} />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Mobile Number</Text>
            <TextInput
              style={styles.input}
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Target Exam</Text>
            <TextInput style={styles.input} value={targetExam} onChangeText={setTargetExam} />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>City</Text>
            <TextInput style={styles.input} value={city} onChangeText={setCity} />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>State</Text>
            <TextInput style={styles.input} value={state} onChangeText={setState} />
          </View>
          <Button title="Save Changes" onPress={handleSave} loading={saving} variant="primary" />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  field: {
    marginBottom: 14,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 5,
  },
  input: {
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.textPrimary,
  },
});

export default EditProfileScreen;

