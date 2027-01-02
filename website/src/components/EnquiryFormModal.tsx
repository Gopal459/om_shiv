'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { InquiryForm } from '@/components/InquiryForm';
import { ProjectEnquiryForm } from '@/components/ProjectEnquiryForm';

type EnquiryModalProps =
  | {
      kind: 'property';
      propertyId: number;
      propertyCode?: string;
      propertyTitle: string;
      defaultTitle: string;
      subtitle?: string;
    }
  | {
      kind: 'project';
      projectId: number;
      projectName: string;
      builderName?: string;
      builderMobile?: string;
    };

export const EnquiryFormModal: React.FC<EnquiryModalProps> = (props) => {
  const [open, setOpen] = useState(false);
  const [requestKind, setRequestKind] = useState<string | null>(null);
  const [modalKey, setModalKey] = useState(0);

  useEffect(() => {
    const targetPrefix = props.kind === 'property' ? '#inquiry-form' : '#contact-seller';

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref.startsWith(targetPrefix)) return;

      e.preventDefault();
      let req: string | null = null;
      const qIdx = rawHref.indexOf('?');
      if (qIdx !== -1) {
        req = new URLSearchParams(rawHref.slice(qIdx + 1)).get('request');
      }
      setRequestKind(req);
      setModalKey((k) => k + 1);
      setOpen(true);
    };

    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, [props.kind]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const resolvedPropertyTitle = (() => {
    if (props.kind !== 'property') return '';
    const rk = (requestKind || '').toLowerCase();
    if (rk === 'brochure' || rk === 'floorplan') return 'Request Floor Plan / Brochure';
    if (rk === 'photos') return 'Request Property Photos';
    if (rk === 'contact') return 'Contact Property Advisor';
    return props.defaultTitle;
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={props.kind === 'property' ? resolvedPropertyTitle : `Enquire about ${props.projectName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 animate-fade-in"
    >
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close popup"
          className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {props.kind === 'property' ? (
          <InquiryForm
            key={modalKey}
            mode="property_lead"
            title={resolvedPropertyTitle}
            subtitle={props.subtitle || 'Connect directly with our verified Alwar property advisor.'}
            propertyId={props.propertyId}
            propertyCode={props.propertyCode}
            propertyTitle={props.propertyTitle}
            initialRequest={requestKind}
            isModal
            onClose={() => setOpen(false)}
          />
        ) : (
          <ProjectEnquiryForm
            key={modalKey}
            projectId={props.projectId}
            projectName={props.projectName}
            builderName={props.builderName}
            builderMobile={props.builderMobile}
            initialRequest={requestKind || 'contact'}
            isModal
            onClose={() => setOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
