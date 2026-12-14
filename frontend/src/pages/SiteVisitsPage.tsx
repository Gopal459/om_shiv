import React, { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin, Bell, CheckCircle2, XCircle, RefreshCw, Plus } from 'lucide-react';

interface SiteVisitItem {
  id: number;
  lead_id: string;
  lead_name: string | null;
  buyer_mobile: string | null;
  property_id: string | null;
  property_title: string | null;
  agent_id: string | null;
  agent_name: string | null;
  scheduled_date: string;
  scheduled_time: string;
  status: string;
  outcome: string | null;
  buyer_reminded: boolean;
  agent_reminded: boolean;
  notes: string | null;
}

export default function SiteVisitsPage() {
  const [items, setItems] = useState<SiteVisitItem[]>([]);
  const [calendar, setCalendar] = useState<Record<string, SiteVisitItem[]>>({});
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'LIST'>('CALENDAR');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [leadId, setLeadId] = useState('');
  const [propertyTitle, setPropertyTitle] = useState('');
  const [agentId, setAgentId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('11:00');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const getHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const fetchVisits = async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/site-visits', { headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to load site visits');
      const data = await res.json();
      setItems(data.items || []);
      setCalendar(data.calendar || {});
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Could not load site visits' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVisits();
  }, []);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadId.trim()) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch('/v1/site-visits', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          lead_id: leadId.trim(),
          property_title: propertyTitle.trim() || undefined,
          agent_id: agentId.trim() || undefined,
          scheduled_date: scheduledDate,
          scheduled_time: scheduledTime,
          notes: notes.trim() || undefined,
          send_reminders: true,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Could not schedule site visit');
      }
      setBanner({ type: 'success', text: 'Site visit scheduled and buyer/agent reminders dispatched.' });
      setLeadId('');
      setPropertyTitle('');
      setNotes('');
      await fetchVisits();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to schedule site visit' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemind = async (id: number) => {
    const res = await fetch(`/v1/site-visits/${id}/remind`, { method: 'POST', headers: getHeaders() });
    if (res.ok) {
      setBanner({ type: 'success', text: 'Buyer and agent reminders sent.' });
      await fetchVisits();
    }
  };

  const handleOutcome = async (id: number, statusVal: 'COMPLETED' | 'NO_SHOW' | 'CANCELLED') => {
    const noteInput = window.prompt(`Outcome notes for ${statusVal}:`, '') || '';
    const res = await fetch(`/v1/site-visits/${id}/outcome`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({ status: statusVal, outcome: statusVal, notes: noteInput }),
    });
    if (res.ok) {
      setBanner({ type: 'success', text: `Site visit marked ${statusVal}.` });
      await fetchVisits();
    }
  };

  const sortedDates = Object.keys(calendar).sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-600" />
            Site Visits &amp; Calendar
          </h1>
          <p className="text-xs text-slate-500">Schedule buyer visits, send reminders, and capture visit outcomes.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('CALENDAR')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              viewMode === 'CALENDAR' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Calendar View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              viewMode === 'LIST' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            List View
          </button>
          <button
            type="button"
            onClick={fetchVisits}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-medium ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      <form
        onSubmit={handleSchedule}
        className="grid grid-cols-1 md:grid-cols-6 gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
      >
        <input
          type="text"
          required
          value={leadId}
          onChange={(e) => setLeadId(e.target.value)}
          placeholder="Lead ID (e.g. OB-2026-000012)"
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
        />
        <input
          type="text"
          value={propertyTitle}
          onChange={(e) => setPropertyTitle(e.target.value)}
          placeholder="Property Title / Code"
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
        />
        <input
          type="text"
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          placeholder="Agent ID (optional)"
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
        />
        <input
          type="date"
          required
          value={scheduledDate}
          onChange={(e) => setScheduledDate(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
        />
        <input
          type="time"
          required
          value={scheduledTime}
          onChange={(e) => setScheduledTime(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> {submitting ? 'Scheduling...' : 'Schedule Visit'}
        </button>
      </form>

      {loading ? (
        <div className="text-xs text-slate-500 p-6">Loading site visits...</div>
      ) : viewMode === 'CALENDAR' ? (
        <div className="space-y-4">
          {sortedDates.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
              No site visits scheduled yet.
            </div>
          )}
          {sortedDates.map((dateStr) => (
            <div key={dateStr} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="text-xs font-bold text-indigo-600 flex items-center gap-1.5">
                <Calendar className="w-4 h-4" /> {dateStr} ({calendar[dateStr].length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {calendar[dateStr].map((v) => (
                  <div key={v.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {v.lead_id} {v.lead_name ? `— ${v.lead_name}` : ''}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">{v.status}</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-slate-500">
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {v.scheduled_time}</span>
                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {v.property_title || v.property_id || 'TBD'}</span>
                      <span>Agent: {v.agent_name}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleRemind(v.id)}
                        className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold flex items-center gap-1"
                      >
                        <Bell className="w-3 h-3" /> Remind ({v.buyer_reminded ? 'Sent' : 'Send'})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOutcome(v.id, 'COMPLETED')}
                        className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Completed
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOutcome(v.id, 'NO_SHOW')}
                        className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold flex items-center gap-1"
                      >
                        <XCircle className="w-3 h-3" /> No-Show
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3">Date / Time</th>
                <th className="p-3">Lead</th>
                <th className="p-3">Property</th>
                <th className="p-3">Agent</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((v) => (
                <tr key={v.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="p-3 font-mono">{v.scheduled_date} {v.scheduled_time}</td>
                  <td className="p-3 font-semibold">{v.lead_id} {v.lead_name ? `(${v.lead_name})` : ''}</td>
                  <td className="p-3">{v.property_title || v.property_id || 'TBD'}</td>
                  <td className="p-3">{v.agent_name}</td>
                  <td className="p-3">{v.status}</td>
                  <td className="p-3 flex gap-1.5">
                    <button type="button" onClick={() => handleRemind(v.id)} className="px-2 py-1 rounded bg-amber-50 text-amber-700">Remind</button>
                    <button type="button" onClick={() => handleOutcome(v.id, 'COMPLETED')} className="px-2 py-1 rounded bg-emerald-50 text-emerald-700">Done</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
