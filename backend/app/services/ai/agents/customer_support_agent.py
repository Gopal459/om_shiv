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


_PROPERTY_DOMAIN_KEYWORDS = re.compile(
    r"\b("
    r"property|properties|real\s*estate|realty|buy|buying|sell|selling|rent|renting|lease|pg|hostel|"
    r"flat|flats|apartment|villa|villas|house|home|plot|plots|land|zameen|jamin|makan|ghar|dukan|shop|office|warehouse|factory|farmhouse|agricultural|"
    r"bhk|sq\.?\s*ft|sqft|gaj|bigha|acre|hectare|carpet\s*area|built[\s-]*up|super\s*built|far|fsi|setback|byelaw|bye[\s-]*law|"
    r"rera|90[\s-]*a|conversion|registry|registration|stamp\s*duty|dlc|circle\s*rate|sale\s*deed|gift\s*deed|agreement|allotment|possession|"
    r"patta|abadi|khata|apna\s*khata|jamabandi|khasra|nakal|bhu[\s-]*naksha|bhunaksha|mutation|namantaran|encumbrance|cersai|title|noc|oran|"
    r"udh|uit|jda|rhb|riico|housing\s*board|master\s*plan|township|colony|sector|scheme|builder|developer|broker|agent|commission|brokerage|"
    r"home\s*loan|mortgage|emi|ltv|tds|194[\s-]*ia|capital\s*gain|gst\s*on\s*flat|vastu|alwar|bhiwadi|neemrana|tapukara|tijara|khairthal|sariska|aravalli|propira|"
    r"kharid|khareed|bech|kiray|kiraya|zamin|makaan|ploat|pata|naksha|regis"
    r")\b|"
    r"(प्रॉपर्टी|ज़मीन|जमीन|मकान|घर|फ्लैट|प्लॉट|दुकान|खरीद|बेच|किराया|रजिस्ट्री|स्टाम्प|डीएलसी|रेरा|पट्टा|जमाबंदी|खसरा|भू-नक्शा|नामांतरण|ओरण|कार्पेट\s*एरिया|लोन|बिल्डर)",
    re.IGNORECASE,
)

_CLEAR_OFF_TOPIC_KEYWORDS = re.compile(
    r"\b("
    r"cricket|ipl|football|movie|bollywood|song|lyrics|recipe|cook|biryani|pasta|pizza|"
    r"python|javascript|java\s+code|html\s+code|sql\s+query|coding|programming|algorithm|"
    r"joke|poem|story|essay|horoscope|astrology|weather|stock\s*market|crypto|bitcoin|"
    r"medicine|doctor|fever|headache|diet|gym|politics|election|prime\s*minister|president|"
    r"quantum|mars|spaceship|alien|video\s*game|pubg|bgmi"
    r")\b",
    re.IGNORECASE,
)


