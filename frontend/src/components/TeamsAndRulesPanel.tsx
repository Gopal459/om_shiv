import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  GitBranch,
  PlusCircle,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowRightLeft,
  Shield,
  Handshake,
  Edit3,
  Power,
  MapPin,
  IndianRupee,
  Building2,
  X,
} from 'lucide-react';

interface StaffOption {
  employee_id: string;
  name: string;
  role_code?: string;
  role_name?: string | null;
  is_on_leave?: boolean;
}

interface ChannelPartnerOption {
  id: number;
  partner_code: string;
  full_name: string;
  company_name?: string | null;
  city?: string;
  cp_type?: string;
  employee_id?: string | null;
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
  target_type: 'EMPLOYEE' | 'CP' | 'TEAM' | 'ROLE_ROUND_ROBIN';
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
}

interface DelegatedAccessItem {
  id: number;
  employee_id: string;
  employee_name: string;
  access_level: 'FULL' | 'PARTIAL';
  can_view: boolean;
  can_create_edit: boolean;
  can_transfer: boolean;
  can_delete: boolean;
  allowed_categories?: string[] | null;
  allowed_locations?: string[] | null;
  granted_by?: string | null;
  granted_by_name?: string | null;
  updated_at?: string | null;
}

interface MyRuleAccess {
  is_super_admin: boolean;
  access_level: string;
  can_view: boolean;
  can_create_edit: boolean;
  can_transfer: boolean;
  can_delete: boolean;
  can_delegate: boolean;
  allowed_categories?: string[] | null;
  allowed_locations?: string[] | null;
}

interface Props {
  mode: 'TEAMS' | 'RULES';
  staff: StaffOption[];
  roles: Array<{ code: string; name: string }>;
}

type BudgetUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
const BUDGET_MULT: Record<BudgetUnit, number> = {
  Crore: 10000000,
  Lakh: 100000,
  Thousand: 1000,
  Rupees: 1,
};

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

const formatBudgetINR = (val?: number | null): string => {
  if (val == null || Number.isNaN(val) || val <= 0) return '₹ 0';
  if (val >= 10_000_000) return `₹ ${Number((val / 10_000_000).toFixed(2))} Crore`;
  if (val >= 100_000) return `₹ ${Number((val / 100_000).toFixed(2))} Lakh`;
  if (val >= 1000 && val % 100 === 0) return `₹ ${Number((val / 1000).toFixed(2))}K`;
  return `₹ ${Math.round(val).toLocaleString('en-IN')}`;
};

const splitBudgetToInput = (rupees?: number | null): { val: string; unit: BudgetUnit } => {
  if (rupees == null || rupees <= 0) return { val: '', unit: 'Lakh' };
  if (rupees >= 10_000_000) return { val: String(Number((rupees / 10_000_000).toFixed(4))), unit: 'Crore' };
  if (rupees >= 100_000) return { val: String(Number((rupees / 100_000).toFixed(4))), unit: 'Lakh' };
  if (rupees >= 1000 && rupees % 100 === 0) return { val: String(Number((rupees / 1000).toFixed(2))), unit: 'Thousand' };
  return { val: String(Math.round(rupees)), unit: 'Rupees' };
};

