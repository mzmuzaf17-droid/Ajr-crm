import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: { default: 'AJR CRM', template: '%s · AJR CRM' },
  description: 'AJR Sedana — lid va operator ishini boshqarish',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased" style={{ ['--font-inter' as string]: "'Inter Variable'" }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
