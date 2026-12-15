import type { Metadata, Viewport } from 'next';

import { isPublicDesk, publicDeskOrigin } from '../lib/desk-mode';
import { SensePresence } from '../lib/sense/sense-presence';
import './globals.css';

const publicOrigin = publicDeskOrigin();

export const metadata: Metadata = {
  metadataBase: new URL(publicOrigin || 'http://localhost:5173'),
  title: 'Grasshopper',
  description: isPublicDesk()
    ? 'Read-only Grasshopper desk. Live ledger — the site cannot write it.'
    : 'Local research/trading terminal over the Grasshopper ledger.',
  openGraph: {
    title: 'Grasshopper',
    description: isPublicDesk()
      ? 'Read-only public desk over the live ledger.'
      : 'Preregister. Break. Learn. Deploy.',
    type: 'website',
    images: [{ url: '/og.png', width: 1672, height: 941, alt: 'Grasshopper' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Grasshopper',
    description: isPublicDesk()
      ? 'Read-only public desk over the live ledger.'
      : 'Preregister. Break. Learn. Deploy.',
    images: ['/og.png'],
  },
  applicationName: 'Orrery',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Orrery',
  },
  icons: {
    icon: [
      { url: '/orrery/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/orrery/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/orrery/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#05060A',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const publicDesk = isPublicDesk();
  return (
    <html lang="en" className={publicDesk ? 'is-public-desk' : undefined}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=Geist+Mono:wght@400;500;600&family=Geist:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;1,400&family=Instrument+Serif:ital@0;1&family=Special+Elite&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <SensePresence />
        {publicDesk ? (
          <>
            <div className="edge-top" aria-hidden="true" />
            <div className="edge-bottom" aria-hidden="true" />
          </>
        ) : null}
        {children}
      </body>
    </html>
  );
}
