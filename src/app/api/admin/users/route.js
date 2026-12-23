import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/guard';
import { parseListQuery } from '@/lib/query';

// GET /api/admin/users?role=RIDER&status=ACTIVE&q=ali&sort=name&order=asc&page=1&limit=10   (ADMIN only)
export const GET = withAuth(['ADMIN'], async (req) => {
  const sp = req.nextUrl.searchParams;

  // filters
  const where = {};
  const role = sp.get('role');
  const status = sp.get('status');
  const q = (sp.get('q') || '').trim();
  if (['CUSTOMER', 'RIDER', 'ADMIN'].includes(role)) where.role = role;
  if (['ACTIVE', 'BLOCKED'].includes(status)) where.status = status;
  if (q) where.OR = [{ name: { contains: q } }, { mobile: { contains: q } }];

  // sorting + pagination
  const { sort, order, page, limit, skip } = parseListQuery(sp, {
    sortable: ['id', 'name', 'mobile', 'role', 'status', 'createdAt'],
    defaultSort: 'createdAt',
    defaultOrder: 'desc'
  });
  const orderBy = sort === 'id' ? [{ id: order }] : [{ [sort]: order }, { id: 'asc' }]; // id keeps the order stable

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      select: { id: true, name: true, mobile: true, email: true, role: true, status: true, createdAt: true, city: { select: { name: true } } }
    })
  ]);

  return NextResponse.json({ page, limit, total, totalPages: Math.ceil(total / limit), sort, order, count: users.length, users });
});
