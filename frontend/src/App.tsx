import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { canAccessRoute } from './utils/permissions';
import { clearCrmSession, onSessionExpired } from './utils/authFetch';
import Login from './pages/Login';
import AdminLayout, { AdminTab } from './layouts/AdminLayout';
import AdminDashboard from './pages/AdminDashboard';
import StaffManager from './pages/StaffManager';
import MyWork from './pages/MyWork';
import LeadDetail from './pages/LeadDetail';
import PropertyVerification from './pages/PropertyVerification';
import RecycleBinView from './pages/RecycleBinView';
import DynamicMastersEditor from './pages/DynamicMastersEditor';
import SettingsEditor from './pages/SettingsEditor';
import ModuleHub from './pages/ModuleHub';
import PropertyHub from './pages/PropertyHub';
import PropertyForm from './pages/PropertyForm';
import BlogManager from './pages/BlogManager';
import AIAgentHub from './pages/AIAgentHub';
import AIApprovalsQueue from './pages/AIApprovalsQueue';
import WhatsAppInbox from './pages/WhatsAppInbox';
import FranchiseHub from './pages/FranchiseHub';
import WebsiteFormsHub from './pages/WebsiteFormsHub';
import OpportunitiesHub from './pages/OpportunitiesHub';
import FeedbackList from './pages/FeedbackList';
import ProjectsHub from './pages/ProjectsHub';
import ProjectForm from './pages/ProjectForm';
import ProjectLeadsCRM from './pages/ProjectLeadsCRM';
import TestimonialsManager from './pages/TestimonialsManager';
import FacilitiesManager from './pages/FacilitiesManager';
import AdBannersManager from './pages/AdBannersManager';
import WebsitePagesManager from './pages/WebsitePagesManager';
import SiteVisitsPage from './pages/SiteVisitsPage';
import DocumentsManager from './pages/DocumentsManager';
import PropiraGuideManager from './pages/PropiraGuideManager';
import RegisteredUsersHub from './pages/RegisteredUsersHub';
import CPSelfService from './pages/CPSelfService';
import { ThemeProvider } from './context/ThemeContext';

const LeadDetailPage: React.FC = () => {
  const { leadId } = useParams<{ leadId: string }>();
  const navigate = useNavigate();
  if (!leadId) {
    return <Navigate to="/leads" replace />;
  }
  return <LeadDetail leadId={leadId} onBack={() => navigate('/leads')} />;
};

const PropertyCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromLead = searchParams.get('fromLead');
  const targetBack = fromLead ? `/leads/${encodeURIComponent(fromLead)}` : '/properties';
  return (
    <PropertyForm
      fromLeadId={fromLead}
      onBack={() => navigate(targetBack)}
      onSuccess={() => navigate(targetBack)}
    />
  );
};

