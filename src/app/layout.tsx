import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ERPProvider } from '@/context/ERPContext';
import { Inter, Poppins } from 'next/font/google';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-inter',
});

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800', '900'],
  variable: '--font-poppins',
});

export const metadata: Metadata = {
  title: 'Fujairah Adventures Centre — Enterprise ERP v2',
  description: 'Enterprise Resource Planning System for Fujairah Adventures Centre',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable}`}>
      <body suppressHydrationWarning>
        <ERPProvider>
          {children}
        </ERPProvider>
      </body>
    </html>
  );
}
