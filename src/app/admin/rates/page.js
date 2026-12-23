import { requireRole } from '@/lib/auth';
import { getActiveCities } from '@/lib/cities';
import RatesEditor from './RatesEditor';

export const dynamic = 'force-dynamic';

export default async function AdminRatesPage() {
  await requireRole('ADMIN');
  const cities = await getActiveCities();
  return <RatesEditor cities={cities} />;
}
