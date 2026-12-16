import type { PropsWithChildren } from 'react';

import { AppProvider } from '@/components/app-provider';
import { AppShell } from '@/components/app-shell';

export default function AppLayout({ children }: PropsWithChildren) {
  return (
    <AppProvider>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
