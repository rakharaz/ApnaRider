import { describe, expect, it } from 'vitest';
import { buildAdminReports, reportCsv } from '@/lib/reports';

function findReport(reports, id) {
  return reports.find((report) => report.id === id);
}

describe('admin reports', () => {
  it('builds the seven required reports and classifies delayed and returning customers', () => {
    const now = new Date('2026-06-02T12:00:00.000Z');
    const orders = [
      {
        id: 1,
        customerId: 7,
        status: 'DELIVERED',
        createdAt: new Date('2026-06-01T10:00:00.000Z'),
        deliveredAt: new Date('2026-06-01T11:00:00.000Z'),
        estimatedTotal: 1200,
        city: { name: 'Lahore' },
        customer: { name: 'A Customer' },
        rider: { id: 3, rating: 4.8, city: { name: 'Lahore' }, user: { name: 'A Rider' } },
        bill: { isFinalized: true, subtotal: 1000, deliveryCharge: 100, grandTotal: 1100 },
        earning: { amount: 100 },
        approvals: [{
          officialRate: 100,
          actualRate: 120,
          diffAmount: 20,
          diffPercent: 20,
          decision: 'APPROVED',
          requestedAt: new Date('2026-06-01T10:15:00.000Z'),
          decidedAt: new Date('2026-06-01T10:20:00.000Z'),
          orderItem: { name: 'Apples' }
        }],
        logs: []
      },
      {
        id: 2,
        customerId: 7,
        status: 'PENDING',
        createdAt: new Date('2026-06-02T11:00:00.000Z'),
        deliveredAt: null,
        estimatedTotal: 500,
        city: { name: 'Karachi' },
        customer: { name: 'A Customer' },
        rider: null,
        bill: null,
        earning: null,
        approvals: [],
        logs: []
      },
      {
        id: 3,
        customerId: 8,
        status: 'CANCELLED',
        createdAt: new Date('2026-06-02T09:00:00.000Z'),
        deliveredAt: null,
        estimatedTotal: 700,
        city: { name: 'Lahore' },
        customer: { name: 'Another Customer' },
        rider: null,
        bill: null,
        earning: null,
        approvals: [],
        logs: [{
          status: 'CANCELLED',
          createdAt: new Date('2026-06-02T09:30:00.000Z'),
          changedByRole: 'ADMIN',
          note: 'Customer request'
        }]
      }
    ];
    const reports = buildAdminReports(orders, { 7: 2 }, now);

    expect(reports).toHaveLength(7);
    expect(findReport(reports, 'orders-summary').rows.find((row) => row.status === 'DELIVERED')).toMatchObject({
      orderCount: 1,
      estimatedValue: 1200,
      finalizedRevenue: 1100
    });
    expect(findReport(reports, 'sales-revenue').metrics.find((item) => item.label === 'Revenue').value).toBe(1100);
    expect(findReport(reports, 'rider-performance').rows[0]).toMatchObject({
      deliveredOrders: 1,
      earnings: 100,
      completionRate: 100
    });
    expect(findReport(reports, 'price-approvals').rows[0]).toMatchObject({ difference: 20, decision: 'APPROVED' });
    expect(findReport(reports, 'pending-delayed').rows[0]).toMatchObject({ ageMinutes: 60, delayed: 'Yes' });
    expect(findReport(reports, 'customer-activity').rows[0]).toMatchObject({
      city: 'Lahore, Karachi',
      ordersInRange: 2,
      previousOrders: 2,
      retention: 'Returning'
    });
    expect(findReport(reports, 'cancellations').rows[0]).toMatchObject({
      orderId: 3,
      cancelledBy: 'ADMIN',
      reason: 'Customer request'
    });
  });

  it('escapes CSV fields and prevents spreadsheet formula execution for text values', () => {
    const csv = reportCsv({
      columns: [{ key: 'name', label: 'Customer' }, { key: 'amount', label: 'Amount' }],
      rows: [{ name: '=HYPERLINK("https://example.test")', amount: -10 }]
    });

    expect(csv).toBe('"Customer","Amount"\r\n"\'=HYPERLINK(""https://example.test"")","-10"');
  });
});
