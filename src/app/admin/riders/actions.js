'use server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';
import { invalidate } from '@/lib/cache';
import { ADMIN_STATS_KEY } from '@/lib/stats';

export async function setRiderVerification(formData) {
  await requireRole('ADMIN');
  const id = Number(formData.get('riderId'));
  const verification = String(formData.get('verification'));
  if (!id || !['PENDING', 'APPROVED', 'SUSPENDED'].includes(verification)) return;
  await prisma.riderProfile.update({ where: { id }, data: { verification } });
  await invalidate(ADMIN_STATS_KEY);
  revalidatePath('/admin/riders');
  revalidatePath('/admin');
}
