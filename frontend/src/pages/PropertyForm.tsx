import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Upload,
  Check,
  AlertCircle,
  HelpCircle,
  MapPin,
  Camera,
  Trash2,
  Eye,
  CheckCircle2,
  Droplets,
  Zap,
  BatteryCharging,
  Layers,
  Trees,
  Car,
  ShieldCheck,
  Building,
  Waves,
  Dumbbell,
  PhoneCall,
  Save,
  Compass,
  Home,
  KeyRound,
  Users,
  DollarSign,
  FileText,
  Sparkles,
  ExternalLink,
  Copy,
  Info,
  Calendar,
  Phone,
  Mail,
  User,
  Star,
  ImagePlus,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface PropertyFormProps {
  propertyId?: number | null;
  initialType?: number; // 1=Rent, 2=Sale, 3=PG
  fromLeadId?: string | null;
  onBack: () => void;
  onSuccess: (savedProperty: any) => void;
}

interface DynamicMasterOption {
  id?: number;
  code: string;
  label: string;
  display_order?: number;
  applicable_categories?: number[];
}

// Default fallback amenities with icons
const DEFAULT_AMENITIES = [
  { code: 'WATER_SUPPLY', label: 'Water Supply', icon: Droplets, col: 'feature_watersupply' },
  { code: 'ELECTRICITY', label: 'Electricity Con.', icon: Zap, col: 'feature_electricityconnection' },
  { code: 'POWER_BACKUP', label: '100% Power Backup', icon: BatteryCharging, col: 'featurepowerbackup' },
  { code: 'LIFT', label: 'Elevator / Lift', icon: Layers, col: 'feature_lift' },
  { code: 'PARK', label: 'Park / Green Zone', icon: Trees, col: 'feature_park' },
  { code: 'OWN_PARKING', label: 'Covered Car Parking', icon: Car, col: 'feature_ownparking' },
  { code: 'VISITOR_PARKING', label: 'Visitor Parking', icon: Car, col: 'feature_visitparking' },
  { code: 'INTERCOM', label: 'Intercom Facility', icon: PhoneCall, col: 'feature_intercomfac' },
  { code: 'CLUB_HOUSE', label: 'Club House / Hall', icon: Building, col: 'feature_clubhosue' },
  { code: 'SWIMMING_POOL', label: 'Swimming Pool', icon: Waves, col: 'feature_swimming' },
  { code: 'GYM', label: 'Fitness Gym Center', icon: Dumbbell, col: 'feature_fitness' },
  { code: 'SECURITY', label: '24x7 Security & CCTV', icon: ShieldCheck, col: 'feature_security' },
  { code: 'GATED_COMMUNITY', label: 'Gated Township', icon: ShieldCheck, col: 'feature_gatedcomm' },
];

// Convert numbers to Indian Rupees in words (Lakhs, Crores)
function numberToIndianWords(num: number): string {
  if (!num || isNaN(num) || num <= 0) return 'Zero Rupees Only';
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ',
    'Seventeen ', 'Eighteen ', 'Nineteen ',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n: number): string {
    let str = '';
    if (n > 19) {
      str += b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : ' ');
    } else {
      str += a[n];
    }
    return str;
  }

  let words = '';
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  const hundred = Math.floor(num / 100);
  num %= 100;

  if (crore > 0) words += inWords(crore) + 'Crore ';
  if (lakh > 0) words += inWords(lakh) + 'Lakh ';
  if (thousand > 0) words += inWords(thousand) + 'Thousand ';
  if (hundred > 0) words += inWords(hundred) + 'Hundred ';
  if (num > 0) words += inWords(num);

  return words.trim() + ' Rupees Only';
}

