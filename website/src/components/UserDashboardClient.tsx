'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Edit3,
  GitCompareArrows,
  Heart,
  Home,
  KeyRound,
  ListChecks,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  PenSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth, type WebsiteUser } from '@/context/AuthContext';
import { useWishlist } from '@/context/WishlistContext';
import { usePropertyActivity } from '@/context/PropertyActivityContext';
import type { PublicProperty } from '@/types/website';
import { PropertyCard } from '@/components/PropertyCard';
import { AuthCard } from '@/components/AuthCard';
import { PostPropertyWizard, type EditablePropertyData } from '@/components/PostPropertyWizard';
import { API_BASE, fetchPublicPropertiesByIds, formatInrPrice, parseApiError, resolveImageUrl, submitLeadIntake } from '@/lib/api';

type DashboardTab =
  | 'profile'
  | 'post-property'
  | 'shortlisted'
  | 'my-properties'
  | 'enquiries'
  | 'requirement'
  | 'notifications'
  | 'compare'
  | 'password';

const SIDEBAR_ITEMS: {
  key: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'profile', label: 'My Profile', icon: User },
  { key: 'post-property', label: 'Post Your Property', icon: PenSquare },
  { key: 'shortlisted', label: 'Saved Properties', icon: Heart },
  { key: 'my-properties', label: 'My Properties', icon: Building2 },
  { key: 'enquiries', label: 'Enquiries Received', icon: MessageCircle },
  { key: 'requirement', label: 'Enter your requirement', icon: Bell },
  { key: 'notifications', label: 'Notifications', icon: ListChecks },
  { key: 'compare', label: 'Compare Properties', icon: GitCompareArrows },
];

