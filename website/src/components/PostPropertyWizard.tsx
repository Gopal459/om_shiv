'use client';

import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { API_BASE, parseApiError } from '@/lib/api';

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

const PROPERTY_TYPES_BY_CATEGORY: Record<
  number,
  { id: string; subcatId: number; label: string; hideOnRent?: boolean }[]
> = {
  1: [
    { id: 'res_apt', subcatId: 1, label: 'Apartment/Flat /Builder Floor' },
    { id: 'res_house', subcatId: 2, label: 'Independent House' },
    { id: 'res_plot', subcatId: 3, label: 'Plot/Land', hideOnRent: true },
  ],
  2: [
    { id: 'com_shop', subcatId: 6, label: 'Shops/Showroom' },
    { id: 'com_office', subcatId: 5, label: 'Office/Space' },
    { id: 'com_plot', subcatId: 7, label: 'Plot/Land', hideOnRent: true },
  ],
  3: [
    { id: 'agr_land', subcatId: 8, label: 'Agricultural Land' },
    { id: 'agr_farm', subcatId: 9, label: 'Farmhouse' },
  ],
  4: [
    { id: 'ind_wh', subcatId: 10, label: 'Warehouse' },
    { id: 'ind_fact', subcatId: 10, label: 'Factory' },
    { id: 'ind_cold', subcatId: 10, label: 'Cold Storage' },
    { id: 'ind_plot', subcatId: 11, label: 'Industrial Plot', hideOnRent: true },
  ],
};

const SUBCATEGORIES_BY_PROP_TYPE: Record<string, string[]> = {
  res_apt: ['Flat', 'Apartment', 'Independent Floor', 'Studio', 'Service Apartment', 'Penthouse'],
  res_house: ['Independent House', 'Villa'],
  res_plot: ['Plot', 'Land'],
  com_shop: ['Shop', 'Showroom'],
  com_office: ['Office', 'Space'],
  com_plot: ['Plot', 'Land'],
  ind_plot: ['Plot', 'Land'],
};