const PropertyEditPage: React.FC = () => {
  const { propertyId } = useParams<{ propertyId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const parsedId = Number(propertyId);
  if (!propertyId || Number.isNaN(parsedId) || parsedId <= 0) {
    return <Navigate to="/properties" replace />;
  }
  const targetBack = (location.state as { from?: string } | null)?.from || '/properties';
  return (
    <PropertyForm
      propertyId={parsedId}
      onBack={() => navigate(targetBack)}
      onSuccess={() => navigate(targetBack)}
    />
  );
};

const AppContent: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('access_token'));
  const [user, setUser] = useState<any>(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    return onSessionExpired(() => {
      setToken(null);
      setUser(null);
      if (!location.pathname.startsWith('/login')) {
        navigate('/login?reason=session_expired', { replace: true });
      }
    });
  }, [navigate, location.pathname]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch('/v1/auth/admin/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          if (!cancelled) {
            clearCrmSession();
            setToken(null);
            setUser(null);
            navigate('/login?reason=session_expired', { replace: true });
          }
          return;
        }
        if (!res.ok) return;
        const freshUser = await res.json();
        if (!cancelled && freshUser) {
          setUser(freshUser);
          localStorage.setItem('user', JSON.stringify(freshUser));
        }
      })
      .catch(() => {
        // Ignore transient network errors; keep cached user
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const getHomePath = (u: any) => {
    const role = (u?.role || '').toUpperCase();
    if (role === 'FRANCHISEE_AGENT') return '/cp-portal';
    if (role === 'VERIFICATION_OFFICER') return '/verifications';
    return '/dashboard';
  };

  const handleLoginSuccess = (userData: any, userToken: string) => {
    setUser(userData);
    setToken(userToken);
    const origin = (location.state as any)?.from?.pathname || getHomePath(userData);
    navigate(origin, { replace: true });
  };

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  };

  const handleDashboardNavigate = (tab: AdminTab) => {
    const pathToTab: Record<string, string> = {
      DASHBOARD: '/dashboard',
      STAFF: '/staff',
      MY_WORK: '/leads',
      LEADS: '/leads',
      LEAD_DETAIL: '/leads',
      VERIFICATION: '/verifications',
      RECYCLE_BIN: '/recycle-bin',
      DYNAMIC_MASTERS: '/masters',
      SETTINGS: '/settings',
      WEBSITE_FORMS: '/website-forms',
      OPPORTUNITIES: '/opportunities',
      PROPERTY: '/properties',
      HOMEPAGE: '/homepage',
      BLOG: '/blogs',
      PROPIRA_USERS: '/users',
      PAGES: '/pages',
      FRANCHISE: '/franchise',
      AI_AGENTS: '/ai-agents',
      AI_APPROVALS: '/ai-approvals',
      WHATSAPP_INBOX: '/whatsapp-inbox',
      INFORMATION: '/feedback',
      PROJECTS: '/projects',
    };
    navigate(pathToTab[tab] || '/dashboard');
  };

  if (!token) {
    return (
      <Routes>
        <Route path="/login" element={<Login onLoginSuccess={handleLoginSuccess} />} />
        <Route path="*" element={<Navigate to="/login" state={{ from: location }} replace />} />
      </Routes>
    );
  }

  const routeAllowed = canAccessRoute(user, location.pathname);

  return (
    <AdminLayout user={user} onLogout={handleLogout}>
      {!routeAllowed ? (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center shadow-lg space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-rose-500" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Access Restricted
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your current role (<span className="font-mono font-bold text-slate-700 dark:text-slate-200">{user?.role || 'STAFF'}</span>) does not have permission to access this module. Contact your administrator to request access.
            </p>
            <button
              onClick={() => navigate('/dashboard', { replace: true })}
              className="px-4 py-2 bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold rounded-xl transition-colors"
            >
              Back to Dashboard
            </button>
          </div>
        </div>
      ) : (
      <Routes>
        <Route path="/" element={<Navigate to={getHomePath(user)} replace />} />
        <Route
          path="/dashboard"
          element={<AdminDashboard onNavigate={handleDashboardNavigate} />}
        />
        <Route path="/staff" element={<StaffManager />} />
        <Route
          path="/leads"
          element={<MyWork onSelectLead={(id) => navigate(`/leads/${id}`)} />}
        />
        <Route path="/leads/:leadId" element={<LeadDetailPage />} />
        <Route path="/verifications" element={<PropertyVerification />} />
        <Route path="/recycle-bin" element={<RecycleBinView />} />
        <Route path="/masters" element={<DynamicMastersEditor />} />
        <Route path="/settings" element={<SettingsEditor />} />
        <Route path="/documents" element={<DocumentsManager />} />
        <Route path="/ai-agents" element={<AIAgentHub />} />
        <Route path="/ai-approvals" element={<AIApprovalsQueue />} />
        <Route path="/whatsapp-inbox" element={<WhatsAppInbox />} />
        <Route path="/ai-guide" element={<PropiraGuideManager />} />
        <Route path="/site-visits" element={<SiteVisitsPage />} />

        {/* 11 Enterprise Module Hub Routes */}
        <Route path="/website-forms" element={<WebsiteFormsHub />} />
        <Route path="/opportunities" element={<OpportunitiesHub />} />
        <Route path="/properties" element={<PropertyHub />} />
        <Route path="/properties/create" element={<PropertyCreatePage />} />
        <Route path="/properties/:propertyId/edit" element={<PropertyEditPage />} />
        <Route
          path="/homepage"
          element={
            <ModuleHub
              title="Homepage CMS & Featured Displays"
              subtitle="Manage promotional hero banners, curated project showcases, and spotlight property listings."
              badge="Content Management"
              stats={[
                { label: 'Active Hero Banners', value: 3, change: 'Rotating slides' },
                { label: 'Featured Projects', value: 6, change: 'Jaipur Prime' },
                { label: 'Promotional Highlights', value: 4, change: 'Exclusive listings' },
                { label: 'Click-Through Rate', value: '4.8%', change: '+0.6% vs avg' },
              ]}
              shortcuts={[
                { label: 'Configure System Settings & SLAs', desc: 'Update system-wide parameters and quiet hours', path: '/settings' },
                { label: 'Manage Dynamic Property Masters', desc: 'Add new unit types, amenities, and floor schemas', path: '/masters' },
              ]}
            />
          }
        />
        <Route path="/blogs" element={<BlogManager />} />
        <Route path="/feedback" element={<FeedbackList />} />
        <Route path="/testimonials" element={<TestimonialsManager />} />
        <Route path="/facilities" element={<FacilitiesManager />} />
        <Route path="/ad-banners" element={<AdBannersManager />} />
        <Route path="/website-pages" element={<WebsitePagesManager />} />
        <Route path="/projects" element={<ProjectsHub />} />
        <Route path="/projects/new" element={<ProjectForm />} />
        <Route path="/projects/:projectId/edit" element={<ProjectForm />} />
        <Route path="/projects/enquiries" element={<ProjectsHub initialMode="enquiries" />} />
        <Route path="/projects/leads" element={<ProjectLeadsCRM />} />
        <Route path="/users" element={<RegisteredUsersHub />} />
        <Route
          path="/pages"
          element={
            <ModuleHub
              title="CMS Static Pages & Policy Manager"
              subtitle="Manage About Us, Terms of Service, Privacy Policy, and Service Locations."
              badge="Static Content"
              stats={[
                { label: 'Published Pages', value: 7, change: 'Live on portal' },
                { label: 'Serviceable Pincodes', value: 34, change: 'Jaipur & outskirts' },
                { label: 'Legal Compliance', value: '100%', change: 'RERA Aligned' },
                { label: 'Last Revision', value: 'Nov 2026', change: 'Current version' },
              ]}
              shortcuts={[
                { label: 'Manage Pincode Serviceability', desc: 'Add or edit active pincode master entries', path: '/masters' },
                { label: 'Security & Audit Ledger', desc: 'Verify system parameters and changes', path: '/settings' },
              ]}
            />
          }
        />
        <Route path="/franchise" element={<FranchiseHub />} />
        <Route path="/cp-portal" element={<CPSelfService />} />

        <Route path="/login" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="*"
          element={
            <div className="max-w-md mx-auto my-16 p-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-4">
              <div className="text-3xl font-black text-slate-900 dark:text-white">404</div>
              <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">CRM Page Not Found</h2>
              <p className="text-xs text-slate-500">The requested route ({location.pathname}) does not exist.</p>
              <button
                type="button"
                onClick={() => navigate(getHomePath(user), { replace: true })}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Return to Home
              </button>
            </div>
          }
        />
      </Routes>
      )}
    </AdminLayout>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
};

export default App;
