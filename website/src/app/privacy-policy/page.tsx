import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LiveLegalPage } from '@/components/LiveLegalPage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Privacy Policy | Propira',
  description:
    'Privacy Policy for Propira Global Private Limited (www.propira.com) under the Digital Personal Data Protection Act, 2023 and IT Act, 2000.',
  alternates: { canonical: '/privacy-policy' },
};

const DATA_PURPOSE_ROWS = [
  {
    purpose: 'Respond to your enquiry, share matching properties, arrange site visits',
    basis: 'Your consent, or data you voluntarily provide for this purpose',
  },
  {
    purpose: 'Create and manage your account and listings',
    basis: 'Your consent',
  },
  {
    purpose: 'Verify listings, ownership and identity, and prevent fraud',
    basis: 'Your consent, and to protect users of the Platform',
  },
  {
    purpose: 'Route your enquiry to the right Propira staff member or authorised partner',
    basis: 'Your consent',
  },
  {
    purpose: 'Pay brokers, channel partners and franchise partners, and deduct tax',
    basis: 'Contract and legal obligation',
  },
  {
    purpose: 'Keep accounts, invoices and tax records',
    basis: 'Legal obligation',
  },
  {
    purpose: 'Record calls for quality, training, verification and dispute resolution',
    basis: 'Your consent (you are informed at the start of the call)',
  },
  {
    purpose: 'Send you information about properties, projects, offers and services of Propira, now and in the future',
    basis: 'Your separate marketing consent, which you can withdraw at any time',
  },
  {
    purpose: 'Prepare property price trends, market research and reports',
    basis: 'Anonymised or aggregated data that does not identify you',
  },
  {
    purpose: 'Improve the Platform, security and analytics',
    basis: 'Your consent (through cookie settings where applicable)',
  },
  {
    purpose: 'Comply with law, court orders and lawful requests from authorities',
    basis: 'Legal obligation',
  },
];

const RETENTION_ROWS = [
  {
    data: 'Contact details and preferences, where you have given marketing consent',
    retention: 'Until you withdraw your marketing consent',
  },
  {
    data: 'Enquiry and lead data, without marketing consent',
    retention: 'Up to 3 years from your last interaction with us',
  },
  {
    data: 'Account and listing data',
    retention: 'While your account is active, and up to 3 years after closure',
  },
  {
    data: 'Call recordings and chat transcripts',
    retention: 'Up to 3 years from the date of the call or chat',
  },
  {
    data: 'Verification documents and videos',
    retention: 'Up to 3 years after the listing is closed',
  },
  {
    data: 'Invoices, payouts, tax and accounting records',
    retention: '8 years, or longer if required by law',
  },
  {
    data: 'Property and market data with personal identifiers removed',
    retention: 'May be kept without time limit',
  },
];

const SECTIONS = [
  { id: 'sec-1', label: '1. Who We Are' },
  { id: 'sec-2', label: '2. Personal Data We Collect' },
  { id: 'sec-3', label: '3. Why We Use Your Data' },
  { id: 'sec-4', label: '4. Automated & AI Processing' },
  { id: 'sec-5', label: '5. Who We Share Your Data With' },
  { id: 'sec-6', label: '6. Where Your Data Is Stored' },
  { id: 'sec-7', label: '7. How Long We Keep Your Data' },
  { id: 'sec-8', label: '8. Your Rights' },
  { id: 'sec-9', label: '9. Marketing Messages' },
  { id: 'sec-10', label: '10. Children' },
  { id: 'sec-11', label: '11. Security' },
  { id: 'sec-12', label: '12. Cookies' },
  { id: 'sec-13', label: '13. Third-Party Sites' },
  { id: 'sec-14', label: '14. Changes to This Policy' },
  { id: 'sec-15', label: '15. Grievance Officer & Contact' },
  { id: 'sec-16', label: '16. Governing Law' },
];

