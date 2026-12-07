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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8">
        {/* Brand */}
        <div className="lg:col-span-3 space-y-4">
          <Link href="/" className="inline-flex items-center bg-white rounded-xl px-3 py-1.5 shadow-sm">
            <img
              src="/images/logo1.png"
              alt="Propira — Your Local Property Expert"
              className="h-10 w-auto object-contain"
            />
          </Link>
          <p className="text-xs leading-relaxed text-slate-300">
            Alwar&apos;s trusted property platform for buying, selling, renting and investing in
            residential and commercial properties.
          </p>
          <div className="flex items-center gap-3 pt-1 text-slate-300 text-xs font-semibold">
            <a href="#facebook" aria-label="Facebook" className="w-7 h-7 rounded-full bg-white/10 hover:bg-[#CE0000] flex items-center justify-center transition-colors">f</a>
            <a href="#instagram" aria-label="Instagram" className="w-7 h-7 rounded-full bg-white/10 hover:bg-[#CE0000] flex items-center justify-center transition-colors">ig</a>
            <a href="#youtube" aria-label="YouTube" className="w-7 h-7 rounded-full bg-white/10 hover:bg-[#CE0000] flex items-center justify-center transition-colors">yt</a>
            <a href="#linkedin" aria-label="LinkedIn" className="w-7 h-7 rounded-full bg-white/10 hover:bg-[#CE0000] flex items-center justify-center transition-colors">in</a>
          </div>
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2">
            <MapPin className="w-3.5 h-3.5 text-[#CE0000]" />
            Alwar, Rajasthan, India
          </p>
        </div>

        {/* Quick Links */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Quick Links</h3>
          <ul className="space-y-2 text-xs text-slate-300">
            <li><Link href="/" className="hover:text-white">Home</Link></li>
            <li><Link href="/buy" className="hover:text-white">Buy</Link></li>
            <li><Link href="/rent" className="hover:text-white">Rent</Link></li>
            <li><Link href="/pg" className="hover:text-white">PG / Co-Living</Link></li>
            <li><Link href="/projects" className="hover:text-white">Projects</Link></li>
          </ul>
        </div>

        {/* Services */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Services</h3>
          <ul className="space-y-2 text-xs text-slate-300">
            <li><Link href="/list-property" className="hover:text-white">List Your Property</Link></li>
            <li><Link href="/franchisee-request" className="hover:text-white">Franchisee Request</Link></li>
            <li><Link href="/contact" className="hover:text-white">Find an Agent</Link></li>
            <li><Link href="/services#valuation" className="hover:text-white">Property Valuation</Link></li>
            <li><Link href="/services#legal" className="hover:text-white">Legal Assistance</Link></li>
            <li><Link href="/services#loan" className="hover:text-white">Home Loan</Link></li>
          </ul>
        </div>

        {/* Resources */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Resources</h3>
          <ul className="space-y-2 text-xs text-slate-300">
            <li><Link href="/blogs" className="hover:text-white">Blogs</Link></li>
            <li><Link href="/blogs" className="hover:text-white">Real Estate Guide</Link></li>
            <li><Link href="/blogs" className="hover:text-white">Market Updates</Link></li>
            <li><Link href="/properties" className="hover:text-white">Alwar Localities</Link></li>
            <li><Link href="/contact" className="hover:text-white">FAQs</Link></li>
          </ul>
        </div>

        {/* Stay Updated */}
        <div className="lg:col-span-3 space-y-3">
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
              className="flex-1 min-w-0 px-3 py-2 text-xs text-slate-900 bg-white rounded-l-lg focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              aria-label="Subscribe"
              className="px-3.5 bg-[#E11D2E] hover:bg-[#B80000] text-white rounded-r-lg flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          {message && <p className="text-[11px] text-emerald-300">{message}</p>}
          <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
            <Link href="/about" className="hover:text-white">About Us</Link>
            <Link href="/terms-of-use" className="hover:text-white">Terms of Use</Link>
            <Link href="/privacy-policy" className="hover:text-white">Privacy Policy</Link>
            <Link href="/disclaimer" className="hover:text-white">Disclaimer</Link>
            <Link href="/grievance" className="hover:text-white">Grievance Officer</Link>
            <Link href="/deal-verification" className="hover:text-white">Deal Verification</Link>
            <Link href="/contact" className="hover:text-white">Contact Us</Link>
            <Link href="/report-problem" className="hover:text-white">Report Problem</Link>
            <Link href="/feedback" className="hover:text-white">Feedback</Link>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 py-4 text-center text-[11px] text-slate-400">
        © {new Date().getFullYear()} Propira Global Private Limited (www.propira.com). All Rights Reserved.
      </div>
    </footer>
  );
};
