import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/lora/index.css';
import './globals.css';

export const metadata: Metadata = { title: 'Bee Tween Lyric Videos' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