export const PostPropertyWizard: React.FC<{ onCompleted?: () => void }> = ({ onCompleted }) => {
  const { user, loginSuccess, addListing } = useAuth();

  const [step, setStep] = useState<'step1' | 'otp' | 'step2' | 'done'>('step1');

  // Step 1 state
  const [purpose, setPurpose] = useState<number>(2); // 2=Sale, 1=Rent, 3=PG
  const [category, setCategory] = useState<number>(1);
  const [propTypeId, setPropTypeId] = useState<string>('res_apt');
  const [subCategory, setSubCategory] = useState<string>('Apartment');
  const [isExclusive, setIsExclusive] = useState<boolean>(true);
  const [agreeTerms, setAgreeTerms] = useState<boolean>(true);
  const [whatsappConsent, setWhatsappConsent] = useState<boolean>(true);

  // Guest OTP Gate state
  const [guestName, setGuestName] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  // Step 2 dynamic details state
  const [projectName, setProjectName] = useState('');
  const [city, setCity] = useState('Alwar');
  const [locality, setLocality] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [bhk, setBhk] = useState('2');
  const [bathrooms, setBathrooms] = useState('2');
  const [floorNo, setFloorNo] = useState('1');
  const [superArea, setSuperArea] = useState('');
  const [carpetArea, setCarpetArea] = useState('');
  const [areaUnit, setAreaUnit] = useState('1'); // 1=Sq.Ft, 2=Sq.Yd, 3=Gaj
  const [furnishing, setFurnishing] = useState('Semi-Furnished');
  const [dimensions, setDimensions] = useState('');
  const [boundary, setBoundary] = useState('1');
  const [roadWidth, setRoadWidth] = useState('30');
  const [description, setDescription] = useState('');
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);

  // PG fields
  const [pgName, setPgName] = useState('');
  const [pgGender, setPgGender] = useState('3');
  const [pgRoomType, setPgRoomType] = useState('3');
  const [pgFood, setPgFood] = useState('1');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  const availablePropTypes = (PROPERTY_TYPES_BY_CATEGORY[category] || []).filter(
    (item) => !(purpose === 1 && item.hideOnRent)
  );
  const selectedPropObj =
    availablePropTypes.find((p) => p.id === propTypeId) || availablePropTypes[0];

  const isPlotOrAgri =
    purpose !== 3 &&
    (category === 3 ||
      selectedPropObj?.id === 'res_plot' ||
      selectedPropObj?.id === 'com_plot' ||
      selectedPropObj?.id === 'ind_plot');

  const handlePurposeChange = (nextPurpose: number) => {
    setPurpose(nextPurpose);
    if (nextPurpose === 1 && selectedPropObj?.hideOnRent) {
      const first = (PROPERTY_TYPES_BY_CATEGORY[category] || []).find((i) => !i.hideOnRent);
      if (first) setPropTypeId(first.id);
    }
  };

  const handleCategoryChange = (nextCat: number) => {
    setCategory(nextCat);
    const list = (PROPERTY_TYPES_BY_CATEGORY[nextCat] || []).filter(
      (i) => !(purpose === 1 && i.hideOnRent)
    );
    if (list[0]) {
      setPropTypeId(list[0].id);
      const subList = SUBCATEGORIES_BY_PROP_TYPE[list[0].id];
      if (subList?.[0]) setSubCategory(subList[0]);
    }
  };

  const handlePropTypeChange = (nextPropTypeId: string) => {
    setPropTypeId(nextPropTypeId);
    const subList = SUBCATEGORIES_BY_PROP_TYPE[nextPropTypeId];
    if (subList?.[0]) setSubCategory(subList[0]);
  };

  const handleStep1Continue = () => {
    setError(null);
    if (!agreeTerms) {
      setError('Please agree to AlwarMap.com T&C, Privacy Policy & Cookie Policy to continue.');
      return;
    }
    if (user) {
      setStep('step2');
    } else {
      setStep('otp');
    }
  };

  const handleSendGuestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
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
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setSubmitting(false);
    }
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
      setStep('step2');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotoPreviews((prev) => [...prev.slice(0, 4), reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!locality.trim()) {
      setError('Please enter property locality in Alwar.');
      return;
    }
    setSubmitting(true);

    const ownerName = user?.name || guestName.trim() || 'Property Owner';
    const ownerMobile = user?.mobile || guestMobile.trim() || '9829012345';
    const subLabel =
      purpose === 3
        ? 'Paying Guest (PG)'
        : selectedPropObj && SUBCATEGORIES_BY_PROP_TYPE[selectedPropObj.id]
          ? subCategory
          : selectedPropObj?.label || 'Property';

    try {
      const res = await fetch(`${API_BASE}/v1/public/properties/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_type: purpose,
          looking_type: purpose === 3 ? 1 : category,
          looking_subcat_type: purpose === 3 ? 1 : selectedPropObj?.subcatId ?? 1,
          sub_category_label: subLabel,
          is_exclusive: isExclusive,
          whatsapp_opt_in: whatsappConsent,
          owner_name: ownerName,
          owner_mobile: ownerMobile,
          owner_email: user?.email,
          project_name: projectName.trim() || pgName.trim() || `${subLabel} in ${locality.trim()}`,
          city: city.trim() || 'Alwar',
          locality: locality.trim(),
          location_lat: lat.trim() || null,
          location_long: lng.trim() || null,
          noof_bhk: isPlotOrAgri || purpose === 3 ? 0 : Number(bhk) || 0,
          baathroom: isPlotOrAgri || purpose === 3 ? 0 : Number(bathrooms) || 0,
          floor_no: floorNo,
          area: superArea || '0',
          carpet_area: carpetArea || '0',
          area_unit: Number(areaUnit) || 1,
          furnishing: isPlotOrAgri ? null : furnishing,
          boundary: Number(boundary) || 0,
          road_width: roadWidth,
          dimensions: dimensions.trim() || null,
          expected_price: Number(expectedPrice) || 0,
          description: description.trim() || null,
          pg_name: pgName.trim() || null,
          pg_gender: Number(pgGender) || 3,
          pg_room_type: Number(pgRoomType) || 3,
          pg_food_option: Number(pgFood) || 1,
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit property.'));
      const data = await res.json();
      setSubmittedCode(data.propertyid_no);

      addListing({
        title: projectName.trim() || pgName.trim() || `${subLabel} in ${locality.trim()}`,
        transactionType: purpose === 1 ? 'Rent' : purpose === 3 ? 'PG' : 'Sale',
        category: subLabel,
        locality: locality.trim(),
        expectedPrice: expectedPrice ? `₹ ${Number(expectedPrice).toLocaleString('en-IN')}` : 'Price on Request',
      });

      setStep('done');
      if (onCompleted) onCompleted();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xl p-6 sm:p-8 animate-fade-up">
      {/* Step 1: Purpose, Category, Type, Sub-category & 3 Checkboxes */}
      {step === 'step1' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-5">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Post Your Property <span className="text-[#291BB0]">Here</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Step 1 of 2 — Choose your property purpose and category
              </p>
            </div>

            {/* Field 1: Select Your Purpose */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Select Your Purpose <span className="text-[#F04B42]">*</span>
              </label>
              <div className="flex flex-wrap gap-2.5">
                {PURPOSE_OPTIONS.map((opt) => {
                  const active = purpose === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handlePurposeChange(opt.id)}
                      className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#F04B42] text-white shadow-md scale-[1.02]'
                          : 'bg-slate-100 text-slate-700 hover:bg-[#291BB0]/10 hover:text-[#291BB0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fields 2 & 3 hidden when PG (purpose === 3) */}
            {purpose !== 3 && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Select Type of Your Property <span className="text-[#F04B42]">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {CATEGORY_OPTIONS.map((cat) => {
                      const active = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleCategoryChange(cat.id)}
                          className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#F04B42] text-white shadow-md scale-[1.02]'
                              : 'bg-slate-100 text-slate-700 hover:bg-[#291BB0]/10 hover:text-[#291BB0]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Property Type <span className="text-[#F04B42]">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {availablePropTypes.map((pt) => {
                      const active = selectedPropObj?.id === pt.id;
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => handlePropTypeChange(pt.id)}
                          className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#F04B42] text-white shadow-md scale-[1.02]'
                              : 'bg-slate-100 text-slate-700 hover:bg-[#291BB0]/10 hover:text-[#291BB0]'
                          }`}
                        >
                          {pt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedPropObj && SUBCATEGORIES_BY_PROP_TYPE[selectedPropObj.id] && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-2">
                      Property Sub-Category <span className="text-[#F04B42]">*</span>
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {SUBCATEGORIES_BY_PROP_TYPE[selectedPropObj.id].map((sc) => {
                        const active = subCategory === sc;
                        return (
                          <button
                            key={sc}
                            type="button"
                            onClick={() => setSubCategory(sc)}
                            className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                              active
                                ? 'bg-[#F04B42] text-white shadow-md scale-[1.02]'
                                : 'bg-slate-100 text-slate-700 hover:bg-[#291BB0]/10 hover:text-[#291BB0]'
                            }`}
                          >
                            {sc}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 3 Checkboxes */}
            <div className="space-y-2.5 pt-2 text-xs text-slate-700">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isExclusive}
                  onChange={(e) => setIsExclusive(e.target.checked)}
                  className="w-4 h-4 accent-[#F04B42] rounded"
                />
                <span>
                  I am posting this property <strong>&apos;exclusively&apos;</strong> on AlwarMap.com
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="w-4 h-4 accent-[#F04B42] rounded"
                />
                <span>
                  I agree to <strong>AlwarMap.com</strong> T&amp;C, Privacy Policy &amp; Cookie Policy{' '}
                  <span className="text-[#F04B42]">*</span>
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="w-4 h-4 accent-[#F04B42] rounded"
                />
                <span className="inline-flex items-center gap-1">
                  I want to receive responses on{' '}
                  <MessageCircle className="w-3.5 h-3.5 text-[#291BB0]" />
                  <strong>WhatsApp</strong>
                </span>
              </label>
            </div>

            {error && (
              <p className="text-xs font-semibold text-[#F04B42] bg-red-50 p-3 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleStep1Continue}
              className="w-full sm:w-80 py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold shadow-md hover:shadow-lg transition-all cursor-pointer"
            >
              Post property
            </button>
          </div>

          {/* Right Advisor Illustration */}
          <div className="lg:col-span-4 hidden lg:flex flex-col items-center justify-center p-6 rounded-2xl bg-[#F5F6FB] border border-slate-100 text-center space-y-3">
            <svg viewBox="0 0 220 260" className="w-44 h-52 animate-float-slow" aria-hidden="true">
              <ellipse cx="110" cy="245" rx="65" ry="10" fill="#CBD5E1" opacity="0.5" />
              <rect x="85" y="155" width="22" height="82" rx="8" fill="#150D5E" />
              <rect x="113" y="155" width="22" height="82" rx="8" fill="#150D5E" />
              <rect x="75" y="88" width="70" height="75" rx="16" fill="#F04B42" />
              <polygon points="110,92 100,118 110,128 120,118" fill="#291BB0" />
              <circle cx="110" cy="54" r="24" fill="#FDE68A" />
              <path d="M88 48 Q110 20 132 48" fill="#334155" />
              <rect x="142" y="102" width="46" height="60" rx="6" fill="#ffffff" stroke="#291BB0" strokeWidth="3" />
              <rect x="149" y="112" width="32" height="14" rx="3" fill="#F04B42" opacity="0.85" />
              <rect x="149" y="132" width="32" height="6" rx="2" fill="#CBD5E1" />
              <rect x="149" y="143" width="22" height="6" rx="2" fill="#CBD5E1" />
            </svg>
            <div className="text-xs font-extrabold text-[#291BB0]">AlwarMap Verified Listing</div>
            <p className="text-[11px] text-slate-500">
              Exclusive listings get 3x faster buyer &amp; tenant responses across Alwar.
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
            className="inline-flex items-center gap-1 text-xs font-bold text-[#291BB0] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Property Purpose
          </button>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Verify Your Mobile on <span className="text-[#F04B42]">WhatsApp</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Quick 1-time verification to save your property and create your owner account.
            </p>
          </div>

          {!otpSent ? (
            <form onSubmit={handleSendGuestOtp} className="space-y-3.5">
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your Full Name *"
                className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden">
                <span className="px-3.5 bg-[#F5F6FB] border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center">
                  +91
                </span>
                <input
                  type="tel"
                  required
                  value={guestMobile}
                  onChange={(e) => setGuestMobile(e.target.value)}
                  placeholder="10-digit WhatsApp Mobile *"
                  className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </div>
              {error && <p className="text-xs text-[#F04B42] font-semibold">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold cursor-pointer"
              >
                {submitting ? 'Sending OTP...' : 'Send OTP on WhatsApp'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyGuestOtp} className="space-y-3.5">
              {devOtpHint && (
                <div className="p-3 rounded-xl bg-[#F5F6FB] border border-[#291BB0]/20 text-xs text-[#291BB0] font-semibold">
                  Test OTP: <span className="font-extrabold tracking-widest">{devOtpHint}</span>
                </div>
              )}
              <input
                type="text"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="Enter 6-digit OTP"
                className="w-full px-4 py-3 text-center text-base font-extrabold tracking-[0.35em] border border-slate-200 rounded-xl"
              />
              {error && <p className="text-xs text-[#F04B42] font-semibold">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#291BB0] hover:bg-[#1E138B] text-white text-sm font-extrabold cursor-pointer"
              >
                {submitting ? 'Verifying...' : 'Verify & Continue to Step 2'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Step 2: Dynamic Details + Location + Photos */}
      {step === 'step2' && (
        <form onSubmit={handleFinalSubmit} className="space-y-5 animate-fade-up">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#291BB0] uppercase">
                <Sparkles className="w-3.5 h-3.5 text-[#F04B42]" />
                Step 2 of 2 — Property Specifications
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                {purpose === 3
                  ? 'Paying Guest (PG) Details'
                  : `${selectedPropObj?.label || 'Property'} Details`}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStep('step1')}
              className="text-xs font-bold text-[#291BB0] hover:underline cursor-pointer"
            >
              Change Type
            </button>
          </div>

          {/* PG Specific Fields */}
          {purpose === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                value={pgName}
                onChange={(e) => setPgName(e.target.value)}
                placeholder="PG / Hostel Name *"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={pgGender}
                onChange={(e) => setPgGender(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">Boys PG</option>
                <option value="2">Girls PG</option>
                <option value="3">Boys &amp; Girls (Co-Living)</option>
              </select>
              <select
                value={pgRoomType}
                onChange={(e) => setPgRoomType(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">Private Room</option>
                <option value="2">Sharing Room</option>
                <option value="3">Both Private &amp; Sharing</option>
              </select>
              <select
                value={pgFood}
                onChange={(e) => setPgFood(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">With Food</option>
                <option value="2">Without Food</option>
              </select>
            </div>
          )}

          {/* Plot / Land Fields */}
          {isPlotOrAgri && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input
                type="number"
                required
                value={superArea}
                onChange={(e) => setSuperArea(e.target.value)}
                placeholder="Plot Area *"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={areaUnit}
                onChange={(e) => setAreaUnit(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="2">Sq.Yd.</option>
                <option value="1">Sq.Ft.</option>
                <option value="3">Gaj</option>
                <option value="5">Acre</option>
                <option value="6">Bigha</option>
              </select>
              <input
                type="text"
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
                placeholder="Dimensions (e.g. 30 x 60 Ft)"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={boundary}
                onChange={(e) => setBoundary(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">Boundary Wall: Yes</option>
                <option value="0">Boundary Wall: No</option>
              </select>
              <input
                type="number"
                value={roadWidth}
                onChange={(e) => setRoadWidth(e.target.value)}
                placeholder="Road Width (Ft)"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          )}

          {/* Flat / House / Commercial / Industrial Fields */}
          {purpose !== 3 && !isPlotOrAgri && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Building / Project Name"
                className="col-span-2 sm:col-span-3 px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={bhk}
                onChange={(e) => setBhk(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">1 BHK / Room</option>
                <option value="2">2 BHK / Rooms</option>
                <option value="3">3 BHK / Rooms</option>
                <option value="4">4+ BHK / Rooms</option>
              </select>
              <select
                value={bathrooms}
                onChange={(e) => setBathrooms(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="1">1 Bathroom</option>
                <option value="2">2 Bathrooms</option>
                <option value="3">3+ Bathrooms</option>
              </select>
              <input
                type="text"
                value={floorNo}
                onChange={(e) => setFloorNo(e.target.value)}
                placeholder="Floor No."
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <input
                type="number"
                required
                value={superArea}
                onChange={(e) => setSuperArea(e.target.value)}
                placeholder="Super Area (Sq.Ft.) *"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <input
                type="number"
                value={carpetArea}
                onChange={(e) => setCarpetArea(e.target.value)}
                placeholder="Carpet Area (Sq.Ft.)"
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={furnishing}
                onChange={(e) => setFurnishing(e.target.value)}
                className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="Furnished">Furnished</option>
                <option value="Semi-Furnished">Semi-Furnished</option>
                <option value="Unfurnished">Unfurnished</option>
              </select>
            </div>
          )}

          {/* Common: Expected Price, City, Locality, Coordinates & Photos */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <input
              type="number"
              required
              value={expectedPrice}
              onChange={(e) => setExpectedPrice(e.target.value)}
              placeholder={purpose === 1 || purpose === 3 ? 'Monthly Rent (₹) *' : 'Expected Price (₹) *'}
              className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City *"
              className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#F04B42] absolute left-3.5 top-3" />
              <input
                type="text"
                required
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="Locality (e.g. Scheme No. 3) *"
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <input
              type="text"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder="Google Pin Lat (optional)"
              className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder="Google Pin Lng (optional)"
              className="px-4 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
            <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[#291BB0]/40 bg-[#F5F6FB] text-xs font-bold text-[#291BB0] cursor-pointer hover:bg-[#291BB0]/5">
              <Camera className="w-4 h-4" />
              Upload Photos ({photoPreviews.length})
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </label>
          </div>

          {photoPreviews.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {photoPreviews.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Preview ${i + 1}`}
                  className="w-20 h-16 rounded-lg object-cover border border-slate-200"
                />
              ))}
            </div>
          )}

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Additional description, nearby landmarks, or special highlights..."
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl resize-none"
          />

          {error && <p className="text-xs font-semibold text-[#F04B42]">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-8 py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold shadow-md cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? 'Submitting to Verification Queue...' : 'Submit Property for Verification'}
          </button>
        </form>
      )}

      {/* Done */}
      {step === 'done' && (
        <div className="py-10 text-center space-y-4 animate-fade-up">
          <div className="w-16 h-16 rounded-full bg-[#291BB0]/10 text-[#291BB0] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9 text-[#F04B42]" />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">
            Property Submitted Successfully!
          </h2>
          {submittedCode && (
            <span className="inline-block px-4 py-1 rounded-full bg-[#F5F6FB] border border-[#291BB0]/20 text-xs font-extrabold text-[#291BB0]">
              Reference ID: {submittedCode}
            </span>
          )}
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Your property has been saved to <strong>tbl_property</strong> and sent to our Admin
            Verification Team. Once verified, it will go Live on AlwarMap.com!
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep('step1')}
              className="px-5 py-2.5 rounded-xl bg-[#291BB0] text-white text-xs font-bold cursor-pointer"
            >
              Post Another Property
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
