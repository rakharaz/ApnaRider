import { requireRole } from '@/lib/auth';
import BillReceipt from './BillReceipt';

export const dynamic = 'force-dynamic';

export default async function BillReceiptPage({ params }) {
  await requireRole('CUSTOMER');
  return <BillReceipt id={params.id} />;
}
