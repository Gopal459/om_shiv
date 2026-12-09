Facebook Page Messenger DM और Meta Lead Ads को हमारे Propira AI system से live connect करने के लिए ये steps follow करने होंगे:

Step 1: Public HTTPS Backend URL तैयार करें

Meta webhook केवल public HTTPS URL पर ही काम करता है (localhost सीधे नहीं चलता):

Production: अपने domain पर backend deploy करें (जैसे https://api.propira.com)।
Local Testing: आप ngrok या Cloudflare Tunnel चलाकर temporary HTTPS URL बना सकते हैं।
Step 2: Meta Developer App बनाएँ
Meta for Developers पर जाएँ → My Apps → Create App।
Use case में Business (या Other → Business) select करें और अपना Propira Business Portfolio link करें।
App Dashboard में Add Product से Messenger add करें (और अगर Lead Ads भी चाहिए तो Webhooks add करें)।
Step 3: Facebook Page Connect & Page Access Token लें
Meta App Dashboard → Messenger → API Setup (या Settings) में जाएँ।
Access Tokens section में अपना Propira Facebook Page connect करें।
Generate Token पर click करें और Page Access Token copy करें। (Production में temporary token की जगह System User Permanent Token बनाना best रहता है — Meta Business Settings → System Users से pages_messaging, pages_manage_metadata, leads_retrieval permissions के साथ।)
Step 4: Webhook Configure & Subscribe करें

Meta App Dashboard → Messenger → Webhooks → Configure Webhooks में यह details डालें:

Callback URL:
https://<your-domain>/v1/ai/webhooks/facebook-dm (या https://<your-domain>/v1/ai/webhooks/meta — दोनों supported हैं)
Verify Token:
अपने .env में set किया गया META_VERIFY_TOKEN (default: omshiv_meta_secret_token, production में इसे strong random string रखें)।
Verify and Save पर click करें।
अब अपने Facebook Page के सामने Subscribe पर click करके ये webhook fields ON करें:
messages
messaging_postbacks
(Lead Ads के लिए leadgen भी subscribe करें)
Step 5: Backend .env Update करें

Backend के .env (config.py) में ये variables add करें और server restart करें:

env
META_VERIFY_TOKEN=apna_strong_verify_token
META_PAGE_ACCESS_TOKEN=EAAxxxxxxxx...
OPENAI_API_KEY=sk-xxxxxxxx...
Step 6: Admin Panel से AI Agents को LIVE करें
Admin Panel → AI Agents → All Agents Control (/ai-agents) खोलें।
पहले SHADOW mode में अपने Facebook Page पर test message भेजकर logs verify करें (इस mode में reply DB log में दिखेगा, user को नहीं जाएगा)।
सब सही लगे तो AI Facebook Messenger DM Agent (facebook_dm_agent) को SHADOW से LIVE पर switch कर दें (Lead Ads के लिए meta_lead_agent को भी LIVE करें)।
Step 7: Live Publishing Checklist (Meta App Review)
जब तक Meta App Development Mode में है, तब तक केवल App Admins / Testers के Facebook accounts से भेजे गए DM पर ही webhook trigger होगा।
हर public customer के लिए काम कराने के लिए Meta App में:
Business Verification complete करें।
pages_messaging permission के लिए App Review submit करें।
App Mode को Live पर switch करें।
Policy ध्यान रखें: Meta की 24-hour Messenger window के अंदर ही free automated replies जा सकती हैं (जो हमारे FacebookDMAgent में पहले से enforced है)।
