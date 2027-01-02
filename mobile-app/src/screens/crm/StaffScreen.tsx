import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Linking,
  StatusBar,
  Switch,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation/types';
import { apiClient } from '../../api/client';
import { ADMIN_ENDPOINTS } from '../../api/endpoints';
import { useAuthStore } from '../../store/useAuthStore';
import {
  MODULE_PERMISSION_SCHEMA,
  hasPermission,
  hasSubmenuAccess,
  canAccessNavItem,
  isSuperAdmin,
} from '../../utils/permissions';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  sanitizePhone,
  formatRelativeDate,
  safeList,
} from '../../utils/formatters';
import {
  ScreenHeader,
  StatCard,
  FilterChipBar,
  FilterChipItem,
  SearchBar,
  StatusBadge,
  EmptyState,
  ActionSheetModal,
  ActionSheetOption,
} from '../../components/ui';
import {
  PhoneIcon,
  MessageSquareIcon,
  AlertCircleIcon,
  KeyRoundIcon,
  LogOutIcon,
  MapPinIcon,
  LayersIcon,
} from '../../components/CrmIcons';
import {
  UsersIcon,
  ShieldCheckIcon,
  RotateCcwIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CheckCircleIcon,
  LockIcon,
} from '../../components/Icons';
import { theme } from '../../theme';

const { colors, shadows } = theme;

type Props = NativeStackScreenProps<RootStackParamList, 'Staff'>;

type StaffTabKey = 'roster' | 'roles' | 'permissions' | 'rules';
type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
type RuleTargetFilter = 'ALL' | 'EMPLOYEE' | 'CP' | 'OTHER';
type TargetType = 'EMPLOYEE' | 'CP' | 'TEAM' | 'ROLE_ROUND_ROBIN';
type BudgetUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
type ModalKind =
  | 'add_staff'
  | 'edit_staff'
  | 'reset_password'
  | 'add_role'
  | 'edit_role'
  | 'rule_form'
  | null;

interface DepartmentItem {
  id: number;
  name: string;
  code: string;
  is_active: boolean;
}

interface StaffItem {
  id: number;
  employee_id: string;
  name: string;
  username?: string | null;
  email?: string | null;
  mobile: string;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  role_id?: number | null;
  role_name?: string | null;
  role_code?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

interface RoleItem {
  id: number;
  name: string;
  code: string;
  department_id: number;
  department_name?: string | null;
  department_code?: string | null;
  permissions: Record<string, string[]>;
  is_active: boolean;
  employee_count: number;
  created_at?: string | null;
}

interface ChannelPartnerTarget {
  id: number;
  partner_code: string;
  full_name: string;
  company_name?: string | null;
  city?: string | null;
}

interface TeamTarget {
  id: number;
  name: string;
  code?: string;
  city?: string | null;
}

interface RuleItem {
  id: number;
  name: string;
  priority: number;
  is_active: boolean;
  lead_type?: string | null;
  property_category?: string | null;
  city?: string | null;
  locality?: string | null;
  source?: string | null;
  customer_type?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  notes?: string | null;
  target_type: TargetType;
  target_employee_id?: string | null;
  target_employee_name?: string | null;
  target_team_id?: number | null;
  target_team_name?: string | null;
  target_role_code?: string | null;
  target_cp_id?: number | null;
  target_cp_name?: string | null;
  target_label: string;
  fallback_employee_id?: string | null;
  fallback_employee_name?: string | null;
  created_at?: string | null;
}

interface MyRuleAccess {
  is_super_admin: boolean;
  access_level: string;
  can_view: boolean;
  can_create_edit: boolean;
  can_transfer: boolean;
  can_delete: boolean;
}

const FALLBACK_DEPARTMENTS: DepartmentItem[] = [
  { id: 1, code: 'SALES', name: 'Sales & Business Development', is_active: true },
  { id: 2, code: 'OPERATIONS', name: 'Operations & Verification', is_active: true },
  { id: 3, code: 'MANAGEMENT', name: 'Executive Management', is_active: true },
];

const PROPERTY_CATEGORIES = [
  { value: 'RESIDENTIAL', label: 'Residential' },
  { value: 'COMMERCIAL', label: 'Commercial' },
  { value: 'AGRICULTURAL', label: 'Agricultural' },
  { value: 'INDUSTRIAL', label: 'Industrial' },
];

const LEAD_TYPE_OPTIONS = [
  { value: 'BUY', label: 'Buyer (BUY)' },
  { value: 'RENT', label: 'Rent' },
  { value: 'PG', label: 'PG' },
  { value: 'SELL', label: 'Sell' },
];

const BUDGET_MULT: Record<BudgetUnit, number> = {
  Crore: 10_000_000,
  Lakh: 100_000,
  Thousand: 1_000,
  Rupees: 1,
};

function isDialablePhone(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return !/[xX*]/.test(raw) && sanitizePhone(raw).length >= 10;
}

function isRootAdminStaff(emp: StaffItem): boolean {
  return (
    emp.employee_id === 'EMP-0001' ||
    (emp.username || '').toLowerCase() === 'admin'
  );
}

function isSystemRoleCode(code?: string | null): boolean {
  const norm = (code || '').trim().toUpperCase();
  return norm === 'SUPER_ADMIN' || norm === 'MD';
}

function extractErrorMessage(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === 'string') return first;
    if (first?.msg) return String(first.msg);
  }
  const msg = err?.response?.data?.message || err?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

