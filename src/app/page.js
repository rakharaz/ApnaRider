import Link from 'next/link';
import Image from 'next/image';

export default function Home() {
  return (
    <div>
      <section className="grid items-center gap-8 rounded-2xl bg-ink px-8 py-10 text-white md:grid-cols-2">
        <div>
          <h1 className="text-4xl font-extrabold md:text-5xl">
            Apna<span className="text-brand-500">Rider</span>
          </h1>
          <p className="mt-2 text-lg font-semibold text-brand-500">Shop • Approve • Get It Delivered</p>
          <p className="mt-4 max-w-md text-slate-300">
            Make a shopping list, a nearby rider buys it for you, and you see every rupee: official rate vs. market price,
            with live rider tracking.
          </p>
          <div className="mt-6 flex gap-3">
            <Link href="/register" className="btn">Get started</Link>
            <Link href="/login" className="rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10">Login</Link>
          </div>
        </div>
        <div className="rounded-xl bg-white p-6">
          <Image src="/logo-mark.png" alt="ApnaRider logo" width={640} height={348} className="h-auto w-full" priority />
        </div>
      </section>

      <section className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          ['Customers', 'Create a shopping list, approve price differences, get a transparent bill.'],
          ['Riders', 'Receive orders, shop at the market, enter prices and deliver.'],
          ['Admins', 'Manage riders, city-wise rates, orders and reports.']
        ].map(([t, d]) => (
          <div key={t} className="card border-t-4 border-t-brand-600">
            <h3 className="font-semibold text-ink">{t}</h3>
            <p className="mt-1 text-sm text-slate-600">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}