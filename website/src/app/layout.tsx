import type { Metadata } from 'next';
import './globals.css';
import { WishlistProvider } from '@/context/WishlistContext';
import { PropertyActivityProvider } from '@/context/PropertyActivityContext';
import { AuthProvider } from '@/context/AuthContext';
import { FloatingCallbackWidget } from '@/components/FloatingCallbackWidget';
import { FloatingCompareBar } from '@/components/FloatingCompareBar';
import { FloatingDocsAIButton } from '@/components/FloatingDocsAIButton';
import { FloatingWhatsAppButton } from '@/components/FloatingWhatsAppButton';
import { MobileStickyBar } from '@/components/MobileStickyBar';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://Propira.com'),
  title: {
    default: "Propira.com — Find, Buy, Rent & Invest Properties in Alwar",
    template: '%s | Propira.com',
  },
  description:
    "Alwar's Trusted Property Platform. Explore verified flats, villas, residential plots, commercial shops, PG/co-living, and new projects in Alwar, Tapukara, RIICO, Neemrana & Bhiwadi.",
  keywords: [
    'Alwar real estate',
    'property in Alwar',
    'flats in Alwar',
    'plots in Tapukara',
    'RIICO Alwar properties',
    'Neemrana real estate',
    'Bhiwadi property',
    'Propira',
  ],
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: 'https://Propira.com',
    siteName: 'Propira.com',
    title: "Propira.com — Alwar's Trusted Real Estate Platform",
    description:
      'Homes, plots, commercial spaces and verified projects in Alwar — all in one place.',
    images: [{ url: '/images/hero-alwar-palace.jpg', width: 1200, height: 630, alt: 'Propira.com Real Estate' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Propira.com — Find, Buy, Rent & Invest Properties in Alwar',
    description: 'Verified residential, commercial, plot & project listings across Alwar, Rajasthan.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap"
        />
      </head>
      <body className="antialiased min-h-screen flex flex-col bg-white text-slate-900 pb-12 md:pb-0">
        <AuthProvider>
          <WishlistProvider>
            <PropertyActivityProvider>
              {children}
              <FloatingCompareBar />
              <FloatingDocsAIButton />
              <FloatingWhatsAppButton />
              <FloatingCallbackWidget />
              <MobileStickyBar />
              <CookieConsentBanner />
            </PropertyActivityProvider>
          </WishlistProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
