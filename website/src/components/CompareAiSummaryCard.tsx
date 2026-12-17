'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Sparkles, Square, Volume2 } from 'lucide-react';
import { API_BASE, fetchCompareAiSummary, type CompareAiSummaryResponse } from '@/lib/api';

interface CompareAiSummaryCardProps {
  propertyIds: number[];
}

export const CompareAiSummaryCard: React.FC<CompareAiSummaryCardProps> = ({ propertyIds }) => {
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [summary, setSummary] = useState<CompareAiSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const idsKey = propertyIds.slice(0, 4).join(',');

  const stopAudio = useCallback(() => {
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
    setSpeaking(false);
  }, []);

  useEffect(() => {
    stopAudio();
    if (propertyIds.length < 2) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchCompareAiSummary(propertyIds, lang)
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, lang]);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const handleToggleSpeak = async () => {
    if (speaking) {
      stopAudio();
      return;
    }
    const text = summary?.spoken_text?.trim();
    if (!text) return;

    setSpeaking(true);
    const ttsLang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    try {
      const res = await fetch(`${API_BASE}/v1/public/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: ttsLang, gender: 'male' }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => stopAudio();
        audio.onerror = () => stopAudio();
        await audio.play();
        return;
      }
    } catch {
      // Fall back to browser speech synthesis
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = ttsLang;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeaking(false);
    }
  };

  if (propertyIds.length < 2) return null;

  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-red-50/30 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">AI Comparison Note</h2>
            <p className="text-[11px] font-medium text-slate-500">
              Neutral pros &amp; cons of each property and location
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                lang === 'en' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                lang === 'hi' ? 'bg-[#D7191F] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hindi Voice
            </button>
          </div>

          <button
            type="button"
            disabled={loading || !summary?.spoken_text}
            onClick={() => void handleToggleSpeak()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
              speaking
                ? 'bg-[#D7191F] text-white'
                : 'bg-white border border-slate-200 text-slate-800 hover:border-[#D7191F]/50 hover:text-[#D7191F]'
            }`}
          >
            {speaking ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{speaking ? 'Stop' : 'Listen'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 py-3">
          <Loader2 className="w-4 h-4 animate-spin text-[#D7191F]" />
          <span>Preparing factual comparison summary...</span>
        </div>
      ) : summary ? (
        <>
          <p className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed">
            {summary.overview}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.items.map((item) => (
              <div
                key={item.property_id}
                className="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2 shadow-xs"
              >
                <div>
                  <div className="text-xs font-extrabold text-slate-900 line-clamp-1">
                    {item.title}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 line-clamp-1">
                    {item.location}
                  </div>
                </div>
                <div className="space-y-1">
                  {item.pros.map((pro, idx) => (
                    <div key={`p-${idx}`} className="flex items-start gap-1.5 text-[11px] text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{pro}</span>
                    </div>
                  ))}
                  {item.cons.map((con, idx) => (
                    <div key={`c-${idx}`} className="flex items-start gap-1.5 text-[11px] text-amber-800">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{con}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-400 italic">{summary.disclaimer}</p>
        </>
      ) : null}
    </div>
  );
};
