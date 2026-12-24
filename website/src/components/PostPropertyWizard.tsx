'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';
import {
  API_BASE,
  fetchAddressAutocomplete,
  formatInrPrice,
  parseApiError,
  resolveAddressGeocode,
  resolveImageUrl,
  type AddressAutocompleteSuggestion,
} from '@/lib/api';

const PURPOSE_OPTIONS = [
  { id: 2, label: 'Sale' },
  { id: 1, label: 'Rent' },
  { id: 3, label: 'Paying Guest (PG)' },
] as const;

const CATEGORY_OPTIONS = [
  { id: 1, label: 'Residential' },
  { id: 2, label: 'Commercial' },
  { id: 3, label: 'Agriculture' },
  { id: 4, label: 'Industrial' },
] as const;

// Spec Section 2 codes preserved verbatim
const PROPERTY_TYPES_BY_CATEGORY: Record<
  number,
  { id: string; subcatId: number; label: string }[]
> = {
  1: [
    { id: 'res_apt', subcatId: 1, label: 'Apartment/Flat /Builder Floor' },
    { id: 'res_house', subcatId: 2, label: 'Independent House' },
    { id: 'res_plot', subcatId: 3, label: 'Plot/Land' },
  ],
  2: [
    { id: 'com_shop', subcatId: 6, label: 'Shops/Showroom' },
    { id: 'com_office', subcatId: 5, label: 'Office/Space' },
    { id: 'com_plot', subcatId: 7, label: 'Plot/Land' },
  ],
  3: [
    { id: 'agr_land', subcatId: 8, label: 'Agricultural Land' },
    { id: 'agr_farm', subcatId: 9, label: 'Farmhouse' },
  ],
  4: [
    { id: 'ind_plot', subcatId: 11, label: 'Industrial Plot' },
    { id: 'ind_wh', subcatId: 10, label: 'Warehouse' },
    { id: 'ind_cold', subcatId: 12, label: 'Cold Storage' },
    { id: 'ind_fact', subcatId: 13, label: 'Factory' },
  ],
};

const SUBCATEGORIES_BY_PROP_TYPE: Record<string, string[]> = {
  res_apt: [
    'Flat',
    'Apartment',
    'Independent Floor',
    'Studio',
    'Service Apartment',
    'Penthouse',
    'Builder Floor',
  ],
  res_house: ['Independent House', 'Villa', 'Kothi / Bungalow', 'Duplex'],
  res_plot: ['Plot', 'Land', 'UIT Approved Plot', 'Gated Colony Plot', 'Corner Plot'],
  com_shop: ['Shop', 'Showroom', 'Highway Commercial / Dhaba', 'Petrol Pump Site'],
  com_office: ['Office', 'Space', 'Hotel / Resort / Marriage Garden', 'School / Hospital / Institutional'],
  com_plot: ['Plot', 'Land', 'Highway Commercial Plot', 'Institutional Land'],
  agr_land: ['Agricultural / Kheti Land', 'Orchard / Nursery', 'Highway Farm Land'],
  agr_farm: ['Farmhouse', 'Weekend Retreat / Resort'],
  ind_plot: ['Industrial Plot', 'RIICO Plot', 'Logistics / Transport Plot'],
  ind_wh: ['Warehouse', 'Godown / Logistics Park', 'RIICO Industrial Shed'],
  ind_cold: ['Cold Storage', 'Agro Processing Unit'],
  ind_fact: ['Factory', 'RIICO Manufacturing Unit'],
};

const FACING_OPTIONS = [
  { id: 1, label: 'East' },
  { id: 2, label: 'West' },
  { id: 3, label: 'North' },
  { id: 4, label: 'South' },
  { id: 5, label: 'North-East' },
  { id: 6, label: 'North-West' },
  { id: 7, label: 'South-East' },
  { id: 8, label: 'South-West' },
];

const FLOORING_OPTIONS = [
  { id: 1, label: 'Tiles' },
  { id: 2, label: 'Wood' },
  { id: 3, label: 'Marble' },
  { id: 4, label: 'Granite' },
  { id: 5, label: 'Cement' },
];

const OWNERSHIP_OPTIONS = [
  { id: 1, label: 'Agreement' },
  { id: 2, label: 'Registry' },
  { id: 3, label: 'Society Patta' },
  { id: 4, label: 'Agriculture Patta' },
  { id: 5, label: 'UIT' },
  { id: 6, label: 'RHB' },
  { id: 7, label: 'RIICO' },
  { id: 8, label: 'Registry by Builder' },
  { id: 9, label: 'Other' },
];

function getAmenitiesForPropType(propId: string): string[] {
  if (propId === 'res_apt') {
    return [
      'Power Backup',
      'Water Supply',
      'Lift',
      'Park',
      'Own Parking',
      'Visitor Parking',
      'Intercom',
      'Security',
      'Club House',
      'Swimming Pool',
      'Gym',
      'Gated Society',
    ];
  }
  if (propId === 'res_house') {
    // Spec 5.2: Do NOT show lift or swimming pool
    return ['Power Backup', 'Water Supply', 'Park', 'Parking', 'Intercom', 'Security', 'Club House', 'Gated Society'];
  }
  if (propId === 'res_plot' || propId === 'com_plot') {
    // Spec 5.3 / 6.2: Remove club house, swimming pool, gym
    return ['Electricity Connection', 'Water Supply', 'Park', 'Parking', 'Security', 'Gated Colony'];
  }
  if (propId === 'com_shop' || propId === 'com_office') {
    return ['Power Backup', 'Water Supply', 'Lift', 'Own Parking', 'Visitor Parking', 'Intercom', 'Security'];
  }
  if (propId === 'agr_land') {
    return ['Electricity Connection', 'Water Supply'];
  }
  if (propId === 'agr_farm') {
    return ['Water Supply', 'Power Backup', 'Park', 'Parking', 'Security', 'Club House', 'Swimming Pool', 'Gated'];
  }
  if (propId === 'ind_fact') {
    return ['Power Backup', 'Water Supply', 'Lift', 'Park', 'Parking', 'Security'];
  }
  return ['Electricity Connection', 'Water Supply', 'Power Backup', 'Parking', 'Security'];
}

const inputCls =
  'w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]';

const Label: React.FC<{ text: string; required?: boolean }> = ({ text, required }) => (
  <label className="block text-xs font-bold text-slate-700 mb-1.5">
    {text}
    {required && <span className="text-[#D7191F] ml-0.5">*</span>}
  </label>
);

export interface EditablePropertyData {
  property_id: number;
  propertyid_no?: string;
  property_type?: number;
  looking_type?: number;
  looking_subcat_type?: number;
  project_name?: string | null;
  city?: string | null;
  locality?: string | null;
  location?: string | null;
  location_lat?: string | null;
  location_long?: string | null;
  expected_price?: number | null;
  noof_bhk?: number | null;
  baathroom?: number | null;
  balcony?: number | null;
  room?: number | null;
  kitchen?: number | null;
  noof_floors?: number | null;
  property_which_floors?: string | null;
  area?: string | null;
  carpet_area?: string | null;
  area_unit?: number | null;
  furnished_type?: string | null;
  flooring?: number | null;
  facing?: number | null;
  corner?: number | null;
  property_ownership?: number | null;
  transaction_type?: number | null;
  possession_status?: number | null;
  boundary?: number | null;
  width_facing_road?: string | null;
  shade?: string | null;
  amenities?: string | null;
  images?: string[] | string | null;
  description?: string | null;
  is_exclusive?: number | boolean | null;
  hide_owner_phone?: number | boolean | null;
  source_type?: number | null;
  rentalallow_forid?: string | null;
}

function resolveInitialPropType(lookingType: number, subcatId: number): { propTypeId: string; subCategory: string } {
  if (subcatId === 4) {
    return { propTypeId: 'res_apt', subCategory: 'Builder Floor' };
  }
  const list = PROPERTY_TYPES_BY_CATEGORY[lookingType] || PROPERTY_TYPES_BY_CATEGORY[1];
  const found = list.find((p) => p.subcatId === subcatId) || list[0];
  const subList = SUBCATEGORIES_BY_PROP_TYPE[found.id];
  return {
    propTypeId: found.id,
    subCategory: subList ? subList[0] : found.label,
  };
}

const PROPIRA_DRAFT_KEY = 'propira_post_property_draft_v1';

