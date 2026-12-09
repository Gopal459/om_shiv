"""Default Propira website pages seed data (from official branding & legal PDFs)."""

from typing import Dict, List

DEFAULT_WEBSITE_PAGES: List[Dict[str, str]] = [
    {
        "slug": "about",
        "badge": "Propira Global Private Limited • www.propira.com",
        "title": "About Propira",
        "highlight": "Your Local Property Expert",
        "subtitle": (
            "Propira is a real estate services platform owned and operated by Propira Global Private Limited, "
            "a company incorporated in India with its registered office in Alwar, Rajasthan."
        ),
        "meta_line": "Propira Global Private Limited (CIN U70101RJ2015PTC047177) | www.propira.com",
        "content_html": """
<h2>About Propira</h2>
<p><strong>Propira</strong> is a real estate services platform owned and operated by <strong>Propira Global Private Limited</strong>, a company incorporated in India with its registered office in Alwar, Rajasthan.</p>
<p>We bring buyers, sellers, tenants, landlords, brokers, channel partners and developers together on one platform, with clear written terms for everyone. We currently serve <strong>Alwar district, Rajasthan</strong>. Our current service areas are listed on our website.</p>

<h2>Who we work with</h2>
<ul>
  <li><strong>Buyers and tenants:</strong> search properties, request details and book site visits.</li>
  <li><strong>Owners and landlords:</strong> list your property, or appoint us under a written mandate to sell or rent it.</li>
  <li><strong>Brokers:</strong> list properties and share transactions with us under a written agreement.</li>
  <li><strong>Channel partners and referral partners:</strong> earn commission or referral fees under our Partner Terms.</li>
  <li><strong>Developers:</strong> we market and sell projects under a written agreement. For RERA-registered projects, we act only after obtaining real estate agent registration with the RERA authority of the state concerned.</li>
  <li><strong>Franchise partners:</strong> independent businesses appointed for specific areas under a written franchise agreement.</li>
</ul>

<h2>How we check listings</h2>
<p>Each listing is marked <strong>AI Verified</strong> (the owner confirmed their mobile number by OTP, submitted a live, location-tagged video of the property and confirmed the details through declarations) or <strong>Owner Declared</strong> (provided by the person listing it and not verified by us). <strong>AI Verified is not a physical inspection or a legal title check.</strong></p>
<p>For confirmed deals handled by Propira, before any token is paid or agreement is signed, our team physically verifies the property and we arrange a legal opinion on the title from an independent advocate (not a Propira employee). The legal opinion is the advocate's own, and you are always free to get your own legal check done. Please read our <a href="/disclaimer">Disclaimer</a>.</p>

<h2>Our commitments</h2>
<ul>
  <li>All fees and commissions are agreed in writing before work begins.</li>
  <li>Payments are made only to the bank account of Propira Global Private Limited, against a proper invoice. <strong>We do not accept cash, and no employee, broker or partner may collect money on our behalf unless we confirm it in writing.</strong></li>
  <li>We do not offer assured returns, guaranteed appreciation, buy-back schemes or investment pooling of any kind.</li>
  <li>We protect your data as set out in our <a href="/privacy-policy">Privacy Policy</a>.</li>
</ul>

<h2>Founder</h2>
<p>Propira is led by <strong>Deepak Solanki</strong>, who has worked in Alwar real estate for over 20 years.</p>

<h2>Related company disclosure</h2>
<p>Our directors are also directors of <strong>Om Shiv Buildvision Private Limited</strong>, a real estate company in Alwar. Its properties listed on Propira are marked <strong>"Associate Listing."</strong></p>

<h2>Company information</h2>
<table>
  <tbody>
    <tr><th>Legal name</th><td>Propira Global Private Limited</td></tr>
    <tr><th>CIN</th><td>U70101RJ2015PTC047177</td></tr>
    <tr><th>Directors</th><td>Deepak Solanki, Rajni Solanki</td></tr>
    <tr><th>Email</th><td><a href="mailto:support@propira.com">support@propira.com</a></td></tr>
    <tr><th>Grievance Officer</th><td><a href="mailto:grievance@propira.com">grievance@propira.com</a> (details: <a href="/grievance">www.propira.com/grievance</a>)</td></tr>
  </tbody>
</table>
""".strip(),
    },
    {
        "slug": "terms-of-use",
        "badge": "Platform Agreement",
        "title": "Terms of",
        "highlight": "Use",
        "subtitle": "These Terms of Use govern your access to and use of www.propira.com, our mobile applications, WhatsApp and other messaging channels, and related services.",
        "meta_line": "Propira Global Private Limited (CIN U70101RJ2015PTC047177) | www.propira.com | Effective: 2026",
        "content_html": """
<h2>1. About these Terms</h2>
<p><strong>1.1</strong> These Terms of Use ("Terms") govern your use of the website www.propira.com, its mobile applications, WhatsApp and other messaging channels, and related services (together, the "Platform").</p>
<p><strong>1.2</strong> The Platform is owned and operated by <strong>Propira Global Private Limited</strong> (CIN U70101RJ2015PTC047177), a company incorporated under the Companies Act, 2013 ("Propira", "we", "us", "our").</p>
<p><strong>1.3</strong> By accessing or using the Platform, creating an account, or listing a property, you agree to these Terms, our <a href="/privacy-policy">Privacy Policy</a> and our <a href="/disclaimer">Disclaimer</a>. If you do not agree, please do not use the Platform.</p>
<p><strong>1.4</strong> If you are a broker, channel partner, referral partner, developer or franchise partner, our Partner Terms and any written agreement you sign with us also apply. If there is a conflict, the signed agreement prevails, then the Partner Terms, then these Terms.</p>

<h2>2. Eligibility</h2>
<p><strong>2.1</strong> You must be at least 18 years old and legally competent to enter into a contract under Indian law to use the Platform.</p>
<p><strong>2.2</strong> If you use the Platform on behalf of a company, firm or other entity, you confirm that you are authorised to bind it, and both you and that entity are bound by these Terms.</p>

<h2>3. Your account</h2>
<p><strong>3.1</strong> You must provide accurate and current information, including your name and mobile number. We may verify your mobile number or email by one-time password (OTP).</p>
<p><strong>3.2</strong> You are responsible for all activity on your account. Keep your login details and OTPs confidential. Propira staff will <strong>never</strong> ask for your OTP or password.</p>
<p><strong>3.3</strong> Tell us immediately at <a href="mailto:grievance@propira.com">grievance@propira.com</a> if you suspect unauthorised use of your account.</p>

<h2>4. Our role</h2>
<p><strong>4.1 Listings by others.</strong> Most properties on the Platform are listed by owners, brokers, developers or partners. For these listings, Propira provides the Platform as an intermediary under the Information Technology Act, 2000. Unless clearly stated on a listing, <strong>Propira is not the owner, seller or landlord</strong> of the property.</p>
<p><strong>4.2 Brokerage services.</strong> Where you engage Propira under a written agreement or mandate to help you buy, sell or rent a property, Propira acts as your real estate agent on the terms of that agreement.</p>
<p><strong>4.3 RERA-registered projects.</strong> For projects registered under the Real Estate (Regulation and Development) Act, 2016 ("RERA"), Propira facilitates sales only after obtaining real estate agent registration with the RERA authority of the state concerned, and displays the project's RERA registration number in its listings and advertisements.</p>
<p><strong>4.4 Associate Listings.</strong> Our directors are also directors of Om Shiv Buildvision Private Limited. Properties owned by that company are marked "Associate Listing" on the Platform.</p>
<p><strong>4.5</strong> Propira does not provide legal, tax, financial or investment advice. We do not offer assured returns, guaranteed appreciation, buy-back arrangements or pooled investment schemes.</p>

<h2>5. Listing a property</h2>
<p><strong>5.1</strong> If you list a property, you confirm that:</p>
<ul>
  <li>(a) you are the owner, or are authorised in writing by the owner, to list and offer it;</li>
  <li>(b) all information, photos, videos, prices and documents you provide are true, complete and not misleading;</li>
  <li>(c) you have disclosed any known dispute, litigation, encumbrance, loan or restriction on the property;</li>
  <li>(d) for a RERA-registered project, you have provided its valid RERA registration number;</li>
  <li>(e) you hold the rights to all photos and content you upload.</li>
</ul>
<p><strong>5.2</strong> We may ask you for proof of ownership, authority, approvals or identity, and may carry out a site visit or a recorded video verification. We may refuse, edit, hide or remove any listing at any time, with or without notice, where we reasonably believe it is inaccurate, unlawful, duplicate, sold or rented, or in breach of these Terms.</p>
<p><strong>5.3</strong> Listings may be removed or marked inactive if not updated within the period stated on the Platform.</p>

<h2>6. Verification</h2>
<p><strong>6.1</strong> Listings carry one of the following labels: <strong>Owner Declared</strong> (provided by the person listing the property and not verified by us) or <strong>AI Verified</strong> (the owner or authorised representative confirmed their mobile number by OTP, submitted a live, location-tagged video of the property, and confirmed the listing details through declarations).</p>
<p><strong>6.2</strong> <strong>AI Verified does not mean that Propira has physically inspected the property or legally verified its title, ownership documents or approvals.</strong> It is not a legal title opinion, valuation or guarantee.</p>
<p><strong>6.3 Deal verification.</strong> For a confirmed deal handled by Propira, once the buyer and the seller have agreed on the price and before any token amount is paid or any agreement is signed: (a) Propira's team carries out a physical verification of the property; and (b) Propira arranges a legal opinion on the title from an <strong>independent advocate engaged on a per-deal basis</strong>, who is not an employee of Propira.</p>
<p><strong>6.4 Legal opinion is the advocate's, not Propira's.</strong> Propira does not itself carry out legal verification or give any legal opinion. Subject to clause 14.3, Propira is not responsible for the contents of the advocate's opinion.</p>
<p><strong>6.5</strong> We advise buyers and tenants not to pay any token amount or sign any agreement before deal verification is complete. Anyone who pays earlier does so at their own risk.</p>
<p><strong>6.6</strong> Until deal verification is complete, and in every deal where Propira is not engaged, you must independently verify title, ownership, approvals, encumbrances and physical condition before paying any amount.</p>

<h2>7. Fees and payments</h2>
<p><strong>7.1</strong> Browsing the Platform is free. Listing may be free or paid, as shown on the Platform at the time of listing.</p>
<p><strong>7.2</strong> Brokerage, commission, paid listings, promotions and other services are charged only as agreed in writing or as shown on the Platform before you pay. Applicable taxes, including GST, are payable in addition unless stated otherwise.</p>
<p><strong>7.3</strong> <strong>All payments to Propira must be made only to the bank account of Propira Global Private Limited</strong>, through the payment methods shown on the Platform or on our invoice. <strong>Propira does not accept cash.</strong></p>
<p><strong>7.4</strong> Payments for a property itself (token, booking amount, sale price or rent) are made between the buyer or tenant and the seller, landlord or developer.</p>
<p><strong>7.5</strong> Refunds for paid services are governed by the terms shown at the time of purchase or in the relevant written agreement.</p>

<h2>8. Calls, WhatsApp and AI</h2>
<p><strong>8.1</strong> By sharing your contact details or submitting an enquiry, you agree that Propira, its staff and its authorised partners may contact you by phone call, WhatsApp, SMS or email about the enquiry, listing or transaction you have requested, even if your number is registered under the National Do Not Call registry.</p>
<p><strong>8.2</strong> Verifying your mobile number by OTP, or submitting an enquiry, is not consent to receive promotional messages. You can withdraw marketing consent at any time by replying "STOP" or writing to us.</p>
<p><strong>8.3</strong> Calls with Propira may be recorded for quality, training, verification and dispute resolution. Some calls and chats may be handled by automated or AI-based assistants. You can ask to speak with a human at any time.</p>
<p><strong>8.4</strong> AI-generated responses, summaries, price estimates and recommendations are for information only. Prices, negotiation, tokens and commitments are confirmed only by an authorised Propira representative in writing.</p>

<h2>9. Things you must not do</h2>
<ul>
  <li>(a) post false, misleading, duplicate or fraudulent listings, or list a property without authority;</li>
  <li>(b) impersonate any person, or misrepresent your relationship with Propira;</li>
  <li>(c) collect money from users while claiming to act for Propira;</li>
  <li>(d) contact users through the Platform for any purpose other than a genuine property transaction;</li>
  <li>(e) scrape, copy, harvest or resell data or content from the Platform without written permission;</li>
  <li>(f) bypass Propira to avoid agreed fees on a transaction introduced through the Platform;</li>
  <li>(g) upload viruses or interfere with the Platform's security or operation;</li>
  <li>(h) post unlawful, defamatory, obscene, hateful or infringing content;</li>
  <li>(i) use the Platform in breach of any applicable law.</li>
</ul>

<h2>9A. Owner contact details</h2>
<p><strong>9A.1</strong> An owner's mobile number is shown only where allowed by the owner and only to OTP-verified users. Your name and number may be shared with that owner.</p>
<p><strong>9A.2</strong> We record each contact view and may limit daily views or suspend misuse without notice.</p>

<h2>10. Brokers, channel partners and franchise partners</h2>
<p>Brokers, channel partners, referral partners and franchise partners are <strong>independent businesses</strong>, not employees or agents of Propira, except as stated in a signed written agreement.</p>

<h2>11. Intellectual property</h2>
<p><strong>11.1</strong> "Propira", its logo and Platform content belong to Propira Global Private Limited or its licensors.</p>
<p><strong>11.2</strong> By uploading content, you grant Propira a non-exclusive, royalty-free, India-wide licence to host, display and promote the listing. You keep ownership of your content.</p>

<h2>12. Third-party services and links</h2>
<p>Third-party links and services (banks, lenders, legal, valuation) are governed by their own terms. Propira is not responsible for them.</p>

<h2>13. Disclaimers</h2>
<p>The Platform is provided on an "as is" and "as available" basis. Please also read our <a href="/disclaimer">Disclaimer</a>.</p>

<h2>14. Limitation of liability</h2>
<p>Propira is not liable for transactions between users or indirect/consequential loss. Total liability is limited to fees actually paid by you to Propira for the specific service, subject to non-excludable statutory rights under the Consumer Protection Act, 2019.</p>

<h2>15. Indemnity</h2>
<p>You agree to indemnify Propira, its directors and employees against third-party claims arising from your breach of these Terms, your listings, or your violation of law.</p>

<h2>16. Suspension and termination</h2>
<p>We may suspend or terminate access if you breach these Terms or applicable law. Clauses 11, 14, 15 and 18 survive termination.</p>

<h2>17. Grievance Officer</h2>
<p>Contact our Grievance Officer at <a href="mailto:grievance@propira.com">grievance@propira.com</a> (details at <a href="/grievance">www.propira.com/grievance</a>). Acknowledgement within 24 hours; resolution within 7 days; unlawful content within 36 hours; critical content within 2 hours.</p>

<h2>18. Governing law and disputes</h2>
<p>Governed by the laws of India. Disputes are first raised with our Grievance Officer (30 days amicable settlement), then arbitration under the Arbitration and Conciliation Act, 1996 with <strong>seat and venue at Alwar, Rajasthan</strong>, and exclusive jurisdiction of the <strong>courts at Alwar, Rajasthan</strong>.</p>

<h2>19. Changes to these Terms</h2>
<p>Updated versions will be posted on this page with a new effective date.</p>

<h2>20. General</h2>
<p>Severability, no waiver, assignment, force majeure, legal notices to <a href="mailto:legal@propira.com">legal@propira.com</a>, and English version prevalence.</p>

<h2>21. Contact us</h2>
<p><strong>Propira Global Private Limited</strong> — Email: <a href="mailto:support@propira.com">support@propira.com</a></p>
""".strip(),
    },
    {
        "slug": "privacy-policy",
        "badge": "DPDP Act 2023 Compliant",
        "title": "Privacy",
        "highlight": "Policy",
        "subtitle": "This Privacy Policy explains how Propira Global Private Limited collects, uses, shares and protects your personal data across our website, apps, WhatsApp and phone channels.",
        "meta_line": "Propira Global Private Limited (CIN U70101RJ2015PTC047177) | www.propira.com | Effective: 2026",
        "content_html": """
<h2>1. Who we are</h2>
<p>This Privacy Policy explains how <strong>Propira Global Private Limited</strong> (CIN U70101RJ2015PTC047177) ("Propira", "we", "us") collects, uses, shares and protects your personal data when you use www.propira.com, our mobile apps, WhatsApp and other messaging channels, phone lines and related services (the "Platform").</p>
<p>We process personal data in accordance with the Digital Personal Data Protection Act, 2023, the Information Technology Act, 2000 and other applicable laws.</p>

<h2>2. Personal data we collect</h2>
<ul>
  <li><strong>Data you give us:</strong> Name, mobile number, email, city, property requirement, property details, photos, videos, ownership/approval documents, geo-tagged verification media, and communications.</li>
  <li><strong>Partner data:</strong> Name, firm details, PAN, GSTIN, RERA registration number, bank details for payouts, and transaction records.</li>
  <li><strong>Calls, chats and AI interactions:</strong> Recordings, transcripts, WhatsApp and automated/AI assistant logs.</li>
  <li><strong>Data collected automatically:</strong> IP address, device/browser type, pages visited, approximate location, and cookie identifiers.</li>
  <li><strong>Data from others:</strong> Enquiries from ad platforms, property portals, social media lead forms, or broker/partner referrals.</li>
</ul>
<p><strong>We do not collect or store your debit or credit card details.</strong> Payments are processed by authorised payment gateways.</p>

<h2>3. Why we use your data</h2>
<table>
  <thead><tr><th>Purpose</th><th>Basis</th></tr></thead>
  <tbody>
    <tr><td>Respond to your enquiry, share matching properties, arrange site visits</td><td>Your consent, or data you voluntarily provide for this purpose</td></tr>
    <tr><td>Create and manage your account and listings</td><td>Your consent</td></tr>
    <tr><td>Verify listings, ownership and identity, and prevent fraud</td><td>Your consent, and to protect users of the Platform</td></tr>
    <tr><td>Route your enquiry to the right Propira staff member or authorised partner</td><td>Your consent</td></tr>
    <tr><td>Pay brokers, channel partners and franchise partners, and deduct tax</td><td>Contract and legal obligation</td></tr>
    <tr><td>Keep accounts, invoices and tax records</td><td>Legal obligation</td></tr>
    <tr><td>Record calls for quality, training, verification and dispute resolution</td><td>Your consent (informed at the start of the call)</td></tr>
    <tr><td>Send information about properties, projects, offers and services</td><td>Your separate marketing consent (withdrawable anytime)</td></tr>
    <tr><td>Prepare property price trends, market research and reports</td><td>Anonymised or aggregated data</td></tr>
    <tr><td>Improve the Platform, security and analytics</td><td>Your consent (cookie settings)</td></tr>
    <tr><td>Comply with law, court orders and lawful requests</td><td>Legal obligation</td></tr>
  </tbody>
</table>

<h2>4. Automated and AI-based processing</h2>
<p>We use automated and AI-based tools to answer enquiries, sort and route leads, assist calls and check listings. For human review of any listing rejection or verification decision, write to <a href="mailto:grievance@propira.com">grievance@propira.com</a>.</p>

<h2>5. Who we share your data with</h2>
<ul>
  <li>The other party to your enquiry or transaction (buyer/tenant and owner/landlord/developer/broker).</li>
  <li>Propira staff and authorised partners bound by confidentiality.</li>
  <li>Service providers (cloud hosting, WhatsApp, SMS/calling, email, analytics, payment gateways).</li>
  <li>Independent advocates engaged on a per-deal basis for legal verification.</li>
  <li><strong>Om Shiv Buildvision Private Limited</strong>, only when you enquire about an "Associate Listing".</li>
  <li>Government, regulatory and law-enforcement authorities where required by law.</li>
</ul>
<p><strong>Private documents stay private</strong> and are never displayed on the public website. <strong>We do not sell your personal data.</strong></p>

<h2>6. Where your data is stored</h2>
<p>Your data is stored on secure servers. Any cross-border processing by service providers is done only as permitted under Indian law.</p>

<h2>7. How long we keep your data</h2>
<table>
  <thead><tr><th>Data</th><th>Retention</th></tr></thead>
  <tbody>
    <tr><td>Contact details with marketing consent</td><td>Until you withdraw marketing consent</td></tr>
    <tr><td>Enquiry and lead data without marketing consent</td><td>Up to 3 years from last interaction</td></tr>
    <tr><td>Account and listing data</td><td>While active, and up to 3 years after closure</td></tr>
    <tr><td>Call recordings and chat transcripts</td><td>Up to 3 years from date of call/chat</td></tr>
    <tr><td>Verification documents and videos</td><td>Up to 3 years after listing is closed</td></tr>
    <tr><td>Invoices, payouts, tax and accounting records</td><td>8 years, or longer if required by law</td></tr>
    <tr><td>Anonymised property and market data</td><td>Without time limit</td></tr>
  </tbody>
</table>

<h2>8. Your rights</h2>
<p>You have the right to access, correct/update, erase data, withdraw consent, nominate a representative, and raise a grievance with us at <a href="mailto:grievance@propira.com">grievance@propira.com</a> or with the Data Protection Board of India.</p>

<h2>9. Marketing messages</h2>
<p>Verifying by OTP or submitting an enquiry is not marketing consent. Marketing consent is optional and separate; reply "STOP" or write to <a href="mailto:grievance@propira.com">grievance@propira.com</a> to withdraw.</p>

<h2>10. Children</h2>
<p>The Platform is meant only for persons aged 18 years or above.</p>

<h2>11. Security</h2>
<p>We use encryption in transit, access controls, 2FA for staff accounts, and role-based access.</p>

<h2>12. Cookies</h2>
<p>We use necessary cookies and, with your consent, analytics and advertising cookies.</p>

<h2>13. Third-party sites</h2>
<p>Third-party sites are governed by their own privacy policies.</p>

<h2>14. Changes to this Policy</h2>
<p>Updated versions will be posted here with a new effective date.</p>

<h2>15. Grievance Officer and contact</h2>
<p>Contact <a href="mailto:grievance@propira.com">grievance@propira.com</a> (<a href="/grievance">www.propira.com/grievance</a>). Acknowledged within 24 hours; resolved within 7 days.</p>

<h2>16. Governing law</h2>
<p>Governed by the laws of India, with exclusive jurisdiction of the courts at <strong>Alwar, Rajasthan</strong>.</p>
""".strip(),
    },
    {
        "slug": "disclaimer",
        "badge": "Legal Notice",
        "title": "Platform",
        "highlight": "Disclaimer",
        "subtitle": "Please read this Disclaimer carefully before relying on any listing, price, verification badge, or automated response on Propira.",
        "meta_line": "Propira Global Private Limited | www.propira.com | Effective: 2026",
        "content_html": """
<blockquote><strong>Important:</strong> Always verify a property's title, documents and approvals independently before paying any money. Pay only to the bank account of <strong>Propira Global Private Limited</strong> against a proper invoice. Propira does not accept cash, and Propira staff will never ask for your OTP or password.</blockquote>

<h2>1. General information only</h2>
<p>The information on www.propira.com, our apps, WhatsApp and other channels (the "Platform") is provided by Propira Global Private Limited ("Propira") for general information. It is not legal, financial, tax, valuation or investment advice.</p>

<h2>2. Information provided by others</h2>
<p>Most listings, photos, prices and descriptions on the Platform are provided by owners, brokers, developers and partners. Unless marked "AI Verified", Propira has not checked that information.</p>

<h2>3. What "AI Verified" means and does not mean</h2>
<p>A listing marked <strong>Owner Declared</strong> has not been verified by us. A listing marked <strong>AI Verified</strong> passed automated OTP, live location-tagged video, and declaration checks. <strong>AI Verified does not mean physical inspection or legal title verification.</strong></p>
<p>For confirmed deals handled by Propira, our team performs physical verification and arranges a legal opinion from an independent advocate. Propira does not itself give legal opinions.</p>

<h2>3A. Enquiry is not a booking</h2>
<p>Sending an enquiry, viewing a contact number or booking a site visit does not reserve or book a property.</p>

<h2>3B. Direct deals between users</h2>
<p>Where Propira is not engaged for brokerage, Propira is not a party to the transaction and verification/payments are solely between the parties.</p>

<h2>4. Prices, area, photos and location</h2>
<p>Prices, rents, measurements and map locations are indicative and subject to change without notice.</p>

<h2>5. Approvals, land use and documents</h2>
<p>Verify ownership, title chain, mutation, land conversion (e.g. Section 90-A of the Rajasthan Land Revenue Act, 1956), building plans, patta/lease conditions, and RERA registration independently before paying any token amount.</p>

<h2>6. RERA projects</h2>
<p>Project details are provided by the developer under RERA, 2016. Check the state RERA authority website before booking.</p>

<h2>7. No assured returns</h2>
<p><strong>Propira does not offer assured returns, guaranteed appreciation, buy-back arrangements or pooled investment schemes.</strong></p>

<h2>8. AI tools and automated responses</h2>
<p>AI-generated answers and estimates are for information only. Commitments are binding only when confirmed in writing by an authorised Propira representative.</p>

<h2>9. Third parties</h2>
<p>Third-party loans, legal, valuation and interior services are governed by their own terms.</p>

<h2>10. Brokers and partners</h2>
<p>Brokers, channel partners, referral partners and franchise partners are independent businesses. Confirm association via <a href="mailto:support@propira.com">support@propira.com</a>.</p>

<h2>11. Associate Listings</h2>
<p>Our directors are also directors of <strong>Om Shiv Buildvision Private Limited</strong>. Its properties are marked "Associate Listing" on the Platform.</p>

<h2>12. Fraud warning</h2>
<p>Propira will never ask you to pay to a personal bank account, UPI ID, wallet, or in cash. Report suspicious requests to <a href="mailto:grievance@propira.com">grievance@propira.com</a>.</p>

<h2>13. Liability and disputes</h2>
<p>Subject to our <a href="/terms-of-use">Terms of Use</a> and exclusive jurisdiction of the courts at <strong>Alwar, Rajasthan</strong>.</p>

<h2>14. Contact</h2>
<p>Grievance Officer: <a href="mailto:grievance@propira.com">grievance@propira.com</a> (<a href="/grievance">www.propira.com/grievance</a>) | General enquiries: <a href="mailto:support@propira.com">support@propira.com</a></p>
""".strip(),
    },
    {
        "slug": "grievance",
        "badge": "Statutory Redressal",
        "title": "Grievance",
        "highlight": "Officer",
        "subtitle": "In accordance with the Information Technology Act, 2000, the Consumer Protection (E-Commerce) Rules, 2020 and the Digital Personal Data Protection Act, 2023, the details of our Grievance Officer are given below.",
        "meta_line": "Propira Global Private Limited | www.propira.com/grievance",
        "content_html": """
<h2>Grievance Officer Details</h2>
<table>
  <tbody>
    <tr><th>Name</th><td>Naresh Singh</td></tr>
    <tr><th>Designation</th><td>Grievance Officer</td></tr>
    <tr><th>Company</th><td>Propira Global Private Limited (CIN U70101RJ2015PTC047177)</td></tr>
    <tr><th>Email</th><td><a href="mailto:grievance@propira.com">grievance@propira.com</a></td></tr>
    <tr><th>Working days</th><td>Monday to Saturday, 10:00 am to 6:00 pm</td></tr>
  </tbody>
</table>

<h2>How we handle complaints</h2>
<ul>
  <li>We acknowledge every complaint within <strong>24 hours</strong>.</li>
  <li>We resolve complaints within <strong>7 days</strong> of receipt.</li>
  <li>Complaints about unlawful content are acted upon within <strong>36 hours</strong>.</li>
  <li>Complaints about content showing nudity, sexual acts, impersonation or morphed images are acted upon within <strong>2 hours</strong>.</li>
  <li>Where the law requires a shorter time, we follow that time.</li>
</ul>

<h2>What to include in your complaint</h2>
<p>Please mention your name, registered mobile number or email, the listing link or ID (if any), and a short description of the issue with any supporting screenshots.</p>

<h2>Personal data requests</h2>
<p>Requests to access, correct or erase your personal data, or to withdraw consent, may also be sent to <a href="mailto:grievance@propira.com">grievance@propira.com</a>, as described in our <a href="/privacy-policy">Privacy Policy</a>.</p>
""".strip(),
    },
    {
        "slug": "deal-verification",
        "badge": "Pre-Token Safeguard",
        "title": "Deal Verification",
        "highlight": "Acknowledgment",
        "subtitle": "To be signed by the buyer / tenant before paying any token amount or signing any agreement on a confirmed deal handled by Propira Global Private Limited.",
        "meta_line": "Propira Global Private Limited (CIN U70101RJ2015PTC047177) | Place: Alwar, Rajasthan",
        "content_html": """
<blockquote><strong>Pre-Token Policy:</strong> We advise buyers and tenants not to pay any token amount or sign any agreement before physical verification and the independent advocate's legal opinion are complete.</blockquote>

<h2>Details Recorded in the Acknowledgment</h2>
<table>
  <tbody>
    <tr><th>Buyer / Tenant name</th><td>Recorded at deal closing</td></tr>
    <tr><th>Mobile number</th><td>Recorded at deal closing</td></tr>
    <tr><th>Property (Listing ID, address / khasra no.)</th><td>Recorded at deal closing</td></tr>
    <tr><th>Seller / Landlord name</th><td>Recorded at deal closing</td></tr>
    <tr><th>Date of physical verification by Propira</th><td>Recorded at deal closing</td></tr>
    <tr><th>Advocate's name and enrolment no.</th><td>Recorded at deal closing</td></tr>
    <tr><th>Date of advocate's legal opinion</th><td>Recorded at deal closing</td></tr>
  </tbody>
</table>

<h2>I confirm that:</h2>
<ol>
  <li>I have received and read the legal opinion on the above property, issued to me by the advocate named above.</li>
  <li>I understand that the legal opinion is the <strong>independent professional opinion of the advocate</strong>, who was engaged for this deal and is not an employee of Propira, limited to the documents and scope stated in it. <strong>Propira has not itself carried out legal verification or given me any legal opinion.</strong></li>
  <li>I was free, and remain free, to get my own legal check done by any advocate of my choice.</li>
  <li>Propira's physical verification, done on the date stated above, only confirmed that the property exists at the stated location and matches the listing details as observed on that date. It is not a survey, measurement or valuation.</li>
  <li>Propira has shared with me all documents it received for this property, and has informed me of any known issues disclosed in the record.</li>
  <li>I am deciding to proceed with this deal of my own free will, after considering the above.</li>
  <li>I will make payments for the property only to the seller / landlord as per our written agreement, and any brokerage only to the bank account of Propira Global Private Limited. I will not pay any cash to any Propira employee or partner.</li>
  <li>Subject to applicable law, Propira is not responsible for the contents of the advocate's legal opinion.</li>
</ol>

<p><em>One signed copy for the buyer / tenant and one for Propira's records. This acknowledgment is governed by Propira's <a href="/terms-of-use">Terms of Use</a>, including the dispute resolution clause and the jurisdiction of the courts at Alwar, Rajasthan.</em></p>
""".strip(),
    },
]
