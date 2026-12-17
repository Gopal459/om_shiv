from __future__ import annotations
import asyncio
import hashlib
import json
import logging
import re
import time
from typing import Optional, Dict, Any, List

from sqlalchemy import select, or_
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import cache_get_json, cache_set_json
from app.models.properties import Property, PropResidentialFlat, PropHouseVilla
from app.services.ai.llm_client import AIClientService
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.ai.tools import AIToolRegistry
from app.services.ai.prompts import CUSTOMER_SUPPORT_SYSTEM_PROMPT
from app.services.ai.vector_store import search_document_chunks

logger = logging.getLogger(__name__)


def _detect_escalation_triggers(text: str) -> tuple[bool, Optional[str]]:
    """Deterministic safety net detecting high-risk customer complaints or escalation triggers."""
    if not text:
        return False, None

    lower = text.lower()

    # 1. Fraud / Cheating / Criminal Allegations
    if re.search(r"\b(fraud|cheat|cheating|cheated|scam|scammer|scammed|forgery|extortion|stolen|loot|bribe)\b", lower):
        return True, "FRAUD_ALLEGATION"

    # 2. Legal / Police / Regulatory Dispute
    if re.search(r"\b(legal|lawyer|advocate|court|police|fir|litigation|notice|dispute|tribunal|rera\s*complaint|file\s*a\s*case|sue)\b", lower):
        return True, "LEGAL_DISPUTE"

    # 3. Explicit Human / Manager Requests
    if re.search(r"\b(talk\s*to\s*(?:a\s*|an\s*)?(?:human|person|agent|executive|manager|director|owner|boss|supervisor)|speak\s*with|call\s*me\s*back|connect\s*(?:me\s*)?to\s*human)\b", lower):
        return True, "HUMAN_REQUEST"

    # 4. Severe Customer Dissatisfaction / Harassment / Financial Forfeiture
    if re.search(r"\b(harassment|harass|terrible\s*service|worst\s*(?:agency|broker|service)|unacceptable|forfeit|deposit\s*refund|illegal\s*fee|money\s*back)\b", lower):
        return True, "CUSTOMER_COMPLAINT"

    # 5. Complex Legal Negotiation
    if re.search(r"\b(contract\s*amendment|title\s*verification|patta\s*dispute|non-standard\s*agreement)\b", lower):
        return True, "COMPLEX_NEGOTIATION"

    return False, None


