import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { lockOrder } from '@/lib/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

function imageExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'jpg';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// POST /api/rider/orders/:id/items/:itemId/slip  (multipart field: file)
export const POST = withAuth(['RIDER'], async (req, { params, user }) => {
  const orderId = Number(params.id);
  const orderItemId = Number(params.itemId);
  if (!Number.isInteger(orderId) || orderId < 1 || !Number.isInteger(orderItemId) || orderItemId < 1) {
    return bad('Invalid order or item id');
  }

  const profile = await prisma.riderProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return bad('Rider profile not found', 404);

  const contentLength = Number(req.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_SIZE + 64 * 1024) {
    return bad('Image must be no larger than 5 MB', 413);
  }

  let form;
  try { form = await req.formData(); } catch { return bad('Invalid multipart form data'); }
  const files = form.getAll('file');
  if (files.length !== 1) return bad('Upload one image file at a time');
  const file = files[0];
  if (!file || typeof file.arrayBuffer !== 'function' || typeof file.size !== 'number') {
    return bad('Choose an image file');
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE) return bad('Image must be no larger than 5 MB', 413);

  const buffer = Buffer.from(await file.arrayBuffer());
  const extension = imageExtension(buffer);
  const expectedType = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[extension];
  if (!extension || file.type !== expectedType) return bad('Upload a valid JPEG, PNG, or WebP image');

  const directory = path.join(process.cwd(), 'public', 'uploads', 'slips');
  await mkdir(directory, { recursive: true });
  const filename = `${randomUUID()}.${extension}`;
  const filePath = path.join(directory, filename);
  await writeFile(filePath, buffer, { flag: 'wx' });
  const imageUrl = `/uploads/slips/${filename}`;

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, orderId))) return { error: 'Order not found', status: 404 };
      const order = await tx.order.findFirst({
        where: { id: orderId, riderId: profile.id },
        select: { status: true }
      });
      if (!order) return { error: 'Order not found', status: 404 };
      if (!['SHOPPING', 'AWAITING_APPROVAL', 'PURCHASED'].includes(order.status)) {
        return { error: 'Slips can only be uploaded while shopping or awaiting approval', status: 409 };
      }

      const item = await tx.orderItem.findFirst({
        where: { id: orderItemId, orderId },
        select: { itemStatus: true }
      });
      if (!item) return { error: 'Order item not found', status: 404 };
      if (!['PURCHASED', 'SUBSTITUTED'].includes(item.itemStatus)) {
        return { error: 'A slip can only be attached to a purchased or substituted item', status: 409 };
      }

      await tx.orderItem.update({
        where: { id: orderItemId },
        data: { slipImageUrl: imageUrl }
      });
      return { imageUrl };
    });
  } catch (error) {
    try { await unlink(filePath); } catch (cleanupError) {
      console.error('[slip-upload] Failed to remove an unlinked upload:', cleanupError);
    }
    throw error;
  }

  if (result.error) {
    await unlink(filePath);
    return bad(result.error, result.status);
  }
  return NextResponse.json({ imageUrl: result.imageUrl }, { status: 201 });
});
