export type CurrentAffairsCategory = 'latest' | 'rajasthan' | 'national' | 'international';

export interface CurrentAffairsArticle {
  id: number | string;
  title: string;
  title_hi?: string;
  category: CurrentAffairsCategory | string;
  published_date: string;
  thumbnail_url?: string;
  content: string;
  content_hi?: string;
  key_points?: string[];
  tags?: string[];
}

