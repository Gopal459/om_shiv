'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, FileText, RotateCcw, Send, X } from 'lucide-react';
import { askDocumentAI, type AIDocsSource } from '@/lib/api';

interface DocsMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: AIDocsSource[];
  suggestions?: string[];
}

interface AIDocumentAdvisorProps {
  onClose?: () => void;
}

export function AIDocumentAdvisor({ onClose }: AIDocumentAdvisorProps) {
  const [messages, setMessages] = useState<DocsMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Hi! 👋 I'm the AlwarMap Docs & RERA AI Assistant. Ask me anything from our uploaded RERA rules, brochures, and policy documents (English, Hindi or Hinglish).",
      suggestions: [
        'RERA registration rules in Rajasthan',
        'Carpet area definition',
        'Penalty or refund rules for delay',
        'Documents needed for property registration',
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;

    const userMsg: DocsMessage = {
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
      const res = await askDocumentAI({ query: text, history: nextHistory, top_k: 5 });
      if (!res) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: 'assistant',
            content: 'Sorry, I could not reach the Docs Knowledge Base right now. Please try again.',
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          sources: res.sources || [],
          suggestions: res.suggestions || [],
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleReset = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          "Hi! 👋 I'm the AlwarMap Docs & RERA AI Assistant. Ask me anything from our uploaded RERA rules, brochures, and policy documents.",
        suggestions: [
          'RERA registration rules in Rajasthan',
          'Carpet area definition',
          'Penalty or refund rules for delay',
        ],
      },
    ]);
  };

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-sm">
      {/* Header matching AlwarMap AI Advisor Live style */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <span className="text-sm font-bold text-slate-900">AlwarMap Property &amp; RERA Guide</span>
            <p className="text-[11px] text-slate-400">Instant answers from verified RERA &amp; property guides</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Chat
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Docs AI"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Thread */}
      <div ref={scrollRef} className="max-h-[360px] space-y-4 overflow-y-auto px-5 py-4 text-sm">
        {messages.map((msg, idx) => {
          const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;

          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-indigo-700 px-4 py-2.5 text-sm font-medium text-white shadow-sm">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className="max-w-[92%] whitespace-pre-line leading-relaxed text-slate-700">
                {msg.content}
              </div>

              {msg.sources && msg.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] font-semibold text-slate-400">Sources:</span>
                  {msg.sources.map((src) => (
                    <span
                      key={src.document_id}
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800"
                    >
                      <FileText className="h-3 w-3" />
                      {src.document_title}
                    </span>
                  ))}
                </div>
              )}

              {isLastAssistant && msg.suggestions && msg.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {msg.suggestions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={isSending}
                      onClick={() => void sendMessage(chip)}
                      className="rounded-full bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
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
            <span className="h-2 w-2 rounded-full bg-indigo-400 animate-bounce" />
            <span className="h-2 w-2 rounded-full bg-indigo-400 animate-bounce [animation-delay:120ms]" />
            <span className="h-2 w-2 rounded-full bg-indigo-400 animate-bounce [animation-delay:240ms]" />
            <span>Searching Vector DB documents...</span>
          </div>
        )}
      </div>

      {/* Input */}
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
          placeholder="Ask about RERA rules, registration, carpet area, or policies..."
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
