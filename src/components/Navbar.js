import Link from 'next/link';
import { getSession, dashboardFor } from '@/lib/auth';
import Logo from './Logo';
import NotificationBell from './NotificationBell';

export default async function Navbar() {
  const s = await getSession();
  return (
    <header className="border-b-4 border-brand-600 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2">
        <Link href="/" aria-label="ApnaRider home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          {s ? (
            <>
              <NotificationBell role={s.role} />
              {s.role === 'ADMIN' && (
                <Link href="/admin/settings" className="font-medium text-ink-700 hover:text-brand-700">
                  Profile &amp; Security
                </Link>
              )}
              <Link href={dashboardFor(s.role)} className="font-medium text-ink-700 hover:text-brand-700">
                {s.name} <span className="text-xs text-slate-400">({String(s.role).toLowerCase()})</span>
              </Link>
              <form action="/api/auth/logout" method="post">
                <button className="btn-outline" type="submit">Logout</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-outline">Login</Link>
              <Link href="/register" className="btn">Register</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}