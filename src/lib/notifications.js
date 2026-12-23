function uniqueIds(ids) {
  return [...new Set(ids.filter((id) => Number.isInteger(id)))];
}

async function createNotifications(tx, userIds, data) {
  const recipients = uniqueIds(userIds);
  if (recipients.length === 0) return;
  await tx.notification.createMany({
    data: recipients.map((userId) => ({ userId, ...data }))
  });
}

export async function notifyOrderStatus(tx, { orderId, status, note }) {
  const [order, admins] = await Promise.all([
    tx.order.findUnique({
      where: { id: orderId },
      select: { customerId: true, rider: { select: { userId: true } } }
    }),
    tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
  ]);
  if (!order) throw new Error(`Cannot notify about missing order ${orderId}`);

  const statusLabel = status.toLowerCase().replace(/_/g, ' ');
  const message = `Order #${orderId} is now ${statusLabel}.${note ? ` ${note}` : ''}`;
  await createNotifications(tx, [
    order.customerId,
    order.rider?.userId,
    ...admins.map((admin) => admin.id)
  ], {
    orderId,
    type: 'ORDER_STATUS_CHANGE',
    title: `Order #${orderId} updated`,
    message,
    metadata: JSON.stringify({ status })
  });
}

export async function notifyPriceApprovalRequest(tx, { orderId, count }) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { customerId: true, rider: { select: { userId: true } } }
  });
  if (!order) throw new Error(`Cannot notify about missing order ${orderId}`);

  await createNotifications(tx, [order.customerId, order.rider?.userId], {
    orderId,
    type: 'PRICE_APPROVAL_REQUEST',
    title: `Price approval needed for order #${orderId}`,
    message: `${count} item price${count === 1 ? '' : 's'} need customer approval.`,
    metadata: JSON.stringify({ count })
  });
}

export async function notifyEscalatedApproval(tx, { orderId, count }) {
  const [order, admins] = await Promise.all([
    tx.order.findUnique({
      where: { id: orderId },
      select: { customerId: true, rider: { select: { userId: true } } }
    }),
    tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
  ]);
  if (!order) throw new Error(`Cannot notify about missing order ${orderId}`);

  await createNotifications(tx, [
    order.customerId,
    order.rider?.userId,
    ...admins.map((admin) => admin.id)
  ], {
    orderId,
    type: 'PRICE_APPROVAL_ESCALATED',
    title: `Price approval escalated for order #${orderId}`,
    message: `${count} price approval${count === 1 ? '' : 's'} timed out and need admin review.`,
    metadata: JSON.stringify({ count })
  });
}
