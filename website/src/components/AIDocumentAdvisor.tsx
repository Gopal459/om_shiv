'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, FileText, MessageSquare, Mic, MicOff, PhoneCall, RotateCcw, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
import { askDocumentAI, type AIDocsSource } from '@/lib/api';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';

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

const SUPPORT_CALL = (process.env.NEXT_PUBLIC_CONTACT_PHONE || '+919829012345').replace(/\s+/g, '');
const SUPPORT_WA = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '919829012345').replace(/\D/g, '');

export function AIDocumentAdvisor({ onClose }: AIDocumentAdvisorProps) {
  const [messages, setMessages] = useState<DocsMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'How may I help you?',
      suggestions: [
        'RERA rules in Rajasthan',
        'Documents for property registry',
        'Help me find a property in Alwar',
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sendMessageRef = useRef<(text?: string) => Promise<void>>(async () => {});

  const {
    voiceReplyEnabled,
    setVoiceReplyEnabled,
    voiceLang,
    setVoiceLang,
    isListening,
    speakingMsgId,
    voiceError,
    setVoiceError,
    speakText,
    stopSpeaking,
    toggleVoiceInput,
  } = useAdvisorVoice({
    onTranscriptReady: (spoken) => {
      void sendMessageRef.current(spoken);
    },
    onInterimTranscript: (text) => setInput(text),
  });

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

      const replyId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          content: res.answer,
          sources: res.sources || [],
          suggestions: res.suggestions || [],
        },
      ]);

      if (voiceReplyEnabled && res.answer) {
        void speakText(res.answer, replyId);
      }
    } finally {
      setIsSending(false);
    }
  };
  sendMessageRef.current = sendMessage;

  const handleReset = () => {
    stopSpeaking();
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'How may I help you?',
        suggestions: [
          'RERA rules in Rajasthan',
          'Documents for property registry',
          'Help me find a property in Alwar',
        ],
      },
    ]);
  };

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header matching Propira AI Advisor Live style */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[#D7191F]/10 text-[#D7191F]">
            <BookOpen className="h-4 w-4" />
            <span
              title="Online"
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
            />
          </div>
          <div>
            <span className="text-sm font-bold text-slate-900">Propira Property Guide</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
            title="Switch voice recognition language (English / Hindi)"
            className="inline-flex items-center rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 cursor-pointer"
          >
            {voiceLang === 'en-IN' ? 'EN' : 'HI'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceReplyEnabled) stopSpeaking();
              setVoiceReplyEnabled((v) => !v);
            }}
            title={voiceReplyEnabled ? 'Mute AI voice replies' : 'Enable AI voice replies'}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
              voiceReplyEnabled
                ? 'bg-[#D7191F]/10 text-[#D7191F]'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
            }`}
          >
            {voiceReplyEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{voiceReplyEnabled ? 'Voice On' : 'Voice Off'}</span>
          </button>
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
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-[#D7191F] px-4 py-2.5 text-sm font-medium text-white shadow-sm">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className="flex items-start gap-2">
                <div className="max-w-[92%] whitespace-pre-line leading-relaxed text-slate-700">
                  {msg.content}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speakingMsgId === msg.id ? stopSpeaking() : void speakText(msg.content, msg.id)
                  }
                  title={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen to response'}
                  aria-label={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen to response'}
                  className={`mt-0.5 shrink-0 rounded-full p-1.5 transition cursor-pointer ${
                    speakingMsgId === msg.id
                      ? 'bg-[#D7191F] text-white animate-pulse'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-[#D7191F]'
                  }`}
                >
                  {speakingMsgId === msg.id ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {msg.id !== 'welcome' && (!msg.sources || msg.sources.length === 0) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`tel:${SUPPORT_CALL}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 transition"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    <span>Call Propira Team</span>
                  </a>
                  <a
                    href={`https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent('Hi Propira! I need help with a property question.')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#128C4A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0f743d] transition"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>WhatsApp Team</span>
                  </a>
                </div>
              )}

              {msg.sources && msg.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] font-semibold text-slate-400">Sources:</span>
                  {msg.sources.map((src) => (
                    <span
                      key={src.document_id}
                      className="inline-flex items-center gap-1 rounded-full border border-[#D7191F]/25 bg-[#FFF5F5] px-2.5 py-0.5 text-[11px] font-medium text-[#D7191F]"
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
                      className="rounded-full bg-[#FFF5F5] px-3.5 py-1.5 text-xs font-semibold text-[#D7191F] transition hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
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
            <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce" />
            <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce [animation-delay:120ms]" />
            <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce [animation-delay:240ms]" />
            <span>Searching Vector DB documents...</span>
          </div>
        )}
      </div>

      {/* Voice Status / Error Banner */}
      {(isListening || voiceError) && (
        <div
          className={`flex items-center justify-between px-4 py-2 text-xs font-medium border-t ${
            isListening
              ? 'bg-red-50 border-red-100 text-[#D7191F]'
              : 'bg-amber-50 border-amber-100 text-amber-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {isListening && <span className="h-2 w-2 rounded-full bg-[#D7191F] animate-ping" />}
            {isListening
              ? `Listening (${voiceLang === 'hi-IN' ? 'Hindi' : 'English / Hinglish'})... Ask your RERA or property question`
              : voiceError}
          </span>
          <button
            type="button"
            onClick={() => {
              if (isListening) toggleVoiceInput();
              setVoiceError(null);
            }}
            className="text-[11px] underline hover:opacity-80 cursor-pointer"
          >
            {isListening ? 'Stop' : 'Dismiss'}
          </button>
        </div>
      )}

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
          placeholder={
            isListening
              ? 'Listening... speak now'
              : 'Ask about RERA rules, registration, carpet area, or policies...'
          }
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#D7191F] focus:outline-none focus:ring-2 focus:ring-[#D7191F]/15"
        />
        <button
          type="button"
          onClick={toggleVoiceInput}
          disabled={isSending}
          title={isListening ? 'Stop voice input' : 'Ask by voice'}
          aria-label={isListening ? 'Stop voice input' : 'Ask by voice'}
          className={`inline-flex items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
            isListening
              ? 'bg-[#D7191F] text-white ring-4 ring-[#D7191F]/20 animate-pulse'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-[#D7191F]/40 hover:text-[#D7191F]'
          }`}
        >
          {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D7191F] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B51419] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
