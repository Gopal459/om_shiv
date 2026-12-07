import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Flame,
  Inbox,
  MapPin,
  MessageSquare,
  Phone,
  Snowflake,
  Sun,
  Users,
} from 'lucide-react';

export interface GroupedRequest {
  request_id: string;
  source: 'LEAD' | 'CALLBACK' | 'WEBSITE_INQUIRY' | string;
  lead_id?: string | null;
  callback_id?: number | null;
  inquiry_id?: number | null;
  full_name: string;
  mobile: string;
  lead_type?: string | null;
  property_code?: string | null;
  property_title?: string | null;
  property_locality?: string | null;
  stage?: string | null;
  lead_status?: number | null;
  status_label?: string | null;
  temperature?: string | null;
  rating?: number | null;
  assigned_to?: string | null;
  follow_up_date?: string | null;
  created_at?: string | null;
  last_activity_at?: string | null;
  is_converted?: boolean;
}

export interface CustomerGroup {
  customer_key: string;
  mobile: string;
  full_name: string;
  request_count: number;
  sources: string[];
  properties: Array<{ property_code: string; title?: string | null; locality?: string | null }>;
  stage?: string | null;
  status_label?: string | null;
  temperature?: string | null;
  rating?: number | null;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  follow_up_date?: string | null;
  last_activity_at?: string | null;
  created_at?: string | null;
  requests: GroupedRequest[];
}

interface GroupedLeadsViewProps {
  groups: CustomerGroup[];
  loading?: boolean;
  searchTerm?: string;
  onSelectLead: (leadId: string) => void;
}

const formatMobile = (mobile?: string | null): string => {
  const digits = String(mobile || '').replace(/\D/g, '');
  const last10 = digits.slice(-10);
  if (last10.length !== 10) return mobile || 'Not Provided';
  return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
};

const formatDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(d);
};

const sourceLabel = (source: string): string => {
  if (source === 'LEAD') return 'Lead';
  if (source === 'CALLBACK') return 'Callback';
  if (source === 'WEBSITE_INQUIRY') return 'Website Inquiry';
  return source;
};

const sourceBadgeClass = (source: string): string => {
  if (source === 'LEAD') return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300';
  if (source === 'CALLBACK') return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
  return 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
};

const TemperatureBadge: React.FC<{ value?: string | null }> = ({ value }) => {
  if (value === 'HOT') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500 text-white">
        <Flame className="w-2.5 h-2.5" /> Hot
      </span>
    );
  }
  if (value === 'WARM') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500 text-white">
        <Sun className="w-2.5 h-2.5" /> Warm
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-500 text-white">
      <Snowflake className="w-2.5 h-2.5" /> Cold
    </span>
  );
};

export const GroupedLeadsView: React.FC<GroupedLeadsViewProps> = ({
  groups,
  loading = false,
  searchTerm = '',
  onSelectLead,
}) => {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((group) => {
      const haystack = [
        group.full_name,
        group.mobile,
        group.assigned_to_name,
        ...group.properties.flatMap((p) => [p.property_code, p.title, p.locality]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [groups, searchTerm]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-sm text-slate-400">
        Loading customer groups...
      </div>
    );
  }

  if (filtered.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-12 text-center space-y-2">
        <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No customer groups found</p>
        <p className="text-xs text-slate-400">
          Try another search or create a new lead request.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950/70 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 font-bold">
            <tr>
              <th className="p-3 w-8" />
              <th className="p-3">Customer</th>
              <th className="p-3">Requests</th>
              <th className="p-3">Properties Interested</th>
              <th className="p-3">Status</th>
              <th className="p-3">Assigned</th>
              <th className="p-3">Next Follow-up</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((group) => {
              const expanded = expandedKey === group.customer_key;
              const otherRequests = group.requests.filter(
                (r) => r.source !== 'LEAD' || r.lead_id
              );
              return (
                <React.Fragment key={group.customer_key}>
                  <tr
                    onClick={() => setExpandedKey(expanded ? null : group.customer_key)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="p-3 text-slate-400">
                      {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900 dark:text-white">{group.full_name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{formatMobile(group.mobile)}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {group.sources.map((source) => (
                          <span
                            key={source}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${sourceBadgeClass(source)}`}
                          >
                            {sourceLabel(source)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#291BB0]/10 text-[#291BB0] dark:text-indigo-300 text-[11px] font-bold">
                        <LayersIcon />
                        {group.request_count} request{group.request_count === 1 ? '' : 's'}
                      </span>
                    </td>
                    <td className="p-3 max-w-xs">
                      <div className="flex flex-wrap gap-1">
                        {group.properties.length === 0 ? (
                          <span className="text-slate-400 italic">General requirement</span>
                        ) : (
                          group.properties.slice(0, 3).map((p) => (
                            <span
                              key={p.property_code}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold"
                              title={p.title || p.property_code}
                            >
                              <Building2 className="w-3 h-3 text-sky-500" />
                              {p.property_code}
                            </span>
                          ))
                        )}
                        {group.properties.length > 3 && (
                          <span className="text-[10px] font-bold text-slate-400">
                            +{group.properties.length - 3} more
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="space-y-1">
                        <TemperatureBadge value={group.temperature} />
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {group.status_label || 'New'}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">
                      {group.assigned_to_name || 'Unassigned'}
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">
                      {formatDate(group.follow_up_date)}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <a
                          href={`tel:${group.mobile}`}
                          title="Call customer"
                          className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={`https://wa.me/${String(group.mobile).replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          title="WhatsApp customer"
                          className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setExpandedKey(expanded ? null : group.customer_key)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                          title="View all requests"
                        >
                          <Inbox className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="bg-slate-50/60 dark:bg-slate-950/40">
                      <td />
                      <td colSpan={7} className="p-3">
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                          <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              All requests for this customer
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {otherRequests.length} source record{otherRequests.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                            {group.requests.map((request) => (
                              <div
                                key={`${request.source}-${request.request_id}`}
                                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${sourceBadgeClass(request.source)}`}
                                  >
                                    {sourceLabel(request.source)}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono font-bold text-slate-900 dark:text-white text-[11px]">
                                        {request.request_id}
                                      </span>
                                      {request.property_code ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                                          <Building2 className="w-3 h-3" />
                                          {request.property_code}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-slate-400 italic">General requirement</span>
                                      )}
                                      <TemperatureBadge value={request.temperature} />
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                      {request.property_title && <span>{request.property_title}</span>}
                                      {request.property_locality && (
                                        <span className="inline-flex items-center gap-1">
                                          <MapPin className="w-3 h-3" />
                                          {request.property_locality}
                                        </span>
                                      )}
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {request.follow_up_date
                                          ? `Follow-up ${formatDate(request.follow_up_date)}`
                                          : 'No follow-up'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    {request.status_label || 'New'}
                                  </span>
                                  {request.lead_id ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectLead(request.lead_id as string)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#291BB0] hover:bg-[#1f138e] text-white text-[10px] font-bold"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      Open Lead
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 italic">Not converted</span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="text-[11px] text-slate-400 flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-800">
        <span>
          Showing {filtered.length} customer group{filtered.length === 1 ? '' : 's'}
        </span>
        <span>Grouped by mobile number</span>
      </div>
    </div>
  );
};

const LayersIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="m12 2 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </svg>
);

export default GroupedLeadsView;
