import React, { useEffect, useState } from 'react';
import {
  Sliders,
  History,
  Save,
  CheckCircle2,
  GitBranch,
  Plus,
  Trash2,
  Phone,
  MapPin,
  Clock,
  Layers,
} from 'lucide-react';
import { getStoredUser, hasPermission } from '../utils/permissions';

interface AssignmentRuleItem {
  id: number;
  name: string;
  priority: number;
  is_active: boolean;
  lead_type?: string | null;
  city?: string | null;
  locality?: string | null;
  source?: string | null;
  target_type: string;
  target_employee_id?: string | null;
  target_role_code?: string | null;
  fallback_employee_id?: string | null;
}

export const SettingsEditor: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'owner_policy' | 'assignment_rules' | 'all_settings'>('owner_policy');
  const [settings, setSettings] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<any>('');
  const [editReason, setEditReason] = useState<string>('');
  const [message, setMessage] = useState<string>('');

  // Owner Policy structured state
  const [numberPolicy, setNumberPolicy] = useState({
    mask_owner_phone_for_unassigned_sales: true,
    mask_buyer_phone_for_cp: true,
    allow_owner_phone_hide_toggle: true,
    rent_pg_phone_visibility: 'FREE' as 'FREE' | 'PAID' | 'HIDDEN',
    sale_phone_visibility: 'HIDDEN' as 'FREE' | 'PAID' | 'HIDDEN',
    facilities_phone_visibility: 'FREE' as 'FREE' | 'PAID' | 'HIDDEN',
    whatsapp_live_test_numbers: '',
  });
  const [listingLimits, setListingLimits] = useState({
    free_owner_listings: 3,
    agent_max_listings: 25,
    builder_max_listings: 50,
    max_photos_per_listing: 12,
  });
  const [serviceArea, setServiceArea] = useState({
    primary_city: 'Alwar',
    radius_km: 50,
    covered_corridors: 'Alwar, Tijara, Bhiwadi, Neemrana, Tapukara, Behror, RIICO',
  });
  const [renewalDays, setRenewalDays] = useState({
    validity_days: 30,
    reminder_days_before_expiry: 3,
    allow_whatsapp_renew: true,
  });

  // Assignment Rules state
  const [rules, setRules] = useState<AssignmentRuleItem[]>([]);
  const [newRuleName, setNewRuleName] = useState('');
  const [newRulePriority, setNewRulePriority] = useState(100);
  const [newRuleLeadType, setNewRuleLeadType] = useState('');
  const [newRuleCity, setNewRuleCity] = useState('');
  const [newRuleLocality, setNewRuleLocality] = useState('');
  const [newRuleTargetType, setNewRuleTargetType] = useState('ROLE_ROUND_ROBIN');
  const [newRuleTargetRole, setNewRuleTargetRole] = useState('FIELD_EXECUTIVE');
  const [newRuleTargetEmp, setNewRuleTargetEmp] = useState('');
  const [savingPolicy, setSavingPolicy] = useState<string | null>(null);

  const canEdit = hasPermission(getStoredUser(), 'settings', 'edit_settings');

  const getAuthHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('access_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch('/v1/settings', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setSettings(data);
        const byKey: Record<string, any> = {};
        for (const s of data) byKey[s.key] = s.value;

        if (byKey.number_policy && typeof byKey.number_policy === 'object') {
          setNumberPolicy((prev) => ({ ...prev, ...byKey.number_policy }));
        }
        if (byKey.listing_limits && typeof byKey.listing_limits === 'object') {
          setListingLimits((prev) => ({ ...prev, ...byKey.listing_limits }));
        }
        if (byKey.service_area && typeof byKey.service_area === 'object') {
          const sa = byKey.service_area;
          setServiceArea({
            primary_city: sa.primary_city || 'Alwar',
            radius_km: Number(sa.radius_km || 50),
            covered_corridors: Array.isArray(sa.covered_corridors)
              ? sa.covered_corridors.join(', ')
              : String(sa.covered_corridors || ''),
          });
        }
        if (byKey.renewal_days && typeof byKey.renewal_days === 'object') {
          setRenewalDays((prev) => ({ ...prev, ...byKey.renewal_days }));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch('/v1/audit-logs?limit=20', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.items || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchRules = async () => {
    try {
      const res = await fetch('/v1/admin/assignment-rules', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setRules(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSettings();
    fetchAuditLogs();
    fetchRules();
  }, []);

  const handleSaveSetting = async (key: string, customVal?: any, customReason?: string) => {
    const reasonText = (customReason ?? editReason).trim();
    if (!reasonText) {
      alert('A business reason is mandatory for modifying settings.');
      return;
    }
    setSavingPolicy(key);
    try {
      let parsedVal = customVal !== undefined ? customVal : editValue;
      if (customVal === undefined && typeof parsedVal === 'string') {
        const t = parsedVal.trim();
        if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
          try {
            parsedVal = JSON.parse(t);
          } catch {}
        }
      }
      const res = await fetch(`/v1/settings/${key}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          value: parsedVal,
          reason: reasonText,
        }),
      });
      if (res.ok) {
        setMessage(`Setting "${key}" updated successfully.`);
        setEditingKey(null);
        setEditReason('');
        fetchSettings();
        fetchAuditLogs();
      } else {
        alert(`Failed to update ${key} (HTTP ${res.status})`);
      }
    } catch {
      alert('Failed to update setting');
    } finally {
      setSavingPolicy(null);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleName.trim()) return;
    try {
      const res = await fetch('/v1/admin/assignment-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: newRuleName.trim(),
          priority: Number(newRulePriority) || 100,
          is_active: true,
          lead_type: newRuleLeadType || null,
          city: newRuleCity.trim() || null,
          locality: newRuleLocality.trim() || null,
          target_type: newRuleTargetType,
          target_role_code: newRuleTargetType === 'ROLE_ROUND_ROBIN' ? newRuleTargetRole : null,
          target_employee_id: newRuleTargetType === 'EMPLOYEE' ? newRuleTargetEmp.trim() || null : null,
        }),
      });
      if (res.ok) {
        setMessage(`Assignment rule "${newRuleName.trim()}" created.`);
        setNewRuleName('');
        setNewRuleCity('');
        setNewRuleLocality('');
        fetchRules();
      } else {
        alert(`Could not create rule (HTTP ${res.status})`);
      }
    } catch {
      alert('Network error creating rule');
    }
  };

  const handleToggleRule = async (rule: AssignmentRuleItem) => {
    const res = await fetch(`/v1/admin/assignment-rules/${rule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ is_active: !rule.is_active }),
    });
    if (res.ok) {
      setMessage(`Rule "${rule.name}" ${!rule.is_active ? 'enabled' : 'disabled'}.`);
      fetchRules();
    }
  };

  const handleDeleteRule = async (rule: AssignmentRuleItem) => {
    if (!confirm(`Delete assignment rule "${rule.name}"?`)) return;
    const res = await fetch(`/v1/admin/assignment-rules/${rule.id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      setMessage(`Rule "${rule.name}" deleted.`);
      fetchRules();
    }
  };

  const categories = ['ALL', ...Array.from(new Set(settings.map((s) => s.category)))];
  const filtered = selectedCategory === 'ALL' ? settings : settings.filter((s) => s.category === selectedCategory);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-5 h-5 text-emerald-500" />
            Owner Settings, Assignment Rules &amp; Audit Ledger
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure number policy, listing limits, 50 km service area, 30-day renewal rules, and lead assignment routing.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'owner_policy', label: 'Owner Policy Decisions' },
              { id: 'assignment_rules', label: `Assignment Rules (${rules.length})` },
              { id: 'all_settings', label: 'All Settings & Audit' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#CE0000] text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <div className="p-3 bg-emerald-50 dark:bg-green-950/80 border border-emerald-200 dark:border-green-700/60 rounded-xl text-emerald-800 dark:text-green-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-green-400 flex-shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* TAB 1: OWNER POLICY DECISIONS */}
      {activeTab === 'owner_policy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Number Policy */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#CE0000]" />
                Number &amp; Privacy Policy
              </h3>
              {canEdit && (
                <button
                  type="button"
                  disabled={savingPolicy === 'number_policy'}
                  onClick={() =>
                    handleSaveSetting('number_policy', numberPolicy, 'Owner updated number & privacy policy')
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#CE0000] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              )}
            </div>
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between gap-3">
                <span>Mask owner phone for unassigned Sales staff</span>
                <input
                  type="checkbox"
                  checked={numberPolicy.mask_owner_phone_for_unassigned_sales}
                  onChange={(e) =>
                    setNumberPolicy((p) => ({ ...p, mask_owner_phone_for_unassigned_sales: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>Mask buyer phone for Channel Partners</span>
                <input
                  type="checkbox"
                  checked={numberPolicy.mask_buyer_phone_for_cp}
                  onChange={(e) => setNumberPolicy((p) => ({ ...p, mask_buyer_phone_for_cp: e.target.checked }))}
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>Allow sellers to hide their phone on portal</span>
                <input
                  type="checkbox"
                  checked={numberPolicy.allow_owner_phone_hide_toggle}
                  onChange={(e) =>
                    setNumberPolicy((p) => ({ ...p, allow_owner_phone_hide_toggle: e.target.checked }))
                  }
                />
              </label>

              {/* Public Portal Number Visibility Switches (Free / Paid / Hidden) */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Public Website Number Visibility
                </p>
                {(
                  [
                    { key: 'rent_pg_phone_visibility', label: 'Rent & PG Owner Number' },
                    { key: 'sale_phone_visibility', label: 'Buy / Sale Owner Number' },
                    { key: 'facilities_phone_visibility', label: 'Facilities Contact Number' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between gap-3">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
                      {(['FREE', 'PAID', 'HIDDEN'] as const).map((mode) => {
                        const active = (numberPolicy[key] || 'FREE') === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={!canEdit}
                            onClick={() =>
                              setNumberPolicy((p) => ({ ...p, [key]: mode }))
                            }
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                              active
                                ? mode === 'FREE'
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : mode === 'PAID'
                                    ? 'bg-amber-500 text-white shadow-xs'
                                    : 'bg-slate-700 text-white shadow-xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {mode === 'FREE' ? 'Free' : mode === 'PAID' ? 'Paid' : 'Hidden'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  WhatsApp Live Test Numbers (comma-separated)
                </label>
                <input
                  type="text"
                  value={numberPolicy.whatsapp_live_test_numbers}
                  onChange={(e) =>
                    setNumberPolicy((p) => ({ ...p, whatsapp_live_test_numbers: e.target.value }))
                  }
                  placeholder="919829001122, 919829003344"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          </div>

          {/* 2. Listing Limits */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-500" />
                Listing &amp; Photo Limits
              </h3>
              {canEdit && (
                <button
                  type="button"
                  disabled={savingPolicy === 'listing_limits'}
                  onClick={() => handleSaveSetting('listing_limits', listingLimits, 'Owner updated listing limits')}
                  className="px-3 py-1.5 rounded-lg bg-[#CE0000] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Free Owner Listings</label>
                <input
                  type="number"
                  min={1}
                  value={listingLimits.free_owner_listings}
                  onChange={(e) => setListingLimits((p) => ({ ...p, free_owner_listings: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Agent Max Listings</label>
                <input
                  type="number"
                  min={1}
                  value={listingLimits.agent_max_listings}
                  onChange={(e) => setListingLimits((p) => ({ ...p, agent_max_listings: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Builder Max Listings</label>
                <input
                  type="number"
                  min={1}
                  value={listingLimits.builder_max_listings}
                  onChange={(e) => setListingLimits((p) => ({ ...p, builder_max_listings: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Max Photos / Listing</label>
                <input
                  type="number"
                  min={1}
                  value={listingLimits.max_photos_per_listing}
                  onChange={(e) => setListingLimits((p) => ({ ...p, max_photos_per_listing: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          {/* 3. Service Area */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-500" />
                Service Area (50 km Region)
              </h3>
              {canEdit && (
                <button
                  type="button"
                  disabled={savingPolicy === 'service_area'}
                  onClick={() =>
                    handleSaveSetting(
                      'service_area',
                      {
                        primary_city: serviceArea.primary_city,
                        radius_km: Number(serviceArea.radius_km) || 50,
                        covered_corridors: serviceArea.covered_corridors
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                      'Owner updated service area'
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#CE0000] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Primary City</label>
                <input
                  type="text"
                  value={serviceArea.primary_city}
                  onChange={(e) => setServiceArea((p) => ({ ...p, primary_city: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">Radius (km)</label>
                <input
                  type="number"
                  min={5}
                  value={serviceArea.radius_km}
                  onChange={(e) => setServiceArea((p) => ({ ...p, radius_km: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Covered Corridors / Towns (comma-separated)
                </label>
                <input
                  type="text"
                  value={serviceArea.covered_corridors}
                  onChange={(e) => setServiceArea((p) => ({ ...p, covered_corridors: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          {/* 4. Renewal Days */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                Listing Validity &amp; Renewal Days
              </h3>
              {canEdit && (
                <button
                  type="button"
                  disabled={savingPolicy === 'renewal_days'}
                  onClick={() => handleSaveSetting('renewal_days', renewalDays, 'Owner updated renewal days policy')}
                  className="px-3 py-1.5 rounded-lg bg-[#CE0000] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Validity Window (Days)
                </label>
                <input
                  type="number"
                  min={7}
                  value={renewalDays.validity_days}
                  onChange={(e) => setRenewalDays((p) => ({ ...p, validity_days: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Reminder Before Expiry (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  value={renewalDays.reminder_days_before_expiry}
                  onChange={(e) =>
                    setRenewalDays((p) => ({ ...p, reminder_days_before_expiry: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <label className="col-span-2 flex items-center justify-between gap-3 pt-1">
                <span>Allow sellers to renew via WhatsApp (&ldquo;RENEW&rdquo; reply)</span>
                <input
                  type="checkbox"
                  checked={renewalDays.allow_whatsapp_renew}
                  onChange={(e) => setRenewalDays((p) => ({ ...p, allow_whatsapp_renew: e.target.checked }))}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ASSIGNMENT RULES */}
      {activeTab === 'assignment_rules' && (
        <div className="space-y-6">
          {canEdit && (
            <form
              onSubmit={handleCreateRule}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#CE0000]" />
                Add Lead Assignment Rule
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                  placeholder="Rule Name (e.g. Neemrana Plots)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  value={newRulePriority}
                  onChange={(e) => setNewRulePriority(Number(e.target.value))}
                  placeholder="Priority (lower runs first)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <select
                  value={newRuleLeadType}
                  onChange={(e) => setNewRuleLeadType(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="">Any Lead Type</option>
                  <option value="BUYER">BUYER</option>
                  <option value="RENT">RENT</option>
                  <option value="PG">PG</option>
                  <option value="SELLER">SELLER</option>
                </select>
                <input
                  type="text"
                  value={newRuleCity}
                  onChange={(e) => setNewRuleCity(e.target.value)}
                  placeholder="City filter (optional)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={newRuleLocality}
                  onChange={(e) => setNewRuleLocality(e.target.value)}
                  placeholder="Locality filter (optional)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <select
                  value={newRuleTargetType}
                  onChange={(e) => setNewRuleTargetType(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="ROLE_ROUND_ROBIN">Role Round-Robin</option>
                  <option value="EMPLOYEE">Specific Employee</option>
                </select>
                {newRuleTargetType === 'ROLE_ROUND_ROBIN' ? (
                  <select
                    value={newRuleTargetRole}
                    onChange={(e) => setNewRuleTargetRole(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="FIELD_EXECUTIVE">Sales (FIELD_EXECUTIVE)</option>
                    <option value="TELECALLER">TELECALLER</option>
                    <option value="SALES_MANAGER">SALES_MANAGER</option>
                    <option value="TEAM_LEAD">TEAM_LEAD</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={newRuleTargetEmp}
                    onChange={(e) => setNewRuleTargetEmp(e.target.value)}
                    placeholder="Employee ID (e.g. EMP-0002)"
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Create Rule
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-4">Priority</th>
                    <th className="p-4">Rule Name</th>
                    <th className="p-4">Criteria</th>
                    <th className="p-4">Target</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rules.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        No assignment rules configured yet.
                      </td>
                    </tr>
                  ) : (
                    rules.map((r) => (
                      <tr key={r.id}>
                        <td className="p-4 font-mono font-bold">{r.priority}</td>
                        <td className="p-4 font-bold text-slate-900 dark:text-white">{r.name}</td>
                        <td className="p-4 text-slate-600 dark:text-slate-400">
                          {[r.lead_type, r.city, r.locality, r.source].filter(Boolean).join(' · ') || 'All Leads'}
                        </td>
                        <td className="p-4 font-mono">
                          {r.target_type}: {r.target_role_code || r.target_employee_id || 'Auto'}
                        </td>
                        <td className="p-4">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => handleToggleRule(r)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                              r.is_active
                                ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                                : 'bg-slate-500/10 text-slate-500 border border-slate-500/20'
                            }`}
                          >
                            {r.is_active ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="p-4 text-right">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(r)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Delete Rule"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ALL RAW SETTINGS & AUDIT */}
      {activeTab === 'all_settings' && (
        <>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  selectedCategory === cat
                    ? 'bg-[#CE0000] text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-4">Key / Parameter</th>
                    <th className="p-4">Description</th>
                    <th className="p-4">Value</th>
                    <th className="p-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                  {filtered.map((setting) => (
                    <tr key={setting.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {setting.key}
                      </td>
                      <td className="p-4 text-slate-600 dark:text-slate-400 max-w-xs">{setting.description}</td>
                      <td className="p-4">
                        {editingKey === setting.key ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                            />
                            <input
                              type="text"
                              placeholder="Mandatory reason for audit..."
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        ) : (
                          <span className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-slate-800 dark:text-slate-200 break-all">
                            {typeof setting.value === 'object' ? JSON.stringify(setting.value) : String(setting.value)}
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        {!canEdit ? (
                          <span className="text-[11px] text-slate-400">Read Only</span>
                        ) : editingKey === setting.key ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => handleSaveSetting(setting.key)}
                              className="px-3 py-1 bg-[#CE0000] hover:bg-[#A60000] text-white font-bold rounded-lg text-xs flex items-center gap-1 shadow-sm"
                            >
                              <Save className="w-3 h-3" /> Save
                            </button>
                            <button
                              onClick={() => setEditingKey(null)}
                              className="px-2 py-1 text-slate-500 hover:text-slate-700 dark:hover:text-white text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingKey(setting.key);
                              setEditValue(typeof setting.value === 'object' ? JSON.stringify(setting.value) : setting.value);
                              setEditReason('');
                            }}
                            className="px-3 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-500" />
              Recent Security Audit Trail (Last 20 Events)
            </h3>
            <div className="space-y-2 text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400 py-2">No audit events recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-blue-500/10 font-mono font-bold text-blue-600 dark:text-blue-400">
                          {log.action}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {log.entity_name}
                          {log.entity_id ? ` (${log.entity_id})` : ''}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          by {log.performed_by_name || log.performed_by || 'System'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Reason: {log.reason || log.new_state?.reason || 'Standard workflow action'}
                      </p>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {log.timestamp || log.created_at ? new Date(log.timestamp || log.created_at).toLocaleString() : '—'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default SettingsEditor;
