import Link from 'next/link';
import { prisma } from '@/lib/db';
import { getAdminStats } from '@/lib/stats';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminDashboard() {
  const user = await requireRole('ADMIN');
  const reportEnd = new Date();
  reportEnd.setUTCHours(0, 0, 0, 0);
  const reportStart = new Date(reportEnd);
  reportStart.setUTCDate(reportStart.getUTCDate() - 29);
  const reportEndExclusive = new Date(reportEnd.getTime() + 24 * 60 * 60 * 1000);
  const [{ customers, riders, pending, cities, pendingOrders, activeOrders }, reportOrders] = await Promise.all([
    getAdminStats(),
    prisma.order.count({ where: { createdAt: { gte: reportStart, lt: reportEndExclusive } } })
  ]);
  const stats = [
    ['Customers', customers],
    ['Verified riders', riders],
    ['Riders awaiting approval', pending],
    ['Active cities', cities],
    ['Orders waiting for a rider', pendingOrders],
    ['Orders in progress', activeOrders]
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin panel <span className="text-base font-normal text-slate-400">— {user.name}</span></h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([l, v]) => (
          <div key={l} className="card"><p className="text-3xl font-extrabold text-brand-700">{v}</p><p className="text-sm text-slate-500">{l}</p></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/admin/riders" className="btn">Manage riders</Link>
        <Link href="/admin/rates" className="btn">Official rates</Link>
        <Link href="/admin/orders" className="btn-dark">Orders</Link>
        <Link href="/admin/settings" className="btn-outline">System settings</Link>
        <Link href="/admin/settings" className="btn-outline">Profile &amp; Security</Link>
        <Link href="/admin/disputes" className="btn-outline">Disputes & escalations</Link>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Link href="/admin/reports" className="card block transition hover:border-brand-300 hover:shadow-md">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-semibold">Reports</h2>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">Open reports →</span>
          </div>
          <p className="text-3xl font-bold text-brand-700">{reportOrders}</p>
          <p className="mt-1 text-sm text-slate-500">orders in the last 30 days</p>
          <p className="text-sm text-slate-500">Orders, revenue, rider performance, approvals, customer activity, and cancellations.</p>
        </Link>
      </div>
    </div>
  );
}