export const PropertyForm: React.FC<PropertyFormProps> = ({
  propertyId,
  initialType = 2,
  fromLeadId = null,
  onBack,
  onSuccess,
}) => {
  const { isDark } = useTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Active section for navigation
  const [activeSection, setActiveSection] = useState<'user' | 'location' | 'specs' | 'price' | 'features' | 'media'>('user');

  // Form State
  const [propertyType, setPropertyType] = useState<number>(initialType); // 1=Rent, 2=Sale, 3=PG
  const [lookingType, setLookingType] = useState<number>(0); // 1=Res, 2=Comm, 3=Agri, 4=Ind (compulsory)
  const [subcatType, setSubcatType] = useState<number>(0); // 1=Flat, 2=House, 3=Plot, etc. (compulsory)

  // User Info
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [sourceType, setSourceType] = useState<number>(2); // 1=Broker, 2=Owner, 3=Builder

  // Location
  const [postedDate, setPostedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [expireDate, setExpireDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().split('T')[0];
  });
  const [stateName, setStateName] = useState('');
  const [cityName, setCityName] = useState('');
  const [locationText, setLocationText] = useState('');
  const [sublocality, setSublocality] = useState('');
  const [nearbyArea, setNearbyArea] = useState('');
  const [pincode, setPincode] = useState('');
  const [lat, setLat] = useState('');
  const [long, setLong] = useState('');
  const [locationResolved, setLocationResolved] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState<
    { description: string; place_id?: string; lat?: string; lng?: string; address?: Record<string, string> }[]
  >([]);
  const [showAddressDropdown, setShowAddressDropdown] = useState(false);
  const [geocodingBusy, setGeocodingBusy] = useState(false);
  const [geocodeMsg, setGeocodeMsg] = useState<string | null>(null);

  useEffect(() => {
    const q = locationText.trim();
    if (!showAddressDropdown || q.length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const token = localStorage.getItem('access_token');
        const res = await fetch(
          `/v1/properties/geocode/autocomplete?q=${encodeURIComponent(q)}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        if (res.ok) {
          const data = await res.json();
          setAddressSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
        }
      } catch {
        // ignore transient errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [locationText, showAddressDropdown]);

  const applyResolvedGeo = (geo: {
    formatted_address?: string;
    lat?: string;
    lng?: string;
    pincode?: string;
    city?: string;
    state?: string;
    landmark?: string;
  }) => {
    if (geo.formatted_address) setLocationText(geo.formatted_address);
    if (geo.lat) setLat(String(geo.lat));
    if (geo.lng) setLong(String(geo.lng));
    if (geo.pincode) setPincode(String(geo.pincode));
    if (geo.city) setCityName(geo.city);
    if (geo.state) setStateName(geo.state);
    if (typeof geo.landmark === 'string') {
      setNearbyArea(geo.landmark);
    }
    setLocationResolved(true);
  };

  const handleSelectAddressSuggestion = async (sugg: {
    description: string;
    place_id?: string;
    lat?: string;
    lng?: string;
    address?: Record<string, string>;
  }) => {
    setShowAddressDropdown(false);
    setLocationText(sugg.description);
    setGeocodeMsg(null);
    if (sugg.place_id) {
      setGeocodingBusy(true);
      try {
        const token = localStorage.getItem('access_token');
        const res = await fetch(
          `/v1/properties/geocode/resolve?place_id=${encodeURIComponent(sugg.place_id)}&address=${encodeURIComponent(sugg.description)}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        if (res.ok) {
          applyResolvedGeo(await res.json());
          setGeocodeMsg('Coordinates & address synced from Google API.');
        }
      } finally {
        setGeocodingBusy(false);
      }
    } else if (sugg.lat && sugg.lng) {
      applyResolvedGeo({
        formatted_address: sugg.description,
        lat: Number(sugg.lat).toFixed(6),
        lng: Number(sugg.lng).toFixed(6),
        pincode: sugg.address?.postcode || '',
        city: sugg.address?.city || sugg.address?.town || sugg.address?.state_district || '',
        state: sugg.address?.state || '',
        landmark:
          sugg.address?.neighbourhood ||
          sugg.address?.suburb ||
          sugg.address?.road ||
          sugg.address?.quarter ||
          sugg.address?.city_district ||
          '',
      });
      setGeocodeMsg('Coordinates & address synced.');
    }
  };

  const handleFetchLatLong = async () => {
    const q = [locationText.trim(), cityName, stateName, pincode].filter(Boolean).join(', ');
    if (!q) return;
    setGeocodingBusy(true);
    setGeocodeMsg(null);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(
        `/v1/properties/geocode/resolve?address=${encodeURIComponent(q)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (res.ok) {
        const data = await res.json();
        applyResolvedGeo(data);
        setGeocodeMsg(`Lat/Long fetched (${data.lat}, ${data.lng}).`);
      } else {
        setGeocodeMsg('Could not resolve coordinates for this address.');
      }
    } catch {
      setGeocodeMsg('Network error resolving address.');
    } finally {
      setGeocodingBusy(false);
    }
  };

  // Property Details
  const [unitStreet, setUnitStreet] = useState('');
  const [plotFront, setPlotFront] = useState('');
  const [plotDepth, setPlotDepth] = useState('');
  const [area, setArea] = useState('');
  const [areaUnit, setAreaUnit] = useState('Sq.Ft');

  const computeAreaFromDimensions = (frontStr: string, depthStr: string, unit: string): string | null => {
    const f = parseFloat(frontStr);
    const d = parseFloat(depthStr);
    if (!Number.isFinite(f) || !Number.isFinite(d) || f <= 0 || d <= 0) return null;
    const sqft = f * d;
    let converted = sqft;
    if (unit === 'Sq.Yd') converted = sqft / 9;
    else if (unit === 'Ares') converted = sqft / 10.7639;
    else if (unit === 'Bigha') converted = sqft / 27225;
    else if (unit === 'Acre') converted = sqft / 43560;
    return String(Number(converted.toFixed(2)));
  };

  const handlePlotFrontChange = (val: string) => {
    setPlotFront(val);
    const autoArea = computeAreaFromDimensions(val, plotDepth, areaUnit);
    if (autoArea !== null) setArea(autoArea);
  };

  const handlePlotDepthChange = (val: string) => {
    setPlotDepth(val);
    const autoArea = computeAreaFromDimensions(plotFront, val, areaUnit);
    if (autoArea !== null) setArea(autoArea);
  };

  const handleAreaUnitChange = (newUnit: string) => {
    setAreaUnit(newUnit);
    const autoArea = computeAreaFromDimensions(plotFront, plotDepth, newUnit);
    if (autoArea !== null) setArea(autoArea);
  };
  const [boundary, setBoundary] = useState(false);
  const [noofBhk, setNoofBhk] = useState(0);
  const [superArea, setSuperArea] = useState('');
  const [carpetArea, setCarpetArea] = useState('');
  const [constructedFloors, setConstructedFloors] = useState(0);
  const [whichFloor, setWhichFloor] = useState('');
  const [totalFloors, setTotalFloors] = useState(0);
  const [bathrooms, setBathrooms] = useState(0);
  const [balconies, setBalconies] = useState(0);
  const [projectName, setProjectName] = useState('');
  const [transactionType, setTransactionType] = useState(1); // 1=Resale, 2=New
  const [propertyOwnership, setPropertyOwnership] = useState(2); // 1=Leasehold, 2=Freehold
  const [possessionStatus, setPossessionStatus] = useState(1); // 1=Ready, 2=Under construction
  const [constructionAge, setConstructionAge] = useState('');

  // Rent Specific
  const [rentalAllowFor, setRentalAllowFor] = useState('');
  const [whichPartToRent, setWhichPartToRent] = useState(1); // 1=Complete, 2=Part
  const [floorToRent, setFloorToRent] = useState(0); // -1=Basement, 0=Ground, 1=1st, etc.

  // PG Specific
  const [pgName, setPgName] = useState('');
  const [pgCategory, setPgCategory] = useState(1); // 1=Professionals, 2=Students, 3=Both
  const [pgGender, setPgGender] = useState(1); // 1=Boys, 2=Girls, 3=Both
  const [pgRoomType, setPgRoomType] = useState(1); // 1=Private, 2=Sharing, 3=Both
  const [pgFoodOption, setPgFoodOption] = useState(2); // 1=With Food, 2=Without Food
  const [pgFoodType, setPgFoodType] = useState(1); // 1=Veg, 2=Non-Veg, 3=Both
  const [pgMeals, setPgMeals] = useState<string[]>([]);
  const [pgSmoking, setPgSmoking] = useState(false);
  const [pgAlcohol, setPgAlcohol] = useState(false);

  // Price
  type PriceUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
  const PRICE_UNIT_MULTIPLIER: Record<PriceUnit, number> = {
    Crore: 10000000,
    Lakh: 100000,
    Thousand: 1000,
    Rupees: 1,
  };
  const [priceFormat, setPriceFormat] = useState('Total Price');
  const [pricePerUnit, setPricePerUnit] = useState('');
  const [expectedPrice, setExpectedPrice] = useState<string>('');
  const [priceInput, setPriceInput] = useState<string>('');
  const [priceUnit, setPriceUnit] = useState<PriceUnit>(initialType === 2 ? 'Lakh' : 'Thousand');
  const [priceNegotiable, setPriceNegotiable] = useState(false);
  const [extraCharge, setExtraCharge] = useState(false);

  const syncPriceFromRupees = (rupees: number) => {
    if (!Number.isFinite(rupees) || rupees <= 0) {
      setExpectedPrice('');
      setPriceInput('');
      return;
    }
    const rounded = Math.round(rupees);
    setExpectedPrice(String(rounded));
    if (rounded >= 10000000) {
      setPriceUnit('Crore');
      setPriceInput(String(Number((rounded / 10000000).toFixed(4))));
    } else if (rounded >= 100000) {
      setPriceUnit('Lakh');
      setPriceInput(String(Number((rounded / 100000).toFixed(4))));
    } else if (rounded >= 1000 && rounded % 100 === 0) {
      setPriceUnit('Thousand');
      setPriceInput(String(Number((rounded / 1000).toFixed(2))));
    } else {
      setPriceUnit('Rupees');
      setPriceInput(String(rounded));
    }
  };

  const handlePriceInputChange = (val: string) => {
    setPriceInput(val);
    const num = parseFloat(val);
    if (!val.trim() || !Number.isFinite(num) || num <= 0) {
      setExpectedPrice('');
      return;
    }
    setExpectedPrice(String(Math.round(num * PRICE_UNIT_MULTIPLIER[priceUnit])));
  };

  const handlePriceUnitChange = (nextUnit: PriceUnit) => {
    setPriceUnit(nextUnit);
    const num = parseFloat(priceInput);
    if (priceInput.trim() && Number.isFinite(num) && num > 0) {
      setExpectedPrice(String(Math.round(num * PRICE_UNIT_MULTIPLIER[nextUnit])));
    }
  };

  const formattedShortPrice = useMemo(() => {
    const val = parseFloat(expectedPrice) || 0;
    if (val <= 0) return '₹ 0';
    if (val >= 10000000) return `₹ ${Number((val / 10000000).toFixed(2))} Crore`;
    if (val >= 100000) return `₹ ${Number((val / 100000).toFixed(2))} Lakh`;
    return `₹ ${val.toLocaleString('en-IN')}`;
  }, [expectedPrice]);

  // Features & DYNAMIC AMENITIES
  const [roadWidth, setRoadWidth] = useState('');
  const [facing, setFacing] = useState(0); // 1=East, 2=West, 3=North, 4=South, etc.
  const [isCorner, setIsCorner] = useState(false);
  const [dynamicAmenitiesList, setDynamicAmenitiesList] = useState<DynamicMasterOption[]>([]);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [loadingSchema, setLoadingSchema] = useState(false);

  // Uploads & REAL FILE UPLOAD STATE
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [aiFillText, setAiFillText] = useState('');
  const [aiFillBusy, setAiFillBusy] = useState(false);
  const [aiFillMsg, setAiFillMsg] = useState<string | null>(null);
  const [hideImages, setHideImages] = useState(false);
  const [placement, setPlacement] = useState<'NORMAL' | 'TOP' | 'ALWAYSTOP'>('NORMAL');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // UI status
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // 1. Fetch Dynamic Amenities from Admin Master Registry on Mount
  useEffect(() => {
    const fetchMasterSchema = async () => {
      setLoadingSchema(true);
      try {
        const res = await fetch('/v1/public/property-schema');
        if (res.ok) {
          const schema = await res.json();
          if (schema.AMENITIES && Array.isArray(schema.AMENITIES) && schema.AMENITIES.length > 0) {
            setDynamicAmenitiesList(schema.AMENITIES);
          } else {
            setDynamicAmenitiesList(DEFAULT_AMENITIES);
          }
        } else {
          setDynamicAmenitiesList(DEFAULT_AMENITIES);
        }
      } catch (err) {
        setDynamicAmenitiesList(DEFAULT_AMENITIES);
      } finally {
        setLoadingSchema(false);
      }
    };

    fetchMasterSchema();
  }, []);

  // Pre-fill property form when converting from a Lead
  useEffect(() => {
    if (!fromLeadId || propertyId) return;
    let active = true;
    const prefillFromLead = async () => {
      try {
        const token = localStorage.getItem('access_token');
        const res = await fetch(`/v1/leads/${encodeURIComponent(fromLeadId)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        const leadTypeStr = String(data.lead_type || 'BUY').toUpperCase();
        setPropertyType(leadTypeStr === 'RENT' ? 1 : leadTypeStr === 'PG' ? 3 : 2);
        setOwnerName(data.full_name || data.contact_name || '');
        setOwnerEmail(data.email || '');
        const cleanDigits = String(data.mobile || '').replace(/\D/g, '');
        if (cleanDigits.length >= 10) {
          setOwnerMobile(cleanDigits.slice(-10));
        } else if (cleanDigits) {
          setOwnerMobile(cleanDigits);
        }
        const addr = data.indv_property_address || data.preferred_locality || data.preferred_city || '';
        if (addr) {
          setLocationText(addr);
          setSublocality(addr);
        }
        const priceCandidate = Number(data.deal_final_price || data.budget_max || 0);
        if (priceCandidate > 0) {
          syncPriceFromRupees(priceCandidate);
        }
        if (data.lead_remark && data.lead_remark !== 'N/A') {
          setDescription(data.lead_remark);
        }
      } catch {
        // Non-blocking fallback to form defaults
      }
    };
    prefillFromLead();
    return () => {
      active = false;
    };
  }, [fromLeadId, propertyId]);

  // Computed Amount In Words
  const amountInWords = useMemo(() => {
    const val = parseFloat(expectedPrice) || 0;
    return numberToIndianWords(val);
  }, [expectedPrice]);

  // Auto-select sensible default area unit in create mode when switching property category/sub-type
  useEffect(() => {
    if (propertyId) return;
    if (subcatType === 8) {
      setAreaUnit('Bigha');
    } else if ([3, 7, 9, 11].includes(subcatType)) {
      setAreaUnit('Sq.Yd');
    } else {
      setAreaUnit('Sq.Ft');
    }
  }, [subcatType, lookingType, propertyId]);

  // Auto-select sensible default price unit when switching between Sale and Rent/PG (if price not entered yet)
  useEffect(() => {
    if (propertyId || priceInput.trim()) return;
    setPriceUnit(propertyType === 2 ? 'Lakh' : 'Thousand');
  }, [propertyType, propertyId]);

  // Auto-calculate Expected Price when Per-Gaj / Per-Sq.Ft / Per-Sq.Meter / Per-Bigha rate is entered
  useEffect(() => {
    if (priceFormat === 'Total Price') return;
    const rate = parseFloat(pricePerUnit) || 0;
    const areaVal = parseFloat(area || superArea) || 0;
    if (rate <= 0 || areaVal <= 0) return;
    const unitToSqft: Record<string, number> = {
      'Sq.Ft': 1,
      'Sq.Yd': 9,
      'Ares': 10.7639,
      'Acre': 43560,
      'Bigha': 27225,
    };
    const sqft = areaVal * (unitToSqft[areaUnit] || 1);
    const divisor = unitToSqft[priceFormat] || 1;
    const computed = Math.round((sqft / divisor) * rate);
    if (computed > 0) {
      syncPriceFromRupees(computed);
    }
  }, [priceFormat, pricePerUnit, area, superArea, areaUnit]);

  // Carpet area to Super area ratio
  const areaRatio = useMemo(() => {
    const c = parseFloat(carpetArea) || 0;
    const s = parseFloat(superArea) || 0;
    if (s <= 0) return null;
    return Math.round((c / s) * 100);
  }, [carpetArea, superArea]);

  const handleAiAutoFill = async () => {
    const q = aiFillText.trim();
    if (!q || q.length < 3) return;
    setAiFillBusy(true);
    setAiFillMsg(null);
    try {
      const res = await fetch('/v1/public/properties/ai-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: q }),
      });
      if (!res.ok) throw new Error('AI Fill failed');
      const d = await res.json();
      if (d.property_type) setPropertyType(Number(d.property_type));
      if (d.looking_type) setLookingType(Number(d.looking_type));
      if (d.looking_subcat_type) setSubcatType(Number(d.looking_subcat_type));
      if (d.noof_bhk != null) setNoofBhk(Number(d.noof_bhk));
      if (d.area) {
        setArea(String(d.area));
        setSuperArea(String(d.area));
      }
      if (d.area_unit) {
        const mapInt: Record<number, string> = {
          1: 'Sq.Ft',
          2: 'Sq.Yd',
          3: 'Sq.Yd',
          4: 'Ares',
          5: 'Acre',
          6: 'Bigha',
        };
        setAreaUnit(mapInt[Number(d.area_unit)] || 'Sq.Ft');
      }
      if (d.expected_price && Number(d.expected_price) > 0) {
        syncPriceFromRupees(Number(d.expected_price));
      }
      if (d.locality) {
        setSublocality(String(d.locality));
        setLocationText(`${d.locality}, ${d.city || 'Alwar'}`);
        setLocationResolved(true);
      }
      if (d.city) {
        setCityName(String(d.city));
        setLocationResolved(true);
      }
      if (d.road_width) setRoadWidth(String(d.road_width));
      if (d.boundary != null) setBoundary(Boolean(d.boundary));
      if (d.corner != null) setIsCorner(Boolean(d.corner));
      if (d.description) setDescription(String(d.description));
      setAiFillMsg('AI auto-filled inventory fields. Please review before saving.');
    } catch {
      setAiFillMsg('Could not parse property text right now.');
    } finally {
      setAiFillBusy(false);
    }
  };

  // Load existing property if in Edit mode
  useEffect(() => {
    if (!propertyId) return;

    const fetchProperty = async () => {
      setFetching(true);
      setError('');
      try {
        const token = localStorage.getItem('access_token');
        const res = await fetch(`/v1/properties/tbl/${propertyId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error('Failed to load property details');
        const data = await res.json();

        setPropertyType(data.property_type != null ? Number(data.property_type) : 2);
        setLookingType(data.looking_type != null ? Number(data.looking_type) : 1);
        setSubcatType(data.looking_subcat_type != null ? Number(data.looking_subcat_type) : 1);
        setOwnerName(data.source_owner_name || '');
        setOwnerEmail(data.source_owner_email || '');
        setOwnerMobile(data.source_owner_mobile || '');
        setSourceType(data.source_type != null ? Number(data.source_type) : 2);
        if (data.created_date) setPostedDate(String(data.created_date).split('T')[0]);
        if (data.expire_date) setExpireDate(String(data.expire_date).split('T')[0]);
        const loadedLoc = String(data.location || '').trim();
        const loadedSubloc = String(data.sublocality_address || '').trim();
        const bestAddress =
          loadedLoc && loadedSubloc
            ? loadedLoc.toLowerCase().includes(loadedSubloc.toLowerCase())
              ? loadedLoc
              : loadedSubloc.toLowerCase().includes(loadedLoc.toLowerCase())
                ? loadedSubloc
                : `${loadedSubloc}, ${loadedLoc}`
            : loadedLoc || loadedSubloc;
        setSublocality(loadedSubloc);
        setLocationText(bestAddress);
        setNearbyArea(data.nearby_area || '');
        const locParts = String(data.location || '')
          .split(',')
          .map((p: string) => p.trim())
          .filter(Boolean);
        const resolvedCity =
          (data.city && String(data.city).trim()) ||
          (data.nearby_area && String(data.nearby_area).trim()) ||
          (locParts.length >= 2 ? locParts[locParts.length - 1] : '') ||
          '';
        const resolvedState =
          (data.state && String(data.state).trim()) ||
          (locParts.length >= 3 ? locParts[locParts.length - 1] : '') ||
          (resolvedCity.toLowerCase().includes('alwar') || resolvedCity.toLowerCase().includes('jaipur')
            ? 'Rajasthan'
            : '');
        if (resolvedCity) setCityName(resolvedCity);
        if (resolvedState) setStateName(resolvedState);
        setPincode(data.pincode && data.pincode !== '0' ? String(data.pincode) : '');
        setLat(data.location_lat || '');
        setLong(data.location_long || '');
        if (data.location || data.location_lat || data.location_long) {
          setLocationResolved(true);
        }
        setUnitStreet(data.street_no || '');
        const loadedLooking = data.looking_type != null ? Number(data.looking_type) : 1;
        const loadedSubcat = data.looking_subcat_type != null ? Number(data.looking_subcat_type) : 1;
        const isLoadedPlotOrAgri = [3, 7, 8, 11].includes(loadedSubcat) || loadedLooking === 3;
        const rawArea = data.area && data.area !== '0' ? String(data.area) : '';
        const rawSuperArea = isLoadedPlotOrAgri
          ? ''
          : data.super_area && data.super_area !== '0'
            ? String(data.super_area)
            : rawArea;
        const rawCarpetArea = isLoadedPlotOrAgri
          ? ''
          : data.carpet_area && data.carpet_area !== '0'
            ? String(data.carpet_area)
            : '';
        setArea(rawArea || rawSuperArea || '');
        setSuperArea(rawSuperArea || '');
        setCarpetArea(rawCarpetArea || '');
        if (data.plot_front || data.plot_depth) {
          setPlotFront(data.plot_front ? String(data.plot_front) : '');
          setPlotDepth(data.plot_depth ? String(data.plot_depth) : '');
        } else if (data.plot_size) {
          const parts = String(data.plot_size)
            .split(/[x×*]/i)
            .map((p: string) => p.trim());
          if (parts.length === 2) {
            setPlotFront(parts[0] || '');
            setPlotDepth(parts[1] || '');
          }
        }
        const unitIntToStr: Record<number, string> = {
          1: 'Sq.Ft',
          2: 'Sq.Yd',
          3: 'Sq.Yd',
          4: 'Ares',
          5: 'Acre',
          6: 'Bigha',
        };
        if (data.area_unit != null) {
          setAreaUnit(unitIntToStr[Number(data.area_unit)] || 'Sq.Ft');
        }
        if (data.expected_price != null && Number(data.expected_price) > 0) {
          syncPriceFromRupees(Number(data.expected_price));
        } else {
          setExpectedPrice('0');
          setPriceInput('');
        }
        setPricePerUnit(data.priceper_unitvalue != null ? String(data.priceper_unitvalue) : '0');
        setPriceNegotiable(Number(data.price_negociable) === 1);
        setExtraCharge(Number(data.extra_charge_apply) === 1);
        setTransactionType(data.transaction_type != null && Number(data.transaction_type) > 0 ? Number(data.transaction_type) : 1);
        setPropertyOwnership(data.property_ownership != null ? Number(data.property_ownership) : 2);
        setPossessionStatus(data.possession_status != null ? Number(data.possession_status) : 1);
        setConstructionAge(data.construction_age || '0-1 Year');
        setNoofBhk(data.noof_bhk != null ? Number(data.noof_bhk) : 2);
        setConstructedFloors(data.constructed_floors != null ? Number(data.constructed_floors) : 1);
        setTotalFloors(data.noof_floors != null ? Number(data.noof_floors) : 4);
        setWhichFloor(data.property_which_floors != null && data.property_which_floors !== '' ? String(data.property_which_floors) : '2');
        setBathrooms(
          data.baathroom != null
            ? Number(data.baathroom)
            : data.bathrooms != null
              ? Number(data.bathrooms)
              : 0
        );
        setBalconies(data.balcony != null ? Number(data.balcony) : 1);
        setProjectName(data.project_name || '');
        setRoadWidth(
          data.width_facing_road != null &&
            String(data.width_facing_road).trim() !== '' &&
            String(data.width_facing_road).trim() !== '0'
            ? String(data.width_facing_road)
            : ''
        );
        setFacing(data.facing != null && Number(data.facing) > 0 ? Number(data.facing) : 0);
        setIsCorner(Number(data.corner) === 1);
        setBoundary(Number(data.boundary) === 1);
        setRentalAllowFor(data.rentalallow_forid || 'Family');
        setWhichPartToRent(data.whichpart_torent != null ? Number(data.whichpart_torent) : 1);
        setFloorToRent(data.floor_torent != null ? Number(data.floor_torent) : 0);
        setDescription(data.description || '');
        setHideImages(Number(data.hide_images) === 1);
        const loadedPlacement = String(data.placement || 'NORMAL').toUpperCase();
        setPlacement(
          loadedPlacement === 'ALWAYSTOP' || loadedPlacement === 'TOP' ? loadedPlacement : 'NORMAL'
        );

        if (data.images) {
          let parsedImages: string[] = [];
          if (Array.isArray(data.images)) {
            parsedImages = data.images;
          } else if (typeof data.images === 'string') {
            const trimmed = data.images.trim();
            if (trimmed.startsWith('[')) {
              try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) parsedImages = parsed;
              } catch {
                parsedImages = trimmed.split(',').map((s: string) => s.trim()).filter(Boolean);
              }
            } else {
              parsedImages = trimmed.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
          setImages(
            parsedImages
              .map((u) => String(u).trim())
              .filter(Boolean)
              .map((u) => (u.startsWith('uploads/') ? `/${u}` : u))
          );
        } else {
          setImages([]);
        }

        if (data.pg_details) {
          setPgName(data.pg_details.pg_name || '');
          setPgCategory(data.pg_details.available_category != null ? Number(data.pg_details.available_category) : 1);
          setPgGender(data.pg_details.gender != null ? Number(data.pg_details.gender) : 1);
          setPgRoomType(data.pg_details.room_type != null ? Number(data.pg_details.room_type) : 1);
          setPgFoodOption(data.pg_details.food_option != null ? Number(data.pg_details.food_option) : 2);
          setPgFoodType(data.pg_details.food_type != null ? Number(data.pg_details.food_type) : 1);
          setPgSmoking(Number(data.pg_details.smoking) === 1);
          setPgAlcohol(Number(data.pg_details.alcohol) === 1);
          setPgMeals(
            data.pg_details.meal_type
              ? String(data.pg_details.meal_type).split(',').map((s: string) => s.trim()).filter(Boolean)
              : []
          );
        }

        // Parse amenities: if explicit `data.amenities` is saved, use it as exact source of truth;
        // only fall back to legacy `feature_*` flags when `data.amenities` is absent.
        const selected = new Set<string>();
        const hasExplicitAmenities =
          data.amenities !== null &&
          data.amenities !== undefined &&
          String(data.amenities).trim() !== '';

        if (!hasExplicitAmenities) {
          if (Number(data.feature_watersupply) === 1) selected.add('WATER_SUPPLY');
          if (Number(data.feature_electricityconnection) === 1) selected.add('ELECTRICITY');
          if (Number(data.featurepowerbackup) === 1) selected.add('POWER_BACKUP');
          if (Number(data.feature_lift) === 1) selected.add('LIFT');
          if (Number(data.feature_park) === 1) selected.add('PARK');
          if (Number(data.feature_ownparking) === 1) selected.add('OWN_PARKING');
          if (Number(data.feature_visitparking) === 1) selected.add('VISITOR_PARKING');
          if (Number(data.feature_intercomfac) === 1) selected.add('INTERCOM');
          if (Number(data.feature_clubhosue) === 1) selected.add('CLUB_HOUSE');
          if (Number(data.feature_swimming) === 1) selected.add('SWIMMING_POOL');
          if (Number(data.feature_fitness) === 1) selected.add('GYM');
          if (Number(data.feature_gatedcomm) === 1) selected.add('GATED_COMMUNITY');
          if (Number(data.feature_security) === 1) selected.add('SECURITY');
        } else {
          let rawAmenities: string[] = [];
          if (Array.isArray(data.amenities)) {
            rawAmenities = data.amenities;
          } else if (typeof data.amenities === 'string') {
            const trimmed = data.amenities.trim();
            if (trimmed.startsWith('[')) {
              try {
                const parsedAmenities = JSON.parse(trimmed);
                if (Array.isArray(parsedAmenities)) rawAmenities = parsedAmenities;
              } catch {
                rawAmenities = trimmed.split(',').map((s: string) => s.trim()).filter(Boolean);
              }
            } else {
              rawAmenities = trimmed.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
          const labelToCode: Record<string, string> = {
            'water supply': 'WATER_STORAGE',
            'water storage': 'WATER_STORAGE',
            '24x7 water supply': 'WATER_STORAGE',
            'electricity': 'ELECTRICITY',
            'electricity con.': 'ELECTRICITY',
            'power backup': 'POWER_BACKUP',
            '100% power backup': 'POWER_BACKUP',
            'lift': 'LIFT',
            'elevator / lift': 'LIFT',
            'park': 'PARK',
            'park / green zone': 'PARK',
            'own parking': 'OWN_PARKING',
            'covered car parking': 'OWN_PARKING',
            'visitor parking': 'VISITOR_PARKING',
            'intercom': 'INTERCOM',
            'intercom facility': 'INTERCOM',
            'club house': 'CLUB_HOUSE',
            'club house / hall': 'CLUB_HOUSE',
            'club house / community center': 'CLUB_HOUSE',
            'swimming pool': 'SWIMMING_POOL',
            'gym': 'GYM',
            'fitness centre / gym': 'GYM',
            'fitness gym center': 'GYM',
            'security': 'SECURITY',
            'security / fire alarm': 'SECURITY',
            '24x7 security & cctv': 'SECURITY',
            'gated community': 'GATED_COMMUNITY',
            'gated society': 'GATED_COMMUNITY',
            'gated township': 'GATED_COMMUNITY',
          };
          rawAmenities.forEach((a: string) => {
            const val = String(a).trim();
            if (!val) return;
            const low = val.toLowerCase();
            const mapped = labelToCode[low];
            if (mapped) {
              selected.add(mapped);
            } else {
              selected.add(val);
            }
          });
        }
        setSelectedAmenities(Array.from(selected));
      } catch (err: any) {
        setError(err.message || 'Error loading property');
      } finally {
        setFetching(false);
      }
    };

    fetchProperty();
  }, [propertyId]);

  // 2. REAL FILE UPLOAD LOGIC WITH STATUTORY VALIDATION (MULTI-FILE BATCH SUPPORT)
  const processFiles = async (selectedFiles: FileList | File[]) => {
    // 1. Snapshot immediately into detached JavaScript Array so DOM FileList mutations never truncate files
    const files = Array.from(selectedFiles);
    if (!files || files.length === 0) return;

    setUploadError('');
    setUploadSuccess('');
    setError('');

    const currentCount = images.length;
    if (currentCount >= 10) {
      setUploadError('Maximum 10 photos allowed for listing.');
      return;
    }

    const availableSlots = 10 - currentCount;
    const filesToUpload = files.slice(0, availableSlots);
    if (files.length > availableSlots) {
      setUploadError(`Only ${availableSlots} slots remaining. Selected ${files.length} photos; only the first ${availableSlots} will be uploaded.`);
    }

    const allowedMime = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const allowedExt = ['png', 'jpg', 'jpeg', 'webp'];

    const validFiles: File[] = [];
    const validationErrors: string[] = [];

    for (const file of filesToUpload) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const isExtValid = allowedExt.includes(ext);
      const isMimeValid = file.type ? (allowedMime.includes(file.type.toLowerCase()) || file.type.startsWith('image/')) : true;

      if (!isExtValid && !isMimeValid) {
        validationErrors.push(`"${file.name}" invalid format`);
        continue;
      }
      if (file.size < 10 * 1024) {
        validationErrors.push(`"${file.name}" too small (${(file.size / 1024).toFixed(1)}KB < 10KB)`);
        continue;
      }
      if (file.size > 2 * 1024 * 1024) {
        validationErrors.push(`"${file.name}" exceeds 2MB (${(file.size / (1024 * 1024)).toFixed(1)}MB)`);
        continue;
      }
      validFiles.push(file);
    }

    if (validationErrors.length > 0) {
      setUploadError(`Skipped: ${validationErrors.join(', ')}`);
    }

    if (validFiles.length === 0) return;

    setUploadingImage(true);
    const token = localStorage.getItem('access_token');
    const newUploadedUrls: string[] = [];
    const uploadErrors: string[] = [];

    try {
      // Upload all valid files concurrently via Promise.all
      const uploadPromises = validFiles.map(async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        try {
          const res = await fetch('/v1/properties/upload-image', {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: formData,
          });

          if (res.ok) {
            const data = await res.json();
            return { success: true, url: data.url, name: file.name };
          } else {
            const errData = await res.json().catch(() => ({}));
            return { success: false, error: errData.detail || `Upload failed for ${file.name}` };
          }
        } catch (err: any) {
          return { success: false, error: err.message || `Network error on ${file.name}` };
        }
      });

      const results = await Promise.all(uploadPromises);

      results.forEach((r) => {
        if (r.success && r.url) {
          newUploadedUrls.push(r.url);
        } else if (r.error) {
          uploadErrors.push(r.error);
        }
      });

      if (newUploadedUrls.length > 0) {
        setImages((prev) => [...prev, ...newUploadedUrls]);
        setUploadSuccess(
          newUploadedUrls.length === 1
            ? '1 photo uploaded successfully!'
            : `Successfully uploaded ${newUploadedUrls.length} photos!`
        );
      }

      if (uploadErrors.length > 0) {
        setUploadError((prev) => (prev ? `${prev} | ${uploadErrors.join(', ')}` : uploadErrors.join(', ')));
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = Array.from(e.target.files);
      if (fileInputRef.current) fileInputRef.current.value = '';
      processFiles(selected);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const dropped = Array.from(e.dataTransfer.files);
      processFiles(dropped);
    }
  };

  const handleAddImageUrl = () => {
    if (!newImageUrl.trim()) return;
    if (images.length >= 10) {
      setError('Maximum 10 photos allowed.');
      return;
    }
    setImages((prev) => [...prev, newImageUrl.trim()]);
    setNewImageUrl('');
    setError('');
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMakeCoverImage = (index: number) => {
    if (index === 0) return;
    setImages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      return [moved, ...copy];
    });
  };

  const handleToggleAmenity = (code: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleToggleMeal = (meal: string) => {
    setPgMeals((prev) =>
      prev.includes(meal) ? prev.filter((m) => m !== meal) : [...prev, meal]
    );
  };

  const copyCoordinates = () => {
    navigator.clipboard.writeText(`${lat}, ${long}`);
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 2000);
  };

  // Show Active Amenities only for Built-up Residential (Flat/Apartment, House/Villa, Builder Floor) & PG
  const showActiveAmenities =
    propertyType === 3 || (lookingType === 1 && [1, 2, 4].includes(subcatType));

  // Form Submission
  const failValidation = (
    msg: string,
    section: 'user' | 'location' | 'specs' | 'price' | 'features' | 'media'
  ) => {
    setError(msg);
    setActiveSection(section);
    const el = document.getElementById(`section-${section}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    // Compulsory 8 Fields Validation:
    // 1. Name, 2. Mobile No, 3. Property Address, 4. Property Category (+ Sub-Type),
    // 5. Total Area, 6. Property Rate, 7. Facing Road Width, 8. Facing Direction
    if (!ownerName.trim()) {
      failValidation('Name (Owner / Contact Name) is required.', 'user');
      return;
    }
    const mobileDigits = ownerMobile.replace(/\D/g, '');
    if (!ownerMobile.trim() || mobileDigits.length < 10) {
      failValidation('Valid 10-digit Mobile Number is required.', 'user');
      return;
    }
    if (!(locationText.trim() || sublocality.trim())) {
      failValidation('Property Address is required.', 'location');
      return;
    }
    if (!lookingType || lookingType <= 0) {
      failValidation('Property Category is required (Residential / Commercial / Agricultural / Industrial).', 'specs');
      return;
    }
    if (!subcatType || subcatType <= 0) {
      failValidation('Property Sub-Type is required.', 'specs');
      return;
    }
    const totalAreaNum = parseFloat(area);
    if (!area.trim() || isNaN(totalAreaNum) || totalAreaNum <= 0) {
      failValidation('Total Area is required and must be greater than 0.', 'specs');
      return;
    }
    const priceNum = parseFloat(expectedPrice);
    if (isNaN(priceNum) || priceNum <= 0) {
      failValidation('Property Rate (Expected Price) is required and must be greater than 0.', 'price');
      return;
    }
    const roadWidthNum = parseFloat(roadWidth);
    if (!roadWidth.trim() || isNaN(roadWidthNum) || roadWidthNum <= 0) {
      failValidation('Facing Road Width (in Foot) is required.', 'features');
      return;
    }
    if (!facing || facing <= 0) {
      failValidation('Facing Direction is required.', 'features');
      return;
    }

    const isPlotSubcat = [3, 7, 8, 11].includes(subcatType);
    if (propertyType === 2) {
      if (!isPlotSubcat) {
        const c = parseFloat(carpetArea) || 0;
        const s = parseFloat(superArea) || 0;
        if (c > 0 && s > 0 && c >= s) {
          failValidation('Carpet area must be strictly less than super area.', 'specs');
          return;
        }
      }
      if (!transactionType) {
        failValidation('Transaction Type is required for Sale property.', 'specs');
        return;
      }
    }

    if (propertyType === 1 && whichPartToRent === 2 && floorToRent === 0) {
      failValidation('Floor to rent is mandatory when renting some part of property.', 'specs');
      return;
    }

    if (propertyType === 3 && pgFoodOption === 1 && pgMeals.length === 0) {
      failValidation('Please select at least one meal type (Breakfast/Lunch/Dinner) when food option is enabled.', 'specs');
      return;
    }

    setLoading(true);

    // Map dynamic amenities to specific columns (only when applicable to selected property type)
    const hasAmenity = (code: string) => showActiveAmenities && selectedAmenities.includes(code);

    const payload: any = {
      property_type: propertyType,
      looking_type: lookingType,
      looking_subcat_type: subcatType,
      source_type: sourceType,
      source_owner_name: ownerName.trim(),
      source_owner_email: ownerEmail.trim() || null,
      source_owner_mobile: ownerMobile.trim(),
      state_id: 1,
      city_id: 1,
      sublocality_address: locationText.trim() || sublocality.trim() || unitStreet.trim() || '',
      location: locationText.trim() || sublocality.trim() || '',
      nearby_area: nearbyArea.trim() || null,
      pincode: pincode.trim() || '0',
      street_no: unitStreet.trim() || null,
      location_lat: lat,
      location_long: long,
      expected_price: priceNum,
      priceper_unitvalue: parseFloat(pricePerUnit) || 0,
      price_negociable: priceNegotiable ? 1 : 0,
      extra_charge_apply: extraCharge ? 1 : 0,
      transaction_type: propertyType === 2 ? transactionType : 0,
      property_ownership: propertyOwnership,
      possession_status: possessionStatus,
      construction_age: constructionAge,
      super_area: isPlotSubcat ? '0' : (superArea || '0'),
      carpet_area: isPlotSubcat ? '0' : (carpetArea || '0'),
      area: area || (isPlotSubcat ? '0' : superArea) || '0',
      plot_front: plotFront.trim() || null,
      plot_depth: plotDepth.trim() || null,
      plot_size:
        plotFront.trim() && plotDepth.trim()
          ? `${plotFront.trim()} x ${plotDepth.trim()}`
          : null,
      area_unit:
        areaUnit === 'Sq.Yd'
          ? 2
          : areaUnit === 'Ares'
            ? 4
            : areaUnit === 'Acre'
              ? 5
              : areaUnit === 'Bigha'
                ? 6
                : 1,
      noof_bhk: [3, 7, 8, 11].includes(subcatType) ? 0 : noofBhk,
      constructed_floors: constructedFloors,
      noof_floors: totalFloors,
      property_which_floors: whichFloor,
      balcony: balconies,
      project_name: projectName.trim() || null,
      rentalallow_forid: rentalAllowFor,
      whichpart_torent: whichPartToRent,
      floor_torent: floorToRent,
      boundary: boundary ? 1 : 0,
      width_facing_road: roadWidth,
      facing: facing,
      corner: isCorner ? 1 : 0,
      // 13 specific column flags (exact 1:1 match with ticked amenities)
      feature_watersupply: hasAmenity('WATER_SUPPLY') ? 1 : 0,
      feature_electricityconnection: hasAmenity('ELECTRICITY') ? 1 : 0,
      featurepowerbackup: hasAmenity('POWER_BACKUP') ? 1 : 0,
      feature_lift: hasAmenity('LIFT') ? 1 : 0,
      feature_park: hasAmenity('PARK') ? 1 : 0,
      feature_ownparking: hasAmenity('OWN_PARKING') ? 1 : 0,
      feature_visitparking: hasAmenity('VISITOR_PARKING') ? 1 : 0,
      feature_intercomfac: hasAmenity('INTERCOM') ? 1 : 0,
      feature_clubhosue: hasAmenity('CLUB_HOUSE') ? 1 : 0,
      feature_swimming: hasAmenity('SWIMMING_POOL') ? 1 : 0,
      feature_fitness: hasAmenity('GYM') ? 1 : 0,
      feature_gatedcomm: hasAmenity('GATED_COMMUNITY') ? 1 : 0,
      feature_security: hasAmenity('SECURITY') ? 1 : 0,
      // Full dynamic list stored as JSON string
      amenities: showActiveAmenities ? JSON.stringify(selectedAmenities) : JSON.stringify([]),
      description: description.trim() || null,
      images: images.length > 0 ? JSON.stringify(images) : null,
      hide_images: hideImages ? 1 : 0,
      placement,
    };

    if (propertyType === 3) {
      payload.pg_details = {
        pg_name: pgName.trim() || 'PG Accommodation',
        available_category: pgCategory,
        gender: pgGender,
        room_type: pgRoomType,
        food_option: pgFoodOption,
        food_type: pgFoodType,
        meal_type: pgMeals.join(', '),
        smoking: pgSmoking ? 1 : 0,
        alcohol: pgAlcohol ? 1 : 0,
      };
    }

    try {
      const token = localStorage.getItem('access_token');
      const url = propertyId
        ? `/v1/properties/tbl/${propertyId}`
        : fromLeadId
        ? `/v1/leads/${encodeURIComponent(fromLeadId)}/convert-to-property`
        : '/v1/properties/create';
      const method = propertyId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to save property listing');
      }

      setSuccess(
        fromLeadId
          ? `Lead ${fromLeadId} converted to Inventory ${data.propertyid_no || ''} successfully!`
          : `Inventory ${data.propertyid_no || 'listing'} successfully saved!`
      );
      setTimeout(() => {
        onSuccess(data);
      }, 1200);
    } catch (err: any) {
      setError(err.message || 'An error occurred during submission.');
    } finally {
      setLoading(false);
    }
  };

  const steps = [
    { id: 'user', label: '1. Seller Profile', icon: User },
    { id: 'location', label: '2. Location & Geo', icon: MapPin },
    { id: 'specs', label: '3. Inventory Specs', icon: Building },
    { id: 'price', label: '4. Commercials', icon: DollarSign },
    { id: 'features', label: '5. Amenities (Dynamic)', icon: Sparkles },
    { id: 'media', label: '6. Media Gallery', icon: Camera },
  ];

  if (fetching) {
    return (
      <div className="p-20 text-center">
        <div className="animate-spin w-10 h-10 border-4 border-rose-500 border-t-transparent rounded-full mx-auto mb-4"></div>
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">Loading Inventory Dossier...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* 1. ULTRA-MODERN HEADER DOCK */}
      <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-rose-400 uppercase">
              <button
                type="button"
                onClick={onBack}
                className="hover:underline flex items-center gap-1 text-slate-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Inventory
              </button>
              <span>/</span>
              <span>Propira Engine</span>
              <span>/</span>
              <span className="text-white font-bold">124-Attribute Schema</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex flex-wrap items-center gap-3">
              {propertyId
                ? 'Edit Inventory Listing'
                : fromLeadId
                ? `Convert Lead ${fromLeadId} → Inventory`
                : 'Register New Inventory'}
              <span className="text-xs px-3 py-1 rounded-full font-bold bg-[#E11D2E]/20 text-rose-200 border border-[#E11D2E]/40">
                {propertyType === 2 ? 'For Sale' : propertyType === 1 ? 'For Rent' : 'PG Stay'}
              </span>
              {fromLeadId && !propertyId && (
                <span className="text-xs px-3 py-1 rounded-full font-bold bg-[#CE0000]/40 text-indigo-100 border border-indigo-400/40">
                  Pre-filled from Lead {fromLeadId}
                </span>
              )}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xl">
              Enterprise inventory ingestion engine with real-time statutory validation, automatic Indian rupee conversion, and dual-layer database mapping.
            </p>
          </div>

          {/* Segmented Modern Switcher */}
          <div className="flex items-center bg-slate-800/80 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700/60 shadow-inner self-start lg:self-center">
            <button
              type="button"
              onClick={() => setPropertyType(2)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                propertyType === 2
                  ? 'bg-[#CE0000] text-white shadow-lg shadow-[#CE0000]/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              Sell Inventory
            </button>
            <button
              type="button"
              onClick={() => setPropertyType(1)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                propertyType === 1
                  ? 'bg-[#CE0000] text-white shadow-lg shadow-[#CE0000]/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Rent Inventory
            </button>
            <button
              type="button"
              onClick={() => setPropertyType(3)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                propertyType === 3
                  ? 'bg-[#CE0000] text-white shadow-lg shadow-[#CE0000]/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              PG Stay
            </button>
          </div>
        </div>

        {/* 2. PROGRESS STEPPER */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-8 pt-6 border-t border-slate-800/80">
          {steps.map((s) => {
            const Icon = s.icon;
            const isCurrent = activeSection === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveSection(s.id as any);
                  const el = document.getElementById(`section-${s.id}`);
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={`text-left p-2.5 rounded-xl transition-all border flex items-center gap-2.5 ${
                  isCurrent
                    ? 'bg-[#CE0000]/20 border-[#CE0000]/50 text-white'
                    : 'bg-slate-800/30 border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                    isCurrent ? 'bg-[#E11D2E] text-white' : 'bg-slate-700/60 text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-[#CE0000]/20 shadow-sm p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#CE0000]">
          <Sparkles className="w-4 h-4" />
          <span>AI Auto-Fill Inventory (Paste 1-line description to auto-fill all fields)</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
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
            placeholder='e.g. "150 gaj residential plot Tijara Road Alwar 45 lakh 30 ft road boundary wall"'
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#CE0000]"
          />
          <button
            type="button"
            disabled={aiFillBusy || aiFillText.trim().length < 3}
            onClick={handleAiAutoFill}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>{aiFillBusy ? 'Parsing...' : 'AI Fill'}</span>
          </button>
        </div>
        {aiFillMsg && <p className="text-[11px] font-semibold text-emerald-600">{aiFillMsg}</p>}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-red-600 dark:text-red-400 text-sm shadow-sm animate-shake">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}
      {success && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-600 dark:text-emerald-400 text-sm shadow-sm">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span className="font-medium">{success}</span>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="space-y-8">
        {/* ========================================================= */}
        {/* CARD 1: SELLER & CONTACT (USER INFO)                      */}
        {/* ========================================================= */}
        <div
          id="section-user"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center shadow-md shadow-rose-500/20">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Seller & Ownership Dossier
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Direct owner identity, contact credentials, and lead intake routing.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 01
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
              Posting As / Source Entity
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 2, label: 'Direct Owner', desc: 'Individual or family property owner' },
                { id: 1, label: 'Certified Agent', desc: 'Registered real estate broker or franchisee' },
                { id: 3, label: 'Builder / Developer', desc: 'Authorized construction or project firm' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSourceType(s.id)}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    sourceType === s.id
                      ? 'border-[#CE0000] bg-[#CE0000]/5 dark:bg-[#CE0000]/20 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{s.label}</span>
                    {sourceType === s.id && (
                      <span className="w-4 h-4 rounded-full bg-[#CE0000] text-white flex items-center justify-center text-[10px]">
                        ✓
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{s.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Owner / Contact Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                {ownerMobile && !/[xX*]/.test(ownerMobile) && ownerMobile.replace(/\D/g, '').length >= 10 && (
                  <a
                    href={
                      ownerMobile.replace(/\D/g, '').length === 10
                        ? `tel:+91${ownerMobile.replace(/\D/g, '')}`
                        : `tel:+${ownerMobile.replace(/\D/g, '')}`
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                    title="Call Seller"
                  >
                    <PhoneCall className="w-3 h-3" />
                    Call Seller
                  </a>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-xs font-bold text-slate-400">+91</span>
                <input
                  type="tel"
                  required
                  value={ownerMobile}
                  onChange={(e) => setOwnerMobile(e.target.value)}
                  placeholder="98765 43210"
                  className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Email Address (Optional)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="ramesh@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                />
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CARD 2: LOCATION & GEO-COORDINATES                       */}
        {/* ========================================================= */}
        <div
          id="section-location"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Geo-Location & Address Mapping
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Precise geographic coordinates and localized neighborhood identification.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 02
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Step 1: Search Location / Address First */}
            <div className="sm:col-span-2 relative">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Property Address <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  disabled={geocodingBusy || !locationText.trim()}
                  onClick={handleFetchLatLong}
                  className="text-[11px] font-bold text-[#CE0000] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {geocodingBusy ? 'Fetching...' : 'Get Lat/Long'}
                </button>
              </div>
              <input
                type="text"
                required
                value={locationText}
                onFocus={() => setShowAddressDropdown(true)}
                onBlur={() => setTimeout(() => setShowAddressDropdown(false), 180)}
                onChange={(e) => {
                  setLocationText(e.target.value);
                  setShowAddressDropdown(true);
                }}
                placeholder="Search location first (e.g. Tijara Road, Bhagwanpura, Alwar) — auto-fills State, City, Pincode & Lat/Long"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
              {showAddressDropdown && addressSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
                  {addressSuggestions.map((s, i) => (
                    <button
                      key={`${s.description}-${i}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleSelectAddressSuggestion(s);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#CE0000] shrink-0" />
                      <span className="truncate">{s.description}</span>
                    </button>
                  ))}
                </div>
              )}
              {geocodeMsg && (
                <p className="mt-1 text-[11px] font-semibold text-emerald-600">{geocodeMsg}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Prominent Nearby Landmark (Optional)
              </label>
              <input
                type="text"
                value={nearbyArea}
                onChange={(e) => setNearbyArea(e.target.value)}
                placeholder="e.g. 500m from Cross Point Mall, Near Civil Lines"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            {/* Step 2: Auto-filled State, City, Pincode & Validity (State, Pincode & Validity hidden from UI; auto-populated in background) */}
            <div className="hidden">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">State</label>
              <input
                type="text"
                list="propira-state-list"
                disabled={!locationResolved}
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder={locationResolved ? 'e.g. Rajasthan' : 'Search location first'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <datalist id="propira-state-list">
                <option value="Rajasthan" />
                <option value="Haryana" />
                <option value="Delhi" />
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">City</label>
              <input
                type="text"
                list="propira-city-list"
                value={cityName}
                onChange={(e) => setCityName(e.target.value)}
                placeholder="e.g. Alwar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
              <datalist id="propira-city-list">
                <option value="Alwar" />
                <option value="Bhiwadi" />
                <option value="Neemrana" />
                <option value="Tapukara" />
                <option value="Behror" />
                <option value="Tijara" />
                <option value="Ramgarh" />
                <option value="Rajgarh" />
                <option value="Kishangarh Bas" />
                <option value="Shahjahanpur" />
              </datalist>
            </div>

            <div className="hidden">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Pincode</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="301001"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            <div className="hidden">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Listing Validity</label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={expireDate}
                  onChange={(e) => setExpireDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {/* Interactive Coordinates Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/5 via-teal-500/5 to-transparent border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">
                  {lat && long ? `Geographic Pinpoint: ${lat}° N, ${long}° E` : 'Geographic Pinpoint: Search location to auto-fill'}
                </span>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <input
                    type="text"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="Latitude"
                    className="w-28 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-800 dark:text-slate-200"
                  />
                  <input
                    type="text"
                    value={long}
                    onChange={(e) => setLong(e.target.value)}
                    placeholder="Longitude"
                    className="w-28 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-800 dark:text-slate-200"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyCoordinates}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 flex items-center gap-1.5 transition-all"
              >
                {copiedCoords ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCoords ? 'Copied' : 'Copy'}
              </button>
              <a
                href={`https://www.google.com/maps?q=${lat},${long}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-1.5 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Google Maps
              </a>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CARD 3: SPECS & ARCHITECTURAL LAYOUT                      */}
        {/* ========================================================= */}
        <div
          id="section-specs"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
                <Building className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Architectural Specifications & Layout
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unit dimensions, room counts, floor position, and ownership terms.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 03
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
              Property Category <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 1, label: 'Residential', icon: Home, desc: 'Apartments, Villas, Floors' },
                { id: 2, label: 'Commercial', icon: Building, desc: 'Shops, Offices, Complexes' },
                { id: 3, label: 'Agricultural', icon: Trees, desc: 'Farms, Farmlands, Bigha' },
                { id: 4, label: 'Industrial', icon: Layers, desc: 'Sheds, Plants, Warehouses' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setLookingType(c.id);
                      setSubcatType(0);
                    }}
                    className={`p-3.5 rounded-2xl border text-left transition-all ${
                      lookingType === c.id
                        ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300'
                    }`}
                  >
                    <Icon className={`w-5 h-5 mb-1.5 ${lookingType === c.id ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">{c.label}</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">{c.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Sub-Type <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={subcatType}
                onChange={(e) => setSubcatType(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              >
                <option value={0}>
                  {lookingType ? '-- Select Sub-Type --' : '-- Select Category First --'}
                </option>
                {lookingType === 1 && (
                  <>
                    <option value={1}>Flat / Apartment</option>
                    <option value={2}>Independent House / Villa</option>
                    <option value={3}>Residential Plot / Land</option>
                    <option value={4}>Builder Floor</option>
                  </>
                )}
                {lookingType === 2 && (
                  <>
                    <option value={5}>Commercial Office</option>
                    <option value={6}>Commercial Retail Shop</option>
                    <option value={7}>Commercial Plot</option>
                  </>
                )}
                {lookingType === 3 && (
                  <>
                    <option value={8}>Agricultural Farmland</option>
                    <option value={9}>Farmhouse Land</option>
                  </>
                )}
                {lookingType === 4 && (
                  <>
                    <option value={10}>Industrial Factory / Shed</option>
                    <option value={11}>Industrial Plot</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Unit / Flat / Plot No. (Optional)
              </label>
              <input
                type="text"
                value={unitStreet}
                onChange={(e) => setUnitStreet(e.target.value)}
                placeholder="e.g. Flat 302, Tower B"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Plot Size / Dimensions (Front × Depth in ft)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={plotFront}
                  onChange={(e) => handlePlotFrontChange(e.target.value)}
                  placeholder="Front (e.g. 20)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <span className="text-xs font-extrabold text-slate-400">×</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={plotDepth}
                  onChange={(e) => handlePlotDepthChange(e.target.value)}
                  placeholder="Depth (e.g. 30)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
              {(() => {
                const f = parseFloat(plotFront);
                const d = parseFloat(plotDepth);
                if (Number.isFinite(f) && Number.isFinite(d) && f > 0 && d > 0) {
                  const sqft = Number((f * d).toFixed(2));
                  const gaj = Number(((f * d) / 9).toFixed(2));
                  return (
                    <p className="mt-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {plotFront.trim()} × {plotDepth.trim()} ft = {sqft} Sq.Ft ({gaj} Gaj)
                    </p>
                  );
                }
                return null;
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Total Area <span className="text-rose-500">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. 1200"
                  className="w-2/3 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <select
                  value={areaUnit}
                  onChange={(e) => handleAreaUnitChange(e.target.value)}
                  className="w-1/3 px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="Sq.Ft">Sq.Ft</option>
                  <option value="Sq.Yd">Gaj (Sq.Yd.)</option>
                  <option value="Ares">Sq.Meter</option>
                  <option value="Bigha">Bigha</option>
                  <option value="Acre">Acre</option>
                </select>
              </div>
            </div>

            {/* Boundary Switch */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">Boundary Wall</span>
                <span className="text-[11px] text-slate-400">{boundary ? 'Constructed / Fenced' : 'Open Land'}</span>
              </div>
              <button
                type="button"
                onClick={() => setBoundary(!boundary)}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  boundary ? 'bg-[#CE0000] justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-md"></span>
              </button>
            </div>
          </div>

          {/* SALE CONDITIONAL RULES */}
          {propertyType === 2 && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 space-y-4">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider block">
                Sale Statutory Parameters & Area Compliance
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Transaction Type</label>
                  <div className="flex gap-2">
                    {[
                      { id: 1, label: 'Resale' },
                      { id: 2, label: 'New Booking' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTransactionType(t.id)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                          transactionType === t.id
                            ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Possession Status</label>
                  <div className="flex gap-2">
                    {[
                      { id: 1, label: 'Ready Possession' },
                      { id: 2, label: 'Under Construction' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPossessionStatus(p.id)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                          possessionStatus === p.id
                            ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!([3, 7, 8, 11].includes(subcatType) || lookingType === 3) && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Super Area (Sq.Ft)</label>
                      <input
                        type="number"
                        value={superArea}
                        onChange={(e) => setSuperArea(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Carpet Area (Sq.Ft)
                      </label>
                      <input
                        type="number"
                        value={carpetArea}
                        onChange={(e) => setCarpetArea(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Area Ratio Gauge */}
              {!([3, 7, 8, 11].includes(subcatType) || lookingType === 3) && areaRatio !== null && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Carpet Efficiency:</span>
                    <span
                      className={`text-xs font-extrabold px-2 py-0.5 rounded-md ${
                        areaRatio < 100
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-red-500/10 text-red-600 dark:text-red-400'
                      }`}
                    >
                      {areaRatio}% of Super Area
                    </span>
                  </div>
                  {areaRatio >= 100 && (
                    <span className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Invalid: Carpet area must be strictly less than Super Area
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* RENT CONDITIONAL RULES */}
          {propertyType === 1 && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Tenant Preference</label>
                <select
                  value={rentalAllowFor}
                  onChange={(e) => setRentalAllowFor(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="Family">Family Only</option>
                  <option value="Bachelors">Bachelors (Boys/Girls)</option>
                  <option value="Company">Company Lease</option>
                  <option value="Any">Any / No Restriction</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Lease Scope</label>
                <select
                  value={whichPartToRent}
                  onChange={(e) => setWhichPartToRent(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value={1}>Entire Property</option>
                  <option value={2}>Specific Floor / Portion</option>
                </select>
              </div>

              {whichPartToRent === 2 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Floor Level</label>
                  <select
                    value={floorToRent}
                    onChange={(e) => setFloorToRent(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value={0}>Ground Floor</option>
                    <option value={1}>1st Floor</option>
                    <option value={2}>2nd Floor</option>
                    <option value={-1}>Basement</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* PG CONDITIONAL RULES */}
          {propertyType === 3 && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">PG Hostel Name</label>
                <input
                  type="text"
                  value={pgName}
                  onChange={(e) => setPgName(e.target.value)}
                  placeholder="e.g. Om Shiv PG"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Gender Policy</label>
                <select
                  value={pgGender}
                  onChange={(e) => setPgGender(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value={1}>Boys Only</option>
                  <option value={2}>Girls Only</option>
                  <option value={3}>Unisex / Both</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Food Facility</label>
                <select
                  value={pgFoodOption}
                  onChange={(e) => setPgFoodOption(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value={1}>Food Included (Mess)</option>
                  <option value={2}>Without Food (Stay Only)</option>
                </select>
              </div>

              {pgFoodOption === 1 && (
                <div className="sm:col-span-3 flex items-center gap-4 pt-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Meals Served:</span>
                  {['Breakfast', 'Lunch', 'Dinner'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleToggleMeal(m)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                        pgMeals.includes(m)
                          ? 'bg-[#CE0000] text-white border-[#CE0000]'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* BHK & Society Details for Flats */}
          {(subcatType === 1 || subcatType === 2) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Project / Society Name</label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Royal Residency, Tijara Road"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">BHK Configuration</label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((bhk) => (
                    <button
                      key={bhk}
                      type="button"
                      onClick={() => setNoofBhk(bhk)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                        noofBhk === bhk
                          ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {bhk} {bhk === 5 ? '5+' : 'BHK'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Bathrooms</label>
                  <input
                    type="number"
                    value={bathrooms}
                    onChange={(e) => setBathrooms(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Balconies</label>
                  <input
                    type="number"
                    value={balconies}
                    onChange={(e) => setBalconies(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* CARD 4: COMMERCIALS & PRICING                             */}
        {/* ========================================================= */}
        <div
          id="section-price"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Financial Terms & Pricing Commercials
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Target price, rate formatting, Indian currency words, and negotiation rules.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 04
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Pricing Structure</label>
              <select
                value={priceFormat}
                onChange={(e) => setPriceFormat(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="Total Price">Total Expected Lump-Sum</option>
                <option value="Sq.Ft">Per Square Foot</option>
                <option value="Sq.Yd">Per Gaj (Sq.Yd.)</option>
                <option value="Ares">Per Sq.Meter</option>
                <option value="Bigha">Per Bigha</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Unit Rate (Optional)</label>
              <input
                type="number"
                value={pricePerUnit}
                onChange={(e) => setPricePerUnit(e.target.value)}
                placeholder="45000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Expected Price <span className="text-rose-500">*</span>
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-2.5 font-bold text-rose-500">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={priceInput}
                    onChange={(e) => handlePriceInputChange(e.target.value)}
                    placeholder={priceUnit === 'Lakh' ? 'e.g. 45' : priceUnit === 'Crore' ? 'e.g. 3' : priceUnit === 'Thousand' ? 'e.g. 15' : '4500000'}
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/10 text-sm font-extrabold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <select
                  value={priceUnit}
                  onChange={(e) => handlePriceUnitChange(e.target.value as PriceUnit)}
                  className="px-3 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-white dark:bg-slate-800 text-xs font-extrabold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="Lakh">Lakh</option>
                  <option value="Crore">Crore</option>
                  <option value="Thousand">Thousand</option>
                  <option value="Rupees">₹ Exact</option>
                </select>
              </div>
              <p className="mt-1 text-[11px] font-medium text-slate-400">
                Type short value (e.g. 45 + Lakh = ₹ 45 Lakh, 3 + Crore = ₹ 3 Crore)
              </p>
            </div>
          </div>

          {/* Hero Amount In Words Banner (Screenshot 9) */}
          <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 text-white border border-slate-700/80 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-rose-400 uppercase tracking-wider block mb-1">
                  Indian Currency Amount In Words
                </span>
                <p className="text-base sm:text-lg font-extrabold text-white tracking-wide">
                  {amountInWords}
                </p>
              </div>
              <div className="text-right flex flex-col items-end gap-1">
                <span className="text-sm sm:text-base font-extrabold px-3 py-1 rounded-lg bg-[#CE0000] text-white shadow-xs">
                  {formattedShortPrice}
                </span>
                <span className="text-[11px] font-mono font-semibold text-slate-300">
                  ₹ {parseFloat(expectedPrice || '0').toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 pt-2">
            <div className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">Price Negotiability</span>
                <span className="text-[11px] text-slate-400">
                  {priceNegotiable ? 'Open to buyer offers' : 'Strictly fixed pricing'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPriceNegotiable(!priceNegotiable)}
                className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  priceNegotiable ? 'bg-[#CE0000] justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-md"></span>
              </button>
            </div>

            <div className="hidden items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">Statutory Extra Charges</span>
                <span className="text-[11px] text-slate-400">
                  {extraCharge ? 'Registry, GST or maintenance apply' : 'All-inclusive price'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExtraCharge(!extraCharge)}
                className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  extraCharge ? 'bg-[#CE0000] justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-md"></span>
              </button>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CARD 5: FEATURES & DYNAMIC AMENITIES FROM DATABASE        */}
        {/* ========================================================= */}
        <div
          id="section-features"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 to-pink-600 text-white flex items-center justify-center shadow-md shadow-rose-500/20">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Inventory Features & Community Amenities
                  </h3>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    100% Dynamic Master Sync
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Dynamic master options configured from Admin Panel (zero hardcoded enums).
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 05
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Facing Road Width <span className="text-rose-500">*</span>
              </label>
              <div className="flex">
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={roadWidth}
                  onChange={(e) => setRoadWidth(e.target.value)}
                  placeholder="e.g. 30"
                  className="w-full px-3.5 py-2.5 rounded-l-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold"
                />
                <span className="px-4 py-2.5 rounded-r-xl border border-l-0 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-500 flex items-center">
                  Foot
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                Cardinal Facing Direction <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={facing}
                onChange={(e) => setFacing(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-semibold"
              >
                <option value={0}>-- Select Facing Direction --</option>
                <option value={1}>East Facing (Sunrise)</option>
                <option value={2}>West Facing</option>
                <option value={3}>North Facing</option>
                <option value={4}>South Facing</option>
                <option value={5}>North-East (Ishan)</option>
                <option value={6}>North-West</option>
                <option value={7}>South-East</option>
                <option value={8}>South-West</option>
              </select>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">Corner Plot Position</span>
                <span className="text-[11px] text-slate-400">{isCorner ? 'Dual Road Access' : 'Single Road Facing'}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCorner(!isCorner)}
                className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  isCorner ? 'bg-[#CE0000] justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-md"></span>
              </button>
            </div>
          </div>

          {/* DYNAMIC AMENITIES GRID (LOADED FROM DB) — Shown only for Flat/Apartment, House/Villa, Builder Floor & PG */}
          {showActiveAmenities && (
          <div className="pt-2">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Active Amenities from Database Registry ({dynamicAmenitiesList.length})
                </span>
                {loadingSchema && (
                  <RefreshCw className="w-3.5 h-3.5 text-rose-500 animate-spin" />
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const allCodes = dynamicAmenitiesList.map((a) => a.code);
                    if (selectedAmenities.length === allCodes.length) {
                      setSelectedAmenities([]);
                    } else {
                      setSelectedAmenities(allCodes);
                    }
                  }}
                  className="text-xs font-bold text-[#CE0000] hover:underline"
                >
                  {selectedAmenities.length === dynamicAmenitiesList.length ? 'Clear All' : 'Select All'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
              {dynamicAmenitiesList.map((item) => {
                const active = selectedAmenities.includes(item.code);
                // Look for an icon or default to Sparkles
                const fallbackMatch = DEFAULT_AMENITIES.find(
                  (d) => d.code === item.code || d.code.replace(/_/g, '') === item.code.replace(/_/g, '')
                );
                const IconComponent = (fallbackMatch && (fallbackMatch as any).icon) || Sparkles;

                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => handleToggleAmenity(item.code)}
                    className={`relative p-4 rounded-2xl border text-center flex flex-col items-center justify-center gap-2.5 transition-all group ${
                      active
                        ? 'border-[#CE0000]/60 bg-[#CE0000]/5 dark:bg-[#CE0000]/25 shadow-sm ring-1 ring-[#CE0000]/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-60 hover:opacity-100 hover:border-slate-300'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-[#CE0000] text-white flex items-center justify-center text-[9px] shadow-xs">
                        ✓
                      </span>
                    )}
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 ${
                        active
                          ? 'bg-[#CE0000] text-white shadow-sm shadow-[#CE0000]/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 line-clamp-1">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
            {(() => {
              const registryCodes = new Set(dynamicAmenitiesList.map((a) => a.code));
              const extraSelected = selectedAmenities.filter((c) => !registryCodes.has(c));
              if (extraSelected.length === 0) return null;
              return (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Additional Owner-Selected Amenities
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {extraSelected.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleToggleAmenity(code)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#CE0000]/10 border border-[#CE0000]/40 text-[#CE0000] text-xs font-bold cursor-pointer"
                      >
                        <span>✓ {code.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* CARD 6: MEDIA GALLERY & REAL FILE UPLOADS                 */}
        {/* ========================================================= */}
        <div
          id="section-media"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6"
        >
          {/* Native HTML5 File Input (Accessible & Ref Independent) */}
          <input
            id="property-photo-file-input"
            type="file"
            ref={fileInputRef}
            multiple
            accept="image/png,image/jpeg,image/jpg,image/webp,.png,.jpg,.jpeg,.webp"
            onChange={handleFileInputChange}
            className="hidden"
          />

          <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-purple-500/20">
                <Camera className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Media Gallery & Marketing Narrative
                  </h3>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    v2.5 Native File Engine
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Upload high-definition photographs and craft compelling listing highlights.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Section 06
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Hide Inventory Images on Public Website
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                When enabled, property photos are hidden on the website and a blurred &ldquo;Request Photos&rdquo; card is shown instead.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={hideImages}
                onChange={(e) => setHideImages(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#CE0000]"></div>
            </label>
          </div>

          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Listing Placement Priority
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Controls display order on website: Always Top &rarr; Top &rarr; Normal (then newest).
              </p>
            </div>
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as 'NORMAL' | 'TOP' | 'ALWAYSTOP')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              <option value="NORMAL">Normal</option>
              <option value="TOP">Top</option>
              <option value="ALWAYSTOP">Always Top</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Marketing Narrative / Description
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide a comprehensive narrative of the property: key highlights, sunlight exposure, quality of construction, nearby schools, market connectivity..."
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Section 06 In-Place Feedback Alerts */}
          {uploadError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between text-rose-600 dark:text-rose-400 text-xs shadow-xs animate-shake">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span className="font-bold">{uploadError}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadError('')}
                className="text-xs font-bold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {uploadSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs shadow-xs">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span className="font-bold">{uploadSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadSuccess('')}
                className="text-xs font-bold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* REAL DRAG & DROP PHOTO UPLOAD ZONE */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`p-6 sm:p-8 rounded-3xl border-2 border-dashed transition-all text-center space-y-4 select-none ${
              isDragging
                ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/30 scale-[1.01]'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/20 hover:border-rose-400'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 flex items-center justify-center mx-auto shadow-inner">
              {uploadingImage ? (
                <RefreshCw className="w-8 h-8 animate-spin" />
              ) : (
                <ImagePlus className="w-8 h-8" />
              )}
            </div>

            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                {uploadingImage ? 'Uploading & Processing Image...' : 'Click or Drag & Drop Inventory Photos Here'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Select PNG, JPG, JPEG, or WEBP photos from your computer or phone.
              </p>
            </div>

            {/* Specifications Chips */}
            <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl mx-auto pt-1">
              {[
                'Max 10 Photos',
                'Min 10KB Size',
                'Max 2MB per Image',
                'PNG / JPG / JPEG / WEBP',
                '600 x 400 Recommended',
              ].map((spec) => (
                <span
                  key={spec}
                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs"
                >
                  * {spec}
                </span>
              ))}
            </div>

            {/* Native HTML5 Label Button */}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <label
                htmlFor="property-photo-file-input"
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-rose-500/25 transition-all cursor-pointer select-none"
              >
                <Camera className="w-4 h-4" />
                {uploadingImage ? 'Uploading...' : 'Choose Photos From Device'}
              </label>
            </div>
          </div>

          {/* Add Image URL Input Bar (Alternative Option) */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-400">Or enter direct photo link:</span>
            <div className="flex gap-2 w-full sm:w-auto flex-1 max-w-lg">
              <input
                type="text"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg or /uploads/properties/prop_1.jpg"
                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer"
              >
                Add URL
              </button>
            </div>
          </div>

          {/* Gallery Grid of Uploaded Photos */}
          {images.length > 0 && (
            <div className="pt-6 border-t border-slate-200 dark:border-slate-700/60">
              <div className="flex items-center justify-between mb-3 text-left">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Uploaded Photos ({images.length} of 10)
                </span>
                <span className="text-[11px] text-slate-400">
                  Click "Set Cover" to reorder primary photo
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                {images.map((img, idx) => (
                  <div
                    key={idx}
                    className={`relative group rounded-2xl overflow-hidden border transition-all aspect-video bg-slate-100 dark:bg-slate-800 shadow-sm ${
                      idx === 0
                        ? 'ring-2 ring-rose-500 border-rose-500'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <img
                      src={img.startsWith('uploads/') ? `/${img}` : img}
                      alt={`Property ${idx + 1}`}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=400&q=80';
                      }}
                    />

                    {/* Primary Cover Badge */}
                    {idx === 0 && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-gradient-to-r from-red-600 to-rose-600 text-[10px] font-extrabold text-white shadow-md flex items-center gap-1">
                        <Star className="w-3 h-3 fill-white" /> Primary Cover
                      </span>
                    )}

                    {/* Hover Overlay Actions */}
                    <div className="absolute inset-0 bg-slate-950/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                      {idx !== 0 && (
                        <button
                          type="button"
                          onClick={() => handleMakeCoverImage(idx)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-900 text-[11px] font-bold shadow-sm transition-all cursor-pointer"
                          title="Make this the primary cover photo"
                        >
                          Set Cover
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="p-1.5 rounded-lg bg-[#E11D2E] hover:bg-[#B80000] text-white shadow-sm transition-all cursor-pointer"
                        title="Delete photo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* STICKY BOTTOM ACTION DOCK                                 */}
        {/* ========================================================= */}
        <div className="sticky bottom-4 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xl space-y-3">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-red-600 dark:text-red-400 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors"
            >
              Cancel & Exit
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
              Form ready for submission (124 attributes + {selectedAmenities.length} amenities selected)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="px-8 py-3 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-extrabold text-xs shadow-lg shadow-[#CE0000]/25 disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Validating & Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  {propertyId
                    ? 'Update Inventory Dossier'
                    : fromLeadId
                    ? 'Convert Lead & Publish Inventory'
                    : 'Save & Publish Inventory Listing'}
                </>
              )}
            </button>
          </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default PropertyForm;