function formatBudgetINR(val?: number | null): string {
  if (val == null || Number.isNaN(val) || val <= 0) return '₹0';
  if (val >= 10_000_000) return `₹${Number((val / 10_000_000).toFixed(2))} Cr`;
  if (val >= 100_000) return `₹${Number((val / 100_000).toFixed(2))} L`;
  if (val >= 1_000 && val % 100 === 0) return `₹${Number((val / 1_000).toFixed(1))}K`;
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

function splitBudgetToInput(rupees?: number | null): { val: string; unit: BudgetUnit } {
  if (rupees == null || rupees <= 0) return { val: '', unit: 'Lakh' };
  if (rupees >= 10_000_000) {
    return { val: String(Number((rupees / 10_000_000).toFixed(4))), unit: 'Crore' };
  }
  if (rupees >= 100_000) {
    return { val: String(Number((rupees / 100_000).toFixed(4))), unit: 'Lakh' };
  }
  if (rupees >= 1_000 && rupees % 100 === 0) {
    return { val: String(Number((rupees / 1_000).toFixed(2))), unit: 'Thousand' };
  }
  return { val: String(Math.round(rupees)), unit: 'Rupees' };
}

function clonePermissionsMap(
  perms?: Record<string, string[]> | null
): Record<string, string[]> {
  if (!perms || typeof perms !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [key, list] of Object.entries(perms)) {
    if (Array.isArray(list)) {
      out[key] = [...list];
    }
  }
  return out;
}

function countTotalPerms(perms: Record<string, string[]>): number {
  return Object.values(perms).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
}

export const StaffScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const superAdmin = isSuperAdmin(user);

  const canRosterTab =
    superAdmin ||
    hasPermission(user, 'staff', 'view_staff') ||
    hasPermission(user, 'staff', 'create_staff');
  const canRolesTab =
    superAdmin ||
    hasSubmenuAccess(user, 'staff', 'menu_roles', ['view_staff', 'create_staff']);
  const canPermissionsTab =
    superAdmin || hasPermission(user, 'staff', 'edit_permissions');
  const canRulesTab =
    superAdmin ||
    hasPermission(user, 'assignment_rules') ||
    hasPermission(user, 'settings', 'view_settings') ||
    hasPermission(user, 'settings', 'edit_settings');

  const hasStaffAccess =
    canAccessNavItem(user, 'STAFF') &&
    (canRosterTab || canRolesTab || canPermissionsTab || canRulesTab);

  const canManageStaff = superAdmin || hasPermission(user, 'staff', 'create_staff');
  const canSavePermissions = superAdmin;

  const availableTabs = useMemo<StaffTabKey[]>(() => {
    const list: StaffTabKey[] = [];
    if (canRosterTab) list.push('roster');
    if (canRolesTab) list.push('roles');
    if (canPermissionsTab) list.push('permissions');
    if (canRulesTab) list.push('rules');
    return list;
  }, [canRosterTab, canRolesTab, canPermissionsTab, canRulesTab]);

  const initialTab = route.params?.initialTab;
  const [activeTab, setActiveTab] = useState<StaffTabKey>(() => {
    if (initialTab && availableTabs.includes(initialTab)) return initialTab;
    return availableTabs[0] ?? 'roster';
  });

  useEffect(() => {
    if (initialTab && availableTabs.includes(initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab, availableTabs]);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  // Core data state
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [rulesList, setRulesList] = useState<RuleItem[]>([]);
  const [channelPartners, setChannelPartners] = useState<ChannelPartnerTarget[]>([]);
  const [teams, setTeams] = useState<TeamTarget[]>([]);
  const [myRuleAccess, setMyRuleAccess] = useState<MyRuleAccess>({
    is_super_admin: superAdmin,
    access_level: superAdmin ? 'FULL' : 'NONE',
    can_view: canRulesTab,
    can_create_edit: superAdmin || hasPermission(user, 'assignment_rules', 'create_edit'),
    can_transfer: superAdmin || hasPermission(user, 'assignment_rules', 'transfer'),
    can_delete: superAdmin || hasPermission(user, 'assignment_rules', 'delete'),
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Search & filters
  const [staffSearch, setStaffSearch] = useState('');
  const [staffStatusFilter, setStaffStatusFilter] = useState<StatusFilter>('ALL');
  const [staffDeptFilter, setStaffDeptFilter] = useState<string>('ALL');

  const [roleSearch, setRoleSearch] = useState('');
  const [roleStatusFilter, setRoleStatusFilter] = useState<StatusFilter>('ALL');

  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleTargetFilter, setRuleTargetFilter] = useState<RuleTargetFilter>('ALL');

  // Permissions matrix state
  const [selectedRoleCode, setSelectedRoleCode] = useState<string>('');
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [permsDirty, setPermsDirty] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() => {
    const keys = Object.keys(MODULE_PERMISSION_SCHEMA);
    const initial: Record<string, boolean> = {};
    if (keys[0]) initial[keys[0]] = true;
    return initial;
  });

  // Action sheets & secondary modals
  const [staffActionTarget, setStaffActionTarget] = useState<StaffItem | null>(null);
  const [roleActionTarget, setRoleActionTarget] = useState<RoleItem | null>(null);
  const [ruleActionTarget, setRuleActionTarget] = useState<RuleItem | null>(null);
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | number | null>(null);

  // Add/Edit Staff form state
  const [editingStaff, setEditingStaff] = useState<StaffItem | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffMobile, setStaffMobile] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffDeptCode, setStaffDeptCode] = useState('SALES');
  const [staffRoleCode, setStaffRoleCode] = useState('');
  const [staffIsActive, setStaffIsActive] = useState(true);
  const [staffReassignTo, setStaffReassignTo] = useState('');

  // Reset password state
  const [resetTarget, setResetTarget] = useState<StaffItem | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');

  // Add/Edit Role form state
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [roleNameInput, setRoleNameInput] = useState('');
  const [roleCodeInput, setRoleCodeInput] = useState('');
  const [roleDeptCode, setRoleDeptCode] = useState('SALES');
  const [roleIsActive, setRoleIsActive] = useState(true);

  // Create/Edit Rule form state
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [rulePriority, setRulePriority] = useState('10');
  const [ruleLeadTypes, setRuleLeadTypes] = useState<string[]>([]);
  const [ruleCategories, setRuleCategories] = useState<string[]>([]);
  const [ruleAnyLocation, setRuleAnyLocation] = useState(true);
  const [ruleCity, setRuleCity] = useState('Alwar');
  const [ruleLocality, setRuleLocality] = useState('');
  const [ruleAnyBudget, setRuleAnyBudget] = useState(true);
  const [budgetMinVal, setBudgetMinVal] = useState('');
  const [budgetMinUnit, setBudgetMinUnit] = useState<BudgetUnit>('Lakh');
  const [budgetMaxVal, setBudgetMaxVal] = useState('');
  const [budgetMaxUnit, setBudgetMaxUnit] = useState<BudgetUnit>('Crore');
  const [ruleTargetType, setRuleTargetType] = useState<TargetType>('EMPLOYEE');
  const [ruleTargetEmp, setRuleTargetEmp] = useState('');
  const [ruleTargetCp, setRuleTargetCp] = useState('');
  const [ruleTargetTeam, setRuleTargetTeam] = useState('');
  const [ruleTargetRole, setRuleTargetRole] = useState('');
  const [ruleFallbackEmp, setRuleFallbackEmp] = useState('');
  const [ruleNotes, setRuleNotes] = useState('');

  const requestSeqRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);
  const deferredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  const selectedRoleCodeRef = useRef(selectedRoleCode);
  selectedRoleCodeRef.current = selectedRoleCode;
  const permsDirtyRef = useRef(permsDirty);
  permsDirtyRef.current = permsDirty;

  useEffect(() => {
    return () => {
      if (deferredTimerRef.current) {
        clearTimeout(deferredTimerRef.current);
      }
    };
  }, []);

  const scheduleModalOpen = useCallback((kind: ModalKind) => {
    if (deferredTimerRef.current) {
      clearTimeout(deferredTimerRef.current);
    }
    setStaffActionTarget(null);
    setRoleActionTarget(null);
    setRuleActionTarget(null);
    deferredTimerRef.current = setTimeout(() => {
      deferredTimerRef.current = null;
      setModalKind(kind);
    }, 220);
  }, []);

  const deptOptions = useMemo(
    () => (departments.length > 0 ? departments : FALLBACK_DEPARTMENTS),
    [departments]
  );

  const fetchAll = useCallback(
    async (isRefresh = false) => {
      if (!hasStaffAccess) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const needStaff = canRosterTab || canRulesTab;
        const needRoles = canRosterTab || canRolesTab || canPermissionsTab || canRulesTab;
        const needDepts = canRosterTab || canRolesTab;
        const needRules = canRulesTab;

        const [
          staffSettled,
          rolesSettled,
          deptsSettled,
          rulesSettled,
          targetsSettled,
          accessSettled,
        ] = await Promise.allSettled([
          needStaff ? apiClient.get(ADMIN_ENDPOINTS.STAFF.LIST) : Promise.resolve(null),
          needRoles ? apiClient.get(ADMIN_ENDPOINTS.ROLES.LIST) : Promise.resolve(null),
          needDepts ? apiClient.get(ADMIN_ENDPOINTS.STAFF.DEPARTMENTS) : Promise.resolve(null),
          needRules ? apiClient.get(ADMIN_ENDPOINTS.ASSIGNMENT_RULES.LIST) : Promise.resolve(null),
          needRules ? apiClient.get(ADMIN_ENDPOINTS.ASSIGNMENT_RULES.TARGETS) : Promise.resolve(null),
          needRules ? apiClient.get(ADMIN_ENDPOINTS.ASSIGNMENT_RULES.MY_ACCESS) : Promise.resolve(null),
        ]);

        if (seq !== requestSeqRef.current) return;

        let anyPrimaryFailed = false;

        if (needStaff) {
          if (staffSettled.status === 'fulfilled' && staffSettled.value) {
            const list = safeList<StaffItem>(staffSettled.value.data, [
              'items',
              'data',
              'staff',
              'results',
            ]);
            setStaffList(list);
          } else if (canRosterTab) {
            anyPrimaryFailed = true;
          }
        }

        if (needRoles) {
          if (rolesSettled.status === 'fulfilled' && rolesSettled.value) {
            const rList = safeList<RoleItem>(rolesSettled.value.data, [
              'items',
              'data',
              'roles',
              'results',
            ]);
            setRolesList(rList);

            if (rList.length > 0) {
              const currentCode = selectedRoleCodeRef.current;
              const target =
                rList.find((r) => r.code === currentCode) ||
                rList.find((r) => r.code === 'SALES_MANAGER') ||
                rList[0];
              if (target) {
                if (target.code !== currentCode) {
                  setSelectedRoleCode(target.code);
                  setRolePermissions(clonePermissionsMap(target.permissions));
                  setPermsDirty(false);
                } else if (!permsDirtyRef.current) {
                  setRolePermissions(clonePermissionsMap(target.permissions));
                }
              }
            }
          } else if (canRolesTab || canPermissionsTab) {
            anyPrimaryFailed = true;
          }
        }

        if (needDepts && deptsSettled.status === 'fulfilled' && deptsSettled.value) {
          const dList = safeList<DepartmentItem>(deptsSettled.value.data, [
            'items',
            'data',
            'departments',
            'results',
          ]);
          setDepartments(dList);
        }

        if (needRules) {
          if (rulesSettled.status === 'fulfilled' && rulesSettled.value) {
            const arList = safeList<RuleItem>(rulesSettled.value.data, [
              'items',
              'data',
              'rules',
              'results',
            ]);
            setRulesList(arList);
          } else if (activeTabRef.current === 'rules') {
            anyPrimaryFailed = true;
          }

          if (targetsSettled.status === 'fulfilled' && targetsSettled.value?.data) {
            const td = targetsSettled.value.data;
            if (Array.isArray(td.channel_partners)) {
              setChannelPartners(td.channel_partners);
            }
            if (Array.isArray(td.teams)) {
              setTeams(td.teams);
            }
          }

          if (accessSettled.status === 'fulfilled' && accessSettled.value?.data) {
            setMyRuleAccess(accessSettled.value.data);
          }
        }

        if (anyPrimaryFailed) {
          setError('Some staff or access data could not be loaded. Pull down to retry.');
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        setError(extractErrorMessage(err, 'Failed to load staff & access settings.'));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [hasStaffAccess, canRosterTab, canRolesTab, canPermissionsTab, canRulesTab]
  );

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  const fetchRef = useRef(fetchAll);
  fetchRef.current = fetchAll;

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        fetchRef.current(true);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const showToastBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  // ===== Phone Actions =====
  const openTel = useCallback(async (raw?: string | null) => {
    if (!isDialablePhone(raw)) {
      Alert.alert('Unavailable', 'Phone number is missing or masked.');
      return;
    }
    const url = buildTelUrl(raw);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to Call', 'Could not open phone dialer.');
    }
  }, []);

  const openWhatsApp = useCallback(
    async (raw?: string | null, staffNameText?: string | null) => {
      if (!isDialablePhone(raw)) {
        Alert.alert('Unavailable', 'Phone number is missing or masked.');
        return;
      }
      const greeting = staffNameText ? `Hi ${staffNameText},` : 'Hi,';
      const url = buildWhatsAppUrl(raw, greeting);
      if (!url) return;
      try {
        await Linking.openURL(url);
      } catch {
        Alert.alert('Unable to Open WhatsApp', 'WhatsApp could not be launched.');
      }
    },
    []
  );

  // ===== Filtered Lists & Stats =====
  const staffStats = useMemo(() => {
    const active = staffList.filter((s) => s.is_active).length;
    const inactive = staffList.length - active;
    return { total: staffList.length, active, inactive };
  }, [staffList]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffList.filter((emp) => {
      if (staffStatusFilter === 'ACTIVE' && !emp.is_active) return false;
      if (staffStatusFilter === 'INACTIVE' && emp.is_active) return false;
      if (staffDeptFilter !== 'ALL') {
        const dCode = emp.department_code || '';
        const dName = emp.department_name || '';
        if (dCode !== staffDeptFilter && dName !== staffDeptFilter) {
          const matchedDept = deptOptions.find((d) => d.code === staffDeptFilter);
          if (!matchedDept || dName !== matchedDept.name) return false;
        }
      }
      if (!q) return true;
      return (
        emp.name?.toLowerCase().includes(q) ||
        emp.employee_id?.toLowerCase().includes(q) ||
        (emp.username || '').toLowerCase().includes(q) ||
        (emp.mobile || '').toLowerCase().includes(q) ||
        (emp.email || '').toLowerCase().includes(q) ||
        (emp.role_name || '').toLowerCase().includes(q) ||
        (emp.role_code || '').toLowerCase().includes(q) ||
        (emp.department_name || '').toLowerCase().includes(q)
      );
    });
  }, [staffList, staffSearch, staffStatusFilter, staffDeptFilter, deptOptions]);

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return rolesList.filter((r) => {
      if (roleStatusFilter === 'ACTIVE' && !r.is_active) return false;
      if (roleStatusFilter === 'INACTIVE' && r.is_active) return false;
      if (!q) return true;
      return (
        r.name?.toLowerCase().includes(q) ||
        r.code?.toLowerCase().includes(q) ||
        (r.department_name || '').toLowerCase().includes(q) ||
        (r.department_code || '').toLowerCase().includes(q)
      );
    });
  }, [rolesList, roleSearch, roleStatusFilter]);

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return [...rulesList]
      .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100))
      .filter((r) => {
        if (ruleTargetFilter === 'EMPLOYEE' && r.target_type !== 'EMPLOYEE') return false;
        if (ruleTargetFilter === 'CP' && r.target_type !== 'CP') return false;
        if (
          ruleTargetFilter === 'OTHER' &&
          (r.target_type === 'EMPLOYEE' || r.target_type === 'CP')
        ) {
          return false;
        }
        if (!q) return true;
        return (
          r.name?.toLowerCase().includes(q) ||
          (r.target_label || '').toLowerCase().includes(q) ||
          (r.city || '').toLowerCase().includes(q) ||
          (r.locality || '').toLowerCase().includes(q) ||
          (r.property_category || '').toLowerCase().includes(q) ||
          (r.lead_type || '').toLowerCase().includes(q)
        );
      });
  }, [rulesList, ruleSearch, ruleTargetFilter]);

  const canCreateEditRule =
    superAdmin ||
    myRuleAccess.can_create_edit ||
    hasPermission(user, 'assignment_rules', 'create_edit') ||
    hasPermission(user, 'settings', 'edit_settings');

  const canDeleteRule =
    superAdmin ||
    myRuleAccess.can_delete ||
    hasPermission(user, 'assignment_rules', 'delete') ||
    hasPermission(user, 'settings', 'edit_settings');

  // ===== Staff CRUD Handlers =====
  const openAddStaffModal = useCallback(() => {
    setEditingStaff(null);
    setStaffName('');
    setStaffUsername('');
    setStaffPassword('');
    setStaffMobile('');
    setStaffEmail('');
    setStaffDeptCode(deptOptions[0]?.code || 'SALES');
    const defaultRole =
      rolesList.find((r) => r.is_active && r.code === 'SALES_MANAGER')?.code ||
      rolesList.find((r) => r.is_active)?.code ||
      rolesList[0]?.code ||
      'SALES_MANAGER';
    setStaffRoleCode(defaultRole);
    setStaffIsActive(true);
    setStaffReassignTo('');
    setModalKind('add_staff');
  }, [deptOptions, rolesList]);

  const openEditStaffModal = useCallback(
    (emp: StaffItem) => {
      const matchedDept =
        deptOptions.find(
          (d) =>
            d.code === emp.department_code ||
            d.name.toLowerCase() === (emp.department_name || '').toLowerCase()
        )?.code ||
        deptOptions[0]?.code ||
        'SALES';
      setEditingStaff(emp);
      setStaffName(emp.name || '');
      setStaffMobile(emp.mobile || '');
      setStaffEmail(emp.email || '');
      setStaffDeptCode(matchedDept);
      setStaffRoleCode(emp.role_code || rolesList[0]?.code || 'SALES_MANAGER');
      setStaffIsActive(emp.is_active);
      setStaffReassignTo('');
      scheduleModalOpen('edit_staff');
    },
    [deptOptions, rolesList, scheduleModalOpen]
  );

  const handleSaveStaff = useCallback(async () => {
    const trimmedName = staffName.trim();
    const digits = sanitizePhone(staffMobile);
    if (trimmedName.length < 2) {
      Alert.alert('Validation', 'Please enter full name (at least 2 characters).');
      return;
    }
    if (digits.length < 10) {
      Alert.alert('Validation', 'Please enter a valid 10-digit mobile number.');
      return;
    }

    if (modalKind === 'add_staff') {
      if (staffUsername.trim().length < 3) {
        Alert.alert('Validation', 'Username must be at least 3 characters.');
        return;
      }
      if (staffPassword.length < 6) {
        Alert.alert('Validation', 'Password must be at least 6 characters.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiClient.post(ADMIN_ENDPOINTS.STAFF.CREATE, {
          name: trimmedName,
          username: staffUsername.trim(),
          password: staffPassword,
          mobile: digits,
          email: staffEmail.trim() || null,
          department_code: staffDeptCode,
          role_code: staffRoleCode,
        });
        setModalKind(null);
        showToastBanner(
          `Staff ${res.data?.name || trimmedName} (${res.data?.employee_id || ''}) created.`
        );
        await fetchAll(true);
      } catch (err: any) {
        Alert.alert('Create Failed', extractErrorMessage(err, 'Could not create staff member.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (modalKind === 'edit_staff' && editingStaff) {
      setSubmitting(true);
      try {
        const endpoint = ADMIN_ENDPOINTS.STAFF.DETAIL.replace(
          ':employee_id',
          encodeURIComponent(editingStaff.employee_id)
        );
        await apiClient.put(endpoint, {
          name: trimmedName,
          mobile: digits,
          email: staffEmail.trim() || null,
          department_code: staffDeptCode,
          role_code: staffRoleCode,
          is_active: staffIsActive,
          reassign_to: !staffIsActive && staffReassignTo ? staffReassignTo : undefined,
        });
        setModalKind(null);
        setEditingStaff(null);
        showToastBanner(`Updated ${trimmedName} (${editingStaff.employee_id}).`);
        await fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Failed', extractErrorMessage(err, 'Could not update staff member.'));
      } finally {
        setSubmitting(false);
      }
    }
  }, [
    modalKind,
    editingStaff,
    staffName,
    staffUsername,
    staffPassword,
    staffMobile,
    staffEmail,
    staffDeptCode,
    staffRoleCode,
    staffIsActive,
    staffReassignTo,
    fetchAll,
    showToastBanner,
  ]);

  const handleToggleStaffActive = useCallback(
    async (emp: StaffItem) => {
      if (isRootAdminStaff(emp)) {
        Alert.alert('Protected', 'Primary Administrator (EMP-0001) cannot be deactivated.');
        return;
      }
      const nextStatus = !emp.is_active;
      setTogglingId(emp.employee_id);
      setStaffActionTarget(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.STAFF.DETAIL.replace(
          ':employee_id',
          encodeURIComponent(emp.employee_id)
        );
        await apiClient.put(endpoint, { is_active: nextStatus });
        setStaffList((prev) =>
          prev.map((s) =>
            s.employee_id === emp.employee_id ? { ...s, is_active: nextStatus } : s
          )
        );
        showToastBanner(
          `${emp.name} is now ${nextStatus ? 'Active' : 'Inactive'}.`
        );
      } catch (err: any) {
        const msg = extractErrorMessage(err, 'Could not update staff status.');
        if (err?.response?.status === 409) {
          Alert.alert(
            'Open Leads Assigned',
            `${msg}\n\nOpen "Edit Staff Member" to select a Reassign Target before deactivating.`
          );
        } else {
          Alert.alert('Status Update Failed', msg);
        }
      } finally {
        setTogglingId(null);
      }
    },
    [showToastBanner]
  );

  const handleResetPasswordSubmit = useCallback(async () => {
    if (!resetTarget) return;
    if (newPasswordInput.trim().length < 6) {
      Alert.alert('Validation', 'New password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.STAFF.RESET_PASSWORD.replace(
        ':employee_id',
        encodeURIComponent(resetTarget.employee_id)
      );
      await apiClient.post(endpoint, { new_password: newPasswordInput.trim() });
      setModalKind(null);
      setResetTarget(null);
      setNewPasswordInput('');
      showToastBanner(`Password reset for ${resetTarget.name}.`);
    } catch (err: any) {
      Alert.alert('Reset Failed', extractErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setSubmitting(false);
    }
  }, [resetTarget, newPasswordInput, showToastBanner]);

  const handleLogoutAllStaffDevices = useCallback(
    (emp: StaffItem) => {
      setStaffActionTarget(null);
      Alert.alert(
        'Logout All Devices',
        `Revoke all active login sessions for ${emp.name} (${emp.employee_id})?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Revoke Sessions',
            style: 'destructive',
            onPress: async () => {
              try {
                const endpoint = ADMIN_ENDPOINTS.STAFF.LOGOUT_ALL.replace(
                  ':employee_id',
                  encodeURIComponent(emp.employee_id)
                );
                await apiClient.post(endpoint);
                showToastBanner(`All sessions revoked for ${emp.name}.`);
              } catch (err: any) {
                Alert.alert(
                  'Failed',
                  extractErrorMessage(err, 'Could not revoke active sessions.')
                );
              }
            },
          },
        ]
      );
    },
    [showToastBanner]
  );

  const handleDeleteStaff = useCallback(
    (emp: StaffItem) => {
      setStaffActionTarget(null);
      Alert.alert(
        'Soft Delete Staff',
        `Remove ${emp.name} (${emp.employee_id}) from active staff?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                const endpoint = ADMIN_ENDPOINTS.STAFF.DETAIL.replace(
                  ':employee_id',
                  encodeURIComponent(emp.employee_id)
                );
                await apiClient.delete(endpoint);
                showToastBanner(`${emp.name} removed.`);
                await fetchAll(true);
              } catch (err: any) {
                Alert.alert(
                  'Delete Failed',
                  extractErrorMessage(err, 'Could not delete staff member.')
                );
              }
            },
          },
        ]
      );
    },
    [fetchAll, showToastBanner]
  );

  // ===== Role CRUD Handlers =====
  const openAddRoleModal = useCallback(() => {
    setEditingRole(null);
    setRoleNameInput('');
    setRoleCodeInput('');
    setRoleDeptCode(deptOptions[0]?.code || 'SALES');
    setRoleIsActive(true);
    setModalKind('add_role');
  }, [deptOptions]);

  const openEditRoleModal = useCallback(
    (role: RoleItem) => {
      setEditingRole(role);
      setRoleNameInput(role.name || '');
      setRoleCodeInput(role.code || '');
      setRoleDeptCode(role.department_code || deptOptions[0]?.code || 'SALES');
      setRoleIsActive(role.is_active);
      scheduleModalOpen('edit_role');
    },
    [deptOptions, scheduleModalOpen]
  );

  const handleSaveRole = useCallback(async () => {
    const trimmedName = roleNameInput.trim();
    if (trimmedName.length < 2) {
      Alert.alert('Validation', 'Role display name must be at least 2 characters.');
      return;
    }

    if (modalKind === 'add_role') {
      setSubmitting(true);
      try {
        const res = await apiClient.post(ADMIN_ENDPOINTS.ROLES.CREATE, {
          name: trimmedName,
          code: roleCodeInput.trim() ? roleCodeInput.trim().toUpperCase() : undefined,
          department_code: roleDeptCode,
        });
        setModalKind(null);
        showToastBanner(`Role '${res.data?.name || trimmedName}' created.`);
        await fetchAll(true);
      } catch (err: any) {
        Alert.alert('Create Role Failed', extractErrorMessage(err, 'Could not create role.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (modalKind === 'edit_role' && editingRole) {
      setSubmitting(true);
      try {
        const endpoint = ADMIN_ENDPOINTS.ROLES.UPDATE.replace(
          ':code',
          encodeURIComponent(editingRole.code)
        );
        await apiClient.put(endpoint, {
          name: trimmedName,
          department_code: roleDeptCode,
          is_active: roleIsActive,
        });
        setModalKind(null);
        setEditingRole(null);
        showToastBanner(`Role '${trimmedName}' updated.`);
        await fetchAll(true);
      } catch (err: any) {
        Alert.alert('Update Role Failed', extractErrorMessage(err, 'Could not update role.'));
      } finally {
        setSubmitting(false);
      }
    }
  }, [
    modalKind,
    editingRole,
    roleNameInput,
    roleCodeInput,
    roleDeptCode,
    roleIsActive,
    fetchAll,
    showToastBanner,
  ]);

  const handleToggleRoleActive = useCallback(
    async (role: RoleItem) => {
      if (isSystemRoleCode(role.code)) {
        Alert.alert('Protected', 'System role cannot be deactivated.');
        return;
      }
      const nextStatus = !role.is_active;
      setTogglingId(role.code);
      setRoleActionTarget(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.ROLES.UPDATE.replace(
          ':code',
          encodeURIComponent(role.code)
        );
        await apiClient.put(endpoint, { is_active: nextStatus });
        setRolesList((prev) =>
          prev.map((r) => (r.code === role.code ? { ...r, is_active: nextStatus } : r))
        );
        showToastBanner(`Role '${role.name}' is now ${nextStatus ? 'Active' : 'Inactive'}.`);
      } catch (err: any) {
        Alert.alert('Status Failed', extractErrorMessage(err, 'Could not update role status.'));
      } finally {
        setTogglingId(null);
      }
    },
    [showToastBanner]
  );

  const handleDeleteRole = useCallback(
    (role: RoleItem) => {
      setRoleActionTarget(null);
      Alert.alert(
        'Soft Delete Role',
        `Delete dynamic role '${role.name}' (${role.code})?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                const endpoint = ADMIN_ENDPOINTS.ROLES.DELETE.replace(
                  ':code',
                  encodeURIComponent(role.code)
                );
                await apiClient.delete(endpoint);
                showToastBanner(`Role '${role.name}' deleted.`);
                await fetchAll(true);
              } catch (err: any) {
                Alert.alert('Delete Failed', extractErrorMessage(err, 'Could not delete role.'));
              }
            },
          },
        ]
      );
    },
    [fetchAll, showToastBanner]
  );

  // ===== Permissions Matrix Handlers =====
  const handleSelectRoleForMatrix = useCallback(
    (code: string) => {
      const target = rolesList.find((r) => r.code === code);
      if (!target) return;
      const applyRole = () => {
        setSelectedRoleCode(target.code);
        setRolePermissions(clonePermissionsMap(target.permissions));
        setPermsDirty(false);
      };
      if (permsDirty && code !== selectedRoleCode) {
        Alert.alert(
          'Discard Unsaved Changes?',
          `You have unsaved permission edits for ${selectedRoleCode}. Switch to ${code}?`,
          [
            { text: 'Stay', style: 'cancel' },
            { text: 'Switch Role', style: 'destructive', onPress: applyRole },
          ]
        );
      } else {
        applyRole();
      }
    },
    [rolesList, permsDirty, selectedRoleCode]
  );

  const handleTogglePermission = useCallback(
    (modKey: string, permKey: string) => {
      if (!canSavePermissions) return;
      setRolePermissions((prev) => {
        const currentList = prev[modKey] || [];
        const isAdding = !currentList.includes(permKey);
        let updated = isAdding
          ? [...currentList, permKey]
          : currentList.filter((k) => k !== permKey);

        // Mutual exclusion between view_all and view_assigned
        if (isAdding) {
          if (permKey === 'view_all') {
            updated = updated.filter((k) => k !== 'view_assigned');
          } else if (permKey === 'view_assigned') {
            updated = updated.filter((k) => k !== 'view_all');
          }
        }
        return { ...prev, [modKey]: updated };
      });
      setPermsDirty(true);
    },
    [canSavePermissions]
  );

  const handleToggleModuleAll = useCallback(
    (modKey: string, allKeys: string[]) => {
      if (!canSavePermissions) return;
      const effectiveKeys = allKeys.includes('view_all')
        ? allKeys.filter((k) => k !== 'view_assigned')
        : allKeys;
      setRolePermissions((prev) => {
        const currentList = prev[modKey] || [];
        const allSelected =
          effectiveKeys.length > 0 &&
          effectiveKeys.every((k) => currentList.includes(k));
        return {
          ...prev,
          [modKey]: allSelected ? [] : [...effectiveKeys],
        };
      });
      setPermsDirty(true);
    },
    [canSavePermissions]
  );

  const handleSavePermissions = useCallback(async () => {
    if (!selectedRoleCode || !canSavePermissions) return;
    setSavingPerms(true);
    try {
      const endpoint = ADMIN_ENDPOINTS.ROLES.PERMISSIONS.replace(
        ':code',
        encodeURIComponent(selectedRoleCode)
      );
      await apiClient.put(endpoint, { permissions: rolePermissions });
      setPermsDirty(false);
      showToastBanner(`Permissions saved for role '${selectedRoleCode}'.`);
      await fetchAll(true);
    } catch (err: any) {
      Alert.alert(
        'Save Failed',
        extractErrorMessage(err, 'Could not save role permissions.')
      );
    } finally {
      setSavingPerms(false);
    }
  }, [selectedRoleCode, canSavePermissions, rolePermissions, fetchAll, showToastBanner]);

  const toggleModuleAccordion = useCallback((modKey: string) => {
    setExpandedModules((prev) => ({ ...prev, [modKey]: !prev[modKey] }));
  }, []);

  const allModulesExpanded = useMemo(() => {
    const keys = Object.keys(MODULE_PERMISSION_SCHEMA);
    return keys.length > 0 && keys.every((k) => !!expandedModules[k]);
  }, [expandedModules]);

  const handleToggleExpandAll = useCallback(() => {
    const keys = Object.keys(MODULE_PERMISSION_SCHEMA);
    const nextVal = !allModulesExpanded;
    const nextMap: Record<string, boolean> = {};
    for (const k of keys) nextMap[k] = nextVal;
    setExpandedModules(nextMap);
  }, [allModulesExpanded]);

  // ===== Assignment Rules Handlers =====
  const openCreateRuleModal = useCallback(() => {
    setEditingRuleId(null);
    setRuleName('');
    setRulePriority('10');
    setRuleLeadTypes([]);
    setRuleCategories([]);
    setRuleAnyLocation(true);
    setRuleCity('Alwar');
    setRuleLocality('');
    setRuleAnyBudget(true);
    setBudgetMinVal('');
    setBudgetMinUnit('Lakh');
    setBudgetMaxVal('');
    setBudgetMaxUnit('Crore');
    setRuleTargetType('EMPLOYEE');
    setRuleTargetEmp(staffList[0]?.employee_id || '');
    setRuleTargetCp(channelPartners[0] ? String(channelPartners[0].id) : '');
    setRuleTargetTeam(teams[0] ? String(teams[0].id) : '');
    setRuleTargetRole(rolesList[0]?.code || 'SALES_EXECUTIVE');
    setRuleFallbackEmp('');
    setRuleNotes('');
    setModalKind('rule_form');
  }, [staffList, channelPartners, teams, rolesList]);

  const openEditRuleModal = useCallback(
    (rule: RuleItem) => {
      setEditingRuleId(rule.id);
      setRuleName(rule.name || '');
      setRulePriority(String(rule.priority ?? 100));
      setRuleLeadTypes(
        rule.lead_type
          ? rule.lead_type
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : []
      );
      setRuleCategories(
        rule.property_category
          ? rule.property_category
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : []
      );
      const isAnyLoc = !rule.city && !rule.locality;
      setRuleAnyLocation(isAnyLoc);
      setRuleCity(rule.city || '');
      setRuleLocality(rule.locality || '');
      const isAnyBud = rule.budget_min == null && rule.budget_max == null;
      setRuleAnyBudget(isAnyBud);
      const minSplit = splitBudgetToInput(rule.budget_min);
      const maxSplit = splitBudgetToInput(rule.budget_max);
      setBudgetMinVal(minSplit.val);
      setBudgetMinUnit(minSplit.unit);
      setBudgetMaxVal(maxSplit.val);
      setBudgetMaxUnit(maxSplit.unit);
      setRuleTargetType(rule.target_type || 'EMPLOYEE');
      setRuleTargetEmp(rule.target_employee_id || '');
      setRuleTargetCp(rule.target_cp_id ? String(rule.target_cp_id) : '');
      setRuleTargetTeam(rule.target_team_id ? String(rule.target_team_id) : '');
      setRuleTargetRole(rule.target_role_code || rolesList[0]?.code || 'SALES_EXECUTIVE');
      setRuleFallbackEmp(rule.fallback_employee_id || '');
      setRuleNotes(rule.notes || '');
      scheduleModalOpen('rule_form');
    },
    [rolesList, scheduleModalOpen]
  );

  const handleToggleRuleActive = useCallback(
    async (rule: RuleItem) => {
      if (!canCreateEditRule) return;
      const nextActive = !rule.is_active;
      setTogglingId(rule.id);
      setRuleActionTarget(null);
      try {
        const endpoint = ADMIN_ENDPOINTS.ASSIGNMENT_RULES.UPDATE.replace(
          ':id',
          String(rule.id)
        );
        await apiClient.put(endpoint, { is_active: nextActive });
        setRulesList((prev) =>
          prev.map((r) => (r.id === rule.id ? { ...r, is_active: nextActive } : r))
        );
        showToastBanner(
          `Rule '${rule.name}' is now ${nextActive ? 'Active' : 'Paused'}.`
        );
      } catch (err: any) {
        Alert.alert('Toggle Failed', extractErrorMessage(err, 'Could not update rule status.'));
      } finally {
        setTogglingId(null);
      }
    },
    [canCreateEditRule, showToastBanner]
  );

  const handleSaveRule = useCallback(async () => {
    if (ruleName.trim().length < 2) {
      Alert.alert('Validation', 'Rule name must be at least 2 characters.');
      return;
    }

    let minRupees: number | null = null;
    let maxRupees: number | null = null;
    if (!ruleAnyBudget) {
      if (budgetMinVal.trim()) {
        const parsedMin = parseFloat(budgetMinVal);
        if (!Number.isFinite(parsedMin) || parsedMin < 0) {
          Alert.alert('Validation', 'Enter a valid minimum budget.');
          return;
        }
        minRupees = Math.round(parsedMin * BUDGET_MULT[budgetMinUnit]);
      }
      if (budgetMaxVal.trim()) {
        const parsedMax = parseFloat(budgetMaxVal);
        if (!Number.isFinite(parsedMax) || parsedMax < 0) {
          Alert.alert('Validation', 'Enter a valid maximum budget.');
          return;
        }
        maxRupees = Math.round(parsedMax * BUDGET_MULT[budgetMaxUnit]);
      }
      if (minRupees != null && maxRupees != null && minRupees > maxRupees) {
        Alert.alert('Validation', 'Minimum budget cannot exceed maximum budget.');
        return;
      }
    }

    if (ruleTargetType === 'EMPLOYEE' && !ruleTargetEmp) {
      Alert.alert('Validation', 'Please select a target employee.');
      return;
    }
    if (ruleTargetType === 'CP' && !ruleTargetCp) {
      Alert.alert('Validation', 'Please select a target Channel Partner.');
      return;
    }
    if (ruleTargetType === 'TEAM' && !ruleTargetTeam) {
      Alert.alert('Validation', 'Please select a target team.');
      return;
    }
    if (ruleTargetType === 'ROLE_ROUND_ROBIN' && !ruleTargetRole) {
      Alert.alert('Validation', 'Please select a target role.');
      return;
    }

    const parsedPriority = parseInt(rulePriority, 10);
    const body = {
      name: ruleName.trim(),
      priority:
        Number.isFinite(parsedPriority) && parsedPriority >= 1
          ? Math.min(parsedPriority, 9999)
          : 100,
      lead_type: ruleLeadTypes.length > 0 ? ruleLeadTypes.join(',') : null,
      property_category: ruleCategories.length > 0 ? ruleCategories.join(',') : null,
      city: ruleAnyLocation ? null : ruleCity.trim() || null,
      locality: ruleAnyLocation ? null : ruleLocality.trim() || null,
      budget_min: ruleAnyBudget ? null : minRupees,
      budget_max: ruleAnyBudget ? null : maxRupees,
      target_type: ruleTargetType,
      target_employee_id: ruleTargetType === 'EMPLOYEE' ? ruleTargetEmp : null,
      target_cp_id: ruleTargetType === 'CP' ? Number(ruleTargetCp) : null,
      target_team_id: ruleTargetType === 'TEAM' ? Number(ruleTargetTeam) : null,
      target_role_code: ruleTargetType === 'ROLE_ROUND_ROBIN' ? ruleTargetRole : null,
      fallback_employee_id: ruleFallbackEmp || null,
      notes: ruleNotes.trim() || null,
    };

    setSubmitting(true);
    try {
      if (editingRuleId) {
        const endpoint = ADMIN_ENDPOINTS.ASSIGNMENT_RULES.UPDATE.replace(
          ':id',
          String(editingRuleId)
        );
        await apiClient.put(endpoint, body);
        showToastBanner(`Rule '${body.name}' updated.`);
      } else {
        await apiClient.post(ADMIN_ENDPOINTS.ASSIGNMENT_RULES.CREATE, body);
        showToastBanner(`Rule '${body.name}' created.`);
      }
      setModalKind(null);
      setEditingRuleId(null);
      await fetchAll(true);
    } catch (err: any) {
      Alert.alert('Save Rule Failed', extractErrorMessage(err, 'Could not save assignment rule.'));
    } finally {
      setSubmitting(false);
    }
  }, [
    editingRuleId,
    ruleName,
    rulePriority,
    ruleLeadTypes,
    ruleCategories,
    ruleAnyLocation,
    ruleCity,
    ruleLocality,
    ruleAnyBudget,
    budgetMinVal,
    budgetMinUnit,
    budgetMaxVal,
    budgetMaxUnit,
    ruleTargetType,
    ruleTargetEmp,
    ruleTargetCp,
    ruleTargetTeam,
    ruleTargetRole,
    ruleFallbackEmp,
    ruleNotes,
    fetchAll,
    showToastBanner,
  ]);

  const handleDeleteRule = useCallback(
    (rule: RuleItem) => {
      setRuleActionTarget(null);
      Alert.alert('Delete Rule', `Delete assignment rule '${rule.name}'?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const endpoint = ADMIN_ENDPOINTS.ASSIGNMENT_RULES.DELETE.replace(
                ':id',
                String(rule.id)
              );
              await apiClient.delete(endpoint);
              showToastBanner(`Rule '${rule.name}' deleted.`);
              await fetchAll(true);
            } catch (err: any) {
              Alert.alert('Delete Failed', extractErrorMessage(err, 'Could not delete rule.'));
            }
          },
        },
      ]);
    },
    [fetchAll, showToastBanner]
  );

  // ===== Tab Bar & Filter Chip Data =====
  const tabChips = useMemo<FilterChipItem<StaffTabKey>[]>(() => {
    const map: Record<StaffTabKey, { label: string; count?: number }> = {
      roster: { label: 'Staff', count: staffList.length },
      roles: { label: 'Roles', count: rolesList.length },
      permissions: { label: 'Permissions' },
      rules: { label: 'Assign Rules', count: rulesList.length },
    };
    return availableTabs.map((key) => ({
      key,
      label: map[key].label,
      count: map[key].count,
    }));
  }, [availableTabs, staffList.length, rolesList.length, rulesList.length]);

  const statusChips = useMemo<FilterChipItem<StatusFilter>[]>(() => {
    if (activeTab === 'roles') {
      const activeCount = rolesList.filter((r) => r.is_active).length;
      return [
        { key: 'ALL', label: 'All', count: rolesList.length },
        { key: 'ACTIVE', label: 'Active', count: activeCount },
        { key: 'INACTIVE', label: 'Inactive', count: rolesList.length - activeCount },
      ];
    }
    return [
      { key: 'ALL', label: 'All', count: staffStats.total },
      { key: 'ACTIVE', label: 'Active', count: staffStats.active },
      { key: 'INACTIVE', label: 'Inactive', count: staffStats.inactive },
    ];
  }, [activeTab, rolesList, staffStats]);

  const ruleTargetChips = useMemo<FilterChipItem<RuleTargetFilter>[]>(() => {
    const empCount = rulesList.filter((r) => r.target_type === 'EMPLOYEE').length;
    const cpCount = rulesList.filter((r) => r.target_type === 'CP').length;
    const otherCount = rulesList.length - empCount - cpCount;
    return [
      { key: 'ALL', label: 'All', count: rulesList.length },
      { key: 'EMPLOYEE', label: 'Employees', count: empCount },
      { key: 'CP', label: 'CPs', count: cpCount },
      { key: 'OTHER', label: 'Teams/Roles', count: otherCount },
    ];
  }, [rulesList]);

  // ===== Header Right Action =====
  const headerRightAction = useMemo(() => {
    if (activeTab === 'roster' && canManageStaff) {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openAddStaffModal}
          style={styles.headerActionBtn}
          accessibilityRole="button"
          accessibilityLabel="Add Staff Member"
        >
          <Text style={styles.headerActionText}>+ Staff</Text>
        </TouchableOpacity>
      );
    }
    if (activeTab === 'roles' && canManageStaff) {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openAddRoleModal}
          style={styles.headerActionBtn}
          accessibilityRole="button"
          accessibilityLabel="Add Role"
        >
          <Text style={styles.headerActionText}>+ Role</Text>
        </TouchableOpacity>
      );
    }
    if (activeTab === 'rules' && canCreateEditRule) {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openCreateRuleModal}
          style={styles.headerActionBtn}
          accessibilityRole="button"
          accessibilityLabel="Add Rule"
        >
          <Text style={styles.headerActionText}>+ Rule</Text>
        </TouchableOpacity>
      );
    }
    if (activeTab === 'permissions' && canSavePermissions) {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={savingPerms || !selectedRoleCode}
          onPress={handleSavePermissions}
          style={[
            styles.headerActionBtn,
            (!permsDirty || savingPerms) && styles.headerActionBtnMuted,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Save Permissions"
        >
          <Text style={styles.headerActionText}>
            {savingPerms ? 'Saving...' : 'Save'}
          </Text>
        </TouchableOpacity>
      );
    }
    return undefined;
  }, [
    activeTab,
    canManageStaff,
    canCreateEditRule,
    canSavePermissions,
    permsDirty,
    savingPerms,
    selectedRoleCode,
    openAddStaffModal,
    openAddRoleModal,
    openCreateRuleModal,
    handleSavePermissions,
  ]);

  // ===== ActionSheet Options =====
  const staffSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!staffActionTarget) return [];
    const emp = staffActionTarget;
    const isRoot = isRootAdminStaff(emp);
    const isSuperStaff =
      isRoot || (emp.role_code || '').toUpperCase() === 'SUPER_ADMIN';
    const dialable = isDialablePhone(emp.mobile);

    const opts: ActionSheetOption[] = [
      {
        key: 'call',
        label: dialable ? `Call ${emp.mobile}` : 'Call (Phone Masked)',
        icon: <PhoneIcon size={18} color={dialable ? colors.primary : colors.textMuted} />,
        disabled: !dialable,
        onPress: () => {
          setStaffActionTarget(null);
          openTel(emp.mobile);
        },
      },
      {
        key: 'whatsapp',
        label: 'WhatsApp Message',
        icon: (
          <MessageSquareIcon
            size={18}
            color={dialable ? colors.success : colors.textMuted}
          />
        ),
        disabled: !dialable,
        onPress: () => {
          setStaffActionTarget(null);
          openWhatsApp(emp.mobile, emp.name);
        },
      },
    ];

    if (canManageStaff) {
      opts.push(
        {
          key: 'edit',
          label: 'Edit Staff Member',
          subtitle: 'Update name, mobile, department, or role',
          icon: <UsersIcon size={18} color={colors.textPrimary} />,
          onPress: () => openEditStaffModal(emp),
        },
        {
          key: 'toggle',
          label: emp.is_active ? 'Deactivate Account' : 'Activate Account',
          subtitle: isRoot
            ? 'Root administrator cannot be deactivated'
            : emp.is_active
              ? 'Prevent staff login & revoke active sessions'
              : 'Restore login access',
          icon: <LockIcon size={18} color={isRoot ? colors.textMuted : colors.gold} />,
          disabled: isRoot,
          onPress: () => handleToggleStaffActive(emp),
        },
        {
          key: 'reset_pw',
          label: 'Reset Password',
          subtitle: 'Set a new login password and revoke old tokens',
          icon: <KeyRoundIcon size={18} color={colors.primary} />,
          onPress: () => {
            setResetTarget(emp);
            setNewPasswordInput('');
            scheduleModalOpen('reset_password');
          },
        },
        {
          key: 'logout_all',
          label: 'Logout All Devices',
          subtitle: 'Invalidate all active sessions immediately',
          icon: <LogOutIcon size={18} color={colors.primary} />,
          onPress: () => handleLogoutAllStaffDevices(emp),
        }
      );

      if (!isSuperStaff) {
        opts.push({
          key: 'delete',
          label: 'Soft Delete Staff',
          subtitle: 'Archive staff account (requires no open leads)',
          destructive: true,
          onPress: () => handleDeleteStaff(emp),
        });
      }
    }

    return opts;
  }, [
    staffActionTarget,
    canManageStaff,
    openTel,
    openWhatsApp,
    openEditStaffModal,
    handleToggleStaffActive,
    scheduleModalOpen,
    handleLogoutAllStaffDevices,
    handleDeleteStaff,
  ]);

  const roleSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!roleActionTarget) return [];
    const role = roleActionTarget;
    const isSys = isSystemRoleCode(role.code);
    const opts: ActionSheetOption[] = [];

    if (canPermissionsTab) {
      opts.push({
        key: 'matrix',
        label: 'Configure Permissions Matrix',
        subtitle: `Inspect or edit module permissions for ${role.code}`,
        icon: <ShieldCheckIcon size={18} color={colors.primary} />,
        onPress: () => {
          setRoleActionTarget(null);
          handleSelectRoleForMatrix(role.code);
          setActiveTab('permissions');
        },
      });
    }

    if (canManageStaff && !isSys) {
      opts.push(
        {
          key: 'edit',
          label: 'Edit Role',
          subtitle: 'Update display name, department, or status',
          icon: <LayersIcon size={18} color={colors.textPrimary} />,
          onPress: () => openEditRoleModal(role),
        },
        {
          key: 'toggle',
          label: role.is_active ? 'Deactivate Role' : 'Activate Role',
          icon: <LockIcon size={18} color={colors.gold} />,
          onPress: () => handleToggleRoleActive(role),
        },
        {
          key: 'delete',
          label: 'Soft Delete Role',
          subtitle: `${role.employee_count} staff member(s) assigned`,
          destructive: true,
          onPress: () => handleDeleteRole(role),
        }
      );
    }

    return opts;
  }, [
    roleActionTarget,
    canPermissionsTab,
    canManageStaff,
    handleSelectRoleForMatrix,
    openEditRoleModal,
    handleToggleRoleActive,
    handleDeleteRole,
  ]);

  const ruleSheetOptions = useMemo<ActionSheetOption[]>(() => {
    if (!ruleActionTarget) return [];
    const rule = ruleActionTarget;
    const opts: ActionSheetOption[] = [];

    if (canCreateEditRule) {
      opts.push(
        {
          key: 'edit',
          label: 'Edit Assignment Rule',
          subtitle: `Priority P-${rule.priority} • ${rule.target_label}`,
          icon: <LayersIcon size={18} color={colors.textPrimary} />,
          onPress: () => openEditRuleModal(rule),
        },
        {
          key: 'toggle',
          label: rule.is_active ? 'Pause Rule' : 'Activate Rule',
          icon: <CheckCircleIcon size={18} color={rule.is_active ? colors.gold : colors.success} />,
          onPress: () => handleToggleRuleActive(rule),
        }
      );
    }

    if (canDeleteRule) {
      opts.push({
        key: 'delete',
        label: 'Delete Rule',
        destructive: true,
        onPress: () => handleDeleteRule(rule),
      });
    }

    return opts;
  }, [
    ruleActionTarget,
    canCreateEditRule,
    canDeleteRule,
    openEditRuleModal,
    handleToggleRuleActive,
    handleDeleteRule,
  ]);

  // ===== Render Helpers =====
  const renderStaffCard = useCallback(
    ({ item }: { item: StaffItem }) => {
      const dialable = isDialablePhone(item.mobile);
      const isRoot = isRootAdminStaff(item);
      const isToggling = togglingId === item.employee_id;

      return (
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => setStaffActionTarget(item)}
          style={styles.card}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleWrap}>
              <View style={styles.cardNameRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                {isRoot ? (
                  <View style={styles.rootPill}>
                    <Text style={styles.rootPillText}>ROOT</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {item.employee_id}
                {item.username ? ` • @${item.username}` : ''}
              </Text>
            </View>

            <StatusBadge
              label={isToggling ? 'Updating' : item.is_active ? 'Active' : 'Inactive'}
              tone={item.is_active ? 'success' : 'neutral'}
              size="sm"
            />
          </View>

          <View style={styles.tagRow}>
            <View style={styles.roleTag}>
              <ShieldCheckIcon size={12} color="#1D4ED8" />
              <Text style={styles.roleTagText} numberOfLines={1}>
                {item.role_name || item.role_code || 'Staff'}
              </Text>
            </View>
            {item.department_name ? (
              <View style={styles.deptTag}>
                <Text style={styles.deptTagText} numberOfLines={1}>
                  {item.department_name}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.contactRow}>
            <Text style={styles.contactText} numberOfLines={1}>
              {item.mobile || 'No mobile'}
              {item.email ? `  •  ${item.email}` : ''}
              {item.created_at ? `  •  Added ${formatRelativeDate(item.created_at)}` : ''}
            </Text>
          </View>

          <View style={styles.cardActionsRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openTel(item.mobile)}
              style={[styles.quickBtn, !dialable && styles.quickBtnDisabled]}
            >
              <PhoneIcon size={14} color={dialable ? colors.primary : colors.textMuted} />
              <Text style={[styles.quickBtnText, !dialable && styles.quickBtnTextDisabled]}>
                Call
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={!dialable}
              onPress={() => openWhatsApp(item.mobile, item.name)}
              style={[styles.quickBtn, styles.waBtn, !dialable && styles.quickBtnDisabled]}
            >
              <MessageSquareIcon
                size={14}
                color={dialable ? colors.success : colors.textMuted}
              />
              <Text
                style={[
                  styles.quickBtnText,
                  styles.waBtnText,
                  !dialable && styles.quickBtnTextDisabled,
                ]}
              >
                WhatsApp
              </Text>
            </TouchableOpacity>

            {canManageStaff ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setStaffActionTarget(item)}
                style={styles.manageBtn}
              >
                <Text style={styles.manageBtnText}>Manage</Text>
                <ChevronRightIcon size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </TouchableOpacity>
      );
    },
    [togglingId, openTel, openWhatsApp, canManageStaff]
  );

  const renderRoleCard = useCallback(
    ({ item }: { item: RoleItem }) => {
      const isSys = isSystemRoleCode(item.code);
      const isToggling = togglingId === item.code;
      const permCount = countTotalPerms(item.permissions || {});

      return (
        <TouchableOpacity
          activeOpacity={0.86}
          onPress={() => setRoleActionTarget(item)}
          style={styles.card}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleWrap}>
              <View style={styles.cardNameRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                {isSys ? (
                  <View style={styles.rootPill}>
                    <Text style={styles.rootPillText}>SYSTEM</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.monoCode}>{item.code}</Text>
            </View>

            <StatusBadge
              label={isToggling ? 'Updating' : item.is_active ? 'Active' : 'Inactive'}
              tone={item.is_active ? 'success' : 'neutral'}
              size="sm"
            />
          </View>

          <View style={styles.tagRow}>
            <View style={styles.deptTag}>
              <Text style={styles.deptTagText}>
                {item.department_name || item.department_code || 'General'}
              </Text>
            </View>
            <View style={styles.deptTag}>
              <Text style={styles.deptTagText}>
                {item.employee_count} Staff Member{item.employee_count === 1 ? '' : 's'}
              </Text>
            </View>
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>{permCount} Permissions</Text>
            </View>
          </View>

          <View style={styles.cardActionsRow}>
            {canPermissionsTab ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => {
                  handleSelectRoleForMatrix(item.code);
                  setActiveTab('permissions');
                }}
                style={styles.quickBtn}
              >
                <ShieldCheckIcon size={14} color={colors.primary} />
                <Text style={styles.quickBtnText}>Permissions</Text>
              </TouchableOpacity>
            ) : null}

            {canManageStaff && !isSys ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => setRoleActionTarget(item)}
                style={styles.manageBtn}
              >
                <Text style={styles.manageBtnText}>Edit / Status</Text>
                <ChevronRightIcon size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </TouchableOpacity>
      );
    },
    [togglingId, canPermissionsTab, canManageStaff, handleSelectRoleForMatrix]
  );

  const renderRuleCard = useCallback(
    ({ item }: { item: RuleItem }) => {
      const isToggling = togglingId === item.id;
      const locText =
        !item.city && !item.locality
          ? 'Any Location'
          : [item.city, item.locality].filter(Boolean).join(' • ');
      const budgetText =
        item.budget_min == null && item.budget_max == null
          ? 'Any Budget'
          : `${item.budget_min != null ? formatBudgetINR(item.budget_min) : '₹0'} – ${
              item.budget_max != null ? formatBudgetINR(item.budget_max) : 'No Max'
            }`;
      const catText = item.property_category
        ? item.property_category.split(',').join(', ')
        : 'Any Category';
      const leadTypeText = item.lead_type
        ? item.lead_type
            .split(',')
            .map((t) => (t.trim() === 'BUY' ? 'BUYER' : t.trim()))
            .join(', ')
        : 'Any Lead Type';

      return (
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => {
            if (canCreateEditRule || canDeleteRule) {
              setRuleActionTarget(item);
            }
          }}
          style={[styles.card, !item.is_active && styles.cardInactive]}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.cardTitleWrap}>
              <View style={styles.cardNameRow}>
                <View style={styles.priorityBadge}>
                  <Text style={styles.priorityText}>P-{item.priority}</Text>
                </View>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.name}
                </Text>
              </View>
            </View>

            {canCreateEditRule ? (
              <Switch
                value={item.is_active}
                disabled={isToggling}
                onValueChange={() => handleToggleRuleActive(item)}
                trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
                thumbColor={item.is_active ? colors.primary : '#F8FAFC'}
              />
            ) : (
              <StatusBadge
                label={item.is_active ? 'Active' : 'Paused'}
                tone={item.is_active ? 'success' : 'neutral'}
                size="sm"
              />
            )}
          </View>

          <View style={styles.tagRow}>
            <View style={styles.deptTag}>
              <Text style={styles.deptTagText}>
                {catText} · {leadTypeText}
              </Text>
            </View>
            <View style={styles.deptTag}>
              <MapPinIcon size={11} color={colors.primary} />
              <Text style={styles.deptTagText}>{locText}</Text>
            </View>
            <View style={styles.budgetTag}>
              <Text style={styles.budgetTagText}>{budgetText}</Text>
            </View>
          </View>

          <View style={styles.ruleTargetRow}>
            <View style={styles.ruleTargetInfo}>
              <Text style={styles.ruleTargetLabel}>
                {item.target_type === 'CP'
                  ? 'Channel Partner'
                  : item.target_type === 'TEAM'
                    ? 'Team Round-Robin'
                    : item.target_type === 'ROLE_ROUND_ROBIN'
                      ? 'Role Round-Robin'
                      : 'Employee'}
                :{' '}
                <Text style={styles.ruleTargetValue}>{item.target_label}</Text>
              </Text>
              {item.fallback_employee_name ? (
                <Text style={styles.ruleFallbackText}>
                  Fallback: {item.fallback_employee_name}
                </Text>
              ) : null}
            </View>

            {canCreateEditRule || canDeleteRule ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setRuleActionTarget(item)}
                style={styles.manageBtn}
              >
                <Text style={styles.manageBtnText}>Actions</Text>
                <ChevronRightIcon size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </TouchableOpacity>
      );
    },
    [togglingId, canCreateEditRule, canDeleteRule, handleToggleRuleActive]
  );

  // ===== Restricted Access State =====
  if (!hasStaffAccess) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={colors.primaryDark} />
        <ScreenHeader
          title="Staff & Access Control"
          subtitle="Roster, roles & routing"
          showBack
          onBack={() => navigation.goBack()}
          variant="brand"
        />
        <EmptyState
          title="Access Restricted"
          description="Your role does not have permission to view Staff Directory, Roles, or Lead Assignment Rules."
          icon={<AlertCircleIcon size={28} color={colors.primary} />}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primaryDark} />

      <ScreenHeader
        title="Staff & Access Control"
        subtitle={`${staffStats.active} active staff • ${rolesList.length} roles`}
        showBack
        onBack={() => navigation.goBack()}
        variant="brand"
        rightAction={headerRightAction}
      />

      {/* Primary 4-Tab Bar */}
      <View style={styles.tabBarWrap}>
        <FilterChipBar
          items={tabChips}
          selectedKey={activeTab}
          onSelect={(key) => setActiveTab(key)}
        />
      </View>

      {/* Status / Error Banners */}
      {statusBanner ? (
        <View style={styles.successBanner}>
          <CheckCircleIcon size={16} color={colors.success} />
          <Text style={styles.successBannerText} numberOfLines={2}>
            {statusBanner}
          </Text>
          <TouchableOpacity onPress={() => setStatusBanner(null)} hitSlop={8}>
            <Text style={styles.bannerDismiss}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <AlertCircleIcon size={16} color={colors.primary} />
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity onPress={() => fetchAll(true)} hitSlop={8}>
            <RotateCcwIcon size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading staff & RBAC configuration...</Text>
        </View>
      ) : activeTab === 'roster' ? (
        <FlatList
          data={filteredStaff}
          keyExtractor={(item) => item.employee_id || String(item.id)}
          renderItem={renderStaffCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAll(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderBlock}>
              <View style={styles.statsRow}>
                <StatCard
                  label="Total Staff"
                  value={staffStats.total}
                  accentColor={colors.primary}
                  style={styles.statCardItem}
                />
                <StatCard
                  label="Active"
                  value={staffStats.active}
                  accentColor={colors.success}
                  style={styles.statCardItem}
                />
                <StatCard
                  label="Inactive"
                  value={staffStats.inactive}
                  accentColor={colors.textMuted}
                  style={styles.statCardItem}
                />
              </View>

              <SearchBar
                value={staffSearch}
                onChangeText={setStaffSearch}
                placeholder="Search name, ID, mobile, role..."
                style={styles.searchBox}
              />

              <FilterChipBar
                items={statusChips}
                selectedKey={staffStatusFilter}
                onSelect={setStaffStatusFilter}
                contentContainerStyle={styles.subChipContainer}
              />

              {deptOptions.length > 0 ? (
                <FilterChipBar
                  items={[
                    { key: 'ALL', label: 'All Depts' },
                    ...deptOptions.map((d) => ({ key: d.code, label: d.name })),
                  ]}
                  selectedKey={staffDeptFilter}
                  onSelect={setStaffDeptFilter}
                  contentContainerStyle={styles.subChipContainer}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No Staff Found"
              description="Try clearing your search or status filter."
              actionLabel={canManageStaff ? 'Add Staff Member' : undefined}
              onAction={canManageStaff ? openAddStaffModal : undefined}
            />
          }
        />
      ) : activeTab === 'roles' ? (
        <FlatList
          data={filteredRoles}
          keyExtractor={(item) => item.code || String(item.id)}
          renderItem={renderRoleCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAll(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderBlock}>
              <SearchBar
                value={roleSearch}
                onChangeText={setRoleSearch}
                placeholder="Search roles by name, code, department..."
                style={styles.searchBox}
              />
              <FilterChipBar
                items={statusChips}
                selectedKey={roleStatusFilter}
                onSelect={setRoleStatusFilter}
                contentContainerStyle={styles.subChipContainer}
              />
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No Roles Found"
              description="No configured roles matched your search."
              actionLabel={canManageStaff ? 'Create Dynamic Role' : undefined}
              onAction={canManageStaff ? openAddRoleModal : undefined}
            />
          }
        />
      ) : activeTab === 'permissions' ? (
        <View style={styles.matrixContainer}>
          <ScrollView
            contentContainerStyle={[
              styles.matrixScrollContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 84 },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => fetchAll(true)}
                colors={[colors.primary]}
                tintColor={colors.primary}
              />
            }
          >
            {!canSavePermissions ? (
              <View style={styles.readOnlyNote}>
                <LockIcon size={15} color="#B45309" />
                <Text style={styles.readOnlyNoteText}>
                  Read-only view: only Super Administrators can modify and save role permissions.
                </Text>
              </View>
            ) : null}

            <View style={styles.sectionLabelRow}>
              <Text style={styles.sectionLabel}>Select Role</Text>
              <TouchableOpacity onPress={handleToggleExpandAll} hitSlop={8}>
                <Text style={styles.expandAllLink}>
                  {allModulesExpanded ? 'Collapse All' : 'Expand All'}
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rolePickerRow}
            >
              {rolesList.map((r) => {
                const active = r.code === selectedRoleCode;
                return (
                  <TouchableOpacity
                    key={r.code}
                    activeOpacity={0.82}
                    onPress={() => handleSelectRoleForMatrix(r.code)}
                    style={[
                      styles.rolePickerChip,
                      active && styles.rolePickerChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.rolePickerName,
                        active && styles.rolePickerNameActive,
                      ]}
                      numberOfLines={1}
                    >
                      {r.name}
                    </Text>
                    <Text
                      style={[
                        styles.rolePickerCode,
                        active && styles.rolePickerCodeActive,
                      ]}
                      numberOfLines={1}
                    >
                      {r.code} {!r.is_active ? '• Inactive' : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.matrixMetaRow}>
              <Text style={styles.matrixRoleTitle}>
                Role: <Text style={styles.matrixRoleCode}>{selectedRoleCode || '—'}</Text>
              </Text>
              <Text style={styles.matrixPermTotal}>
                {countTotalPerms(rolePermissions)} active permissions
              </Text>
            </View>

            {Object.entries(MODULE_PERMISSION_SCHEMA).map(([modKey, modConfig]) => {
              const currentPerms = rolePermissions[modKey] || [];
              const allKeys = modConfig.perms.map((p) => p.key);
              const effectiveKeys = allKeys.includes('view_all')
                ? allKeys.filter((k) => k !== 'view_assigned')
                : allKeys;
              const enabledCount = allKeys.filter((k) => currentPerms.includes(k)).length;
              const allSelected =
                effectiveKeys.length > 0 &&
                effectiveKeys.every((k) => currentPerms.includes(k));
              const isExpanded = !!expandedModules[modKey];

              return (
                <View key={modKey} style={styles.accordionCard}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => toggleModuleAccordion(modKey)}
                    style={styles.accordionHeader}
                  >
                    <View style={styles.accordionTitleWrap}>
                      <Text style={styles.accordionTitle} numberOfLines={2}>
                        {modConfig.label}
                      </Text>
                      <Text style={styles.accordionCount}>
                        {enabledCount} / {allKeys.length} enabled
                      </Text>
                    </View>

                    <View style={styles.accordionRight}>
                      <View
                        style={[
                          styles.countBadge,
                          enabledCount > 0 && styles.countBadgeActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.countBadgeText,
                            enabledCount > 0 && styles.countBadgeTextActive,
                          ]}
                        >
                          {enabledCount}
                        </Text>
                      </View>
                      {isExpanded ? (
                        <ChevronDownIcon size={18} color={colors.textSecondary} />
                      ) : (
                        <ChevronRightIcon size={18} color={colors.textSecondary} />
                      )}
                    </View>
                  </TouchableOpacity>

                  {isExpanded ? (
                    <View style={styles.accordionBody}>
                      {canSavePermissions ? (
                        <View style={styles.moduleSelectAllRow}>
                          <Text style={styles.moduleHint}>
                            Toggle granular access for this module
                          </Text>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => handleToggleModuleAll(modKey, allKeys)}
                            style={styles.selectAllBtn}
                          >
                            <Text style={styles.selectAllBtnText}>
                              {allSelected ? 'Clear All' : 'Select All'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}

                      {modConfig.perms.map((perm) => {
                        const checked = currentPerms.includes(perm.key);
                        return (
                          <View key={perm.key} style={styles.permRow}>
                            <Text
                              style={[
                                styles.permLabel,
                                checked && styles.permLabelActive,
                              ]}
                            >
                              {perm.label}
                            </Text>
                            <Switch
                              value={checked}
                              disabled={!canSavePermissions}
                              onValueChange={() =>
                                handleTogglePermission(modKey, perm.key)
                              }
                              trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
                              thumbColor={checked ? colors.primary : '#F8FAFC'}
                            />
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>

          {canSavePermissions ? (
            <View
              style={[
                styles.stickySaveBar,
                { paddingBottom: Math.max(insets.bottom, 12) },
              ]}
            >
              <View style={styles.stickySaveInfo}>
                <Text style={styles.stickySaveTitle}>
                  {selectedRoleCode || 'No Role Selected'}
                </Text>
                <Text style={styles.stickySaveSub}>
                  {permsDirty ? 'Unsaved permission changes' : 'Permissions synced'}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={savingPerms || !selectedRoleCode}
                onPress={handleSavePermissions}
                style={[
                  styles.stickySaveBtn,
                  (savingPerms || !selectedRoleCode) && styles.btnDisabled,
                ]}
              >
                {savingPerms ? (
                  <ActivityIndicator size="small" color={colors.textWhite} />
                ) : (
                  <Text style={styles.stickySaveBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={filteredRules}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderRuleCard}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAll(true)}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderBlock}>
              <SearchBar
                value={ruleSearch}
                onChangeText={setRuleSearch}
                placeholder="Search rule, city, locality, assignee..."
                style={styles.searchBox}
              />
              <FilterChipBar
                items={ruleTargetChips}
                selectedKey={ruleTargetFilter}
                onSelect={setRuleTargetFilter}
                contentContainerStyle={styles.subChipContainer}
              />
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No Assignment Rules"
              description="No lead routing rules match the current filter."
              actionLabel={canCreateEditRule ? 'Create Lead Rule' : undefined}
              onAction={canCreateEditRule ? openCreateRuleModal : undefined}
            />
          }
        />
      )}

      {/* Action Sheets */}
      <ActionSheetModal
        visible={!!staffActionTarget}
        onClose={() => setStaffActionTarget(null)}
        title={staffActionTarget?.name || 'Staff Member'}
        subtitle={
          staffActionTarget
            ? `${staffActionTarget.employee_id} • ${
                staffActionTarget.role_name || staffActionTarget.role_code || 'Staff'
              }`
            : undefined
        }
        options={staffSheetOptions}
      />

      <ActionSheetModal
        visible={!!roleActionTarget}
        onClose={() => setRoleActionTarget(null)}
        title={roleActionTarget?.name || 'Role'}
        subtitle={
          roleActionTarget
            ? `${roleActionTarget.code} • ${roleActionTarget.employee_count} staff`
            : undefined
        }
        options={roleSheetOptions}
      />

      <ActionSheetModal
        visible={!!ruleActionTarget}
        onClose={() => setRuleActionTarget(null)}
        title={ruleActionTarget?.name || 'Assignment Rule'}
        subtitle={
          ruleActionTarget
            ? `Priority P-${ruleActionTarget.priority} • ${ruleActionTarget.target_label}`
            : undefined
        }
        options={ruleSheetOptions}
      />

      {/* Modal: Add / Edit Staff */}
      <ActionSheetModal
        visible={modalKind === 'add_staff' || modalKind === 'edit_staff'}
        onClose={() => setModalKind(null)}
        title={modalKind === 'add_staff' ? 'Add Staff Member' : 'Edit Staff Member'}
        subtitle={
          editingStaff
            ? `${editingStaff.employee_id} • ${editingStaff.username || ''}`
            : 'Create an employee login account'
        }
      >
        <View style={styles.formWrap}>
          <Text style={styles.inputLabel}>Full Name *</Text>
          <TextInput
            value={staffName}
            onChangeText={setStaffName}
            placeholder="e.g. Ramesh Chandra"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          {modalKind === 'add_staff' ? (
            <>
              <Text style={styles.inputLabel}>Login Username *</Text>
              <TextInput
                value={staffUsername}
                onChangeText={setStaffUsername}
                autoCapitalize="none"
                placeholder="e.g. ramesh"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.inputLabel}>Password * (min 6 chars)</Text>
              <TextInput
                value={staffPassword}
                onChangeText={setStaffPassword}
                secureTextEntry
                placeholder="Enter password"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          ) : null}

          <Text style={styles.inputLabel}>10-Digit Mobile *</Text>
          <TextInput
            value={staffMobile}
            onChangeText={setStaffMobile}
            keyboardType="phone-pad"
            placeholder="e.g. 9829012345"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.inputLabel}>Email (Optional)</Text>
          <TextInput
            value={staffEmail}
            onChangeText={setStaffEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="e.g. ramesh@propira.com"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.inputLabel}>Department *</Text>
          <View style={styles.chipWrap}>
            {deptOptions.map((d) => {
              const selected = staffDeptCode === d.code;
              return (
                <TouchableOpacity
                  key={d.code}
                  activeOpacity={0.8}
                  onPress={() => setStaffDeptCode(d.code)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {d.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.inputLabel}>Assigned Role *</Text>
          <View style={styles.chipWrap}>
            {rolesList.map((r) => {
              const selected = staffRoleCode === r.code;
              const disabled = modalKind === 'add_staff' && !r.is_active;
              return (
                <TouchableOpacity
                  key={r.code}
                  activeOpacity={0.8}
                  disabled={disabled}
                  onPress={() => setStaffRoleCode(r.code)}
                  style={[
                    styles.selectChip,
                    selected && styles.selectChipActive,
                    disabled && styles.selectChipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {r.name}
                    {!r.is_active ? ' (Inactive)' : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {modalKind === 'edit_staff' ? (
            <>
              <View style={styles.switchFieldRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchFieldLabel}>Account Active</Text>
                  <Text style={styles.switchFieldSub}>
                    {editingStaff && isRootAdminStaff(editingStaff)
                      ? 'Root admin cannot be deactivated'
                      : 'Allow staff login & module access'}
                  </Text>
                </View>
                <Switch
                  value={staffIsActive}
                  disabled={editingStaff ? isRootAdminStaff(editingStaff) : false}
                  onValueChange={setStaffIsActive}
                  trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
                  thumbColor={staffIsActive ? colors.primary : '#F8FAFC'}
                />
              </View>

              {!staffIsActive && editingStaff?.is_active ? (
                <>
                  <Text style={styles.inputLabel}>
                    Reassign Open Leads To (if any)
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalSelectRow}
                  >
                    <TouchableOpacity
                      onPress={() => setStaffReassignTo('')}
                      style={[
                        styles.selectChip,
                        !staffReassignTo && styles.selectChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          !staffReassignTo && styles.selectChipTextActive,
                        ]}
                      >
                        None
                      </Text>
                    </TouchableOpacity>
                    {staffList
                      .filter(
                        (s) =>
                          s.is_active &&
                          s.employee_id !== editingStaff?.employee_id
                      )
                      .map((s) => {
                        const selected = staffReassignTo === s.employee_id;
                        return (
                          <TouchableOpacity
                            key={s.employee_id}
                            onPress={() => setStaffReassignTo(s.employee_id)}
                            style={[
                              styles.selectChip,
                              selected && styles.selectChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.selectChipText,
                                selected && styles.selectChipTextActive,
                              ]}
                            >
                              {s.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                  </ScrollView>
                </>
              ) : null}
            </>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSaveStaff}
            style={[styles.primarySubmitBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.primarySubmitText}>
                {modalKind === 'add_staff' ? 'Create Staff Member' : 'Update Staff Member'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Modal: Reset Password */}
      <ActionSheetModal
        visible={modalKind === 'reset_password'}
        onClose={() => setModalKind(null)}
        title="Reset Staff Password"
        subtitle={
          resetTarget
            ? `${resetTarget.name} (${resetTarget.employee_id})`
            : undefined
        }
      >
        <View style={styles.formWrap}>
          <Text style={styles.inputLabel}>New Password * (min 6 chars)</Text>
          <TextInput
            value={newPasswordInput}
            onChangeText={setNewPasswordInput}
            secureTextEntry
            placeholder="Enter new password"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleResetPasswordSubmit}
            style={[styles.primarySubmitBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.primarySubmitText}>Reset Password</Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Modal: Add / Edit Role */}
      <ActionSheetModal
        visible={modalKind === 'add_role' || modalKind === 'edit_role'}
        onClose={() => setModalKind(null)}
        title={modalKind === 'add_role' ? 'Create Dynamic Role' : 'Edit Dynamic Role'}
        subtitle={editingRole ? `Code: ${editingRole.code}` : 'Map staff to RBAC policies'}
      >
        <View style={styles.formWrap}>
          <Text style={styles.inputLabel}>Role Display Name *</Text>
          <TextInput
            value={roleNameInput}
            onChangeText={setRoleNameInput}
            placeholder="e.g. Senior Verification Officer"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          {modalKind === 'add_role' ? (
            <>
              <Text style={styles.inputLabel}>
                Unique Role Code (Optional - auto-generated)
              </Text>
              <TextInput
                value={roleCodeInput}
                onChangeText={(t) => setRoleCodeInput(t.toUpperCase())}
                autoCapitalize="characters"
                placeholder="e.g. SR_VERIFICATION_OFFICER"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          ) : null}

          <Text style={styles.inputLabel}>Department *</Text>
          <View style={styles.chipWrap}>
            {deptOptions.map((d) => {
              const selected = roleDeptCode === d.code;
              return (
                <TouchableOpacity
                  key={d.code}
                  activeOpacity={0.8}
                  onPress={() => setRoleDeptCode(d.code)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {d.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {modalKind === 'edit_role' ? (
            <View style={styles.switchFieldRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchFieldLabel}>Role Active</Text>
                <Text style={styles.switchFieldSub}>
                  Allow assigning this role to staff members
                </Text>
              </View>
              <Switch
                value={roleIsActive}
                disabled={editingRole ? isSystemRoleCode(editingRole.code) : false}
                onValueChange={setRoleIsActive}
                trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
                thumbColor={roleIsActive ? colors.primary : '#F8FAFC'}
              />
            </View>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSaveRole}
            style={[styles.primarySubmitBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.primarySubmitText}>
                {modalKind === 'add_role' ? 'Create Role' : 'Update Role'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>

      {/* Modal: Create / Edit Assignment Rule */}
      <ActionSheetModal
        visible={modalKind === 'rule_form'}
        onClose={() => setModalKind(null)}
        title={editingRuleId ? `Edit Rule #${editingRuleId}` : 'Create Lead Assign Rule'}
        subtitle="Route matching leads to Employee, CP, Team, or Role"
      >
        <View style={styles.formWrap}>
          <View style={styles.twoColRow}>
            <View style={{ flex: 2 }}>
              <Text style={styles.inputLabel}>Rule Name *</Text>
              <TextInput
                value={ruleName}
                onChangeText={setRuleName}
                placeholder="e.g. Alwar Residential 25L+"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Priority (1=Top)</Text>
              <TextInput
                value={rulePriority}
                onChangeText={setRulePriority}
                keyboardType="number-pad"
                placeholder="10"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.inputLabel}>Property Category (empty = Any)</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              onPress={() => setRuleCategories([])}
              style={[
                styles.selectChip,
                ruleCategories.length === 0 && styles.selectChipActive,
              ]}
            >
              <Text
                style={[
                  styles.selectChipText,
                  ruleCategories.length === 0 && styles.selectChipTextActive,
                ]}
              >
                Any Category
              </Text>
            </TouchableOpacity>
            {PROPERTY_CATEGORIES.map((c) => {
              const selected = ruleCategories.includes(c.value);
              return (
                <TouchableOpacity
                  key={c.value}
                  onPress={() =>
                    setRuleCategories((prev) =>
                      selected
                        ? prev.filter((x) => x !== c.value)
                        : [...prev, c.value]
                    )
                  }
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.inputLabel}>Lead Type (empty = Any)</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              onPress={() => setRuleLeadTypes([])}
              style={[
                styles.selectChip,
                ruleLeadTypes.length === 0 && styles.selectChipActive,
              ]}
            >
              <Text
                style={[
                  styles.selectChipText,
                  ruleLeadTypes.length === 0 && styles.selectChipTextActive,
                ]}
              >
                Any Type
              </Text>
            </TouchableOpacity>
            {LEAD_TYPE_OPTIONS.map((lt) => {
              const selected = ruleLeadTypes.includes(lt.value);
              return (
                <TouchableOpacity
                  key={lt.value}
                  onPress={() =>
                    setRuleLeadTypes((prev) =>
                      selected
                        ? prev.filter((x) => x !== lt.value)
                        : [...prev, lt.value]
                    )
                  }
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {lt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.switchFieldRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchFieldLabel}>Any Location</Text>
              <Text style={styles.switchFieldSub}>
                Turn off to match specific cities or localities
              </Text>
            </View>
            <Switch
              value={ruleAnyLocation}
              onValueChange={setRuleAnyLocation}
              trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
              thumbColor={ruleAnyLocation ? colors.primary : '#F8FAFC'}
            />
          </View>

          {!ruleAnyLocation ? (
            <View style={styles.twoColRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>City</Text>
                <TextInput
                  value={ruleCity}
                  onChangeText={setRuleCity}
                  placeholder="Alwar, Bhiwadi"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Locality</Text>
                <TextInput
                  value={ruleLocality}
                  onChangeText={setRuleLocality}
                  placeholder="Tijara Road, MIA"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.switchFieldRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchFieldLabel}>Any Budget</Text>
              <Text style={styles.switchFieldSub}>
                Turn off to restrict min/max budget range
              </Text>
            </View>
            <Switch
              value={ruleAnyBudget}
              onValueChange={setRuleAnyBudget}
              trackColor={{ false: '#CBD5E1', true: '#FECACA' }}
              thumbColor={ruleAnyBudget ? colors.primary : '#F8FAFC'}
            />
          </View>

          {!ruleAnyBudget ? (
            <View style={styles.budgetInputsBlock}>
              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Min Budget</Text>
                  <TextInput
                    value={budgetMinVal}
                    onChangeText={setBudgetMinVal}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 25"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                  <View style={styles.unitRow}>
                    {(['Lakh', 'Crore', 'Thousand'] as BudgetUnit[]).map((u) => (
                      <TouchableOpacity
                        key={u}
                        onPress={() => setBudgetMinUnit(u)}
                        style={[
                          styles.unitChip,
                          budgetMinUnit === u && styles.unitChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.unitChipText,
                            budgetMinUnit === u && styles.unitChipTextActive,
                          ]}
                        >
                          {u === 'Thousand' ? 'K' : u}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Max Budget</Text>
                  <TextInput
                    value={budgetMaxVal}
                    onChangeText={setBudgetMaxVal}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 2"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                  <View style={styles.unitRow}>
                    {(['Lakh', 'Crore', 'Thousand'] as BudgetUnit[]).map((u) => (
                      <TouchableOpacity
                        key={u}
                        onPress={() => setBudgetMaxUnit(u)}
                        style={[
                          styles.unitChip,
                          budgetMaxUnit === u && styles.unitChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.unitChipText,
                            budgetMaxUnit === u && styles.unitChipTextActive,
                          ]}
                        >
                          {u === 'Thousand' ? 'K' : u}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </View>
          ) : null}

          <Text style={styles.inputLabel}>Assign Lead To *</Text>
          <View style={styles.chipWrap}>
            {(
              [
                { key: 'EMPLOYEE', label: 'Employee' },
                { key: 'CP', label: 'Channel Partner' },
                { key: 'TEAM', label: 'Team' },
                { key: 'ROLE_ROUND_ROBIN', label: 'Role Round-Robin' },
              ] as Array<{ key: TargetType; label: string }>
            ).map((opt) => {
              const selected = ruleTargetType === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setRuleTargetType(opt.key)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {ruleTargetType === 'EMPLOYEE' ? (
            <>
              <Text style={styles.inputLabel}>Select Employee *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalSelectRow}
              >
                {staffList.map((s) => {
                  const selected = ruleTargetEmp === s.employee_id;
                  return (
                    <TouchableOpacity
                      key={s.employee_id}
                      onPress={() => setRuleTargetEmp(s.employee_id)}
                      style={[styles.selectChip, selected && styles.selectChipActive]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          selected && styles.selectChipTextActive,
                        ]}
                      >
                        {s.name} ({s.employee_id})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          {ruleTargetType === 'CP' ? (
            <>
              <Text style={styles.inputLabel}>Select Channel Partner *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalSelectRow}
              >
                {channelPartners.map((cp) => {
                  const selected = ruleTargetCp === String(cp.id);
                  return (
                    <TouchableOpacity
                      key={cp.id}
                      onPress={() => setRuleTargetCp(String(cp.id))}
                      style={[styles.selectChip, selected && styles.selectChipActive]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          selected && styles.selectChipTextActive,
                        ]}
                      >
                        {cp.full_name} ({cp.partner_code})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          {ruleTargetType === 'TEAM' ? (
            <>
              <Text style={styles.inputLabel}>Select Team *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalSelectRow}
              >
                {teams.map((t) => {
                  const selected = ruleTargetTeam === String(t.id);
                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => setRuleTargetTeam(String(t.id))}
                      style={[styles.selectChip, selected && styles.selectChipActive]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          selected && styles.selectChipTextActive,
                        ]}
                      >
                        {t.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          {ruleTargetType === 'ROLE_ROUND_ROBIN' ? (
            <>
              <Text style={styles.inputLabel}>Select Role *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalSelectRow}
              >
                {rolesList.map((r) => {
                  const selected = ruleTargetRole === r.code;
                  return (
                    <TouchableOpacity
                      key={r.code}
                      onPress={() => setRuleTargetRole(r.code)}
                      style={[styles.selectChip, selected && styles.selectChipActive]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          selected && styles.selectChipTextActive,
                        ]}
                      >
                        {r.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          <Text style={styles.inputLabel}>Fallback Employee (Optional)</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalSelectRow}
          >
            <TouchableOpacity
              onPress={() => setRuleFallbackEmp('')}
              style={[styles.selectChip, !ruleFallbackEmp && styles.selectChipActive]}
            >
              <Text
                style={[
                  styles.selectChipText,
                  !ruleFallbackEmp && styles.selectChipTextActive,
                ]}
              >
                Auto Fallback
              </Text>
            </TouchableOpacity>
            {staffList.map((s) => {
              const selected = ruleFallbackEmp === s.employee_id;
              return (
                <TouchableOpacity
                  key={s.employee_id}
                  onPress={() => setRuleFallbackEmp(s.employee_id)}
                  style={[styles.selectChip, selected && styles.selectChipActive]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      selected && styles.selectChipTextActive,
                    ]}
                  >
                    {s.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.inputLabel}>Notes (Optional)</Text>
          <TextInput
            value={ruleNotes}
            onChangeText={setRuleNotes}
            placeholder="Internal routing note..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSaveRule}
            style={[styles.primarySubmitBtn, submitting && styles.btnDisabled]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.textWhite} />
            ) : (
              <Text style={styles.primarySubmitText}>
                {editingRuleId ? 'Update Assignment Rule' : 'Save Assignment Rule'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ActionSheetModal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  headerActionBtnMuted: {
    opacity: 0.72,
  },
  headerActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textWhite,
  },
  tabBarWrap: {
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  successBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
  },
  bannerDismiss: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B91C1C',
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  listHeaderBlock: {
    gap: 8,
    marginBottom: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCardItem: {
    flex: 1,
  },
  searchBox: {
    marginTop: 2,
  },
  subChipContainer: {
    paddingHorizontal: 0,
    paddingVertical: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
    ...shadows.card,
  },
  cardInactive: {
    opacity: 0.72,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  cardMeta: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  monoCode: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
    fontFamily: 'monospace',
  },
  rootPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  rootPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  roleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  deptTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deptTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  budgetTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  budgetTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  contactRow: {
    paddingTop: 2,
  },
  contactText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  quickBtnDisabled: {
    backgroundColor: colors.borderLight,
    borderColor: colors.border,
  },
  quickBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  quickBtnTextDisabled: {
    color: colors.textMuted,
  },
  waBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  waBtnText: {
    color: colors.success,
  },
  manageBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  manageBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  priorityBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textWhite,
  },
  ruleTargetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  ruleTargetInfo: {
    flex: 1,
    gap: 2,
  },
  ruleTargetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  ruleTargetValue: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  ruleFallbackText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  // Permissions Matrix
  matrixContainer: {
    flex: 1,
  },
  matrixScrollContent: {
    padding: 16,
    gap: 12,
  },
  readOnlyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  readOnlyNoteText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#B45309',
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  expandAllLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  rolePickerRow: {
    gap: 8,
    paddingVertical: 4,
  },
  rolePickerChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 130,
    gap: 2,
  },
  rolePickerChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  rolePickerName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  rolePickerNameActive: {
    color: colors.textWhite,
  },
  rolePickerCode: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  rolePickerCodeActive: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  matrixMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  matrixRoleTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  matrixRoleCode: {
    fontWeight: '800',
    color: colors.textPrimary,
  },
  matrixPermTotal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  accordionCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    gap: 10,
  },
  accordionTitleWrap: {
    flex: 1,
    gap: 2,
  },
  accordionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  accordionCount: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  accordionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countBadge: {
    minWidth: 26,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    backgroundColor: colors.borderLight,
    alignItems: 'center',
  },
  countBadgeActive: {
    backgroundColor: '#FEF2F2',
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  countBadgeTextActive: {
    color: colors.primary,
  },
  accordionBody: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: '#FAFAFB',
  },
  moduleSelectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  moduleHint: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  selectAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectAllBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  permLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  permLabelActive: {
    fontWeight: '600',
    color: colors.textPrimary,
  },
  stickySaveBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadows.modal,
  },
  stickySaveInfo: {
    flex: 1,
  },
  stickySaveTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  stickySaveSub: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  stickySaveBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickySaveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textWhite,
  },
  // Modals / Forms
  formWrap: {
    gap: 10,
    paddingBottom: 10,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  horizontalSelectRow: {
    gap: 8,
    paddingVertical: 2,
  },
  selectChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectChipActive: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.primary,
  },
  selectChipDisabled: {
    opacity: 0.45,
  },
  selectChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  selectChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  switchFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 4,
  },
  switchFieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  switchFieldSub: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 1,
  },
  budgetInputsBlock: {
    gap: 8,
  },
  unitRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  unitChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  unitChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  unitChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  unitChipTextActive: {
    color: colors.textWhite,
  },
  primarySubmitBtn: {
    marginTop: 8,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primarySubmitText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textWhite,
  },
  btnDisabled: {
    opacity: 0.55,
  },
});

export default StaffScreen;
