import React from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { PlaceholderScreen } from './PlaceholderScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Blogs'>;

export const BlogsScreen: React.FC<Props> = ({ navigation }) => (
  <PlaceholderScreen
    title="Blog & Insights"
    subtitle="Articles, market insights & comments"
    description="Create, edit, publish, and moderate Propira blog articles and insights."
    showBack
    navigation={navigation}
  />
);

export default BlogsScreen;
