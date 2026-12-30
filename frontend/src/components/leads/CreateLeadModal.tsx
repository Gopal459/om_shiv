import React, { useEffect, useState } from 'react';
import { X, UserPlus, AlertCircle, UserCheck, Users } from 'lucide-react';

interface AssigneeOption {
  employee_id: string;
  name: string;
  role_name?: string | null;
}

interface CreateLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultType?: string;
}

const LEAD_SOURCES = [
  { id: 1, name: 'Website Inbound Inquiry' },
  { id: 2, name: 'Builder Project Landing' },
  { id: 3, name: 'Franchisee / Agent Direct' },
  { id: 4, name: 'Request a Callback Form' },
  { id: 5, name: 'Report a Problem Form' },
  { id: 6, name: 'Bulk CSV / Portal Import' },
  { id: 7, name: 'Newspaper Advertisement' },
  { id: 8, name: 'Facebook Ad Campaign' },
  { id: 9, name: 'Google Search Ad' },
  { id: 10, name: 'Poster & Hoarding' },
  { id: 11, name: 'Direct Incoming Call' },
  { id: 12, name: 'Office Walk-in' },
  { id: 13, name: 'YouTube Channel' },
  { id: 14, name: 'Instagram Reel / Post' },
  { id: 15, name: 'WhatsApp Business' },
  { id: 16, name: 'Referral / Channel Partner' },
  { id: 17, name: 'MagicBricks Sync' },
  { id: 18, name: '99acres Sync' },
  { id: 19, name: 'Housing.com Sync' },
  { id: 20, name: 'SMS Marketing Blast' },
  { id: 21, name: 'Email Newsletter' },
  { id: 22, name: 'Property Expo / Exhibition' },
  { id: 23, name: 'Telecaller Cold Outreach' },
  { id: 24, name: 'Other Inbound Source' },
];

