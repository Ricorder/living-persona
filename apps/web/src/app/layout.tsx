import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Живые лица — беседа с историческими персонажами',
  description:
    'Выберите историческую личность и поговорите с ней письменно и вслух: персонаж отвечает голосом, а его портрет двигает губами в такт речи.',
};

export const viewport: Viewport = {
  themeColor: '#0d1015',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
