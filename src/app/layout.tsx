import type { Metadata, Viewport } from 'next';
import '../styles/tokens.css';
import './globals.css';
import '../styles/components.css';
import '../styles/erp-tables.css';
import { ERPProvider } from '@/context/ERPContext';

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
    <html lang="en">
      <body suppressHydrationWarning>
        <ERPProvider>
          {children}
        </ERPProvider>
      </body>
    </html>
  );
}
