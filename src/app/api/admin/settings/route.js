import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import {
  DEFAULT_SETTINGS,
  TIMEOUT_ACTIONS,
  getSystemSettings,
  invalidateSystemSettings,
  validateToleranceInput
} from '@/lib/settings';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// GET /api/admin/settings   (ADMIN only)
export const GET = withAuth(['ADMIN'], async () => {
  const settings = await getSystemSettings();
  return NextResponse.json({ settings });
});

// PUT /api/admin/settings   (ADMIN only)
export const PUT = withAuth(['ADMIN'], async (req, { user }) => {
  let body;
  try { body = await req.json(); } catch { return bad('Invalid JSON body'); }

  const deliveryFeeFlat = Number(body.deliveryFeeFlat);
  if (!Number.isInteger(deliveryFeeFlat) || deliveryFeeFlat < 0 || deliveryFeeFlat > 10000) {
    return bad('deliveryFeeFlat must be a whole number between 0 and 10000 (PKR)');
  }

  const deliveryFeeRule = String(body.deliveryFeeRule || 'FLAT').trim().toUpperCase();
  if (deliveryFeeRule !== 'FLAT') {
    return bad('deliveryFeeRule must be FLAT');
  }

  const tol = validateToleranceInput(body.defaultToleranceType, body.defaultToleranceValue, false);
  if (tol.error) return bad(tol.error);

  const approvalTimeoutMinutes = Number(body.approvalTimeoutMinutes);
  if (!Number.isInteger(approvalTimeoutMinutes) || approvalTimeoutMinutes < 1 || approvalTimeoutMinutes > 120) {
    return bad('approvalTimeoutMinutes must be a whole number between 1 and 120');
  }

  const disputeWindowHours = Number(body.disputeWindowHours);
  if (!Number.isInteger(disputeWindowHours) || disputeWindowHours < 1 || disputeWindowHours > 168) {
    return bad('disputeWindowHours must be a whole number between 1 and 168');
  }

  const timeoutAction = String(body.timeoutAction || 'EXPIRED').trim().toUpperCase();
  if (!TIMEOUT_ACTIONS.includes(timeoutAction)) {
    return bad(`timeoutAction must be one of: ${TIMEOUT_ACTIONS.join(', ')}`);
  }

  const data = {
    deliveryFeeFlat,
    deliveryFeeRule,
    defaultToleranceType: tol.toleranceType,
    defaultToleranceValue: tol.toleranceValue,
    approvalTimeoutMinutes,
    disputeWindowHours,
    timeoutAction,
    updatedById: user.id
  };

  const settings = await prisma.systemSetting.upsert({
    where: { key: 'default' },
    update: data,
    create: { ...DEFAULT_SETTINGS, ...data }
  });
  await invalidateSystemSettings();
  return NextResponse.json({ settings });
});
