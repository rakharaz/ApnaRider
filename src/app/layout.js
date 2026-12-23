import './globals.css';
import 'leaflet/dist/leaflet.css';
import Navbar from '@/components/Navbar';

export const metadata = {
  title: 'ApnaRider — Shop, Approve, Get It Delivered',
  description: 'ApnaRider: on-demand shopping and delivery with live rates and live rider tracking.'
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