export const TeamsAndRulesPanel: React.FC<Props> = ({ mode, staff, roles }) => {
  const [teams, setTeams] = useState<any[]>([]);
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [employees, setEmployees] = useState<StaffOption[]>(staff);
  const [channelPartners, setChannelPartners] = useState<ChannelPartnerOption[]>([]);
  const [delegatedAccessList, setDelegatedAccessList] = useState<DelegatedAccessItem[]>([]);
  const [myAccess, setMyAccess] = useState<MyRuleAccess>({
    is_super_admin: false,
    access_level: 'NONE',
    can_view: true,
    can_create_edit: true,
    can_transfer: true,
    can_delete: true,
    can_delegate: false,
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Rules sub-tab
  const [ruleSubTab, setRuleSubTab] = useState<'SETUP' | 'TRANSFER' | 'ACCESS'>('SETUP');

  // Team form
  const [teamName, setTeamName] = useState('');
  const [teamCity, setTeamCity] = useState('Alwar');
  const [leaderId, setLeaderId] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  // Rule Create / Edit form state
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [rulePriority, setRulePriority] = useState(10);
  const [ruleLeadTypes, setRuleLeadTypes] = useState<string[]>([]);
  const [ruleCategories, setRuleCategories] = useState<string[]>([]);
  const [anyLocation, setAnyLocation] = useState(true);
  const [ruleCity, setRuleCity] = useState('Alwar');
  const [ruleLocality, setRuleLocality] = useState('');
  const [anyBudget, setAnyBudget] = useState(true);
  const [budgetMinVal, setBudgetMinVal] = useState('');
  const [budgetMinUnit, setBudgetMinUnit] = useState<BudgetUnit>('Lakh');
  const [budgetMaxVal, setBudgetMaxVal] = useState('');
  const [budgetMaxUnit, setBudgetMaxUnit] = useState<BudgetUnit>('Crore');
  const [ruleTargetType, setRuleTargetType] = useState<'EMPLOYEE' | 'CP' | 'TEAM' | 'ROLE_ROUND_ROBIN'>('EMPLOYEE');
  const [ruleTargetEmp, setRuleTargetEmp] = useState('');
  const [ruleTargetCp, setRuleTargetCp] = useState('');
  const [ruleTargetTeam, setRuleTargetTeam] = useState('');
  const [ruleTargetRole, setRuleTargetRole] = useState('SALES_EXECUTIVE');
  const [ruleFallbackEmp, setRuleFallbackEmp] = useState('');
  const [ruleNotes, setRuleNotes] = useState('');

  // Filter state for rules directory
  const [filterTargetKind, setFilterTargetKind] = useState<'ALL' | 'EMPLOYEE' | 'CP' | 'OTHER'>('ALL');
  const [filterAssigneeKey, setFilterAssigneeKey] = useState('');

  // Transfer Rules (Full / Partial) state
  const [tfFromType, setTfFromType] = useState<'EMPLOYEE' | 'CP'>('EMPLOYEE');
  const [tfFromId, setTfFromId] = useState('');
  const [tfToType, setTfToType] = useState<'EMPLOYEE' | 'CP'>('EMPLOYEE');
  const [tfToId, setTfToId] = useState('');
  const [tfScope, setTfScope] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [tfMode, setTfMode] = useState<'MOVE' | 'COPY'>('MOVE');
  const [tfSelectedRuleIds, setTfSelectedRuleIds] = useState<number[]>([]);

  // Delegate Admin Access state (Super Admin only)
  const [accEmpId, setAccEmpId] = useState('');
  const [accLevel, setAccLevel] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [accCanView, setAccCanView] = useState(true);
  const [accCanEdit, setAccCanEdit] = useState(true);
  const [accCanTransfer, setAccCanTransfer] = useState(true);
  const [accCanDelete, setAccCanDelete] = useState(false);
  const [accCats, setAccCats] = useState<string[]>([]);
  const [accLocs, setAccLocs] = useState('');

  // Transfer Delegated Access state
  const [accTfFrom, setAccTfFrom] = useState('');
  const [accTfTo, setAccTfTo] = useState('');
  const [accTfMode, setAccTfMode] = useState<'MOVE' | 'COPY'>('MOVE');
  const [accTfLevel, setAccTfLevel] = useState<'SAME' | 'FULL' | 'PARTIAL'>('SAME');

  const uniqueStaff = useMemo(() => {
    const sourceList = employees.length > 0 ? employees : staff;
    const seenIds = new Set<string>();
    return sourceList.filter((s) => {
      if (!s.employee_id || seenIds.has(s.employee_id)) return false;
      seenIds.add(s.employee_id);
      return true;
    });
  }, [employees, staff]);

  const getHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const headers = getHeaders();
      const [tRes, rRes, tgtRes, accMeRes] = await Promise.all([
        fetch('/v1/admin/teams', { headers }),
        fetch('/v1/admin/assignment-rules', { headers }),
        fetch('/v1/admin/assignment-rules/targets', { headers }),
        fetch('/v1/admin/assignment-rules/my-access', { headers }),
      ]);
      if (tRes.ok) setTeams(await tRes.json());
      if (rRes.ok) setRules(await rRes.json());
      if (tgtRes.ok) {
        const tData = await tgtRes.json();
        if (Array.isArray(tData.employees)) setEmployees(tData.employees);
        if (Array.isArray(tData.channel_partners)) setChannelPartners(tData.channel_partners);
        if (Array.isArray(tData.teams) && !tRes.ok) setTeams(tData.teams);
      }
      if (accMeRes.ok) {
        const meData: MyRuleAccess = await accMeRes.json();
        setMyAccess(meData);
        if (meData.can_delegate) {
          const allAccRes = await fetch('/v1/admin/assignment-rules/access', { headers });
          if (allAccRes.ok) setDelegatedAccessList(await allAccRes.json());
        }
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const resetRuleForm = () => {
    setEditingRuleId(null);
    setRuleName('');
    setRulePriority(10);
    setRuleLeadTypes([]);
    setRuleCategories([]);
    setAnyLocation(true);
    setRuleCity('Alwar');
    setRuleLocality('');
    setAnyBudget(true);
    setBudgetMinVal('');
    setBudgetMinUnit('Lakh');
    setBudgetMaxVal('');
    setBudgetMaxUnit('Crore');
    setRuleTargetType('EMPLOYEE');
    setRuleTargetEmp('');
    setRuleTargetCp('');
    setRuleTargetTeam('');
    setRuleTargetRole('SALES_EXECUTIVE');
    setRuleFallbackEmp('');
    setRuleNotes('');
  };

  const startEditRule = (r: RuleItem) => {
    setEditingRuleId(r.id);
    setRuleName(r.name);
    setRulePriority(r.priority);
    setRuleLeadTypes(
      r.lead_type ? r.lead_type.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : []
    );
    setRuleCategories(
      r.property_category
        ? r.property_category.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
        : []
    );
    const isAnyLoc = !r.city && !r.locality;
    setAnyLocation(isAnyLoc);
    setRuleCity(r.city || '');
    setRuleLocality(r.locality || '');
    const isAnyBud = r.budget_min == null && r.budget_max == null;
    setAnyBudget(isAnyBud);
    const minSplit = splitBudgetToInput(r.budget_min);
    const maxSplit = splitBudgetToInput(r.budget_max);
    setBudgetMinVal(minSplit.val);
    setBudgetMinUnit(minSplit.unit);
    setBudgetMaxVal(maxSplit.val);
    setBudgetMaxUnit(maxSplit.unit);
    setRuleTargetType(r.target_type);
    setRuleTargetEmp(r.target_employee_id || '');
    setRuleTargetCp(r.target_cp_id ? String(r.target_cp_id) : '');
    setRuleTargetTeam(r.target_team_id ? String(r.target_team_id) : '');
    setRuleTargetRole(r.target_role_code || 'SALES_EXECUTIVE');
    setRuleFallbackEmp(r.fallback_employee_id || '');
    setRuleNotes(r.notes || '');
    setRuleSubTab('SETUP');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const computedMinRupees = useMemo(() => {
    if (anyBudget || !budgetMinVal.trim()) return null;
    const n = parseFloat(budgetMinVal);
    return Number.isFinite(n) && n > 0 ? Math.round(n * BUDGET_MULT[budgetMinUnit]) : null;
  }, [anyBudget, budgetMinVal, budgetMinUnit]);

  const computedMaxRupees = useMemo(() => {
    if (anyBudget || !budgetMaxVal.trim()) return null;
    const n = parseFloat(budgetMaxVal);
    return Number.isFinite(n) && n > 0 ? Math.round(n * BUDGET_MULT[budgetMaxUnit]) : null;
  }, [anyBudget, budgetMaxVal, budgetMaxUnit]);

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (computedMinRupees != null && computedMaxRupees != null && computedMinRupees > computedMaxRupees) {
      setError('Minimum budget cannot be greater than Maximum budget.');
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, any> = {
        name: ruleName.trim(),
        priority: Number(rulePriority) || 100,
        lead_type: ruleLeadTypes.length > 0 ? ruleLeadTypes.join(',') : null,
        property_category: ruleCategories.length > 0 ? ruleCategories.join(',') : null,
        city: anyLocation ? null : ruleCity.trim() || null,
        locality: anyLocation ? null : ruleLocality.trim() || null,
        budget_min: anyBudget ? null : computedMinRupees,
        budget_max: anyBudget ? null : computedMaxRupees,
        target_type: ruleTargetType,
        target_employee_id: ruleTargetType === 'EMPLOYEE' ? ruleTargetEmp || null : null,
        target_cp_id: ruleTargetType === 'CP' && ruleTargetCp ? Number(ruleTargetCp) : null,
        target_team_id: ruleTargetType === 'TEAM' && ruleTargetTeam ? Number(ruleTargetTeam) : null,
        target_role_code: ruleTargetType === 'ROLE_ROUND_ROBIN' ? ruleTargetRole || null : null,
        fallback_employee_id: ruleFallbackEmp || null,
        notes: ruleNotes.trim() || null,
      };

      const url = editingRuleId
        ? `/v1/admin/assignment-rules/${editingRuleId}`
        : '/v1/admin/assignment-rules';
      const res = await fetch(url, {
        method: editingRuleId ? 'PUT' : 'POST',
        headers: getHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to save assignment rule');
      setSuccess(editingRuleId ? `Rule "${data.name}" updated!` : `Lead Assign Rule "${data.name}" created!`);
      resetRuleForm();
      await loadData();
    } catch (e: any) {
      setError(e.message || 'Failed to save rule');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRuleActive = async (r: RuleItem) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/assignment-rules/${r.id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ is_active: !r.is_active }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Could not update rule status');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDeleteRule = async (id: number) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/assignment-rules/${id}`, { method: 'DELETE', headers: getHeaders() });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to delete rule');
      setSuccess('Assignment rule deleted.');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const sourceTransferRules = useMemo(() => {
    if (!tfFromId) return [];
    return rules.filter((r) => {
      if (tfFromType === 'EMPLOYEE') {
        return r.target_type === 'EMPLOYEE' && r.target_employee_id === tfFromId;
      }
      return r.target_type === 'CP' && String(r.target_cp_id || '') === tfFromId;
    });
  }, [rules, tfFromType, tfFromId]);

  const handleTransferRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!tfFromId || !tfToId) {
      setError('Please select both Source and Target Employee / CP.');
      return;
    }
    if (tfScope === 'PARTIAL' && tfSelectedRuleIds.length === 0) {
      setError('Please select at least one rule for Partial Transfer.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/v1/admin/assignment-rules/transfer', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          from_target_type: tfFromType,
          from_employee_id: tfFromType === 'EMPLOYEE' ? tfFromId : null,
          from_cp_id: tfFromType === 'CP' ? Number(tfFromId) : null,
          to_target_type: tfToType,
          to_employee_id: tfToType === 'EMPLOYEE' ? tfToId : null,
          to_cp_id: tfToType === 'CP' ? Number(tfToId) : null,
          scope: tfScope,
          rule_ids: tfScope === 'PARTIAL' ? tfSelectedRuleIds : null,
          mode: tfMode,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Transfer failed');
      setSuccess(
        `${data.transferred_count} rule(s) ${tfMode === 'MOVE' ? 'moved' : 'copied'} successfully (${tfScope} transfer)!`
      );
      setTfSelectedRuleIds([]);
      await loadData();
    } catch (e: any) {
      setError(e.message || 'Transfer failed');
    } finally {
      setSaving(false);
    }
  };

  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!accEmpId) {
      setError('Please select an Employee.');
      return;
    }
    setSaving(true);
    try {
      const locs = accLocs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/v1/admin/assignment-rules/access', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          employee_id: accEmpId,
          access_level: accLevel,
          can_view: accLevel === 'FULL' ? true : accCanView,
          can_create_edit: accLevel === 'FULL' ? true : accCanEdit,
          can_transfer: accLevel === 'FULL' ? true : accCanTransfer,
          can_delete: accLevel === 'FULL' ? true : accCanDelete,
          allowed_categories: accLevel === 'FULL' || accCats.length === 0 ? null : accCats,
          allowed_locations: accLevel === 'FULL' || locs.length === 0 ? null : locs,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Could not grant access');
      setSuccess(`Granted ${data.access_level} Lead Assign Rule access to ${data.employee_name}!`);
      setAccEmpId('');
      setAccCats([]);
      setAccLocs('');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTransferDelegatedAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!accTfFrom || !accTfTo) {
      setError('Select both source and target employee to transfer admin access.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/v1/admin/assignment-rules/access/transfer', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          from_employee_id: accTfFrom,
          to_employee_id: accTfTo,
          mode: accTfMode,
          access_level: accTfLevel === 'SAME' ? null : accTfLevel,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to transfer access');
      setSuccess(
        `Rule management access ${accTfMode === 'MOVE' ? 'transferred' : 'shared'} to ${data.to_employee_name} (${data.access_level})!`
      );
      setAccTfFrom('');
      setAccTfTo('');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeAccess = async (empId: string) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/assignment-rules/access/${encodeURIComponent(empId)}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to revoke access');
      setSuccess('Delegated access revoked.');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/v1/admin/teams', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: teamName,
          city: teamCity || undefined,
          leader_employee_id: leaderId || undefined,
          member_employee_ids: selectedMembers,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to create team');
      setSuccess(`Team "${data.name}" created!`);
      setTeamName('');
      setSelectedMembers([]);
      loadData();
    } catch (e: any) {
      setError(e.message || 'Failed to create team');
    }
  };

  const handleDeleteTeam = async (id: number) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/teams/${id}`, { method: 'DELETE', headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to delete team');
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (filterTargetKind === 'EMPLOYEE' && r.target_type !== 'EMPLOYEE') return false;
      if (filterTargetKind === 'CP' && r.target_type !== 'CP') return false;
      if (filterTargetKind === 'OTHER' && (r.target_type === 'EMPLOYEE' || r.target_type === 'CP')) return false;
      if (filterAssigneeKey) {
        if (filterAssigneeKey.startsWith('EMP:')) {
          const eid = filterAssigneeKey.slice(4);
          return r.target_type === 'EMPLOYEE' && r.target_employee_id === eid;
        }
        if (filterAssigneeKey.startsWith('CP:')) {
          const cid = filterAssigneeKey.slice(3);
          return r.target_type === 'CP' && String(r.target_cp_id || '') === cid;
        }
      }
      return true;
    });
  }, [rules, filterTargetKind, filterAssigneeKey]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center justify-between gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </span>
          <button type="button" onClick={() => setError('')} className="p-0.5 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {success && (
        <div className="flex items-center justify-between gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {success}
          </span>
          <button type="button" onClick={() => setSuccess('')} className="p-0.5 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {mode === 'TEAMS' ? (
        <>
          <form onSubmit={handleCreateTeam} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" /> Create Sales / Ops Team
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Team Name (e.g. Alwar North Sales)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <input
                value={teamCity}
                onChange={(e) => setTeamCity(e.target.value)}
                placeholder="City (e.g. Alwar)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <select
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">Select Team Leader (Optional)</option>
                {uniqueStaff.map((s) => (
                  <option key={s.employee_id} value={s.employee_id}>
                    {s.name} ({s.employee_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Team Members</label>
              <div className="flex flex-wrap gap-2">
                {uniqueStaff.map((s) => {
                  const checked = selectedMembers.includes(s.employee_id);
                  return (
                    <button
                      type="button"
                      key={s.employee_id}
                      onClick={() =>
                        setSelectedMembers((prev) =>
                          checked ? prev.filter((id) => id !== s.employee_id) : [...prev, s.employee_id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                        checked
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" /> Create Team
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-bold text-sm">Active Teams ({teams.length})</h3>
            {loading && <p className="text-xs text-slate-400">Loading...</p>}
            <div className="space-y-2">
              {teams.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <div>
                    <div className="font-bold">{t.name} <span className="font-mono text-slate-400">({t.code})</span></div>
                    <div className="text-slate-500">
                      City: {t.city || 'All'} · Leader:{' '}
                      {uniqueStaff.find((s) => s.employee_id === t.leader_employee_id)?.name ||
                        t.leader_employee_id ||
                        'Unassigned'}{' '}
                      · Members: {t.member_count}
                    </div>
                  </div>
                  <button onClick={() => handleDeleteTeam(t.id)} className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {!loading && teams.length === 0 && <p className="text-xs text-slate-400">No teams configured yet.</p>}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* LEAD ASSIGN RULES HEADER & SUB-TABS */}
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#CE0000]" />
                Lead Assign Rules (Employee &amp; Channel Partner Routing)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Category, Location (ya Any Location), aur Budget (ya Any Budget) ke hisaab se Employee &amp; CP ki leads set aur transfer karein.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setRuleSubTab('SETUP')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  ruleSubTab === 'SETUP'
                    ? 'bg-[#CE0000] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                Rules ({rules.length})
              </button>
              {myAccess.can_transfer && (
                <button
                  type="button"
                  onClick={() => setRuleSubTab('TRANSFER')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    ruleSubTab === 'TRANSFER'
                      ? 'bg-[#CE0000] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Transfer Rules
                </button>
              )}
              {myAccess.can_delegate && (
                <button
                  type="button"
                  onClick={() => setRuleSubTab('ACCESS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    ruleSubTab === 'ACCESS'
                      ? 'bg-[#CE0000] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Delegate Access ({delegatedAccessList.length})
                </button>
              )}
            </div>
          </div>

          {/* SUB-TAB 1: CREATE / EDIT & LIST RULES */}
          {ruleSubTab === 'SETUP' && (
            <>
              {myAccess.can_create_edit && (
                <form
                  onSubmit={handleSaveRule}
                  className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-5 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <PlusCircle className="w-4 h-4 text-[#CE0000]" />
                      {editingRuleId ? `Edit Lead Assign Rule #${editingRuleId}` : 'Create New Lead Assign Rule'}
                    </h3>
                    {editingRuleId && (
                      <button
                        type="button"
                        onClick={resetRuleForm}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  {/* Row 1: Rule Name & Priority */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Rule Name *
                      </label>
                      <input
                        required
                        value={ruleName}
                        onChange={(e) => setRuleName(e.target.value)}
                        placeholder="e.g. Rahul — Alwar Residential & Commercial 25L+"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Priority (1 = Highest)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={rulePriority}
                        onChange={(e) => setRulePriority(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-xs font-semibold"
                      />
                    </div>
                  </div>

                  {/* Row 1b: Multi-Select Property Category & Lead Type (1 rule handles multiple!) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                          Property Category (Multi-Select)
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-400">
                          {ruleCategories.length === 0 ? 'Any Category' : `${ruleCategories.length} selected`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRuleCategories([])}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                            ruleCategories.length === 0
                              ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Any Category
                        </button>
                        {PROPERTY_CATEGORIES.map((c) => {
                          const active = ruleCategories.includes(c.value);
                          return (
                            <button
                              key={c.value}
                              type="button"
                              onClick={() =>
                                setRuleCategories((prev) =>
                                  active ? prev.filter((x) => x !== c.value) : [...prev, c.value]
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                                active
                                  ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#CE0000]/40'
                              }`}
                            >
                              {active ? '✓ ' : ''}
                              {c.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-[#CE0000]" />
                          Lead Type (Multi-Select)
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-400">
                          {ruleLeadTypes.length === 0 ? 'Any Lead Type' : `${ruleLeadTypes.length} selected`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRuleLeadTypes([])}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                            ruleLeadTypes.length === 0
                              ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Any Type
                        </button>
                        {LEAD_TYPE_OPTIONS.map((lt) => {
                          const active = ruleLeadTypes.includes(lt.value);
                          return (
                            <button
                              key={lt.value}
                              type="button"
                              onClick={() =>
                                setRuleLeadTypes((prev) =>
                                  active ? prev.filter((x) => x !== lt.value) : [...prev, lt.value]
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                                active
                                  ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#CE0000]/40'
                              }`}
                            >
                              {active ? '✓ ' : ''}
                              {lt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Location (with Any Location toggle) & Budget (with Any Budget toggle) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Location Box */}
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#CE0000]" />
                          Location Rule
                        </span>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={anyLocation}
                            onChange={(e) => setAnyLocation(e.target.checked)}
                            className="accent-[#CE0000] w-4 h-4 rounded"
                          />
                          <span>Any Location</span>
                        </label>
                      </div>
                      {!anyLocation ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              value={ruleCity}
                              onChange={(e) => setRuleCity(e.target.value)}
                              placeholder="City (e.g. Alwar, Bhiwadi)"
                              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            />
                            <input
                              value={ruleLocality}
                              onChange={(e) => setRuleLocality(e.target.value)}
                              placeholder="Locality / Area (e.g. Tijara Road, MIA)"
                              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            <strong className="text-slate-700 dark:text-slate-300">Tip:</strong> Comma (<code>,</code>) lagakar jitni chahein cities ya locations ek saath daal sakte hain (e.g. <em>Tijara Road, Vaishali Nagar, MIA</em>).
                          </p>
                          {(() => {
                            const tags = [
                              ...ruleCity.split(',').map((t) => t.trim()).filter(Boolean),
                              ...ruleLocality.split(',').map((t) => t.trim()).filter(Boolean),
                            ];
                            if (tags.length === 0) return null;
                            return (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {tags.map((tag, idx) => (
                                  <span
                                    key={`${tag}-${idx}`}
                                    className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800 text-[10.5px] font-bold text-[#CE0000] dark:text-rose-300"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          ✓ Matches leads from Any City / Any Locality.
                        </p>
                      )}
                    </div>

                    {/* Budget Box */}
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                          Budget Rule
                        </span>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={anyBudget}
                            onChange={(e) => setAnyBudget(e.target.checked)}
                            className="accent-[#CE0000] w-4 h-4 rounded"
                          />
                          <span>Any Budget</span>
                        </label>
                      </div>
                      {!anyBudget ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="flex gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={budgetMinVal}
                                onChange={(e) => setBudgetMinVal(e.target.value)}
                                placeholder="Min (e.g. 25)"
                                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                              />
                              <select
                                value={budgetMinUnit}
                                onChange={(e) => setBudgetMinUnit(e.target.value as BudgetUnit)}
                                className="px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#CE0000]"
                              >
                                <option value="Lakh">Lakh</option>
                                <option value="Crore">Crore</option>
                                <option value="Thousand">K</option>
                                <option value="Rupees">₹</option>
                              </select>
                            </div>
                            <div className="flex gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={budgetMaxVal}
                                onChange={(e) => setBudgetMaxVal(e.target.value)}
                                placeholder="Max (e.g. 2)"
                                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                              />
                              <select
                                value={budgetMaxUnit}
                                onChange={(e) => setBudgetMaxUnit(e.target.value as BudgetUnit)}
                                className="px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#CE0000]"
                              >
                                <option value="Lakh">Lakh</option>
                                <option value="Crore">Crore</option>
                                <option value="Thousand">K</option>
                                <option value="Rupees">₹</option>
                              </select>
                            </div>
                          </div>
                          {(computedMinRupees != null || computedMaxRupees != null) && (
                            <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              Range: {computedMinRupees != null ? formatBudgetINR(computedMinRupees) : '₹ 0'} –{' '}
                              {computedMaxRupees != null ? formatBudgetINR(computedMaxRupees) : 'No Max Limit'}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          ✓ Matches leads of Any Budget.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Row 3: Assign To (Employee / CP / Team / Role) + Fallback */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Assign Lead To *
                      </label>
                      <select
                        value={ruleTargetType}
                        onChange={(e) => setRuleTargetType(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="EMPLOYEE">Specific Employee</option>
                        <option value="CP">Channel Partner (CP)</option>
                        <option value="TEAM">Team Round-Robin</option>
                        <option value="ROLE_ROUND_ROBIN">Role Round-Robin</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {ruleTargetType === 'EMPLOYEE'
                          ? 'Select Employee *'
                          : ruleTargetType === 'CP'
                          ? 'Select Channel Partner (CP) *'
                          : ruleTargetType === 'TEAM'
                          ? 'Select Team *'
                          : 'Select Role *'}
                      </label>
                      {ruleTargetType === 'EMPLOYEE' && (
                        <select
                          required
                          value={ruleTargetEmp}
                          onChange={(e) => setRuleTargetEmp(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                        >
                          <option value="">Choose Employee...</option>
                          {uniqueStaff.map((s) => (
                            <option key={s.employee_id} value={s.employee_id}>
                              {s.name} ({s.role_code || s.employee_id})
                            </option>
                          ))}
                        </select>
                      )}
                      {ruleTargetType === 'CP' && (
                        <select
                          required
                          value={ruleTargetCp}
                          onChange={(e) => setRuleTargetCp(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                        >
                          <option value="">Choose Channel Partner (CP)...</option>
                          {channelPartners.map((cp) => (
                            <option key={cp.id} value={cp.id}>
                              {cp.full_name} ({cp.partner_code}) {cp.city ? `— ${cp.city}` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                      {ruleTargetType === 'TEAM' && (
                        <select
                          required
                          value={ruleTargetTeam}
                          onChange={(e) => setRuleTargetTeam(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                        >
                          <option value="">Choose Team...</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {ruleTargetType === 'ROLE_ROUND_ROBIN' && (
                        <select
                          value={ruleTargetRole}
                          onChange={(e) => setRuleTargetRole(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                        >
                          {roles.map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.name} ({r.code})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Fallback Employee (Optional)
                      </label>
                      <select
                        value={ruleFallbackEmp}
                        onChange={(e) => setRuleFallbackEmp(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      >
                        <option value="">Auto Fallback (Manager)</option>
                        {uniqueStaff.map((s) => (
                          <option key={s.employee_id} value={s.employee_id}>
                            {s.name} ({s.employee_id})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Notes (Optional)
                      </label>
                      <input
                        value={ruleNotes}
                        onChange={(e) => setRuleNotes(e.target.value)}
                        placeholder="Internal note..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <PlusCircle className="w-4 h-4" />
                      {saving ? 'Saving...' : editingRuleId ? 'Update Rule' : 'Save Lead Assign Rule'}
                    </button>
                    {editingRuleId && (
                      <button
                        type="button"
                        onClick={resetRuleForm}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* RULES DIRECTORY WITH EMPLOYEE / CP FILTERS */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    Configured Lead Assign Rules ({filteredRules.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-bold">
                      {(['ALL', 'EMPLOYEE', 'CP', 'OTHER'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setFilterTargetKind(k);
                            setFilterAssigneeKey('');
                          }}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                            filterTargetKind === k
                              ? 'bg-white dark:bg-slate-700 text-[#CE0000] dark:text-white shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          {k === 'ALL' ? 'All' : k === 'EMPLOYEE' ? 'Employees' : k === 'CP' ? 'CPs' : 'Teams/Roles'}
                        </button>
                      ))}
                    </div>
                    <select
                      value={filterAssigneeKey}
                      onChange={(e) => setFilterAssigneeKey(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                    >
                      <option value="">Filter by Employee / CP...</option>
                      <optgroup label="Employees">
                        {uniqueStaff.map((s) => (
                          <option key={s.employee_id} value={`EMP:${s.employee_id}`}>
                            {s.name} ({s.employee_id})
                          </option>
                        ))}
                      </optgroup>
                      {channelPartners.length > 0 && (
                        <optgroup label="Channel Partners (CP)">
                          {channelPartners.map((cp) => (
                            <option key={cp.id} value={`CP:${cp.id}`}>
                              {cp.full_name} ({cp.partner_code})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>

                {loading ? (
                  <p className="text-xs text-slate-400 py-6 text-center">Loading assignment rules...</p>
                ) : filteredRules.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">No matching lead assignment rules found.</p>
                ) : (
                  <div className="space-y-2.5">
                    {filteredRules.map((r) => {
                      const locText =
                        !r.city && !r.locality
                          ? 'Any Location'
                          : [r.city, r.locality].filter(Boolean).join(' • ');
                      const budgetText =
                        r.budget_min == null && r.budget_max == null
                          ? 'Any Budget'
                          : `${r.budget_min != null ? formatBudgetINR(r.budget_min) : '₹ 0'} – ${
                              r.budget_max != null ? formatBudgetINR(r.budget_max) : 'No Max'
                            }`;
                      return (
                        <div
                          key={r.id}
                          className={`p-4 rounded-2xl border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                            r.is_active
                              ? 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700'
                              : 'bg-slate-100/50 dark:bg-slate-900/50 border-slate-200/50 dark:border-slate-800 opacity-60'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                P-{r.priority}
                              </span>
                              <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">
                                {r.name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  r.is_active
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-300/60 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {r.is_active ? 'Active' : 'Paused'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300">
                                <Building2 className="w-3 h-3 text-indigo-500" />
                                {r.property_category
                                  ? r.property_category.split(',').join(', ')
                                  : 'Any Category'}{' '}
                                ·{' '}
                                {r.lead_type
                                  ? r.lead_type
                                      .split(',')
                                      .map((t) => (t.trim() === 'BUY' ? 'BUYER' : t.trim()))
                                      .join(', ')
                                  : 'Any Type'}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300">
                                <MapPin className="w-3 h-3 text-[#CE0000]" />
                                {locText}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-emerald-700 dark:text-emerald-300">
                                <IndianRupee className="w-3 h-3" />
                                {budgetText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                              <span className="font-bold text-slate-500">Assigned To:</span>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold ${
                                  r.target_type === 'CP'
                                    ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/20'
                                    : r.target_type === 'EMPLOYEE'
                                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/20'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20'
                                }`}
                              >
                                {r.target_type === 'CP' ? <Handshake className="w-3 h-3" /> : <Users className="w-3 h-3" />}
                                {r.target_type === 'CP' ? 'CP' : r.target_type}: {r.target_label}
                              </span>
                              {r.fallback_employee_name && (
                                <span className="text-slate-400">
                                  · Fallback: <strong className="text-slate-600 dark:text-slate-300">{r.fallback_employee_name}</strong>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {myAccess.can_create_edit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleRuleActive(r)}
                                  title={r.is_active ? 'Pause Rule' : 'Activate Rule'}
                                  className={`p-2 rounded-xl border text-xs font-bold cursor-pointer ${
                                    r.is_active
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800'
                                      : 'border-slate-200 bg-white text-slate-500 dark:bg-slate-800 dark:border-slate-700'
                                  }`}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditRule(r)}
                                  title="Edit Rule"
                                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#CE0000] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {myAccess.can_delete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRule(r.id)}
                                title="Delete Rule"
                                className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* SUB-TAB 2: FULL OR PARTIAL RULE TRANSFER BETWEEN EMPLOYEES / CPS */}
          {ruleSubTab === 'TRANSFER' && myAccess.can_transfer && (
            <form
              onSubmit={handleTransferRules}
              className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-5"
            >
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-[#CE0000]" />
                  Transfer Lead Assign Rules (Full ya Partial)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kisi Employee ya Channel Partner (CP) ke saare rules (Full) ya chune hue kuch rules (Partial) kisi doosre Employee ya CP ko Move ya Copy karein.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* FROM */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">From (Source)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTfFromType('EMPLOYEE');
                        setTfFromId('');
                        setTfSelectedRuleIds([]);
                      }}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfFromType === 'EMPLOYEE'
                          ? 'bg-[#CE0000] text-white border-[#CE0000]'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTfFromType('CP');
                        setTfFromId('');
                        setTfSelectedRuleIds([]);
                      }}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfFromType === 'CP'
                          ? 'bg-[#CE0000] text-white border-[#CE0000]'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Channel Partner (CP)
                    </button>
                  </div>
                  <select
                    required
                    value={tfFromId}
                    onChange={(e) => {
                      setTfFromId(e.target.value);
                      setTfSelectedRuleIds([]);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="">Select Source {tfFromType === 'EMPLOYEE' ? 'Employee' : 'CP'}...</option>
                    {tfFromType === 'EMPLOYEE'
                      ? uniqueStaff.map((s) => (
                          <option key={s.employee_id} value={s.employee_id}>
                            {s.name} ({s.employee_id}) —{' '}
                            {rules.filter((r) => r.target_type === 'EMPLOYEE' && r.target_employee_id === s.employee_id).length}{' '}
                            rules
                          </option>
                        ))
                      : channelPartners.map((cp) => (
                          <option key={cp.id} value={cp.id}>
                            {cp.full_name} ({cp.partner_code}) —{' '}
                            {rules.filter((r) => r.target_type === 'CP' && r.target_cp_id === cp.id).length} rules
                          </option>
                        ))}
                  </select>
                </div>

                {/* TO */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">To (Target)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTfToType('EMPLOYEE');
                        setTfToId('');
                      }}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfToType === 'EMPLOYEE'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTfToType('CP');
                        setTfToId('');
                      }}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfToType === 'CP'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Channel Partner (CP)
                    </button>
                  </div>
                  <select
                    required
                    value={tfToId}
                    onChange={(e) => setTfToId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="">Select Target {tfToType === 'EMPLOYEE' ? 'Employee' : 'CP'}...</option>
                    {tfToType === 'EMPLOYEE'
                      ? uniqueStaff.map((s) => (
                          <option key={s.employee_id} value={s.employee_id}>
                            {s.name} ({s.employee_id})
                          </option>
                        ))
                      : channelPartners.map((cp) => (
                          <option key={cp.id} value={cp.id}>
                            {cp.full_name} ({cp.partner_code})
                          </option>
                        ))}
                  </select>
                </div>
              </div>

              {/* Scope & Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">Transfer Scope</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTfScope('FULL')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfScope === 'FULL'
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Full Transfer ({sourceTransferRules.length} rules)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTfScope('PARTIAL')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfScope === 'PARTIAL'
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Partial (Select Rules)
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">Transfer Mode</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTfMode('MOVE')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfMode === 'MOVE'
                          ? 'bg-[#CE0000] text-white border-[#CE0000]'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Move (Transfer)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTfMode('COPY')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        tfMode === 'COPY'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Copy (Share Rules)
                    </button>
                  </div>
                </div>
              </div>

              {/* Partial rule checklist */}
              {tfScope === 'PARTIAL' && tfFromId && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Select Rules to Transfer ({tfSelectedRuleIds.length} selected)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setTfSelectedRuleIds(
                          tfSelectedRuleIds.length === sourceTransferRules.length
                            ? []
                            : sourceTransferRules.map((r) => r.id)
                        )
                      }
                      className="text-xs font-bold text-[#CE0000] hover:underline cursor-pointer"
                    >
                      {tfSelectedRuleIds.length === sourceTransferRules.length ? 'Clear All' : 'Select All'}
                    </button>
                  </div>
                  {sourceTransferRules.length === 0 ? (
                    <p className="text-xs text-slate-400">Is source assignee ke paas koi rule nahi hai.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {sourceTransferRules.map((r) => {
                        const checked = tfSelectedRuleIds.includes(r.id);
                        return (
                          <label
                            key={r.id}
                            className={`flex items-center gap-3 p-2.5 rounded-xl border text-xs cursor-pointer ${
                              checked
                                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-[#CE0000]/50'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setTfSelectedRuleIds((prev) =>
                                  checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                                )
                              }
                              className="accent-[#CE0000] w-4 h-4"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-slate-900 dark:text-white">{r.name}</span>
                              <span className="ml-2 text-slate-500">
                                ({r.property_category || 'Any Category'} · {r.city || r.locality || 'Any Location'} ·{' '}
                                {r.budget_min == null && r.budget_max == null
                                  ? 'Any Budget'
                                  : `${formatBudgetINR(r.budget_min)} – ${
                                      r.budget_max != null ? formatBudgetINR(r.budget_max) : 'No Max'
                                    }`}
                                )
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={saving || !tfFromId || !tfToId || sourceTransferRules.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <ArrowRightLeft className="w-4 h-4" />
                {saving
                  ? 'Transferring...'
                  : `${tfMode === 'MOVE' ? 'Move' : 'Copy'} ${
                      tfScope === 'FULL' ? `All (${sourceTransferRules.length})` : `${tfSelectedRuleIds.length} Selected`
                    } Rule(s)`}
              </button>
            </form>
          )}

          {/* SUB-TAB 3: SUPER ADMIN — DELEGATE & TRANSFER FULL/PARTIAL ADMIN ACCESS */}
          {ruleSubTab === 'ACCESS' && myAccess.can_delegate && (
            <div className="space-y-6">
              <form
                onSubmit={handleGrantAccess}
                className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#CE0000]" />
                    Grant Full or Partial Lead Assign Rule Access to Employee
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Super Admin kisi bhi Employee ko Lead Assign Rules manage karne ka Full Access ya Partial Access (specific actions / categories / locations) de sakte hain.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">Select Employee *</label>
                    <select
                      required
                      value={accEmpId}
                      onChange={(e) => setAccEmpId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                    >
                      <option value="">Choose Employee...</option>
                      {uniqueStaff.map((s) => (
                        <option key={s.employee_id} value={s.employee_id}>
                          {s.name} ({s.role_code || s.employee_id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">Access Level</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setAccLevel('FULL')}
                        className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          accLevel === 'FULL'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Full Access
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccLevel('PARTIAL')}
                        className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          accLevel === 'PARTIAL'
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Partial Access
                      </button>
                    </div>
                  </div>
                </div>

                {accLevel === 'PARTIAL' && (
                  <div className="p-4 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 space-y-3">
                    <div className="flex flex-wrap gap-4 text-xs font-bold">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={accCanView} onChange={(e) => setAccCanView(e.target.checked)} className="accent-[#CE0000]" />
                        View Rules
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={accCanEdit} onChange={(e) => setAccCanEdit(e.target.checked)} className="accent-[#CE0000]" />
                        Create / Edit Rules
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={accCanTransfer} onChange={(e) => setAccCanTransfer(e.target.checked)} className="accent-[#CE0000]" />
                        Transfer Rules
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={accCanDelete} onChange={(e) => setAccCanDelete(e.target.checked)} className="accent-[#CE0000]" />
                        Delete Rules
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Restrict to Categories (empty = All)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {['RESIDENTIAL', 'COMMERCIAL', 'AGRICULTURAL', 'INDUSTRIAL'].map((cat) => {
                            const active = accCats.includes(cat);
                            return (
                              <button
                                key={cat}
                                type="button"
                                onClick={() =>
                                  setAccCats((prev) => (active ? prev.filter((c) => c !== cat) : [...prev, cat]))
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                  active
                                    ? 'bg-[#CE0000] text-white border-[#CE0000]'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {cat}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Restrict to Locations (comma-separated, empty = All)
                        </label>
                        <input
                          value={accLocs}
                          onChange={(e) => setAccLocs(e.target.value)}
                          placeholder="e.g. Alwar, Tijara Road, Bhiwadi"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Shield className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Delegated Access'}
                </button>
              </form>

              {/* Transfer Delegated Access from Employee A to Employee B */}
              {delegatedAccessList.length > 0 && (
                <form
                  onSubmit={handleTransferDelegatedAccess}
                  className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-indigo-500" />
                    Transfer Delegated Access to Another Employee
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <select
                      required
                      value={accTfFrom}
                      onChange={(e) => setAccTfFrom(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                    >
                      <option value="">From Employee...</option>
                      {delegatedAccessList.map((a) => (
                        <option key={a.employee_id} value={a.employee_id}>
                          {a.employee_name} ({a.access_level})
                        </option>
                      ))}
                    </select>
                    <select
                      required
                      value={accTfTo}
                      onChange={(e) => setAccTfTo(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                    >
                      <option value="">To Employee...</option>
                      {uniqueStaff.map((s) => (
                        <option key={s.employee_id} value={s.employee_id}>
                          {s.name} ({s.employee_id})
                        </option>
                      ))}
                    </select>
                    <select
                      value={accTfMode}
                      onChange={(e) => setAccTfMode(e.target.value as 'MOVE' | 'COPY')}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="MOVE">Move Access (Revoke Source)</option>
                      <option value="COPY">Copy / Share Access</option>
                    </select>
                    <select
                      value={accTfLevel}
                      onChange={(e) => setAccTfLevel(e.target.value as any)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="SAME">Keep Same Level</option>
                      <option value="FULL">Upgrade to FULL</option>
                      <option value="PARTIAL">Set as PARTIAL</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Transfer Access
                  </button>
                </form>
              )}

              {/* Active Delegated Access Table */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="font-extrabold text-sm">Employees with Delegated Rule Access ({delegatedAccessList.length})</h3>
                {delegatedAccessList.length === 0 ? (
                  <p className="text-xs text-slate-400">Abhi sirf Super Admin ke paas Lead Assign Rules ka access hai.</p>
                ) : (
                  <div className="space-y-2">
                    {delegatedAccessList.map((a) => (
                      <div
                        key={a.employee_id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{a.employee_name}</span>
                            <span className="font-mono text-[10px] text-slate-500">{a.employee_id}</span>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                a.access_level === 'FULL'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {a.access_level} ACCESS
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Permissions:{' '}
                            {[
                              a.can_view && 'View',
                              a.can_create_edit && 'Create/Edit',
                              a.can_transfer && 'Transfer',
                              a.can_delete && 'Delete',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                            {a.allowed_categories?.length ? ` · Categories: ${a.allowed_categories.join(', ')}` : ''}
                            {a.allowed_locations?.length ? ` · Locations: ${a.allowed_locations.join(', ')}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeAccess(a.employee_id)}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 font-bold text-[11px] hover:bg-rose-100 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
