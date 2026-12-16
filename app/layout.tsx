import type { Metadata } from 'next';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';

export const metadata: Metadata = {
  title: 'Yogurt Pro',
  description: 'Gestión del proceso productivo de una fábrica artesanal de yogur',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full bg-app-bg text-ink">{children}</body>
    </html>
  );
}
