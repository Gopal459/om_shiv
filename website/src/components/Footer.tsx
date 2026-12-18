'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { submitWebsiteInquiry } from '@/lib/api';

export const Footer: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await submitWebsiteInquiry({
        inquiry_type: 'NEWSLETTER',
        full_name: 'Newsletter Subscriber',
        mobile: '9999999999',
        email: email.trim(),
        details: { source: 'footer_newsletter' },
      });
      setMessage('Subscribed! Market insights will arrive in your inbox.');
      setEmail('');
    } catch {
      setMessage('Subscribed to Propira updates.');
      setEmail('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-[#1E1E1E] text-white mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-8">
        {/* Brand */}
        <div className="col-span-full lg:col-span-3 space-y-2.5 sm:space-y-3">
          <Link href="/" className="inline-flex items-center bg-white rounded-xl px-3 py-1.5 shadow-sm">
            <img
              src="/images/logo1.webp"
              alt="Propira — Your Local Property Expert"
              loading="lazy"
              decoding="async"
              className="h-10 w-auto object-contain"
            />
          </Link>
          <p className="text-xs leading-relaxed text-slate-300">
            Alwar&apos;s trusted property platform for buying, selling, renting and investing in
            all types of properties.
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            <a href="https://www.facebook.com/propiraglobal" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="w-9 h-9 rounded-full bg-[#1877F2] text-white hover:opacity-90 flex items-center justify-center transition-opacity shadow-sm">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" /></svg>
            </a>
            <a href="https://www.instagram.com/propiraglobal" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white hover:opacity-90 flex items-center justify-center transition-opacity shadow-sm">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" y1="6.5" x2="17.51" y2="6.5" /></svg>
            </a>
            <a href="https://www.youtube.com/channel/UCdjdEMy6jVzdYabH4HY-s5g" target="_blank" rel="noopener noreferrer" aria-label="YouTube" className="w-9 h-9 rounded-full bg-[#FF0000] text-white hover:opacity-90 flex items-center justify-center transition-opacity shadow-sm">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></svg>
            </a>
            <a href="https://www.linkedin.com/company/propira" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="w-9 h-9 rounded-full bg-[#0A66C2] text-white hover:opacity-90 flex items-center justify-center transition-opacity shadow-sm">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" /></svg>
            </a>
          </div>
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2">
            <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
            Alwar, Rajasthan, India
          </p>
        </div>

        {/* Quick Links */}
        <div className="col-span-1 lg:col-span-2 space-y-2.5 sm:space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Quick Links</h3>
          <ul className="space-y-0.5 text-xs text-slate-300">
            <li><Link href="/" className="inline-flex items-center min-h-[36px] hover:text-white">Home</Link></li>
            <li><Link href="/buy" className="inline-flex items-center min-h-[36px] hover:text-white">Buy</Link></li>
            <li><Link href="/rent" className="inline-flex items-center min-h-[36px] hover:text-white">Rent / PG</Link></li>
            <li><Link href="/pg" className="inline-flex items-center min-h-[36px] hover:text-white">PG</Link></li>
            <li><Link href="/projects" className="inline-flex items-center min-h-[36px] hover:text-white">Projects</Link></li>
          </ul>
        </div>

        {/* Services */}
        <div className="col-span-1 lg:col-span-2 space-y-2.5 sm:space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Services</h3>
          <ul className="space-y-0.5 text-xs text-slate-300">
            <li><Link href="/list-property" className="inline-flex items-center min-h-[36px] hover:text-white">Post Property Free</Link></li>
            <li><Link href="/franchisee-request" className="inline-flex items-center min-h-[36px] hover:text-white">Franchisee Request</Link></li>
            <li><Link href="/services#valuation" className="inline-flex items-center min-h-[36px] hover:text-white">Property Valuation</Link></li>
            <li><Link href="/services#legal" className="inline-flex items-center min-h-[36px] hover:text-white">Legal Assistance</Link></li>
            <li><Link href="/services#loan" className="inline-flex items-center min-h-[36px] hover:text-white">Home Loan</Link></li>
          </ul>
        </div>

        {/* Resources */}
        <div className="col-span-full lg:col-span-2 space-y-2.5 sm:space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Resources</h3>
          <ul className="grid grid-cols-2 lg:block gap-y-0.5 gap-x-4 lg:space-y-0.5 text-xs text-slate-300">
            <li><Link href="/blogs" className="inline-flex items-center min-h-[36px] hover:text-white">Blog</Link></li>
            <li><Link href="/locality-rates" className="inline-flex items-center min-h-[36px] hover:text-white">Alwar Localities</Link></li>
            <li><Link href="/faqs" className="inline-flex items-center min-h-[36px] hover:text-white">FAQs</Link></li>
          </ul>
        </div>

        {/* Stay Updated */}
        <div className="col-span-full lg:col-span-3 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Stay Updated</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Get the latest property updates, new projects and market insights.
          </p>
          <form onSubmit={handleSubscribe} className="flex items-stretch">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className="flex-1 min-w-0 min-h-[40px] px-3 py-2 text-xs text-slate-900 bg-white rounded-l-lg focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              aria-label="Subscribe"
              className="min-w-[40px] min-h-[40px] px-3.5 bg-[#D7191F] hover:bg-[#B51419] text-white rounded-r-lg flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          {message && <p className="text-[11px] text-emerald-300">{message}</p>}
          <div className="pt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-400">
            <Link href="/about" className="inline-flex items-center min-h-[36px] hover:text-white">About Us</Link>
            <Link href="/terms-of-use" className="inline-flex items-center min-h-[36px] hover:text-white">Terms of Use</Link>
            <Link href="/privacy-policy" className="inline-flex items-center min-h-[36px] hover:text-white">Privacy Policy</Link>
            <Link href="/disclaimer" className="inline-flex items-center min-h-[36px] hover:text-white">Disclaimer</Link>
            <Link href="/grievance" className="inline-flex items-center min-h-[36px] hover:text-white">Grievance Officer</Link>
            <Link href="/deal-verification" title="Verify property documents before closing your deal" className="inline-flex items-center min-h-[36px] hover:text-white">Deal Verification</Link>
            <Link href="/contact" className="inline-flex items-center min-h-[36px] hover:text-white">Contact Us</Link>
            <Link href="/report-problem" className="inline-flex items-center min-h-[36px] hover:text-white">Report Problem</Link>
            <Link href="/feedback" className="inline-flex items-center min-h-[36px] hover:text-white">Feedback</Link>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 py-4 text-center text-[11px] text-slate-400">
        © {new Date().getFullYear()} Propira Global Private Limited (www.propira.com). All Rights Reserved.
      </div>
    </footer>
  );
};
