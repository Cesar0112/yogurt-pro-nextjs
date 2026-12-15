import type { Metadata } from 'next';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';

import { AppProvider } from '@/components/app-provider';
import { AppShell } from '@/components/app-shell';

export const metadata: Metadata = {
  title: 'Yogurt Pro',
  description: 'Gestión del proceso productivo de una fábrica artesanal de yogur',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full bg-app-bg text-ink">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
