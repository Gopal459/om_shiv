# Propira AI Agents — Complete Architecture & Client Review Guide

**Company:** Propira Global Private Limited (`www.propira.com`)  
**Total Configured AI Agents:** 15  
**Control Center:** Admin Panel → **AI Agents → All Agents Control** (`/ai-agents`) & **HITL Approvals Queue** (`/ai-approvals`)

---

## 1. High-Level Architecture

All customer-facing channels (Website, Facebook Messenger DM, WhatsApp, Instagram, Exotel Voice) and internal CRM workflows connect through a unified **Safety & Governance Layer** and the **Central AI Orchestrator**.

```mermaid
flowchart LR
    U1["Website Search & Docs AI"] --> ORCH["Central AI Orchestrator"]
    U2["Facebook Page Messenger DM"] --> FBDM["Facebook DM Agent"] --> ORCH
    U3["WhatsApp (DoubleTick)"] --> WA["WhatsApp Agent"]
    U4["Meta Lead Ads & Instagram"] --> META["Meta & IG Lead Agent"]
    U5["Exotel Telephony"] --> VOICE["Voice Calling Agent"]

    ORCH --> CS["Customer Support & RERA Docs AI"]
    ORCH --> PS["Property Search Agent"]
    ORCH --> SV["Site Visit Booking Agent"]
    ORCH --> DRAFT["Seller Draft Creator (Unverified)"]

    ORCH --> LQ["Lead Qualification Agent (0-100 Score)"]
    META --> LQ
    VOICE --> LQ

    LQ --> HITL["HITL Approvals Queue (Manager Review)"]
    SA["Sales Assistant Copilot"] --> HITL
    DOC["Document OCR Agent"] --> CRM["Propira CRM & Property DB"]
    FJ["Follow-Up Nurturing (Day 0-30)"] --> WA
    NPA["New Property Alert Agent"] --> WA
    SCH["Async Background Scheduler"] --> FJ
    SCH --> NPA
```

---

## 2. Safety, Compliance & Operating Modes

Every AI agent is governed by `SafetyGuardrailsService` and can be controlled live from the Admin Panel without code changes:

| Feature | How It Works |
|---|---|
| **3 Operating Modes** | **`DISABLED`** (off), **`SHADOW`** (default — executes & logs full AI output in DB without sending external messages/calls), **`LIVE`** (dispatches real replies, calls, and alerts). |
| **HITL (Human-in-the-Loop)** | Sensitive CRM actions (e.g., marking a lead `LOST` or overriding pipeline stages) are staged in **HITL Approvals Queue** (`/ai-approvals`) for manager approval. |
| **24-Hour Messenger Window** | Facebook Messenger replies enforce Meta's 24-hour policy window (`last_customer_msg_at`). |
| **TRAI & Opt-Out Protection** | Instant opt-out on `STOP`, `UNSUBSCRIBE`, `BAND KARO`; outbound voice calls restricted to `09:00–21:00 IST` with explicit consent. |
| **Unverified Seller Drafts** | Seller properties collected by AI are saved with `verified_status = 0, is_active = 0` — **never auto-published** until verified by the Propira team. |
| **PII Masking & Rate Limits** | Sliding-window hourly rate limits per user, masked phone/email in audit logs, and 90-day DPDP PII purge. |

---

## 3. Complete Catalog of All 15 AI Agents

### A. Central Routing & Conversational Agents

#### 1. Central AI Agent Orchestrator (`ai_orchestrator`)
- **Channel:** All Channels (`FB / WA / IG / Web`) | **Rate Limit:** `60/hr`
- **Workflow:**
  1. Classifies incoming message intent first (**Conversation-First**):
     - **Casual Chat / Greetings** (`Hi`, `Kaise ho?`, `Thanks`) → Replies warmly and naturally **without forcing budget or phone questions**.
     - **General FAQ / Policy / RERA / Office Hours** → Routes to `CustomerSupportAgent`, **without pushing a lead form**.
     - **Buyer / Rent Intent** → Collects requirements gently (1–2 questions at a time), searches live verified properties, and offers site visits.
     - **Seller Intent** → Collects property details and creates an **unverified draft** + Seller CRM Lead.
  2. Maintains multi-turn conversation history and collected fields in `tbl_messenger_sessions`.
  3. Uses OpenAI Function/Tool Calling (with deterministic Hinglish/English fallback).

