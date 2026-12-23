import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { finishPriceApprovalCycle } from '@/lib/approvals';
import { lockOrder, touchStats } from '@/lib/orders';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const validNote = (note) => typeof note === 'string' && note.trim().length >= 3 && note.trim().length <= 2000;

export const GET = withAuth(['ADMIN'], async () => {
  const [disputes, escalatedApprovals] = await Promise.all([
    prisma.dispute.findMany({
      where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } },
      orderBy: { createdAt: 'asc' },
      include: {
        customer: { select: { name: true, mobile: true } },
        bill: { select: { subtotal: true, deliveryCharge: true, grandTotal: true, adjustments: true } }
      }
    }),
    prisma.priceApproval.findMany({
      where: { decision: 'ESCALATED' },
      orderBy: { requestedAt: 'asc' },
      include: {
        order: { select: { id: true, customer: { select: { name: true } } } },
        orderItem: { select: { name: true, quantity: true, unit: true, itemStatus: true } }
      }
    })
  ]);
  return NextResponse.json({ disputes, escalatedApprovals });
});

export const POST = withAuth(['ADMIN'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }
  if (!body || typeof body !== 'object') return bad('Invalid request body');

  if (body.type === 'dispute') {
    const disputeId = Number(body.disputeId);
    const action = body.action;
    const resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';
    const adjustmentAmount = body.adjustmentAmount === undefined || body.adjustmentAmount === ''
      ? 0
      : Number(body.adjustmentAmount);
    if (!Number.isInteger(disputeId) || disputeId < 1) return bad('disputeId is required');
    if (!['RESOLVE', 'REJECT'].includes(action)) return bad('action must be RESOLVE or REJECT');
    if (!validNote(resolution)) return bad('Resolution must be 3 to 2000 characters');
    if (!Number.isInteger(adjustmentAmount) || Math.abs(adjustmentAmount) > 100000) {
      return bad('Adjustment must be a whole PKR amount between -100000 and 100000');
    }
    if (action === 'REJECT' && adjustmentAmount !== 0) {
      return bad('A bill adjustment can only accompany a resolved dispute');
    }

    const result = await prisma.$transaction(async (tx) => {
      const dispute = await tx.dispute.findFirst({
        where: { id: disputeId, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
        select: { id: true, billId: true, status: true }
      });
      if (!dispute) return { error: 'Open dispute not found', status: 404 };

      const updated = await tx.dispute.updateMany({
        where: { id: disputeId, status: dispute.status },
        data: {
          status: action === 'RESOLVE' ? 'RESOLVED' : 'REJECTED',
          resolution,
          resolvedById: user.id,
          resolvedAt: new Date()
        }
      });
      if (!updated.count) return { error: 'This dispute has already been resolved', status: 409 };
      if (adjustmentAmount !== 0) {
        await tx.billAdjustment.create({
          data: {
            billId: dispute.billId,
            adminId: user.id,
            amount: adjustmentAmount,
            reason: `Dispute #${disputeId}: ${resolution}`
          }
        });
      }
      return { ok: true };
    });
    if (result.error) return bad(result.error, result.status);
    return NextResponse.json({ ok: true });
  }

  if (body.type === 'approval') {
    const approvalId = Number(body.approvalId);
    const decision = body.decision;
    const resolutionNote = typeof body.resolutionNote === 'string' ? body.resolutionNote.trim() : '';
    if (!Number.isInteger(approvalId) || approvalId < 1) return bad('approvalId is required');
    if (!['APPROVED', 'REJECTED_SKIP', 'REJECTED_FIND_OTHER'].includes(decision)) {
      return bad('Choose APPROVED, REJECTED_SKIP, or REJECTED_FIND_OTHER');
    }
    if (!validNote(resolutionNote)) return bad('Resolution note must be 3 to 2000 characters');

    const approvalRef = await prisma.priceApproval.findFirst({
      where: { id: approvalId, decision: 'ESCALATED' },
      select: { orderId: true }
    });
    if (!approvalRef) return bad('Escalated approval not found', 404);

    const result = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, approvalRef.orderId))) return { error: 'Order not found', status: 404 };
      const approval = await tx.priceApproval.findFirst({
        where: { id: approvalId, orderId: approvalRef.orderId, decision: 'ESCALATED' },
        select: { id: true, orderId: true, orderItemId: true }
      });
      if (!approval) return { error: 'This approval has already been resolved', status: 409 };

      const updated = await tx.priceApproval.updateMany({
        where: { id: approvalId, decision: 'ESCALATED' },
        data: {
          decision,
          customerAction: decision === 'APPROVED' ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED',
          decidedAt: new Date(),
          decidedByRole: 'ADMIN',
          resolvedByAdminId: user.id,
          resolutionNote
        }
      });
      if (!updated.count) return { error: 'This approval has already been resolved', status: 409 };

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

      const completion = await finishPriceApprovalCycle(tx, approval.orderId);
      return { ok: true, orderStatus: completion.orderStatus };
    });
    if (result.error) return bad(result.error, result.status);
    await touchStats();
    return NextResponse.json(result);
  }

  return bad('type must be dispute or approval');
});
