import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { ACTIVE_STATUSES } from '@/lib/orderRules';
import ModuleCard from '@/components/ModuleCard';

export const dynamic = 'force-dynamic';

const BANNER = {
  PENDING: ['bg-amber-50 text-amber-800', 'Your account is awaiting Admin verification. You can receive orders once approved.'],
  APPROVED: ['bg-emerald-50 text-emerald-800', 'Your account is verified. Open "My orders", go Available and you will receive orders.'],
  SUSPENDED: ['bg-red-50 text-red-800', 'Your rider account is suspended. Please contact support.']
};

export default async function RiderDashboard() {
  const user = await requireRole('RIDER');
  const rp = user.riderProfile;
  const [activeOrders, earnings, uploadedSlips] = await Promise.all([
    prisma.order.count({ where: { riderId: rp.id, status: { in: ACTIVE_STATUSES } } }),
    prisma.riderEarning.aggregate({ where: { riderId: rp.id }, _sum: { amount: true } }),
    prisma.orderItem.count({
      where: {
        order: { riderId: rp.id, status: { in: [...ACTIVE_STATUSES, 'DELIVERED'] } },
        slipImageUrl: { not: null }
      }
    })
  ]);
  const totalEarnings = earnings._sum.amount || 0;
  const [cls, msg] = BANNER[rp.verification];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Rider dashboard</h1>
        <p className="text-sm text-slate-500">{user.name} • {user.city?.name} • {rp.vehicleType} ({rp.vehicleNo})</p>
      </div>
      <p className={`rounded-lg px-4 py-3 text-sm ${cls}`}>{msg}</p>
      <Link href="/rider/orders" className="btn">My orders and availability</Link>
      <div className="grid gap-4 md:grid-cols-3">
        <ModuleCard title="Active orders" value={activeOrders} label="orders in progress" href="/rider/orders" />
        <ModuleCard title="Rider earnings" value={`PKR ${totalEarnings.toLocaleString()}`} label="lifetime earnings" href="/rider/orders" />
        <ModuleCard title="Uploaded shop slips" value={uploadedSlips} label="slips on your orders" href="/rider/orders" />
      </div>
    </div>
  );
}
