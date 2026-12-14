# Propira – Legal Pages & Compliance Setup (Developer Instructions)
Date: 11 December 2026 | Website: www.propira.com

Saath mein 6 PDF files hain. Neeche diya hai ki kaun si file kahan aur kaise lagani hai.

---

## 1. Website pages banane hain (5 pages)

PDF ka text **HTML page par text ke roop mein** daalna hai (sirf PDF upload/link nahi). Har page ke top par **"Effective date: 11 December 2026"** likhna hai (PDF mein bhi yahi date hai).

| Page URL | Source file | Kya hai |
|---|---|---|
| /terms | Propira_Terms_of_Use.pdf | Website use karne ke niyam |
| /privacy | Propira_Privacy_Policy.pdf | Data kaise lete/use karte hain (DPDP Act) |
| /disclaimer | Propira_Disclaimer.pdf | Chetavaniyan / limitations |
| /about | Propira_About_Us.pdf | Company parichay |
| /grievance | Propira_Grievance_Officer.pdf | Shikayat adhikari ki details |

- Heading aur numbering (1, 1.1, 9A.1 etc.) PDF jaisi hi rakhein — dusre documents mein clause numbers ka reference hai.
- Pages mobile par bhi achhe se padhe jane chahiye.
- Office ka address kahin bhi nahi dikhana hai.
- Brand name sirf **"Propira"** ya **"Propira Global"** — "Propira Alwar" kahin nahi.

---

## 2. Footer (har page par)
Ye 5 links footer mein hamesha dikhne chahiye:
**About Us | Terms of Use | Privacy Policy | Disclaimer | Grievance**

Footer line: `© Propira Global Private Limited. All rights reserved.`

---

## 3. Forms par consent (signup, enquiry, listing, CP/partner form)

**Checkbox 1 – zaroori (required):**
`[ ] I agree to the Terms of Use and Privacy Policy.` (dono words link hon)
- Pehle se tick NAHI hona chahiye.
- Bina tick kiye form submit na ho.

**Checkbox 2 – optional (marketing):**
`[ ] Send me property updates and offers on WhatsApp, SMS, call and email.`
- Pehle se tick NAHI. Optional rakhna hai.
- Database mein save karein: consent diya ya nahi, date-time, kis form se.
- "STOP" reply ya unsubscribe par consent = false ho jaye.

**OTP:** mobile number OTP se verify. OTP verify hona marketing consent NAHI maana jayega.

---

## 4. Listing page par labels

- Har listing par ek label: **"AI Verified"** ya **"Owner Declared"**.
- "AI Verified" ke saath jaanch ki **date** dikhayein (e.g. "AI Verified on 10 Dec 2026") aur ek chhota "What does this mean?" link → /disclaimer.
- Om Shiv Buildvision ki properties par tag: **"Associate Listing"**.
- RERA project ho to RERA number dikhana zaroori.
- Property page ke neeche line: `Please read our Disclaimer before making any decision.` → /disclaimer

---

## 5. Owner / landlord contact number ka rule (bahut zaroori)

- **Sale properties:** owner/seller ka number **kabhi nahi dikhega**. Sirf **"Enquire"** button — lead Propira CRM mein jayegi.
- **Rent / PG properties:** number dikhana Propira ki marzi par:
  - Admin panel mein **ON/OFF switch** (global level).
  - Shartein set karne ka option: rent limit (e.g. ₹X se upar = sirf lead, number nahi), location, property type.
  - Number sirf **OTP-verified user** ko, aur tabhi jab landlord ne listing ke waqt allow kiya ho.
  - Har "view number" ka **log**: user, listing, date-time.
  - Ek user per din kitne numbers dekh sakta hai — limit admin set kar sake.
  - Number ke saath ye text: `Propira is not a party to direct deals. Verify the property and documents yourself with your own legal expert.`

---

## 6. Calls, WhatsApp aur AI
- Call system par announcement: **"This call may be recorded for quality and verification."**
- AI chat/assistant ho to pehle message mein: `You are chatting with an automated assistant. Type HUMAN to talk to our team.`

---

## 7. Payments
- Website par payment sirf **Propira Global Private Limited** ke account mein (payment gateway se).
- Card details hamare server par save NAHI honge — sirf gateway handle kare.
- Payment page par line: `Propira does not accept cash. Pay only to Propira Global Private Limited.`

---

## 8. Data aur security
- Ownership documents, ID proof, verification videos **public website par kabhi nahi** dikhne chahiye — sirf admin ko.
- Admin panel access role-based ho; data **export sirf Admin role** kar sake.
- Har lead ka source save ho (buyer / seller / rent / PG + kahan se aaya).

---

## 9. Grievance
- /grievance page par: Grievance Officer **Naresh Singh**, email **grievance@propira.com**, working hours (owner bharenge).
- grievance@propira.com email chalu ho aur inbox regular check ho.

---

## 10. Purane documents hatane hain
- Website se **purane "Terms and Conditions" aur "Privacy Policy" poori tarah hatayein** (jinmein "23, Alkapuri" address hai).
- Purane pages ke URLs ko naye pages par **301 redirect** karein.
- **propira.in** → **propira.com** par 301 redirect (blog sirf propira.com par rahe).
- Website ke purane band social links (Twitter, Flickr, YouTube jo chalu nahi) hata dein.

---

## 11. Office use only (website par NAHI)
- **Propira_Deal_Verification_Acknowledgment.pdf** — har deal mein token/agreement se pehle buyer/tenant se sign karwana. Website par upload nahi karna.

---

## Checklist (karke tick karein)
- [ ] 5 legal pages live (/terms, /privacy, /disclaimer, /about, /grievance)
- [ ] Footer links har page par
- [ ] Consent checkboxes (required + optional marketing) sab forms par
- [ ] AI Verified / Owner Declared / Associate Listing labels
- [ ] Sale par owner number band; Rent/PG number switch + shartein + log
- [ ] Call recording notice / AI notice
- [ ] Documents private, export sirf Admin
- [ ] Purane docs hataye + redirects
- [ ] propira.in → propira.com redirect

Koi doubt ho to Deepak Solanki se confirm karein.
