import { Analytics } from '@vercel/analytics/next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

const description = 'A modern rotating savings circle for people who grow together.';

// Sets <html data-theme> before paint, from the saved choice or else the
// system preference, so the page never flashes the wrong theme and the CSS
// only has to match one attribute. ThemeToggle keeps it in step afterwards.
const themeInitScript = `(function(){var d=document.documentElement;try{var t=localStorage.getItem('susu-theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}d.setAttribute('data-theme',t);}catch(e){d.setAttribute('data-theme','light');}})();`;

export const metadata: Metadata = {
  applicationName: 'Susu',
  title: 'Susu — Save together, grow together',
  description,
  appleWebApp: { title: 'Susu' },
  openGraph: {
    siteName: 'Susu',
    title: 'Susu — Save together, grow together',
    description,
    type: 'website',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-light-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-icon.png',
  },
};

export const viewport: Viewport = {
  // Lets the bottom nav pad itself with env(safe-area-inset-bottom) on notched phones.
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f7f4' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1118' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} bg-background`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <Providers>{children}</Providers>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  );
}
