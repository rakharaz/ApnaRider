import { requireRole } from '@/lib/auth';
import AdminOrders from './AdminOrders';

export const dynamic = 'force-dynamic';

export default async function AdminOrdersPage() {
  await requireRole('ADMIN');
  return <AdminOrders />;
}
