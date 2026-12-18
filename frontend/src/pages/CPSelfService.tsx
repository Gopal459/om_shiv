import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  PlusCircle,
  Building2,
  Wallet,
  RefreshCw,
  Clock,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';

interface CpDashboardData {
  partner: {
    id: number;
    partner_code: string;
    cp_type: string;
    cp_status: string;
    access_level: string;
  };
  clients: Array<{
    lead_id: string;
    name: string;
    mobile_masked: string;
    stage: string;
    valid_till: string | null;
  }>;
  listings: Array<{
    propertyid_no: string;
    title: string | null;
    verified_status: number;
    is_active: number;
  }>;
  payouts: Array<{
    payout_code: string;
    amount: number;
    status: string;
    clawback_flag: boolean;
    due_date: string | null;
  }>;
}

export const CPSelfService: React.FC = () => {
  const [data, setData] = useState<CpDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Client registration form
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientNote, setClientNote] = useState('');
  const [submittingClient, setSubmittingClient] = useState(false);

  // Listing submission form
  const [propTitle, setPropTitle] = useState('');
  const [propPrice, setPropPrice] = useState('');
  const [propLocality, setPropLocality] = useState('');
  const [propType, setPropType] = useState<number>(2);
  const [submittingProp, setSubmittingProp] = useState(false);

  const fetchMe = async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/cp/me', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || `Failed to load CP Portal (HTTP ${res.status})`);
      }
      setData(await res.json());
    } catch (e: any) {
      setError(e.message || 'Unable to load Channel Partner portal');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMe();
  }, []);

  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmittingClient(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/cp/clients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          full_name: clientName,
          mobile: clientPhone,
          requirement: clientNote || undefined,
          consent_flag: true,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.already_registered || body?.registered === false) {
        throw new Error(
          body?.message || body?.detail || `Failed to register client (HTTP ${res.status})`
        );
      }
      setSuccess(`Client registered (${body.lead_id || 'OK'})!`);
      setClientName('');
      setClientPhone('');
      setClientNote('');
      fetchMe();
    } catch (e: any) {
      setError(e.message || 'Error registering client');
    } finally {
      setSubmittingClient(false);
    }
  };

  const handleExtendClient = async (leadId: string) => {
    setError('');
    setSuccess('');
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch(`/v1/cp/clients/${encodeURIComponent(leadId)}/extend`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.detail || `Failed to extend validity (HTTP ${res.status})`);
      }
      setSuccess(`Extended protection validity for ${leadId}!`);
      fetchMe();
    } catch (e: any) {
      setError(e.message || 'Error extending client validity');
    }
  };

  const handlePostListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmittingProp(true);
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/cp/listings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          project_name: propTitle,
          expected_price: Number(propPrice) || 0,
          sublocality_address: propLocality,
          property_type: propType,
          looking_type: 1,
          looking_subcat_type: 1,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.detail || `Failed to submit listing (HTTP ${res.status})`);
      }
      setSuccess(`Property listing submitted (${body.propertyid_no || 'OK'})!`);
      setPropTitle('');
      setPropPrice('');
      setPropLocality('');
      fetchMe();
    } catch (e: any) {
      setError(e.message || 'Error submitting listing');
    } finally {
      setSubmittingProp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" /> Channel Partner Self-Service Portal
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {data?.partner ? `Partner ${data.partner.partner_code}` : 'Partner Self-Service'}
          </h1>
          {data?.partner && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Type: <span className="font-semibold">{data.partner.cp_type}</span> · Status:{' '}
              <span className="font-semibold">{data.partner.cp_status}</span> · Access:{' '}
              <span className="font-semibold">{data.partner.access_level}</span>
            </p>
          )}
        </div>
        <button
          onClick={fetchMe}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-sm font-medium">
          {success}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Register Client */}
            <form
              onSubmit={handleRegisterClient}
              className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <UserCheck className="w-5 h-5 text-emerald-500" /> Register Protected Client
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Client Full Name"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                />
                <input
                  required
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="10-digit Mobile"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
              <input
                value={clientNote}
                onChange={(e) => setClientNote(e.target.value)}
                placeholder="Requirement note (e.g., 3 BHK in Vaishali Nagar)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
              />
              <button
                type="submit"
                disabled={submittingClient}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" /> {submittingClient ? 'Registering...' : 'Register Client'}
              </button>
            </form>

            {/* Submit Listing */}
            <form
              onSubmit={handlePostListing}
              className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <Building2 className="w-5 h-5 text-indigo-500" /> Submit Property Listing
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={propTitle}
                  onChange={(e) => setPropTitle(e.target.value)}
                  placeholder="Project / Property Title"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                />
                <input
                  required
                  type="number"
                  value={propPrice}
                  onChange={(e) => setPropPrice(e.target.value)}
                  placeholder="Expected Price (INR)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={propLocality}
                  onChange={(e) => setPropLocality(e.target.value)}
                  placeholder="Locality / Address"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                />
                <select
                  value={propType}
                  onChange={(e) => setPropType(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                >
                  <option value={2}>Sale</option>
                  <option value={1}>Rent</option>
                  <option value={3}>PG</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submittingProp}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" /> {submittingProp ? 'Submitting...' : 'Submit Listing'}
              </button>
            </form>
          </div>

          {/* Clients Table */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-bold text-slate-900 dark:text-white">My Registered Clients ({data.clients.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4">Lead ID</th>
                    <th className="py-2 pr-4">Client Name</th>
                    <th className="py-2 pr-4">Mobile (Masked)</th>
                    <th className="py-2 pr-4">Stage</th>
                    <th className="py-2 pr-4">Valid Till</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clients.map((c) => (
                    <tr key={c.lead_id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2.5 pr-4 font-mono">{c.lead_id}</td>
                      <td className="py-2.5 pr-4 font-semibold">{c.name}</td>
                      <td className="py-2.5 pr-4 font-mono">{c.mobile_masked}</td>
                      <td className="py-2.5 pr-4">{c.stage}</td>
                      <td className="py-2.5 pr-4">{c.valid_till ? new Date(c.valid_till).toLocaleDateString('en-IN') : '—'}</td>
                      <td className="py-2.5">
                        <button
                          onClick={() => handleExtendClient(c.lead_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold"
                        >
                          <Clock className="w-3 h-3" /> Extend
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.clients.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-400">
                        No clients registered yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Listings & Payouts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="font-bold text-slate-900 dark:text-white">My Submitted Listings ({data.listings.length})</h2>
              <div className="space-y-2 text-xs">
                {data.listings.map((l) => (
                  <div key={l.propertyid_no} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <div>
                      <div className="font-semibold">{l.title || l.propertyid_no}</div>
                      <div className="text-slate-400 font-mono">{l.propertyid_no}</div>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 font-semibold">
                      {l.verified_status === 1 && l.is_active === 1 ? 'Live' : l.verified_status === 1 ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                ))}
                {data.listings.length === 0 && <p className="text-slate-400">No listings submitted yet.</p>}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-500" /> My Payouts ({data.payouts.length})
              </h2>
              <div className="space-y-2 text-xs">
                {data.payouts.map((p) => (
                  <div key={p.payout_code} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <div>
                      <div className="font-semibold font-mono">{p.payout_code}</div>
                      <div className="text-slate-400">₹{p.amount.toLocaleString('en-IN')}</div>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 font-semibold">{p.status}</span>
                  </div>
                ))}
                {data.payouts.length === 0 && <p className="text-slate-400">No payouts recorded yet.</p>}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default CPSelfService;