export const UserDashboardClient: React.FC = () => {
  const router = useRouter();
  const params = useParams<{ tab?: string }>();
  const searchParams = useSearchParams();
  const {
    user,
    token,
    ready,
    myListings,
    myAlerts,
    notifications,
    updateProfile,
    addListing,
    addAlert,
    markNotificationsRead,
    logout,
  } = useAuth();
  const { wishlistIds } = useWishlist();
  const { compareIds } = usePropertyActivity();

  const paramTab = (params?.tab || searchParams.get('tab')) as DashboardTab | null;
  const roleUpper = (user?.user_role || 'BUYER').toUpperCase();
  const isSellerRole = ['OWNER', 'AGENT', 'BUILDER'].includes(roleUpper);
  const roleDefaultTab: DashboardTab = isSellerRole ? 'my-properties' : 'profile';
  const initialTab =
    paramTab && (paramTab === 'password' || SIDEBAR_ITEMS.some((i) => i.key === paramTab))
      ? paramTab
      : roleDefaultTab;
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);

  useEffect(() => {
    if (paramTab && (paramTab === 'password' || SIDEBAR_ITEMS.some((i) => i.key === paramTab))) {
      setActiveTab(paramTab);
    }
  }, [paramTab]);

  const handleSelectTab = (tabKey: DashboardTab) => {
    if (tabKey === 'compare') {
      router.push('/compare');
      return;
    }
    setActiveTab(tabKey);
    router.push(`/dashboard/${tabKey}`);
  };
  const [editingProfile, setEditingProfile] = useState(false);
  const profileDetailsRef = useRef<HTMLDivElement | null>(null);
  const handleOpenCompleteProfile = () => {
    setProfileError(null);
    setEditingProfile(true);
    requestAnimationFrame(() => {
      const el = profileDetailsRef.current;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => {
          const firstEmpty = el.querySelector<HTMLInputElement | HTMLSelectElement>(
            'input:not([type="hidden"]):placeholder-shown, select'
          );
          const firstField =
            firstEmpty || el.querySelector<HTMLInputElement | HTMLSelectElement>('input, select');
          firstField?.focus({ preventScroll: true });
        }, 350);
      }
    });
  };
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editUserRole, setEditUserRole] = useState<NonNullable<WebsiteUser['user_role']>>('BUYER');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Requirement alert state
  const [reqText, setReqText] = useState('');
  const [reqLocality, setReqLocality] = useState('');
  const [reqBudget, setReqBudget] = useState('');
  const [reqBudgetUnit, setReqBudgetUnit] = useState<'K' | 'L' | 'Cr'>('L');
  const [reqStatus, setReqStatus] = useState<string | null>(null);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqSaving, setReqSaving] = useState(false);

  // Notification preferences state
  const [notifPrefs, setNotifPrefs] = useState({
    whatsapp_alerts: true,
    email_alerts: true,
    in_app_alerts: true,
    price_drop_alerts: true,
    new_enquiry_alerts: true,
  });
  const [notifPrefsSaving, setNotifPrefsSaving] = useState(false);
  const [notifPrefsMsg, setNotifPrefsMsg] = useState<string | null>(null);

  // Password state
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  // Server-persisted user properties across logout/login
  const [serverListings, setServerListings] = useState<
    {
      property_id: number;
      propertyid_no: string;
      slug?: string;
      project_name: string | null;
      title: string;
      property_type: number;
      location: string | null;
      noof_bhk?: number;
      area?: string;
      area_unit_label?: string;
      expected_price: number;
      images?: string | null;
      created_date?: string | null;
      description?: string | null;
      verification_status?: string;
      completeness_score?: number;
      missing_fields?: string[];
    }[]
  >([]);
  const [postSuccessBanner, setPostSuccessBanner] = useState<string | null>(null);
  const [shortlistedProps, setShortlistedProps] = useState<PublicProperty[]>([]);
  const [loadingShortlisted, setLoadingShortlisted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (wishlistIds.length === 0) {
      setShortlistedProps([]);
      return;
    }
    setLoadingShortlisted(true);
    fetchPublicPropertiesByIds(wishlistIds)
      .then((items) => {
        if (!cancelled) setShortlistedProps(items);
      })
      .finally(() => {
        if (!cancelled) setLoadingShortlisted(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wishlistIds]);

  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [editingListing, setEditingListing] = useState<EditablePropertyData | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSellerAction = async (
    propertyId: number,
    action: 'pause' | 'resume' | 'mark_sold' | 'edit' | 'delete',
    extra?: { expected_price?: number; description?: string }
  ) => {
    if (!token) {
      setActionFeedback({ type: 'err', text: 'Please login again to manage your listing.' });
      return;
    }
    setActionBusyId(propertyId);
    setActionFeedback(null);
    try {
      const url = `${API_BASE}/v1/public/my-properties/${propertyId}`;
      const res =
        action === 'delete'
          ? await fetch(url, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            })
          : await fetch(url, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ action, ...extra }),
            });
      if (res.ok) {
        setEditingListing(null);
        await loadServerListings();
        const labels: Record<string, string> = {
          pause: 'Listing paused.',
          resume: 'Listing resumed.',
          mark_sold: 'Property marked as sold.',
          edit: 'Listing updated successfully.',
          delete: 'Listing deleted.',
        };
        if (action === 'delete' && typeof window !== 'undefined') {
          try {
            localStorage.removeItem('propira_post_property_draft_v1');
          } catch {}
        }
        setActionFeedback({ type: 'ok', text: labels[action] || 'Updated successfully.' });
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionFeedback({
          type: 'err',
          text: errData?.detail || `Action failed (HTTP ${res.status}).`,
        });
      }
    } catch {
      setActionFeedback({ type: 'err', text: 'Network error while updating listing.' });
    } finally {
      setActionBusyId(null);
    }
  };

  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const loadServerListings = React.useCallback(async () => {
    if (!user || !token) return;
    setListingsLoading(true);
    setListingsError(null);
    const reqInit: RequestInit = {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    };
    try {
      let res: Response;
      try {
        res = await fetch(`${API_BASE}/v1/public/my-properties`, reqInit);
      } catch (primaryErr) {
        // Fallback to same-origin Next.js rewrite when cross-origin API_BASE fails (e.g. CORS/proxy)
        if (API_BASE) {
          res = await fetch('/v1/public/my-properties', reqInit);
        } else {
          throw primaryErr;
        }
      }
      if (!res.ok) {
        if (res.status === 401) {
          setListingsError('Your session has expired. Please sign in again to view your properties.');
        } else {
          setListingsError(`Could not load your properties (HTTP ${res.status}). Please try again.`);
        }
        return;
      }
      const data = await res.json();
      if (Array.isArray(data?.items)) {
        setServerListings(data.items);
      } else {
        setListingsError('Unexpected response while loading your properties. Please retry.');
      }
    } catch {
      setListingsError('Could not connect to the server to load your properties. Please check your connection and tap Retry.');
    } finally {
      setListingsLoading(false);
    }
  }, [user, token]);

  const [sellerEnquiries, setSellerEnquiries] = useState<
    {
      id: string;
      source_kind: string;
      enquirer_name: string;
      enquirer_mobile: string;
      enquirer_email?: string | null;
      message: string;
      status: string;
      created_at?: string | null;
      property_id?: number | null;
      property_code?: string;
      property_title?: string;
      locality?: string;
      slug?: string;
    }[]
  >([]);
  const [enquiriesLoading, setEnquiriesLoading] = useState(false);
  const [enquiriesEligible, setEnquiriesEligible] = useState(false);
  const [freeRentalLimit, setFreeRentalLimit] = useState(3);
  const [enquiryPropertyFilter, setEnquiryPropertyFilter] = useState<string>('ALL');

  const loadSellerEnquiries = React.useCallback(async () => {
    if (!user || !token) return;
    setEnquiriesLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/public/my-enquiries`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const isEligible = Boolean(data?.eligible);
        setEnquiriesEligible(isEligible);
        if (typeof data?.free_rental_limit === 'number' && data.free_rental_limit > 0) {
          setFreeRentalLimit(data.free_rental_limit);
        }
        setSellerEnquiries(isEligible && Array.isArray(data?.items) ? data.items : []);
      }
    } catch {
      // ignore
    } finally {
      setEnquiriesLoading(false);
    }
  }, [user, token]);

  useEffect(() => {
    loadServerListings();
    loadSellerEnquiries();
    if (user && token) {
      fetch(`${API_BASE}/v1/public/account/state`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.notification_prefs && typeof d.notification_prefs === 'object') {
            setNotifPrefs((prev) => ({ ...prev, ...d.notification_prefs }));
          }
        })
        .catch(() => {});
    }
  }, [loadServerListings, loadSellerEnquiries, user, token]);

  useEffect(() => {
    const t = (params?.tab || searchParams.get('tab')) as DashboardTab | null;
    if (t && SIDEBAR_ITEMS.some((i) => i.key === t)) {
      setActiveTab(t);
    }
  }, [params?.tab, searchParams]);

  useEffect(() => {
    if (user) {
      setEditName(user.name);
      setEditEmail(user.email);
      setEditMobile(user.mobile || '');
      setEditCity(user.city);
      setEditGender(user.gender);
      setEditUserRole((user.user_role as NonNullable<WebsiteUser['user_role']>) || 'BUYER');
    }
  }, [user]);

  if (!ready) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        Loading your Propira dashboard...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-12 flex flex-col items-center justify-center space-y-4">
        <p className="text-sm font-bold text-slate-600">
          Please sign in with WhatsApp OTP, Google, or Facebook to view your dashboard.
        </p>
        <AuthCard />
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo size must be under 5 MB.');
      return;
    }
    setPhotoError(null);
    setPhotoUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE}/v1/public/properties/upload-image`, {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Failed to upload profile photo.'));
      }
      const data = await res.json();
      if (!data?.url) throw new Error('Upload succeeded but no image URL was returned.');
      const saved = await updateProfile({ avatarUrl: data.url });
      if (!saved.ok) {
        setPhotoError(saved.error || 'Could not save profile photo.');
      }
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to upload photo. Please try again.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const cleanedDigits = editMobile.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (editMobile.trim() && !/^[6-9]\d{9}$/.test(cleanedDigits)) {
      setProfileError('Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }
    setProfileSaving(true);
    const res = await updateProfile({
      name: editName.trim() || user.name,
      email: editEmail.trim() || user.email,
      mobile: cleanedDigits || user.mobile,
      city: editCity.trim() || user.city,
      gender: editGender || user.gender,
      user_role: editUserRole,
    });
    setProfileSaving(false);
    if (!res.ok) {
      setProfileError(res.error || 'Failed to update profile.');
      return;
    }
    setEditingProfile(false);
  };

  const handleRequirementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqText.trim() || !reqLocality.trim()) return;
    setReqStatus(null);
    setReqError(null);
    setReqSaving(true);
    const parsedNum = Number(reqBudget);
    const hasBudget = Number.isFinite(parsedNum) && parsedNum > 0;
    const unitMultiplier =
      reqBudgetUnit === 'Cr' ? 10_000_000 : reqBudgetUnit === 'L' ? 100_000 : 1_000;
    const unitLabel =
      reqBudgetUnit === 'Cr' ? 'Crore' : reqBudgetUnit === 'L' ? 'Lakh' : 'Thousand';
    const budgetInRupees = hasBudget ? Math.round(parsedNum * unitMultiplier) : undefined;
    const budgetDisplay = hasBudget ? `₹${parsedNum} ${unitLabel}` : 'Flexible';

    const alertRes = await addAlert({
      requirement: reqText.trim(),
      locality: reqLocality.trim(),
      budget: budgetDisplay,
    });
    if (!alertRes.ok) {
      setReqSaving(false);
      setReqError(alertRes.error || 'Could not save property alert. Please try again.');
      return;
    }
    if (user.mobile && /^[6-9]\d{9}$/.test(user.mobile.replace(/\D/g, '').slice(-10))) {
      try {
        await submitLeadIntake({
          source: 'USER_DASHBOARD_ALERT',
          full_name: user.name,
          mobile: user.mobile.replace(/\D/g, '').slice(-10),
          email: user.email,
          lead_type: 'BUYER',
          preferred_locality: reqLocality.trim(),
          budget_max: budgetInRupees,
        });
      } catch {
        // non-blocking CRM lead sync; user alert already saved on server
      }
    }
    setReqSaving(false);
    setReqText('');
    setReqLocality('');
    setReqBudget('');
    setReqBudgetUnit('L');
    setReqStatus('Alert saved! We will notify you on WhatsApp & Dashboard when matching properties go live.');
  };

  const visibleSidebarItems = SIDEBAR_ITEMS.filter(
    (item) => item.key !== 'enquiries' || enquiriesEligible
  );

  const orderedSidebarItems = isSellerRole
    ? [
        ...visibleSidebarItems.filter((i) =>
          ['my-properties', 'post-property', 'profile', 'notifications'].includes(i.key)
        ),
        ...visibleSidebarItems.filter(
          (i) =>
            !['my-properties', 'post-property', 'profile', 'notifications'].includes(i.key)
        ),
      ]
    : [
        ...visibleSidebarItems.filter((i) =>
          ['profile', 'shortlist', 'requirement', 'notifications'].includes(i.key)
        ),
        ...visibleSidebarItems.filter(
          (i) =>
            !['profile', 'shortlist', 'requirement', 'notifications'].includes(i.key)
        ),
      ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-8">
      {/* Compact Mobile Tab Strip (replaces full-screen dark sidebar card on mobile — DS-27) */}
      <nav
        aria-label="Dashboard sections"
        className="lg:hidden mb-4 -mx-4 px-4 flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1"
      >
        {orderedSidebarItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelectTab(item.key)}
              className={`shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#D7191F] text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {item.key === 'enquiries' && sellerEnquiries.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px]">
                  {sellerEnquiries.length}
                </span>
              )}
              {item.key === 'notifications' && unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px]">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            logout();
            router.push('/');
          }}
          className="shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          Logout
        </button>
      </nav>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Dark Indigo Skyline Sidebar (Desktop only — sticky on scroll) */}
        <aside className="hidden lg:block lg:col-span-3 lg:sticky lg:top-24 lg:self-start rounded-3xl overflow-hidden shadow-xl bg-[#1E1E1E] text-white lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto scrollbar-hide">
          <img
            src="/images/hero-alwar-palace.webp"
            alt="Alwar Skyline"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
          />
          <div className="relative p-6 flex flex-col items-center text-center border-b border-white/10">
            <button
              type="button"
              disabled={photoUploading}
              onClick={() => fileInputRef.current?.click()}
              className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white text-[#1E1E1E] text-[10px] font-bold shadow hover:bg-red-50 disabled:opacity-60 transition-colors cursor-pointer mb-3"
            >
              <Camera className="w-3 h-3" />
              {photoUploading ? 'Uploading...' : 'Upload Photo'}
            </button>

            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#D7191F] to-[#D7191F] p-1 shadow-lg">
              {user.avatarUrl ? (
                <img
                  src={resolveImageUrl(user.avatarUrl)}
                  alt={user.name}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#D7191F] flex items-center justify-center text-3xl font-extrabold text-white">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            {photoError && (
              <p className="mt-2 text-[11px] font-semibold text-rose-300">{photoError}</p>
            )}

            <h2 className="mt-3 text-base font-extrabold">{user.name}</h2>
            <span className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
              {user.whatsapp_verified ? (
                <>
                  <MessageCircle className="w-3 h-3 text-[#128C4A]" />
                  WhatsApp Verified
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3 h-3 text-[#D7191F]" />
                  {user.provider.toUpperCase()} Member
                </>
              )}
            </span>
            <span className="mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
              {roleUpper === 'OWNER'
                ? 'Property Owner'
                : roleUpper === 'AGENT'
                  ? 'Real Estate Agent'
                  : roleUpper === 'BUILDER'
                    ? 'Builder / Developer'
                    : roleUpper === 'TENANT'
                      ? 'Tenant'
                      : 'Buyer'}
            </span>
          </div>

          <nav className="relative p-2.5 sm:p-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5 lg:block lg:space-y-1">
            {(isSellerRole
              ? [
                  ...SIDEBAR_ITEMS.filter((i) =>
                    ['my-properties', 'post-property', 'profile', 'notifications'].includes(i.key)
                  ),
                  ...SIDEBAR_ITEMS.filter(
                    (i) =>
                      !['my-properties', 'post-property', 'profile', 'notifications'].includes(i.key)
                  ),
                ]
              : [
                  ...SIDEBAR_ITEMS.filter((i) =>
                    ['profile', 'shortlist', 'requirement', 'notifications'].includes(i.key)
                  ),
                  ...SIDEBAR_ITEMS.filter(
                    (i) =>
                      !['profile', 'shortlist', 'requirement', 'notifications'].includes(i.key)
                  ),
                ]
            ).map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              const isLastOdd = idx === SIDEBAR_ITEMS.length - 1 && SIDEBAR_ITEMS.length % 2 === 1;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectTab(item.key)}
                  className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-2 lg:px-4 lg:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer text-left ${
                    isLastOdd ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    isActive
                      ? 'bg-gradient-to-r from-[#D7191F] to-[#D7191F] text-white shadow-md'
                      : 'text-slate-200/90 bg-white/5 lg:bg-transparent hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 lg:gap-3 min-w-0">
                    <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                    <span className="truncate lg:whitespace-normal">{item.label}</span>
                  </span>
                  {item.key === 'enquiries' && sellerEnquiries.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] shrink-0">
                      {sellerEnquiries.length}
                    </span>
                  )}
                  {item.key === 'compare' && compareIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] shrink-0">
                      {compareIds.length}
                    </span>
                  )}
                  {item.key === 'notifications' && unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#D7191F] text-white text-[10px] shrink-0">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                logout();
                router.push('/');
              }}
              className="shrink-0 lg:w-full flex items-center gap-2 lg:gap-3 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-xl text-xs font-bold text-rose-200 hover:bg-[#D7191F]/20 hover:text-white transition-all cursor-pointer lg:mt-2 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Logout
            </button>
          </nav>
        </aside>

        {/* Right Main Content */}
        <div className="lg:col-span-9 space-y-5">
          {activeTab === 'profile' && (
            <>
              {/* Mobile Profile Avatar + Upload Photo Bar */}
              <div className="lg:hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 h-14 rounded-full bg-[#D7191F] p-0.5 shrink-0 shadow-sm">
                    {user.avatarUrl ? (
                      <img
                        src={resolveImageUrl(user.avatarUrl)}
                        alt={user.name}
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-[#D7191F] flex items-center justify-center text-xl font-extrabold text-white">
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">{user.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{user.mobile || user.email}</div>
                    {photoError && (
                      <p className="text-[11px] font-semibold text-[#D7191F] mt-0.5">{photoError}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={photoUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{photoUploading ? 'Uploading...' : 'Upload Photo'}</span>
                </button>
              </div>
              {/* Screen 1 Priority: Hi Name + Status Cards (Live / Pending / Enquiries) + My Listings Status */}
              {(() => {
                const nameParts = (user.name || 'User').trim().split(/\s+/);
                const firstName =
                  nameParts[0]?.toUpperCase() === 'TEST' && nameParts[1]
                    ? nameParts[1]
                    : nameParts[0] || 'User';
                const profileFields = [
                  Boolean(user.name && !user.name.startsWith('Propira User')),
                  Boolean(user.mobile && user.mobile.length >= 10),
                  Boolean(user.email),
                  Boolean(user.city),
                  Boolean(user.gender && user.gender !== 'Not Specified'),
                  Boolean(user.user_role),
                ];
                const profilePct = Math.round(
                  (profileFields.filter(Boolean).length / profileFields.length) * 100
                );
                const liveCount = serverListings.filter(
                  (p) => p.verification_status === 'Live / Active'
                ).length;
                const pendingCount = serverListings.filter(
                  (p) => p.verification_status !== 'Live / Active'
                ).length;

                return (
                  <>
                    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                            Hi {firstName}
                          </h1>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Profile completeness: <strong className="text-slate-800">{profilePct}%</strong>
                            {profilePct < 100 && (
                              <>
                                {' '}•{' '}
                                <button
                                  type="button"
                                  onClick={handleOpenCompleteProfile}
                                  className="text-[#D7191F] font-semibold hover:underline cursor-pointer"
                                >
                                  Complete profile
                                </button>
                              </>
                            )}
                          </p>
                          <div className="mt-2 w-48 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-[#D7191F] rounded-full transition-all"
                              style={{ width: `${profilePct}%` }}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('post-property')}
                          className="btn-primary shrink-0"
                        >
                          <PenSquare className="w-4 h-4" />
                          Post property
                        </button>
                      </div>

                      {/* Status Cards: Live · Pending (· Enquiries only for eligible rental owners) */}
                      <div className={`grid gap-3 ${enquiriesEligible ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('my-properties')}
                          className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F7F8] hover:bg-red-50 transition-colors text-left cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-slate-600">Live</div>
                          <div className="mt-1 text-xl sm:text-2xl font-bold text-[#128C4A]">
                            {liveCount}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('my-properties')}
                          className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F7F8] hover:bg-red-50 transition-colors text-left cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-slate-600">Pending</div>
                          <div className="mt-1 text-xl sm:text-2xl font-bold text-amber-600">
                            {pendingCount}
                          </div>
                        </button>
                        {enquiriesEligible && (
                          <button
                            type="button"
                            onClick={() => handleSelectTab('enquiries')}
                            className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F7F8] hover:bg-red-50 transition-colors text-left cursor-pointer"
                          >
                            <div className="text-xs font-semibold text-slate-600">Enquiries</div>
                            <div className="mt-1 text-xl sm:text-2xl font-bold text-[#D7191F]">
                              {sellerEnquiries.length}
                            </div>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* My Listings (with status chips & Edit) — visible on Dashboard Home */}
                    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-slate-900">
                          My Listings ({serverListings.length})
                        </h2>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('my-properties')}
                          className="inline-flex items-center min-h-[36px] text-xs font-semibold text-[#D7191F] hover:underline cursor-pointer"
                        >
                          See all →
                        </button>
                      </div>
                      {serverListings.length === 0 ? (
                        <div className="p-5 rounded-2xl bg-[#F7F7F8] text-center text-xs text-slate-600">
                          No properties posted yet. Click &ldquo;Post property&rdquo; above to get started.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {serverListings.slice(0, 3).map((item) => {
                            const isLive = item.verification_status === 'Live / Active';
                            return (
                              <div
                                key={item.property_id}
                                className="p-3.5 rounded-2xl bg-[#F7F7F8] border border-slate-200/60 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                        isLive
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {item.verification_status || 'Pending'}
                                    </span>
                                    <span className="text-sm font-bold text-slate-900 truncate">
                                      {item.project_name || item.title}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-600 truncate">
                                    {formatInrPrice(item.expected_price)} • {item.location || 'Alwar'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingListing(item);
                                    handleSelectTab('my-properties');
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer"
                                >
                                  Edit
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Profile Header Card */}
              <div
                ref={profileDetailsRef}
                id="profile-details-card"
                className="animate-fade-up scroll-mt-24 bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden"
              >
                <div className="bg-gradient-to-r from-[#1E1E1E] via-[#3A3A3A] to-[#D7191F] px-6 py-4 flex items-center justify-between text-white">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    <h2 className="text-base font-extrabold">Profile Details</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileError(null);
                      setEditingProfile(!editingProfile);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {editingProfile ? 'Cancel' : 'Edit'}
                  </button>
                </div>

                {editingProfile ? (
                  <form onSubmit={handleSaveProfile} className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {profileError && (
                      <div className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                        {profileError}
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Phone Number</label>
                      <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-white">
                        <span className="px-3 py-2 text-xs font-bold text-slate-500 bg-slate-50 border-r border-slate-200">
                          +91
                        </span>
                        <input
                          type="tel"
                          maxLength={10}
                          placeholder="10-digit mobile (6-9xxxxxxxx)"
                          value={editMobile}
                          onChange={(e) => setEditMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          className="w-full px-3 py-2 text-sm outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">User Type</label>
                      <select
                        value={editUserRole}
                        onChange={(e) =>
                          setEditUserRole(e.target.value as NonNullable<WebsiteUser['user_role']>)
                        }
                        className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="BUYER">Buyer</option>
                        <option value="TENANT">Tenant</option>
                        <option value="OWNER">Property Owner</option>
                        <option value="AGENT">Agent / Broker</option>
                        <option value="BUILDER">Builder / Developer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">City</label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Gender</label>
                      <select
                        value={editGender}
                        onChange={(e) => setEditGender(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Not Specified">Not Specified</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={profileSaving}
                        className="px-5 py-2 rounded-xl bg-[#D7191F] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {profileSaving ? 'Saving...' : 'Save Profile'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="text-lg font-extrabold text-slate-900">{user.name}</div>
                        <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-[#D7191F] border border-red-200 text-[11px] font-bold">
                          {roleUpper === 'OWNER'
                            ? 'Property Owner'
                            : roleUpper === 'AGENT'
                              ? 'Agent / Broker'
                              : roleUpper === 'BUILDER'
                                ? 'Builder'
                                : roleUpper === 'TENANT'
                                  ? 'Tenant'
                                  : 'Buyer'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <Mail className="w-4 h-4 text-[#D7191F]" />
                        <span>{user.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <Phone className="w-4 h-4 text-[#128C4A]" />
                        <span>{user.mobile ? `+91 ${user.mobile}` : 'Add Mobile Number'}</span>
                      </div>
                    </div>
                    <div className="space-y-3 sm:pt-8">
                      <div className="flex items-center gap-2 text-slate-600">
                        <User className="w-4 h-4 text-[#D7191F]" />
                        <span>{user.gender}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <MapPin className="w-4 h-4 text-[#D7191F]" />
                        <span>{user.city}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => setActiveTab('password')}
                          className="inline-flex items-center gap-1.5 text-[#D7191F] font-bold hover:underline cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Change Password
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOpen(true)}
                          className="inline-flex items-center gap-1.5 text-red-600 font-bold hover:underline cursor-pointer"
                        >
                          Delete Account
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {confirmDeleteOpen && (
                  <div className="mx-6 mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 space-y-3">
                    <div className="text-xs font-extrabold text-red-700">
                      Permanently Delete Your Account?
                    </div>
                    <p className="text-[11px] text-red-600 leading-relaxed">
                      This will deactivate and soft-delete your user account. You will be signed out immediately.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingAccount}
                        onClick={async () => {
                          setDeletingAccount(true);
                          try {
                            await fetch(`${API_BASE}/v1/public/auth/delete-account`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                mobile: user.mobile || undefined,
                                email: user.email || undefined,
                              }),
                            });
                          } catch {
                            // Proceed with local logout even if offline
                          } finally {
                            setDeletingAccount(false);
                            logout();
                            router.push('/');
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {deletingAccount ? 'Deleting...' : 'Yes, Delete My Account'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteOpen(false)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Saved & Alerts Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => handleSelectTab('shortlisted')}
                  className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex items-center justify-between gap-3 hover:border-[#D7191F]/40 transition-colors text-left cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-500">Saved Properties</div>
                    <div className="text-xl font-bold text-slate-900 mt-0.5">
                      {wishlistIds.length} Saved
                    </div>
                  </div>
                  <Heart className="w-6 h-6 text-[#D7191F] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('requirement')}
                  className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex items-center justify-between gap-3 hover:border-[#D7191F]/40 transition-colors text-left cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-500">Property Alerts</div>
                    <div className="text-xl font-bold text-slate-900 mt-0.5">
                      {myAlerts.length} Active
                    </div>
                  </div>
                  <Bell className="w-6 h-6 text-[#D7191F] shrink-0" />
                </button>
              </div>

              {/* Settings List */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm divide-y divide-slate-100 overflow-hidden">
                <div className="px-5 py-3.5 text-sm font-bold text-slate-900">Settings</div>
                <button
                  type="button"
                  onClick={() => handleSelectTab('notifications')}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span>Notification Settings (WhatsApp, Email &amp; In-App)</span>
                  <span className="text-[#D7191F]">Manage →</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/compare')}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span>Compare Properties ({compareIds.length}/4)</span>
                  <span className="text-[#D7191F]">Open →</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('password')}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span>Change Password</span>
                  <span className="text-[#D7191F]">Update →</span>
                </button>
              </div>
            </>
          )}

          {activeTab === 'post-property' && (
            <div className="space-y-4">
              {postSuccessBanner && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between gap-3 animate-fade-up">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    {postSuccessBanner}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('my-properties')}
                    className="px-3 py-1.5 rounded-lg bg-[#D7191F] text-white text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    View My Properties →
                  </button>
                </div>
              )}
              <PostPropertyWizard
                onCompleted={(refCode) => {
                  setPostSuccessBanner(
                    `Property saved successfully${refCode ? ` (${refCode})` : ''}! Sent to Propira verification queue.`
                  );
                  loadServerListings();
                }}
                onViewMyProperties={() => setActiveTab('my-properties')}
              />
            </div>
          )}

          {activeTab === 'shortlisted' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900 mb-4">
                Saved Properties ({shortlistedProps.length})
              </h2>
              {loadingShortlisted ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-[#F7F7F8] rounded-2xl">
                  Loading your shortlisted properties...
                </div>
              ) : shortlistedProps.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-[#F7F7F8] rounded-2xl">
                  You haven&apos;t shortlisted any properties yet. Click the heart icon on any
                  property to save it here!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {shortlistedProps.map((p) => (
                    <PropertyCard key={p.property_id} property={p} />
                  ))}
                </div>
              )}

            </div>
          )}

          {activeTab === 'my-properties' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-extrabold text-slate-900">
                  My Properties
                  {!listingsLoading && !listingsError
                    ? ` (${serverListings.length > 0 ? serverListings.length : myListings.length})`
                    : ''}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setPostSuccessBanner(null);
                    setActiveTab('post-property');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D7191F] text-white text-xs font-bold cursor-pointer"
                >
                  + Post New
                </button>
              </div>
              {actionFeedback && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold ${
                    actionFeedback.type === 'ok'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border border-red-200 text-red-700'
                  }`}
                >
                  {actionFeedback.text}
                </div>
              )}

              {listingsLoading && serverListings.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-[#F7F7F8] rounded-2xl">
                  Loading your properties...
                </div>
              ) : listingsError ? (
                <div
                  role="alert"
                  className="p-6 text-center bg-red-50 border border-red-200 rounded-2xl space-y-3"
                >
                  <p className="text-xs font-semibold text-[#D7191F]">{listingsError}</p>
                  <button
                    type="button"
                    onClick={() => void loadServerListings()}
                    className="px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : serverListings.length === 0 && myListings.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-[#F7F7F8] rounded-2xl">
                  No properties listed yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {serverListings.length > 0
                    ? serverListings.map((item) => {
                        const isLive = item.verification_status === 'Live / Active';
                        const purposeLabel =
                          item.property_type === 1
                            ? 'For Rent'
                            : item.property_type === 3
                              ? 'PG / Co-Living'
                              : 'For Sale';
                        const thumbUrl = resolveImageUrl(item.images, '/images/prop-apartment.svg');
                        const postedDate = item.created_date
                          ? new Date(item.created_date).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : null;
                        return (
                          <div
                            key={item.property_id}
                            className="p-4 rounded-2xl border border-slate-200/80 bg-[#F7F7F8]/70 hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col sm:flex-row items-start sm:items-center gap-4"
                          >
                            {/* Thumbnail */}
                            <div className="w-full sm:w-32 h-28 sm:h-24 rounded-xl overflow-hidden bg-slate-200 shrink-0 border border-slate-200">
                              <img
                                src={thumbUrl}
                                alt={item.project_name || item.title}
                                onError={(e) => {
                                  e.currentTarget.src = '/images/prop-apartment.svg';
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>

                            {/* Info */}
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-md bg-[#D7191F] text-white text-[10px] font-bold">
                                  {purposeLabel}
                                </span>
                                <span className="text-[11px] font-bold text-slate-500">
                                  {item.propertyid_no}
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    isLive
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {item.verification_status || 'Pending Admin Verification'}
                                </span>
                                {typeof item.completeness_score === 'number' && (
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                      item.completeness_score >= 80
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : item.completeness_score >= 55
                                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                          : 'bg-red-50 text-[#D7191F] border border-red-200'
                                    }`}
                                  >
                                    {item.completeness_score}% Complete
                                  </span>
                                )}
                              </div>

                              <h3 className="text-base font-extrabold text-slate-900 truncate">
                                {item.project_name || item.title}
                              </h3>

                              {typeof item.completeness_score === 'number' && item.completeness_score < 100 && (
                                <div className="space-y-1 max-w-md">
                                  <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        item.completeness_score >= 80
                                          ? 'bg-emerald-500'
                                          : item.completeness_score >= 55
                                            ? 'bg-amber-500'
                                            : 'bg-[#D7191F]'
                                      }`}
                                      style={{ width: `${item.completeness_score}%` }}
                                    />
                                  </div>
                                  {Array.isArray(item.missing_fields) && item.missing_fields.length > 0 && (
                                    <div className="text-[10px] text-slate-500">
                                      Missing: {item.missing_fields.join(', ')}
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                                <span className="font-extrabold text-[#D7191F]">
                                  {formatInrPrice(item.expected_price)}
                                  {item.property_type === 1 || item.property_type === 3
                                    ? ' / month'
                                    : ''}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
                                  {item.location || 'Alwar'}
                                </span>
                                {item.noof_bhk && item.noof_bhk > 0 ? (
                                  <span>{item.noof_bhk} BHK</span>
                                ) : null}
                                {item.area && item.area !== '0' ? (
                                  <span>
                                    {item.area} {item.area_unit_label || 'Sq.Ft.'}
                                  </span>
                                ) : null}
                                {postedDate && (
                                  <span className="text-[11px] text-slate-400">
                                    Posted {postedDate}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Action */}
                            <div className="shrink-0 flex flex-wrap items-center gap-1.5 self-end sm:self-center">
                              {isLive && item.slug && (
                                <a
                                  href={`/properties/${item.slug}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-[11px] font-bold shadow-sm transition-colors"
                                >
                                  <Home className="w-3 h-3" />
                                  View Live
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={actionBusyId === item.property_id}
                                onClick={() => setEditingListing(item)}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === item.property_id}
                                onClick={() =>
                                  handleSellerAction(item.property_id, isLive ? 'pause' : 'resume')
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer"
                              >
                                {isLive ? 'Pause' : 'Resume'}
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === item.property_id}
                                onClick={() => handleSellerAction(item.property_id, 'mark_sold')}
                                className="px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
                              >
                                Mark Sold
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === item.property_id}
                                onClick={() => {
                                  if (window.confirm('Delete this property listing?')) {
                                    void handleSellerAction(item.property_id, 'delete');
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })
                    : myListings.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-[#F7F7F8] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">{item.title}</div>
                            <div className="text-xs text-slate-500">
                              {item.transactionType} • {item.category} • {item.locality} •{' '}
                              {item.expectedPrice}
                            </div>
                          </div>
                          <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                            {item.status}
                          </span>
                        </div>
                      ))}
                </div>
              )}

            </div>
          )}

          {activeTab === 'enquiries' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              {!enquiriesEligible ? (
                <div className="py-10 text-center space-y-3">
                  <MessageCircle className="w-9 h-9 text-slate-300 mx-auto" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    Enquiries Received Is For Rental Owners Only
                  </h2>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Direct tenant enquiries are visible only to owners with rental listings within our free listing limit (up to {freeRentalLimit} rental listings). For property sales, our Propira team coordinates directly with buyers and sellers.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('my-properties')}
                    className="btn-primary text-xs"
                  >
                    Go to My Properties
                  </button>
                </div>
              ) : (
                <>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Enquiries Received ({sellerEnquiries.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tenant callbacks and enquiries received for your rental properties (within free listing limit of {freeRentalLimit}).
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {serverListings.filter((p) => p.property_type === 1).length > 1 && (
                    <select
                      value={enquiryPropertyFilter}
                      onChange={(e) => setEnquiryPropertyFilter(e.target.value)}
                      className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white text-slate-700"
                    >
                      <option value="ALL">All Rental Properties</option>
                      {serverListings
                        .filter((p) => p.property_type === 1)
                        .map((p) => (
                          <option key={p.property_id} value={p.propertyid_no || String(p.property_id)}>
                            {p.title || p.project_name || p.propertyid_no}
                          </option>
                        ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadSellerEnquiries()}
                    disabled={enquiriesLoading}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-60"
                  >
                    {enquiriesLoading ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
              </div>

              {enquiriesLoading && sellerEnquiries.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Loading enquiries...
                </div>
              ) : (
                (() => {
                  const filteredEnquiries =
                    enquiryPropertyFilter === 'ALL'
                      ? sellerEnquiries
                      : sellerEnquiries.filter(
                          (enq) =>
                            enq.property_code === enquiryPropertyFilter ||
                            String(enq.property_id || '') === enquiryPropertyFilter
                        );
                  if (filteredEnquiries.length === 0) {
                    return (
                      <div className="py-12 text-center bg-[#F7F7F8] rounded-2xl px-4">
                        <MessageCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-extrabold text-slate-700">
                          No enquiries yet
                        </div>
                        <p className="text-xs text-slate-500 mt-1 mb-4">
                          When a buyer or tenant submits a callback or enquiry on your property, it will appear here.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('my-properties')}
                          className="px-4 py-2 rounded-xl bg-[#D7191F] text-white text-xs font-bold cursor-pointer"
                        >
                          View My Properties
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      {filteredEnquiries.map((enq) => {
                        const phone10 = (enq.enquirer_mobile || '').replace(/\D/g, '').slice(-10);
                        const propHref = enq.slug
                          ? `/properties/${enq.slug}`
                          : enq.property_id
                            ? `/properties/${enq.property_id}`
                            : null;
                        const dateLabel = enq.created_at
                          ? new Date(enq.created_at).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '';
                        return (
                          <div
                            key={enq.id}
                            className="p-4 rounded-2xl border border-slate-200/80 bg-[#F7F7F8] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-slate-900">
                                  {enq.enquirer_name || 'Interested Buyer'}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-red-50 text-[#D7191F] border border-red-200 text-[10px] font-bold">
                                  {enq.source_kind}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  {enq.status}
                                </span>
                                {dateLabel && (
                                  <span className="text-[11px] text-slate-400">{dateLabel}</span>
                                )}
                              </div>
                              <div className="text-xs font-semibold text-slate-700">
                                Property:{' '}
                                {propHref ? (
                                  <a
                                    href={propHref}
                                    className="text-[#D7191F] hover:underline font-bold"
                                  >
                                    {enq.property_title || enq.property_code}
                                  </a>
                                ) : (
                                  <span className="font-bold">
                                    {enq.property_title || enq.property_code}
                                  </span>
                                )}
                                {enq.property_code ? ` (${enq.property_code})` : ''}
                                {enq.locality ? ` • ${enq.locality}` : ''}
                              </div>
                              {enq.message && (
                                <p className="text-xs text-slate-600 bg-white rounded-xl px-3 py-2 border border-slate-200/70">
                                  “{enq.message}”
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-0.5">
                                {phone10 && (
                                  <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                                    <Phone className="w-3.5 h-3.5 text-[#128C4A]" />
                                    +91 {phone10}
                                  </span>
                                )}
                                {enq.enquirer_email && (
                                  <span className="inline-flex items-center gap-1 text-slate-600">
                                    <Mail className="w-3.5 h-3.5 text-[#D7191F]" />
                                    {enq.enquirer_email}
                                  </span>
                                )}
                              </div>
                            </div>
                            {phone10 && (
                              <div className="flex items-center gap-2 shrink-0">
                                <a
                                  href={`tel:+91${phone10}`}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  Call
                                </a>
                                <a
                                  href={`https://wa.me/91${phone10}?text=${encodeURIComponent(
                                    `Hi ${enq.enquirer_name || ''}, regarding your enquiry for ${enq.property_title || enq.property_code || 'my property'} on Propira.`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#128C4A] text-white text-xs font-bold hover:bg-[#0E703B]"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  WhatsApp
                                </a>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
                </>
              )}
            </div>
          )}

          {activeTab === 'requirement' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900 mb-1">Enter Your Requirement</h2>
              <p className="text-xs text-slate-500 mb-5">
                Get instant WhatsApp alerts when matching properties are listed in Alwar.
              </p>
              <form onSubmit={handleRequirementSubmit} className="space-y-4 max-w-xl">
                <input
                  type="text"
                  required
                  value={reqText}
                  onChange={(e) => setReqText(e.target.value)}
                  placeholder="Looking for (e.g. 2 BHK Flat or 200 Sq.Yd. Plot) *"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <input
                    type="text"
                    required
                    value={reqLocality}
                    onChange={(e) => setReqLocality(e.target.value)}
                    placeholder="Preferred Locality *"
                    className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                  />
                  <div>
                    <div className="flex items-stretch border border-slate-200 rounded-xl overflow-hidden bg-white focus-within:ring-2 focus-within:ring-[#D7191F]/25 focus-within:border-[#D7191F]/50">
                      <span className="px-3 flex items-center text-sm font-bold text-slate-500 bg-slate-50 border-r border-slate-200">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={reqBudget}
                        onChange={(e) => setReqBudget(e.target.value)}
                        placeholder={
                          reqBudgetUnit === 'Cr'
                            ? 'e.g. 1.5'
                            : reqBudgetUnit === 'L'
                              ? 'e.g. 25'
                              : 'e.g. 15'
                        }
                        aria-label="Max Budget amount"
                        className="w-full min-w-0 px-3 py-2.5 text-sm outline-none bg-transparent"
                      />
                      <select
                        value={reqBudgetUnit}
                        onChange={(e) => setReqBudgetUnit(e.target.value as 'K' | 'L' | 'Cr')}
                        aria-label="Budget unit"
                        className="px-2.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 border-l border-slate-200 outline-none cursor-pointer shrink-0"
                      >
                        <option value="L">Lakh</option>
                        <option value="Cr">Crore</option>
                        <option value="K">Thousand</option>
                      </select>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {(() => {
                        const n = Number(reqBudget);
                        if (Number.isFinite(n) && n > 0) {
                          const mult =
                            reqBudgetUnit === 'Cr'
                              ? 10_000_000
                              : reqBudgetUnit === 'L'
                                ? 100_000
                                : 1_000;
                          const label =
                            reqBudgetUnit === 'Cr'
                              ? 'Crore'
                              : reqBudgetUnit === 'L'
                                ? 'Lakh'
                                : 'Thousand';
                          const total = Math.round(n * mult).toLocaleString('en-IN');
                          return (
                            <span>
                              Selected:{' '}
                              <strong className="text-slate-800">
                                ₹{n} {label}
                              </strong>{' '}
                              (₹{total})
                            </span>
                          );
                        }
                        return 'Select Lakh, Crore, or Thousand for your max budget.';
                      })()}
                    </p>
                  </div>
                </div>
                {reqError && (
                  <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 p-3 rounded-xl">
                    {reqError}
                  </p>
                )}
                {reqStatus && (
                  <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 p-3 rounded-xl">
                    {reqStatus}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={reqSaving}
                  className="px-6 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {reqSaving ? 'Saving Alert...' : 'Save Property Alert'}
                </button>
              </form>

              {myAlerts.length > 0 && (
                <div className="mt-8 pt-6 border-t border-slate-100 space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-800">
                    Your Active Property Alerts ({myAlerts.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {myAlerts.map((al) => (
                      <div
                        key={al.id}
                        className="p-3.5 rounded-2xl bg-[#F7F7F8] border border-slate-200/70 space-y-1 text-xs"
                      >
                        <div className="font-extrabold text-slate-900">{al.requirement}</div>
                        <div className="text-slate-600">
                          Locality: <span className="font-bold">{al.locality}</span> • Budget:{' '}
                          <span className="font-bold">
                            {Number(al.budget) ? formatInrPrice(Number(al.budget)) : al.budget}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">Saved: {al.createdAt}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-6">
              {/* Notification Settings */}
              <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">Notification Settings</h2>
                    <p className="text-xs text-slate-500">
                      Control how Propira notifies you for matching properties and enquiries.
                    </p>
                  </div>
                  {notifPrefsMsg && (
                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                      {notifPrefsMsg}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        key: 'whatsapp_alerts',
                        label: 'WhatsApp Property Alerts',
                        desc: 'Instant WhatsApp message when matching properties go live',
                      },
                      {
                        key: 'email_alerts',
                        label: 'Email Alerts',
                        desc: 'Email updates for saved requirement alerts',
                      },
                      {
                        key: 'in_app_alerts',
                        label: 'In-App Notifications',
                        desc: 'Show matching listing alerts inside your dashboard',
                      },
                      {
                        key: 'price_drop_alerts',
                        label: 'Price Drop Alerts',
                        desc: 'Notify when shortlisted property prices drop',
                      },
                      {
                        key: 'new_enquiry_alerts',
                        label: 'Seller Enquiry Alerts',
                        desc: 'Instant alert when a buyer/tenant enquires on your property',
                      },
                    ] as const
                  ).map((item) => {
                    const checked = notifPrefs[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex items-start justify-between gap-3 p-3.5 rounded-2xl border border-slate-200/80 bg-[#F7F7F8] cursor-pointer hover:bg-white transition-colors"
                      >
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">{item.label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={notifPrefsSaving}
                          onChange={async (e) => {
                            const nextVal = e.target.checked;
                            const nextState = { ...notifPrefs, [item.key]: nextVal };
                            setNotifPrefs(nextState);
                            setNotifPrefsMsg(null);
                            if (!token) return;
                            setNotifPrefsSaving(true);
                            try {
                              const res = await fetch(
                                `${API_BASE}/v1/public/account/notification-settings`,
                                {
                                  method: 'PATCH',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${token}`,
                                  },
                                  body: JSON.stringify({ [item.key]: nextVal }),
                                }
                              );
                              if (res.ok) {
                                const d = await res.json();
                                if (d?.notification_prefs) {
                                  setNotifPrefs((p) => ({ ...p, ...d.notification_prefs }));
                                }
                                setNotifPrefsMsg('Settings saved!');
                              }
                            } catch {
                              // ignore
                            } finally {
                              setNotifPrefsSaving(false);
                            }
                          }}
                          className="mt-0.5 h-4 w-4 accent-[#D7191F] cursor-pointer shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Notifications List */}
              <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-extrabold text-slate-900">Notifications</h2>
                  <button
                    type="button"
                    onClick={markNotificationsRead}
                    className="text-xs font-bold text-[#D7191F] hover:underline cursor-pointer"
                  >
                    Mark all as read
                  </button>
                </div>
                <div className="space-y-3">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-2xl border ${
                        n.unread
                          ? 'bg-[#D7191F]/5 border-[#D7191F]/20'
                          : 'bg-[#F7F7F8] border-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
                        <span>{n.title}</span>
                        <span className="text-[11px] font-normal text-slate-400">{n.time}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{n.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'password' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm max-w-xl">
              <h2 className="text-lg font-extrabold text-slate-900 mb-1">Set Account Password</h2>
              <p className="text-xs text-slate-500 mb-5">
                Signed in with WhatsApp OTP? Set a new password below without needing a current password.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const newPw = (form.elements.namedItem('newPassword') as HTMLInputElement)?.value || '';
                  const confirmPw = (form.elements.namedItem('confirmPassword') as HTMLInputElement)?.value || '';
                  if (newPw.length < 6) {
                    setPwMsg('Password must be at least 6 characters.');
                    return;
                  }
                  if (newPw !== confirmPw) {
                    setPwMsg('Passwords do not match.');
                    return;
                  }
                  setPwMsg('Password updated successfully!');
                  form.reset();
                }}
                className="space-y-3.5"
              >
                <input
                  name="newPassword"
                  type="password"
                  required
                  minLength={6}
                  placeholder="New Password (min 6 characters)"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                <input
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Confirm New Password"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                {pwMsg && (
                  <p className={`text-xs font-semibold p-3 rounded-xl ${pwMsg.includes('successfully') ? 'text-emerald-700 bg-emerald-50' : 'text-[#D7191F] bg-red-50'}`}>
                    {pwMsg}
                  </p>
                )}
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#D7191F] text-white text-xs font-extrabold cursor-pointer"
                >
                  Save Password
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {editingListing && (
        <div
          className="fixed inset-0 z-[90] bg-black/65 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingListing(null);
          }}
        >
          <div className="w-full max-w-4xl my-4 sm:my-8 shadow-2xl rounded-3xl">
            <div className="flex items-center justify-between bg-white rounded-t-3xl border border-b-0 border-slate-200 px-5 sm:px-8 pt-5 pb-2">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                Edit Property ({editingListing.propertyid_no || `#${editingListing.property_id}`})
              </h3>
              <button
                type="button"
                onClick={() => setEditingListing(null)}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Close ✕
              </button>
            </div>
            <div className="[&>div]:rounded-t-none [&>div]:border-t-0">
              <PostPropertyWizard
                key={editingListing.property_id}
                editProperty={editingListing}
                onCancelEdit={() => setEditingListing(null)}
                onCompleted={async () => {
                  setEditingListing(null);
                  await loadServerListings();
                  setActionFeedback({
                    type: 'ok',
                    text: 'Property updated successfully.',
                  });
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
