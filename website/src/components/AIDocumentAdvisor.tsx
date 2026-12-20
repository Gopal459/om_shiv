'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Calendar, CheckCircle2, ExternalLink, FileText, MessageSquare, Mic, MicOff, PhoneCall, RotateCcw, Send, ShieldCheck, Square, Volume2, VolumeX, X } from 'lucide-react';
import { askDocumentAI, askDocumentAIStream, escalateGuideQueryToTeam, type AIDocsSource, type GuidePortalLink } from '@/lib/api';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';

interface DocsMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isStreaming?: boolean;
  originalQuery?: string;
  sources?: AIDocsSource[];
  officialLiveLinks?: GuidePortalLink[];
  manualTeamLinks?: GuidePortalLink[];
  verifiedMatch?: boolean;
  unansweredQueryId?: number | null;
  suggestions?: string[];
}

interface AIDocumentAdvisorProps {
  onClose?: () => void;
}

import { PROPIRA_PHONE_E164, PROPIRA_WHATSAPP_DIGITS } from '@/lib/contactConfig';

const SUPPORT_CALL = PROPIRA_PHONE_E164;
const SUPPORT_WA = PROPIRA_WHATSAPP_DIGITS;

function renderFormattedAnswer(text: string): React.ReactNode {
  const renderInlineBold = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
    });
  };

  const lines = (text || '').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={`sp-${idx}`} className="h-1" />;
        const bulletMatch = trimmed.match(/^[-•*]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D7191F]" />
              <span>{renderInlineBold(bulletMatch[1], `li-${idx}`)}</span>
            </div>
          );
        }
        return <p key={`p-${idx}`}>{renderInlineBold(trimmed, `p-${idx}`)}</p>;
      })}
    </div>
  );
}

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
  const [escalatingMsgId, setEscalatingMsgId] = useState<string | null>(null);
  const [escalatePhone, setEscalatePhone] = useState('');
  const [escalatedIds, setEscalatedIds] = useState<Record<string, boolean>>({});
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

    const replyId = `a-${Date.now()}`;
    let finalAnswer = '';
    let gotAnyStreamEvent = false;

    try {
      // Create empty streaming assistant message immediately so tokens appear live
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          content: '',
          isStreaming: true,
          originalQuery: text,
          sources: [],
          officialLiveLinks: [],
          manualTeamLinks: [],
        },
      ]);

      const streamedOk = await askDocumentAIStream(
        { query: text, history: nextHistory, top_k: 5 },
        {
          onMeta: (meta) => {
            gotAnyStreamEvent = true;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === replyId
                  ? {
                      ...m,
                      sources: meta.sources || m.sources,
                      officialLiveLinks: meta.official_live_links || m.officialLiveLinks,
                      manualTeamLinks: meta.manual_team_links || m.manualTeamLinks,
                    }
                  : m
              )
            );
          },
          onDelta: (chunk) => {
            gotAnyStreamEvent = true;
            finalAnswer += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === replyId ? { ...m, content: m.content + chunk, isStreaming: true } : m
              )
            );
          },
          onDone: (finalRes) => {
            gotAnyStreamEvent = true;
            if (finalRes.answer) finalAnswer = finalRes.answer;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === replyId
                  ? {
                      ...m,
                      content: finalRes.answer || m.content,
                      isStreaming: false,
                      sources: finalRes.sources ?? m.sources ?? [],
                      officialLiveLinks: finalRes.official_live_links ?? m.officialLiveLinks ?? [],
                      manualTeamLinks: finalRes.manual_team_links ?? m.manualTeamLinks ?? [],
                      verifiedMatch: finalRes.verified_match,
                      unansweredQueryId: finalRes.unanswered_query_id ?? null,
                      suggestions: finalRes.suggestions || [],
                    }
                  : m
              )
            );
          },
        }
      );

      if (!streamedOk || !gotAnyStreamEvent) {
        // Fallback to standard non-streaming endpoint if SSE is unavailable
        const res = await askDocumentAI({ query: text, history: nextHistory, top_k: 5 });
        if (!res) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === replyId
                ? {
                    ...m,
                    isStreaming: false,
                    content: 'Sorry, I could not reach the Docs Knowledge Base right now. Please try again.',
                  }
                : m
            )
          );
          return;
        }
        finalAnswer = res.answer;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === replyId
              ? {
                  ...m,
                  isStreaming: false,
                  content: res.answer,
                  sources: res.sources || [],
                  officialLiveLinks: res.official_live_links || [],
                  manualTeamLinks: res.manual_team_links || [],
                  verifiedMatch: res.verified_match,
                  unansweredQueryId: res.unanswered_query_id ?? null,
                  suggestions: res.suggestions || [],
                }
              : m
          )
        );
      } else {
        // Ensure isStreaming flag is cleared even if stream ended without explicit done event
        setMessages((prev) =>
          prev.map((m) => (m.id === replyId ? { ...m, isStreaming: false } : m))
        );
      }

      if (voiceReplyEnabled && finalAnswer) {
        void speakText(finalAnswer, replyId);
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
                <div className="max-w-[92%] leading-relaxed text-slate-700">
                  {msg.content ? (
                    <>
                      {renderFormattedAnswer(msg.content)}
                      {msg.isStreaming && (
                        <span className="inline-block ml-1 h-3.5 w-1.5 align-middle bg-[#D7191F] animate-pulse rounded-sm" />
                      )}
                    </>
                  ) : msg.isStreaming ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                      <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce" />
                      <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce [animation-delay:120ms]" />
                      <span className="h-2 w-2 rounded-full bg-[#D7191F]/60 animate-bounce [animation-delay:240ms]" />
                      <span>Propira Guide is typing...</span>
                    </div>
                  ) : null}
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

              {/* Official Live Government Portals (Type C — never scraped, direct official link) */}
              {msg.officialLiveLinks && msg.officialLiveLinks.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Official Live Government Portals:</span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {msg.officialLiveLinks.map((lnk) => (
                      <a
                        key={lnk.code}
                        href={lnk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs hover:bg-emerald-100/70 transition"
                      >
                        <div>
                          <div className="font-bold text-emerald-900">{lnk.name}</div>
                          {lnk.description && (
                            <div className="text-[11px] text-emerald-800/80 mt-0.5">{lnk.description}</div>
                          )}
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Manual / CAPTCHA Portals (Type D) */}
              {msg.manualTeamLinks && msg.manualTeamLinks.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-amber-800">
                    Official Portals (Login / OTP / CAPTCHA Required):
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {msg.manualTeamLinks.map((lnk) => (
                      <a
                        key={lnk.code}
                        href={lnk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs hover:bg-amber-100/70 transition"
                      >
                        <div>
                          <div className="font-bold text-amber-950">{lnk.name}</div>
                          {lnk.description && (
                            <div className="text-[11px] text-amber-900/80 mt-0.5">{lnk.description}</div>
                          )}
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Verified Source Citations with Department, Issue Date & Official Link */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-400">Verified Active Sources:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {msg.sources.map((src) => {
                      const label = (
                        <>
                          <FileText className="h-3 w-3 shrink-0" />
                          <span>{src.document_title}</span>
                          {src.department && (
                            <span className="text-[10px] opacity-75">• {src.department}</span>
                          )}
                          {src.issue_date && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] opacity-75">
                              <Calendar className="h-2.5 w-2.5" />
                              {src.issue_date}
                            </span>
                          )}
                          {src.source_url && <ExternalLink className="h-2.5 w-2.5 shrink-0" />}
                        </>
                      );
                      return src.source_url ? (
                        <a
                          key={src.document_id}
                          href={src.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-[#D7191F]/25 bg-[#FFF5F5] px-2.5 py-0.5 text-[11px] font-medium text-[#D7191F] hover:bg-[#FEE2E2] transition"
                        >
                          {label}
                        </a>
                      ) : (
                        <span
                          key={src.document_id}
                          className="inline-flex items-center gap-1 rounded-full border border-[#D7191F]/25 bg-[#FFF5F5] px-2.5 py-0.5 text-[11px] font-medium text-[#D7191F]"
                        >
                          {label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Escalation CTA when no verified rule matched */}
              {msg.id !== 'welcome' && msg.verifiedMatch === false && (
                <div className="space-y-2 pt-1">
                  {escalatedIds[msg.id] ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Sent to Propira Team! We will verify and get back to you.</span>
                    </div>
                  ) : escalatingMsgId === msg.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="tel"
                        value={escalatePhone}
                        onChange={(e) => setEscalatePhone(e.target.value)}
                        placeholder="Your phone / WhatsApp (optional)"
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#D7191F] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await escalateGuideQueryToTeam({
                            query: msg.originalQuery || msg.content,
                            unanswered_query_id: msg.unansweredQueryId,
                            user_phone: escalatePhone.trim() || undefined,
                          });
                          if (ok) {
                            setEscalatedIds((prev) => ({ ...prev, [msg.id]: true }));
                            setEscalatingMsgId(null);
                            setEscalatePhone('');
                          }
                        }}
                        className="rounded-xl bg-[#D7191F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b51419] transition cursor-pointer"
                      >
                        Send to Team
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEscalatingMsgId(msg.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#D7191F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b51419] transition cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Send Question to Propira Team</span>
                      </button>
                      <a
                        href={`tel:${SUPPORT_CALL}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 transition"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        <span>Call Propira Team</span>
                      </a>
                      <a
                        href={`https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(msg.originalQuery ? `Hi Propira! I need verified info on: ${msg.originalQuery}` : 'Hi Propira! I need help with a property question.')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#128C4A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0f743d] transition"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>WhatsApp Team</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              {msg.id !== 'welcome' && msg.verifiedMatch !== false && (!msg.sources || msg.sources.length === 0) && (!msg.officialLiveLinks || msg.officialLiveLinks.length === 0) && (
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

        {isSending && !messages[messages.length - 1]?.isStreaming && (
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
