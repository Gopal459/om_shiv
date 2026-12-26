"""Sarvam AI Conversational LLM Service for Real-Time Phone Calls.

REST Endpoint: POST https://api.sarvam.ai/v2/chat/completions
Auth Header: api-subscription-key: <SARVAM_API_KEY>

Includes deterministic Hinglish real-estate fallback when running in mock/offline
mode so end-to-end call simulations and automated tests work cleanly.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

import httpx

from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config
from app.services.sarvam_voice.http_pool import get_voice_http_client
from app.services.sarvam_voice.prompts import PROPIRA_VOICE_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

_OPT_OUT_RE = re.compile(
    r"\b(stop|unsubscribe|band\s*karo|mat\s*call|do\s*not\s*call|not\s*interested|galat\s*number)\b",
    re.IGNORECASE,
)
_HUMAN_ESCALATION_RE = re.compile(
    r"\b(human|insaan|manager|executive|real\s*person|legal|court|fraud|dispute|case)\b",
    re.IGNORECASE,
)
_GOODBYE_RE = re.compile(
    r"\b(bye|goodbye|ok\s*bye|okay\s*bye|thank\s*you|thanks|dhanyavaad|shukriya|rakh\s*raha|rakhta\s*hoon|baad\s*mein\s*baat|sab\s*bata\s*diya|bas\s*itna\s*hi|call\s*cut|phone\s*rakh)\b",
    re.IGNORECASE,
)
_MAX_USER_TURNS = 6

# Deterministic Hindi / Hinglish feminine grammar enforcement for Priya (female TTS speaker)
_FEMALE_GRAMMAR_SUBS = [
    (re.compile(r"\braha\s+hoon\b", re.IGNORECASE), "rahi hoon"),
    (re.compile(r"\braha\s+hu\b", re.IGNORECASE), "rahi hoon"),
    (re.compile(r"\brha\s+hu\b", re.IGNORECASE), "rahi hoon"),
    (re.compile(r"\brha\s+hoon\b", re.IGNORECASE), "rahi hoon"),
    (re.compile(r"\bkarta\s+hoon\b", re.IGNORECASE), "karti hoon"),
    (re.compile(r"\bkarta\s+hu\b", re.IGNORECASE), "karti hoon"),
    (re.compile(r"\bsakta\s+hoon\b", re.IGNORECASE), "sakti hoon"),
    (re.compile(r"\bsakta\s+hu\b", re.IGNORECASE), "sakti hoon"),
    (re.compile(r"\bdeta\s+hoon\b", re.IGNORECASE), "deti hoon"),
    (re.compile(r"\bdeta\s+hu\b", re.IGNORECASE), "deti hoon"),
    (re.compile(r"\bleta\s+hoon\b", re.IGNORECASE), "leti hoon"),
    (re.compile(r"\bbata\s+deta\s+hoon\b", re.IGNORECASE), "bata deti hoon"),
    (re.compile(r"\bbhej\s+deta\s+hoon\b", re.IGNORECASE), "bhej deti hoon"),
    (re.compile(r"\bdhundhne\b", re.IGNORECASE), "dhoondne"),
    (re.compile(r"\bdhoondhne\b", re.IGNORECASE), "dhoondne"),
    (re.compile(r"\blakhs\b", re.IGNORECASE), "lakh"),
    # Caller gender-neutral guard: never address caller with feminine verbs
    (re.compile(r"\b(bol|dekh|bech|kharid|kar|puch|puchh|bata|soch)\s+rahi\s+hain\b", re.IGNORECASE), r"\1 rahe hain"),
    (re.compile(r"\bchahengi\b", re.IGNORECASE), "chahenge"),
    (re.compile(r"\bchahti\s+hain\b", re.IGNORECASE), "chahte hain"),
    (re.compile(r"\b(bata|kar|de)\s+sakti\s+hain\b", re.IGNORECASE), r"\1 sakte hain"),
    (re.compile(r"(बोल|देख|बेच|खरीद|कर|पूछ|बता)\s+रही\s+हैं"), r"\1 रहे हैं"),
    (re.compile(r"चाहेंगी"), "चाहेंगे"),
    (re.compile(r"चाहती\s+हैं"), "चाहते हैं"),
    (re.compile(r"रहा\s+हूँ"), "रही हूँ"),
    (re.compile(r"रहा\s+हूं"), "रही हूं"),
    (re.compile(r"करता\s+हूँ"), "करती हूँ"),
    (re.compile(r"करता\s+हूं"), "करती हूं"),
    (re.compile(r"सकता\s+हूँ"), "सकती हूँ"),
    (re.compile(r"सकता\s+हूं"), "सकती हूं"),
    (re.compile(r"देता\s+हूँ"), "देती हूँ"),
    (re.compile(r"देता\s+हूं"), "देती हूं"),
    (re.compile(r"लेता\s+हूँ"), "लेती हूँ"),
    (re.compile(r"लेता\s+हूं"), "लेती हूं"),
]


def _enforce_female_hindi_grammar(text: str) -> str:
    result = text or ""
    for pattern, repl in _FEMALE_GRAMMAR_SUBS:
        result = pattern.sub(repl, result)
    return result
_CREATOR_CODE_RE = re.compile(r"\b(PR-[A-Z0-9]{3,20})\b", re.IGNORECASE)
_VISIT_INTENT_RE = re.compile(
    r"\b(visit|dekhna|site\s*visit|kal|tomorrow|aaj|today|subah|shaam|slot|book|schedule)\b",
    re.IGNORECASE,
)
_PROPERTY_QUERY_RE = re.compile(
    r"\b(bhk|flat|plot|villa|house|kothi|commercial|dukan|shop|lakh|crore|cr|alwar|bhiwadi|neemrana|tijara|tapukara|scheme)\b",
    re.IGNORECASE,
)


def extract_voice_signals(user_text: str) -> Dict[str, Any]:
    """Extract fast real-time signals from caller speech (opt-out, escalation, PR-XXXX, search/visit intent)."""
    text = (user_text or "").strip()
    code_match = _CREATOR_CODE_RE.search(text)
    return {
        "opt_out": bool(_OPT_OUT_RE.search(text)),
        "escalate_human": bool(_HUMAN_ESCALATION_RE.search(text)),
        "goodbye": bool(_GOODBYE_RE.search(text)),
        "creator_code": code_match.group(1).upper() if code_match else None,
        "wants_property_search": bool(_PROPERTY_QUERY_RE.search(text)),
        "wants_site_visit": bool(_VISIT_INTENT_RE.search(text)),
    }


def _sanitize_spoken_reply(text: str) -> str:
    """Remove markdown symbols/bullets and enforce feminine Hindi/Hinglish grammar for Bulbul TTS."""
    cleaned = re.sub(r"\[END_CALL\]", "", text or "", flags=re.IGNORECASE)
    cleaned = re.sub(r"[*_`#>\[\]]+", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    cleaned = _enforce_female_hindi_grammar(cleaned)
    return cleaned[:420]


class SarvamLLMService:
    """Async client for Sarvam Chat Completions v2 with Hinglish real-estate fallback."""

    def __init__(
        self,
        config: Optional[SarvamVoiceConfig] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_sarvam_voice_config()
        self.mock = self.config.use_mock if mock is None else mock

    async def generate_reply(
        self,
        conversation_history: List[Dict[str, str]],
        user_text: str,
        crm_context: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Generate a concise spoken Hinglish reply for the current phone turn."""
        signals = extract_voice_signals(user_text)

        # Immediate compliance & safety short-circuits
        if signals["opt_out"]:
            return {
                "success": True,
                "reply": "Bilkul ji, maine aapka number opt-out list mein daal diya hai. Aapko dobara call nahi aayegi. Dhanyavaad!",
                "should_end_call": True,
                "signals": signals,
                "model": "guardrail-opt-out",
            }

        if signals["escalate_human"]:
            return {
                "success": True,
                "reply": "Ji bilkul, main abhi aapki request hamare senior Propira advisor ko forward kar rahi hoon. Woh aapko jaldi callback karenge. Dhanyavaad!",
                "should_end_call": True,
                "signals": signals,
                "model": "guardrail-escalation",
            }

        if signals["goodbye"]:
            return {
                "success": True,
                "reply": "Propira se baat karne ke liye bahut dhanyavaad! Maine aapki saari details note kar li hain, hamari team aapko jaldi connect karegi. Namaste!",
                "should_end_call": True,
                "signals": signals,
                "model": "guardrail-goodbye",
            }

        user_turn_count = sum(1 for t in conversation_history if t.get("role") == "user")
        if user_turn_count >= _MAX_USER_TURNS:
            return {
                "success": True,
                "reply": "Dhanyavaad ji, maine aapki saari details note kar li hain. Hamari Propira team aapko jaldi call aur WhatsApp par contact karegi. Namaste!",
                "should_end_call": True,
                "signals": signals,
                "model": "guardrail-max-turns",
            }

        if self.mock:
            reply = self._deterministic_hinglish_reply(user_text, signals, crm_context)
            active_model = (
                self.config.openai_model if self.config.llm_provider == "openai" else self.config.llm_model
            )
            return {
                "success": True,
                "reply": reply,
                "should_end_call": False,
                "signals": signals,
                "model": active_model,
                "provider": self.config.llm_provider,
                "mock": True,
            }

        system_prompt = PROPIRA_VOICE_SYSTEM_PROMPT
        if crm_context:
            system_prompt = f"{system_prompt}\n\nLIVE CRM CONTEXT (Verified Data Only):\n{crm_context}"

        messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in conversation_history[-10:]:
            role = turn.get("role", "user")
            content = turn.get("content", "")
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": user_text})

        # Route to OpenAI (gpt-4o-mini) when profile uses OpenAI LLM
        if self.config.llm_provider == "openai" and self.config.openai_api_key:
            openai_res = await self._call_chat_api(
                url=f"{self.config.openai_base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.config.openai_api_key}",
                    "Content-Type": "application/json",
                },
                model=self.config.openai_model,
                messages=messages,
                signals=signals,
                provider_label="openai",
            )
            if openai_res is not None:
                return openai_res
            logger.warning("OpenAI LLM failed; falling back to Sarvam LLM / Hinglish fallback.")

        if self.config.api_key:
            sarvam_res = await self._call_chat_api(
                url=f"{self.config.api_base_url}/v2/chat/completions",
                headers={
                    "api-subscription-key": self.config.api_key,
                    "Content-Type": "application/json",
                },
                model=self.config.llm_model,
                messages=messages,
                signals=signals,
                provider_label="sarvam",
            )
            if sarvam_res is not None:
                return sarvam_res

        return {
            "success": True,
            "reply": self._deterministic_hinglish_reply(user_text, signals, crm_context),
            "should_end_call": False,
            "signals": signals,
            "model": "hinglish-fallback",
            "provider": "fallback",
        }

    async def _call_chat_api(
        self,
        url: str,
        headers: Dict[str, str],
        model: str,
        messages: List[Dict[str, str]],
        signals: Dict[str, Any],
        provider_label: str,
    ) -> Optional[Dict[str, Any]]:
        payload = {
            "model": model,
            "messages": messages,
            "temperature": 0.3,
            "max_tokens": 90,
        }
        try:
            client = get_voice_http_client()
            resp = await client.post(url, headers=headers, json=payload, timeout=self.config.request_timeout_seconds)
            if resp.status_code in (200, 201):
                data = resp.json()
                choices = data.get("choices") or []
                raw_content = (
                    ((choices[0].get("message") or {}).get("content") or "")
                    if choices
                    else ""
                )
                llm_requested_end = "[END_CALL]" in raw_content.upper()
                spoken = _sanitize_spoken_reply(raw_content)
                if spoken:
                    return {
                        "success": True,
                        "reply": spoken,
                        "should_end_call": llm_requested_end,
                        "signals": signals,
                        "model": model,
                        "provider": provider_label,
                    }
            logger.warning("%s LLM returned HTTP %s", provider_label, resp.status_code)
        except Exception as exc:
            logger.warning("%s LLM request failed: %s", provider_label, exc)
        return None

    @staticmethod
    def _deterministic_hinglish_reply(
        user_text: str,
        signals: Dict[str, Any],
        crm_context: Optional[str] = None,
    ) -> str:
        prefix = ""
        if signals.get("creator_code"):
            prefix = f"Maine aapka referral code {signals['creator_code']} note kar liya hai. "

        if crm_context and "MATCHED_PROPERTIES:" in crm_context:
            summary = crm_context.split("MATCHED_PROPERTIES:", 1)[1].strip().split("\n")[0]
            return (
                f"{prefix}Hamare paas aapki requirement ke hisaab se verified options available hain: {summary}. "
                "Kya aap kal subah 11 baje ya shaam 4 baje site visit karna chahenge?"
            )

        if signals.get("wants_site_visit"):
            return (
                f"{prefix}Bahut badhiya! Aapki site visit request note kar li gayi hai. "
                "Hamari team aapko WhatsApp par property location aur timing confirmation bhej degi."
            )

        if signals.get("wants_property_search"):
            return (
                f"{prefix}Samajh gayi ji. Aapka approximate budget aur preferred locality bata dijiye "
                "taaki main aapke liye best verified properties check kar sakun."
            )

        return (
            f"{prefix}Ji bilkul! Batayiye aap Alwar mein kis area mein aur kis budget mein property dekh rahe hain?"
        )