#### 2. AI Property Search Agent (`property_search`)
- **Channel:** Website `/properties` (`Propira AI Advisor`) & Chat | **Rate Limit:** `30/hr`
- **Workflow:** Parses English, Hindi, and Hinglish queries (e.g., *"3BHK flat in Alwar under 40 lakh"*), extracts BHK, budget (Lakh/Cr), locality, and property type, queries live verified properties (`verified_status = 1`), and returns matching options with clickable cards.

#### 3. AI Customer Support Agent (`customer_support`)
- **Channel:** Website `/docs-ai` (`Propira Property & RERA Guide`) & Support Chat | **Rate Limit:** `25/hr`
- **Workflow:**
  - Handles casual greetings naturally with conversation history.
  - Answers RERA, 90-A, brochure, and policy questions strictly from Admin-uploaded documents in the Vector Knowledge Base (`PGVector`/Chunk store) with source citations.
  - Immediately flags and escalates legal disputes, fraud claims, or requests to speak with a human.

#### 4. AI Facebook Messenger DM Agent (`facebook_dm_agent`)
- **Channel:** Facebook Page DM (`/v1/ai/webhooks/facebook-dm` & `/v1/ai/webhooks/meta`) | **Rate Limit:** `30/hr`
- **Workflow:**
  - Receives Facebook Page Messenger webhook events (ignores echo messages).
  - Delegates multi-turn conversation to `AIOrchestrator` (Casual Chat, FAQ, Buyer Search + Site Visit, Seller Unverified Draft).
  - Extracts 10-digit mobile numbers and `PR-XXXX` creator referral codes automatically, creates/deduplicates CRM leads, and logs `AI_SALES_ALERT` notifications for the sales team.
  - Enforces the 24-hour Messenger window and dispatches replies via Meta Graph API (`META_PAGE_ACCESS_TOKEN`) when `LIVE`.

#### 5. AI WhatsApp Agent (`whatsapp_agent`)
- **Channel:** DoubleTick WhatsApp (`/v1/ai/webhooks/whatsapp`) | **Rate Limit:** `10/hr`
- **Workflow:** 24×7 automated WhatsApp assistant with instant `STOP`/`BAND KARO` opt-out detection, creator code attribution (`PR-XXXX`), live property matching, and hourly anti-spam caps.

---

### B. Lead Capture & Intake Agents

#### 6. Meta Lead Ads Agent (`meta_lead_agent`)
- **Channel:** Facebook / Meta Lead Ads (`/v1/ai/webhooks/meta`) | **Rate Limit:** `50/hr`
- **Workflow:** Captures Meta Lead Ads form submissions (`entry[0].changes`), deduplicates by mobile/idempotency key, logs TRAI consent, creates CRM leads, and triggers `LeadQualificationAgent` when custom form answers are present.

#### 7. Instagram Direct & Ads Agent (`instagram_agent`)
- **Channel:** Instagram DM / Lead Ads (`/v1/ai/webhooks/instagram`) | **Rate Limit:** `50/hr`
- **Workflow:** Extracts phone numbers and `PR-XXXX` referral codes from Instagram DMs/comments, prevents duplicate leads, logs consent, and triggers qualification.

---

### C. Intelligence, Qualification & Verification Agents

#### 8. AI Lead Qualification Agent (`lead_qualification`) — *HITL Enabled*
- **Channel:** CRM / Chat / Transcript | **Rate Limit:** `30/hr`
- **Workflow:** Analyzes inquiry notes/transcripts, extracts budget, BHK, and locality, assigns a **0–100 Lead Score** (`HOT` / `WARM` / `COLD`), and routes proposed `LOST` / disqualification decisions to the **HITL Approvals Queue**.

