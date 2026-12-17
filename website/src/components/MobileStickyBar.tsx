'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, MessageSquare, PhoneCall, Send } from 'lucide-react';

const WHATSAPP_NUMBER =
  (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '919829012345').replace(/\D/g, '');
const CALL_NUMBER =
  (process.env.NEXT_PUBLIC_CONTACT_PHONE || '+919829012345').replace(/\s+/g, '');

export function MobileStickyBar() {
  const pathname = usePathname() || '/';
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        setInputFocused(true);
      }
    };
    const onFocusOut = () => {
      setTimeout(() => {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          setInputFocused(false);
        }
      }, 120);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  if (inputFocused) return null;

  // Hide global sticky bar on property listing detail pages (have own sticky CTA)
  // and on property results pages (have their own bottom Sort / Filter / Map bar).
  const isPropertyExplorerOrDetail =
    pathname === '/buy' ||
    pathname.startsWith('/buy/') ||
    pathname === '/rent' ||
    pathname.startsWith('/rent/') ||
    pathname === '/pg' ||
    pathname.startsWith('/pg/') ||
    pathname === '/properties' ||
    pathname.startsWith('/properties/');

  if (isPropertyExplorerOrDetail) {
    return null;
  }

  const defaultWhatsappText = encodeURIComponent(
    'Hi Propira! I am interested in properties on your website and would like more details.'
  );

  const enquireHref = pathname.startsWith('/projects/') && pathname !== '/projects' ? '#inquiry-form' : '/contact#contact-form';

  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]">
      <div className="grid grid-cols-4 gap-1.5">
        <Link
          href="/docs-ai"
          className="h-8 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-red-50 text-[#D7191F] text-[10px] font-bold border border-red-200 whitespace-nowrap"
        >
          <BookOpen className="w-3 h-3 shrink-0" />
          <span>Guide</span>
        </Link>
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}?text=${defaultWhatsappText}`}
          target="_blank"
          rel="noopener noreferrer"
          className="h-8 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-[#128C4A] text-white text-[10px] font-bold whitespace-nowrap"
        >
          <MessageSquare className="w-3 h-3 shrink-0" />
          <span>WhatsApp</span>
        </a>
        <a
          href={`tel:${CALL_NUMBER}`}
          className="h-8 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-slate-900 text-white text-[10px] font-bold whitespace-nowrap"
        >
          <PhoneCall className="w-3 h-3 shrink-0" />
          <span>Call</span>
        </a>
        <Link
          href={enquireHref}
          className="h-8 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-[#D7191F] text-white text-[10px] font-bold whitespace-nowrap"
        >
          <Send className="w-3 h-3 shrink-0" />
          <span>Enquire</span>
        </Link>
      </div>
    </div>
  );
}
