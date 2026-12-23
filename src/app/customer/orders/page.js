import { requireRole } from '@/lib/auth';
import OrdersList from './OrdersList';

export const dynamic = 'force-dynamic';

export default async function OrdersPage() {
  await requireRole('CUSTOMER');
  return <OrdersList />;
}
