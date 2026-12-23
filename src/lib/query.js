// Reads ?sort=&order=&page=&limit= from the URL in a safe way.
// "sortable" is a whitelist, so a user can never sort by an arbitrary / private column.
export function parseListQuery(searchParams, { sortable, defaultSort, defaultOrder = 'desc', maxLimit = 100 }) {
  const sortParam = searchParams.get('sort');
  const sort = sortable.includes(sortParam) ? sortParam : defaultSort;

  const orderParam = (searchParams.get('order') || '').toLowerCase();
  const order = orderParam === 'asc' || orderParam === 'desc' ? orderParam : defaultOrder;

  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(searchParams.get('limit'), 10) || 20));

  return { sort, order, page, limit, skip: (page - 1) * limit };
}
