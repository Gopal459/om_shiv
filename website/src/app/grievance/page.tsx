import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, FileText, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { LiveLegalPage } from '@/components/LiveLegalPage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Grievance Officer | Propira',
  description:
    'Contact details and complaint resolution timelines for Propira Global Private Limited Grievance Officer under IT Act, 2000, Consumer Protection Rules, 2020 and DPDP Act, 2023.',
  alternates: { canonical: '/grievance' },
};

const OFFICER_DETAILS = [
  { label: 'Name', value: 'Naresh Singh' },
  { label: 'Designation', value: 'Grievance Officer' },
  { label: 'Company', value: 'Propira Global Private Limited (CIN U70101RJ2015PTC047177)' },
  { label: 'Email', value: 'grievance@propira.com', href: 'mailto:grievance@propira.com' },
  { label: 'Working Days & Hours', value: 'Monday to Saturday, 10:00 am to 6:00 pm' },
];

const SLAS = [
  {
    time: 'Within 24 Hours',
    desc: 'We acknowledge every complaint.',
  },
  {
    time: 'Within 7 Days',
    desc: 'We resolve complaints from the date of receipt.',
  },
  {
    time: 'Within 36 Hours',
    desc: 'Complaints about unlawful content are acted upon.',
  },
  {
    time: 'Within 2 Hours',
    desc: 'Complaints about content showing nudity, sexual acts, impersonation or morphed images are acted upon.',
  },
];

const SECTIONS = [
  { id: 'officer-details', label: 'Officer Details' },
  { id: 'complaint-handling', label: 'How We Handle Complaints' },
  { id: 'what-to-include', label: 'What to Include' },
  { id: 'personal-data', label: 'Personal Data Requests' },
];

export default function GrievancePage() {
  return (
    <LiveLegalPage
      slug="grievance"
      fallbackBadge="Statutory Redressal"
      fallbackTitle="Grievance"
      fallbackHighlight="Officer"
      fallbackSubtitle="In accordance with the Information Technology Act, 2000 and the rules made under it, the Consumer Protection (E-Commerce) Rules, 2020 and the Digital Personal Data Protection Act, 2023, the details of our Grievance Officer are given below."
      fallbackMetaLine="Propira Global Private Limited | www.propira.com/grievance"
      sections={SECTIONS}
      fallbackContent={
        <>
      {/* Officer Details Table */}
      <section id="officer-details" className="scroll-mt-24 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Grievance Officer Details</h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-slate-200">
              {OFFICER_DETAILS.map((row) => (
                <tr key={row.label} className="hover:bg-[#F7F7F8]">
                  <th className="w-44 sm:w-56 px-4 py-3.5 font-bold text-slate-700 bg-[#F7F7F8]">
                    {row.label}
                  </th>
                  <td className="px-4 py-3.5 text-slate-900 font-medium">
                    {row.href ? (
                      <a href={row.href} className="font-bold text-[#D7191F] hover:underline">
                        {row.value}
                      </a>
                    ) : (
                      row.value
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* How We Handle Complaints */}
      <section id="complaint-handling" className="scroll-mt-24 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">How We Handle Complaints</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SLAS.map((item) => (
            <div
              key={item.time}
              className="rounded-2xl border border-slate-200 bg-[#F7F7F8] p-4 space-y-1"
            >
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                {item.time}
              </div>
              <p className="text-sm text-slate-700">{item.desc}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500">
          Where applicable law requires a shorter timeframe, we follow that shorter time.
        </p>
      </section>

      {/* What to Include */}
      <section id="what-to-include" className="scroll-mt-24 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">What to Include in Your Complaint</h2>
        </div>
        <p>
          Please mention your <strong>name</strong>, <strong>registered mobile number or email</strong>,
          the <strong>listing link or ID (if any)</strong>, and a{' '}
          <strong>short description of the issue with any supporting screenshots</strong>.
        </p>
        <div className="pt-2">
          <a
            href="mailto:grievance@propira.com?subject=Grievance%20Complaint%20-%20Propira"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <Mail className="w-4 h-4" />
            Email Grievance Officer (grievance@propira.com)
          </a>
        </div>
      </section>

      {/* Personal Data Requests */}
      <section id="personal-data" className="scroll-mt-24 space-y-3 border-t border-slate-200 pt-6">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Personal Data Requests</h2>
        </div>
        <p>
          Requests to access, correct or erase your personal data, or to withdraw consent, may also
          be sent to{' '}
          <a href="mailto:grievance@propira.com" className="font-bold text-[#D7191F] hover:underline">
            grievance@propira.com
          </a>
          , as described in our{' '}
          <Link href="/privacy-policy" className="font-bold text-[#D7191F] hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>
        </>
      }
    />
  );
}