export default function PrivacyPolicyPage() {
  return (
    <LiveLegalPage
      slug="privacy-policy"
      fallbackBadge="DPDP Act 2023 Compliant"
      fallbackTitle="Privacy"
      fallbackHighlight="Policy"
      fallbackSubtitle="This Privacy Policy explains how Propira Global Private Limited collects, uses, shares and protects your personal data across our website, apps, WhatsApp and phone channels."
      fallbackMetaLine="Propira Global Private Limited (CIN U70101RJ2015PTC047177) | www.propira.com | Effective: 2026"
      sections={SECTIONS}
      fallbackContent={
        <>
      <section id="sec-1" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">1. Who we are</h2>
        <p>
          This Privacy Policy explains how <strong>Propira Global Private Limited</strong> (CIN
          U70101RJ2015PTC047177) (&quot;<strong>Propira</strong>&quot;, &quot;<strong>we</strong>
          &quot;, &quot;<strong>us</strong>&quot;) collects, uses, shares and protects your personal
          data when you use www.propira.com, our mobile apps, WhatsApp and other messaging channels,
          phone lines and related services (the &quot;<strong>Platform</strong>&quot;).
        </p>
        <p>
          We process personal data in accordance with the Digital Personal Data Protection Act,
          2023, the rules made under it, the Information Technology Act, 2000 and other applicable
          laws. This Policy should be read with our{' '}
          <Link href="/terms-of-use" className="font-bold text-[#D7191F] hover:underline">
            Terms of Use
          </Link>
          .
        </p>
      </section>

      <section id="sec-2" className="scroll-mt-24 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900">2. Personal data we collect</h2>

        <div>
          <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">(a) Data you give us</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>Name, mobile number, email, city and your requirement (buy, sell, rent, budget, location).</li>
            <li>Property details, photos, videos, price and documents you upload, such as ownership papers, approvals or identity proof, for listing or verification.</li>
            <li>Site-visit or verification videos and photos, which may include location (geo-tag) and time information.</li>
            <li>Messages, feedback and communications with us.</li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">
            (b) Data of brokers, channel partners, developers and franchise partners
          </h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>Name, firm details, PAN, GSTIN, RERA registration number, bank account details for payouts, and agreement and transaction records.</li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">(c) Calls, chats and AI interactions</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>Recordings and transcripts of calls, and records of WhatsApp and chat conversations with Propira, including those handled by automated or AI-based assistants.</li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">(d) Data collected automatically</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>IP address, device and browser type, pages visited, approximate location, and cookie identifiers.</li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">(e) Data from others</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>Enquiries received through advertising platforms, property portals, social media lead forms, or from a broker or channel partner who refers you to us. Where someone shares your details with us, they confirm they are permitted to do so.</li>
          </ul>
        </div>

        <p className="font-semibold text-slate-900">
          We do not collect or store your debit or credit card details. Payments are processed by
          authorised payment gateways.
        </p>
      </section>

      <section id="sec-3" className="scroll-mt-24 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900">3. Why we use your data</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#1E1E1E] text-white">
              <tr>
                <th className="px-4 py-3 font-bold">Purpose</th>
                <th className="px-4 py-3 font-bold">Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {DATA_PURPOSE_ROWS.map((row) => (
                <tr key={row.purpose} className="hover:bg-[#F7F7F8]">
                  <td className="px-4 py-3 text-slate-800">{row.purpose}</td>
                  <td className="px-4 py-3 text-slate-600">{row.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="sec-4" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          4. Automated and AI-based processing
        </h2>
        <p>
          We use automated and AI-based tools to answer enquiries, sort and route leads, assist calls
          and check listings. AI outputs may contain errors, so pricing, negotiation and commitments
          are confirmed by an authorised Propira representative. If a listing is rejected or is not
          marked &quot;AI Verified&quot; by our verification process,{' '}
          <strong>you may ask for a human review</strong> by writing to{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>
          .
        </p>
      </section>

      <section id="sec-5" className="scroll-mt-24 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900">5. Who we share your data with</h2>
        <p>We share only the data needed for the purpose:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>The other party to your enquiry or transaction:</strong> for example, a buyer&apos;s
            contact details with the owner, landlord, developer or broker of the property they
            enquired about, and vice versa.
          </li>
          <li>
            <strong>Propira staff and authorised partners</strong> (brokers, channel partners,
            franchise partners) handling your enquiry. They are bound by written confidentiality and
            data-protection obligations.
          </li>
          <li>
            <strong>Service providers</strong> who process data on our behalf, such as cloud hosting,
            WhatsApp and messaging providers, calling and SMS providers, email, analytics and
            payment gateways, under contracts that require them to protect your data.
          </li>
          <li>
            <strong>Independent advocates</strong> engaged on a per-deal basis for legal verification,
            who receive the property documents and the buyer&apos;s or tenant&apos;s details needed
            for their opinion, under written confidentiality obligations.
          </li>
          <li>
            <strong>Om Shiv Buildvision Private Limited</strong>, our associate company, only when
            you enquire about one of its properties marked &quot;Associate Listing&quot;.
          </li>
          <li>
            <strong>Government, regulatory and law-enforcement authorities</strong>, where required by
            law.
          </li>
          <li>
            <strong>A successor entity</strong> in case of a merger, restructuring or transfer of
            business, which will remain bound by this Policy.
          </li>
        </ul>
        <p>
          <strong>Owner contact details.</strong> An owner&apos;s mobile number is shown only where
          the owner has allowed it while posting the property, and only to users who have verified
          their own number by OTP. When a user views an owner&apos;s number, that user&apos;s name
          and number may be shared with the owner. We keep a record of each contact view and may
          limit or block views to prevent misuse.
        </p>
        <p>
          <strong>Private documents stay private.</strong> Ownership documents, identity proof and
          verification videos you submit are used only for verification and the transaction, and are{' '}
          <strong>never displayed on the public website</strong>.
        </p>
        <p className="font-semibold text-slate-900">
          We do not sell your personal data. Property details you publish in a listing are visible
          to the public.
        </p>
      </section>

      <section id="sec-6" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">6. Where your data is stored</h2>
        <p>
          Your data is stored on secure servers. Some of our service providers may process data
          outside India. Any such transfer is made only as permitted under Indian law.
        </p>
      </section>

      <section id="sec-7" className="scroll-mt-24 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900">7. How long we keep your data</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#1E1E1E] text-white">
              <tr>
                <th className="px-4 py-3 font-bold">Data</th>
                <th className="px-4 py-3 font-bold">Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {RETENTION_ROWS.map((row) => (
                <tr key={row.data} className="hover:bg-[#F7F7F8]">
                  <td className="px-4 py-3 text-slate-800">{row.data}</td>
                  <td className="px-4 py-3 text-slate-600">{row.retention}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          After these periods we delete the personal data or anonymise it so that it no longer
          identifies you, unless we must keep it longer by law or for a pending or reasonably
          expected legal claim.
        </p>
      </section>

      <section id="sec-8" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">8. Your rights</h2>
        <p>You have the right to:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Access</strong> a summary of your personal data we process and who we have shared it with;</li>
          <li><strong>Correct, complete or update</strong> your data;</li>
          <li><strong>Erase</strong> your data, where it is no longer required for the purpose or by law;</li>
          <li><strong>Withdraw consent</strong> at any time, as easily as you gave it;</li>
          <li><strong>Nominate</strong> a person to exercise your rights in case of death or incapacity;</li>
          <li><strong>Raise a grievance</strong> with us, and thereafter with the Data Protection Board of India.</li>
        </ul>
        <p>
          To exercise any right, write to{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>{' '}
          from your registered email or mobile. We may verify your identity before acting.
          Withdrawing consent does not affect processing already done, and some services may stop
          working without the data they need.
        </p>
      </section>

      <section id="sec-9" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">9. Marketing messages</h2>
        <p>
          <strong>
            Verifying your mobile number by OTP, or submitting an enquiry, is not marketing consent.
          </strong>{' '}
          Marketing consent is taken separately, through an option that is not pre-selected.
        </p>
        <p>
          If you give your marketing consent, Propira may use your contact details and stated
          property preferences to send you information about properties, projects, offers and
          services of Propira, including Associate Listings, by call, WhatsApp, SMS or email,{' '}
          <strong>now and in the future</strong>, until you withdraw that consent. Marketing consent
          is optional and is not a condition for using the Platform.
        </p>
        <p>
          You can withdraw it at any time by replying &quot;STOP&quot; on WhatsApp or SMS, or by
          writing to{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>
          . We will still send messages about your active enquiry, listing or transaction.
        </p>
      </section>

      <section id="sec-10" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">10. Children</h2>
        <p>
          The Platform is meant only for persons aged 18 years or above. We do not knowingly collect
          personal data of children. If you believe a child has shared data with us, contact us and
          we will delete it.
        </p>
      </section>

      <section id="sec-11" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">11. Security</h2>
        <p>
          We use reasonable security measures, including encryption in transit, access controls,
          two-step verification for staff accounts, and limited role-based access. No system is
          completely secure. In case of a personal data breach, we will inform the Data Protection
          Board of India and affected users as required by law.
        </p>
      </section>

      <section id="sec-12" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">12. Cookies</h2>
        <p>
          We use necessary cookies to run the Platform and, with your consent, analytics and
          advertising cookies. You can manage cookies through our cookie banner or your browser
          settings.
        </p>
      </section>

      <section id="sec-13" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">13. Third-party sites</h2>
        <p>
          Links to third-party websites and services are governed by their own privacy policies. We
          are not responsible for their practices.
        </p>
      </section>

      <section id="sec-14" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">14. Changes to this Policy</h2>
        <p>
          We may update this Policy. The updated version will be posted here with a new effective
          date. For material changes, we will also notify registered users by email, SMS or WhatsApp.
        </p>
      </section>

      <section id="sec-15" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">15. Grievance Officer and contact</h2>
        <p>
          For any question, request or complaint about your personal data, contact our{' '}
          <strong>Grievance Officer</strong> at{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>
          . The name and contact details of our current Grievance Officer are published at{' '}
          <Link href="/grievance" className="font-bold text-[#D7191F] hover:underline">
            www.propira.com/grievance
          </Link>
          .
        </p>
        <p>
          We will acknowledge your request within 24 hours and resolve it within 7 days of receipt,
          or within any shorter time required by law.
        </p>
      </section>

      <section id="sec-16" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">16. Governing law</h2>
        <p>
          This Policy is governed by the laws of India. Disputes are subject to the dispute
          resolution clause and the exclusive jurisdiction of the courts at{' '}
          <strong>Alwar, Rajasthan</strong>, as set out in our{' '}
          <Link href="/terms-of-use" className="font-bold text-[#D7191F] hover:underline">
            Terms of Use
          </Link>
          . This does not affect any right you have under the Digital Personal Data Protection Act,
          2023 to approach the Data Protection Board of India.
        </p>
      </section>
        </>
      }
    />
  );
}
