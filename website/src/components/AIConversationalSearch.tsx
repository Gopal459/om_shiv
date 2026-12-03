'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bot, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import {
  aiSearchProperties,
  type AISearchResponse,
  type AISearchUnderstoodState,
} from '@/lib/api';

export interface AdvisorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestions?: string[];
  question?: string | null;
  totalFound?: number;
  readyForSearch?: boolean;
  redirectUrl?: string | null;
  actionLabel?: string | null;
}

interface AIConversationalSearchProps {
  initialQuery?: string;
  initialResponse?: AISearchResponse | null;
  activeTab?: string;
  onResultsUpdate: (res: AISearchResponse) => void;
  onClose?: () => void;
}

function formatBudgetShort(amount?: number | null): string | null {
  if (!amount || amount <= 0) return null;
  if (amount >= 10_000_000) {
    const cr = (amount / 10_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `₹${cr} Cr`;
  }
  if (amount >= 100_000) {
    const lakh = (amount / 100_000).toFixed(2).replace(/\.?0+$/, '');
    return `₹${lakh} Lakh`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function AIConversationalSearch({
  initialQuery = '',
  initialResponse = null,
  activeTab,
  onResultsUpdate,
  onClose,
}: AIConversationalSearchProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<AdvisorMessage[]>(() => {
    const base: AdvisorMessage[] = [
      {
        id: 'welcome',
        role: 'assistant',
        content:
          "Hi! 👋 I'm your AlwarMap property advisor. Tell me what kind of property you're looking for. You can describe it in your own words.",
        suggestions: initialQuery
          ? []
          : ['2 BHK flat in Tijara Road', '3 BHK under ₹80 Lakh', 'Rent flat in Alwar', 'Plot in Tapukara'],
      },
    ];
    if (initialQuery.trim() && initialResponse) {
      base.push({
        id: 'init-user',
        role: 'user',
        content: initialQuery.trim(),
      });
      base.push({
        id: 'init-assistant',
        role: 'assistant',
        content:
          initialResponse.assistant_message ||
          initialResponse.response_text ||
          'Let me help you narrow down your property search.',
        suggestions: initialResponse.suggestions?.length
          ? initialResponse.suggestions
          : initialResponse.suggested_chips || [],
        question: initialResponse.clarifying_question,
        totalFound: initialResponse.total_found,
        readyForSearch: initialResponse.ready_for_search,
      });
    }
    return base;
  });

  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [searchState, setSearchState] = useState<AISearchUnderstoodState | null>(
    initialResponse?.understood ?? null
  );
  const [parsedFilters, setParsedFilters] = useState<Record<string, any> | null>(
    initialResponse?.parsed_filters ?? null
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastAppliedInitRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialResponse && initialQuery && lastAppliedInitRef.current !== initialQuery) {
      lastAppliedInitRef.current = initialQuery;
      setSearchState(initialResponse.understood ?? null);
      setParsedFilters(initialResponse.parsed_filters ?? null);
      setMessages((prev) => {
        const hasInit = prev.some((m) => m.id === 'init-user' && m.content === initialQuery.trim());
        if (hasInit) return prev;
        return [
          prev[0],
          { id: 'init-user', role: 'user', content: initialQuery.trim() },
          {
            id: 'init-assistant',
            role: 'assistant',
            content:
              initialResponse.assistant_message ||
              initialResponse.response_text ||
              'Let me help you narrow down your property search.',
            suggestions: initialResponse.suggestions?.length
              ? initialResponse.suggestions
              : initialResponse.suggested_chips || [],
            question: initialResponse.clarifying_question,
            totalFound: initialResponse.total_found,
            readyForSearch: initialResponse.ready_for_search,
          },
        ];
      });
    }
  }, [initialQuery, initialResponse]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;

    const userMsg: AdvisorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };

    const nextHistory = [...messages, userMsg]
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setIsSending(true);

    try {
      const res = await aiSearchProperties({
        query: text,
        tab: activeTab,
        previous_filters: parsedFilters,
        search_state: searchState,
        history: nextHistory,
      });

      if (!res) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: 'assistant',
            content: 'Sorry, I could not process that right now. Please try again or use the filters below.',
          },
        ]);
        return;
      }

      if (res.understood) setSearchState(res.understood);
      if (res.parsed_filters) setParsedFilters(res.parsed_filters);

      const chips = res.suggestions?.length ? res.suggestions : res.suggested_chips || [];
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.assistant_message || res.response_text,
          suggestions: chips,
          question: res.clarifying_question,
          totalFound: res.total_found,
          readyForSearch: res.ready_for_search,
          redirectUrl: res.redirect_url,
          actionLabel: res.action_label,
        },
      ]);

      if (res.redirect_url) {
        const targetUrl = res.redirect_url;
        window.setTimeout(() => {
          router.push(targetUrl);
        }, 1500);
      } else if (res.ready_for_search || (res.items && res.items.length > 0)) {
        onResultsUpdate(res);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleReset = () => {
    setSearchState(null);
    setParsedFilters(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          "Hi! 👋 I'm your AlwarMap property advisor. Tell me what kind of property you're looking for. You can describe it in your own words.",
        suggestions: ['2 BHK flat in Tijara Road', '3 BHK under ₹80 Lakh', 'Rent flat in Alwar', 'Plot in Tapukara'],
      },
    ]);
  };

  const understoodPills: string[] = [];
  if (searchState?.intent_type) understoodPills.push(searchState.intent_type);
  if (searchState?.bedrooms) understoodPills.push(`${searchState.bedrooms} BHK`);
  if (searchState?.property_type) understoodPills.push(searchState.property_type);
  if (searchState?.location) understoodPills.push(searchState.location);
  const bMax = formatBudgetShort(searchState?.budget_max);
  if (bMax) understoodPills.push(`Under ${bMax}`);

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header matching AlwarMap AI Advisor Live style */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-50 text-purple-700">
            <Bot className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold text-slate-900">AlwarMap AI Advisor</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live
          </span>
          <button
            type="button"
            onClick={handleReset}
            title="Start new search conversation"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Chat
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Advisor"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Understood requirements summary pills */}
      {understoodPills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/70 px-5 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
            <Sparkles className="h-3 w-3 text-purple-600" />
            Understood:
          </span>
          {understoodPills.map((pill) => (
            <span
              key={pill}
              className="rounded-full border border-purple-200 bg-white px-2.5 py-0.5 text-xs font-medium text-purple-800"
            >
              {pill}
            </span>
          ))}
        </div>
      )}

      {/* Message Thread */}
      <div
        ref={scrollRef}
        className="max-h-[360px] space-y-4 overflow-y-auto px-5 py-4 text-sm"
      >
        {messages.map((msg, idx) => {
          const isLastAssistant =
            msg.role === 'assistant' && idx === messages.length - 1;

          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-purple-700 px-4 py-2.5 text-sm font-medium text-white shadow-sm">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className="max-w-[90%] whitespace-pre-line leading-relaxed text-slate-700">
                {msg.content}
              </div>

              {msg.redirectUrl && (
                <div className="pt-1">
                  <Link
                    href={msg.redirectUrl}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-purple-800"
                  >
                    {msg.actionLabel || 'List Your Property →'}
                  </Link>
                </div>
              )}

              {msg.readyForSearch && typeof msg.totalFound === 'number' && (
                msg.totalFound > 0 ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    Showing {msg.totalFound} matching {msg.totalFound === 1 ? 'property' : 'properties'} below
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                    No matching properties found for these filters
                  </div>
                )
              )}

              {isLastAssistant && msg.suggestions && msg.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {msg.suggestions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={isSending}
                      onClick={() => void sendMessage(chip)}
                      className="rounded-full bg-purple-50 px-3.5 py-1.5 text-xs font-semibold text-purple-700 transition hover:bg-purple-100 disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="h-2 w-2 rounded-full bg-purple-400 animate-bounce" />
            <span className="h-2 w-2 rounded-full bg-purple-400 animate-bounce [animation-delay:120ms]" />
            <span className="h-2 w-2 rounded-full bg-purple-400 animate-bounce [animation-delay:240ms]" />
            <span>Understanding your requirements...</span>
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isSending}
          placeholder="Describe what you want (e.g. 3 BHK apartment in Jaipur under ₹80 lakh)..."
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/15"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