export const PostPropertyWizard: React.FC<{
  onCompleted?: (refCode?: string) => void;
  onViewMyProperties?: () => void;
  editProperty?: EditablePropertyData | null;
  onCancelEdit?: () => void;
}> = ({ onCompleted, onViewMyProperties, editProperty, onCancelEdit }) => {
  const { user, token, loginSuccess, addListing } = useAuth();
  const isEditMode = Boolean(editProperty);

  const initialCat = editProperty ? (editProperty.property_type === 3 ? 1 : Number(editProperty.looking_type) || 1) : 1;
  const initialResolved = editProperty
    ? resolveInitialPropType(initialCat, Number(editProperty.looking_subcat_type) || 1)
    : { propTypeId: 'res_apt', subCategory: 'Apartment' };

  const initialImages = (() => {
    if (!editProperty?.images) return [];
    const arr = Array.isArray(editProperty.images)
      ? editProperty.images
      : String(editProperty.images).split(',').map((s) => s.trim()).filter(Boolean);
    return arr.map((url) => ({
      url,
      preview: resolveImageUrl(url),
      sizeKb: 0,
      format: 'saved',
      storage: 'server',
    }));
  })();

  const [step, setStep] = useState<'step1' | 'otp' | 'step2' | 'step3' | 'done'>('step1');
  const [hasDraft, setHasDraft] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(isEditMode);

  // Step 1 state
  const [purpose, setPurpose] = useState<number>(editProperty?.property_type || 2);
  const [category, setCategory] = useState<number>(initialCat);
  const [propTypeId, setPropTypeId] = useState<string>(initialResolved.propTypeId);
  const [subCategory, setSubCategory] = useState<string>(initialResolved.subCategory);
  const [isExclusive, setIsExclusive] = useState<boolean>(Boolean(editProperty?.is_exclusive));
  const [agreeTerms, setAgreeTerms] = useState<boolean>(Boolean(editProperty));
  const [whatsappConsent, setWhatsappConsent] = useState<boolean>(false);
  const [aiFillText, setAiFillText] = useState('');
  const [aiFillBusy, setAiFillBusy] = useState(false);
  const [aiFillMsg, setAiFillMsg] = useState<string | null>(null);
  const aiFillBaseTextRef = useRef('');
  const skipNextAreaUnitResetRef = useRef(false);
  const [hideOwnerPhone, setHideOwnerPhone] = useState<boolean>(Boolean(editProperty?.hide_owner_phone));
  const [sourceType, setSourceType] = useState<number>(Number(editProperty?.source_type) || 2); // 2=Owner, 1=Agent, 3=Builder

  // Guest OTP Gate
  const [guestName, setGuestName] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpResendIn, setOtpResendIn] = useState(0);

  useEffect(() => {
    if (otpResendIn <= 0) return;
    const t = window.setTimeout(() => setOtpResendIn((v) => v - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpResendIn]);

  // Step 2 dynamic details
  const [projectName, setProjectName] = useState(editProperty?.project_name || '');
  const [city, setCity] = useState(editProperty?.city || 'Alwar');
  const [locality, setLocality] = useState(editProperty?.locality || '');
  const [addressState, setAddressState] = useState('');
  const [pincode, setPincode] = useState('');
  const [lat, setLat] = useState(editProperty?.location_lat || '');
  const [lng, setLng] = useState(editProperty?.location_long || '');
  const [localitySuggestions, setLocalitySuggestions] = useState<AddressAutocompleteSuggestion[]>([]);
  const [localityLoading, setLocalityLoading] = useState(false);
  const [showLocalityDropdown, setShowLocalityDropdown] = useState(false);
  const localityPickedRef = useRef(false);
  const localityBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (localityPickedRef.current) {
      localityPickedRef.current = false;
      return;
    }
    const trimmed = locality.trim();
    if (trimmed.length < 2) {
      setLocalitySuggestions([]);
      setLocalityLoading(false);
      return;
    }
    const controller = new AbortController();
    setLocalityLoading(true);
    const timer = window.setTimeout(() => {
      fetchAddressAutocomplete(trimmed, city, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setLocalitySuggestions(res.suggestions || []);
        })
        .catch(() => {
          if (!controller.signal.aborted) setLocalitySuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLocalityLoading(false);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [locality, city]);

  useEffect(() => {
    if (!showLocalityDropdown) return;
    const onOutside = (e: MouseEvent) => {
      if (localityBoxRef.current && !localityBoxRef.current.contains(e.target as Node)) {
        setShowLocalityDropdown(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [showLocalityDropdown]);

  const handleSelectLocalitySuggestion = async (item: AddressAutocompleteSuggestion) => {
    const primary = item.main_text || item.description.split(',')[0]?.trim() || item.description;
    localityPickedRef.current = true;
    setLocality(primary);
    setShowLocalityDropdown(false);
    setLocalitySuggestions([]);

    const resolved = await resolveAddressGeocode(item.place_id || undefined, item.description);
    if (resolved) {
      if (resolved.city) setCity(resolved.city);
      if (resolved.state) setAddressState(resolved.state);
      if (resolved.pincode) setPincode(resolved.pincode);
      if (resolved.lat) setLat(resolved.lat);
      if (resolved.lng) setLng(resolved.lng);
    }
  };
  const [expectedPrice, setExpectedPrice] = useState(
    editProperty?.expected_price ? String(editProperty.expected_price) : ''
  );
  const [priceMode, setPriceMode] = useState<'total' | 'per_gaj' | 'per_sqft' | 'per_bigha'>('total');
  const [ratePerUnit, setRatePerUnit] = useState('');
  const [bhk, setBhk] = useState(editProperty?.noof_bhk ? String(editProperty.noof_bhk) : '');
  const [rooms, setRooms] = useState(editProperty?.room ? String(editProperty.room) : '');
  const [kitchen, setKitchen] = useState(editProperty?.kitchen ? String(editProperty.kitchen) : '');
  const [bathrooms, setBathrooms] = useState(editProperty?.baathroom ? String(editProperty.baathroom) : '');
  const [balconies, setBalconies] = useState(editProperty?.balcony ? String(editProperty.balcony) : '');
  const [totalFloors, setTotalFloors] = useState(editProperty?.noof_floors ? String(editProperty.noof_floors) : '');
  const [floorNo, setFloorNo] = useState(editProperty?.property_which_floors || '');
  const [superArea, setSuperArea] = useState(editProperty?.area && editProperty.area !== '0' ? String(editProperty.area) : '');
  const [carpetArea, setCarpetArea] = useState(
    editProperty?.carpet_area && editProperty.carpet_area !== '0' ? String(editProperty.carpet_area) : ''
  );
  const defaultAreaUnitForProp = (propId: string): string => {
    if (propId === 'agr_land') return '6'; // Bigha
    if (propId === 'res_plot' || propId === 'com_plot' || propId === 'ind_plot' || propId === 'agr_farm') return '2'; // Gaj (Sq.Yd.)
    return '1'; // Sq.Ft.
  };
  const [areaUnit, setAreaUnit] = useState(
    editProperty?.area_unit ? String(editProperty.area_unit) : defaultAreaUnitForProp(initialResolved.propTypeId)
  );
  const [furnishing, setFurnishing] = useState(
    editProperty?.furnished_type && editProperty.furnished_type !== '0' ? editProperty.furnished_type : ''
  );
  const [flooring, setFlooring] = useState(editProperty?.flooring ? String(editProperty.flooring) : '');
  const [facing, setFacing] = useState(editProperty?.facing ? String(editProperty.facing) : '');
  const [corner, setCorner] = useState(editProperty?.corner ? String(editProperty.corner) : '0');
  const [ownership, setOwnership] = useState(
    editProperty?.property_ownership ? String(editProperty.property_ownership) : ''
  );
  const [transactionType, setTransactionType] = useState(
    editProperty?.transaction_type ? String(editProperty.transaction_type) : '2'
  );
  const [possession, setPossession] = useState(
    editProperty?.possession_status ? String(editProperty.possession_status) : '1'
  );
  const [dimensions, setDimensions] = useState('');
  const [boundary, setBoundary] = useState(
    editProperty?.boundary != null && String(editProperty.boundary) !== '' ? String(editProperty.boundary) : ''
  );
  const [roadWidth, setRoadWidth] = useState(
    editProperty?.width_facing_road && editProperty.width_facing_road !== '0' ? String(editProperty.width_facing_road) : ''
  );
  const [shed, setShed] = useState(editProperty?.shade || 'Yes');
  const [storageCapacity, setStorageCapacity] = useState('');
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    editProperty?.amenities
      ? String(editProperty.amenities).split(',').map((s) => s.trim()).filter(Boolean)
      : []
  );
  const [description, setDescription] = useState(editProperty?.description || '');
  const [uploadedPhotos, setUploadedPhotos] = useState<
    { url: string; preview: string; sizeKb: number; format: string; storage: string }[]
  >(initialImages);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  // PG & Rent fields
  const [pgName, setPgName] = useState('');
  const [pgGender, setPgGender] = useState('3');
  const [pgRoomType, setPgRoomType] = useState('3');
  const [pgFood, setPgFood] = useState('1');
  const [pgSharing, setPgSharing] = useState('2');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [maintenancePerMonth, setMaintenancePerMonth] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [preferredTenants, setPreferredTenants] = useState('Any');
  const [petsAllowed, setPetsAllowed] = useState('No');
  const [nonVegAllowed, setNonVegAllowed] = useState('Yes');

  const [submitting, setSubmitting] = useState(false);
  const [quickSubmitPending, setQuickSubmitPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [draftPropertyId, setDraftPropertyId] = useState<number | null>(null);
  const [draftCode, setDraftCode] = useState<string | null>(null);
  const skipNextDraftSaveRef = useRef(false);

  const clearDraft = () => {
    skipNextDraftSaveRef.current = true;
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(PROPIRA_DRAFT_KEY);
      } catch {}
    }
    setHasDraft(false);
    setDraftPropertyId(null);
    setDraftCode(null);
    setStep('step1');
    setPurpose(2);
    setCategory(1);
    setPropTypeId('res_flat');
    setSubCategory('Flat');
    setSourceType(2);
    setIsExclusive(false);
    setHideOwnerPhone(false);
    setProjectName('');
    setCity('Alwar');
    setLocality('');
    setLat('');
    setLng('');
    setExpectedPrice('');
    setPriceMode('total');
    setRatePerUnit('');
    setBhk('');
    setRooms('');
    setKitchen('');
    setBathrooms('');
    setBalconies('');
    setTotalFloors('');
    setFloorNo('');
    setSuperArea('');
    setCarpetArea('');
    setAreaUnit('1');
    setFurnishing('');
    setFlooring('');
    setOwnership('');
    setFacing('');
    setTransactionType('2');
    setPossession('1');
    setRoadWidth('');
    setBoundary('');
    setCorner('');
    setDimensions('');
    setDescription('');
    setSelectedAmenities([]);
    setUploadedPhotos((prev) => {
      prev.forEach((p) => {
        if (p.preview?.startsWith('blob:')) URL.revokeObjectURL(p.preview);
      });
      return [];
    });
    setUploadingPhotos(false);
    setPgName('');
    setSecurityDeposit('');
    setMaintenancePerMonth('');
    setAiFillText('');
    setAiFillMsg(null);
    setError(null);
  };

  // Restore draft on mount (create mode only)
  useEffect(() => {
    if (isEditMode || typeof window === 'undefined') {
      setDraftHydrated(true);
      return;
    }
    try {
      const raw = localStorage.getItem(PROPIRA_DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          if (typeof d.purpose === 'number') setPurpose(d.purpose);
          if (typeof d.category === 'number') setCategory(d.category);
          if (typeof d.propTypeId === 'string') setPropTypeId(d.propTypeId);
          if (typeof d.subCategory === 'string') setSubCategory(d.subCategory);
          if (typeof d.sourceType === 'number') setSourceType(d.sourceType);
          if (typeof d.isExclusive === 'boolean') setIsExclusive(d.isExclusive);
          if (typeof d.hideOwnerPhone === 'boolean') setHideOwnerPhone(d.hideOwnerPhone);
          if (typeof d.projectName === 'string') setProjectName(d.projectName);
          if (typeof d.city === 'string') setCity(d.city);
          if (typeof d.locality === 'string') setLocality(d.locality);
          if (typeof d.expectedPrice === 'string') setExpectedPrice(d.expectedPrice);
          if (typeof d.bhk === 'string') setBhk(d.bhk);
          if (typeof d.bathrooms === 'string') setBathrooms(d.bathrooms);
          if (typeof d.balconies === 'string') setBalconies(d.balconies);
          if (typeof d.superArea === 'string') setSuperArea(d.superArea);
          if (typeof d.carpetArea === 'string') setCarpetArea(d.carpetArea);
          if (typeof d.areaUnit === 'string') setAreaUnit(d.areaUnit);
          if (typeof d.ownership === 'string') setOwnership(d.ownership);
          if (typeof d.facing === 'string') setFacing(d.facing);
          if (typeof d.description === 'string') setDescription(d.description);
          if (Array.isArray(d.selectedAmenities)) setSelectedAmenities(d.selectedAmenities);
          if (d.step === 'step2' || d.step === 'step3') {
            setStep(d.step);
          }
          setHasDraft(true);
        }
      }
    } catch {
      // ignore corrupt draft
    } finally {
      setDraftHydrated(true);
    }
  }, [isEditMode]);

  // Auto-save draft after every step/field update (create mode only)
  useEffect(() => {
    if (isEditMode || !draftHydrated || step === 'done' || typeof window === 'undefined') return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    const hasMeaningfulInput =
      step !== 'step1' ||
      Boolean(
        locality.trim() ||
          expectedPrice.trim() ||
          superArea.trim() ||
          projectName.trim() ||
          description.trim() ||
          uploadedPhotos.length > 0
      );
    if (!hasMeaningfulInput) {
      try {
        localStorage.removeItem(PROPIRA_DRAFT_KEY);
      } catch {}
      setHasDraft(false);
      return;
    }
    try {
      const payload = {
        step: step === 'otp' ? 'step1' : step,
        draftPropertyId,
        purpose,
        category,
        propTypeId,
        subCategory,
        sourceType,
        isExclusive,
        hideOwnerPhone,
        projectName,
        city,
        locality,
        expectedPrice,
        bhk,
        bathrooms,
        balconies,
        superArea,
        carpetArea,
        areaUnit,
        ownership,
        facing,
        description,
        selectedAmenities,
      };
      localStorage.setItem(PROPIRA_DRAFT_KEY, JSON.stringify(payload));
      setHasDraft(true);
    } catch {
      // ignore quota errors
    }
  }, [
    isEditMode,
    draftHydrated,
    step,
    draftPropertyId,
    purpose,
    category,
    propTypeId,
    subCategory,
    sourceType,
    isExclusive,
    hideOwnerPhone,
    projectName,
    city,
    locality,
    expectedPrice,
    bhk,
    bathrooms,
    balconies,
    superArea,
    carpetArea,
    areaUnit,
    ownership,
    facing,
    description,
    selectedAmenities,
    uploadedPhotos.length,
  ]);

  const availablePropTypes = PROPERTY_TYPES_BY_CATEGORY[category] || [];
  const selectedPropObj =
    availablePropTypes.find((p) => p.id === propTypeId) || availablePropTypes[0];
  const currentPropId = selectedPropObj?.id || 'res_apt';

  useEffect(() => {
    if (skipNextAreaUnitResetRef.current) {
      skipNextAreaUnitResetRef.current = false;
      return;
    }
    if (!isEditMode) {
      setAreaUnit(defaultAreaUnitForProp(currentPropId));
    }
  }, [currentPropId, isEditMode]);

  const isPlotType =
    purpose !== 3 &&
    (currentPropId === 'res_plot' ||
      currentPropId === 'com_plot' ||
      currentPropId === 'ind_plot' ||
      currentPropId === 'agr_land');

  const isIndustrialBuilding =
    purpose !== 3 &&
    (currentPropId === 'ind_wh' || currentPropId === 'ind_cold' || currentPropId === 'ind_fact');

  const isHouseOrFarm =
    purpose !== 3 && (currentPropId === 'res_house' || currentPropId === 'agr_farm');

  const isFlatOrCommercial =
    purpose !== 3 &&
    (currentPropId === 'res_apt' ||
      currentPropId === 'com_shop' ||
      currentPropId === 'com_office');

  const handleCategoryChange = (nextCat: number) => {
    setCategory(nextCat);
    const list = PROPERTY_TYPES_BY_CATEGORY[nextCat] || [];
    if (list[0]) {
      setPropTypeId(list[0].id);
      setAreaUnit(defaultAreaUnitForProp(list[0].id));
      const subList = SUBCATEGORIES_BY_PROP_TYPE[list[0].id];
      if (subList?.[0]) setSubCategory(subList[0]);
    }
    setSelectedAmenities([]);
  };

  const handlePropTypeChange = (nextPropTypeId: string) => {
    setPropTypeId(nextPropTypeId);
    setAreaUnit(defaultAreaUnitForProp(nextPropTypeId));
    const subList = SUBCATEGORIES_BY_PROP_TYPE[nextPropTypeId];
    if (subList?.[0]) setSubCategory(subList[0]);
    setSelectedAmenities([]);
  };

  const toggleAmenity = (am: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(am) ? prev.filter((x) => x !== am) : [...prev, am]
    );
  };

  const saveDraftToDb = async (
    activeUser?: { name?: string; mobile?: string; email?: string } | null,
    authToken?: string | null
  ) => {
    if (isEditMode) return;
    const u = activeUser ?? user;
    const tkn = authToken ?? token;
    const ownerMobileDigits = (u?.mobile || guestMobile || '').replace(/\D/g, '').slice(-10);
    if (ownerMobileDigits.length !== 10 && !tkn) return;

    const resolvedSubcatId =
      purpose === 3
        ? 1
        : currentPropId === 'res_apt' && subCategory === 'Builder Floor'
          ? 4
          : selectedPropObj?.subcatId ?? 1;
    const subLabel =
      purpose === 3
        ? 'Paying Guest (PG)'
        : SUBCATEGORIES_BY_PROP_TYPE[currentPropId]
          ? subCategory
          : selectedPropObj?.label || 'Property';

    try {
      const res = await fetch(`${API_BASE}/v1/public/properties/draft`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tkn ? { Authorization: `Bearer ${tkn}` } : {}),
        },
        body: JSON.stringify({
          property_id: draftPropertyId,
          property_type: purpose,
          looking_type: purpose === 3 ? 1 : category,
          looking_subcat_type: resolvedSubcatId,
          sub_category_label: subLabel,
          owner_name: u?.name || guestName.trim() || 'Property Owner',
          owner_mobile: ownerMobileDigits || undefined,
          owner_email: u?.email || undefined,
          project_name: projectName.trim() || pgName.trim() || undefined,
          city: city.trim() || 'Alwar',
          locality: locality.trim(),
          location_lat: lat.trim() || null,
          location_long: lng.trim() || null,
          noof_bhk: category !== 1 || isPlotType || purpose === 3 || subCategory === 'Studio' ? 0 : Number(bhk) || 0,
          baathroom: isPlotType || purpose === 3 || category === 2 ? 0 : Number(bathrooms) || 0,
          balcony: isPlotType || purpose === 3 || category === 2 ? 0 : Number(balconies) || 0,
          room: isHouseOrFarm || currentPropId === 'ind_fact' ? Number(rooms) || 0 : 0,
          kitchen: isHouseOrFarm ? Number(kitchen) || 0 : 0,
          total_floors: Number(totalFloors) || 0,
          floor_no: floorNo,
          area: superArea || '0',
          carpet_area: carpetArea || '0',
          area_unit: Number(areaUnit) || 1,
          furnishing: isPlotType ? null : (furnishing || null),
          flooring: Number(flooring) || 0,
          facing: Number(facing) || 0,
          corner: Number(corner) || 0,
          ownership: Number(ownership) || 0,
          transaction_type: Number(transactionType) || 2,
          possession_status: Number(possession) || 1,
          boundary: boundary !== '' ? Number(boundary) : 0,
          road_width: roadWidth.trim() || null,
          expected_price: Number(expectedPrice) || 0,
          description: description.trim() || null,
          source_type: sourceType,
          is_exclusive: isExclusive,
          hide_owner_phone: hideOwnerPhone,
          images: uploadedPhotos.map((p) => p.url).filter(Boolean),
        }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.property_id) setDraftPropertyId(Number(d.property_id));
        if (d.propertyid_no) setDraftCode(String(d.propertyid_no));
      }
    } catch {
      // ignore transient draft sync error
    }
  };

  const handleAiAutoFill = async (overrideText?: string) => {
    const q = (overrideText ?? aiFillText).trim();
    if (!q || q.length < 3) return;
    setAiFillBusy(true);
    setAiFillMsg(null);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/public/properties/ai-parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: q }),
      });
      if (!res.ok) throw new Error('AI Fill failed');
      const d = await res.json();
      const filledSummary: string[] = [];
      if (d.property_type === 1 || d.property_type === 2 || d.property_type === 3) {
        setPurpose(Number(d.property_type));
        const purposeLabels: Record<number, string> = { 1: 'Rent', 2: 'Sale', 3: 'PG' };
        filledSummary.push(purposeLabels[Number(d.property_type)]);
      }
      if (d.looking_type && [1, 2, 3, 4].includes(Number(d.looking_type))) {
        const lt = Number(d.looking_type);
        setCategory(lt);
        if (d.looking_subcat_type && Number(d.looking_subcat_type) > 0) {
          const resolved = resolveInitialPropType(lt, Number(d.looking_subcat_type));
          if (d.area_unit) {
            skipNextAreaUnitResetRef.current = true;
          }
          setPropTypeId(resolved.propTypeId);
          setSubCategory(d.sub_category_label || resolved.subCategory);
          filledSummary.push(d.sub_category_label || resolved.subCategory);
        } else {
          const catLabels: Record<number, string> = {
            1: 'Residential',
            2: 'Commercial',
            3: 'Agriculture',
            4: 'Industrial',
          };
          filledSummary.push(catLabels[lt]);
        }
      }
      if (d.noof_bhk != null && Number(d.noof_bhk) > 0) {
        setBhk(String(d.noof_bhk));
        filledSummary.push(`${d.noof_bhk} BHK`);
      }
      if (d.room != null && Number(d.room) > 0) setRooms(String(d.room));
      if (d.baathroom != null && Number(d.baathroom) > 0) setBathrooms(String(d.baathroom));
      if (d.balcony != null && Number(d.balcony) > 0) setBalconies(String(d.balcony));
      if (d.kitchen != null && Number(d.kitchen) > 0) setKitchen(String(d.kitchen));
      if (d.total_floors != null && Number(d.total_floors) > 0) setTotalFloors(String(d.total_floors));
      if (d.floor_no) setFloorNo(String(d.floor_no));
      const normalizedUnit =
        Number(d.area_unit) === 3 ? 2 : Number(d.area_unit) || 0;
      if (d.area) {
        setSuperArea(String(d.area));
        const unitLabels: Record<number, string> = {
          1: 'Sq.Ft.',
          2: 'Gaj (Sq.Yd.)',
          4: 'Sq.Meter',
          5: 'Acre',
          6: 'Bigha',
        };
        const unitText = normalizedUnit ? unitLabels[normalizedUnit] || '' : '';
        filledSummary.push(unitText ? `${d.area} ${unitText}` : String(d.area));
      }
      if (d.carpet_area) setCarpetArea(String(d.carpet_area));
      if (normalizedUnit && [1, 2, 4, 5, 6].includes(normalizedUnit)) {
        skipNextAreaUnitResetRef.current = true;
        setAreaUnit(String(normalizedUnit));
      }
      if (d.expected_price && Number(d.expected_price) > 0) {
        const rounded = Math.round(Number(d.expected_price));
        setExpectedPrice(String(rounded));
        filledSummary.push(formatInrPrice(rounded));
      }
      if (d.locality) {
        setLocality(String(d.locality));
        filledSummary.push(String(d.locality));
      }
      if (d.city && String(d.city).trim()) setCity(String(d.city).trim());
      if (d.project_name) setProjectName(String(d.project_name));
      if (d.road_width) setRoadWidth(String(d.road_width));
      if (d.boundary != null && Number(d.boundary) > 0) setBoundary(String(d.boundary));
      if (d.corner != null && Number(d.corner) > 0) setCorner(String(d.corner));
      if (d.furnishing) setFurnishing(String(d.furnishing));
      if (d.facing != null && Number(d.facing) > 0) setFacing(String(d.facing));
      if (d.ownership != null && Number(d.ownership) > 0) setOwnership(String(d.ownership));
      if (d.transaction_type != null && Number(d.transaction_type) > 0) setTransactionType(String(d.transaction_type));
      if (d.possession_status != null && Number(d.possession_status) > 0) setPossession(String(d.possession_status));
      if (Array.isArray(d.amenities) && d.amenities.length > 0) {
        setSelectedAmenities((prev) => Array.from(new Set([...prev, ...d.amenities.map(String)])));
      }
      if (d.description) setDescription(String(d.description));
      setAiFillMsg(
        filledSummary.length > 0
          ? `AI pre-filled: ${filledSummary.join(' · ')} — please verify all fields.`
          : 'No specific fields were detected — please mention details like area, locality, price, or property type.'
      );
    } catch {
      setAiFillMsg('Could not auto-fill right now. Please fill manually.');
    } finally {
      setAiFillBusy(false);
    }
  };

  const {
    isListening: aiMicListening,
    voiceLang: aiMicLang,
    setVoiceLang: setAiMicLang,
    voiceError: aiMicError,
    toggleVoiceInput: rawToggleAiMic,
  } = useAdvisorVoice({
    continuous: true,
    onTranscriptReady: (spoken) => {
      const combined = [aiFillBaseTextRef.current, spoken].filter(Boolean).join(' ').trim();
      aiFillBaseTextRef.current = combined;
      setAiFillText(combined);
      if (combined.length >= 3) {
        void handleAiAutoFill(combined);
      }
    },
    onInterimTranscript: (interim) => {
      if (interim) {
        const combined = [aiFillBaseTextRef.current, interim].filter(Boolean).join(' ').trim();
        setAiFillText(combined);
      }
    },
  });

  const toggleAiMic = () => {
    if (!aiMicListening) {
      aiFillBaseTextRef.current = aiFillText.trim();
    }
    rawToggleAiMic();
  };

  const submitQuickProperty = async (
    activeUser?: { name?: string; mobile?: string; email?: string } | null,
    activeToken?: string | null
  ) => {
    const u = activeUser ?? user;
    const authToken = activeToken ?? token;
    const ownerMobileDigits = (u?.mobile || guestMobile).replace(/\D/g, '').slice(-10);
    if (ownerMobileDigits.length !== 10 || !authToken) {
      setError('Please verify your 10-digit mobile number via OTP to submit.');
      return;
    }
    setError(null);
    setSubmitting(true);
    const ownerName = u?.name || guestName.trim() || 'Property Owner';
    const resolvedSubcatId =
      purpose === 3
        ? 1
        : currentPropId === 'res_apt' && subCategory === 'Builder Floor'
          ? 4
          : selectedPropObj?.subcatId ?? 1;
    const subLabel =
      purpose === 3
        ? 'Paying Guest (PG)'
        : SUBCATEGORIES_BY_PROP_TYPE[currentPropId]
          ? subCategory
          : selectedPropObj?.label || 'Property';
    const resolvedLocality = locality.trim() || 'Alwar';

    try {
      const res = await fetch(`${API_BASE}/v1/public/properties/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          property_type: purpose,
          looking_type: purpose === 3 ? 1 : category,
          looking_subcat_type: resolvedSubcatId,
          sub_category_label: subLabel,
          is_exclusive: isExclusive,
          hide_owner_phone: hideOwnerPhone,
          is_associate_listing: false,
          source_type: sourceType,
          whatsapp_opt_in: whatsappConsent,
          owner_name: ownerName,
          owner_mobile: ownerMobileDigits,
          owner_email: u?.email,
          project_name: `${subLabel} in ${resolvedLocality}`,
          city: city.trim() || 'Alwar',
          locality: resolvedLocality,
          state: addressState.trim() || null,
          pincode: pincode.trim() || null,
          location_lat: lat.trim() || null,
          location_long: lng.trim() || null,
          expected_price: Number(expectedPrice) || 0,
          quick_submit: true,
          draft_property_id: draftPropertyId,
          area: superArea || '0',
          area_unit: Number(areaUnit) || 1,
          noof_bhk: category !== 1 || isPlotType || purpose === 3 || subCategory === 'Studio' ? 0 : Number(bhk) || 0,
          road_width: roadWidth || null,
          boundary: Number(boundary) || 0,
          corner: Number(corner) || 0,
          description: description.trim() || null,
          ownership: Number(ownership) || 2,
          transaction_type: Number(transactionType) || 2,
          possession_status: Number(possession) || 1,
          images: [],
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit property.'));
      const data = await res.json();
      setSubmittedCode(data.propertyid_no);
      addListing({
        title: `${subLabel} in ${resolvedLocality}`,
        transactionType: purpose === 1 ? 'Rent' : purpose === 3 ? 'PG' : 'Sale',
        category: subLabel,
        locality: resolvedLocality,
        expectedPrice: 'Price on Request',
      });
      setQuickSubmitPending(false);
      clearDraft();
      setStep('done');
      if (onCompleted) onCompleted(data.propertyid_no);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const getPriceValidationError = (): string | null => {
    const minPrice = purpose === 2 ? 50000 : 1000;
    const purposeLabel = purpose === 2 ? 'Sale' : purpose === 3 ? 'PG' : 'Rent';
    const priceNum = Number(expectedPrice);
    if (!Number.isFinite(priceNum) || priceNum < minPrice) {
      return `Please enter a realistic Expected Price for ${purposeLabel} (minimum ₹${minPrice.toLocaleString('en-IN')}).`;
    }
    if (priceNum > 10_000_000_000) {
      return 'Expected price exceeds the maximum allowed limit (₹1,000 Cr).';
    }
    return null;
  };

  const validateStep1Essentials = (): string | null => {
    if (!locality.trim()) {
      return 'Please enter Locality / Colony.';
    }
    if (purpose !== 3) {
      const areaVal = parseFloat(superArea || '0');
      if (!superArea.trim() || !Number.isFinite(areaVal) || areaVal <= 0) {
        return 'Please enter a valid property Area (greater than 0).';
      }
      if (!areaUnit) {
        return 'Please select an Area Unit (e.g. Sq.Ft., Gaj, Bigha).';
      }
    }
    const priceErr = getPriceValidationError();
    if (priceErr) {
      return priceErr;
    }
    return null;
  };

  const handleStep1QuickSubmit = async () => {
    setError(null);
    const essentialsErr = validateStep1Essentials();
    if (essentialsErr) {
      setError(essentialsErr);
      return;
    }
    if (!agreeTerms) {
      setError('Please agree to Propira.com T&C, Privacy Policy & Cookie Policy to continue.');
      return;
    }
    if (!user) {
      setQuickSubmitPending(true);
      setStep('otp');
      return;
    }
    await submitQuickProperty(user, token);
  };

  const handleStep1Continue = () => {
    setError(null);
    const essentialsErr = validateStep1Essentials();
    if (essentialsErr) {
      setError(essentialsErr);
      return;
    }
    if (!agreeTerms) {
      setError('Please agree to Propira.com T&C, Privacy Policy & Cookie Policy to continue.');
      return;
    }
    setQuickSubmitPending(false);
    if (user) {
      setStep('step2');
    } else {
      setStep('otp');
    }
  };

  const sendGuestOtpRequest = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/v1/public/auth/whatsapp-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: guestMobile.trim(),
          mode: 'signup',
          full_name: guestName.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Failed to send WhatsApp OTP.'));
      const data = await res.json();
      setDevOtpHint(data.dev_otp || null);
      setOtpSent(true);
      setOtpResendIn(30);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendGuestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendGuestOtpRequest();
  };

  const handleVerifyGuestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/v1/public/auth/whatsapp-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: guestMobile.trim(),
          otp: otpCode.trim(),
          full_name: guestName.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Invalid OTP.'));
      const data = await res.json();
      loginSuccess(data.user, data.token);
      if (quickSubmitPending) {
        await submitQuickProperty(data.user, data.token);
      } else {
        setStep('step2');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const MAX_PHOTOS = 12;
    const rawFiles = Array.from(e.target.files || []);
    const remaining = Math.max(0, MAX_PHOTOS - uploadedPhotos.length);
    const files = rawFiles.slice(0, remaining);
    e.target.value = '';
    if (rawFiles.length > remaining) {
      setError(`Maximum ${MAX_PHOTOS} photos allowed (${remaining} slot${remaining === 1 ? '' : 's'} remaining).`);
    } else {
      setError(null);
    }
    if (files.length === 0) return;

    setUploadingPhotos(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 25000);
        let res: Response;
        try {
          res = await fetch(`${API_BASE}/v1/public/properties/upload-image`, {
            method: 'POST',
            body: fd,
            signal: controller.signal,
          });
        } catch (fetchErr: unknown) {
          if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
            throw new Error(`Upload timed out for ${file.name}. Please try a smaller image or retry.`);
          }
          throw fetchErr;
        } finally {
          window.clearTimeout(timeoutId);
        }
        if (!res.ok) {
          throw new Error(await parseApiError(res, `Failed to upload ${file.name}`));
        }
        const data = await res.json();
        const previewUrl = URL.createObjectURL(file);
        setUploadedPhotos((prev) => [
          ...prev,
          {
            url: data.url,
            preview: previewUrl,
            sizeKb: Math.max(1, Math.round((data.size || 0) / 1024)),
            format: (data.format || 'webp').toUpperCase(),
            storage: data.storage || 'r2',
          },
        ]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const removePhoto = (index: number) => {
    setUploadedPhotos((prev) => {
      const target = prev[index];
      if (target?.preview?.startsWith('blob:')) {
        URL.revokeObjectURL(target.preview);
      }
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!locality.trim()) {
      setError('Please enter property locality in Alwar.');
      return;
    }

    const ownerMobileDigits = (user?.mobile || guestMobile).replace(/\D/g, '').slice(-10);
    if (ownerMobileDigits.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!isEditMode) {
      const priceErr = getPriceValidationError();
      if (priceErr) {
        setError(priceErr);
        return;
      }
    } else if (expectedPrice.trim()) {
      const priceErr = getPriceValidationError();
      if (priceErr) {
        setError(priceErr);
        return;
      }
    }
    if (purpose !== 3 && (!superArea.trim() || parseFloat(superArea) <= 0)) {
      setError('Please enter property Area before submitting.');
      return;
    }
    if (superArea.trim() && !areaUnit) {
      setError('Please select an area unit (Sq.Ft., Gaj, Bigha, etc.).');
      return;
    }
    if (!isEditMode && uploadedPhotos.length < 1) {
      setError('Please upload at least 1 property photo.');
      return;
    }

    // Spec Section 11 Client Validations
    const supVal = parseFloat(superArea || '0');
    const carpVal = parseFloat(carpetArea || '0');
    if (supVal > 0 && carpVal > 0 && carpVal >= supVal) {
      setError('Carpet Area must be strictly less than Super Area.');
      return;
    }
    const tf = parseInt(totalFloors || '0', 10);
    const fn = parseInt(floorNo || '0', 10);
    if (isFlatOrCommercial && tf > 0 && fn > tf) {
      setError('Property Floor cannot be greater than Total Floors.');
      return;
    }

    setSubmitting(true);
    const ownerName = user?.name || guestName.trim() || 'Property Owner';
    const ownerMobile = ownerMobileDigits;
    const resolvedSubcatId =
      purpose === 3
        ? 1
        : currentPropId === 'res_apt' && subCategory === 'Builder Floor'
          ? 4
          : selectedPropObj?.subcatId ?? 1;
    const subLabel =
      purpose === 3
        ? 'Paying Guest (PG)'
        : SUBCATEGORIES_BY_PROP_TYPE[currentPropId]
          ? subCategory
          : selectedPropObj?.label || 'Property';

    try {
      const commonPayload = {
        property_type: purpose,
        looking_type: purpose === 3 ? 1 : category,
        looking_subcat_type: resolvedSubcatId,
        sub_category_label: subLabel,
        is_exclusive: isExclusive,
        hide_owner_phone: hideOwnerPhone,
        is_associate_listing: false,
        source_type: sourceType,
        whatsapp_opt_in: whatsappConsent,
        owner_name: ownerName,
        owner_mobile: ownerMobile,
        owner_email: user?.email,
        project_name: projectName.trim() || pgName.trim() || `${subLabel} in ${locality.trim()}`,
        city: city.trim() || 'Alwar',
        locality: locality.trim(),
        state: addressState.trim() || null,
        pincode: pincode.trim() || null,
        location_lat: lat.trim() || null,
        location_long: lng.trim() || null,
        noof_bhk: category !== 1 || isPlotType || purpose === 3 || subCategory === 'Studio' ? 0 : Number(bhk) || 0,
        baathroom: isPlotType || purpose === 3 || category === 2 ? 0 : Number(bathrooms) || 0,
        balcony: isPlotType || purpose === 3 || category === 2 ? 0 : Number(balconies) || 0,
        room: isHouseOrFarm || currentPropId === 'ind_fact' ? Number(rooms) || 0 : 0,
        kitchen: isHouseOrFarm ? Number(kitchen) || 0 : 0,
        total_floors: Number(totalFloors) || 0,
        floor_no: floorNo,
        area: superArea || '0',
        carpet_area: carpetArea || '0',
        area_unit: Number(areaUnit) || 1,
        furnishing: isPlotType ? null : (furnishing || null),
        flooring: Number(flooring) || 0,
        facing: Number(facing) || 0,
        corner: Number(corner) || 0,
        ownership: Number(ownership) || 0,
        transaction_type: Number(transactionType) || 2,
        possession_status: Number(possession) || 1,
        boundary: boundary !== '' ? Number(boundary) : 0,
        road_width: roadWidth.trim() || null,
        dimensions: dimensions.trim() || null,
        shed: isIndustrialBuilding || currentPropId === 'ind_plot' ? shed : null,
        storage_capacity_mt: currentPropId === 'ind_cold' ? storageCapacity.trim() || null : null,
        amenities: selectedAmenities.join(','),
        images: uploadedPhotos.map((p) => p.url),
        expected_price: Number(expectedPrice) || 0,
        draft_property_id: draftPropertyId,
        description: description.trim() || null,
        pg_name: pgName.trim() || null,
        pg_gender: Number(pgGender) || 3,
        pg_room_type: Number(pgRoomType) || 3,
        pg_food_option: Number(pgFood) || 1,
        pg_sharing: purpose === 3 ? pgSharing : null,
        security_deposit: purpose === 1 ? securityDeposit.trim() || null : null,
        maintenance_per_month: purpose === 1 ? maintenancePerMonth.trim() || null : null,
        available_from: purpose === 1 ? availableFrom.trim() || null : null,
        preferred_tenants: purpose === 1 ? preferredTenants : null,
        pets_allowed: purpose === 1 ? petsAllowed : null,
        non_veg_allowed: purpose === 1 ? nonVegAllowed : null,
      };

      if (isEditMode && editProperty) {
        const res = await fetch(`${API_BASE}/v1/public/my-properties/${editProperty.property_id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ action: 'edit', ...commonPayload }),
        });
        if (!res.ok) throw new Error(await parseApiError(res, 'Could not update property.'));
        if (onCompleted) onCompleted(editProperty.propertyid_no);
        return;
      }

      if (!token) {
        setError('Your session has expired. Please verify your mobile number via OTP again.');
        setStep('otp');
        return;
      }

      const res = await fetch(`${API_BASE}/v1/public/properties/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(commonPayload),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit property.'));
      const data = await res.json();
      setSubmittedCode(data.propertyid_no);

      addListing({
        title: projectName.trim() || pgName.trim() || `${subLabel} in ${locality.trim()}`,
        transactionType: purpose === 1 ? 'Rent' : purpose === 3 ? 'PG' : 'Sale',
        category: subLabel,
        locality: locality.trim(),
        expectedPrice: expectedPrice
          ? `₹ ${Number(expectedPrice).toLocaleString('en-IN')}`
          : 'Price on Request',
      });

      clearDraft();
      setStep('done');
      if (onCompleted) onCompleted(data.propertyid_no);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const amenitiesList = getAmenitiesForPropType(currentPropId);
  const currentStepNum = step === 'step1' || step === 'otp' ? 1 : step === 'step2' ? 2 : step === 'step3' ? 3 : 3;
  const progressPct = currentStepNum === 1 ? 33 : currentStepNum === 2 ? 66 : 100;

  const completeness = (() => {
    let score = 10; // Purpose & Category selected
    const missing: string[] = [];
    if (locality.trim().length >= 2) score += 15;
    else missing.push('Locality');

    if (Number(superArea) > 0) score += 15;
    else missing.push('Area');

    if (Number(expectedPrice) > 0) score += 15;
    else missing.push('Price');

    if ((projectName.trim() || pgName.trim()).length >= 2) score += 10;
    else missing.push('Title');

    if (lat.trim() && lng.trim()) score += 10;
    else missing.push('Map Pin');

    const hasSpecs = Boolean(
      Number(bhk) > 0 ||
        furnishing.trim() ||
        roadWidth.trim() ||
        Number(boundary) > 0 ||
        Number(corner) > 0 ||
        Number(facing) > 0 ||
        purpose === 3
    );
    if (hasSpecs) score += 10;
    else missing.push('Specifications');

    if (description.trim().length >= 20) score += 5;
    else missing.push('Description');

    if (uploadedPhotos.length > 0) score += 10;
    else missing.push('Photos');

    return { score: Math.min(score, 100), missing };
  })();

  const handleStep2Next = () => {
    setError(null);
    if (!locality.trim()) {
      setError('Please enter property locality in Alwar.');
      return;
    }
    if (purpose !== 3 && (!superArea.trim() || parseFloat(superArea) <= 0)) {
      setError('Please enter property Area to continue.');
      return;
    }
    if (superArea.trim() && !areaUnit) {
      setError('Please select an area unit (Sq.Ft., Gaj, Bigha, etc.).');
      return;
    }
    const supVal = parseFloat(superArea || '0');
    const carpVal = parseFloat(carpetArea || '0');
    if (supVal > 0 && carpVal > 0 && carpVal >= supVal) {
      setError('Carpet Area must be strictly less than Super Area.');
      return;
    }
    const tf = parseInt(totalFloors || '0', 10);
    const fn = parseInt(floorNo || '0', 10);
    if (isFlatOrCommercial && tf > 0 && fn > tf) {
      setError('Property Floor cannot be greater than Total Floors.');
      return;
    }
    setStep('step3');
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xl p-5 sm:p-8 animate-fade-up">
      {/* 3-Step Progress Bar + Draft Indicator */}
      {step !== 'done' && (
        <div className="mb-6 pb-4 border-b border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <div className="flex items-center gap-1.5 sm:gap-3 overflow-x-auto scrollbar-hide">
              {[
                { num: 1, label: 'Basic', target: 'step1' as const },
                { num: 2, label: 'Location & Details', target: 'step2' as const },
                { num: 3, label: 'Photos & Price', target: 'step3' as const },
              ].map((s) => {
                const active = currentStepNum === s.num;
                const done = currentStepNum > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    disabled={!done && !isEditMode}
                    onClick={() => {
                      if (done || isEditMode) setStep(s.target);
                    }}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                      active
                        ? 'text-[#D7191F]'
                        : done
                          ? 'text-emerald-700 cursor-pointer'
                          : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-extrabold ${
                        active
                          ? 'bg-[#D7191F] text-white'
                          : done
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {done ? '✓' : s.num}
                    </span>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
            {!isEditMode && (hasDraft || step !== 'step1') && (
              <button
                type="button"
                onClick={clearDraft}
                title="Clear saved draft and start a new property form"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#D7191F]/40 hover:bg-red-50 text-[11px] font-bold text-slate-600 hover:text-[#D7191F] cursor-pointer whitespace-nowrap transition-colors"
              >
                <X className="w-3 h-3" />
                <span>{draftCode ? `Clear Draft (${draftCode})` : 'Clear / Start Fresh'}</span>
              </button>
            )}
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#D7191F] to-[#D7191F] rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {/* Live Listing Completeness Score */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-600">Listing Completeness:</span>
              <span
                className={`px-2 py-0.5 rounded-full font-extrabold ${
                  completeness.score >= 80
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : completeness.score >= 55
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-red-50 text-[#D7191F] border border-red-200'
                }`}
              >
                {completeness.score}%
              </span>
            </div>
            {completeness.missing.length > 0 ? (
              <span className="text-[10px] text-slate-500">
                Add for 100%: {completeness.missing.slice(0, 4).join(', ')}
                {completeness.missing.length > 4 ? ` +${completeness.missing.length - 4} more` : ''}
              </span>
            ) : (
              <span className="text-[10px] font-bold text-emerald-700">
                100% Complete — Ready for faster buyer responses!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Step 1 */}
      {step === 'step1' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-5">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Post Your Property
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Step 1 of 3 — Basic purpose and property category (or use AI Fill)
              </p>
            </div>

            {/* AI Auto-Fill Bar (Row 18 / T8: English label + Mic with EN/HI toggle + Sq.Yd/Gaj support) */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#D7191F]/5 via-amber-50/60 to-white border border-[#D7191F]/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#D7191F]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Auto-Fill (describe your property or tap the mic)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiMicLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                  title="Switch voice language (English / Hindi)"
                  className="px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[10px] font-extrabold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {aiMicLang === 'en-IN' ? 'EN' : 'HI'}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 focus-within:border-[#D7191F]">
                  <input
                    type="text"
                    value={aiFillText}
                    onChange={(e) => setAiFillText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAiAutoFill();
                      }
                    }}
                    placeholder={
                      aiMicListening
                        ? 'Listening... tap mic again when finished speaking'
                        : 'e.g. "200 square yards plot Tijara Road Alwar 45 lakh"'
                    }
                    className="flex-1 py-2 text-xs bg-transparent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={toggleAiMic}
                    aria-label={aiMicListening ? 'Stop voice input' : 'Speak property details'}
                    title={aiMicListening ? 'Stop voice input' : 'Speak property details'}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition ${
                      aiMicListening
                        ? 'bg-[#D7191F] text-white animate-pulse'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-[#D7191F]'
                    }`}
                  >
                    {aiMicListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={aiFillBusy || aiFillText.trim().length < 3}
                  onClick={() => void handleAiAutoFill()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {aiFillBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-300" />}
                  <span>{aiFillBusy ? 'Filling...' : 'AI Fill'}</span>
                </button>
              </div>
              {aiMicError && (
                <p className="text-[11px] font-semibold text-[#D7191F]">{aiMicError}</p>
              )}
              {aiFillMsg && (
                <p className="text-[11px] font-semibold text-emerald-700">{aiFillMsg}</p>
              )}
            </div>

            <div>
              <Label text="Select Your Purpose" required />
              <div className="flex flex-wrap gap-2.5">
                {PURPOSE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPurpose(opt.id)}
                    className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      purpose === opt.id
                        ? 'bg-[#D7191F] text-white shadow-md scale-[1.02]'
                        : 'bg-slate-100 text-slate-700 hover:bg-[#D7191F]/10 hover:text-[#D7191F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {purpose === 3 && (
              <div className="p-4 rounded-2xl border border-[#D7191F]/25 bg-rose-50/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                    Dedicated PG Listing Form
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    Tailored for Boys, Girls &amp; Working Professionals PGs
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Enter your PG locality, monthly rent per bed, and continue to configure room sharing, meal plans, and house rules.
                </p>
              </div>
            )}

            {purpose !== 3 && (
              <>
                <div>
                  <Label text="Select Type of Your Property" required />
                  <div className="flex flex-wrap gap-2.5">
                    {CATEGORY_OPTIONS.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryChange(cat.id)}
                        className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          category === cat.id
                            ? 'bg-[#D7191F] text-white shadow-md scale-[1.02]'
                            : 'bg-slate-100 text-slate-700 hover:bg-[#D7191F]/10 hover:text-[#D7191F]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label text="Property Type" required />
                  <div className="flex flex-wrap gap-2.5">
                    {availablePropTypes.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => handlePropTypeChange(pt.id)}
                        className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          currentPropId === pt.id
                            ? 'bg-[#D7191F] text-white shadow-md scale-[1.02]'
                            : 'bg-slate-100 text-slate-700 hover:bg-[#D7191F]/10 hover:text-[#D7191F]'
                        }`}
                      >
                        {pt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {SUBCATEGORIES_BY_PROP_TYPE[currentPropId] && (
                  <div>
                    <Label text="Property Sub-Category" required />
                    <div className="flex flex-wrap gap-2.5">
                      {SUBCATEGORIES_BY_PROP_TYPE[currentPropId].map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setSubCategory(sc)}
                          className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            subCategory === sc
                              ? 'bg-[#D7191F] text-white shadow-md scale-[1.02]'
                              : 'bg-slate-100 text-slate-700 hover:bg-[#D7191F]/10 hover:text-[#D7191F]'
                          }`}
                        >
                          {sc}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Property Essentials (Above Consent Checkboxes) */}
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Property Essentials
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  Quick details to get started
                </span>
              </div>

              {/* 1. Posted By */}
              <div>
                <Label text="Posted By" />
                <div className="grid grid-cols-3 gap-2 mt-1.5">
                  {[
                    { id: 2, label: 'Owner' },
                    { id: 1, label: 'Agent' },
                    { id: 3, label: 'Builder' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSourceType(s.id)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        sourceType === s.id
                          ? 'bg-[#D7191F] border-[#D7191F] text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Locality / Colony (Google Places Autocomplete) & Area + Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div ref={localityBoxRef} className="relative">
                  <Label text="Locality / Colony" required />
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={locality}
                      onFocus={() => setShowLocalityDropdown(true)}
                      onChange={(e) => {
                        setLocality(e.target.value);
                        setShowLocalityDropdown(true);
                      }}
                      placeholder="e.g. Tijara Road, Scheme 2, MIA Alwar"
                      className={`${inputCls} bg-white pr-8`}
                    />
                    {localityLoading && (
                      <Loader2 className="w-3.5 h-3.5 text-[#D7191F] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                  {showLocalityDropdown && localitySuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
                      <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Google Maps Addresses
                      </div>
                      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {localitySuggestions.map((item, idx) => {
                          const primary =
                            item.main_text || item.description.split(',')[0]?.trim() || item.description;
                          const secondary =
                            item.secondary_text ||
                            item.description.split(',').slice(1).join(',').trim();
                          return (
                            <button
                              key={item.place_id || `${item.description}-${idx}`}
                              type="button"
                              onClick={() => handleSelectLocalitySuggestion(item)}
                              className="w-full px-3 py-2 text-left hover:bg-rose-50/70 flex items-start gap-2 transition-colors cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#D7191F] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-800 truncate">{primary}</div>
                                {secondary && (
                                  <div className="text-[11px] text-slate-500 truncate">{secondary}</div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <Label text="Area & Unit" required={purpose !== 3} />
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden focus-within:border-[#D7191F] focus-within:ring-2 focus-within:ring-[#D7191F]/15 transition-all">
                    <input
                      type="number"
                      required={purpose !== 3}
                      min={1}
                      value={superArea}
                      onChange={(e) => setSuperArea(e.target.value)}
                      placeholder="e.g. 150"
                      className="w-[46%] px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                    />
                    <span className="h-6 w-px bg-slate-200 shrink-0" />
                    <select
                      required={purpose !== 3}
                      value={areaUnit}
                      onChange={(e) => setAreaUnit(e.target.value)}
                      className="w-[54%] px-2.5 py-2.5 text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value="">Select unit *</option>
                      <option value="1">Sq.Ft.</option>
                      <option value="2">Gaj (Sq.Yd.)</option>
                      <option value="4">Sq.Meter</option>
                      <option value="5">Acre</option>
                      <option value="6">Bigha</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 3. Expected Price (Full-width row with inline mode pills + live INR readout) */}
              <div className="pt-1 border-t border-slate-200/70">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <Label text={purpose === 3 ? 'Monthly Rent / Bed (₹)' : 'Expected Price (₹)'} required />
                  {purpose === 2 && (
                    <div className="inline-flex flex-wrap gap-1 rounded-full bg-white p-1 border border-slate-200">
                      {(
                        [
                          { id: 'total', label: 'Total Price' },
                          { id: 'per_gaj', label: '₹ / Gaj' },
                          { id: 'per_sqft', label: '₹ / Sq.Ft.' },
                          { id: 'per_bigha', label: '₹ / Bigha' },
                        ] as const
                      ).map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => {
                            setPriceMode(pm.id);
                            if (pm.id !== 'total' && ratePerUnit && superArea) {
                              const areaVal = parseFloat(superArea) || 0;
                              const rateVal = parseFloat(ratePerUnit) || 0;
                              const unitToSqft: Record<string, number> = { '1': 1, '2': 9, '3': 9, '4': 10.7639, '5': 43560, '6': 27225 };
                              const sqft = areaVal * (unitToSqft[areaUnit] || 1);
                              if (sqft > 0 && rateVal > 0) {
                                const units = pm.id === 'per_gaj' ? sqft / 9 : pm.id === 'per_bigha' ? sqft / 27225 : sqft;
                                setExpectedPrice(String(Math.round(units * rateVal)));
                              }
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                            priceMode === pm.id
                              ? 'bg-[#D7191F] text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {purpose === 2 && priceMode !== 'total' ? (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={ratePerUnit}
                        onChange={(e) => {
                          const nextRate = e.target.value;
                          setRatePerUnit(nextRate);
                          const areaVal = parseFloat(superArea) || 0;
                          const rateVal = parseFloat(nextRate) || 0;
                          const unitToSqft: Record<string, number> = { '1': 1, '2': 9, '3': 9, '4': 10.7639, '5': 43560, '6': 27225 };
                          const sqft = areaVal * (unitToSqft[areaUnit] || 1);
                          if (sqft > 0 && rateVal > 0) {
                            const units = priceMode === 'per_gaj' ? sqft / 9 : priceMode === 'per_bigha' ? sqft / 27225 : sqft;
                            setExpectedPrice(String(Math.round(units * rateVal)));
                          }
                        }}
                        placeholder={priceMode === 'per_gaj' ? 'e.g. 50000 per Gaj' : priceMode === 'per_bigha' ? 'e.g. 8000000 per Bigha' : 'e.g. 5500 per Sq.Ft.'}
                        className={`${inputCls} bg-white pl-8`}
                      />
                    </div>
                    {expectedPrice && Number(expectedPrice) > 0 && (
                      <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-lg px-3 py-1.5 inline-block">
                        Calculated Total: {formatInrPrice(Number(expectedPrice))}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        required
                        min={0}
                        value={expectedPrice}
                        onChange={(e) => setExpectedPrice(e.target.value)}
                        placeholder={purpose === 3 ? 'e.g. 6500' : 'e.g. 4500000'}
                        className={`${inputCls} bg-white pl-8`}
                      />
                    </div>
                    {expectedPrice && Number(expectedPrice) > 0 && (
                      <p className="text-[11px] font-semibold text-slate-500 pl-1">
                        ≈ <span className="font-bold text-slate-800">{formatInrPrice(Number(expectedPrice))}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Listing Preferences & Consent (Cleanly grouped below form fields) */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 text-xs text-slate-700">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Listing Preferences &amp; Consent
              </div>

              <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isExclusive}
                    onChange={(e) => setIsExclusive(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#D7191F] rounded shrink-0"
                  />
                  <span>
                    <span className="font-medium text-slate-800">
                      I am posting this property <strong>&apos;exclusively&apos;</strong> on Propira.com (Associate Listing)
                    </span>
                    <span className="block mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                      Associate Listing means Propira helps manage buyer/tenant verification and assisted site visits for your property.
                    </span>
                  </span>
                </label>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#D7191F] rounded shrink-0"
                />
                <span className="inline-flex flex-wrap items-center gap-1 text-slate-700">
                  I want to receive responses on
                  <MessageCircle className="w-3.5 h-3.5 text-[#128C4A]" />
                  <strong className="text-slate-900">WhatsApp</strong>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={hideOwnerPhone}
                  onChange={(e) => setHideOwnerPhone(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#D7191F] rounded shrink-0"
                />
                <span className="text-slate-700">
                  Hide my phone number on public listing (receive enquiries via Propira only)
                </span>
              </label>

              <div className="pt-2 border-t border-slate-100">
                <label className="flex items-start gap-2.5 cursor-pointer px-1">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#D7191F] rounded shrink-0"
                  />
                  <span className="text-slate-800 font-medium">
                    I agree to <strong>Propira.com</strong> T&amp;C, Privacy Policy &amp; Cookie Policy{' '}
                    <span className="text-[#D7191F] font-bold">*</span>
                  </span>
                </label>
              </div>
            </div>

            {error && (
              <p className="text-xs font-semibold text-[#D7191F] bg-red-50 p-3 rounded-xl">
                {error}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
              <button
                type="button"
                disabled={submitting}
                onClick={handleStep1QuickSubmit}
                className="w-full py-3 px-4 rounded-xl border-2 border-[#D7191F] bg-white text-[#D7191F] text-sm font-extrabold hover:bg-[#FFF5F5] transition-all shadow-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : '⚡ Quick Post Property'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleStep1Continue}
                className="btn-primary w-full shadow-sm whitespace-nowrap"
              >
                Continue to Location &amp; Details →
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 hidden lg:flex flex-col items-center justify-center p-6 rounded-2xl bg-[#F7F7F8] border border-slate-100 text-center space-y-3">
            <svg viewBox="0 0 220 260" className="w-44 h-52 animate-float-slow" aria-hidden="true">
              <ellipse cx="110" cy="245" rx="65" ry="10" fill="#CBD5E1" opacity="0.5" />
              <rect x="85" y="155" width="22" height="82" rx="8" fill="#1E1E1E" />
              <rect x="113" y="155" width="22" height="82" rx="8" fill="#1E1E1E" />
              <rect x="75" y="88" width="70" height="75" rx="16" fill="#D7191F" />
              <polygon points="110,92 100,118 110,128 120,118" fill="#D7191F" />
              <circle cx="110" cy="54" r="24" fill="#FDE68A" />
              <path d="M88 48 Q110 20 132 48" fill="#334155" />
              <rect x="142" y="102" width="46" height="60" rx="6" fill="#ffffff" stroke="#D7191F" strokeWidth="3" />
              <rect x="149" y="112" width="32" height="14" rx="3" fill="#D7191F" opacity="0.85" />
              <rect x="149" y="132" width="32" height="6" rx="2" fill="#CBD5E1" />
              <rect x="149" y="143" width="22" height="6" rx="2" fill="#CBD5E1" />
            </svg>
            <div className="text-xs font-extrabold text-[#D7191F]">Propira Listing Review</div>
            <p className="text-[11px] text-slate-500">
              Listings are reviewed within 24 hours for faster buyer &amp; tenant responses across Alwar.
            </p>
          </div>
        </div>
      )}

      {/* Guest OTP Gate */}
      {step === 'otp' && (
        <div className="max-w-md mx-auto space-y-5 animate-fade-up">
          <button
            type="button"
            onClick={() => setStep('step1')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#D7191F] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Property Purpose
          </button>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Verify Your Mobile on <span className="text-[#D7191F]">WhatsApp</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Quick 1-time verification to save your property and create your owner account.
            </p>
          </div>

          {!otpSent ? (
            <form onSubmit={handleSendGuestOtp} className="space-y-3.5">
              <div>
                <Label text="Your Full Name" required />
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Ramesh Sharma"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="WhatsApp Mobile Number" required />
                <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden">
                  <span className="px-3.5 bg-[#F7F7F8] border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    value={guestMobile}
                    onChange={(e) => setGuestMobile(e.target.value)}
                    placeholder="10-digit WhatsApp Mobile"
                    className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>
              {error && <p className="text-xs text-[#D7191F] font-semibold">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold cursor-pointer"
              >
                {submitting ? 'Sending OTP...' : 'Send OTP on WhatsApp'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyGuestOtp} className="space-y-3.5">
              {devOtpHint && (
                <div className="p-3 rounded-xl bg-[#F7F7F8] border border-[#D7191F]/20 text-xs text-[#D7191F] font-semibold">
                  Test OTP: <span className="font-extrabold tracking-widest">{devOtpHint}</span>
                </div>
              )}
              <div>
                <Label text="Enter 6-Digit WhatsApp OTP" required />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="• • • • • •"
                  className="w-full px-4 py-3 text-center text-base font-extrabold tracking-[0.35em] border border-slate-200 rounded-xl"
                />
              </div>
              {error && (
                <p role="alert" className="text-xs text-[#D7191F] font-semibold bg-red-50 border border-red-200 rounded-xl p-2.5">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold cursor-pointer"
              >
                {submitting
                  ? 'Verifying...'
                  : quickSubmitPending
                    ? 'Verify & Submit Property'
                    : 'Verify & Continue to Step 2'}
              </button>
              <div className="flex items-center justify-between pt-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode('');
                    setError(null);
                  }}
                  className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Change number
                </button>
                <button
                  type="button"
                  disabled={otpResendIn > 0 || submitting}
                  onClick={sendGuestOtpRequest}
                  className="text-[#D7191F] hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
                >
                  {otpResendIn > 0 ? `Resend OTP in ${otpResendIn}s` : 'Resend OTP'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Step 2: Location & Category-Aware Labeled Specifications */}
      {step === 'step2' && (
        <div className="space-y-6 animate-fade-up">
          <div className="border-b border-slate-100 pb-3.5 sm:pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold text-[#D7191F] uppercase tracking-wide">
                <Sparkles className="w-3.5 h-3.5 text-[#D7191F] shrink-0" />
                <span>Step 2 of 3 — Location &amp; Details</span>
              </span>
              <button
                type="button"
                onClick={() => setStep('step1')}
                className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#D7191F]/10 hover:bg-[#D7191F]/15 text-[11px] sm:text-xs font-bold text-[#D7191F] cursor-pointer transition-colors"
              >
                Change Type
              </button>
            </div>
            <h2 className="text-base sm:text-xl font-extrabold text-slate-900 mt-1.5 leading-snug">
              {purpose === 3
                ? 'Paying Guest (PG) Details'
                : `${selectedPropObj?.label || 'Property'} (${subCategory}) Details`}
            </h2>
          </div>

          {/* 9. PG Form */}
          {purpose === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label text="PG / Hostel Name" required />
                <input
                  type="text"
                  required
                  value={pgName}
                  onChange={(e) => setPgName(e.target.value)}
                  placeholder="e.g. Shanti Residency PG"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Available For (Gender)" required />
                <select value={pgGender} onChange={(e) => setPgGender(e.target.value)} className={inputCls}>
                  <option value="1">Boys Only</option>
                  <option value="2">Girls Only</option>
                  <option value="3">Boys &amp; Girls / Working Professionals</option>
                </select>
              </div>
              <div>
                <Label text="Room Type" required />
                <select value={pgRoomType} onChange={(e) => setPgRoomType(e.target.value)} className={inputCls}>
                  <option value="1">Private Room</option>
                  <option value="2">Sharing Room</option>
                  <option value="3">Both Private &amp; Sharing</option>
                </select>
              </div>
              <div>
                <Label text="Food Option" required />
                <select value={pgFood} onChange={(e) => setPgFood(e.target.value)} className={inputCls}>
                  <option value="1">With Food (Veg / Meals Included)</option>
                  <option value="2">Without Food</option>
                </select>
              </div>
            </div>
          )}

          {/* Plot / Land / Agricultural Land */}
          {isPlotType && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label text="Plot Area" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={superArea}
                  onChange={(e) => setSuperArea(e.target.value)}
                  placeholder="e.g. 200"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Area Unit" required />
                <select value={areaUnit} onChange={(e) => setAreaUnit(e.target.value)} className={inputCls}>
                  <option value="">Select unit *</option>
                  <option value="2">Gaj (Sq.Yd.)</option>
                  <option value="1">Sq.Ft.</option>
                  <option value="4">Sq.Mtr</option>
                  <option value="5">Acre</option>
                  <option value="6">Bigha</option>
                </select>
              </div>
              <div>
                <Label text="Dimensions (Length x Width)" />
                <input
                  type="text"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder="e.g. 30 x 60 Ft"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Boundary Wall" required />
                <select required value={boundary} onChange={(e) => setBoundary(e.target.value)} className={inputCls}>
                  <option value="">Select boundary wall *</option>
                  <option value="1">Yes (Boundary Wall Built)</option>
                  <option value="0">No</option>
                </select>
              </div>
              <div>
                <Label text="Width of Facing Road (Ft)" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={roadWidth}
                  onChange={(e) => setRoadWidth(e.target.value)}
                  placeholder="e.g. 30"
                  className={inputCls}
                />
              </div>
              {currentPropId === 'ind_plot' && (
                <div>
                  <Label text="Shed Available" />
                  <select value={shed} onChange={(e) => setShed(e.target.value)} className={inputCls}>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* 5.1 Flat/Apartment/Builder Floor & 6.1 Commercial Shop/Office */}
          {isFlatOrCommercial && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3">
                <Label text="Colony / Society / Project Name" required />
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Alwar Greens Residency"
                  className={inputCls}
                />
              </div>
              {currentPropId === 'res_apt' && subCategory !== 'Studio' && (
                <div>
                  <Label text="BHK Configuration" required />
                  <select value={bhk} onChange={(e) => setBhk(e.target.value)} className={inputCls}>
                    <option value="">Select BHK</option>
                    <option value="1">1 BHK</option>
                    <option value="2">2 BHK</option>
                    <option value="3">3 BHK</option>
                    <option value="4">4+ BHK</option>
                  </select>
                </div>
              )}
              {category !== 2 && (
                <>
                  <div>
                    <Label text="Bathrooms" required />
                    <select value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} className={inputCls}>
                      <option value="1">1 Bathroom</option>
                      <option value="2">2 Bathrooms</option>
                      <option value="3">3 Bathrooms</option>
                      <option value="4">4+ Bathrooms</option>
                    </select>
                  </div>
                  <div>
                    <Label text="Balconies" />
                    <select value={balconies} onChange={(e) => setBalconies(e.target.value)} className={inputCls}>
                      <option value="0">0</option>
                      <option value="1">1 Balcony</option>
                      <option value="2">2 Balconies</option>
                      <option value="3">3+ Balconies</option>
                    </select>
                  </div>
                </>
              )}
              <div>
                <Label text="Total Floors in Building" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={totalFloors}
                  onChange={(e) => setTotalFloors(e.target.value)}
                  placeholder="e.g. 5"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Property on Which Floor" required />
                <input
                  type="number"
                  required
                  min={0}
                  value={floorNo}
                  onChange={(e) => setFloorNo(e.target.value)}
                  placeholder="0 = Ground, 1, 2..."
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Super Area (Sq.Ft.)" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={superArea}
                  onChange={(e) => setSuperArea(e.target.value)}
                  placeholder="e.g. 1250"
                  className={inputCls}
                />
              </div>
              {purpose === 2 && (
                <div>
                  <Label text="Carpet Area (Sq.Ft.)" />
                  <input
                    type="number"
                    min={1}
                    value={carpetArea}
                    onChange={(e) => setCarpetArea(e.target.value)}
                    placeholder="Must be < Super Area"
                    className={inputCls}
                  />
                </div>
              )}
              <div>
                <Label text="Furnishing Status" required />
                <select value={furnishing} onChange={(e) => setFurnishing(e.target.value)} className={inputCls}>
                  <option value="Furnished">Furnished</option>
                  <option value="Semi-Furnished">Semi-Furnished</option>
                  <option value="Unfurnished">Unfurnished</option>
                </select>
              </div>
              <div>
                <Label text="Flooring Type" />
                <select value={flooring} onChange={(e) => setFlooring(e.target.value)} className={inputCls}>
                  {FLOORING_OPTIONS.map((fl) => (
                    <option key={fl.id} value={fl.id}>
                      {fl.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* 5.2 Independent House / Villa & 7.2 Farmhouse */}
          {isHouseOrFarm && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3">
                <Label text="House / Villa / Colony Name" required />
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. 3 BHK Independent Villa, Scheme No. 3"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="BHK / Rooms" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={rooms}
                  onChange={(e) => {
                    setRooms(e.target.value);
                    setBhk(e.target.value);
                  }}
                  placeholder="e.g. 3"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Bathrooms" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Constructed Floors" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={totalFloors}
                  onChange={(e) => setTotalFloors(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Plot / Built-up Area" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={superArea}
                  onChange={(e) => setSuperArea(e.target.value)}
                  placeholder="e.g. 1650"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Area Unit" />
                <select value={areaUnit} onChange={(e) => setAreaUnit(e.target.value)} className={inputCls}>
                  <option value="1">Sq.Ft.</option>
                  <option value="2">Gaj (Sq.Yd.)</option>
                  <option value="4">Sq.Meter</option>
                  <option value="5">Acre</option>
                  <option value="6">Bigha</option>
                </select>
              </div>
              <div>
                <Label text="Width of Facing Road (Ft)" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={roadWidth}
                  onChange={(e) => setRoadWidth(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Kitchens" />
                <input
                  type="number"
                  min={1}
                  value={kitchen}
                  onChange={(e) => setKitchen(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Furnishing" />
                <select value={furnishing} onChange={(e) => setFurnishing(e.target.value)} className={inputCls}>
                  <option value="Furnished">Furnished</option>
                  <option value="Semi-Furnished">Semi-Furnished</option>
                  <option value="Unfurnished">Unfurnished</option>
                </select>
              </div>
            </div>
          )}

          {/* 8.2-8.4 Industrial Warehouse / Cold Storage / Factory */}
          {isIndustrialBuilding && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3">
                <Label text="Industrial Unit / Park Name" required />
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. MIA Phase-1 Logistics Warehouse"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Plot Area (Sq.Ft.)" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={superArea}
                  onChange={(e) => setSuperArea(e.target.value)}
                  placeholder="e.g. 6500"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Covered / Constructed Area" />
                <input
                  type="number"
                  min={1}
                  value={carpetArea}
                  onChange={(e) => setCarpetArea(e.target.value)}
                  placeholder="Must be < Plot Area"
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Width of Facing Road (Ft)" required />
                <input
                  type="number"
                  required
                  min={1}
                  value={roadWidth}
                  onChange={(e) => setRoadWidth(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <Label text="Boundary Wall" />
                <select value={boundary} onChange={(e) => setBoundary(e.target.value)} className={inputCls}>
                  <option value="">Select...</option>
                  <option value="1">Yes</option>
                  <option value="0">No</option>
                </select>
              </div>
              <div>
                <Label text="Shed" />
                <select value={shed} onChange={(e) => setShed(e.target.value)} className={inputCls}>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>
              {currentPropId === 'ind_cold' && (
                <div>
                  <Label text="Storage Capacity (MT)" />
                  <input
                    type="number"
                    value={storageCapacity}
                    onChange={(e) => setStorageCapacity(e.target.value)}
                    placeholder="e.g. 1500"
                    className={inputCls}
                  />
                </div>
              )}
            </div>
          )}

          {/* Common Ownership, Facing & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div>
              <Label text="City" required />
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <Label text="Locality / Sector" required />
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#D7191F] absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="e.g. Scheme No. 3, Tapukara"
                  className={`${inputCls} pl-9`}
                />
              </div>
            </div>

            {purpose === 3 && (
              <div className="p-4 rounded-2xl border border-[#D7191F]/25 bg-rose-50/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                    Dedicated PG Listing Form
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    Tailored for Boys, Girls &amp; Working Professionals PGs
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Enter your PG locality, monthly rent per bed, and continue to configure room sharing, meal plans, and house rules.
                </p>
              </div>
            )}

            {purpose !== 3 && (
              <>
                <div>
                  <Label text="Facing" />
                  <select value={facing} onChange={(e) => setFacing(e.target.value)} className={inputCls}>
                    <option value="">Select facing</option>
                    {FACING_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label text="Corner Property" />
                  <select value={corner} onChange={(e) => setCorner(e.target.value)} className={inputCls}>
                    <option value="0">No</option>
                    <option value="1">Yes</option>
                  </select>
                </div>
                {purpose === 2 && (
                  <div>
                    <Label text="Ownership Type" required />
                    <select required value={ownership} onChange={(e) => setOwnership(e.target.value)} className={inputCls}>
                      <option value="">Select ownership *</option>
                      {OWNERSHIP_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {purpose === 2 && !isPlotType && (
                  <>
                    <div>
                      <Label text="Transaction Type" />
                      <select
                        value={transactionType}
                        onChange={(e) => setTransactionType(e.target.value)}
                        className={inputCls}
                      >
                        <option value="2">New Property</option>
                        <option value="1">Resale</option>
                      </select>
                    </div>
                    <div>
                      <Label text="Possession Status" />
                      <select
                        value={possession}
                        onChange={(e) => setPossession(e.target.value)}
                        className={inputCls}
                      >
                        <option value="1">Ready to Move</option>
                        <option value="2">Under Construction</option>
                      </select>
                    </div>
                  </>
                )}
              </>
            )}

            {purpose === 1 && (
              <>
                <div>
                  <Label text="Security Deposit (₹)" />
                  <input
                    type="number"
                    min={0}
                    value={securityDeposit}
                    onChange={(e) => setSecurityDeposit(e.target.value)}
                    placeholder="e.g. 25000"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label text="Maintenance / Month (₹)" />
                  <input
                    type="number"
                    min={0}
                    value={maintenancePerMonth}
                    onChange={(e) => setMaintenancePerMonth(e.target.value)}
                    placeholder="e.g. 1500"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label text="Available From" />
                  <input
                    type="date"
                    value={availableFrom}
                    onChange={(e) => setAvailableFrom(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label text="Preferred Tenants" />
                  <select
                    value={preferredTenants}
                    onChange={(e) => setPreferredTenants(e.target.value)}
                    className={inputCls}
                  >
                    <option value="Any">Any (Family / Bachelor)</option>
                    <option value="Family">Family</option>
                    <option value="Bachelor">Bachelor</option>
                  </select>
                </div>
                <div>
                  <Label text="Pets Allowed" />
                  <select
                    value={petsAllowed}
                    onChange={(e) => setPetsAllowed(e.target.value)}
                    className={inputCls}
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                <div>
                  <Label text="Non-Veg Allowed" />
                  <select
                    value={nonVegAllowed}
                    onChange={(e) => setNonVegAllowed(e.target.value)}
                    className={inputCls}
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>
              </>
            )}

            {purpose === 3 && (
              <div>
                <Label text="PG Sharing Type" />
                <select
                  value={pgSharing}
                  onChange={(e) => setPgSharing(e.target.value)}
                  className={inputCls}
                >
                  <option value="1">Single (1 Sharing)</option>
                  <option value="2">Double (2 Sharing)</option>
                  <option value="3">Triple (3 Sharing)</option>
                </select>
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#D7191F] bg-red-50 p-3 rounded-xl">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('step1');
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleStep2Next}
              className="inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-md cursor-pointer"
            >
              Next: Photos &amp; Price →
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Photos, Price, Amenities & Submit */}
      {step === 'step3' && (
        <form onSubmit={handleFinalSubmit} className="space-y-6 animate-fade-up">
          <div className="border-b border-slate-100 pb-3.5 sm:pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold text-[#D7191F] uppercase tracking-wide">
                <Sparkles className="w-3.5 h-3.5 text-[#D7191F] shrink-0" />
                <span>Step 3 of 3 — Photos &amp; Price</span>
              </span>
              <button
                type="button"
                onClick={() => setStep('step2')}
                className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] sm:text-xs font-bold text-slate-700 cursor-pointer"
              >
                ← Edit Details
              </button>
            </div>
            <h2 className="text-base sm:text-xl font-extrabold text-slate-900 mt-1.5 leading-snug">
              Pricing, Photos &amp; Amenities
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label
                text={purpose === 1 || purpose === 3 ? 'Expected Monthly Rent (₹)' : 'Expected Price (₹)'}
                required={!isEditMode}
              />
              <input
                type="number"
                required={!isEditMode}
                min={isEditMode ? 0 : 1}
                value={expectedPrice}
                onChange={(e) => setExpectedPrice(e.target.value)}
                placeholder={purpose === 1 || purpose === 3 ? 'e.g. 18000' : 'e.g. 5500000'}
                className={inputCls}
              />
              {Number(expectedPrice) > 0 && (
                <div className="mt-1 text-[11px] font-bold text-[#D7191F]">
                  {formatInrPrice(Number(expectedPrice))}
                </div>
              )}
            </div>

            <div>
              <Label text="Property Photos (Max 12 • First photo is Cover)" />
              <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[#D7191F]/40 bg-[#F7F7F8] text-xs font-bold text-[#D7191F] cursor-pointer hover:bg-[#D7191F]/5">
                {uploadingPhotos ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                {uploadingPhotos
                  ? 'Optimizing WebP...'
                  : `Upload Photos (${uploadedPhotos.length}/12)`}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  disabled={uploadingPhotos || uploadedPhotos.length >= 12}
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {uploadedPhotos.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-1">
              {uploadedPhotos.map((photo, i) => (
                <div
                  key={photo.url + i}
                  className="relative group w-32 h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shadow-sm"
                >
                  <img
                    src={photo.preview}
                    alt={`Uploaded ${i + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {i === 0 ? (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                      COVER
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setUploadedPhotos((prev) => {
                          const next = [...prev];
                          const [picked] = next.splice(i, 1);
                          return [picked, ...next];
                        })
                      }
                      className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 hover:bg-slate-900 text-white text-[9px] font-bold cursor-pointer"
                    >
                      Set Cover
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Remove photo"
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#D7191F] hover:bg-[#B51419] text-white flex items-center justify-center shadow-md cursor-pointer transition-transform hover:scale-110"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold">
                    {photo.sizeKb} KB • {photo.format}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Amenities Checkboxes per Category */}
          {purpose !== 3 && (
            <div className="pt-2">
              <Label text="Amenities & Facilities" />
              <div className="flex flex-wrap gap-2">
                {amenitiesList.map((am) => {
                  const checked = selectedAmenities.includes(am);
                  return (
                    <button
                      key={am}
                      type="button"
                      onClick={() => toggleAmenity(am)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        checked
                          ? 'bg-[#D7191F] text-white border-[#D7191F]'
                          : 'bg-[#F7F7F8] text-slate-700 border-slate-200 hover:border-[#D7191F]/40'
                      }`}
                    >
                      {checked ? '✓ ' : '+ '}
                      {am}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <Label text="Property Description" />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Additional description, nearby landmarks, or special highlights..."
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* T-16 / T-20: Review chosen settings summary before posting */}
          <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-slate-200/80 space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              Review Your Listing Settings
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-slate-500">Purpose: </span>
                <strong className="text-slate-900">
                  {purpose === 1 ? 'Rent' : purpose === 3 ? 'PG' : 'Sell'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Locality: </span>
                <strong className="text-slate-900">{locality.trim() || 'Not set yet'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Price: </span>
                <strong className="text-slate-900">
                  {expectedPrice ? `₹${Number(expectedPrice).toLocaleString('en-IN')}` : 'Not set yet'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Exclusive / Associate: </span>
                <strong className="text-slate-900">{isExclusive ? 'Yes' : 'No'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Hide Phone: </span>
                <strong className="text-slate-900">{hideOwnerPhone ? 'Yes' : 'No'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Contact: </span>
                <strong className="text-slate-900">{user?.mobile || guestMobile || 'Verified Account'}</strong>
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-[#D7191F] bg-red-50 p-3 rounded-xl">{error}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary px-8 shadow-md"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting
                ? isEditMode
                  ? 'Saving Changes...'
                  : 'Posting Property...'
                : isEditMode
                  ? 'Save Changes'
                  : 'Post Property'}
            </button>
            {isEditMode && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-6 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {/* Done */}
      {step === 'done' && (
        <div className="py-10 text-center space-y-4 animate-fade-up">
          <div className="w-16 h-16 rounded-full bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9 text-[#D7191F]" />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">
            Property Submitted Successfully!
          </h2>
          {submittedCode && (
            <span className="inline-block px-4 py-1 rounded-full bg-[#F7F7F8] border border-[#D7191F]/20 text-xs font-extrabold text-[#D7191F]">
              Reference ID: {submittedCode}
            </span>
          )}
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Your listing has been received. Our team will verify and publish it live within 24 hours.
          </p>
          <div className="max-w-sm mx-auto p-3.5 rounded-2xl bg-[#F7F7F8] border border-slate-200/80 text-left space-y-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-slate-700">Listing Completeness Score</span>
              <span
                className={
                  completeness.score >= 80
                    ? 'text-emerald-700'
                    : completeness.score >= 55
                      ? 'text-amber-700'
                      : 'text-[#D7191F]'
                }
              >
                {completeness.score}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  completeness.score >= 80
                    ? 'bg-emerald-500'
                    : completeness.score >= 55
                      ? 'bg-amber-500'
                      : 'bg-[#D7191F]'
                }`}
                style={{ width: `${completeness.score}%` }}
              />
            </div>
            {completeness.missing.length > 0 && (
              <p className="text-[11px] text-slate-500">
                Missing: {completeness.missing.join(', ')}. Edit from My Properties to reach 100% — complete listings get up to 3x more responses.
              </p>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {onViewMyProperties && (
              <button
                type="button"
                onClick={onViewMyProperties}
                className="px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                View My Properties →
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setProjectName('');
                setLocality('');
                setExpectedPrice('');
                setSuperArea('');
                setCarpetArea('');
                setDimensions('');
                setDescription('');
                setSelectedAmenities([]);
                setUploadedPhotos([]);
                setPgName('');
                setSecurityDeposit('');
                setMaintenancePerMonth('');
                setAvailableFrom('');
                setSubmittedCode(null);
                setError(null);
                setStep('step1');
              }}
              className="px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold cursor-pointer"
            >
              Post Another Property
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
