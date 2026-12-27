'use client';
import { ThemeProvider } from 'next-themes';
import { THEMES } from '@/lib/themes';

const themes = THEMES.map((t) => t.id);

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    // First visit follows the computer (Windows/Mac) setting; a look picked with the switch is remembered.
    <ThemeProvider attribute="class" themes={themes} defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
