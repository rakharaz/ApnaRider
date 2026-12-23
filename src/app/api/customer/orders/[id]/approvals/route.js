import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { expireCustomerOrderApprovals, finishPriceApprovalCycle, resolveExpiredApprovals } from '@/lib/approvals';
import { getSystemSettings } from '@/lib/settings';
import { lockOrder, touchStats } from '@/lib/orders';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const approvalSelect = {
  id: true,
  orderItemId: true,
  officialRate: true,
  actualRate: true,
  diffAmount: true,
  diffPercent: true,
  requestedAt: true,
  expiresAt: true,
  orderItem: { select: { name: true, quantity: true, unit: true } }
};

// GET /api/customer/orders/:id/approvals (CUSTOMER)
export const GET = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  const expiry = await expireCustomerOrderApprovals(orderId, user.id);
  if (expiry.notFound) return bad('Order not found', 404);
  if (expiry.statusChanged) await touchStats();

  const approvals = await prisma.priceApproval.findMany({
    where: { orderId, order: { customerId: user.id }, decision: 'PENDING', expiresAt: { gt: new Date() } },
    select: approvalSelect,
    orderBy: { requestedAt: 'asc' }
  });
  return NextResponse.json({
    approvals: approvals.map((approval) => ({
      id: approval.id,
      orderItemId: approval.orderItemId,
      itemName: approval.orderItem.name,
      quantity: approval.orderItem.quantity,
      unit: approval.orderItem.unit,
      officialRate: approval.officialRate,
      actualRate: approval.actualRate,
      differencePkr: approval.diffAmount,
      differencePercent: approval.diffPercent,
      requestedAt: approval.requestedAt,
      expiresAt: approval.expiresAt
    }))
  });
});

// POST /api/customer/orders/:id/approvals
// body: { approvalId, decision: "APPROVED" | "REJECTED", rejectionAction?: "SKIP" | "FIND_ANOTHER_SHOP" }
export const POST = withAuth(['CUSTOMER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return bad('Invalid order id');

  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (!body || typeof body !== 'object') return bad('Invalid request body');
  const approvalId = Number(body && body.approvalId);
  if (!Number.isInteger(approvalId) || approvalId < 1) return bad('approvalId is required');

  let decision;
  let customerAction;
  if (body.decision === 'APPROVED') {
    decision = 'APPROVED';
    customerAction = 'APPROVED';
  } else if (body.decision === 'REJECTED' && body.rejectionAction === 'SKIP') {
    decision = 'REJECTED_SKIP';
    customerAction = 'SKIP';
  } else if (body.decision === 'REJECTED' && body.rejectionAction === 'FIND_ANOTHER_SHOP') {
    decision = 'REJECTED_FIND_OTHER';
    customerAction = 'FIND_ANOTHER_SHOP';
  } else {
    return bad('Choose APPROVED or REJECTED with SKIP or FIND_ANOTHER_SHOP');
  }

  const settings = await getSystemSettings();
  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
    const order = await tx.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: { id: true, customerId: true, status: true }
    });
    if (!order) return { error: 'Order not found', status: 404 };

    const expiry = await resolveExpiredApprovals(tx, order, settings);
    const approval = await tx.priceApproval.findFirst({
      where: { id: approvalId, orderId },
      select: { id: true, orderItemId: true, decision: true, expiresAt: true }
    });
    if (!approval) return { error: 'Price approval not found', status: 404, statusChanged: expiry.statusChanged };
    if (approval.decision !== 'PENDING') {
      return { error: 'This price approval has expired or was already decided', status: 409, statusChanged: expiry.statusChanged };
    }
    if (order.status !== 'AWAITING_APPROVAL') {
      return { error: 'This order is not awaiting a price approval', status: 409, statusChanged: expiry.statusChanged };
    }

    const decidedAt = new Date();
    const updated = await tx.priceApproval.updateMany({
      where: { id: approvalId, orderId, decision: 'PENDING', expiresAt: { gt: decidedAt } },
      data: { decision, customerAction, decidedAt, decidedByRole: 'CUSTOMER' }
    });
    if (updated.count === 0) {
      const lateExpiry = await resolveExpiredApprovals(tx, order, settings, new Date());
      return { error: 'This price approval has expired', status: 409, statusChanged: expiry.statusChanged || lateExpiry.statusChanged };
    }

    if (decision === 'REJECTED_SKIP') {
      await tx.orderItem.update({
        where: { id: approval.orderItemId },
        data: { itemStatus: 'SKIPPED' }
      });
    } else if (decision === 'REJECTED_FIND_OTHER') {
      await tx.orderItem.update({
        where: { id: approval.orderItemId },
        data: { itemStatus: 'PENDING', actualRate: null, difference: null, substitutionNote: null }
      });
    }

    const completion = await finishPriceApprovalCycle(tx, orderId);
    return {
      ok: true,
      decision,
      orderStatus: completion.orderStatus,
      statusChanged: expiry.statusChanged || completion.statusChanged
    };
  });

  if (result.statusChanged) await touchStats();
  if (result.error) return bad(result.error, result.status);
  return NextResponse.json({ ok: true, decision: result.decision, orderStatus: result.orderStatus });
});
