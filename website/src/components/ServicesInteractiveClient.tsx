'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Calculator, FileCheck2, Landmark } from 'lucide-react';
import { InquiryForm } from '@/components/InquiryForm';

type ServiceKey = 'loan' | 'legal' | 'valuation';

const SERVICES: {
  id: ServiceKey;
  inquiryType: string;
  title: string;
  desc: string;
  formTitle: string;
  formSubtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'loan',
    inquiryType: 'SERVICE_LOAN',
    title: 'Home Loan Assistance',
    desc: 'Fast-track home & plot loan approvals from SBI, HDFC, ICICI, and Axis Bank with minimal paperwork.',
    formTitle: 'Apply for Home Loan Assistance',
    formSubtitle: 'Share your name, mobile, and loan requirement — our Alwar loan desk will call you shortly.',
    icon: Landmark,
  },
  {
    id: 'legal',
    inquiryType: 'SERVICE_LEGAL',
    title: 'Legal & RERA Check',
    desc: 'Complete title search, 90B / UIT patta check, sale deed drafting, and registry support in Alwar.',
    formTitle: 'Request Legal & RERA Check',
    formSubtitle: 'Share property details or document question for our Alwar legal specialist.',
    icon: FileCheck2,
  },
  {
    id: 'valuation',
    inquiryType: 'SERVICE_VALUATION',
    title: 'Property Valuation',
    desc: 'Accurate fair-market valuation for residential homes, industrial sheds, and commercial plots.',
    formTitle: 'Request Property Valuation',
    formSubtitle: 'Share the locality, size, and property type for a fair market estimate.',
    icon: Calculator,
  },
];

export const ServicesInteractiveClient: React.FC = () => {
  const [activeId, setActiveId] = useState<ServiceKey>('loan');
  const formRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      const h = (window.location.hash || '').replace('#', '') as ServiceKey;
      if (h === 'loan' || h === 'legal' || h === 'valuation') {
        setActiveId(h);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const activeService = SERVICES.find((s) => s.id === activeId) || SERVICES[0];

  const handleSelect = (id: ServiceKey) => {
    setActiveId(id);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`);
    }
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {SERVICES.map((srv) => {
          const Icon = srv.icon;
          const isActive = srv.id === activeId;
          return (
            <button
              key={srv.id}
              id={srv.id}
              type="button"
              onClick={() => handleSelect(srv.id)}
              className={`text-left group rounded-2xl border p-5 sm:p-6 transition-all duration-200 cursor-pointer ${
                isActive
                  ? 'bg-white border-[#D7191F] ring-2 ring-[#D7191F]/15 shadow-lg'
                  : 'bg-white border-slate-200 shadow-sm hover:border-[#D7191F]/40 hover:shadow-md'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3.5 transition-colors ${
                  isActive
                    ? 'bg-[#D7191F] text-white'
                    : 'bg-[#D7191F]/10 text-[#D7191F] group-hover:bg-[#D7191F] group-hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">{srv.title}</h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{srv.desc}</p>
              <span className="mt-3 inline-block text-xs font-extrabold text-[#D7191F]">
                {isActive ? 'Selected — fill form below' : 'Select service →'}
              </span>
            </button>
          );
        })}
      </div>

      <div ref={formRef} className="max-w-2xl mx-auto scroll-mt-24">
        <InquiryForm
          key={activeService.id}
          mode="service"
          defaultInquiryType={activeService.inquiryType}
          title={activeService.formTitle}
          subtitle={activeService.formSubtitle}
        />
      </div>
    </div>
  );
};