export const CreateLeadModal: React.FC<CreateLeadModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  defaultType = 'BUY',
}) => {
  const [leadType, setLeadType] = useState<string>(defaultType.toUpperCase());
  const [customerType, setCustomerType] = useState<'USER' | 'INVESTOR' | 'BROKER'>('USER');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [referenceType, setReferenceType] = useState<'' | 'Client' | 'Relative' | 'Employee'>('');
  const [referByName, setReferByName] = useState('');
  const [referByMobile, setReferByMobile] = useState('');
  const [contactName, setContactName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [leadSourceId, setLeadSourceId] = useState<number>(1);
  const showReferenceDetails = leadSourceId === 16;
  type BudgetUnit = 'Lakh' | 'Crore' | 'Thousand' | 'Rupees';
  const BUDGET_UNIT_MULTIPLIER: Record<BudgetUnit, number> = {
    Crore: 10000000,
    Lakh: 100000,
    Thousand: 1000,
    Rupees: 1,
  };
  const [dealPrice, setDealPrice] = useState('');
  const [budgetUnit, setBudgetUnit] = useState<BudgetUnit>(
    defaultType.toUpperCase() === 'BUY' ? 'Lakh' : 'Thousand'
  );
  const [leadRemark, setLeadRemark] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const computedBudgetRupees = (() => {
    const num = parseFloat(dealPrice);
    if (!dealPrice.trim() || !Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * BUDGET_UNIT_MULTIPLIER[budgetUnit]);
  })();

  const formattedBudgetPreview = (() => {
    if (computedBudgetRupees <= 0) return '';
    if (computedBudgetRupees >= 10000000) {
      return `₹ ${Number((computedBudgetRupees / 10000000).toFixed(2))} Crore`;
    }
    if (computedBudgetRupees >= 100000) {
      return `₹ ${Number((computedBudgetRupees / 100000).toFixed(2))} Lakh`;
    }
    return `₹ ${computedBudgetRupees.toLocaleString('en-IN')}`;
  })();

  useEffect(() => {
    const nextType = defaultType.toUpperCase();
    setLeadType(nextType);
    setBudgetUnit(nextType === 'BUY' ? 'Lakh' : 'Thousand');
  }, [defaultType]);

  useEffect(() => {
    if (!dealPrice.trim()) {
      setBudgetUnit(leadType === 'BUY' ? 'Lakh' : 'Thousand');
    }
  }, [leadType]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadAssignees = async () => {
      try {
        const token = localStorage.getItem('access_token');
        const res = await fetch('/v1/leads/assignees', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && !cancelled) {
          const rows = await res.json();
          if (Array.isArray(rows)) setAssignees(rows);
        }
      } catch {
        // Non-blocking fallback to Unassigned desk option
      }
    };
    loadAssignees();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const resetForm = () => {
    setLeadType(defaultType.toUpperCase());
    setCustomerType('USER');
    setAssignedTo('');
    setReferenceType('');
    setReferByName('');
    setReferByMobile('');
    setContactName('');
    setMobile('');
    setEmail('');
    setAddress('');
    setPropertyAddress('');
    setLeadSourceId(1);
    setDealPrice('');
    setBudgetUnit(defaultType.toUpperCase() === 'BUY' ? 'Lakh' : 'Thousand');
    setLeadRemark('');
    setError('');
  };

  const handleClose = () => {
    if (loading) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!contactName.trim()) {
      setError('Customer name is required');
      return;
    }
    if (!mobile.trim() || mobile.replace(/\D/g, '').length < 10) {
      setError('Please provide a valid 10-digit mobile number');
      return;
    }

    setLoading(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/leads/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          contact_name: contactName.trim(),
          mobile: mobile.trim(),
          email: email.trim() || null,
          address: address.trim() || null,
          lead_type: leadType,
          customer_type: customerType,
          assigned_to: assignedTo || null,
          lead_source_id: leadSourceId,
          rating: 3,
          indv_property_address: propertyAddress.trim() || null,
          lead_remark: leadRemark.trim() || null,
          deal_final_price: computedBudgetRupees,
          reference_type: showReferenceDetails ? referenceType || null : null,
          refer_by_name: showReferenceDetails ? referByName.trim() || null : null,
          refer_by_mobile: showReferenceDetails ? referByMobile.trim() || null : null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to create lead');
      }

      resetForm();
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Network error creating lead');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#CE0000]/10 text-[#CE0000] dark:text-indigo-300 border border-[#CE0000]/20">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Create New Inbound Lead
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manual intake for walk-ins, direct phone inquiries & campaigns
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Property Type Tabs (Buy, Rent, PG) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Property Transaction Type *
            </label>
            <div className="grid grid-cols-3 gap-2">
              {['BUY', 'RENT', 'PG'].map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setLeadType(type)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                    leadType === type
                      ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {type === 'BUY' ? 'Buyer' : type === 'RENT' ? 'Rent Property' : 'Paying Guest (PG)'}
                </button>
              ))}
            </div>
          </div>

          {/* Customer Type & Assign Staff */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Customer Type *
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['USER', 'INVESTOR', 'BROKER'] as const).map((ctype) => (
                  <button
                    key={ctype}
                    type="button"
                    onClick={() => setCustomerType(ctype)}
                    className={`py-2.5 rounded-xl text-xs font-bold transition-all border ${
                      customerType === ctype
                        ? 'bg-[#CE0000] text-white border-[#CE0000] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {ctype === 'USER' ? 'User' : ctype === 'INVESTOR' ? 'Investor' : 'Broker'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white mb-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#CE0000] dark:text-indigo-400" />
                <span>Assign Staff</span>
                <span className="text-[10px] font-semibold text-slate-400">(Optional)</span>
              </label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#CE0000]/30 dark:border-indigo-500/40 bg-indigo-50/40 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30 focus:border-[#CE0000]"
              >
                <option value="">Om Shiv Central Desk (Unassigned)</option>
                {assignees.map((emp) => (
                  <option key={emp.employee_id} value={emp.employee_id}>
                    {emp.name} ({emp.role_name || emp.employee_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Customer Name & Mobile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Client Full Name *
              </label>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g. Ramesh Chandra Sharma"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                10-Digit Mobile Number *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">+91</span>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="9829012345"
                  className="w-full pl-11 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {/* Email & Client Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ramesh@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Client Address / City
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Alwar / Jaipur"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>
          </div>

          {/* Lead Source (24 Options) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Lead Source (24 Configured Channels)
            </label>
            <select
              value={leadSourceId}
              onChange={(e) => setLeadSourceId(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            >
              {LEAD_SOURCES.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.id}. {src.name}
                </option>
              ))}
            </select>
          </div>

          {/* Property Requirement & Budget */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Interested Property / Locality Requirement
              </label>
              <input
                type="text"
                value={propertyAddress}
                onChange={(e) => setPropertyAddress(e.target.value)}
                placeholder="e.g. 2 BHK Flat in Vaishali Nagar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Budget
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-rose-500">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={dealPrice}
                    onChange={(e) => setDealPrice(e.target.value)}
                    placeholder={
                      budgetUnit === 'Lakh'
                        ? 'e.g. 45'
                        : budgetUnit === 'Crore'
                        ? 'e.g. 3 or 0.45'
                        : budgetUnit === 'Thousand'
                        ? 'e.g. 15'
                        : 'e.g. 4500000'
                    }
                    className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
                <select
                  value={budgetUnit}
                  onChange={(e) => setBudgetUnit(e.target.value as BudgetUnit)}
                  className="px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                >
                  <option value="Lakh">Lakh</option>
                  <option value="Crore">Crore</option>
                  <option value="Thousand">Thousand</option>
                  <option value="Rupees">₹ Exact</option>
                </select>
              </div>
              {computedBudgetRupees > 0 ? (
                <p className="mt-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  {formattedBudgetPreview}{' '}
                  <span className="font-mono font-medium text-slate-400">
                    (₹ {computedBudgetRupees.toLocaleString('en-IN')})
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-[10.5px] text-slate-400">
                  e.g. 45 + Lakh = ₹ 45 Lakh, 3 + Crore = ₹ 3 Crore
                </p>
              )}
            </div>
          </div>

          {/* Reference Details (Shown only for 16. Referral / Channel Partner) */}
          {showReferenceDetails && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              <Users className="w-3.5 h-3.5 text-[#CE0000] dark:text-indigo-400" />
              <span>Reference Details (Optional)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Reference Type
                </label>
                <select
                  value={referenceType}
                  onChange={(e) =>
                    setReferenceType(e.target.value as '' | 'Client' | 'Relative' | 'Employee')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
                >
                  <option value="">Select Type...</option>
                  <option value="Client">Client</option>
                  <option value="Relative">Relative</option>
                  <option value="Employee">Employee</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Reference Name
                </label>
                <input
                  type="text"
                  value={referByName}
                  onChange={(e) => setReferByName(e.target.value)}
                  placeholder="e.g. Suresh Sharma"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Reference Mobile
                </label>
                <input
                  type="tel"
                  value={referByMobile}
                  onChange={(e) => setReferByMobile(e.target.value)}
                  placeholder="e.g. 9829012345"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
                />
              </div>
            </div>
          </div>
          )}

          {/* Remarks */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Initial Remarks & Call Notes
            </label>
            <textarea
              rows={3}
              value={leadRemark}
              onChange={(e) => setLeadRemark(e.target.value)}
              placeholder="Client looking for immediate possession, financing needed..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold shadow-md shadow-[#CE0000]/20 transition-all disabled:opacity-50 flex items-center gap-2"
            >
              {loading ? 'Creating Lead...' : 'Create & Assign Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
