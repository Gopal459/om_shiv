import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LiveLegalPage } from '@/components/LiveLegalPage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Terms of Use | Propira',
  description:
    'Terms of Use governing www.propira.com, mobile applications, WhatsApp and related real estate services of Propira Global Private Limited.',
  alternates: { canonical: '/terms-of-use' },
};

const SECTIONS = [
  { id: 'sec-1', label: '1. About These Terms' },
  { id: 'sec-2', label: '2. Eligibility' },
  { id: 'sec-3', label: '3. Your Account' },
  { id: 'sec-4', label: '4. Our Role' },
  { id: 'sec-5', label: '5. Listing a Property' },
  { id: 'sec-6', label: '6. Verification' },
  { id: 'sec-7', label: '7. Fees and Payments' },
  { id: 'sec-8', label: '8. Calls, WhatsApp & AI' },
  { id: 'sec-9', label: '9. Things You Must Not Do' },
  { id: 'sec-9a', label: '9A. Owner Contact Details' },
  { id: 'sec-10', label: '10. Brokers & Partners' },
  { id: 'sec-11', label: '11. Intellectual Property' },
  { id: 'sec-12', label: '12. Third-Party Services' },
  { id: 'sec-13', label: '13. Disclaimers' },
  { id: 'sec-14', label: '14. Limitation of Liability' },
  { id: 'sec-15', label: '15. Indemnity' },
  { id: 'sec-16', label: '16. Suspension & Termination' },
  { id: 'sec-17', label: '17. Grievance Officer' },
  { id: 'sec-18', label: '18. Governing Law & Disputes' },
  { id: 'sec-19', label: '19. Changes to These Terms' },
  { id: 'sec-20', label: '20. General' },
  { id: 'sec-21', label: '21. Contact Us' },
];

