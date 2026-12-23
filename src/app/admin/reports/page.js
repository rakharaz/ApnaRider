import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';
import { buildAdminReports } from '@/lib/reports';
import AdminReports from './AdminReports';

export const dynamic = 'force-dynamic';

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function formatDateInput(date) {
  return date.toISOString().slice(0, 10);
}

export default async function AdminReportsPage({ searchParams = {} }) {
  await requireRole('ADMIN');

  const now = new Date();
  const defaultTo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const defaultFrom = new Date(defaultTo);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 29);
  const from = parseDate(searchParams.from) || defaultFrom;
  const to = parseDate(searchParams.to) || defaultTo;
  const datesInvalid = from > to;
  const start = datesInvalid ? defaultFrom : from;
  const end = datesInvalid ? defaultTo : to;
  const cityId = parseId(searchParams.cityId);
  const riderId = parseId(searchParams.riderId);
  const dateWhere = {
    gte: start,
    lt: new Date(end.getTime() + 24 * 60 * 60 * 1000)
  };
  const where = { createdAt: dateWhere };
  if (cityId) where.cityId = cityId;
  if (riderId) where.riderId = riderId;

  const [orders, cities, riders] = await Promise.all([
    prisma.order.findMany({
      where: datesInvalid ? { id: -1 } : where,
      orderBy: { createdAt: 'desc' },
      include: {
        city: { select: { name: true } },
        customer: { select: { name: true } },
        rider: {
          select: {
            id: true,
            rating: true,
            city: { select: { name: true } },
            user: { select: { name: true } }
          }
        },
        bill: { select: { isFinalized: true, subtotal: true, deliveryCharge: true, grandTotal: true } },
        earning: { select: { amount: true } },
        approvals: {
          select: {
            officialRate: true,
            actualRate: true,
            diffAmount: true,
            diffPercent: true,
            decision: true,
            requestedAt: true,
            decidedAt: true,
            orderItem: { select: { name: true } }
          }
        },
        logs: {
          where: { status: 'CANCELLED' },
          orderBy: { createdAt: 'asc' },
          select: { status: true, note: true, changedByRole: true, createdAt: true }
        }
      }
    }),
    prisma.city.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.riderProfile.findMany({
      where: cityId ? { cityId } : undefined,
      orderBy: { user: { name: 'asc' } },
      select: { id: true, cityId: true, user: { select: { name: true } } }
    })
  ]);
  const customerIds = [...new Set(orders.map((order) => order.customerId))];
  const previousOrderGroups = customerIds.length && !datesInvalid
    ? await prisma.order.groupBy({
      by: ['customerId'],
      where: {
        customerId: { in: customerIds },
        createdAt: { lt: start },
        ...(cityId ? { cityId } : {})
      },
      _count: { _all: true }
    })
    : [];
  const previousOrderCounts = Object.fromEntries(
    previousOrderGroups.map((group) => [group.customerId, group._count._all])
  );
  const reports = buildAdminReports(orders, previousOrderCounts, now);

  return (
    <AdminReports
      reports={reports}
      cities={cities}
      riders={riders.map((rider) => ({ id: rider.id, cityId: rider.cityId, name: rider.user.name }))}
      filters={{
        from: datesInvalid ? formatDateInput(defaultFrom) : formatDateInput(start),
        to: datesInvalid ? formatDateInput(defaultTo) : formatDateInput(end),
        cityId: cityId ? String(cityId) : '',
        riderId: riderId ? String(riderId) : ''
      }}
      datesInvalid={datesInvalid}
    />
  );
}
