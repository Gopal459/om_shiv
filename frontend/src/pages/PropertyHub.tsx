import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Building2,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Eye,
  Edit,
  Trash2,
  RotateCcw,
  UserCheck,
  Tag,
  AlertCircle,
  ExternalLink,
  MapPin,
  Check,
  X,
  Phone,
  PhoneCall,
  MessageSquare,
  RefreshCw,
  EyeOff,
  ShieldCheck,
  MoreVertical,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import PropertyForm from './PropertyForm';
import { getStoredUser, hasPermission, hasSubmenuAccess } from '../utils/permissions';

interface StaffMember {
  id: number;
  employee_id: string;
  name: string;
  role_name?: string | null;
  role_code?: string | null;
}

interface ConfirmActionState {
  property: PropertyItem;
  actionType: 'LIVE' | 'OFFLINE' | 'SOLD' | 'DELETE' | 'RESTORE';
  title: string;
  description: string;
  confirmLabel: string;
  payload: Record<string, number | string>;
  successMsg: string;
}

interface PropertyItem {
  property_id: number;
  propertyid_no: string;
  property_type: number;
  looking_type: number;
  looking_subcat_type: number;
  title: string;
  expected_price: number;
  city_id: number;
  sublocality_address?: string;
  location?: string;
  street_no?: string;
  nearby_area?: string;
  pincode?: string;
  location_lat?: string;
  location_long?: string;
  full_address?: string;
  area?: string;
  area_unit?: number;
  plot_front?: string | null;
  plot_depth?: string | null;
  plot_size?: string | null;
  width_facing_road?: string;
  facing?: number;
  source_owner_name?: string;
  source_owner_mobile?: string;
  owner_mobile_masked?: boolean;
  verified_status: number;
  is_active: number;
  sold_status: number;
  recyclebin_status: number;
  assigned_user_id: number;
  live_request_sent: number;
  delete_request_sent: number;
  sold_request_sent: number;
  created_date?: string;
  expiarydate?: string | null;
  placement?: 'ALWAYSTOP' | 'TOP' | 'NORMAL' | string;
  images?: string;
  hide_images?: number;
  can_verify?: boolean;
  can_assign?: boolean;
  can_manage_lifecycle?: boolean;
}

const ALWAR_PRIME_LOCALITIES: string[] = [
  'Scheme No. 1',
  'Scheme No. 2',
  'Scheme No. 3',
  'Scheme No. 4',
  'Scheme No. 5',
  'Scheme No. 6',
  'Scheme No. 7',
  'Scheme No. 8',
  'Scheme No. 9',
  'Scheme No. 10',
  'Shivaji Park',
  'Vaishali Nagar',
  'Kala Kuan',
  'Aravali Vihar',
  'Malviya Nagar',
  'Shastri Nagar',
  'Lajpat Nagar',
  'Surya Nagar',
  'Budh Vihar',
  'Hasan Khan Mewati Nagar',
  'Motidungri',
  'Mannaka',
  'Daudpur',
  'Tijara Road',
  'Alwar Bypass',
  'Jaipur Road',
  'Road No. 2',
  'Station Road',
  'Bhagat Singh Circle',
  'Nangli Circle',
  'RIICO Industrial Area',
  'Matsya Industrial Area',
  'Tapukara',
  'Bhiwadi',
  'Neemrana',
  'Behror',
  'Tijara',
  'Ramgarh',
  'Rajgarh',
  'Kishangarh Bas',
  'Shahjahanpur',
];

const TAB_CONFIG: Record<string, { label: string; desc: string; badge: string; color: string }> = {
  new_assign: {
    label: 'New Seller Lead',
    desc: 'Fresh property submissions pending telephonic assignment and staff verification.',
    badge: 'Pending Intake',
    color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  },
  verify_live: {
    label: 'Verify & Live Inventory',
    desc: 'Active live inventory publicly accessible and visible to buyers on the portal.',
    badge: 'Portal Live',
    color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  },
  verification_done: {
    label: 'Verification Done',
    desc: 'Properties verified by field staff awaiting final live portal activation.',
    badge: 'Verified Queue',
    color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  },
  expired: {
    label: 'Expired Inventory',
    desc: 'Listings that reached the end of their listing validity period (30/90 days).',
    badge: 'Listing Expired',
    color: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
  },
  deleted: {
    label: 'Delete Inventory (Recycle Bin)',
    desc: 'Properties soft-deleted or with active deletion requests; can be restored or purged.',
    badge: 'Trash Bin',
    color: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
  },
  sold: {
    label: 'Sold Inventory (Sold Queue)',
    desc: 'Successfully transacted and sold properties closed by franchise or agents.',
    badge: 'Deal Closed',
    color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
  },
  request_live: {
    label: 'Request Live Inventory',
    desc: 'Listings submitted by external sellers/agents requesting portal live activation.',
    badge: 'Live Requests',
    color: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
  },
};

