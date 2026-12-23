import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import CustomerDashboardCard from '@/components/CustomerDashboardCard';

export const dynamic = 'force-dynamic';

export default async function CustomerDashboard() {
  const user = await requireRole('CUSTOMER');
  const addr = user.addresses.find((a) => a.isDefault) || user.addresses[0];
  const now = new Date();
  const pendingApprovalWhere = {
    decision: 'PENDING',
    expiresAt: { gt: now },
    order: { customerId: user.id }
  };
  const billWhere = {
    isFinalized: true,
    order: { customerId: user.id }
  };
  const [pendingApprovals, firstPendingApproval, completedBills, latestBill, activeDeliveries, activeDelivery] = await Promise.all([
    prisma.priceApproval.count({ where: pendingApprovalWhere }),
    prisma.priceApproval.findFirst({
      where: pendingApprovalWhere,
      orderBy: { requestedAt: 'asc' },
      select: { orderId: true }
    }),
    prisma.bill.count({ where: billWhere }),
    prisma.bill.findFirst({
      where: billWhere,
      orderBy: { generatedAt: 'desc' },
      select: { orderId: true }
    }),
    prisma.order.count({
      where: { customerId: user.id, status: 'OUT_FOR_DELIVERY' }
    }),
    prisma.order.findFirst({
      where: { customerId: user.id, status: 'OUT_FOR_DELIVERY' },
      orderBy: { assignedAt: 'desc' },
      select: { id: true }
    })
  ]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Hello, {user.name} 👋</h1>
        <p className="text-sm text-slate-500">City: {user.city?.name} • Delivery: {addr?.fullAddress || '—'}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/customer/shopping-list" className="btn">Make a shopping list</Link>
        <Link href="/customer/orders" className="btn-dark">My orders</Link>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <CustomerDashboardCard
          title="Price approvals"
          count={pendingApprovals}
          label={pendingApprovals === 1 ? 'pending approval' : 'pending approvals'}
          href={firstPendingApproval ? `/customer/orders/${firstPendingApproval.orderId}` : '/customer/orders'}
        />
        <CustomerDashboardCard
          title="Live rider location & ETA"
          count={activeDeliveries}
          label={activeDeliveries === 1 ? 'active delivery' : 'active deliveries'}
          href={activeDelivery ? `/customer/orders/${activeDelivery.id}` : '/customer/orders'}
        />
        <CustomerDashboardCard
          title="Bills & receipts"
          count={completedBills}
          label={completedBills === 1 ? 'completed bill' : 'completed bills'}
          href={latestBill ? `/customer/orders/${latestBill.orderId}/bill` : '/customer/orders'}
        />
      </div>
    </div>
  );
}
