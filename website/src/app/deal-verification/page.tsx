import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckSquare, FileCheck2, ShieldAlert } from 'lucide-react';
import { LiveLegalPage } from '@/components/LiveLegalPage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Deal Verification Acknowledgment | Propira',
  description:
    'Standard Deal Verification Acknowledgment format for buyers and tenants before paying any token amount or signing an agreement with Propira Global Private Limited.',
  alternates: { canonical: '/deal-verification' },
};

const DEAL_FIELDS = [
  'Buyer / Tenant name',
  'Mobile number',
  'Property (Listing ID, address / khasra no.)',
  'Seller / Landlord name',
  'Date of physical verification by Propira',
  "Advocate's name and enrolment no.",
  "Date of advocate's legal opinion",
];

const CONFIRMATIONS = [
  'I have received and read the legal opinion on the above property, issued to me by the advocate named above.',
  'I understand that the legal opinion is the independent professional opinion of the advocate, who was engaged for this deal and is not an employee of Propira, limited to the documents and scope stated in it. Propira has not itself carried out legal verification or given me any legal opinion.',
  'I was free, and remain free, to get my own legal check done by any advocate of my choice. ([ ] I have obtained my own independent legal check. [ ] I have not.)',
  "Propira's physical verification, done on the date stated above, only confirmed that the property exists at the stated location and matches the listing details as observed on that date. It is not a survey, measurement or valuation.",
  'Propira has shared with me all documents it received for this property, and has informed me of any known issues disclosed in the record.',
  'I am deciding to proceed with this deal of my own free will, after considering the above.',
  'I will make payments for the property only to the seller / landlord as per our written agreement, and any brokerage only to the bank account of Propira Global Private Limited. I will not pay any cash to any Propira employee or partner.',
  "Subject to applicable law, Propira is not responsible for the contents of the advocate's legal opinion.",
];

const SECTIONS = [
  { id: 'details', label: 'Deal Details Record' },
  { id: 'confirmations', label: 'Buyer / Tenant Confirmations' },
  { id: 'signatures', label: 'Execution & Governance' },
];

export default function DealVerificationPage() {
  return (
    <LiveLegalPage
      slug="deal-verification"
      fallbackBadge="Pre-Token Safeguard"
      fallbackTitle="Deal Verification"
      fallbackHighlight="Acknowledgment"
      fallbackSubtitle="To be signed by the buyer / tenant before paying any token amount or signing any agreement on a confirmed deal handled by Propira Global Private Limited."
      fallbackMetaLine="Propira Global Private Limited (CIN U70101RJ2015PTC047177) | Place: Alwar, Rajasthan"
      sections={SECTIONS}
      fallbackContent={
        <>
      <div className="rounded-2xl border border-[#D7191F]/25 bg-[#FFF5F5] p-5 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-[#D7191F] shrink-0 mt-0.5" />
        <div className="text-sm text-slate-800 max-w-[68ch]">
          <strong>Pre-Token Policy:</strong> We advise buyers and tenants not to pay any token
          amount or sign any agreement before physical verification and the independent
          advocate&apos;s legal opinion are complete.
        </div>
      </div>

      {/* Deal Details Table */}
      <section id="details" className="scroll-mt-24 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Details Recorded in the Form</h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-slate-200">
              {DEAL_FIELDS.map((field) => (
                <tr key={field}>
                  <th className="w-64 sm:w-80 px-4 py-3 font-bold text-slate-700 bg-[#F7F7F8]">
                    {field}
                  </th>
                  <td className="px-4 py-3 text-slate-400 italic">
                    Recorded at deal closing
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Confirmations */}
      <section id="confirmations" className="scroll-mt-24 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <CheckSquare className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">I Confirm That:</h2>
        </div>

        <ol className="space-y-3">
          {CONFIRMATIONS.map((clause, index) => (
            <li
              key={clause}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-[#F7F7F8] p-4"
            >
              <span className="w-6 h-6 rounded-full bg-[#D7191F] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                {index + 1}
              </span>
              <span className="text-sm text-slate-700 leading-relaxed max-w-[68ch]">{clause}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Execution & Governance */}
      <section id="signatures" className="scroll-mt-24 space-y-4 border-t border-slate-200 pt-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 p-5 space-y-2 bg-white">
            <h3 className="text-sm font-extrabold text-slate-900">Buyer / Tenant</h3>
            <p className="text-xs text-slate-500">Signature, Name, Date &amp; Place (Alwar)</p>
          </div>
          <div className="rounded-2xl border border-slate-200 p-5 space-y-2 bg-white">
            <h3 className="text-sm font-extrabold text-slate-900">
              For Propira Global Private Limited
            </h3>
            <p className="text-xs text-slate-500">Signature, Name &amp; Designation, Date</p>
          </div>
        </div>

        <p className="text-xs text-slate-500 italic">
          One signed copy for the buyer / tenant and one for Propira&apos;s records. This
          acknowledgment is governed by Propira&apos;s{' '}
          <Link href="/terms-of-use" className="font-bold text-[#D7191F] hover:underline">
            Terms of Use
          </Link>
          , including the dispute resolution clause and the jurisdiction of the courts at Alwar,
          Rajasthan.
        </p>
      </section>
        </>
      }
    />
  );
}
