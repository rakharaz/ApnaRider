import { requireRole } from '@/lib/auth';
import { getSystemSettings } from '@/lib/settings';
import SettingsForm from './SettingsForm';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  await requireRole('ADMIN');
  const settings = await getSystemSettings();
  return <SettingsForm initialSettings={settings} />;
}
