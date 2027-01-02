import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  DashboardTab: undefined;
  LeadsTab: undefined;
  OpportunitiesTab: { opportunityId?: number | string } | undefined;
  PropertiesTab: undefined;
  MoreTab: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  Login: { reason?: 'session_expired' | string } | undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Notifications: undefined;
  LeadDetail: { leadId: number | string; lead?: any };
  PropertyForm: { propertyId?: number | string; mode?: 'create' | 'edit' } | undefined;
  PropertyVerification: { propertyId?: number | string } | undefined;
  RecycleBin: undefined;
  WebsiteForms: { initialTab?: 'callbacks' | 'problems' | 'inquiries' } | undefined;
  SiteVisits: undefined;
  WhatsAppInbox: { mobile?: string } | undefined;
  Projects: { initialTab?: 'projects' | 'enquiries' } | undefined;
  ProjectLeads: undefined;
  Franchise: undefined;
  CPPortal: undefined;
  Staff: { initialTab?: 'roster' | 'roles' | 'permissions' | 'rules' } | undefined;
  AIAgents: { initialTab?: 'agents' | 'approvals' | 'guide' } | undefined;
  Users: { initialRole?: string } | undefined;
  Blogs: undefined;
  InformationCms:
    | { initialTab?: 'banners' | 'feedback' | 'testimonials' | 'facilities' | 'pages' }
    | undefined;
  MastersSettings:
    | { initialTab?: 'masters' | 'documents' | 'settings' | 'audit' }
    | undefined;
};
