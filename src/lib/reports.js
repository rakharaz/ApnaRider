const ORDER_STATUSES = [
  'PENDING',
  'ASSIGNED',
  'ACCEPTED',
  'SHOPPING',
  'AWAITING_APPROVAL',
  'PURCHASED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED'
];

const OPEN_STATUSES = new Set(ORDER_STATUSES.filter((status) => !['DELIVERED', 'CANCELLED'].includes(status)));
const DELAY_THRESHOLD_MINUTES = 30;

const dateValue = (value) => value ? new Date(value).toISOString() : '';

function sum(rows, selector) {
  return rows.reduce((total, row) => total + selector(row), 0);
}

function metric(label, value, type = 'number') {
  return { label, value, type };
}

export function buildAdminReports(orders, previousOrderCounts = {}, now = new Date()) {
  const statuses = ORDER_STATUSES.map((status) => {
    const matching = orders.filter((order) => order.status === status);
    return {
      status,
      orderCount: matching.length,
      estimatedValue: sum(matching, (order) => order.estimatedTotal),
      finalizedRevenue: sum(matching, (order) => order.bill?.isFinalized ? order.bill.grandTotal : 0)
    };
  });

  const finalizedOrders = orders.filter((order) => order.bill?.isFinalized);
  const riderGroups = new Map();
  for (const order of orders) {
    if (!order.rider) continue;
    const rider = riderGroups.get(order.rider.id) || {
      rider: order.rider.user.name,
      city: order.rider.city.name,
      assignedOrders: 0,
      deliveredOrders: 0,
      cancelledOrders: 0,
      earnings: 0,
      rating: order.rider.rating
    };
    rider.assignedOrders += 1;
    if (order.status === 'DELIVERED') rider.deliveredOrders += 1;
    if (order.status === 'CANCELLED') rider.cancelledOrders += 1;
    rider.earnings += order.earning?.amount || 0;
    riderGroups.set(order.rider.id, rider);
  }
  const riderRows = [...riderGroups.values()].map((rider) => ({
    ...rider,
    completionRate: rider.assignedOrders
      ? Math.round((rider.deliveredOrders / rider.assignedOrders) * 1000) / 10
      : 0
  }));

  const approvals = orders.flatMap((order) => order.approvals.map((approval) => ({
    orderId: order.id,
    item: approval.orderItem.name,
    customer: order.customer.name,
    rider: order.rider?.user.name || '—',
    requestedAt: dateValue(approval.requestedAt),
    officialRate: approval.officialRate,
    actualRate: approval.actualRate,
    difference: approval.diffAmount,
    differencePercent: Math.round(approval.diffPercent * 10) / 10,
    decision: approval.decision,
    decidedAt: dateValue(approval.decidedAt)
  })));

  const openOrders = orders.filter((order) => OPEN_STATUSES.has(order.status)).map((order) => {
    const ageMinutes = Math.max(0, Math.floor((now.getTime() - new Date(order.createdAt).getTime()) / 60000));
    return {
      orderId: order.id,
      status: order.status,
      createdAt: dateValue(order.createdAt),
      ageMinutes,
      city: order.city.name,
      customer: order.customer.name,
      rider: order.rider?.user.name || '—',
      estimatedTotal: order.estimatedTotal,
      delayed: ageMinutes >= DELAY_THRESHOLD_MINUTES ? 'Yes' : 'No'
    };
  });

  const customerGroups = new Map();
  for (const order of orders) {
    const group = customerGroups.get(order.customerId) || {
      customer: order.customer.name,
      cities: new Set(),
      ordersInRange: 0,
      mostRecentOrder: ''
    };
    group.cities.add(order.city.name);
    group.ordersInRange += 1;
    if (!group.mostRecentOrder || order.createdAt > group.mostRecentOrder) {
      group.mostRecentOrder = order.createdAt;
    }
    customerGroups.set(order.customerId, group);
  }
  const customerRows = [...customerGroups.entries()].map(([customerId, customer]) => {
    const previousOrders = previousOrderCounts[customerId] || 0;
    return {
      customer: customer.customer,
      city: [...customer.cities].join(', '),
      ordersInRange: customer.ordersInRange,
      mostRecentOrder: dateValue(customer.mostRecentOrder),
      previousOrders,
      retention: previousOrders > 0 ? 'Returning' : 'New'
    };
  });

  const cancellationRows = orders.filter((order) => order.status === 'CANCELLED').map((order) => {
    const cancellationLog = [...order.logs].reverse().find((log) => log.status === 'CANCELLED');
    return {
      orderId: order.id,
      createdAt: dateValue(order.createdAt),
      cancelledAt: dateValue(cancellationLog?.createdAt),
      customer: order.customer.name,
      city: order.city.name,
      rider: order.rider?.user.name || '—',
      cancelledBy: cancellationLog?.changedByRole || 'Unknown',
      reason: cancellationLog?.note || '—',
      estimatedTotal: order.estimatedTotal
    };
  });

  const returningCustomers = customerRows.filter((customer) => customer.retention === 'Returning').length;
  const rejectedApprovals = approvals.filter((approval) => approval.decision.startsWith('REJECTED')).length;

  return [
    {
      id: 'orders-summary',
      title: 'Orders summary',
      description: 'Order counts and estimated/finalized values by status.',
      columns: [
        { key: 'status', label: 'Status' },
        { key: 'orderCount', label: 'Orders' },
        { key: 'estimatedValue', label: 'Estimated value', type: 'money' },
        { key: 'finalizedRevenue', label: 'Finalized revenue', type: 'money' }
      ],
      rows: statuses,
      metrics: [
        metric('Total orders', orders.length),
        metric('Delivered', orders.filter((order) => order.status === 'DELIVERED').length),
        metric('Cancelled', cancellationRows.length)
      ]
    },
    {
      id: 'sales-revenue',
      title: 'Sales / revenue',
      description: 'Finalized bill totals only; pending or unfinalized orders are excluded from revenue.',
      columns: [
        { key: 'orderId', label: 'Order #' },
        { key: 'deliveredAt', label: 'Delivered at (UTC)' },
        { key: 'customer', label: 'Customer' },
        { key: 'city', label: 'City' },
        { key: 'rider', label: 'Rider' },
        { key: 'subtotal', label: 'Items subtotal', type: 'money' },
        { key: 'deliveryCharge', label: 'Delivery charge', type: 'money' },
        { key: 'revenue', label: 'Revenue', type: 'money' }
      ],
      rows: finalizedOrders.map((order) => ({
        orderId: order.id,
        deliveredAt: dateValue(order.deliveredAt),
        customer: order.customer.name,
        city: order.city.name,
        rider: order.rider?.user.name || '—',
        subtotal: order.bill.subtotal,
        deliveryCharge: order.bill.deliveryCharge,
        revenue: order.bill.grandTotal
      })),
      metrics: [
        metric('Finalized bills', finalizedOrders.length),
        metric('Revenue', sum(finalizedOrders, (order) => order.bill.grandTotal), 'money'),
        metric('Delivery charges', sum(finalizedOrders, (order) => order.bill.deliveryCharge), 'money')
      ]
    },
    {
      id: 'rider-performance',
      title: 'Rider performance and earnings',
      description: 'Assignment, delivery completion, cancellation, rating, and recorded earnings by rider.',
      columns: [
        { key: 'rider', label: 'Rider' },
        { key: 'city', label: 'City' },
        { key: 'assignedOrders', label: 'Assigned orders' },
        { key: 'deliveredOrders', label: 'Delivered' },
        { key: 'cancelledOrders', label: 'Cancelled' },
        { key: 'completionRate', label: 'Completion rate (%)', type: 'percent' },
        { key: 'earnings', label: 'Earnings', type: 'money' },
        { key: 'rating', label: 'Rating', type: 'decimal' }
      ],
      rows: riderRows,
      metrics: [
        metric('Riders with assignments', riderRows.length),
        metric('Recorded rider earnings', sum(riderRows, (rider) => rider.earnings), 'money')
      ]
    },
    {
      id: 'price-approvals',
      title: 'Price-difference and approval / rejection',
      description: 'Requested item prices, differences from official rates, and customer/admin decisions.',
      columns: [
        { key: 'orderId', label: 'Order #' },
        { key: 'item', label: 'Item' },
        { key: 'customer', label: 'Customer' },
        { key: 'rider', label: 'Rider' },
        { key: 'requestedAt', label: 'Requested at (UTC)' },
        { key: 'officialRate', label: 'Official rate', type: 'money' },
        { key: 'actualRate', label: 'Actual rate', type: 'money' },
        { key: 'difference', label: 'Difference', type: 'money' },
        { key: 'differencePercent', label: 'Difference (%)', type: 'percent' },
        { key: 'decision', label: 'Decision' },
        { key: 'decidedAt', label: 'Decided at (UTC)' }
      ],
      rows: approvals,
      metrics: [
        metric('Approval requests', approvals.length),
        metric('Rejected', rejectedApprovals),
        metric('Pending / escalated', approvals.filter((approval) => ['PENDING', 'ESCALATED'].includes(approval.decision)).length)
      ]
    },
    {
      id: 'pending-delayed',
      title: 'Pending and delayed orders',
      description: `Open orders only. Delayed means an order has remained open for at least ${DELAY_THRESHOLD_MINUTES} minutes from creation.`,
      columns: [
        { key: 'orderId', label: 'Order #' },
        { key: 'status', label: 'Status' },
        { key: 'createdAt', label: 'Created at (UTC)' },
        { key: 'ageMinutes', label: 'Age (minutes)' },
        { key: 'city', label: 'City' },
        { key: 'customer', label: 'Customer' },
        { key: 'rider', label: 'Rider' },
        { key: 'estimatedTotal', label: 'Estimated total', type: 'money' },
        { key: 'delayed', label: 'Delayed' }
      ],
      rows: openOrders,
      metrics: [
        metric('Open orders', openOrders.length),
        metric('Delayed (30+ min)', openOrders.filter((order) => order.delayed === 'Yes').length)
      ]
    },
    {
      id: 'customer-activity',
      title: 'Customer activity and retention',
      description: 'Customers with orders in the selected period; returning means at least one earlier order before the period.',
      columns: [
        { key: 'customer', label: 'Customer' },
        { key: 'city', label: 'City' },
        { key: 'ordersInRange', label: 'Orders in range' },
        { key: 'previousOrders', label: 'Earlier orders' },
        { key: 'retention', label: 'Customer type' },
        { key: 'mostRecentOrder', label: 'Most recent order (UTC)' }
      ],
      rows: customerRows,
      metrics: [
        metric('Active customers', customerRows.length),
        metric('Returning customers', returningCustomers),
        metric('Returning rate', customerRows.length ? Math.round((returningCustomers / customerRows.length) * 1000) / 10 : 0, 'percent')
      ]
    },
    {
      id: 'cancellations',
      title: 'Cancellation report',
      description: 'Cancelled orders with cancellation source and status-log reason, where available.',
      columns: [
        { key: 'orderId', label: 'Order #' },
        { key: 'createdAt', label: 'Order created (UTC)' },
        { key: 'cancelledAt', label: 'Cancelled at (UTC)' },
        { key: 'customer', label: 'Customer' },
        { key: 'city', label: 'City' },
        { key: 'rider', label: 'Rider' },
        { key: 'cancelledBy', label: 'Cancelled by' },
        { key: 'reason', label: 'Reason' },
        { key: 'estimatedTotal', label: 'Estimated total', type: 'money' }
      ],
      rows: cancellationRows,
      metrics: [
        metric('Cancelled orders', cancellationRows.length),
        metric('Cancellation rate', orders.length ? Math.round((cancellationRows.length / orders.length) * 1000) / 10 : 0, 'percent')
      ]
    }
  ];
}

export function reportCsv(report) {
  const escape = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(value)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = report.columns.map((column) => escape(column.label)).join(',');
  const rows = report.rows.map((row) =>
    report.columns.map((column) => escape(row[column.key])).join(',')
  );
  return [header, ...rows].join('\r\n');
}
