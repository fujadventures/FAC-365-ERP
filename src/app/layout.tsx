import type { Metadata, Viewport } from 'next';
import '../styles/tokens.css';
import './globals.css';
import '../styles/components.css';
import '../styles/erp-tables.css';
import '../styles/workspace-layout.css';
import '../styles/fac-premium.css';
import '../styles/erp-consistency.css';
import '../styles/global-consistency.css';
import '../styles/fac360.css';
import '../styles/fac360-dark.css';
import '../styles/home360.css';
import '../styles/tv.css';
import '../styles/dashboard-cards.css';
import '../styles/website-glass.css';
import '../styles/fac-system.css';
import '../styles/fac-shell.css';
import '@/styles/fac-login.css';
import '../styles/fac-ref-buttons.css';
import '../styles/inner360.css';
import '../styles/inner-compact.css';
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
