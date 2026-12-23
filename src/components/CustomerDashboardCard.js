import Link from 'next/link';

export default function CustomerDashboardCard({ title, count, label, href }) {
  return (
    <Link href={href} className="card group block transition hover:border-brand-500 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
      <div className="mb-2">
        <h3 className="font-semibold group-hover:text-brand-700">{title}</h3>
      </div>
      <p className="text-3xl font-bold text-brand-700">{count}</p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
      <p className="mt-3 text-sm font-medium text-brand-700">{count > 0 ? 'Open now →' : 'View orders →'}</p>
    </Link>
  );
}
