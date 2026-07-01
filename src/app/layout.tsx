import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ERPProvider } from '@/context/ERPContext';
import { Archivo, Archivo_Black } from 'next/font/google';

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-archivo',
});

const archivoBlack = Archivo_Black({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-archivo-black',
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
    <html lang="en" className={`${archivo.variable} ${archivoBlack.variable}`}>
      <body suppressHydrationWarning>
        <ERPProvider>
          {children}
        </ERPProvider>
      </body>
    </html>
  );
}