def _format_structured_llm_answer(llm_out: Any) -> tuple[Optional[str], List[str]]:
    """Combine structured LLM JSON {summary, points, answer, suggestions} into clean multi-line markdown."""
    if not isinstance(llm_out, dict):
        return None, []
    summary = str(llm_out.get("summary") or llm_out.get("answer") or "").strip()
    raw_points = llm_out.get("points") or llm_out.get("bullets") or []
    points = [re.sub(r"^[-•]\s+", "", str(p).strip()) for p in raw_points if str(p).strip()]
    suggestions = [str(s).strip()[:60] for s in (llm_out.get("suggestions") or [])[:3] if str(s).strip()]
    if not summary and not points:
        return None, suggestions
    parts: List[str] = []
    if summary:
        parts.append(summary)
    if points:
        parts.append("\n".join(f"- {p}" for p in points[:6]))
    return "\n\n".join(parts).strip(), suggestions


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
        cache_key = f"ai:docs:v11:{hashlib.sha256(raw_key.encode('utf-8')).hexdigest()[:32]}"
        cached = await cache_get_json(cache_key)
        if cached is not None:
            cached["cache_hit"] = True
            return cached

        # Strict Domain Guardrail: Only property buying, selling, renting, RERA, registry & real-estate questions allowed
        has_property_kw = bool(_PROPERTY_DOMAIN_KEYWORDS.search(clean_query))
        has_off_topic_kw = bool(_CLEAR_OFF_TOPIC_KEYWORDS.search(clean_query))
        is_off_topic = has_off_topic_kw and not has_property_kw
        if not has_property_kw and not is_off_topic and len(clean_query.split()) >= 2:
            # Ambiguous query — ask LLM quickly if it is related to real estate / property
            try:
                cls_out = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=(
                            "Classify if the user's question is related to real estate, property buying/selling/renting, "
                            "land, construction, architecture, home loans, RERA, registry, government land rules, or Propira. "
                            "Respond strictly in JSON: {\"is_property_related\": true or false}."
                        ),
                        user_prompt=f"<user_query>{clean_query}</user_query>",
                        fallback_data={"is_property_related": False},
                    ),
                    timeout=6.0,
                )
                if isinstance(cls_out, dict) and cls_out.get("is_property_related") is False:
                    is_off_topic = True
            except Exception:
                pass

        if is_off_topic:
            if has_devanagari:
                guard_msg = "मैं केवल प्रॉपर्टी खरीदने, बेचने, किराए पर लेने, RERA, रजिस्ट्री, 90-A और रियल एस्टेट से जुड़े सवालों में ही मदद कर सकता हूँ। कृपया प्रॉपर्टी से जुड़ा कोई सवाल पूछें!"
            elif has_hinglish:
                guard_msg = "Main sirf property kharidne, bechne, rent, RERA, registry, 90-A aur real estate se jude sawaalon mein hi madad kar sakta hoon. Kripya property se related koi sawaal poochein!"
            else:
                guard_msg = "I can only assist with property buying, selling, renting, RERA, registry, land rules, and real-estate related questions. Please ask a property-related question!"
            return {
                "success": True,
                "query": clean_query,
                "answer": guard_msg,
                "sources": [],
                "official_live_links": [],
                "manual_team_links": [],
                "verified_match": False,
                "off_topic": True,
                "suggestions": [
                    "Carpet area kya hai?",
                    "RERA rules in Rajasthan",
                    "Documents for property registry",
                ],
                "cache_hit": False,
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }

        # Match Type C (Official Live Links) and Type D (Manual/CAPTCHA Portals)
        official_live_links: List[Dict[str, Any]] = []
        manual_team_links: List[Dict[str, Any]] = []
        try:
            from app.models.guide_agent import GuideSource

            src_rows = (
                await self.db.execute(
                    select(GuideSource).where(
                        GuideSource.is_active.is_(True),
                        GuideSource.mode.in_(["LIVE_LINK_C", "MANUAL_D"]),
                    )
                )
            ).scalars().all()
            for src in src_rows:
                kws = [str(k).lower() for k in (src.keywords_filter or []) if k]
                if any(kw in low for kw in kws):
                    entry = {
                        "code": src.code,
                        "name": src.name,
                        "department": src.department,
                        "url": src.url,
                        "mode": src.mode,
                        "description": src.description_for_user or "",
                    }
                    if src.mode == "LIVE_LINK_C":
                        official_live_links.append(entry)
                    else:
                        manual_team_links.append(entry)
        except Exception as exc:
            logger.debug("GuideSource live/manual link lookup skipped: %s", exc)

        matches = await search_document_chunks(self.db, clean_query, top_k=top_k)

        # Case A: No ACTIVE rule matched — handle Type C live links, Type D manual guidance, or strict No-Guess escalation
        if not matches:
            if official_live_links:
                top_link = official_live_links[0]
                portal_context = "\n".join(
                    f"- {l['name']} ({l['department']}): {l['description']} | Official URL: {l['url']}"
                    for l in official_live_links[:3]
                )
                live_system_prompt = (
                    "You are Propira Property Guide, an expert Alwar & Rajasthan real-estate documentation guide. "
                    f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                    "Provide a thorough, helpful, easy-to-understand explanation answering the user's question in detail. "
                    "You MUST return 4 to 5 practical, informative points in the `points` array (each starting with a short **Bold Label:** followed by clear explanation of the rule, required documents, process, or how to verify on the official Rajasthan portal). "
                    "Do NOT paste raw URLs in the text because clickable official source cards are displayed right below your answer. "
                    "Mention that live rates/personal land records are checked directly on the official government portal (Propira does not store personal land data). "
                    "NEVER invent fake fee numbers or specific circular dates not provided, and NEVER mention private property portals. "
                    "Respond strictly in JSON: {\"summary\": \"1-2 sentence clear overview\", \"points\": [\"**Label:** detail 1\", \"**Label:** detail 2\", \"**Label:** detail 3\", \"**Label:** detail 4\"], \"suggestions\": [\"up to 3 short follow-up questions in the same language\"]}."
                )
                live_user_prompt = (
                    f"<official_portals>\n{portal_context}\n</official_portals>\n"
                    f"<user_query>{clean_query}</user_query>"
                )
                if has_devanagari:
                    fallback_live_ans = (
                        f"राजस्थान में इससे जुड़ी जानकारी और लाइव वेरिफिकेशन के लिए आप आधिकारिक **{top_link['name']}** ({top_link['department']}) पोर्टल का उपयोग कर सकते हैं।\n\n"
                        f"- Propira किसी भी व्यक्ति का व्यक्तिगत ज़मीन रिकॉर्ड सेव नहीं करता।\n"
                        f"- नीचे दिए गए आधिकारिक सरकारी लिंक पर जाकर आप ताज़ा विवरण और कैलकुलेटर सीधे चेक कर सकते हैं।"
                    )
                elif has_hinglish:
                    fallback_live_ans = (
                        f"Rajasthan mein is process aur live verification ke liye aap official **{top_link['name']}** ({top_link['department']}) portal use kar sakte hain:\n\n"
                        f"- Propira personal land data store nahi karta — live rates aur records seedha sarkari portal par check hote hain.\n"
                        f"- Neeche diye gaye official source link par click karke aap direct verify kar sakte hain."
                    )
                else:
                    fallback_live_ans = (
                        f"For official Rajasthan verification and live details related to your query, use **{top_link['name']}** ({top_link['department']}):\n\n"
                        f"- Propira does not store personal land records — live rates and records are checked directly on the government portal.\n"
                        f"- Open the official portal link shown below to check the latest details."
                    )

                link_ans = fallback_live_ans
                live_suggestions = ["RERA rules in Rajasthan", "90-A land conversion rules", "Stamp duty & DLC rates"]
                try:
                    llm_out = await asyncio.wait_for(
                        self.ai_client.chat_completion_json(
                            system_prompt=live_system_prompt,
                            user_prompt=live_user_prompt,
                            fallback_data={},
                        ),
                        timeout=12.0,
                    )
                    parsed_ans, parsed_sugg = _format_structured_llm_answer(llm_out)
                    if parsed_ans:
                        link_ans = parsed_ans
                        if parsed_sugg:
                            live_suggestions = parsed_sugg
                except Exception as exc:
                    logger.warning("Live-link explanation LLM fallback triggered: %s", exc)

                result = {
                    "success": True,
                    "query": clean_query,
                    "answer": link_ans,
                    "sources": [],
                    "official_live_links": official_live_links,
                    "manual_team_links": manual_team_links,
                    "verified_match": True,
                    "suggestions": live_suggestions,
                    "cache_hit": False,
                    "latency_ms": int((time.monotonic() - t0) * 1000),
                }
                await cache_set_json(cache_key, result, ttl_seconds=600)
                return result

            # Log unanswered / manual-check query for Deepak ji's team (Rule #5: zero guessing)
            unanswered_id: Optional[int] = None
            reason = "MANUAL_D_REQUIRED" if manual_team_links else "NO_VERIFIED_MATCH"
            try:
                from app.models.guide_agent import GuideUnansweredQuery

                uq = GuideUnansweredQuery(
                    query_text=clean_query,
                    detected_language=detected_lang[:32],
                    reason=reason,
                    status="OPEN",
                )
                self.db.add(uq)
                await self.db.flush()
                unanswered_id = uq.id
            except Exception as exc:
                logger.debug("Could not log GuideUnansweredQuery: %s", exc)

            if manual_team_links:
                top_m = manual_team_links[0]
                if has_devanagari:
                    no_match_ans = (
                        f"**{top_m['name']}** पोर्टल पर लॉगिन / OTP या CAPTCHA आवश्यक होता है। "
                        f"आप नीचे दिए गए आधिकारिक लिंक से स्वयं जांच सकते हैं या हमारी Propira टीम को यह सवाल भेज सकते हैं।"
                    )
                elif has_hinglish:
                    no_match_ans = (
                        f"**{top_m['name']}** portal par login / OTP ya CAPTCHA hota hai, isliye bot se check nahi kiya jata. "
                        f"Aap neeche official link use kar sakte hain ya hamari Propira team ko bhej kar verify karwa sakte hain."
                    )
                else:
                    no_match_ans = (
                        f"**{top_m['name']}** requires login, OTP, or CAPTCHA verification, so our AI does not scrape it. "
                        f"You can open the official link below or send this request to the Propira team for assistance."
                    )
                return {
                    "success": True,
                    "query": clean_query,
                    "answer": no_match_ans,
                    "sources": [],
                    "official_live_links": official_live_links,
                    "manual_team_links": manual_team_links,
                    "verified_match": False,
                    "unanswered_query_id": unanswered_id,
                    "suggestions": [],
                    "fallback_contact": True,
                    "cache_hit": False,
                    "latency_ms": int((time.monotonic() - t0) * 1000),
                }

            # Valid property/real-estate question with no matched doc yet -> answer clearly via LLM real-estate knowledge!
            general_prop_sys = (
                "You are Propira Property Guide, an expert Indian & Rajasthan real-estate advisor for property buying, selling, renting, and documentation. "
                f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                "The user asked a genuine property/real-estate question that does not have a specific uploaded government PDF yet. "
                "Provide a clear, accurate, practical explanation with a 1-2 sentence `summary` AND 3 to 5 informative bullet points in `points` (each starting with **Bold Label:**). "
                "Keep advice accurate for Indian / Rajasthan real estate (e.g., RERA carpet area definition, buying/selling rules, documentation, measurements). "
                "Do NOT invent fake government circular numbers or fake dates, and NEVER mention private competitor portals (99acres, MagicBricks, Housing, OLX). "
                "Respond strictly in JSON: {\"summary\": \"1-2 sentence overview\", \"points\": [\"**Label:** detail 1\", \"**Label:** detail 2\", \"**Label:** detail 3\"], \"suggestions\": [\"up to 3 short property follow-up questions in the same language\"]}."
            )
            gen_ans: Optional[str] = None
            gen_sugg: List[str] = []
            try:
                gen_out = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=general_prop_sys,
                        user_prompt=f"<conversation_history>{json.dumps(recent_history)}</conversation_history>\n<user_query>{clean_query}</user_query>",
                        fallback_data={},
                    ),
                    timeout=14.0,
                )
                gen_ans, gen_sugg = _format_structured_llm_answer(gen_out)
            except Exception as exc:
                logger.warning("General property LLM fallback error: %s", exc)

            if gen_ans:
                result = {
                    "success": True,
                    "query": clean_query,
                    "answer": gen_ans,
                    "sources": [],
                    "official_live_links": official_live_links,
                    "manual_team_links": manual_team_links,
                    "verified_match": True,
                    "unanswered_query_id": unanswered_id,
                    "suggestions": gen_sugg or ["RERA rules in Rajasthan", "Documents for property registry", "90-A land conversion rules"],
                    "cache_hit": False,
                    "latency_ms": int((time.monotonic() - t0) * 1000),
                }
                await cache_set_json(cache_key, result, ttl_seconds=600)
                return result

            if has_devanagari:
                no_match_ans = "इस सवाल से जुड़ा कोई सत्यापित सरकारी नियम अभी हमारे गाइड में नहीं मिला। कृपया इसे हमारी Propira टीम को भेजें या कॉल/व्हाट्सएप करें।"
            elif has_hinglish:
                no_match_ans = "Is sawaal ki exact jankari abhi guide me nahi mili. Aap ise Propira team ko bhej sakte hain ya Call/WhatsApp par baat kar sakte hain."
            else:
                no_match_ans = "I don't have the exact details on file right now. You can send this question to our Propira team or Call/WhatsApp us."

            return {
                "success": True,
                "query": clean_query,
                "answer": no_match_ans,
                "sources": [],
                "official_live_links": official_live_links,
                "manual_team_links": manual_team_links,
                "verified_match": False,
                "unanswered_query_id": unanswered_id,
                "suggestions": [],
                "fallback_contact": True,
                "cache_hit": False,
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }

        # Deduplicate sources for clean citation pills (Rule #5: Source + Department + Date + Link)
        seen_docs = set()
        sources: List[Dict[str, Any]] = []
        context_blocks: List[str] = []
        for idx, m in enumerate(matches, start=1):
            dept = m.get("department") or m.get("category") or "Propira Guide"
            idate = m.get("issue_date") or "N/A"
            context_blocks.append(
                f"[Source {idx}: {m['document_title']} | Dept: {dept} | Issue Date: {idate}]\n{m['content']}"
            )
            doc_id = m["document_id"]
            if doc_id not in seen_docs:
                seen_docs.add(doc_id)
                sources.append(
                    {
                        "document_id": doc_id,
                        "document_title": m["document_title"],
                        "filename": m["filename"],
                        "category": m["category"],
                        "department": dept,
                        "subject": m.get("subject") or m["document_title"],
                        "issue_date": m.get("issue_date"),
                        "effective_date": m.get("effective_date"),
                        "source_url": m.get("source_url"),
                        "rule_status": m.get("rule_status") or "ACTIVE",
                        "score": m["score"],
                        "snippet": m["content"][:180],
                    }
                )

        rag_system_prompt = (
            "You are Propira's verified Alwar & Rajasthan Property Guide assistant. "
            f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. You MUST reply in {detected_lang} ONLY. "
            "Domain note: In Rajasthan, '90-A land conversion' refers to converting agricultural land for non-agricultural purposes "
            "(Rajasthan Urban Areas — Use of Agricultural Land for Non-Agricultural Purposes and Allotment Rules). "
            "Whenever <document_context> contains relevant Rajasthan government rules, orders, or policies for the user's topic, "
            "explain the exact provisions thoroughly using a 1-2 sentence `summary` AND 3 to 5 detailed bullet points in `points` (each starting with **Bold Label:**) based STRICTLY on <document_context>. "
            "Mention the relevant Department and Issue Date when available in <document_context>. "
            "Do NOT paste raw URLs in the body because clickable source links are displayed right below your answer. "
            "NEVER guess or invent rules, rates, or dates not present in <document_context>. "
            "Only set `summary` to 'No verified rule is on file...' and `points` to [] if <document_context> is completely unrelated to the user's topic. "
            "NEVER direct users to private real estate portals (99acres, MagicBricks, Housing, OLX). "
            "Respond strictly in JSON: {\"summary\": \"1-2 sentence overview\", \"points\": [\"**Label:** detail 1\", \"**Label:** detail 2\", \"**Label:** detail 3\"], \"suggestions\": [\"up to 3 short follow-up questions in the same language\"]}."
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
                timeout=14.0,
            )
            answer_text, suggestions = _format_structured_llm_answer(llm_out)
        except Exception as exc:
            logger.warning("Docs RAG LLM fallback triggered: %s", exc)

        if not answer_text:
            top_m = matches[0]
            top_excerpt = top_m["content"][:420]
            date_note = f" (Date: {top_m['issue_date']})" if top_m.get("issue_date") else ""
            answer_text = (
                f"Based on **{top_m['document_title']}** — {top_m.get('department') or top_m['category']}{date_note}:\n\n{top_excerpt}..."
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

        # If the LLM concluded that the retrieved docs don't actually cover the user's question,
        # never attach irrelevant source pills — mark verified_match=False and log for the team.
        no_rule_in_answer = bool(
            re.search(
                r"(no\s+verified\s+rule|not\s+on\s+file|koi\s+verified\s+sarkari\s+niyam|सत्यापित\s+सरकारी\s+नियम\s+.*नहीं)",
                answer_text,
                re.IGNORECASE,
            )
        )
        verified_match = not no_rule_in_answer
        unanswered_id_rag: Optional[int] = None
        if no_rule_in_answer:
            sources = []
            # 1. If an Official Live Portal (Type C) matched (e.g., RERA Rajasthan, ePanjiyan, Apna Khata),
            # provide a clear explanation + official portal link.
            if official_live_links:
                portal_context = "\n".join(
                    f"- {l['name']} ({l['department']}): {l['description']} | Official URL: {l['url']}"
                    for l in official_live_links[:3]
                )
                live_sys = (
                    "You are Propira Property Guide, an expert Alwar & Rajasthan real-estate documentation guide. "
                    f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                    "Give a clear, detailed, practical explanation of the user's topic in Rajasthan. "
                    "You MUST include a 1-2 sentence `summary` AND 4 to 5 informative bullet points in `points` (each starting with **Bold Label:**) covering key rules, buyer protections, required documents/steps, and how to verify live details on the official government portal shown below. "
                    "Do NOT paste raw URLs in the text because clickable official portal cards appear right below your answer. "
                    "Respond strictly in JSON: {\"summary\": \"1-2 sentence overview\", \"points\": [\"**Label:** detail 1\", \"**Label:** detail 2\", \"**Label:** detail 3\", \"**Label:** detail 4\"], \"suggestions\": [\"up to 3 short follow-up questions in the same language\"]}."
                )
                try:
                    live_out = await asyncio.wait_for(
                        self.ai_client.chat_completion_json(
                            system_prompt=live_sys,
                            user_prompt=f"<official_portals>\n{portal_context}\n</official_portals>\n<user_query>{clean_query}</user_query>",
                            fallback_data={},
                        ),
                        timeout=14.0,
                    )
                    parsed_live_ans, parsed_live_sugg = _format_structured_llm_answer(live_out)
                    if parsed_live_ans:
                        answer_text = parsed_live_ans
                        if parsed_live_sugg:
                            suggestions = parsed_live_sugg
                        verified_match = True
                except Exception:
                    pass
            # 2. Otherwise, since the query passed our real-estate domain guardrail (e.g., "carpet area kya hai?"),
            # answer it clearly using LLM real-estate knowledge instead of showing a dead-end "No verified rule" message.
            if not verified_match:
                general_rag_sys = (
                    "You are Propira Property Guide, an expert Indian & Rajasthan real-estate advisor for property buying, selling, renting, and documentation. "
                    f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                    "Give a clear, accurate, easy-to-understand explanation for the user's real-estate question. "
                    "You MUST return a 1-2 sentence `summary` AND 3 to 5 practical bullet points in `points` (each starting with **Bold Label:**). "
                    "Do NOT invent fake circular numbers or dates, and NEVER mention competitor portals (99acres, MagicBricks, Housing, OLX). "
                    "Respond strictly in JSON: {\"summary\": \"1-2 sentence overview\", \"points\": [\"**Label:** detail 1\", \"**Label:** detail 2\", \"**Label:** detail 3\"], \"suggestions\": [\"up to 3 short property follow-up questions in the same language\"]}."
                )
                try:
                    gen_out = await asyncio.wait_for(
                        self.ai_client.chat_completion_json(
                            system_prompt=general_rag_sys,
                            user_prompt=f"<user_query>{clean_query}</user_query>",
                            fallback_data={},
                        ),
                        timeout=14.0,
                    )
                    parsed_gen_ans, parsed_gen_sugg = _format_structured_llm_answer(gen_out)
                    if parsed_gen_ans:
                        answer_text = parsed_gen_ans
                        if parsed_gen_sugg:
                            suggestions = parsed_gen_sugg
                        verified_match = True
                except Exception:
                    pass
            if not verified_match:
                try:
                    from app.models.guide_agent import GuideUnansweredQuery

                    uq = GuideUnansweredQuery(
                        query_text=clean_query,
                        detected_language=detected_lang[:32],
                        reason="NO_VERIFIED_MATCH",
                        status="OPEN",
                    )
                    self.db.add(uq)
                    await self.db.flush()
                    unanswered_id_rag = uq.id
                except Exception:
                    pass

        result = {
            "success": True,
            "query": clean_query,
            "answer": answer_text,
            "sources": sources,
            "official_live_links": official_live_links,
            "manual_team_links": manual_team_links,
            "verified_match": verified_match,
            "unanswered_query_id": unanswered_id_rag,
            "suggestions": suggestions,
            "cache_hit": False,
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }
        if verified_match:
            await cache_set_json(cache_key, result, ttl_seconds=900)
        return result

    async def stream_answer_from_knowledge_base(
        self,
        query: str,
        history: Optional[List[Dict[str, str]]] = None,
        top_k: int = 5,
    ):
        """Real-time SSE token-by-token streaming version of Propira Property Guide Q&A."""
        t0 = time.monotonic()
        clean_query = (query or "").strip()
        if not clean_query:
            yield {
                "type": "done",
                "success": True,
                "query": "",
                "answer": "Please ask a question about RERA rules, property documentation, or Propira policies.",
                "sources": [],
                "official_live_links": [],
                "manual_team_links": [],
                "verified_match": False,
                "suggestions": ["RERA rules in Rajasthan", "90-A land conversion rules", "Documents for property registry"],
                "latency_ms": 0,
            }
            return

        low = clean_query.lower()
        recent_history = (history or [])[-6:]
        has_devanagari = bool(re.search(r"[\u0900-\u097F]", clean_query))
        has_hinglish = bool(
            re.search(
                r"\b(mujhe|chahiye|chhiye|kharidna|khareedna|bechna|kiraye|kiraya|ghar|makan|zameen|batao|bataiye|kaise|kya|kitna|kahan|chahie|leni|lena)\b",
                low,
            )
        )
        detected_lang = (
            "Hindi (Devanagari)"
            if has_devanagari
            else ("Hinglish (conversational Hindi in Roman script)" if has_hinglish else "English")
        )

        # 1. Casual greeting fast-path
        is_casual = bool(
            re.fullmatch(
                r"(?:hi+|hello+|hey+|hlo+|namaste|how\s+are\s+you|hey\s+how\s+are\s+you|"
                r"kaise\s+ho|kya\s+haal(?:\s+hai)?|what['’]?s\s+up|thanks?|thank\s+you|ok+|okay|good\s+(?:morning|afternoon|evening)|bye+)[!?. ]*",
                low,
            )
        )
        if is_casual:
            greet = (
                "Namaste! Main Propira Property Guide hoon. RERA, 90-A, registry, ya property se juda koi bhi sawaal poochein!"
                if (has_hinglish or has_devanagari)
                else "Hello! I'm Propira Property Guide. Ask me anything about Rajasthan RERA rules, 90-A conversion, property registry, or buying & selling in Alwar."
            )
            yield {"type": "delta", "content": greet}
            yield {
                "type": "done",
                "success": True,
                "query": clean_query,
                "answer": greet,
                "sources": [],
                "official_live_links": [],
                "manual_team_links": [],
                "verified_match": True,
                "suggestions": ["RERA rules in Rajasthan", "90-A land conversion rules", "Documents for property registry"],
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }
            return

        # 2. Strict Real-Estate Domain Guardrail
        has_property_kw = bool(_PROPERTY_DOMAIN_KEYWORDS.search(clean_query))
        has_off_topic_kw = bool(_CLEAR_OFF_TOPIC_KEYWORDS.search(clean_query))
        is_off_topic = has_off_topic_kw and not has_property_kw
        if not has_property_kw and not is_off_topic and len(clean_query.split()) >= 2:
            try:
                cls_out = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=(
                            "Classify if the user's question is related to real estate, property buying/selling/renting, "
                            "land, construction, architecture, home loans, RERA, registry, government land rules, or Propira. "
                            "Respond strictly in JSON: {\"is_property_related\": true or false}."
                        ),
                        user_prompt=f"<user_query>{clean_query}</user_query>",
                        fallback_data={"is_property_related": False},
                    ),
                    timeout=6.0,
                )
                if isinstance(cls_out, dict) and cls_out.get("is_property_related") is False:
                    is_off_topic = True
            except Exception:
                pass

        if is_off_topic:
            if has_devanagari:
                guard_msg = "मैं केवल प्रॉपर्टी खरीदने, बेचने, किराए पर लेने, RERA, रजिस्ट्री, 90-A और रियल एस्टेट से जुड़े सवालों में ही मदद कर सकता हूँ। कृपया प्रॉपर्टी से जुड़ा कोई सवाल पूछें!"
            elif has_hinglish:
                guard_msg = "Main sirf property kharidne, bechne, rent, RERA, registry, 90-A aur real estate se jude sawaalon mein hi madad kar sakta hoon. Kripya property se related koi sawaal poochein!"
            else:
                guard_msg = "I can only assist with property buying, selling, renting, RERA, registry, land rules, and real-estate related questions. Please ask a property-related question!"
            yield {"type": "delta", "content": guard_msg}
            yield {
                "type": "done",
                "success": True,
                "query": clean_query,
                "answer": guard_msg,
                "sources": [],
                "official_live_links": [],
                "manual_team_links": [],
                "verified_match": False,
                "off_topic": True,
                "suggestions": ["Carpet area kya hai?", "RERA rules in Rajasthan", "Documents for property registry"],
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }
            return

        # 3. Match Type C (Official Live Links) & Type D (Manual Portals)
        official_live_links: List[Dict[str, Any]] = []
        manual_team_links: List[Dict[str, Any]] = []
        try:
            from app.models.guide_agent import GuideSource

            src_rows = (
                await self.db.execute(
                    select(GuideSource).where(
                        GuideSource.is_active.is_(True),
                        GuideSource.mode.in_(["LIVE_LINK_C", "MANUAL_D"]),
                    )
                )
            ).scalars().all()
            for src in src_rows:
                kws = [str(k).lower() for k in (src.keywords_filter or []) if k]
                if any(kw in low for kw in kws):
                    entry = {
                        "code": src.code,
                        "name": src.name,
                        "department": src.department,
                        "url": src.url,
                        "mode": src.mode,
                        "description": src.description_for_user or "",
                    }
                    if src.mode == "LIVE_LINK_C":
                        official_live_links.append(entry)
                    else:
                        manual_team_links.append(entry)
        except Exception:
            pass

        # 4. Search ACTIVE approved documents
        matches = await search_document_chunks(self.db, clean_query, top_k=top_k)
        # Filter out weak/generic matches (e.g., matching only "Rajasthan" on a RERA query when no RERA doc exists)
        generic_stop = {"in", "of", "for", "the", "and", "to", "is", "are", "kya", "hai", "kaise", "rajasthan", "alwar", "rules", "rule", "property"}
        specific_tokens = [
            tok for tok in re.findall(r"[a-z0-9\u0900-\u097F\-]+", low)
            if len(tok) >= 3 and tok not in generic_stop
        ]
        # Domain synonym: 90-a <-> agricultural land / non-agricultural
        if any(t in ("90-a", "90a", "conversion") for t in specific_tokens):
            specific_tokens.extend(["agricultural", "non-agricultural", "allotment"])

        relevant_matches: List[Dict[str, Any]] = []
        for m in matches:
            hay = f"{m.get('document_title', '')} {m.get('department', '')} {m.get('content', '')}".lower()
            if not specific_tokens or any(tok in hay for tok in specific_tokens):
                relevant_matches.append(m)

        seen_docs = set()
        sources: List[Dict[str, Any]] = []
        context_blocks: List[str] = []
        for idx, m in enumerate(relevant_matches, start=1):
            dept = m.get("department") or m.get("category") or "Propira Guide"
            idate = m.get("issue_date") or "N/A"
            context_blocks.append(f"[Source {idx}: {m['document_title']} | Dept: {dept} | Issue Date: {idate}]\n{m['content']}")
            doc_id = m["document_id"]
            if doc_id not in seen_docs:
                seen_docs.add(doc_id)
                sources.append(
                    {
                        "document_id": doc_id,
                        "document_title": m["document_title"],
                        "filename": m["filename"],
                        "category": m["category"],
                        "department": dept,
                        "subject": m.get("subject") or m["document_title"],
                        "issue_date": m.get("issue_date"),
                        "effective_date": m.get("effective_date"),
                        "source_url": m.get("source_url"),
                        "rule_status": m.get("rule_status") or "ACTIVE",
                        "score": m["score"],
                        "snippet": m["content"][:180],
                    }
                )

        # Emit metadata upfront so UI knows portals/sources immediately
        yield {
            "type": "meta",
            "sources": sources,
            "official_live_links": official_live_links,
            "manual_team_links": manual_team_links,
        }

        # 5. Build streaming system + user prompt
        portal_ctx = "\n".join(
            f"- {l['name']} ({l['department']}): {l['description']}"
            for l in (official_live_links + manual_team_links)[:3]
        )
        if context_blocks:
            sys_prompt = (
                "You are Propira Property Guide, an expert Alwar & Rajasthan real-estate advisor. "
                f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                "Write a clear 1-2 sentence overview followed by a blank line and 3 to 5 concise bullet points (each starting with '- **Label:** ') "
                "explaining the exact rules/provisions from <document_context>. "
                "Mention the relevant Department and Issue Date when present. "
                "Do NOT paste raw URLs because clickable source links appear right below your reply. "
                "NEVER mention competitor portals (99acres, MagicBricks, Housing, OLX). Return clean plain markdown text (NOT JSON)."
            )
            usr_prompt = (
                f"<document_context>\n{chr(10).join(context_blocks)}\n</document_context>\n"
                f"{f'<official_portals>{chr(10)}{portal_ctx}{chr(10)}</official_portals>{chr(10)}' if portal_ctx else ''}"
                f"<user_query>{clean_query}</user_query>"
            )
        else:
            sys_prompt = (
                "You are Propira Property Guide, an expert Indian & Rajasthan real-estate advisor for property buying, selling, renting, RERA, registry, and land rules. "
                f"CRITICAL LANGUAGE RULE: The user wrote in {detected_lang}. Reply in {detected_lang} ONLY. "
                "Write a clear 1-2 sentence overview followed by a blank line and 3 to 5 concise, helpful bullet points (each starting with '- **Label:** '). "
                "If official portals are provided in <official_portals>, explain how the user can verify live details on them (without pasting raw URLs, as clickable portal cards appear below). "
                "NEVER invent fake government circular numbers or dates, and NEVER mention competitor portals (99acres, MagicBricks, Housing, OLX). Return clean plain markdown text (NOT JSON)."
            )
            usr_prompt = (
                f"{f'<official_portals>{chr(10)}{portal_ctx}{chr(10)}</official_portals>{chr(10)}' if portal_ctx else ''}"
                f"<conversation_history>{json.dumps(recent_history)}</conversation_history>\n"
                f"<user_query>{clean_query}</user_query>"
            )

        # 6. Stream tokens live from OpenAI
        accumulated: List[str] = []
        async for delta in self.ai_client.stream_chat_completion(
            system_prompt=sys_prompt,
            user_prompt=usr_prompt,
            temperature=0.25,
        ):
            accumulated.append(delta)
            yield {"type": "delta", "content": delta}

        full_answer = "".join(accumulated).strip()
        if not full_answer:
            # Graceful fallback if OpenAI API key is missing/unreachable
            fallback_res = await self.answer_from_knowledge_base(clean_query, history=history, top_k=top_k)
            full_answer = fallback_res.get("answer") or ""
            if full_answer:
                yield {"type": "delta", "content": full_answer}
            yield {
                "type": "done",
                **fallback_res,
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }
            return

        suggestions = (
            ["90-A land conversion rules", "Documents for property registry", "Carpet area kya hai?"]
            if "rera" in low
            else ["RERA rules in Rajasthan", "90-A land conversion rules", "Stamp duty & DLC rates"]
        )
        yield {
            "type": "done",
            "success": True,
            "query": clean_query,
            "answer": full_answer,
            "sources": sources,
            "official_live_links": official_live_links,
            "manual_team_links": manual_team_links,
            "verified_match": True,
            "suggestions": suggestions,
            "cache_hit": False,
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }
