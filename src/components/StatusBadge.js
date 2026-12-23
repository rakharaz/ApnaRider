const STYLES = {
  PENDING: 'bg-amber-100 text-amber-800',
  ASSIGNED: 'bg-sky-100 text-sky-800',
  ACCEPTED: 'bg-indigo-100 text-indigo-800',
  SHOPPING: 'bg-orange-100 text-orange-800',
  AWAITING_APPROVAL: 'bg-rose-100 text-rose-800',
  PURCHASED: 'bg-emerald-100 text-emerald-800',
  OUT_FOR_DELIVERY: 'bg-violet-100 text-violet-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-slate-200 text-slate-600'
};

export const STATUS_LABEL = {
  PENDING: 'Waiting for a rider',
  ASSIGNED: 'Rider assigned',
  ACCEPTED: 'Accepted',
  SHOPPING: 'Shopping',
  AWAITING_APPROVAL: 'Waiting for price approval',
  PURCHASED: 'Purchased',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled'
};

export default function StatusBadge({ status }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[status] || 'bg-slate-100 text-slate-700'}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}
