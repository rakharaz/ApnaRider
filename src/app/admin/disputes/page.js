import { requireRole } from '@/lib/auth';
import AdminDisputes from './AdminDisputes';

export const dynamic = 'force-dynamic';

export default async function AdminDisputesPage() {
  await requireRole('ADMIN');
  return <AdminDisputes />;
}
