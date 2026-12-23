import { describe, expect, it, vi } from 'vitest';
import { notifyEscalatedApproval, notifyOrderStatus, notifyPriceApprovalRequest } from '@/lib/notifications';

function notificationTx() {
  return {
    order: {
      findUnique: vi.fn().mockResolvedValue({
        customerId: 1,
        rider: { userId: 2 }
      })
    },
    user: {
      findMany: vi.fn().mockResolvedValue([{ id: 2 }, { id: 3 }])
    },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 3 }) }
  };
}

describe('order notifications', () => {
  it('records a status notification for the customer, rider, and active admins', async () => {
    const tx = notificationTx();
    await notifyOrderStatus(tx, { orderId: 40, status: 'OUT_FOR_DELIVERY', note: 'Rider is on the way' });

    expect(tx.notification.createMany).toHaveBeenCalledWith({
      data: [1, 2, 3].map((userId) => expect.objectContaining({
        userId,
        orderId: 40,
        type: 'ORDER_STATUS_CHANGE',
        metadata: JSON.stringify({ status: 'OUT_FOR_DELIVERY' })
      }))
    });
  });

  it('records a price approval notification for the customer and assigned rider', async () => {
    const tx = notificationTx();
    await notifyPriceApprovalRequest(tx, { orderId: 40, count: 2 });

    expect(tx.notification.createMany).toHaveBeenCalledWith({
      data: [1, 2].map((userId) => expect.objectContaining({
        userId,
        orderId: 40,
        type: 'PRICE_APPROVAL_REQUEST'
      }))
    });
  });

  it('alerts the admin role when approvals are escalated', async () => {
    const tx = notificationTx();
    await notifyEscalatedApproval(tx, { orderId: 40, count: 1 });

    expect(tx.notification.createMany).toHaveBeenCalledWith({
      data: [1, 2, 3].map((userId) => expect.objectContaining({
        userId,
        orderId: 40,
        type: 'PRICE_APPROVAL_ESCALATED'
      }))
    });
  });
});
