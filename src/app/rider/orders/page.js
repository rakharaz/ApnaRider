import { requireRole } from '@/lib/auth';
import RiderOrders from './RiderOrders';

export const dynamic = 'force-dynamic';

export default async function RiderOrdersPage() {
  await requireRole('RIDER');
  return <RiderOrders />;
}