export const PropertyHub: React.FC = () => {
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Active Tab from query param (default: new_assign)
  const currentTab = searchParams.get('tab') || 'new_assign';
  const tabInfo = TAB_CONFIG[currentTab] || TAB_CONFIG.new_assign;

  const currentUser = getStoredUser();
  const canPostProperty = hasPermission(currentUser, 'properties', 'post_listing');
  const canVerifyProperty = hasPermission(currentUser, 'properties', 'verify');
  const canApproveProperty = hasPermission(currentUser, 'properties', 'approve_reject');
  const canRecycleProperty = hasPermission(currentUser, 'properties', 'recycle_bin');

  // View state: 'LIST' | 'CREATE' | 'EDIT'
  const [viewMode, setViewMode] = useState<'LIST' | 'CREATE' | 'EDIT'>('LIST');
  const [editingId, setEditingId] = useState<number | null>(null);

  // Data State
  const [items, setItems] = useState<PropertyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [availableAreas, setAvailableAreas] = useState<string[]>(ALWAR_PRIME_LOCALITIES);
  const [showAllAreas, setShowAllAreas] = useState(false);
  const [page, setPage] = useState(1);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Quick Action Modal (Staff Assignment)
  const [assignModalProp, setAssignModalProp] = useState<PropertyItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState<number>(0);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [verifyModalProp, setVerifyModalProp] = useState<any | null>(null);
  const [verifyChecks, setVerifyChecks] = useState({
    ownerContact: false,
    locationVerified: false,
    areaConfirmed: false,
    priceRealistic: false,
    photosGenuine: false,
    ownershipDocs: false,
  });
  const [verifyNotes, setVerifyNotes] = useState('');
  const [detailModalProp, setDetailModalProp] = useState<PropertyItem | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    prop: PropertyItem;
    top: number;
    bottom: number;
    right: number;
    openUpward: boolean;
  } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleClose = () => setOpenMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  // Fetch active staff members from DB
  const fetchStaff = useCallback(async () => {
    setLoadingStaff(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/admin/staff', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data: StaffMember[] = await res.json();
      if (Array.isArray(data)) {
        setStaffList(data);
        setSelectedStaffId((prev) => (prev > 0 ? prev : data[0]?.id || 0));
      }
    } catch {
      // Keep empty list on transient error
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  // Fetch properties from backend
  const fetchProperties = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('access_token');
      const q = new URLSearchParams({
        tab: currentTab,
        page: String(page),
        limit: '20',
      });
      if (search.trim()) q.append('search', search.trim());
      if (areaFilter.trim()) q.append('area', areaFilter.trim());

      const res = await fetch(`/v1/properties/hub?${q.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to fetch properties');
      const data = await res.json();
      setItems(data.items || []);
      setTotal(data.total || 0);
      if (Array.isArray(data.available_areas) && data.available_areas.length > 0) {
        setAvailableAreas(data.available_areas);
      } else {
        setAvailableAreas(ALWAR_PRIME_LOCALITIES);
      }
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Error fetching properties' });
    } finally {
      setLoading(false);
    }
  }, [currentTab, search, areaFilter, page]);

  useEffect(() => {
    fetchProperties();
  }, [fetchProperties]);

  const handleTabChange = (newTab: string) => {
    setSearchParams({ tab: newTab });
    setPage(1);
    setViewMode('LIST');
    setEditingId(null);
  };

  const handleQuickStatusChange = async (propertyId: number, statusPayload: any, successMsg: string) => {
    setUpdatingStatus(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/properties/tbl/${propertyId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(statusPayload),
      });
      if (!res.ok) {
        let errMsg = 'Status update failed';
        try {
          const errData = await res.json();
          if (errData?.detail) errMsg = String(errData.detail);
        } catch {
          // keep default
        }
        throw new Error(errMsg);
      }
      setNotification({ type: 'success', message: successMsg });
      fetchProperties();
      setAssignModalProp(null);
      setConfirmAction(null);
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Status update error' });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const getCallableDigits = (mobile?: string, isMasked?: boolean): string | null => {
    if (!mobile || isMasked || /[xX*]/.test(mobile)) return null;
    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) return null;
    return digits;
  };

  const buildTelHref = (digits: string) =>
    digits.length === 10 ? `tel:+91${digits}` : `tel:+${digits}`;

  const buildWhatsAppHref = (digits: string) =>
    digits.length === 10 ? `https://wa.me/91${digits}` : `https://wa.me/${digits}`;

  const getPropertyAddress = (prop: PropertyItem): string => {
    if (prop.full_address && prop.full_address.trim()) return prop.full_address.trim();
    const parts: string[] = [];
    const addUnique = (val?: string | null) => {
      const s = (val || '').trim();
      if (!s || s === '0') return;
      if (parts.some((p) => p.toLowerCase().includes(s.toLowerCase()))) return;
      const filtered = parts.filter((p) => !s.toLowerCase().includes(p.toLowerCase()));
      parts.length = 0;
      parts.push(...filtered, s);
    };
    addUnique(prop.street_no);
    addUnique(prop.sublocality_address);
    addUnique(prop.location);
    addUnique(prop.nearby_area);
    if (prop.pincode && /^\d{6}$/.test(prop.pincode.trim())) addUnique(prop.pincode);
    return parts.length > 0 ? parts.join(', ') : 'Alwar, Rajasthan';
  };

  const FACING_LABELS: Record<number, string> = {
    1: 'East',
    2: 'West',
    3: 'North',
    4: 'South',
    5: 'North-East',
    6: 'North-West',
    7: 'South-East',
    8: 'South-West',
  };

  const AREA_UNIT_LABELS: Record<number, string> = {
    1: 'Sq.Ft',
    2: 'Gaj (Sq.Yd)',
    3: 'Gaj (Sq.Yd)',
    4: 'Sq.Meter',
    5: 'Acre',
    6: 'Bigha',
  };

  const formatPrice = (price: number) => {
    if (!price) return '₹ 0';
    if (price >= 10000000) return `₹ ${Number((price / 10000000).toFixed(2))} Crore`;
    if (price >= 100000) return `₹ ${Number((price / 100000).toFixed(2))} Lakh`;
    return `₹ ${price.toLocaleString('en-IN')}`;
  };

  if (viewMode === 'CREATE') {
    return (
      <PropertyForm
        onBack={() => setViewMode('LIST')}
        onSuccess={() => {
          setViewMode('LIST');
          fetchProperties();
          setNotification({ type: 'success', message: 'Property created successfully!' });
        }}
      />
    );
  }

  if (viewMode === 'EDIT' && editingId) {
    return (
      <PropertyForm
        propertyId={editingId}
        onBack={() => {
          setViewMode('LIST');
          setEditingId(null);
        }}
        onSuccess={() => {
          setViewMode('LIST');
          setEditingId(null);
          fetchProperties();
          setNotification({ type: 'success', message: 'Property updated successfully!' });
        }}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Notifications */}
      {notification && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-sm animate-slide-down ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
              : 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button onClick={() => setNotification(null)} className="p-1 hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Banner & Add Property CTA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border ${tabInfo.color}`}
            >
              {tabInfo.badge} ({total})
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {tabInfo.label}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            {tabInfo.desc}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchProperties}
            disabled={loading}
            className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
            title="Refresh List"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canPostProperty && (
            <button
              type="button"
              onClick={() => setViewMode('CREATE')}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-bold text-xs shadow-md shadow-rose-500/20 flex items-center gap-2 transition-all"
            >
              <Plus className="w-4 h-4" />
              Add Inventory
            </button>
          )}
        </div>
      </div>

      {/* Permission-Filtered Tab Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-200 dark:border-slate-800">
        {Object.entries(TAB_CONFIG)
          .filter(([tabKey]) => {
            const legacyFallbacks: Record<string, string[]> = {
              new_assign: ['view_all', 'post_listing'],
              verify_live: ['view_all', 'verify', 'approve_reject'],
              verification_done: ['view_all', 'verify'],
              expired: ['view_all'],
              deleted: ['recycle_bin'],
              sold: ['view_all'],
              request_live: ['view_all', 'approve_reject'],
            };
            return hasSubmenuAccess(
              currentUser,
              'properties',
              `menu_${tabKey}`,
              legacyFallbacks[tabKey] || ['view_all']
            );
          })
          .map(([tabKey, config]) => {
          const isActive = currentTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => handleTabChange(tabKey)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 ${
                isActive
                  ? 'bg-[#CE0000] text-white shadow-sm shadow-[#CE0000]/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isActive ? 'bg-white' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              ></span>
              {config.label}
            </button>
          );
        })}
      </div>

      {/* Search and Area-Wise Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* General Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by Property ID (e.g. OP-2026-00001), Owner Name, Mobile, or Project..."
              className="w-full pl-10 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-rose-500"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Dedicated Area / Locality Filter */}
          <div className="relative sm:w-80">
            <MapPin className="w-4 h-4 absolute left-3.5 top-3 text-rose-500" />
            <input
              type="text"
              list="inventory-area-suggestions"
              value={areaFilter}
              onChange={(e) => {
                setAreaFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by Area (e.g. Budh Vihar, Tijara Road)..."
              className="w-full pl-10 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <datalist id="inventory-area-suggestions">
              {availableAreas.map((areaName) => (
                <option key={areaName} value={areaName} />
              ))}
            </datalist>
            {areaFilter && (
              <button
                type="button"
                onClick={() => {
                  setAreaFilter('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-rose-500"
                title="Clear area filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {(search || areaFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setAreaFilter('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-400 font-bold hover:bg-rose-100 whitespace-nowrap cursor-pointer"
            >
              Clear All
            </button>
          )}
        </div>

        {/* Quick Alwar Prime Locality Filter Chips */}
        {availableAreas.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100 dark:border-slate-800/80">
            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" />
              Alwar Areas:
            </span>
            <button
              type="button"
              onClick={() => {
                setAreaFilter('');
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                !areaFilter.trim()
                  ? 'bg-[#CE0000] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              All Areas
            </button>
            {(showAllAreas ? availableAreas : availableAreas.slice(0, 14)).map((areaName) => {
              const active = areaFilter.trim().toLowerCase() === areaName.toLowerCase();
              return (
                <button
                  key={areaName}
                  type="button"
                  onClick={() => {
                    setAreaFilter(active ? '' : areaName);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#CE0000] text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400'
                  }`}
                >
                  {areaName}
                </button>
              );
            })}
            {availableAreas.length > 14 && (
              <button
                type="button"
                onClick={() => setShowAllAreas((prev) => !prev)}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                {showAllAreas ? 'Show Less' : `+${availableAreas.length - 14} More Areas`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Property Inventory Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-16 text-center">
            <div className="animate-spin w-8 h-8 border-4 border-rose-500 border-t-transparent rounded-full mx-auto mb-3"></div>
            <p className="text-xs text-slate-400">Loading {tabInfo.label}...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Building2 className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              No Inventory in {tabInfo.label}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              There are currently no listings in this status queue. Click Add Inventory to register a new unit.
            </p>
            <button
              onClick={() => setViewMode('CREATE')}
              className="mt-2 px-4 py-2 rounded-lg bg-[#CE0000] text-white text-xs font-bold hover:bg-[#A60000] transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Inventory
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Property ID & Title</th>
                  <th className="px-4 py-3.5">Type & Price</th>
                  <th className="px-4 py-3.5">Owner & Contact</th>
                  <th className="px-4 py-3.5">Property Address</th>
                  <th className="px-4 py-3.5">Status & Assignment</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {items.map((prop) => {
                  const typeLabel =
                    prop.property_type === 1 ? 'Rent' : prop.property_type === 2 ? 'Sale' : 'PG';
                  const callableDigits = getCallableDigits(
                    prop.source_owner_mobile,
                    prop.owner_mobile_masked
                  );
                  return (
                    <tr
                      key={prop.property_id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* ID & Title */}
                      <td className="px-5 py-4">
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => setDetailModalProp(prop)}
                            className="font-mono font-extrabold text-slate-900 dark:text-white hover:text-[#CE0000] dark:hover:text-rose-400 block text-left cursor-pointer"
                            title="View Full Inventory Details & Address"
                          >
                            {prop.propertyid_no}
                          </button>
                          <span className="text-slate-600 dark:text-slate-300 font-semibold block line-clamp-1">
                            {prop.title}
                          </span>
                        </div>
                      </td>

                      {/* Type & Price */}
                      <td className="px-4 py-4">
                        <div className="space-y-1">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {typeLabel}
                          </span>
                          <div className="font-bold text-rose-600 dark:text-rose-400">
                            {formatPrice(prop.expected_price)}
                          </div>
                        </div>
                      </td>

                      {/* Owner & Contact */}
                      <td className="px-4 py-4">
                        <div className="space-y-0.5">
                          <span className="text-slate-900 dark:text-white font-semibold block">
                            {prop.source_owner_name || 'N/A'}
                          </span>
                          {callableDigits ? (
                            <a
                              href={buildTelHref(callableDigits)}
                              className="text-emerald-600 dark:text-emerald-400 hover:underline text-[11px] inline-flex items-center gap-1 font-mono font-bold"
                              title={`Call ${prop.source_owner_name || 'Seller'}`}
                            >
                              <Phone className="w-3 h-3" />
                              {prop.source_owner_mobile}
                            </a>
                          ) : (
                            <span
                              className="text-slate-400 text-[11px] flex items-center gap-1 font-mono"
                              title={
                                prop.owner_mobile_masked
                                  ? 'Phone number is visible only to the assigned salesperson / manager'
                                  : undefined
                              }
                            >
                              <Phone className="w-3 h-3 text-slate-400" />
                              {prop.source_owner_mobile || 'N/A'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Property Address */}
                      <td className="px-4 py-4">
                        <div className="text-slate-700 dark:text-slate-300 text-[11px] max-w-xs space-y-1">
                          <div className="flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-rose-500 mt-0.5" />
                            <span className="whitespace-normal break-words leading-snug font-medium">
                              {getPropertyAddress(prop)}
                            </span>
                          </div>
                          {prop.location_lat && prop.location_long && (
                            <a
                              href={`https://www.google.com/maps?q=${encodeURIComponent(prop.location_lat)},${encodeURIComponent(prop.location_long)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline pl-5"
                            >
                              <ExternalLink className="w-2.5 h-2.5" />
                              Open on Google Maps
                            </a>
                          )}
                        </div>
                      </td>

                      {/* Status & Assignment */}
                      <td className="px-4 py-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {prop.recyclebin_status === 1 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 border border-rose-500/20">
                                Deleted
                              </span>
                            ) : prop.is_active === 1 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                Live
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/10 text-slate-500 border border-slate-500/20">
                                Offline
                              </span>
                            )}
                            {prop.verified_status === 1 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-600 border border-blue-500/20">
                                Verified
                              </span>
                            )}
                            {prop.sold_status === 1 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-600 border border-purple-500/20">
                                Sold
                              </span>
                            )}
                            {prop.sold_status === 2 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 border border-rose-500/20">
                                Expired
                              </span>
                            )}
                            {(canApproveProperty || canVerifyProperty || canPostProperty) ? (
                              <select
                                value={(prop.placement || 'NORMAL').toUpperCase()}
                                onChange={(e) => {
                                  const nextPlacement = e.target.value;
                                  handleQuickStatusChange(
                                    prop.property_id,
                                    { placement: nextPlacement },
                                    `Placement set to ${nextPlacement === 'ALWAYSTOP' ? 'Always Top' : nextPlacement === 'TOP' ? 'Top' : 'Normal'} for ${prop.propertyid_no}.`
                                  );
                                }}
                                title="Listing Placement Priority (Always Top > Top > Normal)"
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                <option value="NORMAL">Normal</option>
                                <option value="TOP">Top</option>
                                <option value="ALWAYSTOP">Always Top</option>
                              </select>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 border border-amber-500/20">
                                {prop.placement === 'ALWAYSTOP' ? 'Always Top' : prop.placement === 'TOP' ? 'Top' : 'Normal'}
                              </span>
                            )}
                          </div>
                          {prop.expiarydate && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              Valid till {new Date(prop.expiarydate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 flex items-center gap-1">
                            <UserCheck className="w-3 h-3 text-slate-400" />
                            {prop.assigned_user_id > 0
                              ? (() => {
                                  const assigned = staffList.find((s) => s.id === prop.assigned_user_id);
                                  return assigned
                                    ? `Assigned: ${assigned.name}`
                                    : `Assigned (User #${prop.assigned_user_id})`;
                                })()
                              : 'Unassigned Staff'}
                          </div>
                        </div>
                      </td>

                      {/* Actions (Three-Dots Dropdown Menu) */}
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (openMenu?.prop.property_id === prop.property_id) {
                                setOpenMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const openUpward = window.innerHeight - rect.bottom < 320;
                              setOpenMenu({
                                prop,
                                top: rect.bottom + 6,
                                bottom: window.innerHeight - rect.top + 6,
                                right: Math.max(12, window.innerWidth - rect.right),
                                openUpward,
                              });
                            }}
                            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                              openMenu?.prop.property_id === prop.property_id
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title="Actions"
                            aria-label="Property actions"
                            aria-expanded={openMenu?.prop.property_id === prop.property_id}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {total > 20 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-xs">
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Showing <span className="font-bold text-slate-900 dark:text-white">{(page - 1) * 20 + 1}</span>–
                  <span className="font-bold text-slate-900 dark:text-white">{Math.min(page * 20, total)}</span> of{' '}
                  <span className="font-bold text-slate-900 dark:text-white">{total}</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono text-slate-500">
                    Page {page} / {Math.max(1, Math.ceil(total / 20))}
                  </span>
                  <button
                    type="button"
                    disabled={page * 20 >= total || loading}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Three-Dots Row Action Dropdown */}
      {openMenu && (() => {
        const prop = openMenu.prop;
        const menuCallableDigits = getCallableDigits(
          prop.source_owner_mobile,
          prop.owner_mobile_masked
        );
        const assignedStaff = prop.assigned_user_id > 0
          ? staffList.find((s) => s.id === prop.assigned_user_id)
          : null;

        return (
          <div
            onClick={(e) => e.stopPropagation()}
            style={
              openMenu.openUpward
                ? { bottom: openMenu.bottom, right: openMenu.right }
                : { top: openMenu.top, right: openMenu.right }
            }
            className="fixed z-50 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 text-xs overflow-hidden animate-scale-up"
          >
            <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="font-mono font-extrabold text-[11px] text-slate-900 dark:text-white truncate">
                {prop.propertyid_no}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {prop.source_owner_name || prop.title}
              </div>
            </div>

            <div className="py-1">
              {/* View Full Details & Address */}
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setDetailModalProp(prop);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-left transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4 shrink-0 text-[#CE0000]" />
                <span>View Full Details & Address</span>
              </button>

              {/* Call & WhatsApp Seller */}
              {menuCallableDigits ? (
                <>
                  <a
                    href={buildTelHref(menuCallableDigits)}
                    onClick={() => setOpenMenu(null)}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold transition-colors"
                  >
                    <PhoneCall className="w-4 h-4 shrink-0" />
                    <span className="truncate">Call Seller</span>
                  </a>
                  <a
                    href={buildWhatsAppHref(menuCallableDigits)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setOpenMenu(null)}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/40 font-semibold transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span className="truncate">WhatsApp Seller</span>
                  </a>
                </>
              ) : prop.source_owner_mobile ? (
                <div
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                  title="Only the assigned salesperson / manager can view & call this seller"
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span className="truncate">Call Seller (Assigned Only)</span>
                </div>
              ) : null}

              {/* 7-Step Verification */}
              {canVerifyProperty && prop.verified_status !== 1 && (
                (prop.can_verify ?? true) ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setVerifyChecks({
                        ownerContact: false,
                        locationVerified: false,
                        areaConfirmed: false,
                        priceRealistic: false,
                        photosGenuine: false,
                        ownershipDocs: false,
                      });
                      setVerifyNotes('');
                      setVerifyModalProp(prop);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold text-left transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>7-Step Verification</span>
                  </button>
                ) : (
                  <div
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                    title={
                      prop.assigned_user_id > 0
                        ? `Assigned to ${assignedStaff ? assignedStaff.name : `User #${prop.assigned_user_id}`} — only the assigned salesperson can verify`
                        : 'Unassigned property — must be assigned to you before verification'
                    }
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {prop.assigned_user_id > 0
                        ? `Verify (${assignedStaff ? assignedStaff.name : 'Assigned Only'})`
                        : 'Verify (Assign First)'}
                    </span>
                  </div>
                )
              )}

              {/* Assign Staff */}
              {(canVerifyProperty || canApproveProperty) && (prop.can_assign ?? true) && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setSelectedStaffId(
                      prop.assigned_user_id > 0
                        ? prop.assigned_user_id
                        : staffList[0]?.id || 0
                    );
                    setAssignModalProp(prop);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-left transition-colors cursor-pointer"
                >
                  <UserCheck className="w-4 h-4 shrink-0 text-slate-500" />
                  <span>Assign Staff / Telecaller</span>
                </button>
              )}

              {/* Quick Live / Offline */}
              {canApproveProperty && prop.recyclebin_status !== 1 && (prop.is_active === 0 ? (
                prop.verified_status === 1 && (prop.can_manage_lifecycle ?? true) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setConfirmAction({
                        property: prop,
                        actionType: 'LIVE',
                        title: 'Make Property Live on Portal?',
                        description: `Are you sure you want to publish ${prop.propertyid_no} (${prop.title}) live on the Propira portal?`,
                        confirmLabel: 'Yes, Make Live',
                        payload: { is_active: 1 },
                        successMsg: `Property ${prop.propertyid_no} is now LIVE on portal!`,
                      });
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold text-left transition-colors cursor-pointer"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Make Live on Portal</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setConfirmAction({
                      property: prop,
                      actionType: 'OFFLINE',
                      title: 'Set Property Offline?',
                      description: `Are you sure you want to take ${prop.propertyid_no} (${prop.title}) offline from the portal?`,
                      confirmLabel: 'Yes, Set Offline',
                      payload: { is_active: 0 },
                      successMsg: `Property ${prop.propertyid_no} set to Offline.`,
                    });
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold text-left transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span>Set Offline</span>
                </button>
              ))}

              {/* Mark as Sold */}
              {(canApproveProperty || canVerifyProperty) && (prop.can_manage_lifecycle ?? true) && prop.sold_status !== 1 && prop.recyclebin_status !== 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setConfirmAction({
                      property: prop,
                      actionType: 'SOLD',
                      title: 'Mark Property as Sold?',
                      description: `Mark ${prop.propertyid_no} (${prop.title}) as Sold? It will immediately go offline from the portal and move to Sold Properties.`,
                      confirmLabel: 'Yes, Mark as Sold',
                      payload: { sold_status: 1, is_active: 0 },
                      successMsg: `Property ${prop.propertyid_no} marked as Sold and taken offline.`,
                    });
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 font-semibold text-left transition-colors cursor-pointer"
                >
                  <Tag className="w-4 h-4 shrink-0" />
                  <span>Mark as Sold</span>
                </button>
              )}

              {/* Toggle Hide / Show Images */}
              {canApproveProperty && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    handleQuickStatusChange(
                      prop.property_id,
                      { hide_images: prop.hide_images ? 0 : 1 },
                      prop.hide_images
                        ? `Images are now visible on website for ${prop.propertyid_no}.`
                        : `Images hidden on website for ${prop.propertyid_no} (shows Request Photos).`
                    );
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-left transition-colors cursor-pointer"
                >
                  {prop.hide_images ? (
                    <Eye className="w-4 h-4 shrink-0 text-purple-500" />
                  ) : (
                    <EyeOff className="w-4 h-4 shrink-0 text-slate-500" />
                  )}
                  <span>{prop.hide_images ? 'Show Images on Website' : 'Hide Images on Website'}</span>
                </button>
              )}

              {/* Edit Details */}
              {(canPostProperty || canVerifyProperty) && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    navigate(`/properties/${prop.property_id}/edit`, {
                      state: { from: `/properties?tab=${currentTab}` },
                    });
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-semibold text-left transition-colors cursor-pointer"
                >
                  <Edit className="w-4 h-4 shrink-0" />
                  <span>Edit Inventory</span>
                </button>
              )}
            </div>

            {/* Delete / Restore */}
            {canRecycleProperty && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                {prop.recyclebin_status === 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setConfirmAction({
                        property: prop,
                        actionType: 'RESTORE',
                        title: 'Restore Property?',
                        description: `Are you sure you want to restore ${prop.propertyid_no} (${prop.title}) from the Recycle Bin?`,
                        confirmLabel: 'Yes, Restore',
                        payload: { recyclebin_status: 0, delete_request_sent: 0 },
                        successMsg: `Property ${prop.propertyid_no} restored from Recycle Bin!`,
                      });
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold text-left transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Restore Property</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setConfirmAction({
                        property: prop,
                        actionType: 'DELETE',
                        title: 'Move Property to Recycle Bin?',
                        description: `Are you sure you want to delete ${prop.propertyid_no} (${prop.title})? It will be moved to the Recycle Bin.`,
                        confirmLabel: 'Yes, Delete Property',
                        payload: { recyclebin_status: 1, delete_request_sent: 1, is_active: 0 },
                        successMsg: `Property ${prop.propertyid_no} moved to Recycle Bin.`,
                      });
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold text-left transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Move to Recycle Bin</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Inventory Full Details & Address Modal (accessible to all staff including salespersons) */}
      {detailModalProp && (() => {
        const dp = detailModalProp;
        const dpDigits = getCallableDigits(dp.source_owner_mobile, dp.owner_mobile_masked);
        const dpAssigned = dp.assigned_user_id > 0
          ? staffList.find((s) => s.id === dp.assigned_user_id)
          : null;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setDetailModalProp(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-lg w-full p-6 space-y-4 animate-scale-up max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <span className="font-mono text-xs font-extrabold text-[#CE0000]">
                    {dp.propertyid_no}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {dp.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalProp(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Property Address Highlight Box */}
              <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/50 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  Property Address
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white whitespace-normal break-words leading-relaxed">
                  {getPropertyAddress(dp)}
                </p>
                {dp.street_no && dp.street_no !== '0' && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Unit / Plot No.:</span> {dp.street_no}
                  </p>
                )}
                {dp.nearby_area && dp.nearby_area !== '0' && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Nearby Landmark:</span> {dp.nearby_area}
                  </p>
                )}
                {dp.location_lat && dp.location_long && (
                  <a
                    href={`https://www.google.com/maps?q=${encodeURIComponent(dp.location_lat)},${encodeURIComponent(dp.location_long)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline pt-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open Location on Google Maps
                  </a>
                )}
              </div>

              {/* Key Property Details Grid */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Property Rate</span>
                  <span className="font-extrabold text-rose-600 dark:text-rose-400 text-sm">
                    {formatPrice(dp.expected_price)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Area</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {dp.area && dp.area !== '0'
                      ? `${dp.area} ${AREA_UNIT_LABELS[dp.area_unit || 1] || 'Sq.Ft'}`
                      : 'N/A'}
                  </span>
                </div>
                {(dp.plot_size || (dp.plot_front && dp.plot_depth)) && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Plot Dimensions</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {dp.plot_size || `${dp.plot_front} × ${dp.plot_depth}`} ft
                    </span>
                  </div>
                )}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Facing & Road</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {dp.facing && FACING_LABELS[dp.facing] ? FACING_LABELS[dp.facing] : 'N/A'}
                    {dp.width_facing_road && dp.width_facing_road !== '0'
                      ? ` • ${dp.width_facing_road} ft Road`
                      : ''}
                  </span>
                </div>
              </div>

              {/* Seller Contact & Assignment */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Seller & Assignment</span>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {dp.source_owner_name || 'N/A'}
                    {dp.source_owner_mobile ? (
                      <span className="ml-2 font-mono text-slate-500 dark:text-slate-400">
                        {dp.source_owner_mobile}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {dpAssigned ? `Assigned: ${dpAssigned.name}` : dp.assigned_user_id > 0 ? `Assigned (User #${dp.assigned_user_id})` : 'Unassigned'}
                  </div>
                </div>
                {dpDigits && (
                  <div className="flex items-center gap-2">
                    <a
                      href={buildTelHref(dpDigits)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      Call
                    </a>
                    <a
                      href={buildWhatsAppHref(dpDigits)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                {(canPostProperty || canVerifyProperty) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailModalProp(null);
                      navigate(`/properties/${dp.property_id}/edit`, {
                        state: { from: `/properties?tab=${currentTab}` },
                      });
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    Edit Inventory
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailModalProp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Staff Assignment Modal */}
      {assignModalProp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-rose-500" />
                Assign Staff / Telecaller
              </h3>
              <button
                onClick={() => setAssignModalProp(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Assign property{' '}
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {assignModalProp.propertyid_no}
              </span>{' '}
              to an operational staff member for follow-up and verification.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Select Telecaller / Staff Member
              </label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(Number(e.target.value))}
                disabled={loadingStaff || staffList.length === 0}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:ring-2 focus:ring-rose-500"
              >
                {loadingStaff ? (
                  <option value={0}>Loading staff members...</option>
                ) : staffList.length === 0 ? (
                  <option value={0}>No active staff found</option>
                ) : (
                  staffList.map((staff) => (
                    <option key={staff.id} value={staff.id}>
                      {staff.name} ({staff.role_name || staff.role_code || 'Staff'} - {staff.employee_id})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignModalProp(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus || !selectedStaffId}
                onClick={() => {
                  const chosen = staffList.find((s) => s.id === selectedStaffId);
                  handleQuickStatusChange(
                    assignModalProp.property_id,
                    { assigned_user_id: selectedStaffId },
                    `Property successfully assigned to ${chosen ? chosen.name : `Staff #${selectedStaffId}`}`
                  );
                }}
                className="px-5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                {updatingStatus ? 'Assigning...' : 'Confirm Assignment'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Confirm Action Modal (Make Live / Offline / Delete / Restore) */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {confirmAction.actionType === 'DELETE' ? (
                  <Trash2 className="w-5 h-5 text-rose-500" />
                ) : confirmAction.actionType === 'OFFLINE' ? (
                  <AlertCircle className="w-5 h-5 text-amber-500" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                )}
                {confirmAction.title}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmAction.description}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() =>
                  handleQuickStatusChange(
                    confirmAction.property.property_id,
                    confirmAction.payload,
                    confirmAction.successMsg
                  )
                }
                className={`px-5 py-2 rounded-xl text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50 ${
                  confirmAction.actionType === 'DELETE'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : confirmAction.actionType === 'OFFLINE'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {updatingStatus ? 'Processing...' : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 7-Step Property Verification Checklist Modal */}
      {verifyModalProp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-lg w-full p-6 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                7-Step Property Verification
              </h3>
              <button
                type="button"
                onClick={() => setVerifyModalProp(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-900 dark:text-white">{verifyModalProp.propertyid_no}</span> —{' '}
              {verifyModalProp.title}
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                { key: 'ownerContact', label: 'Step 1: Owner / Seller telephonic contact confirmed' },
                { key: 'locationVerified', label: 'Step 2: City, locality & address verified' },
                { key: 'areaConfirmed', label: 'Step 3: Super / Plot area & unit dimensions confirmed' },
                { key: 'priceRealistic', label: 'Step 4: Expected price & purpose (Sale/Rent/PG) realistic' },
                { key: 'photosGenuine', label: 'Step 5: Photos genuine & watermark-free' },
                { key: 'ownershipDocs', label: 'Step 6: Ownership / legal documents & UIT/RERA status checked' },
              ].map((step) => (
                <label
                  key={step.key}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={verifyChecks[step.key as keyof typeof verifyChecks]}
                    onChange={(e) =>
                      setVerifyChecks((prev) => ({ ...prev, [step.key]: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-200">{step.label}</span>
                </label>
              ))}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Step 7: Verification Notes *
                </label>
                <textarea
                  rows={2}
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Enter telephonic / document verification remarks..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setVerifyModalProp(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  updatingStatus ||
                  !Object.values(verifyChecks).every(Boolean) ||
                  !verifyNotes.trim()
                }
                onClick={async () => {
                  const target = verifyModalProp;
                  setVerifyModalProp(null);
                  await handleQuickStatusChange(
                    target.property_id,
                    {
                      verified_status: 1,
                      document_submit: 1,
                      verification_description: verifyNotes.trim(),
                    },
                    `Property ${target.propertyid_no} passed 7-Step Verification!`
                  );
                }}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                {updatingStatus ? 'Verifying...' : 'Complete 7-Step Verification'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PropertyHub;
