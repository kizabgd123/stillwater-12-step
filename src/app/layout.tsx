import type { Metadata } from 'next';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/400-italic.css';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/600.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/400-italic.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './globals.css';
import { RecoveryProvider } from '@/components/RecoveryProvider';
import { AppShell } from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Stillwater — 12-Step Recovery Companion',
  description:
    'A calm, privacy-first, guided 12-Step recovery journal, daily reflections, rituals, and check-in companion.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>
        <RecoveryProvider>
          <AppShell>{children}</AppShell>
        </RecoveryProvider>
      </body>
    </html>
  );
}