export default function TermsOfUsePage() {
  return (
    <LiveLegalPage
      slug="terms-of-use"
      fallbackBadge="Platform Agreement"
      fallbackTitle="Terms of"
      fallbackHighlight="Use"
      fallbackSubtitle="These Terms of Use govern your access to and use of www.propira.com, our mobile applications, WhatsApp and other messaging channels, and related services."
      fallbackMetaLine="Propira Global Private Limited (CIN U70101RJ2015PTC047177) | www.propira.com | Effective date: 11 December 2026"
      sections={SECTIONS}
      fallbackContent={
        <>
      <section id="sec-1" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">1. About these Terms</h2>
        <p>
          <strong>1.1</strong> These Terms of Use (&quot;<strong>Terms</strong>&quot;) govern your
          use of the website www.propira.com, its mobile applications, WhatsApp and other messaging
          channels, and related services (together, the &quot;<strong>Platform</strong>&quot;).
        </p>
        <p>
          <strong>1.2</strong> The Platform is owned and operated by{' '}
          <strong>Propira Global Private Limited</strong> (CIN U70101RJ2015PTC047177), a company
          incorporated under the Companies Act, 2013 (&quot;<strong>Propira</strong>&quot;,
          &quot;<strong>we</strong>&quot;, &quot;<strong>us</strong>&quot;, &quot;<strong>our</strong>&quot;).
        </p>
        <p>
          <strong>1.3</strong> By accessing or using the Platform, creating an account, or listing a
          property, you agree to these Terms, our{' '}
          <Link href="/privacy-policy" className="font-bold text-[#D7191F] hover:underline">
            Privacy Policy
          </Link>{' '}
          and our{' '}
          <Link href="/disclaimer" className="font-bold text-[#D7191F] hover:underline">
            Disclaimer
          </Link>
          . If you do not agree, please do not use the Platform.
        </p>
        <p>
          <strong>1.4</strong> If you are a broker, channel partner, referral partner, developer or
          franchise partner, our Partner Terms and any written agreement you sign with us also
          apply. If there is a conflict, the signed agreement prevails, then the Partner Terms, then
          these Terms.
        </p>
      </section>

      <section id="sec-2" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">2. Eligibility</h2>
        <p>
          <strong>2.1</strong> You must be at least 18 years old and legally competent to enter into
          a contract under Indian law to use the Platform.
        </p>
        <p>
          <strong>2.2</strong> If you use the Platform on behalf of a company, firm or other entity,
          you confirm that you are authorised to bind it, and both you and that entity are bound by
          these Terms.
        </p>
      </section>

      <section id="sec-3" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">3. Your account</h2>
        <p>
          <strong>3.1</strong> You must provide accurate and current information, including your name
          and mobile number. We may verify your mobile number or email by one-time password (OTP).
        </p>
        <p>
          <strong>3.2</strong> You are responsible for all activity on your account. Keep your login
          details and OTPs confidential. Propira staff will <strong>never</strong> ask for your OTP
          or password.
        </p>
        <p>
          <strong>3.3</strong> Tell us immediately at{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>{' '}
          if you suspect unauthorised use of your account.
        </p>
      </section>

      <section id="sec-4" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">4. Our role</h2>
        <p>
          <strong>4.1 Listings by others.</strong> Most properties on the Platform are listed by
          owners, brokers, developers or partners. For these listings, Propira provides the Platform
          as an intermediary under the Information Technology Act, 2000. Unless clearly stated on a
          listing, <strong>Propira is not the owner, seller or landlord</strong> of the property.
        </p>
        <p>
          <strong>4.2 We work only through brokerage.</strong> Propira is a real estate brokerage
          platform. Every enquiry on the Platform, whether to buy, sell, rent, take on lease or for
          paying-guest (PG) accommodation, is handled only by Propira itself or by its authorised
          associate, channel partner, broker partner or franchise partner (together, &quot;
          <strong>Propira Partners</strong>&quot;). Propira does not arrange direct deals between
          buyers and sellers or between tenants and landlords.
        </p>
        <p>
          <strong>4.2A Commission.</strong> Propira, or the Propira Partner handling the enquiry,
          will charge brokerage or commission on the deal, as agreed in writing or as communicated
          before the deal is finalised. Applicable taxes are payable in addition.
        </p>
        <p>
          <strong>4.2B No direct owner contact as of right.</strong> Using the Platform, sending an
          enquiry or registering does not give any user a right to receive the contact details of an
          owner, seller or landlord. Contact details are shared only through Propira or a Propira
          Partner, except as stated in clause 9A.
        </p>
        <p>
          <strong>4.3 RERA-registered projects.</strong> For projects registered under the Real
          Estate (Regulation and Development) Act, 2016 (&quot;<strong>RERA</strong>&quot;),
          Propira facilitates sales only after obtaining real estate agent registration with the
          RERA authority of the state concerned, and displays the project&apos;s RERA registration
          number in its listings and advertisements.
        </p>
        <p>
          <strong>4.4 Associate Listings.</strong> Our directors are also directors of Om Shiv
          Buildvision Private Limited. Properties owned by that company are marked &quot;Associate
          Listing&quot; on the Platform.
        </p>
        <p>
          <strong>4.5</strong> Propira does not provide legal, tax, financial or investment advice. We
          do not offer assured returns, guaranteed appreciation, buy-back arrangements or pooled
          investment schemes.
        </p>
      </section>

      <section id="sec-5" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">5. Listing a property</h2>
        <p>
          <strong>5.1</strong> If you list a property, you confirm that:
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>(a) you are the owner, or are authorised in writing by the owner, to list and offer it;</li>
          <li>(b) all information, photos, videos, prices and documents you provide are true, complete and not misleading;</li>
          <li>(c) you have disclosed any known dispute, litigation, encumbrance, loan or restriction on the property;</li>
          <li>(d) for a RERA-registered project, you have provided its valid RERA registration number;</li>
          <li>(e) you hold the rights to all photos and content you upload.</li>
        </ul>
        <p>
          <strong>5.2</strong> We may ask you for proof of ownership, authority, approvals or
          identity, and may carry out a site visit or a recorded video verification. We may refuse,
          edit, hide or remove any listing at any time, with or without notice, where we reasonably
          believe it is inaccurate, unlawful, duplicate, sold or rented, or in breach of these
          Terms.
        </p>
        <p>
          <strong>5.3</strong> Listings may be removed or marked inactive if not updated within the
          period stated on the Platform.
        </p>
      </section>

      <section id="sec-6" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">6. Verification</h2>
        <p>
          <strong>6.1</strong> Listings carry one of the following labels:
          <br />
          <strong>Owner Declared:</strong> the information was provided by the person listing the
          property and has not been verified by us.
          <br />
          <strong>AI Verified:</strong> the listing has passed our automated verification. The owner
          or authorised representative confirmed their mobile number by OTP, submitted a live,
          location-tagged video of the property, and confirmed the listing details through
          declarations.
        </p>
        <p>
          <strong>6.2</strong>{' '}
          <strong>
            AI Verified does not mean that Propira has physically inspected the property or legally
            verified its title, ownership documents or approvals.
          </strong>{' '}
          It is not a legal title opinion, valuation or guarantee.
        </p>
        <p>
          <strong>6.3 Deal verification.</strong> For a confirmed deal handled by Propira, once the
          buyer and the seller have agreed on the price and before any token amount is paid or any
          agreement is signed: (a) Propira&apos;s team carries out a physical verification of the
          property; and (b) Propira arranges a legal opinion on the title from an{' '}
          <strong>independent advocate engaged on a per-deal basis</strong>, who is not an employee
          of Propira. Deal verification is not carried out for every listing, and its cost is
          included in Propira&apos;s brokerage for that deal.
        </p>
        <p>
          <strong>6.4 Legal opinion is the advocate&apos;s, not Propira&apos;s.</strong> Propira
          does not itself carry out legal verification or give any legal opinion. The legal opinion
          is the independent professional opinion of the advocate, is addressed to the buyer or
          tenant, and is limited to the documents and scope stated in it. The buyer or tenant is
          free to obtain their own legal check from any advocate of their choice, and may be asked
          to sign a written acknowledgment to this effect. Subject to clause 14.3, Propira is not
          responsible for the contents of the advocate&apos;s opinion.
        </p>
        <p>
          <strong>6.5</strong> We advise buyers and tenants not to pay any token amount or sign any
          agreement before deal verification is complete. Anyone who pays earlier does so at their
          own risk.
        </p>
        <p>
          <strong>6.6</strong> Until deal verification is complete, and in every deal where Propira
          is not engaged, you must independently verify title, ownership, approvals, encumbrances
          and physical condition, with your own lawyer or adviser where appropriate, before paying
          any amount.
        </p>
      </section>

      <section id="sec-7" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">7. Fees and payments</h2>
        <p>
          <strong>7.1</strong> Browsing the Platform is free. Listing may be free or paid, as shown
          on the Platform at the time of listing.
        </p>
        <p>
          <strong>7.2</strong> Brokerage, commission, paid listings, promotions and other services
          are charged only as agreed in writing or as shown on the Platform before you pay.
          Applicable taxes, including GST, are payable in addition unless stated otherwise.
        </p>
        <p>
          <strong>7.3</strong>{' '}
          <strong>
            All payments to Propira must be made only to the bank account of Propira Global Private
            Limited
          </strong>
          , through the payment methods shown on the Platform or on our invoice.{' '}
          <strong>Propira does not accept cash.</strong> No employee, broker, channel partner or
          franchise partner is authorised to collect any amount on Propira&apos;s behalf unless we
          confirm it in writing. Propira is not responsible for any payment made to any other person
          or account.
        </p>
        <p>
          <strong>7.4</strong> Payments for a property itself (token, booking amount, sale price or
          rent) are made between the buyer or tenant and the seller, landlord or developer, and are
          governed by the agreement between them. Propira does not hold such money unless agreed in
          writing.
        </p>
        <p>
          <strong>7.5</strong> Refunds for paid services are governed by the terms shown at the time
          of purchase or in the relevant written agreement.
        </p>
        <p>
          <strong>7.6 Paid plans.</strong> Where a paid listing or subscription plan is offered, it
          may renew automatically at the end of its term unless you cancel it before the renewal
          date, as shown at the time of purchase.
        </p>
        <p>
          <strong>7.7 Card details.</strong> Propira does not receive or store your debit card,
          credit card or bank login details. These are entered directly with the authorised payment
          gateway.
        </p>
      </section>

      <section id="sec-8" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">8. Calls, WhatsApp and AI</h2>
        <p>
          <strong>8.1</strong> By sharing your contact details or submitting an enquiry, you agree
          that Propira, its staff and its authorised partners may contact you by phone call,
          WhatsApp, SMS or email{' '}
          <strong>about the enquiry, listing or transaction you have requested</strong>, even if your
          number is registered under the National Do Not Call registry.
        </p>
        <p>
          <strong>8.2</strong>{' '}
          <strong>
            Verifying your mobile number by OTP, or submitting an enquiry, is not consent to receive
            promotional messages.
          </strong>{' '}
          We send promotional calls and messages only if you have given separate marketing consent,
          as described in our{' '}
          <Link href="/privacy-policy" className="font-bold text-[#D7191F] hover:underline">
            Privacy Policy
          </Link>
          . You can withdraw it at any time by replying &quot;STOP&quot; or writing to us.
        </p>
        <p>
          <strong>8.3</strong> Calls with Propira may be recorded for quality, training, verification
          and dispute resolution. Some calls and chats may be handled by automated or AI-based
          assistants. You can ask to speak with a human at any time.
        </p>
        <p>
          <strong>8.4</strong> AI-generated responses, summaries, price estimates and
          recommendations are for information only and may be incomplete or inaccurate. Prices,
          negotiation, tokens and commitments are confirmed only by an authorised Propira
          representative in writing.
        </p>
      </section>

      <section id="sec-9" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">9. Things you must not do</h2>
        <p>You must not:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>(a) post false, misleading, duplicate or fraudulent listings, or list a property without authority;</li>
          <li>(b) impersonate any person, or misrepresent your relationship with Propira;</li>
          <li>(c) collect money from users while claiming to act for Propira;</li>
          <li>(d) contact users through the Platform for any purpose other than a genuine property transaction;</li>
          <li>(e) scrape, copy, harvest or resell data or content from the Platform by automated or manual means without our written permission;</li>
          <li>(f) bypass Propira to avoid fees on a transaction introduced through the Platform, where you have agreed to such fees in writing;</li>
          <li>(g) upload viruses or harmful code, or interfere with the Platform&apos;s security or operation;</li>
          <li>(h) post content that is unlawful, defamatory, obscene, hateful, infringing or otherwise prohibited under the Information Technology Act, 2000 and the rules made under it;</li>
          <li>(i) use the Platform in breach of any applicable law.</li>
        </ul>
      </section>

      <section id="sec-9a" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">9A. Owner contact details</h2>
        <p>
          <strong>9A.1 Discretionary direct contact for rentals.</strong> For selected rental or PG
          listings only, Propira may, at its sole discretion and on such conditions as it decides
          (for example, by rent amount, location or type of property), show a landlord&apos;s
          contact number to users who have verified their own mobile number by OTP, where the
          landlord has allowed it. Propira may change these conditions, route any such enquiry
          through Propira or a Propira Partner instead, or stop showing contact numbers at any time
          without notice.{' '}
          <strong>Owner or seller contact numbers are not shown for properties for sale.</strong>
        </p>
        <p>
          <strong>9A.1A No role of Propira in direct contact.</strong> Where Propira has shown a
          landlord&apos;s number and the parties deal directly, Propira only provides support as a
          platform and is not a party to, agent for or guarantor of that deal. The parties must
          verify the property, the documents and the other party themselves, with advice from their
          own legal expert, and are solely responsible for the rent, deposit, agreement and
          payments. When you view a landlord&apos;s number, your name and number may also be shared
          with that landlord.
        </p>
        <p>
          <strong>9A.2</strong> We record each contact view and may limit the number of contacts a
          user can view in a day. If we reasonably believe contact details are being collected or
          misused, we may block contact views or suspend the account without notice.
        </p>
      </section>

      <section id="sec-10" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          10. Brokers, channel partners and franchise partners
        </h2>
        <p>
          Brokers, channel partners, referral partners and franchise partners are{' '}
          <strong>independent businesses</strong>, not employees or agents of Propira, except to
          the extent stated in a written agreement signed by Propira. Their relationship with
          Propira is governed by the Partner Terms and their written agreements.
        </p>
      </section>

      <section id="sec-11" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">11. Intellectual property</h2>
        <p>
          <strong>11.1</strong> &quot;Propira&quot;, its logo and all Platform content created by us
          belong to Propira Global Private Limited or its licensors. You may not use them without
          our written permission.
        </p>
        <p>
          <strong>11.2</strong> By uploading content (including photos, videos and descriptions), you
          grant Propira a non-exclusive, royalty-free, India-wide licence to host, display, edit for
          format, and use that content to operate and promote the Platform and the listing, for as
          long as the listing is live and for a reasonable period after for record-keeping. You
          keep ownership of your content.
        </p>
      </section>

      <section id="sec-12" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">12. Third-party services and links</h2>
        <p>
          The Platform may link to third-party websites or services, such as banks, lenders, legal
          or valuation service providers. Propira does not control them and is not responsible for
          their services, terms or content. Your dealings with them are solely between you and them.
        </p>
      </section>

      <section id="sec-13" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">13. Disclaimers</h2>
        <p>
          <strong>13.1</strong> The Platform and all information on it are provided on an &quot;as
          is&quot; and &quot;as available&quot; basis. Property details, prices and availability
          can change without notice.
        </p>
        <p>
          <strong>13.2</strong> We try to keep the Platform available and secure, but we do not
          guarantee uninterrupted or error-free service.
        </p>
        <p>
          <strong>13.3</strong> Please also read our{' '}
          <Link href="/disclaimer" className="font-bold text-[#D7191F] hover:underline">
            Disclaimer
          </Link>
          .
        </p>
      </section>

      <section id="sec-14" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">14. Limitation of liability</h2>
        <p>
          <strong>14.1</strong> To the extent permitted by law, Propira is not liable for:
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>(a) any loss arising from a transaction between users, or from information provided by owners, brokers, developers or partners;</li>
          <li>(b) indirect, incidental or consequential loss, or loss of profit, business or data.</li>
        </ul>
        <p>
          <strong>14.2</strong> To the extent permitted by law, Propira&apos;s total liability for
          any claim relating to the Platform or our services is limited to the fees actually paid by
          you to Propira for the specific service giving rise to the claim.
        </p>
        <p>
          <strong>14.2A Rental and PG stays.</strong> If you take a rental property or paying-guest
          (PG) accommodation, you are responsible for the care of your own valuables and belongings
          during your stay.
        </p>
        <p>
          <strong>14.3</strong> Nothing in these Terms limits liability that cannot be limited under
          applicable law, including liability for fraud, or any right you have under the Consumer
          Protection Act, 2019.
        </p>
      </section>

      <section id="sec-15" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">15. Indemnity</h2>
        <p>
          You agree to indemnify Propira, its directors and employees against any third-party
          claim, loss or penalty arising from your breach of these Terms, your listings or content,
          or your violation of any law or third-party right.
        </p>
      </section>

      <section id="sec-16" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">16. Suspension and termination</h2>
        <p>
          We may suspend or terminate your access to the Platform, or remove your content, if you
          breach these Terms or the law, or to protect users or the Platform. You may stop using the
          Platform and ask us to close your account at any time. Clauses that by their nature should
          survive termination (including clauses 11, 14, 15 and 18) will survive.
        </p>
      </section>

      <section id="sec-17" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">17. Grievance Officer</h2>
        <p>
          <strong>17.1</strong> For any complaint about the Platform, a listing, content or our
          services, contact our <strong>Grievance Officer</strong> at{' '}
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
          <strong>17.2</strong> We will acknowledge your complaint within 24 hours and resolve it
          within 7 days of receipt. Complaints about unlawful content will be acted upon within 36
          hours, and complaints about content showing nudity, sexual acts, impersonation or morphed
          images within 2 hours, or within any shorter time required by law.
        </p>
      </section>

      <section id="sec-18" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">18. Governing law and disputes</h2>
        <p>
          <strong>18.1</strong> These Terms are governed by the laws of India.
        </p>
        <p>
          <strong>18.2 Amicable settlement.</strong> Any dispute arising out of or relating to these
          Terms or the Platform shall first be raised with our Grievance Officer. The parties will
          try to settle it in good faith within 30 days.
        </p>
        <p>
          <strong>18.3 Arbitration.</strong> If it is not settled, the dispute shall be referred to
          arbitration by a sole arbitrator appointed by mutual agreement of the parties, failing
          which the arbitrator shall be appointed in accordance with the Arbitration and
          Conciliation Act, 1996.{' '}
          <strong>The seat and venue of arbitration shall be Alwar, Rajasthan.</strong> Proceedings
          shall be in English or Hindi. The award shall be final and binding.
        </p>
        <p>
          <strong>18.4 Courts.</strong> Subject to clause 18.3,{' '}
          <strong>the courts at Alwar, Rajasthan shall have exclusive jurisdiction</strong> over all
          matters arising out of or relating to these Terms, including applications for interim
          relief.
        </p>
        <p>
          <strong>18.5</strong> Nothing in this clause limits any right a consumer may have to
          approach a Consumer Disputes Redressal Commission under the Consumer Protection Act, 2019.
        </p>
      </section>

      <section id="sec-19" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">19. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. The updated version will be posted on this
          page with a new effective date. For material changes, we will also notify registered users
          by email, SMS or WhatsApp. Continued use of the Platform after the effective date means
          you accept the updated Terms.
        </p>
      </section>

      <section id="sec-20" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">20. General</h2>
        <p>
          <strong>20.1 Severability.</strong> If any provision is held invalid, the rest of these
          Terms remain in force.
        </p>
        <p>
          <strong>20.2 No waiver.</strong> Our failure to enforce any right is not a waiver of that
          right.
        </p>
        <p>
          <strong>20.3 Assignment.</strong> You may not transfer your rights under these Terms. We
          may transfer ours to a group company or successor, with notice to you.
        </p>
        <p>
          <strong>20.4 Force majeure.</strong> We are not liable for delay or failure caused by
          events beyond our reasonable control.
        </p>
        <p>
          <strong>20.5 Notices.</strong> We may send notices to the email, mobile number or
          WhatsApp number linked to your account. Legal notices to Propira must be sent by email to{' '}
          <a href="mailto:legal@propira.com" className="font-bold text-[#D7191F] hover:underline">
            legal@propira.com
          </a>{' '}
          and by post to the registered office of Propira Global Private Limited, as recorded with the
          Ministry of Corporate Affairs.
        </p>
        <p>
          <strong>20.6 Language.</strong> If these Terms are translated, the English version prevails.
        </p>
      </section>

      <section id="sec-21" className="scroll-mt-24 space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900">21. Contact us</h2>
        <p>
          <strong>Propira Global Private Limited</strong>
          <br />
          Email:{' '}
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
