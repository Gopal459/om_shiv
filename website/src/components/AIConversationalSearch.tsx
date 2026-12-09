'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bot, Mic, MicOff, RotateCcw, Send, Sparkles, Square, Volume2, VolumeX, X } from 'lucide-react';
import {
  API_BASE,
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

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[*_`#>-]/g, ' ')
    .replace(/₹/g, 'Rupees ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function AIConversationalSearch({
  initialQuery = '',
  initialResponse = null,
  activeTab,
  onResultsUpdate,
  onClose,
}: AIConversationalSearchProps) {
  const [messages, setMessages] = useState<AdvisorMessage[]>(() => {
    const base: AdvisorMessage[] = [
      {
        id: 'welcome',
        role: 'assistant',
        content:
          "Hi! 👋 I'm your Propira property advisor. Tell me what kind of property you're looking for. You can describe it in your own words.",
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
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  // Voice Input & Voice Output State
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const stopSpeaking = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  }, []);

  const speakWithBrowserFallback = useCallback(
    (cleaned: string, msgId: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      const hasHindi = /[\u0900-\u097F]/.test(cleaned);
      const targetLang = hasHindi ? 'hi-IN' : voiceLang;
      utterance.lang = targetLang;
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) => v.name.includes('Natural') && v.lang.startsWith('en-IN')) ||
        voices.find((v) => v.name.includes('Natural') && v.lang.startsWith('hi-IN')) ||
        voices.find((v) => v.name.includes('Google') && v.lang.startsWith(targetLang.split('-')[0])) ||
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0]));
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      utterance.onstart = () => setSpeakingMsgId(msgId);
      utterance.onend = () => setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
      utterance.onerror = () => setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
      window.speechSynthesis.speak(utterance);
    },
    [voiceLang]
  );

  const speakText = useCallback(
    async (text: string, msgId: string) => {
      if (typeof window === 'undefined') return;
      const cleaned = cleanTextForSpeech(text);
      if (!cleaned) return;

      stopSpeaking();
      setSpeakingMsgId(msgId);

      // Use progressive GET streaming so audio starts playing immediately on the first chunk
      const qs = new URLSearchParams({
        text: cleaned.slice(0, 1200),
        lang: voiceLang,
        gender: 'male',
      });
      const streamUrl = `${API_BASE}/v1/public/tts?${qs.toString()}`;

      try {
        const audio = new Audio(streamUrl);
        audio.preload = 'auto';
        audioRef.current = audio;

        audio.onended = () => {
          setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
          audioRef.current = null;
        };
        audio.onerror = () => {
          audioRef.current = null;
          speakWithBrowserFallback(cleaned, msgId);
        };

        await audio.play();
      } catch {
        audioRef.current = null;
        speakWithBrowserFallback(cleaned, msgId);
      }
    },
    [voiceLang, stopSpeaking, speakWithBrowserFallback]
  );

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
      stopSpeaking();
    };
  }, [stopSpeaking]);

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
      const replyId = `a-${Date.now()}`;
      const replyText = res.assistant_message || res.response_text;
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          content: replyText,
          suggestions: chips,
          question: res.clarifying_question,
          totalFound: res.total_found,
          readyForSearch: res.ready_for_search,
          redirectUrl: res.redirect_url || (res.intent === 'list_property' ? '/list-property' : null),
          actionLabel: res.action_label,
        },
      ]);

      if (voiceReplyEnabled && replyText) {
        speakText(replyText, replyId);
      }

      if (!res.redirect_url && res.intent !== 'list_property' && (res.ready_for_search || (res.items && res.items.length > 0))) {
        onResultsUpdate(res);
      }
    } finally {
      setIsSending(false);
    }
  };

  const toggleVoiceInput = () => {
    setVoiceError(null);
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError('Voice input requires Chrome, Edge, or a browser with Speech Recognition.');
      return;
    }

    stopSpeaking();

    const recognition = new SpeechRec();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let finalTranscript = '';

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalTranscript += transcript + ' ';
        } else {
          interim += transcript;
        }
      }
      const display = (finalTranscript || interim).trim();
      if (display) setInput(display);
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setVoiceError('Microphone permission denied. Please allow mic access in browser.');
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setVoiceError('Could not hear clearly. Please try again.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      const spoken = finalTranscript.trim();
      if (spoken) {
        setInput('');
        void sendMessage(spoken);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone.');
    }
  };

  const handleReset = () => {
    stopSpeaking();
    setSearchState(null);
    setParsedFilters(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          "Hi! 👋 I'm your Propira property advisor. Tell me what kind of property you're looking for. You can describe it in your own words.",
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
      {/* Header matching Propira AI Advisor Live style */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#CE0000]/10 text-[#CE0000]">
            <Bot className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold text-slate-900">Propira AI Advisor</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
            title="Switch voice recognition language (English / Hindi)"
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            {voiceLang === 'en-IN' ? 'EN' : 'HI'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceReplyEnabled) {
                stopSpeaking();
              }
              setVoiceReplyEnabled((v) => !v);
            }}
            title={voiceReplyEnabled ? 'Mute AI voice replies' : 'Enable AI voice replies'}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
              voiceReplyEnabled
                ? 'bg-[#CE0000]/10 text-[#CE0000]'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
            }`}
          >
            {voiceReplyEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{voiceReplyEnabled ? 'Voice On' : 'Voice Off'}</span>
          </button>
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
            <Sparkles className="h-3 w-3 text-[#CE0000]" />
            Understood:
          </span>
          {understoodPills.map((pill) => (
            <span
              key={pill}
              className="rounded-full border border-[#CE0000]/25 bg-white px-2.5 py-0.5 text-xs font-medium text-[#CE0000]"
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
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-[#CE0000] px-4 py-2.5 text-sm font-medium text-white shadow-sm">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className="flex items-start gap-2">
                <div className="max-w-[90%] whitespace-pre-line leading-relaxed text-slate-700">
                  {msg.content}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speakingMsgId === msg.id ? stopSpeaking() : speakText(msg.content, msg.id)
                  }
                  title={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen to response'}
                  aria-label={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen to response'}
                  className={`mt-0.5 shrink-0 rounded-full p-1.5 transition cursor-pointer ${
                    speakingMsgId === msg.id
                      ? 'bg-[#CE0000] text-white animate-pulse'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-[#CE0000]'
                  }`}
                >
                  {speakingMsgId === msg.id ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {msg.redirectUrl && (
                <div className="pt-1">
                  <Link
                    href={msg.redirectUrl}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#CE0000] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#A60000]"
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
                      className="rounded-full bg-[#FFF5F5] px-3.5 py-1.5 text-xs font-semibold text-[#CE0000] transition hover:bg-[#FEE2E2] disabled:opacity-50"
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
            <span className="h-2 w-2 rounded-full bg-[#CE0000]/60 animate-bounce" />
            <span className="h-2 w-2 rounded-full bg-[#CE0000]/60 animate-bounce [animation-delay:120ms]" />
            <span className="h-2 w-2 rounded-full bg-[#CE0000]/60 animate-bounce [animation-delay:240ms]" />
            <span>Understanding your requirements...</span>
          </div>
        )}
      </div>

      {/* Voice Status / Error Banner */}
      {(isListening || voiceError) && (
        <div
          className={`flex items-center justify-between px-4 py-2 text-xs font-medium border-t ${
            isListening
              ? 'bg-red-50 border-red-100 text-[#CE0000]'
              : 'bg-amber-50 border-amber-100 text-amber-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {isListening && (
              <span className="h-2 w-2 rounded-full bg-[#CE0000] animate-ping" />
            )}
            {isListening
              ? `Listening (${voiceLang === 'hi-IN' ? 'Hindi' : 'English / Hinglish'})... Speak your property requirement`
              : voiceError}
          </span>
          <button
            type="button"
            onClick={() => {
              if (isListening) toggleVoiceInput();
              setVoiceError(null);
            }}
            className="text-[11px] underline hover:opacity-80"
          >
            {isListening ? 'Stop' : 'Dismiss'}
          </button>
        </div>
      )}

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
          placeholder={
            isListening
              ? 'Listening... speak now'
              : 'Describe what you want (e.g. 3 BHK apartment in Jaipur under ₹80 lakh)...'
          }
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#CE0000] focus:outline-none focus:ring-2 focus:ring-[#CE0000]/15"
        />
        <button
          type="button"
          onClick={toggleVoiceInput}
          disabled={isSending}
          title={isListening ? 'Stop voice input' : 'Speak your search'}
          aria-label={isListening ? 'Stop voice input' : 'Speak your search'}
          className={`inline-flex items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
            isListening
              ? 'bg-[#CE0000] text-white ring-4 ring-[#CE0000]/20 animate-pulse'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-[#CE0000]/40 hover:text-[#CE0000]'
          }`}
        >
          {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#CE0000] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#A60000] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
