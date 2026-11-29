import React from 'react';
import type { Metadata } from 'next';
import { Mail, MapPin, Phone } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';

export const metadata: Metadata = {
  title: 'Contact AlwarMap.com',
  description:
    'Get in touch with AlwarMap.com for property buying, selling, renting, or project inquiries in Alwar, Rajasthan.',
};

export default function ContactPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <h1 className="text-3xl font-extrabold text-slate-900">
              Contact <span className="text-[#291BB0]">AlwarMap.com</span>
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Have a question about a property in Scheme No. 3, Tapukara, RIICO, or Neemrana? Reach
              our local Alwar desk directly.
            </p>
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#F04B42] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">Office Address</div>
                  <div className="text-xs text-slate-600">Scheme No. 3, Alwar, Rajasthan 301001</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-5 h-5 text-[#291BB0] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">Helpline</div>
                  <div className="text-xs text-slate-600">+91 98290 12345</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#291BB0] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">Email</div>
                  <div className="text-xs text-slate-600">support@alwarmap.com</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <InquiryForm
              mode="contact"
              defaultInquiryType="CONTACT_US"
              title="Send Us a Message"
              subtitle="Our team responds to every inquiry within a few hours."
            />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
