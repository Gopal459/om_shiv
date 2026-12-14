import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { LiveLegalPage } from '@/components/LiveLegalPage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Disclaimer | Propira',
  description:
    'Important legal disclaimer for Propira Global Private Limited (www.propira.com), listing verification, RERA projects, AI tools, and fraud warnings.',
  alternates: { canonical: '/disclaimer' },
};

const SECTIONS = [
  { id: 'sec-1', label: '1. General Information Only' },
  { id: 'sec-2', label: '2. Information Provided by Others' },
  { id: 'sec-3', label: '3. What "AI Verified" Means' },
  { id: 'sec-3a', label: '3A. Enquiry is Not a Booking' },
  { id: 'sec-3b', label: '3B. Direct Deals Between Users' },
  { id: 'sec-4', label: '4. Prices, Area, Photos & Location' },
  { id: 'sec-5', label: '5. Approvals, Land Use & Documents' },
  { id: 'sec-6', label: '6. RERA Projects' },
  { id: 'sec-7', label: '7. No Assured Returns' },
  { id: 'sec-8', label: '8. AI Tools & Automated Responses' },
  { id: 'sec-9', label: '9. Third Parties' },
  { id: 'sec-10', label: '10. Brokers and Partners' },
  { id: 'sec-11', label: '11. Associate Listings' },
  { id: 'sec-12', label: '12. Fraud Warning' },
  { id: 'sec-13', label: '13. Liability and Disputes' },
  { id: 'sec-14', label: '14. Contact' },
];

