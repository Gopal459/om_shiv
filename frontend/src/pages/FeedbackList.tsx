import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, MessageSquareHeart, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';

interface FeedbackItem {
  feedback_id: number;
  mobile: string;
  email_id: string;
  rating: string;
  message: string;
  created_date: string | null;
  modified_date: string | null;
}

const RATING_BADGE: Record<string, string> = {
  Awesome: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  Good: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  'Needs Improvement': 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
};

export const FeedbackList: React.FC = () => {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackItem | null>(null);

  const fetchFeedbacks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/v1/admin/feedback', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to load verified feedbacks');
      const data = await res.json();
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err: any) {
      setError(err.message || 'Unable to load feedbacks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFeedbacks();
  }, [fetchFeedbacks]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.mobile.toLowerCase().includes(q) ||
        item.email_id.toLowerCase().includes(q) ||
        item.rating.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q)
    );
  }, [items, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#CE0000] to-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
            <MessageSquareHeart className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Information / Read-Only Registry
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold border border-emerald-500/20">
                <ShieldCheck className="w-3 h-3" /> OTP Verified Only
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              User Feedback ({filteredItems.length})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Showing OTP-verified website &amp; app user feedbacks ordered latest-first.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchFeedbacks}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Search Bar & Read-Only Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by mobile, email, rating, or message..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            Showing {filteredItems.length} of {items.length} verified records
          </span>
        </div>

        {error && (
          <div className="m-5 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-12 text-center text-xs font-semibold text-slate-400">
            Loading verified feedbacks...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No OTP-verified user feedbacks found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] table-fixed text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="w-16 px-4 py-3.5 font-bold">S.No</th>
                  <th className="w-32 px-4 py-3.5 font-bold">Mobile</th>
                  <th className="w-48 px-4 py-3.5 font-bold">Email Id</th>
                  <th className="w-36 px-4 py-3.5 font-bold">Rating</th>
                  <th className="px-4 py-3.5 font-bold">Message</th>
                  <th className="w-44 px-4 py-3.5 font-bold">Date / Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredItems.map((item, idx) => {
                  const isLong = item.message.length > 140 || item.message.split('\n').length > 3;
                  return (
                    <tr
                      key={item.feedback_id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-4 py-4 font-bold text-slate-500 dark:text-slate-400 align-top whitespace-nowrap">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-4 font-mono font-bold text-slate-800 dark:text-slate-200 align-top whitespace-nowrap">
                        {item.mobile}
                      </td>
                      <td className="px-4 py-4 font-medium text-slate-700 dark:text-slate-300 align-top break-all">
                        {item.email_id}
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            RATING_BADGE[item.rating] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {item.rating}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-slate-700 dark:text-slate-300 align-top">
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed line-clamp-3">
                          {item.message}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            onClick={() => setSelectedFeedback(item)}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#CE0000] dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View Full Message</span>
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-4 text-slate-500 dark:text-slate-400 align-top whitespace-nowrap">
                        {item.modified_date
                          ? new Date(item.modified_date).toLocaleString('en-IN')
                          : item.created_date
                          ? new Date(item.created_date).toLocaleString('en-IN')
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Feedback Message Modal */}
      {selectedFeedback && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedFeedback(null)}
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                    RATING_BADGE[selectedFeedback.rating] ||
                    'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {selectedFeedback.rating}
                </span>
                <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                  {selectedFeedback.mobile}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFeedback(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="break-all font-medium">{selectedFeedback.email_id}</span>
                <span className="whitespace-nowrap">
                  {selectedFeedback.modified_date
                    ? new Date(selectedFeedback.modified_date).toLocaleString('en-IN')
                    : selectedFeedback.created_date
                    ? new Date(selectedFeedback.created_date).toLocaleString('en-IN')
                    : '—'}
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 max-h-[55vh] overflow-y-auto">
                <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                  {selectedFeedback.message}
                </p>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedFeedback(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeedbackList;
