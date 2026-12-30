import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import { AssigneeOption, LinkedPropertySummary, authHeaders } from '../../types/websiteForms';
import { getStoredUser, hasAnyPermission } from '../../utils/permissions';

interface WebsiteInquiryItem {
  id: number;
  inquiry_type: string;
  full_name: string;
  mobile: string;
  email?: string | null;
  details?: string | Record<string, unknown> | null;
  related_property_code?: string | null;
  linked_property?: LinkedPropertySummary | null;
  is_converted: boolean;
  converted_lead_id?: string | null;
  created_at: string;
}

interface WebsiteInquiriesPanelProps {
  assignees: AssigneeOption[];
}

export const WebsiteInquiriesPanel: React.FC<WebsiteInquiriesPanelProps> = ({ assignees }) => {
  const [items, setItems] = useState<WebsiteInquiryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'converted'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [convertingId, setConvertingId] = useState<number | null>(null);
  const [selectedAssignee, setSelectedAssignee] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const canConvertInquiry = hasAnyPermission(getStoredUser(), [
    ['website_forms', 'convert_inquiry'],
    ['website_forms', 'convert'],
    ['website_forms', 'manage'],
  ]);

  const fetchInquiries = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '100',
      });
      if (statusFilter === 'pending') qs.set('is_converted', 'false');
      else if (statusFilter === 'converted') qs.set('is_converted', 'true');
      if (typeFilter) qs.set('inquiry_type', typeFilter);
      const res = await fetch(`/v1/crm/inquiries?${qs.toString()}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data) ? data : []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  const handleConvert = async (inq: WebsiteInquiryItem) => {
    setConvertingId(inq.id);
    setStatusMsg(null);
    try {
      const res = await fetch(`/v1/crm/inquiries/${inq.id}/convert-to-lead`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          assigned_to: selectedAssignee || (assignees[0]?.employee_id ?? null),
          notes: `Converted from website ${inq.inquiry_type} inquiry`,
        }),
      });
      if (res.ok) {
        const lead = await res.json();
        setStatusMsg(`Converted "${inq.full_name}" into Lead ${lead.lead_id || ''}`);
        await fetchInquiries();
      } else {
        setStatusMsg('Could not convert inquiry to lead.');
      }
    } catch {
      setStatusMsg('Network error converting inquiry.');
    } finally {
      setConvertingId(null);
    }
  };

  const formatDetails = (details: WebsiteInquiryItem['details']): string | null => {
    if (!details) return null;
    if (typeof details === 'string') return details;
    if (typeof details === 'object') {
      const entries = Object.entries(details)
        .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
        .map(([k, v]) => {
          const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
          return k === 'message' ? val : `${k.replace(/_/g, ' ')}: ${val}`;
        });
      return entries.length > 0 ? entries.join(' • ') : null;
    }
    return String(details);
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#CE0000]" />
            Contact &amp; Website Inquiries
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct inquiries from Contact Us, Services, Property Leads, and Franchise requests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          >
            <option value="">All Types</option>
            <option value="CONTACT">Contact Page</option>
            <option value="PROPERTY_LEAD">Property Lead</option>
            <option value="SERVICE">All Services & Facilities</option>
            <option value="SERVICE_LOAN">Home Loan Service</option>
            <option value="SERVICE_LEGAL">Legal / RERA Service</option>
            <option value="SERVICE_FACILITY">Facilities Booking</option>
            <option value="NEWSLETTER">Newsletter</option>
            <option value="OWNER_LISTING">Owner Listing</option>
            <option value="FRANCHISEE_REQUEST">Franchise Request</option>
          </select>
          <button
            type="button"
            onClick={() =>
              setStatusFilter((s) => (s === 'all' ? 'pending' : s === 'pending' ? 'converted' : 'all'))
            }
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              statusFilter === 'converted'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : statusFilter === 'pending'
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {statusFilter === 'all'
              ? 'All Status'
              : statusFilter === 'converted'
                ? 'Converted'
                : 'Pending'}
          </button>
          <button
            type="button"
            onClick={fetchInquiries}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 cursor-pointer"
            title="Refresh inquiries"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="p-4">
        {loading ? (
          <div className="text-xs text-slate-500 py-8 text-center">Loading website inquiries...</div>
        ) : items.length === 0 ? (
          <div className="text-xs text-slate-500 py-8 text-center">
            No inquiries found.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((inq) => (
              <div
                key={inq.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#CE0000]/10 text-[#CE0000] text-[10px] font-extrabold uppercase">
                      {inq.inquiry_type}
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {inq.full_name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(inq.created_at).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-[#CE0000]" />
                      {inq.mobile}
                    </span>
                    {inq.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {inq.email}
                      </span>
                    )}
                  </div>
                  {inq.linked_property && (
                    <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/70 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {inq.linked_property.thumbnail ? (
                          <img
                            src={inq.linked_property.thumbnail}
                            alt={inq.linked_property.title}
                            className="w-12 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-10 rounded-lg bg-rose-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4 text-[#CE0000]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-[#CE0000] dark:text-rose-300">
                              {inq.linked_property.propertyid_no}
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {inq.linked_property.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                            {inq.linked_property.expected_price > 0 && (
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {inq.linked_property.expected_price >= 10_000_000
                                  ? `₹ ${Number((inq.linked_property.expected_price / 10_000_000).toFixed(2))} Crore`
                                  : inq.linked_property.expected_price >= 100_000
                                  ? `₹ ${Number((inq.linked_property.expected_price / 100_000).toFixed(2))} Lakh`
                                  : `₹ ${inq.linked_property.expected_price.toLocaleString('en-IN')}`}
                              </span>
                            )}
                            {inq.linked_property.location && <span>• {inq.linked_property.location}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to={`/properties/${inq.linked_property.property_id}/edit`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-[10.5px] font-bold"
                        >
                          <Building2 className="w-3 h-3" />
                          CRM
                        </Link>
                        {inq.linked_property.public_url && (
                          <a
                            href={inq.linked_property.public_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-[10.5px] font-bold"
                          >
                            <ExternalLink className="w-3 h-3 text-[#CE0000]" />
                            Website
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                  {formatDetails(inq.details) && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                      {formatDetails(inq.details)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!inq.is_converted ? (
                    canConvertInquiry ? (
                      <>
                        {assignees.length > 0 && (
                          <select
                            value={selectedAssignee}
                            onChange={(e) => setSelectedAssignee(e.target.value)}
                            className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                          >
                            <option value="">Auto-assign</option>
                            {assignees.map((a) => (
                              <option key={a.employee_id} value={a.employee_id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={convertingId === inq.id}
                          onClick={() => handleConvert(inq)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {convertingId === inq.id ? 'Converting...' : 'Convert to Lead'}
                        </button>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-semibold">
                        View Only
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                      <ArrowRight className="w-3.5 h-3.5" />
                      Lead {inq.converted_lead_id || 'Created'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
