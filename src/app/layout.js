import './globals.css';
import 'leaflet/dist/leaflet.css';
import Navbar from '@/components/Navbar';

const rawAppUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : 'https://vercel.app');

const normalizedAppUrl = rawAppUrl.startsWith('http') ? rawAppUrl : `https://${rawAppUrl}`;
const title = 'ApnaRider (SmartRider) — Shop, Approve, Get It Delivered';
const description =
  'Order groceries and daily essentials at official city market rates, approve real-time shop prices with receipt proof, and track your rider live.';

export const metadata = {
  metadataBase: new URL(normalizedAppUrl),
  title,
  description,
  openGraph: {
    title,
    description,
    url: '/',
    siteName: 'ApnaRider',
    type: 'website',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: title
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/og-image.png']
  }
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}