#### 9. AI Sales Assistant Copilot (`sales_assistant`) — *HITL Enabled*
- **Channel:** Internal CRM Copilot | **Rate Limit:** `40/hr`
- **Workflow:** Generates executive lead briefings for sales staff, drafts personalized WhatsApp/email follow-ups, and stages sensitive stage overrides for manager approval in HITL.

#### 10. AI Document Processing Agent (`document_processing`)
- **Channel:** Property Verification PDF / Image | **Rate Limit:** `20/hr`
- **Workflow:** Runs OCR on scanned Pattas, Registries, and land documents to extract Khasra No., Plot Area, Seller Name, Registry Date, and DLC rates, and flags missing Section 90-A or title red flags for the verification team.

---

### D. Scheduling, Outreach & Nurturing Agents

#### 11. AI Site Visit Booking Agent (`site_visit_agent`)
- **Channel:** WhatsApp / Messenger / Voice | **Rate Limit:** `15/hr`
- **Workflow:** Checks daily slot availability (`10:00–17:00`), prevents double-booking on the same slot, and schedules confirmed property site visits in the CRM.

#### 12. New Property Alert Agent (`new_property_alert_agent`)
- **Channel:** WhatsApp Broadcast | **Rate Limit:** `10/hr`
- **Workflow:** Matches newly verified live properties (`verified_status = 1`) to active buyers by city and budget, enforcing 7-day duplicate suppression and explicit TRAI opt-in consent.

#### 13. AI Voice Calling Agent (`voice_calling_agent`)
- **Channel:** Exotel Telephony (`/v1/ai/webhooks/voice/status` & `/voice/transcript`) | **Rate Limit:** `5/hr`
- **Workflow:** Places outbound AI/telephony calls strictly inside TRAI hours (`09:00–21:00 IST`) with `VOICE` opt-in, ingests call status & transcripts, and triggers `LeadQualificationAgent`.

#### 14. AI Follow-Up & Post-Visit Nurturing (`followup_journey_agent`)
- **Channel:** WhatsApp Cadence (`Day 0 / 1 / 3 / 7 / 15 / 30`) | **Rate Limit:** `10/hr`
- **Workflow:** Runs structured Day 0–30 nurturing messages and analyzes post-visit feedback with a 24-hour anti-spam cooldown and automatic terminal-stage (`BOOKED`/`LOST`) skip.

#### 15. Async Background Scheduler & PII Purge (`ai_scheduler`)
- **Channel:** Internal Cron Workers (`/v1/ai/cron/*`) | **Rate Limit:** `60/hr`
- **Workflow:** Periodically executes nurturing cycles, property alert retries, daytime call retries, and 90-day DPDP PII log purging.

---

## 4. Client Review & Verification Checklist

1. **Admin AI Control Center (`/ai-agents`):**
   - Verify all **15 AI Agents** are listed with live metrics (`Total Runs`, `Success`, `Shadow`, `Blocked`).
   - Test toggling any agent between `SHADOW` and `LIVE`, and inspect the masked Execution Logs.
2. **Website AI Assistants:**
   - **Property Search (`/properties`):** Test Hinglish queries like *"2 BHK flat in Alwar under 40 lakh"* in **Propira AI Advisor**.
   - **Docs & RERA Guide (`/docs-ai`):** Test both casual chat (*"hi"*, *"how are you"*) and document Q&A from uploaded PDFs.
3. **Facebook Messenger DM (Buyer + Seller + Casual):**
   - Keep `facebook_dm_agent` in `SHADOW` mode first to verify `POST /v1/ai/webhooks/facebook-dm` logs.
   - Add `META_PAGE_ACCESS_TOKEN` in `backend/.env` and switch `facebook_dm_agent` to `LIVE` when ready for real Facebook Page replies.
4. **HITL Queue (`/ai-approvals`):**
   - Review and approve/reject pending AI proposals from `lead_qualification` and `sales_assistant`.
