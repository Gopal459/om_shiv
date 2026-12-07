import React from 'react';
import { fetchPublicSitePage } from '@/lib/api';
import { LegalDocumentLayout, LegalSectionLink } from '@/components/LegalDocumentLayout';

interface LiveLegalPageProps {
  slug: string;
  fallbackBadge: string;
  fallbackTitle: string;
  fallbackHighlight?: string;
  fallbackSubtitle: string;
  fallbackMetaLine?: string;
  sections?: LegalSectionLink[];
  fallbackContent: React.ReactNode;
}

export async function LiveLegalPage({
  slug,
  fallbackBadge,
  fallbackTitle,
  fallbackHighlight,
  fallbackSubtitle,
  fallbackMetaLine,
  sections = [],
  fallbackContent,
}: LiveLegalPageProps) {
  const live = await fetchPublicSitePage(slug);

  if (live && live.content_html) {
    return (
      <LegalDocumentLayout
        badge={live.badge || fallbackBadge}
        title={live.title || fallbackTitle}
        highlight={live.highlight || undefined}
        subtitle={live.subtitle || fallbackSubtitle}
        metaLine={live.meta_line || fallbackMetaLine}
        currentPath={`/${slug}`}
      >
        <div
          className="legal-prose"
          dangerouslySetInnerHTML={{ __html: live.content_html }}
        />
      </LegalDocumentLayout>
    );
  }

  return (
    <LegalDocumentLayout
      badge={fallbackBadge}
      title={fallbackTitle}
      highlight={fallbackHighlight}
      subtitle={fallbackSubtitle}
      metaLine={fallbackMetaLine}
      currentPath={`/${slug}`}
      sections={sections}
    >
      {fallbackContent}
    </LegalDocumentLayout>
  );
}
