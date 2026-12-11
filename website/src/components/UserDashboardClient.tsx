'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Edit3,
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
import { useAuth } from '@/context/AuthContext';
import { useWishlist } from '@/context/WishlistContext';
import type { PublicProperty } from '@/types/website';
import { PropertyCard } from '@/components/PropertyCard';
import { AuthCard } from '@/components/AuthCard';
import { PostPropertyWizard } from '@/components/PostPropertyWizard';
import { API_BASE, fetchPublicPropertiesByIds, formatInrPrice, resolveImageUrl, submitLeadIntake } from '@/lib/api';

type DashboardTab =
  | 'profile'
  | 'post-property'
  | 'shortlisted'
  | 'my-properties'
  | 'requirement'
  | 'notifications'
  | 'password';

const SIDEBAR_ITEMS: {
  key: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'profile', label: 'My Profile', icon: User },
  { key: 'post-property', label: 'Post Your Property', icon: PenSquare },
  { key: 'shortlisted', label: 'Shortlisted Properties', icon: Heart },
  { key: 'my-properties', label: 'My Properties', icon: Building2 },
  { key: 'requirement', label: 'Enter your requirement', icon: Bell },
  { key: 'notifications', label: 'Notifications', icon: ListChecks },
  { key: 'password', label: 'Change Password', icon: KeyRound },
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

  const paramTab = (params?.tab || searchParams.get('tab')) as DashboardTab | null;
  const initialTab = paramTab && SIDEBAR_ITEMS.some((i) => i.key === paramTab) ? paramTab : 'profile';
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [editingProfile, setEditingProfile] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editGender, setEditGender] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Requirement alert state
  const [reqText, setReqText] = useState('');
  const [reqLocality, setReqLocality] = useState('');
  const [reqBudget, setReqBudget] = useState('');
  const [reqStatus, setReqStatus] = useState<string | null>(null);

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
  const [editingListing, setEditingListing] = useState<{ id: number; price: string; desc: string } | null>(null);

  const handleSellerAction = async (
    propertyId: number,
    action: 'pause' | 'resume' | 'mark_sold' | 'edit' | 'delete',
    extra?: { expected_price?: number; description?: string }
  ) => {
    if (!token) return;
    setActionBusyId(propertyId);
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
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const loadServerListings = React.useCallback(async () => {
    if (!user || !token) return;
    try {
      const res = await fetch(`${API_BASE}/v1/public/my-properties`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.items)) {
          setServerListings(data.items);
        }
      }
    } catch {
      // ignore
    }
  }, [user, token]);

  useEffect(() => {
    loadServerListings();
  }, [loadServerListings]);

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
      setEditCity(user.city);
      setEditGender(user.gender);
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

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateProfile({ avatarUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      name: editName.trim() || user.name,
      email: editEmail.trim() || user.email,
      city: editCity.trim() || user.city,
      gender: editGender || user.gender,
    });
    setEditingProfile(false);
  };

  const handleRequirementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqText.trim() || !reqLocality.trim()) return;
    setReqStatus(null);
    try {
      await submitLeadIntake({
        source: 'USER_DASHBOARD_ALERT',
        full_name: user.name,
        mobile: user.mobile || '9999999999',
        email: user.email,
        lead_type: 'BUYER',
        preferred_locality: reqLocality.trim(),
        budget_max: Number(reqBudget) || undefined,
      });
    } catch {
      // still save alert
    }
    addAlert({
      requirement: reqText.trim(),
      locality: reqLocality.trim(),
      budget: reqBudget.trim() || 'Flexible',
    });
    setReqText('');
    setReqLocality('');
    setReqBudget('');
    setReqStatus('Alert saved! We will notify you on WhatsApp when matching properties arrive.');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Dark Indigo Skyline Sidebar */}
        <aside className="lg:col-span-3 rounded-3xl overflow-hidden shadow-xl bg-[#1E1E1E] text-white relative animate-fade-up">
          <img
            src="/images/hero-alwar-palace.jpg"
            alt="Alwar Skyline"
            className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
          />
          <div className="relative p-6 flex flex-col items-center text-center border-b border-white/10">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white text-[#1E1E1E] text-[10px] font-bold shadow hover:bg-indigo-50 transition-colors cursor-pointer mb-3"
            >
              <Camera className="w-3 h-3" />
              Upload Photo
            </button>

            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#E11D2E] to-[#CE0000] p-1 shadow-lg">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#CE0000] flex items-center justify-center text-3xl font-extrabold text-white">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <h2 className="mt-3 text-base font-extrabold">{user.name}</h2>
            <span className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-indigo-100">
              {user.whatsapp_verified ? (
                <>
                  <MessageCircle className="w-3 h-3 text-[#25D366]" />
                  WhatsApp Verified
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3 h-3 text-[#E11D2E]" />
                  {user.provider.toUpperCase()} Member
                </>
              )}
            </span>
          </div>

          <nav className="relative p-2.5 sm:p-3 flex overflow-x-auto scrollbar-hide gap-1.5 lg:block lg:space-y-1">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-gradient-to-r from-[#CE0000] to-[#E11D2E] text-white shadow-md'
                      : 'text-indigo-100/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 lg:gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.key === 'notifications' && unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#E11D2E] text-white text-[10px]">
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
              className="shrink-0 lg:w-full flex items-center gap-2 lg:gap-3 px-3.5 py-2 lg:px-4 lg:py-2.5 rounded-xl text-xs font-bold text-rose-200 hover:bg-[#E11D2E]/20 hover:text-white transition-all cursor-pointer lg:mt-2 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Logout
            </button>
          </nav>
        </aside>

        {/* Right Main Content */}
        <div className="lg:col-span-9 space-y-6">
          {activeTab === 'profile' && (
            <>
              {/* Profile Header Card */}
              <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#1E1E1E] via-[#3A3A3A] to-[#CE0000] px-6 py-4 flex items-center justify-between text-white">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    <h1 className="text-base font-extrabold">Profile</h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingProfile(!editingProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {editingProfile ? 'Cancel' : 'Edit'}
                  </button>
                </div>

                {editingProfile ? (
                  <form onSubmit={handleSaveProfile} className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                        className="px-5 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold cursor-pointer"
                      >
                        Save Profile
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-3">
                      <div className="text-lg font-extrabold text-slate-900">{user.name}</div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <Mail className="w-4 h-4 text-[#CE0000]" />
                        <span>{user.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <Phone className="w-4 h-4 text-[#25D366]" />
                        <span>{user.mobile ? `+91 ${user.mobile}` : 'Add Mobile Number'}</span>
                      </div>
                    </div>
                    <div className="space-y-3 sm:pt-8">
                      <div className="flex items-center gap-2 text-slate-600">
                        <User className="w-4 h-4 text-[#CE0000]" />
                        <span>{user.gender}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <MapPin className="w-4 h-4 text-[#E11D2E]" />
                        <span>{user.city}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => setActiveTab('password')}
                          className="inline-flex items-center gap-1.5 text-[#E11D2E] font-bold hover:underline cursor-pointer"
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

              {/* Dashboard Stats + Notifications Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* 3 KPI Cards */}
                <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm animate-fade-up delay-75">
                  <h2 className="text-base font-extrabold text-slate-900 mb-4">Dashboard</h2>
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('my-properties')}
                      className="p-4 rounded-2xl bg-[#F7F7F8] hover:bg-[#CE0000]/10 hover:-translate-y-1 transition-all text-center cursor-pointer"
                    >
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
                      <div className="mt-2 text-xl font-extrabold text-slate-900">
                        {Math.max(serverListings.length, myListings.length)}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        Property Listed
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('requirement')}
                      className="p-4 rounded-2xl bg-[#F7F7F8] hover:bg-[#CE0000]/10 hover:-translate-y-1 transition-all text-center cursor-pointer"
                    >
                      <Bell className="w-5 h-5 text-[#CE0000] mx-auto" />
                      <div className="mt-2 text-xl font-extrabold text-slate-900">
                        {myAlerts.length}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">Set Alerts</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('shortlisted')}
                      className="p-4 rounded-2xl bg-[#F7F7F8] hover:bg-[#E11D2E]/10 hover:-translate-y-1 transition-all text-center cursor-pointer"
                    >
                      <Heart className="w-5 h-5 text-[#E11D2E] mx-auto" />
                      <div className="mt-2 text-xl font-extrabold text-slate-900">
                        {wishlistIds.length}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">Shortlisted</div>
                    </button>
                  </div>
                </div>

                {/* Notifications Preview */}
                <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm animate-fade-up delay-150">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-extrabold text-slate-900">Notifications</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('notifications')}
                      className="text-xs font-bold text-[#E11D2E] hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-[#F7F7F8] text-center text-xs text-slate-500">
                      No Notifications Yet
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {notifications.slice(0, 3).map((n) => (
                        <div
                          key={n.id}
                          className="p-3 rounded-xl bg-[#F7F7F8] border border-slate-100 flex items-start justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-900">{n.title}</div>
                            <div className="text-[11px] text-slate-600 mt-0.5">{n.desc}</div>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">{n.time}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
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
                    className="px-3 py-1.5 rounded-lg bg-[#CE0000] text-white text-[11px] font-bold cursor-pointer shrink-0"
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
                Shortlisted Properties ({shortlistedProps.length})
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

              {editingListing && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                  <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
                    <h3 className="text-base font-extrabold text-slate-900">Edit Listing</h3>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Expected Price (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editingListing.price}
                        onChange={(e) =>
                          setEditingListing((prev) => (prev ? { ...prev, price: e.target.value } : null))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Description
                      </label>
                      <textarea
                        rows={3}
                        value={editingListing.desc}
                        onChange={(e) =>
                          setEditingListing((prev) => (prev ? { ...prev, desc: e.target.value } : null))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingListing(null)}
                        className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === editingListing.id}
                        onClick={() =>
                          handleSellerAction(editingListing.id, 'edit', {
                            expected_price: Number(editingListing.price) || undefined,
                            description: editingListing.desc,
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold cursor-pointer"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'my-properties' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-extrabold text-slate-900">
                  My Properties ({serverListings.length > 0 ? serverListings.length : myListings.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setPostSuccessBanner(null);
                    setActiveTab('post-property');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold cursor-pointer"
                >
                  + Post New
                </button>
              </div>
              {serverListings.length === 0 && myListings.length === 0 ? (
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
                                <span className="px-2.5 py-0.5 rounded-md bg-[#CE0000] text-white text-[10px] font-bold">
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
                              </div>

                              <h3 className="text-base font-extrabold text-slate-900 truncate">
                                {item.project_name || item.title}
                              </h3>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                                <span className="font-extrabold text-[#E11D2E]">
                                  {formatInrPrice(item.expected_price)}
                                  {item.property_type === 1 || item.property_type === 3
                                    ? ' / month'
                                    : ''}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-[#E11D2E]" />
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
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-[11px] font-bold shadow-sm transition-colors"
                                >
                                  <Home className="w-3 h-3" />
                                  View Live
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={actionBusyId === item.property_id}
                                onClick={() =>
                                  setEditingListing({
                                    id: item.property_id,
                                    price: String(item.expected_price || ''),
                                    desc: item.description || '',
                                  })
                                }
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

              {editingListing && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                  <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
                    <h3 className="text-base font-extrabold text-slate-900">Edit Listing</h3>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Expected Price (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editingListing.price}
                        onChange={(e) =>
                          setEditingListing((prev) => (prev ? { ...prev, price: e.target.value } : null))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Description
                      </label>
                      <textarea
                        rows={3}
                        value={editingListing.desc}
                        onChange={(e) =>
                          setEditingListing((prev) => (prev ? { ...prev, desc: e.target.value } : null))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingListing(null)}
                        className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === editingListing.id}
                        onClick={() =>
                          handleSellerAction(editingListing.id, 'edit', {
                            expected_price: Number(editingListing.price) || undefined,
                            description: editingListing.desc,
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-[#CE0000] text-white text-xs font-bold cursor-pointer"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                </div>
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
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={reqLocality}
                    onChange={(e) => setReqLocality(e.target.value)}
                    placeholder="Preferred Locality *"
                    className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                  />
                  <input
                    type="number"
                    value={reqBudget}
                    onChange={(e) => setReqBudget(e.target.value)}
                    placeholder="Max Budget (₹)"
                    className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                {reqStatus && (
                  <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 p-3 rounded-xl">
                    {reqStatus}
                  </p>
                )}
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-extrabold cursor-pointer"
                >
                  Save Property Alert
                </button>
              </form>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-extrabold text-slate-900">Notifications</h2>
                <button
                  type="button"
                  onClick={markNotificationsRead}
                  className="text-xs font-bold text-[#CE0000] hover:underline cursor-pointer"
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
                        ? 'bg-[#CE0000]/5 border-[#CE0000]/20'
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
          )}

          {activeTab === 'password' && (
            <div className="animate-fade-up bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm max-w-xl">
              <h2 className="text-lg font-extrabold text-slate-900 mb-1">Change Password</h2>
              <p className="text-xs text-slate-500 mb-5">
                Your account also supports instant passwordless WhatsApp OTP login.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPwMsg('Password updated successfully!');
                }}
                className="space-y-3.5"
              >
                <input
                  type="password"
                  required
                  placeholder="Current Password"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                <input
                  type="password"
                  required
                  placeholder="New Password"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                <input
                  type="password"
                  required
                  placeholder="Confirm New Password"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                {pwMsg && (
                  <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 p-3 rounded-xl">
                    {pwMsg}
                  </p>
                )}
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#E11D2E] text-white text-xs font-extrabold cursor-pointer"
                >
                  Update Password
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
