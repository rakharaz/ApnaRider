import { requireRole } from '@/lib/auth';
import OrderDetail from './OrderDetail';

export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }) {
  await requireRole('CUSTOMER');
  return <OrderDetail id={params.id} />;
}
