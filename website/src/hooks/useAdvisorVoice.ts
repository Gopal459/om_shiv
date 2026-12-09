'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE } from '@/lib/api';

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[*_`#>]/g, ' ')
    .replace(/₹/g, 'Rupees ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface UseAdvisorVoiceOptions {
  onTranscriptReady: (transcript: string) => void;
  onInterimTranscript?: (text: string) => void;
}

export function useAdvisorVoice({
  onTranscriptReady,
  onInterimTranscript,
}: UseAdvisorVoiceOptions) {
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  const onInterimRef = useRef(onInterimTranscript);

  onTranscriptReadyRef.current = onTranscriptReady;
  onInterimRef.current = onInterimTranscript;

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
      const shortText = cleaned.slice(0, 280);
      const utterance = new SpeechSynthesisUtterance(shortText);
      const hasHindi = /[\u0900-\u097F]/.test(shortText);
      const targetLang = hasHindi ? 'hi-IN' : voiceLang;
      utterance.lang = targetLang;
      utterance.rate = 1.02;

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
      const cleaned = cleanTextForSpeech(text).slice(0, 1200);
      if (!cleaned) return;

      stopSpeaking();
      setSpeakingMsgId(msgId);
      setVoiceError(null);

      // Native Natural voice fast-path only for short replies (Chromium cuts off long utterances > ~220 chars)
      if (cleaned.length <= 200 && 'speechSynthesis' in window) {
        const voices = window.speechSynthesis.getVoices();
        const hasHindi =
          /[\u0900-\u097F]/.test(cleaned) ||
          /\b(aap|mein|chahiye|ghar|kitne|kya|bata|sakte|hain|rupaye|kharidne)\b/i.test(cleaned);
        const naturalMale = voices.find((v) => {
          const n = v.name.toLowerCase();
          if (hasHindi) {
            return n.includes('madhur') && (n.includes('natural') || n.includes('online'));
          }
          return n.includes('prabhat') && (n.includes('natural') || n.includes('online'));
        });
        if (naturalMale) {
          const utterance = new SpeechSynthesisUtterance(cleaned);
          utterance.voice = naturalMale;
          utterance.lang = naturalMale.lang;
          utterance.rate = 1.06;
          utterance.onend = () => setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
          utterance.onerror = () => setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
          window.speechSynthesis.speak(utterance);
          return;
        }
      }

      // Use GET streaming for short/medium replies, POST blob for long RERA answers
      if (cleaned.length <= 450) {
        const qs = new URLSearchParams({
          text: cleaned,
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
          return;
        } catch (err: any) {
          audioRef.current = null;
          if (err?.name === 'NotAllowedError') {
            setSpeakingMsgId(null);
            setVoiceError('Tap the speaker icon next to the answer to play audio.');
            return;
          }
          speakWithBrowserFallback(cleaned, msgId);
          return;
        }
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      try {
        const res = await fetch(`${API_BASE}/v1/public/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleaned, lang: voiceLang, gender: 'male' }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const blob = await res.blob();
        if (controller.signal.aborted) return;

        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioRef.current = audio;

        audio.onended = () => {
          setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
          if (audioUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            audioUrlRef.current = null;
          }
          audioRef.current = null;
        };
        audio.onerror = () => {
          audioRef.current = null;
          speakWithBrowserFallback(cleaned, msgId);
        };

        await audio.play();
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (err?.name === 'NotAllowedError') {
          setSpeakingMsgId(null);
          setVoiceError('Tap the speaker icon next to the answer to play audio.');
          return;
        }
        speakWithBrowserFallback(cleaned, msgId);
      }
    },
    [voiceLang, stopSpeaking, speakWithBrowserFallback]
  );

  const toggleVoiceInput = useCallback(() => {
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
      if (display && onInterimRef.current) {
        onInterimRef.current(display);
      }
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
        if (onInterimRef.current) onInterimRef.current('');
        onTranscriptReadyRef.current(spoken);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone.');
    }
  }, [isListening, voiceLang, stopSpeaking]);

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

  return {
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
  };
}
