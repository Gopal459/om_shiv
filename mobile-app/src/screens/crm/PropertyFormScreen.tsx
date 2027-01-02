import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  Image,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
  StatusBar,
  Linking,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const SectionChevron: React.FC<{ expanded: boolean }> = ({ expanded }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d={expanded ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'}
      stroke={expanded ? colors.primary : colors.textSecondary}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const PhotoPlusSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 28,
  color = colors.primary,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M16 5h6M19 2v6M3 16l5-5a2 2 0 0 1 2.83 0L16 16M14 14l1-1a2 2 0 0 1 2.83 0L21 16"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CameraBtnSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

import { apiClient, resolveMediaUrl } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import { hasPermission } from '../../utils/permissions';
import { formatInrPrice, sanitizePhone } from '../../utils/formatters';
import { pickAndUploadPropertyPhotos } from '../../utils/imageUpload';
import { ScreenHeader, EmptyState, DARK_BRAND_BG } from '../../components/ui';
import { TrashIcon } from '../../components/CrmIcons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type PriceUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
type PlacementType = 'NORMAL' | 'TOP' | 'ALWAYSTOP';

const PRICE_UNIT_MULTIPLIER: Record<PriceUnit, number> = {
  Crore: 10000000,
  Lakh: 100000,
  Thousand: 1000,
  Rupees: 1,
};

const LISTING_TYPES = [
  { id: 2, label: 'For Sale' },
  { id: 1, label: 'For Rent' },
  { id: 3, label: 'PG Stay' },
];

const CATEGORIES = [
  { id: 1, label: 'Residential' },
  { id: 2, label: 'Commercial' },
  { id: 3, label: 'Agricultural' },
  { id: 4, label: 'Industrial' },
];

const SUBCATEGORIES_BY_CATEGORY: Record<number, Array<{ id: number; label: string }>> = {
  1: [
    { id: 1, label: 'Flat / Apartment' },
    { id: 2, label: 'House / Villa' },
    { id: 3, label: 'Residential Plot' },
    { id: 4, label: 'Builder Floor' },
  ],
  2: [
    { id: 5, label: 'Commercial Office' },
    { id: 6, label: 'Retail Shop' },
    { id: 7, label: 'Commercial Plot' },
  ],
  3: [
    { id: 8, label: 'Agricultural Land' },
    { id: 9, label: 'Farmhouse Land' },
  ],
  4: [
    { id: 10, label: 'Factory / Shed' },
    { id: 11, label: 'Industrial Plot' },
  ],
};

const SOURCE_TYPES = [
  { id: 2, label: 'Owner' },
  { id: 1, label: 'Broker' },
  { id: 3, label: 'Builder' },
];

const AREA_UNITS = ['Sq.Ft', 'Sq.Yd', 'Ares', 'Acre', 'Bigha'] as const;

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

const DEFAULT_AMENITIES = [
  { code: 'WATER_SUPPLY', label: 'Water Supply' },
  { code: 'ELECTRICITY', label: 'Electricity' },
  { code: 'POWER_BACKUP', label: 'Power Backup' },
  { code: 'LIFT', label: 'Lift' },
  { code: 'PARK', label: 'Park' },
  { code: 'OWN_PARKING', label: 'Car Parking' },
  { code: 'VISITOR_PARKING', label: 'Visitor Parking' },
  { code: 'INTERCOM', label: 'Intercom' },
  { code: 'CLUB_HOUSE', label: 'Club House' },
  { code: 'SWIMMING_POOL', label: 'Swimming Pool' },
  { code: 'GYM', label: 'Gym' },
  { code: 'SECURITY', label: '24x7 Security' },
  { code: 'GATED_COMMUNITY', label: 'Gated Society' },
];

const MEAL_OPTIONS = ['Breakfast', 'Lunch', 'Dinner'];

export const PropertyFormScreen: React.FC<any> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const propertyId = route?.params?.propertyId;
  const isEditMode = Boolean(propertyId);

  const canPost = hasPermission(user, 'properties', 'post_listing');
  const canVerify = hasPermission(user, 'properties', 'verify');
  const hasAccess = isEditMode ? canPost || canVerify : canPost;

  // Core taxonomy
  const [propertyType, setPropertyType] = useState<number>(2); // 1=Rent, 2=Sale, 3=PG
  const [lookingType, setLookingType] = useState<number>(1); // 1=Res, 2=Comm, 3=Agri, 4=Ind
  const [subcatType, setSubcatType] = useState<number>(1);

  // Owner / Source
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [sourceType, setSourceType] = useState<number>(2);

  // Collapsible section cards state (Section 1 open by default to minimize scrolling)
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({
    1: true,
    2: false,
    3: false,
    4: false,
    5: false,
    6: false,
  });

  const toggleSection = useCallback((secId: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenSections((prev) => ({ ...prev, [secId]: !prev[secId] }));
  }, []);

  const allSectionsOpen = useMemo(
    () => [1, 2, 3, 4, 5, 6].every((id) => openSections[id]),
    [openSections],
  );

  const toggleAllSections = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !allSectionsOpen;
    setOpenSections({ 1: next, 2: next, 3: next, 4: next, 5: next, 6: next });
  }, [allSectionsOpen]);

  const renderSectionHeader = (secId: number, title: string, summary?: string) => {
    const expanded = Boolean(openSections[secId]);
    return (
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => toggleSection(secId)}
        style={styles.sectionHeaderRow}
        accessibilityRole="button"
        accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
      >
        <View style={styles.sectionHeaderTextCol}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {!expanded && summary ? (
            <Text style={styles.sectionSummary} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        <View style={[styles.chevronPill, expanded && styles.chevronPillOpen]}>
          <SectionChevron expanded={expanded} />
        </View>
      </TouchableOpacity>
    );
  };

  // Location
  const [sublocality, setSublocality] = useState('');
  const [locationText, setLocationText] = useState('');
  const [cityName, setCityName] = useState('');
  const [stateName, setStateName] = useState('');
  const [nearbyArea, setNearbyArea] = useState('');
  const [pincode, setPincode] = useState('');
  const [unitStreet, setUnitStreet] = useState('');
  const [lat, setLat] = useState('');
  const [long, setLong] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<
    Array<{
      description: string;
      place_id?: string;
      lat?: string;
      lng?: string;
      address?: Record<string, string>;
    }>
  >([]);
  const [showAddressDropdown, setShowAddressDropdown] = useState(false);
  const [geocodingBusy, setGeocodingBusy] = useState(false);
  const [geocodeMsg, setGeocodeMsg] = useState<string | null>(null);
  const autocompleteSeqRef = useRef(0);

  // Specs
  const [area, setArea] = useState('');
  const [areaUnit, setAreaUnit] = useState<string>('Sq.Ft');
  const [superArea, setSuperArea] = useState('');
  const [carpetArea, setCarpetArea] = useState('');
  const [plotFront, setPlotFront] = useState('');
  const [plotDepth, setPlotDepth] = useState('');
  const [boundary, setBoundary] = useState(false);
  const [noofBhk, setNoofBhk] = useState<number>(2);
  const [bathrooms, setBathrooms] = useState<string>('2');
  const [balconies, setBalconies] = useState<string>('1');
  const [whichFloor, setWhichFloor] = useState<string>('');
  const [totalFloors, setTotalFloors] = useState<string>('');
  const [constructedFloors, setConstructedFloors] = useState<string>('1');
  const [projectName, setProjectName] = useState('');
  const [roadWidth, setRoadWidth] = useState('');
  const [facing, setFacing] = useState<number>(1);
  const [isCorner, setIsCorner] = useState(false);
  const [transactionType, setTransactionType] = useState<number>(1); // 1=Resale, 2=New
  const [propertyOwnership, setPropertyOwnership] = useState<number>(2); // 1=Leasehold, 2=Freehold
  const [possessionStatus, setPossessionStatus] = useState<number>(1); // 1=Ready, 2=Under Construction
  const [constructionAge, setConstructionAge] = useState('');

  // Rent specific
  const [rentalAllowFor, setRentalAllowFor] = useState('Family');
  const [whichPartToRent, setWhichPartToRent] = useState<number>(1); // 1=Complete, 2=Part
  const [floorToRent, setFloorToRent] = useState<string>('0');

  // PG specific
  const [pgName, setPgName] = useState('');
  const [pgCategory, setPgCategory] = useState<number>(3);
  const [pgGender, setPgGender] = useState<number>(1);
  const [pgRoomType, setPgRoomType] = useState<number>(2);
  const [pgFoodOption, setPgFoodOption] = useState<number>(2);
  const [pgFoodType, setPgFoodType] = useState<number>(1);
  const [pgMeals, setPgMeals] = useState<string[]>([]);
  const [pgSmoking, setPgSmoking] = useState(false);
  const [pgAlcohol, setPgAlcohol] = useState(false);

  // Price & Placement
  const [priceInput, setPriceInput] = useState('');
  const [priceUnit, setPriceUnit] = useState<PriceUnit>('Lakh');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [priceNegotiable, setPriceNegotiable] = useState(false);
  const [extraCharge, setExtraCharge] = useState(false);
  const [placement, setPlacement] = useState<PlacementType>('NORMAL');

  // Amenities & Media
  const [amenitiesList, setAmenitiesList] =
    useState<Array<{ code: string; label: string }>>(DEFAULT_AMENITIES);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);
  const [hideImages, setHideImages] = useState(false);

  // UI state
  const [fetching, setFetching] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isPlotSubcat = useMemo(
    () => [3, 7, 8, 11].includes(subcatType) || lookingType === 3,
    [subcatType, lookingType]
  );

  const showActiveAmenities = useMemo(
    () => propertyType === 3 || (lookingType === 1 && [1, 2, 4].includes(subcatType)),
    [propertyType, lookingType, subcatType]
  );

  const syncPriceFromRupees = useCallback((rupees: number) => {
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
  }, []);

  const handlePriceInputChange = useCallback(
    (val: string) => {
      setPriceInput(val);
      const num = parseFloat(val);
      if (!val.trim() || !Number.isFinite(num) || num <= 0) {
        setExpectedPrice('');
        return;
      }
      setExpectedPrice(String(Math.round(num * PRICE_UNIT_MULTIPLIER[priceUnit])));
    },
    [priceUnit]
  );

  const handlePriceUnitChange = useCallback(
    (nextUnit: PriceUnit) => {
      setPriceUnit(nextUnit);
      const num = parseFloat(priceInput);
      if (priceInput.trim() && Number.isFinite(num) && num > 0) {
        setExpectedPrice(String(Math.round(num * PRICE_UNIT_MULTIPLIER[nextUnit])));
      }
    },
    [priceInput]
  );

  const handleCategoryChange = useCallback((nextCat: number) => {
    setLookingType(nextCat);
    const firstSub = SUBCATEGORIES_BY_CATEGORY[nextCat]?.[0]?.id ?? 1;
    setSubcatType(firstSub);
  }, []);

  // Load dynamic amenities schema
  useEffect(() => {
    let active = true;
    apiClient
      .get(ADMIN_ENDPOINTS.PROPERTIES.SCHEMA)
      .then((res) => {
        if (!active) return;
        const list = res.data?.AMENITIES;
        if (Array.isArray(list) && list.length > 0) {
          setAmenitiesList(
            list.map((a: any) => ({
              code: String(a.code || a.label),
              label: String(a.label || a.code),
            }))
          );
        }
      })
      .catch(() => {
        // Keep DEFAULT_AMENITIES fallback
      });
    return () => {
      active = false;
    };
  }, []);

  // Load existing property in Edit mode
  useEffect(() => {
    if (!isEditMode || !hasAccess) {
      setFetching(false);
      return;
    }

    let active = true;
    const loadProperty = async () => {
      setFetching(true);
      setFormError(null);
      try {
        const url = ADMIN_ENDPOINTS.PROPERTIES.TBL_DETAIL.replace(
          ':id',
          String(propertyId)
        );
        const res = await apiClient.get(url);
        if (!active) return;
        const data = res.data || {};

        const loadedLooking = data.looking_type != null ? Number(data.looking_type) : 1;
        const loadedSubcat =
          data.looking_subcat_type != null ? Number(data.looking_subcat_type) : 1;
        const isLoadedPlot = [3, 7, 8, 11].includes(loadedSubcat) || loadedLooking === 3;

        setPropertyType(data.property_type != null ? Number(data.property_type) : 2);
        setLookingType(loadedLooking);
        setSubcatType(loadedSubcat);
        setOwnerName(data.source_owner_name || '');
        setOwnerMobile(data.source_owner_mobile || '');
        setOwnerEmail(data.source_owner_email || '');
        setSourceType(data.source_type != null ? Number(data.source_type) : 2);

        setSublocality(data.sublocality_address || '');
        setLocationText(data.location || '');
        setCityName(data.city_name || data.city || '');
        setStateName(data.state_name || data.state || '');
        setNearbyArea(data.nearby_area || '');
        setPincode(data.pincode && data.pincode !== '0' ? String(data.pincode) : '');
        setUnitStreet(data.street_no || '');
        setLat(data.location_lat ? String(data.location_lat) : '');
        setLong(data.location_long ? String(data.location_long) : '');

        const rawArea = data.area && data.area !== '0' ? String(data.area) : '';
        const rawSuper = isLoadedPlot
          ? ''
          : data.super_area && data.super_area !== '0'
          ? String(data.super_area)
          : rawArea;
        const rawCarpet = isLoadedPlot
          ? ''
          : data.carpet_area && data.carpet_area !== '0'
          ? String(data.carpet_area)
          : '';
        setArea(rawArea || rawSuper || '');
        setSuperArea(rawSuper || '');
        setCarpetArea(rawCarpet || '');

        if (data.plot_front || data.plot_depth) {
          setPlotFront(data.plot_front ? String(data.plot_front) : '');
          setPlotDepth(data.plot_depth ? String(data.plot_depth) : '');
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
        }
        setPriceNegotiable(Number(data.price_negociable) === 1);
        setExtraCharge(Number(data.extra_charge_apply) === 1);
        setTransactionType(
          data.transaction_type != null && Number(data.transaction_type) > 0
            ? Number(data.transaction_type)
            : 1
        );
        setPropertyOwnership(
          data.property_ownership != null ? Number(data.property_ownership) : 2
        );
        setPossessionStatus(
          data.possession_status != null ? Number(data.possession_status) : 1
        );
        setConstructionAge(data.construction_age || '');
        setNoofBhk(data.noof_bhk != null ? Number(data.noof_bhk) : 2);
        setConstructedFloors(
          data.constructed_floors != null ? String(data.constructed_floors) : '1'
        );
        setTotalFloors(data.noof_floors != null ? String(data.noof_floors) : '');
        setWhichFloor(
          data.property_which_floors != null ? String(data.property_which_floors) : ''
        );
        setBathrooms(
          data.baathroom != null
            ? String(data.baathroom)
            : data.bathrooms != null
            ? String(data.bathrooms)
            : '0'
        );
        setBalconies(data.balcony != null ? String(data.balcony) : '1');
        setProjectName(data.project_name || '');
        setRoadWidth(
          data.width_facing_road != null ? String(data.width_facing_road) : ''
        );
        setFacing(data.facing != null && Number(data.facing) > 0 ? Number(data.facing) : 1);
        setIsCorner(Number(data.corner) === 1);
        setBoundary(Number(data.boundary) === 1);
        setRentalAllowFor(data.rentalallow_forid || 'Family');
        setWhichPartToRent(
          data.whichpart_torent != null ? Number(data.whichpart_torent) : 1
        );
        setFloorToRent(data.floor_torent != null ? String(data.floor_torent) : '0');
        setDescription(data.description || '');
        setHideImages(Number(data.hide_images) === 1);

        const loadedPlacement = String(data.placement || 'NORMAL').toUpperCase();
        setPlacement(
          loadedPlacement === 'ALWAYSTOP' || loadedPlacement === 'TOP'
            ? (loadedPlacement as PlacementType)
            : 'NORMAL'
        );

        // Parse images
        if (data.images) {
          let parsedImgs: string[] = [];
          if (Array.isArray(data.images)) {
            parsedImgs = data.images;
          } else if (typeof data.images === 'string') {
            const trimmed = data.images.trim();
            if (trimmed.startsWith('[')) {
              try {
                const arr = JSON.parse(trimmed);
                if (Array.isArray(arr)) parsedImgs = arr;
              } catch {
                parsedImgs = trimmed.split(',');
              }
            } else {
              parsedImgs = trimmed.split(',');
            }
          }
          setImages(
            parsedImgs
              .map((u) => String(u || '').trim())
              .filter(Boolean)
              .map((u) => (u.startsWith('uploads/') ? `/${u}` : u))
          );
        }

        // Parse PG details
        if (data.pg_details) {
          setPgName(data.pg_details.pg_name || '');
          setPgCategory(
            data.pg_details.available_category != null
              ? Number(data.pg_details.available_category)
              : 3
          );
          setPgGender(data.pg_details.gender != null ? Number(data.pg_details.gender) : 1);
          setPgRoomType(
            data.pg_details.room_type != null ? Number(data.pg_details.room_type) : 2
          );
          setPgFoodOption(
            data.pg_details.food_option != null ? Number(data.pg_details.food_option) : 2
          );
          setPgFoodType(
            data.pg_details.food_type != null ? Number(data.pg_details.food_type) : 1
          );
          setPgSmoking(Number(data.pg_details.smoking) === 1);
          setPgAlcohol(Number(data.pg_details.alcohol) === 1);
          if (data.pg_details.meal_type) {
            setPgMeals(
              String(data.pg_details.meal_type)
                .split(',')
                .map((m) => m.trim())
                .filter(Boolean)
            );
          }
        }

        // Parse amenities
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
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) rawAmenities = parsed;
              } catch {
                rawAmenities = trimmed.split(',');
              }
            } else {
              rawAmenities = trimmed.split(',');
            }
          }
          rawAmenities.forEach((a) => {
            const val = String(a || '').trim();
            if (val) selected.add(val);
          });
        }
        setSelectedAmenities(Array.from(selected));
      } catch (err: any) {
        if (!active) return;
        const detail =
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to load property details.';
        setFormError(String(detail));
      } finally {
        if (active) setFetching(false);
      }
    };

    loadProperty();
    return () => {
      active = false;
    };
  }, [isEditMode, propertyId, hasAccess, syncPriceFromRupees]);

  const toggleAmenity = useCallback((code: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }, []);

  const toggleMeal = useCallback((meal: string) => {
    setPgMeals((prev) =>
      prev.includes(meal) ? prev.filter((m) => m !== meal) : [...prev, meal]
    );
  }, []);

  const handleUploadPhotos = useCallback(
    async (source: 'library' | 'camera') => {
      const remaining = 10 - images.length;
      if (remaining <= 0) {
        Alert.alert('Limit Reached', 'Maximum 10 photos are allowed per listing.');
        return;
      }
      setUploadErrorMsg(null);
      setUploadingPhotos(true);
      try {
        const result = await pickAndUploadPropertyPhotos(source, remaining);
        if (result.uploadedUrls.length > 0) {
          setImages((prev) => [...prev, ...result.uploadedUrls].slice(0, 10));
        }
        if (result.errors.length > 0) {
          setUploadErrorMsg(result.errors.join('\n'));
        }
      } catch (err: any) {
        setUploadErrorMsg(err?.message || 'Failed to upload photo.');
      } finally {
        setUploadingPhotos(false);
      }
    },
    [images.length],
  );

  const handleRemoveImage = useCallback((idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  // Debounced Google Maps Places Autocomplete
  useEffect(() => {
    const q = locationText.trim();
    if (!showAddressDropdown || q.length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const seq = ++autocompleteSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.GEOCODE_AUTOCOMPLETE, {
          params: { q },
        });
        if (seq !== autocompleteSeqRef.current) return;
        const list = Array.isArray(res.data?.suggestions) ? res.data.suggestions : [];
        setAddressSuggestions(list);
      } catch {
        // Ignore transient autocomplete errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [locationText, showAddressDropdown]);

  const applyResolvedGeo = useCallback(
    (geo: {
      formatted_address?: string;
      lat?: string | number;
      lng?: string | number;
      pincode?: string | number;
      city?: string;
      state?: string;
      landmark?: string;
    }) => {
      if (geo.formatted_address) setLocationText(geo.formatted_address);
      if (geo.lat !== undefined && geo.lat !== null && String(geo.lat).trim()) {
        setLat(String(geo.lat));
      }
      if (geo.lng !== undefined && geo.lng !== null && String(geo.lng).trim()) {
        setLong(String(geo.lng));
      }
      if (geo.pincode !== undefined && geo.pincode !== null && String(geo.pincode).trim()) {
        setPincode(String(geo.pincode).replace(/\D/g, '').slice(0, 6));
      }
      if (geo.city) setCityName(geo.city);
      if (geo.state) setStateName(geo.state);
      if (typeof geo.landmark === 'string' && geo.landmark.trim()) {
        setNearbyArea(geo.landmark.trim());
      }
    },
    [],
  );

  const handleSelectAddressSuggestion = useCallback(
    async (sugg: {
      description: string;
      place_id?: string;
      lat?: string;
      lng?: string;
      address?: Record<string, string>;
    }) => {
      setShowAddressDropdown(false);
      setAddressSuggestions([]);
      setLocationText(sugg.description);
      setGeocodeMsg(null);

      if (sugg.place_id) {
        setGeocodingBusy(true);
        try {
          const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.GEOCODE_RESOLVE, {
            params: { place_id: sugg.place_id, address: sugg.description },
          });
          if (res.data) {
            applyResolvedGeo(res.data);
            setGeocodeMsg('State, City, Pincode & Lat/Long auto-filled via Google Maps.');
          }
        } catch {
          setGeocodeMsg('Could not resolve full details for this place.');
        } finally {
          setGeocodingBusy(false);
        }
      } else if (sugg.lat && sugg.lng) {
        applyResolvedGeo({
          formatted_address: sugg.description,
          lat: Number(sugg.lat).toFixed(6),
          lng: Number(sugg.lng).toFixed(6),
          pincode: sugg.address?.postcode || '',
          city:
            sugg.address?.city ||
            sugg.address?.town ||
            sugg.address?.state_district ||
            '',
          state: sugg.address?.state || '',
          landmark:
            sugg.address?.neighbourhood ||
            sugg.address?.suburb ||
            sugg.address?.road ||
            sugg.address?.quarter ||
            sugg.address?.city_district ||
            '',
        });
        setGeocodeMsg('Coordinates & address auto-filled.');
      }
    },
    [applyResolvedGeo],
  );

  const handleFetchLatLong = useCallback(async () => {
    const q = [sublocality.trim(), locationText.trim(), cityName.trim(), stateName.trim(), pincode.trim()]
      .filter(Boolean)
      .join(', ');
    if (!q) {
      Alert.alert('Enter Address', 'Please enter a location or address first.');
      return;
    }
    setShowAddressDropdown(false);
    setGeocodingBusy(true);
    setGeocodeMsg(null);
    try {
      const res = await apiClient.get(ADMIN_ENDPOINTS.PROPERTIES.GEOCODE_RESOLVE, {
        params: { address: q },
      });
      if (res.data && (res.data.lat || res.data.formatted_address)) {
        applyResolvedGeo(res.data);
        setGeocodeMsg(
          res.data.lat && res.data.lng
            ? `Synced via Google Maps (${res.data.lat}, ${res.data.lng})`
            : 'Address details resolved.',
        );
      } else {
        setGeocodeMsg('Could not resolve coordinates for this address.');
      }
    } catch {
      setGeocodeMsg('Network error resolving address.');
    } finally {
      setGeocodingBusy(false);
    }
  }, [sublocality, locationText, cityName, stateName, pincode, applyResolvedGeo]);

  const handleSubmit = useCallback(async () => {
    setFormError(null);

    if (!ownerName.trim()) {
      setFormError('Owner Name is required.');
      return;
    }
    const cleanMobile = sanitizePhone(ownerMobile);
    if (cleanMobile.length < 10) {
      setFormError('Valid 10-digit Owner Mobile is required.');
      return;
    }
    const priceNum = parseFloat(expectedPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFormError('Expected Price must be greater than 0.');
      return;
    }
    if (propertyType === 2 && !isPlotSubcat) {
      const c = parseFloat(carpetArea) || 0;
      const s = parseFloat(superArea) || 0;
      if (c > 0 && s > 0 && c >= s) {
        setFormError('Carpet area must be strictly less than Super area.');
        return;
      }
    }
    const floorRentNum = parseInt(floorToRent, 10) || 0;
    if (propertyType === 1 && whichPartToRent === 2 && floorRentNum === 0) {
      setFormError('Floor to rent is required when renting part of a property.');
      return;
    }
    if (propertyType === 3 && pgFoodOption === 1 && pgMeals.length === 0) {
      setFormError('Select at least one meal option when food is included.');
      return;
    }

    const hasAmenity = (code: string) =>
      showActiveAmenities && selectedAmenities.includes(code);

    const payload: Record<string, any> = {
      property_type: propertyType,
      looking_type: lookingType,
      looking_subcat_type: subcatType,
      source_type: sourceType,
      source_owner_name: ownerName.trim(),
      source_owner_email: ownerEmail.trim() || null,
      source_owner_mobile: ownerMobile.trim(),
      state_id: 1,
      city_id: 1,
      sublocality_address: sublocality.trim() || unitStreet.trim() || '',
      location: locationText.trim() || sublocality.trim() || '',
      nearby_area: nearbyArea.trim() || null,
      pincode: pincode.trim() || '0',
      street_no: unitStreet.trim() || null,
      location_lat: lat,
      location_long: long,
      expected_price: priceNum,
      priceper_unitvalue: 0,
      price_negociable: priceNegotiable ? 1 : 0,
      extra_charge_apply: extraCharge ? 1 : 0,
      transaction_type: propertyType === 2 ? transactionType : 0,
      property_ownership: propertyOwnership,
      possession_status: possessionStatus,
      construction_age: constructionAge.trim(),
      super_area: isPlotSubcat ? '0' : superArea.trim() || '0',
      carpet_area: isPlotSubcat ? '0' : carpetArea.trim() || '0',
      area: isPlotSubcat ? (area.trim() || '0') : (superArea.trim() || area.trim() || '0'),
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
      noof_bhk: isPlotSubcat ? 0 : noofBhk,
      constructed_floors: parseInt(constructedFloors, 10) || 1,
      noof_floors: parseInt(totalFloors, 10) || 0,
      property_which_floors: whichFloor.trim(),
      baathroom: parseInt(bathrooms, 10) || 0,
      balcony: parseInt(balconies, 10) || 0,
      project_name: projectName.trim() || null,
      rentalallow_forid: rentalAllowFor,
      whichpart_torent: whichPartToRent,
      floor_torent: floorRentNum,
      boundary: boundary ? 1 : 0,
      width_facing_road: roadWidth.trim(),
      facing,
      corner: isCorner ? 1 : 0,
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
      amenities: showActiveAmenities
        ? JSON.stringify(selectedAmenities)
        : JSON.stringify([]),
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

    setSubmitting(true);
    try {
      if (isEditMode) {
        const url = ADMIN_ENDPOINTS.PROPERTIES.TBL_UPDATE.replace(
          ':id',
          String(propertyId)
        );
        const res = await apiClient.put(url, payload);
        Alert.alert(
          'Listing Updated',
          `Inventory ${res.data?.propertyid_no || `#${propertyId}`} saved successfully.`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } else {
        const res = await apiClient.post(ADMIN_ENDPOINTS.PROPERTIES.CREATE, payload);
        Alert.alert(
          'Listing Created',
          `Inventory ${res.data?.propertyid_no || ''} created successfully.`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      }
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to save property listing.';
      setFormError(String(detail));
    } finally {
      setSubmitting(false);
    }
  }, [
    ownerName,
    ownerMobile,
    ownerEmail,
    expectedPrice,
    propertyType,
    isPlotSubcat,
    carpetArea,
    superArea,
    floorToRent,
    whichPartToRent,
    pgFoodOption,
    pgMeals,
    showActiveAmenities,
    selectedAmenities,
    lookingType,
    subcatType,
    sourceType,
    sublocality,
    unitStreet,
    locationText,
    nearbyArea,
    pincode,
    lat,
    long,
    priceNegotiable,
    extraCharge,
    transactionType,
    propertyOwnership,
    possessionStatus,
    constructionAge,
    area,
    plotFront,
    plotDepth,
    areaUnit,
    noofBhk,
    constructedFloors,
    totalFloors,
    whichFloor,
    bathrooms,
    balconies,
    projectName,
    rentalAllowFor,
    boundary,
    roadWidth,
    facing,
    isCorner,
    description,
    images,
    hideImages,
    placement,
    pgName,
    pgCategory,
    pgGender,
    pgRoomType,
    pgFoodType,
    pgSmoking,
    pgAlcohol,
    isEditMode,
    propertyId,
    navigation,
  ]);

  if (!hasAccess) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
        <ScreenHeader
          variant="darkBrand"
          overlapBottomPad={14}
          title={isEditMode ? 'Edit Property' : 'Add Property'}
          showBack
          onBack={() => navigation.goBack()}
        />
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to create or edit property listings."
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  const subcategories = SUBCATEGORIES_BY_CATEGORY[lookingType] || SUBCATEGORIES_BY_CATEGORY[1];
  const parsedPriceNum = parseFloat(expectedPrice);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={DARK_BRAND_BG} />
      <ScreenHeader
        variant="darkBrand"
        overlapBottomPad={24}
        title={isEditMode ? 'Edit Property' : 'Add Property'}
        subtitle={isEditMode ? `Listing #${propertyId}` : 'New Inventory Submission'}
        showBack
        onBack={() => navigation.goBack()}
      />

      <View style={styles.bodySheet}>
      {fetching ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Loading property details...</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 92 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {formError ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}

            {/* Quick Expand / Collapse All Bar */}
            <View style={styles.accordionBar}>
              <Text style={styles.accordionHint}>Tap any card header to open or close</Text>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={toggleAllSections}
                style={styles.expandAllBtn}
              >
                <Text style={styles.expandAllText}>
                  {allSectionsOpen ? 'Collapse All' : 'Expand All'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* SECTION 1: Listing Type & Category */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                1,
                '1. Listing Type & Category',
                `${LISTING_TYPES.find((l) => l.id === propertyType)?.label || ''} • ${CATEGORIES.find((c) => c.id === lookingType)?.label || ''}`,
              )}
              {openSections[1] ? (
                <View style={styles.sectionBody}>
                  <Text style={styles.fieldLabel}>Purpose</Text>
              <View style={styles.segmentRow}>
                {LISTING_TYPES.map((lt) => {
                  const active = propertyType === lt.id;
                  return (
                    <TouchableOpacity
                      key={lt.id}
                      activeOpacity={0.8}
                      onPress={() => setPropertyType(lt.id)}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {lt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((cat) => {
                  const active = lookingType === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      activeOpacity={0.8}
                      onPress={() => handleCategoryChange(cat.id)}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Property Sub-Type</Text>
              <View style={styles.chipWrap}>
                {subcategories.map((sc) => {
                  const active = subcatType === sc.id;
                  return (
                    <TouchableOpacity
                      key={sc.id}
                      activeOpacity={0.8}
                      onPress={() => setSubcatType(sc.id)}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                        {sc.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
                </View>
              ) : null}
            </View>

            {/* SECTION 2: Owner / Source Info */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                2,
                '2. Owner & Source Details',
                ownerName.trim()
                  ? `${ownerName.trim()}${ownerMobile.trim() ? ` • ${ownerMobile.trim()}` : ''}`
                  : 'Tap to fill owner details',
              )}
              {openSections[2] ? (
                <View style={styles.sectionBody}>
                  <Text style={styles.fieldLabel}>Listed By</Text>
              <View style={styles.segmentRow}>
                {SOURCE_TYPES.map((st) => {
                  const active = sourceType === st.id;
                  return (
                    <TouchableOpacity
                      key={st.id}
                      activeOpacity={0.8}
                      onPress={() => setSourceType(st.id)}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {st.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Owner / Contact Name *</Text>
              <TextInput
                value={ownerName}
                onChangeText={setOwnerName}
                placeholder="e.g. Rajesh Sharma"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Owner Mobile *</Text>
              <TextInput
                value={ownerMobile}
                onChangeText={setOwnerMobile}
                placeholder="10-digit mobile number"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={15}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Owner Email (Optional)</Text>
              <TextInput
                value={ownerEmail}
                onChangeText={setOwnerEmail}
                placeholder="owner@example.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
                </View>
              ) : null}
            </View>

            {/* SECTION 3: Location */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                3,
                '3. Location & Address',
                [cityName.trim() || locationText.trim(), pincode.trim()]
                  .filter(Boolean)
                  .join(' • ') || 'Tap to search Google Maps address',
              )}
              {openSections[3] ? (
                <View style={styles.sectionBody}>
                  <Text style={styles.fieldLabel}>Sublocality / Street Address</Text>
              <TextInput
                value={sublocality}
                onChangeText={setSublocality}
                placeholder="e.g. Sector 7, Tijara Road"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Search Address (Google Maps Auto-Fill)</Text>
              <View style={styles.geoSearchRow}>
                <TextInput
                  value={locationText}
                  onChangeText={(txt) => {
                    setLocationText(txt);
                    setShowAddressDropdown(true);
                  }}
                  onFocus={() => {
                    if (locationText.trim().length >= 3) setShowAddressDropdown(true);
                  }}
                  placeholder="Search area, colony, city (e.g. Shalimar Nagar Alwar)"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.geoInput]}
                />
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleFetchLatLong}
                  disabled={geocodingBusy}
                  style={styles.geoBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Auto-fill location from Google Maps"
                >
                  {geocodingBusy ? (
                    <ActivityIndicator size="small" color={colors.textWhite} />
                  ) : (
                    <Text style={styles.geoBtnText}>Fetch</Text>
                  )}
                </TouchableOpacity>
              </View>

              {showAddressDropdown && addressSuggestions.length > 0 ? (
                <View style={styles.suggestionsBox}>
                  {addressSuggestions.slice(0, 6).map((sugg, idx) => (
                    <TouchableOpacity
                      key={sugg.place_id || `${sugg.description}-${idx}`}
                      activeOpacity={0.75}
                      onPress={() => handleSelectAddressSuggestion(sugg)}
                      style={[
                        styles.suggestionItem,
                        idx < Math.min(addressSuggestions.length, 6) - 1 &&
                          styles.suggestionItemBorder,
                      ]}
                    >
                      <Text style={styles.suggestionPin}>📍</Text>
                      <Text style={styles.suggestionText} numberOfLines={2}>
                        {sugg.description}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {geocodeMsg ? (
                <View style={styles.geoStatusRow}>
                  <Text style={styles.geoStatusText}>{geocodeMsg}</Text>
                  {lat && long ? (
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() =>
                        Linking.openURL(
                          `https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(long)}`,
                        )
                      }
                    >
                      <Text style={styles.geoMapLink}>Open Map ↗</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.twoCol}>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>State</Text>
                  <TextInput
                    value={stateName}
                    onChangeText={setStateName}
                    placeholder="Rajasthan"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>City</Text>
                  <TextInput
                    value={cityName}
                    onChangeText={setCityName}
                    placeholder="Alwar"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Pincode</Text>
                  <TextInput
                    value={pincode}
                    onChangeText={setPincode}
                    placeholder="301001"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={6}
                    style={styles.input}
                  />
                </View>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Unit / Plot No.</Text>
                  <TextInput
                    value={unitStreet}
                    onChangeText={setUnitStreet}
                    placeholder="Flat 402 / Plot 12"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Latitude</Text>
                  <TextInput
                    value={lat}
                    onChangeText={setLat}
                    placeholder="Auto-filled"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Longitude</Text>
                  <TextInput
                    value={long}
                    onChangeText={setLong}
                    placeholder="Auto-filled"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Nearby Landmark</Text>
              <TextInput
                value={nearbyArea}
                onChangeText={setNearbyArea}
                placeholder="e.g. Near Bhagat Singh Circle"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
                </View>
              ) : null}
            </View>

            {/* SECTION 4: Specifications */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                4,
                '4. Property Specifications',
                `${isPlotSubcat ? area || '—' : superArea || area || '—'} ${areaUnit}`,
              )}
              {openSections[4] ? (
                <View style={styles.sectionBody}>
                  <Text style={styles.fieldLabel}>Area Unit</Text>
              <View style={styles.chipWrap}>
                {AREA_UNITS.map((u) => {
                  const active = areaUnit === u;
                  return (
                    <TouchableOpacity
                      key={u}
                      activeOpacity={0.8}
                      onPress={() => setAreaUnit(u)}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                        {u}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {isPlotSubcat ? (
                <>
                  <Text style={styles.fieldLabel}>Total Plot Area ({areaUnit})</Text>
                  <TextInput
                    value={area}
                    onChangeText={setArea}
                    placeholder="e.g. 150"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                  <View style={styles.twoCol}>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Front (ft)</Text>
                      <TextInput
                        value={plotFront}
                        onChangeText={setPlotFront}
                        placeholder="30"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad"
                        style={styles.input}
                      />
                    </View>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Depth (ft)</Text>
                      <TextInput
                        value={plotDepth}
                        onChangeText={setPlotDepth}
                        placeholder="45"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad"
                        style={styles.input}
                      />
                    </View>
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>Boundary Wall Built</Text>
                    <Switch
                      value={boundary}
                      onValueChange={setBoundary}
                      trackColor={{ false: colors.border, true: '#FCA5A5' }}
                      thumbColor={boundary ? colors.primary : '#FFFFFF'}
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.twoCol}>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Super Area ({areaUnit})</Text>
                      <TextInput
                        value={superArea}
                        onChangeText={(v) => {
                          setSuperArea(v);
                          setArea(v);
                        }}
                        placeholder="e.g. 1250"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad"
                        style={styles.input}
                      />
                    </View>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Carpet Area ({areaUnit})</Text>
                      <TextInput
                        value={carpetArea}
                        onChangeText={setCarpetArea}
                        placeholder="e.g. 980"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad"
                        style={styles.input}
                      />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>BHK</Text>
                  <View style={styles.chipWrap}>
                    {[1, 2, 3, 4, 5].map((b) => {
                      const active = noofBhk === b;
                      return (
                        <TouchableOpacity
                          key={b}
                          activeOpacity={0.8}
                          onPress={() => setNoofBhk(b)}
                          style={[styles.choiceChip, active && styles.choiceChipActive]}
                        >
                          <Text
                            style={[styles.choiceChipText, active && styles.choiceChipTextActive]}
                          >
                            {b === 5 ? '5+ BHK' : `${b} BHK`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.twoCol}>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Bathrooms</Text>
                      <TextInput
                        value={bathrooms}
                        onChangeText={setBathrooms}
                        keyboardType="number-pad"
                        style={styles.input}
                      />
                    </View>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Balconies</Text>
                      <TextInput
                        value={balconies}
                        onChangeText={setBalconies}
                        keyboardType="number-pad"
                        style={styles.input}
                      />
                    </View>
                  </View>

                  <View style={styles.twoCol}>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Property Floor</Text>
                      <TextInput
                        value={whichFloor}
                        onChangeText={setWhichFloor}
                        placeholder="e.g. 2"
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                    </View>
                    <View style={styles.colItem}>
                      <Text style={styles.fieldLabel}>Total Floors</Text>
                      <TextInput
                        value={totalFloors}
                        onChangeText={setTotalFloors}
                        placeholder="e.g. 4"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="number-pad"
                        style={styles.input}
                      />
                    </View>
                  </View>
                </>
              )}

              <View style={styles.twoCol}>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Road Width (ft)</Text>
                  <TextInput
                    value={roadWidth}
                    onChangeText={setRoadWidth}
                    placeholder="e.g. 30"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
                <View style={styles.colItem}>
                  <Text style={styles.fieldLabel}>Project / Society</Text>
                  <TextInput
                    value={projectName}
                    onChangeText={setProjectName}
                    placeholder="Optional"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Facing Direction</Text>
              <View style={styles.chipWrap}>
                {FACING_OPTIONS.map((f) => {
                  const active = facing === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      activeOpacity={0.8}
                      onPress={() => setFacing(f.id)}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {propertyType === 2 ? (
                <>
                  <Text style={styles.fieldLabel}>Transaction Type</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { id: 1, label: 'Resale' },
                      { id: 2, label: 'New Booking' },
                    ].map((t) => {
                      const active = transactionType === t.id;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          activeOpacity={0.8}
                          onPress={() => setTransactionType(t.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {t.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Ownership & Possession</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { id: 2, label: 'Freehold' },
                      { id: 1, label: 'Leasehold' },
                    ].map((o) => {
                      const active = propertyOwnership === o.id;
                      return (
                        <TouchableOpacity
                          key={o.id}
                          activeOpacity={0.8}
                          onPress={() => setPropertyOwnership(o.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {o.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <View style={[styles.segmentRow, { marginTop: 8 }]}>
                    {[
                      { id: 1, label: 'Ready to Move' },
                      { id: 2, label: 'Under Construction' },
                    ].map((p) => {
                      const active = possessionStatus === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          activeOpacity={0.8}
                          onPress={() => setPossessionStatus(p.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {p.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : null}

              {propertyType === 1 ? (
                <>
                  <Text style={styles.fieldLabel}>Preferred Tenant</Text>
                  <View style={styles.segmentRow}>
                    {['Family', 'Bachelors', 'Both'].map((t) => {
                      const active = rentalAllowFor === t;
                      return (
                        <TouchableOpacity
                          key={t}
                          activeOpacity={0.8}
                          onPress={() => setRentalAllowFor(t)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {t}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.fieldLabel}>Part to Rent</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { id: 1, label: 'Complete' },
                      { id: 2, label: 'Some Part' },
                    ].map((p) => {
                      const active = whichPartToRent === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          activeOpacity={0.8}
                          onPress={() => setWhichPartToRent(p.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {p.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {whichPartToRent === 2 ? (
                    <>
                      <Text style={styles.fieldLabel}>Floor to Rent *</Text>
                      <TextInput
                        value={floorToRent}
                        onChangeText={setFloorToRent}
                        placeholder="e.g. 1"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="number-pad"
                        style={styles.input}
                      />
                    </>
                  ) : null}
                </>
              ) : null}

              {propertyType === 3 ? (
                <>
                  <Text style={styles.fieldLabel}>PG Name</Text>
                  <TextInput
                    value={pgName}
                    onChangeText={setPgName}
                    placeholder="e.g. Sunrise Boys PG"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                  <Text style={styles.fieldLabel}>Gender Preference</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { id: 1, label: 'Boys' },
                      { id: 2, label: 'Girls' },
                      { id: 3, label: 'Both' },
                    ].map((g) => {
                      const active = pgGender === g.id;
                      return (
                        <TouchableOpacity
                          key={g.id}
                          activeOpacity={0.8}
                          onPress={() => setPgGender(g.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {g.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.fieldLabel}>Food Option</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { id: 1, label: 'With Food' },
                      { id: 2, label: 'Without Food' },
                    ].map((f) => {
                      const active = pgFoodOption === f.id;
                      return (
                        <TouchableOpacity
                          key={f.id}
                          activeOpacity={0.8}
                          onPress={() => setPgFoodOption(f.id)}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {f.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {pgFoodOption === 1 ? (
                    <>
                      <Text style={styles.fieldLabel}>Meals Included *</Text>
                      <View style={styles.chipWrap}>
                        {MEAL_OPTIONS.map((meal) => {
                          const active = pgMeals.includes(meal);
                          return (
                            <TouchableOpacity
                              key={meal}
                              activeOpacity={0.8}
                              onPress={() => toggleMeal(meal)}
                              style={[styles.choiceChip, active && styles.choiceChipActive]}
                            >
                              <Text
                                style={[
                                  styles.choiceChipText,
                                  active && styles.choiceChipTextActive,
                                ]}
                              >
                                {meal}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                </>
              ) : null}

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Corner Property</Text>
                <Switch
                  value={isCorner}
                  onValueChange={setIsCorner}
                  trackColor={{ false: colors.border, true: '#FCA5A5' }}
                  thumbColor={isCorner ? colors.primary : '#FFFFFF'}
                />
              </View>
                </View>
              ) : null}
            </View>

            {/* SECTION 5: Pricing & Placement */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                5,
                '5. Pricing & Placement',
                priceInput.trim() ? `${priceInput.trim()} ${priceUnit}` : 'Tap to set expected price',
              )}
              {openSections[5] ? (
                <View style={styles.sectionBody}>
                  <Text style={styles.fieldLabel}>Expected Price *</Text>
              <View style={styles.priceInputRow}>
                <TextInput
                  value={priceInput}
                  onChangeText={handlePriceInputChange}
                  placeholder="e.g. 45"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  style={[styles.input, styles.priceField]}
                />
                <View style={styles.pricePreviewPill}>
                  <Text style={styles.pricePreviewText}>
                    {Number.isFinite(parsedPriceNum) && parsedPriceNum > 0
                      ? formatInrPrice(parsedPriceNum)
                      : '₹0'}
                  </Text>
                </View>
              </View>

              <View style={[styles.segmentRow, { marginTop: 8 }]}>
                {(['Lakh', 'Crore', 'Thousand', 'Rupees'] as PriceUnit[]).map((u) => {
                  const active = priceUnit === u;
                  return (
                    <TouchableOpacity
                      key={u}
                      activeOpacity={0.8}
                      onPress={() => handlePriceUnitChange(u)}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {u}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Price Negotiable</Text>
                <Switch
                  value={priceNegotiable}
                  onValueChange={setPriceNegotiable}
                  trackColor={{ false: colors.border, true: '#FCA5A5' }}
                  thumbColor={priceNegotiable ? colors.primary : '#FFFFFF'}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Extra Charges Apply</Text>
                <Switch
                  value={extraCharge}
                  onValueChange={setExtraCharge}
                  trackColor={{ false: colors.border, true: '#FCA5A5' }}
                  thumbColor={extraCharge ? colors.primary : '#FFFFFF'}
                />
              </View>

              <Text style={styles.fieldLabel}>Portal Placement Priority</Text>
              <View style={styles.segmentRow}>
                {(
                  [
                    { key: 'NORMAL', label: 'Normal' },
                    { key: 'TOP', label: 'Top' },
                    { key: 'ALWAYSTOP', label: 'Always Top' },
                  ] as Array<{ key: PlacementType; label: string }>
                ).map((p) => {
                  const active = placement === p.key;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      activeOpacity={0.8}
                      onPress={() => setPlacement(p.key)}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
                </View>
              ) : null}
            </View>

            {/* SECTION 6: Amenities, Description & Photos */}
            <View style={styles.sectionCard}>
              {renderSectionHeader(
                6,
                '6. Amenities, Description & Photos',
                `${selectedAmenities.length} amenities • ${images.length} photos`,
              )}
              {openSections[6] ? (
                <View style={styles.sectionBody}>
                  {showActiveAmenities ? (
                <>
                  <Text style={styles.fieldLabel}>
                    Amenities ({selectedAmenities.length} selected)
                  </Text>
                  <View style={styles.chipWrap}>
                    {amenitiesList.map((am) => {
                      const active = selectedAmenities.includes(am.code);
                      return (
                        <TouchableOpacity
                          key={am.code}
                          activeOpacity={0.8}
                          onPress={() => toggleAmenity(am.code)}
                          style={[styles.choiceChip, active && styles.choiceChipActive]}
                        >
                          <Text
                            style={[styles.choiceChipText, active && styles.choiceChipTextActive]}
                          >
                            {am.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : null}

              <Text style={styles.fieldLabel}>Listing Description</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Highlight key selling points, nearby schools, roads, and legal approvals..."
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                style={[styles.input, styles.textArea]}
              />

              <Text style={styles.fieldLabel}>Inventory Photos ({images.length} / 10)</Text>

              {/* Website-Matched Dashed Photo Upload Dropzone */}
              <View style={styles.uploadDropzone}>
                <View style={styles.uploadIconTile}>
                  <PhotoPlusSvg size={28} color={colors.primary} />
                </View>

                <Text style={styles.uploadHeading}>Upload Inventory Photos</Text>
                <Text style={styles.uploadSubtext}>
                  Select PNG, JPG, JPEG, or WEBP photos from your phone.
                </Text>

                <View style={styles.uploadRulesWrap}>
                  {[
                    '* Max 10 Photos',
                    '* Min 10KB Size',
                    '* Max 2MB per Image',
                    '* PNG / JPG / JPEG / WEBP',
                    '* 600 x 400 Recommended',
                  ].map((rule) => (
                    <View key={rule} style={styles.uploadRulePill}>
                      <Text style={styles.uploadRuleText}>{rule}</Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={uploadingPhotos || images.length >= 10}
                  onPress={() => handleUploadPhotos('library')}
                  style={[
                    styles.uploadPrimaryBtn,
                    (uploadingPhotos || images.length >= 10) && styles.uploadBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Choose Photos From Device"
                >
                  {uploadingPhotos ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <CameraBtnSvg size={18} color="#FFFFFF" />
                  )}
                  <Text style={styles.uploadPrimaryBtnText}>
                    {uploadingPhotos ? 'Uploading Photos...' : 'Choose Photos From Device'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={uploadingPhotos || images.length >= 10}
                  onPress={() => handleUploadPhotos('camera')}
                  style={[
                    styles.uploadCameraBtn,
                    (uploadingPhotos || images.length >= 10) && styles.uploadBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Take Photo With Camera"
                >
                  <CameraBtnSvg size={16} color={colors.primary} />
                  <Text style={styles.uploadCameraBtnText}>Take Photo with Camera</Text>
                </TouchableOpacity>
              </View>

              {uploadErrorMsg ? (
                <View style={styles.uploadErrorBox}>
                  <Text style={styles.uploadErrorText}>{uploadErrorMsg}</Text>
                </View>
              ) : null}

              {images.length > 0 ? (
                <View style={styles.imagesList}>
                  {images.map((img, idx) => {
                    const uri = resolveMediaUrl(img);
                    return (
                      <View key={`${img}-${idx}`} style={styles.imageItem}>
                        {uri ? (
                          <Image source={{ uri }} style={styles.imageThumb} resizeMode="cover" />
                        ) : (
                          <View style={styles.imageThumb} />
                        )}
                        <Text style={styles.imageUrlText} numberOfLines={1}>
                          {idx === 0 ? '[Cover] ' : ''}
                          {img}
                        </Text>
                        <TouchableOpacity
                          onPress={() => handleRemoveImage(idx)}
                          style={styles.removeImgBtn}
                          accessibilityLabel="Remove image"
                        >
                          <TrashIcon size={16} color={colors.primary} />
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Hide Images on Website</Text>
                <Switch
                  value={hideImages}
                  onValueChange={setHideImages}
                  trackColor={{ false: colors.border, true: '#FCA5A5' }}
                  thumbColor={hideImages ? colors.primary : '#FFFFFF'}
                />
              </View>
            </View>
                ) : null}
            </View>
          </ScrollView>

          {/* Sticky Submit Footer */}
          <View
            style={[
              styles.stickyFooter,
              { paddingBottom: Math.max(insets.bottom, 14) },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.86}
              disabled={submitting}
              onPress={handleSubmit}
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {isEditMode ? 'Save Property Changes' : 'Create Property Listing'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bodySheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  errorBanner: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#B91C1C',
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    ...shadows.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 92,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  colItem: {
    flex: 1,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  choiceChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  choiceChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  priceInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  priceField: {
    flex: 1,
  },
  pricePreviewPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pricePreviewText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  addUrlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addUrlBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addUrlBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  imagesList: {
    marginTop: 10,
    gap: 8,
  },
  imageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  imageThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.borderLight,
  },
  imageUrlText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
  },
  removeImgBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyFooter: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  submitBtn: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  geoSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  geoInput: {
    flex: 1,
  },
  geoBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  suggestionsBox: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  suggestionItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  suggestionPin: {
    fontSize: 14,
  },
  suggestionText: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18,
  },
  geoStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 8,
  },
  geoStatusText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.success,
  },
  geoMapLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  accordionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  accordionHint: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  expandAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  expandAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionHeaderTextCol: {
    flex: 1,
  },
  sectionSummary: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 2,
  },
  sectionBody: {
    marginTop: 10,
  },
  chevronPill: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#F7F7F8',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronPillOpen: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  uploadDropzone: {
    marginTop: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F87171',
    borderRadius: 18,
    backgroundColor: '#FFFBFB',
    paddingHorizontal: 16,
    paddingVertical: 20,
    alignItems: 'center',
  },
  uploadIconTile: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  uploadHeading: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  uploadSubtext: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  uploadRulesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 16,
  },
  uploadRulePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  uploadRuleText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
  uploadPrimaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 10,
  },
  uploadPrimaryBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  uploadCameraBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: 8,
    marginTop: 8,
  },
  uploadCameraBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primary,
  },
  uploadBtnDisabled: {
    opacity: 0.55,
  },
  uploadErrorBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  uploadErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
});

export default PropertyFormScreen;
