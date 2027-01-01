import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  DashboardTab: undefined;
  LeadsTab: undefined;
  OpportunitiesTab: undefined;
  PropertiesTab: undefined;
  MoreTab: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  Login: { reason?: 'session_expired' | string } | undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  LeadDetail: { leadId: number | string; lead?: any };
  PropertyForm: { propertyId?: number | string; mode?: 'create' | 'edit' } | undefined;
  PropertyVerification: { propertyId?: number | string } | undefined;
  RecycleBin: undefined;
  WebsiteForms: { initialTab?: 'callbacks' | 'problems' | 'inquiries' } | undefined;
  SiteVisits: undefined;
  WhatsAppInbox: { mobile?: string } | undefined;
};
