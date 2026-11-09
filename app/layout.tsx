import type { Metadata, Viewport } from 'next';
import { Inter, Montserrat } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
// Geometric display face for headings.
const display = Montserrat({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-montserrat', display: 'swap' });

export const metadata: Metadata = {
  title: 'Check-in Acara · Astra',
  description: 'QR check-in dan check-out peserta acara',
};

// Zoom stays enabled (accessibility); inputs use 16px text so iOS won't auto-zoom.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#013C7E',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