export default function DisclaimerPage() {
  return (
    <LiveLegalPage
      slug="disclaimer"
      fallbackBadge="Legal Notice"
      fallbackTitle="Platform"
      fallbackHighlight="Disclaimer"
      fallbackSubtitle="Please read this Disclaimer carefully before relying on any listing, price, verification badge, or automated response on Propira."
      fallbackMetaLine="Propira Global Private Limited | www.propira.com | Effective: 2026"
      sections={SECTIONS}
      fallbackContent={
        <>
      {/* Important Callout */}
      <div className="rounded-2xl border border-[#D7191F]/25 bg-[#FFF5F5] p-5 flex items-start gap-3.5">
        <AlertTriangle className="w-5 h-5 text-[#D7191F] shrink-0 mt-0.5" />
        <div className="text-sm text-slate-800">
          <strong className="text-[#D7191F]">Important:</strong> Always verify a property&apos;s
          title, documents and approvals independently before paying any money. Pay only to the bank
          account of <strong>Propira Global Private Limited</strong> against a proper invoice.
          Propira does not accept cash, and Propira staff will never ask for your OTP or password.
        </div>
      </div>

      <section id="sec-1" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">1. General information only</h2>
        <p>
          The information on www.propira.com, our apps, WhatsApp and other channels (the
          &quot;<strong>Platform</strong>&quot;) is provided by Propira Global Private Limited
          (&quot;<strong>Propira</strong>&quot;) for general information, to help you identify
          properties and services that may interest you. It is not legal, financial, tax, valuation
          or investment advice. Please take independent professional advice before making any
          decision.
        </p>
      </section>

      <section id="sec-2" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">2. Information provided by others</h2>
        <p>
          Most listings, photos, prices and descriptions on the Platform are provided by owners,
          brokers, developers and partners. Unless a listing is marked &quot;AI Verified&quot;,
          Propira has not checked that information and does not guarantee that it is accurate,
          complete or current.
        </p>
      </section>

      <section id="sec-3" className="scroll-mt-24 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900">
          3. What &quot;AI Verified&quot; means and does not mean
        </h2>
        <p>
          A listing marked <strong>Owner Declared</strong> contains information provided by the person
          listing the property, which has not been verified by us. A listing marked{' '}
          <strong>AI Verified</strong> has passed our automated verification: the owner or
          authorised representative confirmed their mobile number by OTP, submitted a live,
          location-tagged video of the property, and confirmed the listing details through
          declarations.
        </p>
        <p>
          <strong>
            AI Verified does not mean that Propira has physically inspected the property or legally
            verified its title, ownership documents or approvals.
          </strong>{' '}
          It is not a legal title opinion, title search, survey, valuation or guarantee, and it does
          not confirm that a property is free from disputes, encumbrances, loans or claims.
        </p>
        <p>
          For a confirmed deal handled by Propira, once the price is agreed and before any token
          amount is paid or any agreement is signed, Propira&apos;s team carries out a physical
          verification of the property, and Propira arranges a legal opinion on the title from an
          independent advocate engaged on a per-deal basis, who is not an employee of Propira. Deal
          verification is not carried out for every listing.
        </p>
        <p>
          <strong>Propira does not itself carry out legal verification or give legal opinions.</strong>{' '}
          The legal opinion is the independent professional opinion of the advocate, addressed to
          the buyer or tenant and limited to the documents and scope stated in it. You are free to
          get your own legal check done by any advocate of your choice. Please do not pay any token
          amount or sign any agreement before this verification is complete.
        </p>
      </section>

      <section id="sec-3a" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">3A. Enquiry is not a booking</h2>
        <p>
          Sending an enquiry, viewing a contact number or booking a site visit does not reserve,
          hold or book a property for you. A property is reserved only on the terms of a written
          agreement between the buyer or tenant and the seller, landlord or developer.
        </p>
      </section>

      <section id="sec-3b" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">3B. Direct deals between users</h2>
        <p>
          Where Propira only connects an owner with a buyer or tenant and is not engaged for
          brokerage on that deal, Propira is not a party to the transaction. In such direct deals,
          the price, rent, security deposit, sale or rental agreement, payments and the verification
          of the property and its documents are the sole responsibility of the parties themselves.
        </p>
      </section>

      <section id="sec-4" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          4. Prices, area, photos and location
        </h2>
        <p>
          Prices, rents and availability can change at any time without notice. A listed price is the
          price asked by the seller or landlord, not a valuation by Propira. Area and measurements
          are as stated by the person listing the property and may differ from the actual area, so
          please measure the property and check it against the documents.
        </p>
        <p>
          Photos, videos, layouts and 3D or artist&apos;s impressions may be indicative and may not
          show the exact current condition of the property. Map locations, distances and travel
          times are approximate.
        </p>
      </section>

      <section id="sec-5" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          5. Approvals, land use and documents
        </h2>
        <p>
          Before buying, renting or paying any token amount, you are responsible for verifying,
          directly with the relevant authorities and with your own lawyer where needed, the
          ownership, title chain and mutation records of the property; its land use, land conversion
          (for example under Section 90-A of the Rajasthan Land Revenue Act, 1956) and building plan
          approvals; any patta, lease or allotment conditions and dues payable to the local
          authority; and that the property is free from litigation, encumbrances, loans and
          government acquisition. For projects, please also check the project&apos;s RERA
          registration and the details shown on the RERA authority&apos;s website.
        </p>
      </section>

      <section id="sec-6" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">6. RERA projects</h2>
        <p>
          Project details are provided by the developer, who is responsible for them under the Real
          Estate (Regulation and Development) Act, 2016. Where a project is required to be
          registered under RERA, please check its registration number and details on the website of
          the RERA authority of the state concerned before booking. Propira does not knowingly
          promote a project that is required to be registered but is not registered.
        </p>
      </section>

      <section id="sec-7" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">7. No assured returns</h2>
        <p>
          Real estate values can go up or down. Past prices, trends, rental yields or projections
          shown on the Platform are not a promise of future value.{' '}
          <strong>
            Propira does not offer assured returns, guaranteed appreciation, buy-back arrangements
            or pooled investment schemes
          </strong>
          , and no employee or partner is authorised to promise them on our behalf.
        </p>
      </section>

      <section id="sec-8" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          8. AI tools and automated responses
        </h2>
        <p>
          Some answers, summaries, price estimates and recommendations on the Platform are generated
          by automated or AI-based tools. They may be incomplete or wrong. Prices, negotiation,
          tokens and commitments are binding only when confirmed in writing by an authorised Propira
          representative.
        </p>
      </section>

      <section id="sec-9" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">9. Third parties</h2>
        <p>
          Loans, legal services, valuation, interiors and other services offered by banks, lenders
          or service providers are their own services, on their own terms. Links to third-party
          websites are for convenience only and do not mean that Propira endorses them.
        </p>
      </section>

      <section id="sec-10" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">10. Brokers and partners</h2>
        <p>
          Brokers, channel partners, referral partners and franchise partners are independent
          businesses. Propira is responsible only for what it agrees to in writing. Please confirm a
          person&apos;s association with Propira by writing to{' '}
          <a href="mailto:support@propira.com" className="font-bold text-[#D7191F] hover:underline">
            support@propira.com
          </a>{' '}
          before dealing with them.
        </p>
      </section>

      <section id="sec-11" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">11. Associate Listings</h2>
        <p>
          Our directors are also directors of <strong>Om Shiv Buildvision Private Limited</strong>.
          Properties owned by that company are marked &quot;Associate Listing&quot; on the Platform.
        </p>
      </section>

      <section id="sec-12" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">12. Fraud warning</h2>
        <p>
          Propira will never ask you to pay money to a personal bank account, UPI ID or wallet, or in
          cash. If anyone asks you to do so in Propira&apos;s name, do not pay, and report it to{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>
          .
        </p>
      </section>

      <section id="sec-13" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">13. Liability and disputes</h2>
        <p>
          Propira&apos;s liability, and the resolution of any dispute, including the exclusive
          jurisdiction of the courts at <strong>Alwar, Rajasthan</strong>, are governed by our{' '}
          <Link href="/terms-of-use" className="font-bold text-[#D7191F] hover:underline">
            Terms of Use
          </Link>
          . This Disclaimer forms part of, and should be read with, our Terms of Use and{' '}
          <Link href="/privacy-policy" className="font-bold text-[#D7191F] hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>

      <section id="sec-14" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">14. Contact</h2>
        <p>
          Questions or complaints: <strong>Grievance Officer</strong>,{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>{' '}
          (details at{' '}
          <Link href="/grievance" className="font-bold text-[#D7191F] hover:underline">
            www.propira.com/grievance
          </Link>
          )
          <br />
          General enquiries:{' '}
          <a href="mailto:support@propira.com" className="font-bold text-[#D7191F] hover:underline">
            support@propira.com
          </a>
        </p>
      </section>
        </>
      }
    />
  );
}
