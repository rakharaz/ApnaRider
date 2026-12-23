import { requireRole } from '@/lib/auth';
import ShoppingListBuilder from './ShoppingListBuilder';

export const dynamic = 'force-dynamic';

export default async function ShoppingListPage() {
  const user = await requireRole('CUSTOMER');
  return <ShoppingListBuilder cityId={user.cityId} cityName={user.city?.name || ''} />;
}