class CustomerSupportAgent:
    """Agent 3: AI Customer Support Agent & Escalation Router.
    
    Provides accurate, polite customer support regarding verified property listings, office hours,
    site visit procedures, documentation requirements, and company policies.
    Guards against hallucinations by strictly citing verified database listings.
    Detects complaints, legal disputes, fraud allegations, and complex negotiations, escalating
    immediately to human managers with structured routing reasons.
    """

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
        tools: Optional[AIToolRegistry] = None,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.tools = tools or AIToolRegistry(db)
        self.agent_name = "customer_support"

    async def _fetch_property_context(self, property_id: str) -> Optional[Dict[str, Any]]:
        """Safely fetch verified property details by property_id or ID."""
        pid_clean = str(property_id).strip()
        if not pid_clean:
            return None

        is_numeric = pid_clean.isdigit()
        stmt = (
            select(Property)
            .outerjoin(PropResidentialFlat, Property.id == PropResidentialFlat.property_id)
            .outerjoin(PropHouseVilla, Property.id == PropHouseVilla.property_id)
            .options(
                selectinload(Property.flat_details),
                selectinload(Property.house_details),
            )
            .where(
                or_(
                    Property.property_id == pid_clean,
                    Property.id == int(pid_clean) if is_numeric else False,
                ),
                Property.deleted_at.is_(None),
            )
        )
        res = await self.db.execute(stmt)
        prop = res.scalar_one_or_none()
        if not prop:
            return None

        bhk = None
        if prop.flat_details and prop.flat_details.bhk is not None:
            bhk = prop.flat_details.bhk
        elif prop.house_details and prop.house_details.bhk is not None:
            bhk = prop.house_details.bhk
        else:
            match = re.search(r"(\d+)\s*bhk", prop.title or "", re.IGNORECASE)
            if match:
                bhk = int(match.group(1))

        return {
            "property_id": prop.property_id,
            "title": prop.title,
            "city": prop.city,
            "locality": prop.locality,
            "expected_price": float(prop.expected_price) if prop.expected_price is not None else 0.0,
            "price_negotiable": bool(prop.price_negotiable),
            "category_code": prop.category_code,
            "sub_category_code": prop.sub_category_code,
            "listing_type": prop.listing_type,
            "bhk": bhk,
            "pincode": prop.pincode,
            "description": prop.description,
            "verified_status": prop.verified_status,
            "is_live": bool(prop.is_live),
        }

    async def answer_inquiry(
        self,
        customer_query: str,
        property_id: Optional[str] = None,
        session_context: Optional[Dict[str, Any]] = None,
        language: str = "en",
    ) -> Dict[str, Any]:
        """Answers customer questions and routes escalations.
        
        1. Checks feature flag ('customer_support').
        2. Evaluates deterministic escalation rules.
        3. Retrieves verified property context if property_id provided.
        4. Calls LLM with CUSTOMER_SUPPORT_SYSTEM_PROMPT and anti-hallucination constraints.
        5. Combines LLM & deterministic escalation flags.
        6. Logs execution audit record.
        """
        session_context = session_context or {}
        lead_id = session_context.get("lead_id")
        channel = session_context.get("channel", "SUPPORT")

        # 1. Feature Flag Verification
        mode = await self.guardrails.get_agent_mode(self.agent_name)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CUSTOMER_INQUIRY",
                input_summary=customer_query[:500] if customer_query else None,
                output_response="Customer support agent is disabled by configuration.",
                status="BLOCKED_FLAG",
                error_message="Agent mode is configured to DISABLED",
            )
            return {
                "success": False,
                "response": "Customer support assistant is currently unavailable.",
                "escalate_to_human": False,
                "escalation_reason": None,
                "property_context": None,
                "error": "Customer support agent is disabled by configuration.",
            }

        # 2. Deterministic Escalation Safety Net
        det_escalate, det_reason = _detect_escalation_triggers(customer_query)

        # 3. Retrieve Property Context (Anti-hallucination ground truth)
        property_context = None
        if property_id:
            property_context = await self._fetch_property_context(property_id)

        try:
            # 4. Construct LLM Prompts
            user_prompt_sections = [
                f"Customer Query: {customer_query}",
                f"Target Language: {language}",
            ]

            if property_id:
                if property_context:
                    user_prompt_sections.append(
                        f"Verified Property Listing Ground Truth (Database Verified):\n{property_context}\n"
                        "CRITICAL ANTI-HALLUCINATION GUARD: Adhere strictly to the verified facts above. "
                        "Do NOT invent unverified prices, amenities, or ownership details."
                    )
                else:
                    user_prompt_sections.append(
                        f"Verified Property Listing Ground Truth: Property listing '{property_id}' was NOT FOUND "
                        "in our verified database.\n"
                        "CRITICAL ANTI-HALLUCINATION GUARD: Clearly inform the customer that listing "
                        f"'{property_id}' could not be verified or found in our active database."
                    )

            if session_context:
                clean_context = {k: v for k, v in session_context.items() if k not in ("lead_id", "channel")}
                if clean_context:
                    user_prompt_sections.append(f"Session Context: {clean_context}")

            user_prompt = "\n\n".join(user_prompt_sections)

            schema = {
                "type": "object",
                "properties": {
                    "response": {"type": "string"},
                    "escalate_to_human": {"type": "boolean"},
                    "escalation_reason": {"type": "string"},
                    "urgency": {"type": "string", "enum": ["LOW", "MEDIUM", "HIGH", "CRITICAL"]},
                    "suggested_actions": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["response", "escalate_to_human"],
            }

            fallback = {
                "response": "Thank you for reaching out to Propira Omshiv Real Estate. Our team is reviewing your inquiry.",
                "escalate_to_human": det_escalate,
                "escalation_reason": det_reason,
                "urgency": "CRITICAL" if det_escalate else "LOW",
                "suggested_actions": ["Human agent follow-up required" if det_escalate else "Provide catalog details"],
            }

            parsed = await self.ai_client.chat_completion_json(
                system_prompt=CUSTOMER_SUPPORT_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                schema=schema,
                fallback_data=fallback,
            )

            # 5. Combine LLM output with deterministic safety net
            llm_escalate = bool(parsed.get("escalate_to_human", False))
            llm_reason = parsed.get("escalation_reason")

            final_escalate = llm_escalate or det_escalate
            final_reason = llm_reason or det_reason
            if det_escalate and not final_reason:
                final_reason = det_reason

            response_text = parsed.get("response") or fallback["response"]
            urgency = parsed.get("urgency", "HIGH" if final_escalate else "LOW")
            suggested_actions = parsed.get("suggested_actions", [])

            # 6. Audit Execution Log
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CUSTOMER_INQUIRY",
                input_summary=customer_query[:500] if customer_query else None,
                output_response=response_text[:1000] if response_text else None,
                status="SUCCESS",
            )

            return {
                "success": True,
                "response": response_text,
                "escalate_to_human": final_escalate,
                "escalation_reason": final_reason,
                "property_context": property_context,
                "urgency": urgency,
                "suggested_actions": suggested_actions,
            }

        except Exception as e:
            logger.exception("Error in CustomerSupportAgent.answer_inquiry: %s", e)
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CUSTOMER_INQUIRY",
                input_summary=customer_query[:500] if customer_query else None,
                output_response="Internal support processing error occurred.",
                status="ERROR",
                error_message=str(e),
            )
            return {
                "success": False,
                "response": "We are currently experiencing a brief delay. A senior support representative has been alerted to assist you.",
                "escalate_to_human": True,
                "escalation_reason": "SYSTEM_ERROR",
                "property_context": property_context,
                "error": str(e),
            }

    async def answer_from_knowledge_base(
        self,
        query: str,
        history: Optional[List[Dict[str, str]]] = None,
        top_k: int = 5,
    ) -> Dict[str, Any]:
        """RAG Q&A Agent: retrieves relevant chunks from PGVector/Vector DB and answers strictly from uploaded docs."""
        t0 = time.monotonic()
        clean_query = re.sub(r"[\x00-\x1f\x7f<>]", " ", query or "").strip()[:300]
        if not clean_query:
            return {
                "success": True,
                "query": "",
                "answer": "Please ask a question about RERA rules, property documentation, or Propira policies.",
                "sources": [],
                "suggestions": ["RERA registration rules", "Carpet area definition", "Booking & allotment rules"],
                "cache_hit": False,
                "latency_ms": 0,
            }

        low = clean_query.lower()
        recent_history = (history or [])[-6:]

        is_casual_or_greeting = bool(
            re.fullmatch(
                r"(?:hi+|hello+|hey+|hlo+|namaste|how\s+are\s+you|hey\s+how\s+are\s+you|"
                r"kaise\s+ho|kya\s+haal(?:\s+hai)?|what\s+happened|what['’]?s\s+up|sup|"
                r"thanks?|thank\s+you|ok+|okay|cool|great|good\s+(?:morning|afternoon|evening)|bye+)[!?. ]*",
                low,
            )
        )

        if is_casual_or_greeting:
            casual_system = (
                "You are Propira Docs & RERA AI Assistant. The user sent a casual greeting or conversational message. "
                "Reply naturally, warmly, and concisely (1-2 sentences) matching their tone and language (English/Hindi/Hinglish), "
                "without repeating the exact same canned introduction from earlier turns. "
                "Respond strictly in JSON: {\"answer\": \"string\", \"suggestions\": [\"up to 3 short helpful topic suggestions\"]}."
            )
            casual_user = (
                f"<conversation_history>{json.dumps(recent_history)}</conversation_history>\n"
                f"<user_message>{clean_query}</user_message>"
            )
            fallback_ans = (
                "Doing great, thanks for asking! Ask me anything about RERA rules, property documents, or Propira policies."
                if "how" in low or "what" in low
                else "Hello! 👋 How can I help you today with RERA rules, property documents, or Propira policies?"
            )
            try:
                llm_out = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=casual_system,
                        user_prompt=casual_user,
                        fallback_data={"answer": fallback_ans},
                    ),
                    timeout=10.0,
                )
                ans = str((llm_out or {}).get("answer") or fallback_ans).strip()
                sugg = [str(s).strip()[:50] for s in ((llm_out or {}).get("suggestions") or [])[:3] if s]
            except Exception:
                ans = fallback_ans
                sugg = []
            if not sugg:
                sugg = ["RERA registration rules", "Carpet area definition", "Propira verification process"]
            return {
                "success": True,
                "query": clean_query,
                "answer": ans,
                "sources": [],
                "suggestions": sugg,
                "cache_hit": False,
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }

        has_devanagari = bool(re.search(r"[\u0900-\u097F]", clean_query))
        has_hinglish = bool(
            re.search(
                r"\b(mujhe|chahiye|chhiye|kharidna|khareedna|bechna|kiraye|kiraya|ghar|makan|zameen|batao|bataiye|kaise|kya|kitna|kahan|chahie|leni|lena)\b",
                low,
            )
        )
        detected_lang = "Hindi (Devanagari)" if has_devanagari else ("Hinglish (conversational Hindi in Roman script)" if has_hinglish else "English")

        raw_key = json.dumps({"q": low, "h": len(recent_history), "l": detected_lang}, sort_keys=True)
        cache_key = f"ai:docs:v3:{hashlib.sha256(raw_key.encode('utf-8')).hexdigest()[:32]}"
        cached = await cache_get_json(cache_key)
        if cached is not None:
            cached["cache_hit"] = True
            return cached

        matches = await search_document_chunks(self.db, clean_query, top_k=top_k)
        if not matches:
            if has_devanagari:
                no_match_ans = "इस सवाल की पूरी जानकारी अभी हमारे गाइड में उपलब्ध नहीं है। हमारी अलवर टीम से सीधे कॉल या व्हाट्सएप पर बात करें, वे तुरंत आपकी मदद करेंगे।"
            elif has_hinglish:
                no_match_ans = "Is sawaal ki exact jankari abhi guide me nahi hai. Aap hamari Alwar team se seedha Call ya WhatsApp par baat kar sakte hain — hum turant madad karenge."
            else:
                no_match_ans = "I don't have the exact answer in our guide right now. You can call or WhatsApp our Alwar team directly and we'll help you right away."
            return {
                "success": True,
                "query": clean_query,
                "answer": no_match_ans,
                "sources": [],
                "suggestions": [],
                "fallback_contact": True,
                "cache_hit": False,
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }

        # Deduplicate sources for clean citation pills
        seen_docs = set()
        sources: List[Dict[str, Any]] = []
        context_blocks: List[str] = []
        for idx, m in enumerate(matches, start=1):
            context_blocks.append(f"[Source {idx}: {m['document_title']}]\n{m['content']}")
            doc_id = m["document_id"]
            if doc_id not in seen_docs:
                seen_docs.add(doc_id)
                sources.append(
                    {
                        "document_id": doc_id,
                        "document_title": m["document_title"],
                        "filename": m["filename"],
                        "category": m["category"],
                        "score": m["score"],
                        "snippet": m["content"][:180],
                    }
                )

        rag_system_prompt = (
            "You are Propira's helpful Alwar property & RERA assistant. "
            f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. You MUST reply in {detected_lang} ONLY. "
            "Keep your reply short (2 to 4 natural, friendly sentences — never robotic or overly formal). "
            "Understand what the user actually needs (buying, renting, RERA check, documents) and answer using <document_context>. "
            "If the context does not answer their question, briefly say so and offer to connect them with Propira's Alwar team via Call or WhatsApp. "
            "NEVER direct users to other real estate websites, third-party property portals, or local classifieds — "
            "always point them to Propira.com or our Alwar advisory team. "
            "Respond strictly in JSON: {\"answer\": \"string\", \"suggestions\": [\"up to 3 short follow-up questions in the same language\"]}."
        )
        user_prompt = (
            f"<conversation_history>{json.dumps(recent_history)}</conversation_history>\n"
            f"<document_context>\n{chr(10).join(context_blocks)}\n</document_context>\n"
            f"<user_query>{clean_query}</user_query>"
        )

        answer_text: Optional[str] = None
        suggestions: List[str] = []
        try:
            llm_out = await asyncio.wait_for(
                self.ai_client.chat_completion_json(
                    system_prompt=rag_system_prompt,
                    user_prompt=user_prompt,
                    fallback_data={},
                ),
                timeout=12.0,
            )
            if isinstance(llm_out, dict) and llm_out.get("answer"):
                answer_text = str(llm_out["answer"]).strip()
                suggestions = [str(s).strip()[:50] for s in (llm_out.get("suggestions") or [])[:3] if s]
        except Exception as exc:
            logger.warning("Docs RAG LLM fallback triggered: %s", exc)

        if not answer_text:
            top_excerpt = matches[0]["content"][:420]
            answer_text = (
                f"Based on **{matches[0]['document_title']}**:\n\n{top_excerpt}..."
            )

        external_site_pattern = re.compile(
            r"(?:other\s+real\s+estate|real\s+estate\s+(?:platforms|websites|portals)|"
            r"local\s+listings|99acres|magicbricks|housing\.com|nobroker|olx)",
            re.IGNORECASE,
        )
        if external_site_pattern.search(answer_text):
            answer_text = (
                "For verified properties, pricing, and RERA/document guidance in Alwar, "
                "please explore listings directly on Propira.com or request a callback from our advisory team."
            )

        result = {
            "success": True,
            "query": clean_query,
            "answer": answer_text,
            "sources": sources,
            "suggestions": suggestions,
            "cache_hit": False,
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }
        await cache_set_json(cache_key, result, ttl_seconds=900)
        return result
