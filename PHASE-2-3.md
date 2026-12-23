# ApnaRider: Phase 2 and Phase 3

## Phase 2: items, official rates, shopping list
* **Tables:** `Category`, `Item`, `OfficialRate` (one price per item per city, in PKR).
* **Admin** (`/admin/rates`): choose a city, edit the official price of every item, add new items.
* **Customer** (`/customer/shopping-list`): the rates of the customer's city, a quantity box per item and a live estimated bill.
* **Server rule:** prices always come from the database, never from the browser. `buildOrderLines()` in `src/lib/orderRules.js` recalculates every line.
* **Caching:** rates of a city are cached in Redis for 2 minutes (`rates:city:<id>`). Saving a price deletes that key, so customers see the new price at once.
* The prices loaded by the seed are **sample data**. The real source is the government (district administration) rate list, entered by the Admin.

## Phase 3: orders, rider assignment, availability, pending queue
* **Tables:** `Order`, `OrderItem`, `OrderStatusLog`, `OrderDecline`.
* **Status flow:** `PENDING -> ASSIGNED -> ACCEPTED -> SHOPPING`; above-tolerance price increases pause at `AWAITING_APPROVAL`, then customer approval/skip continues to `PURCHASED -> OUT_FOR_DELIVERY -> DELIVERED`, while "find another shop" returns the order to `SHOPPING`.
* **Automatic assignment** (`assignOrder` in `src/lib/orders.js`): approved riders of the same city who are `AVAILABLE`, did not decline this order and carry fewer than 3 active orders. The rider with the fewest active orders gets it.
* **Pending queue:** if nobody qualifies the order stays `PENDING`. When a rider becomes Available, delivers an order, or an order is cancelled, `assignPendingOrders` hands out the waiting orders, oldest first.
* **Decline:** the order goes back to `PENDING` and is offered to another rider (a rider never gets the same order twice).
* **Safety:** every status change uses compare-and-set (`updateMany ... where status = X`), so two requests can never assign or change the same order twice. Customers and riders can only open their own orders (the id comes from the token).
* **Live feel:** the order pages refresh themselves every 5 to 10 seconds (polling).

## New APIs
| Method | URL | Who | Purpose |
|---|---|---|---|
| GET | `/api/rates?cityId=` | Public | Official rates of a city (cached, `X-Cache` header) |
| GET, POST | `/api/admin/items` | ADMIN | List items / add an item |
| PATCH | `/api/admin/items/:id` | ADMIN | Rename, change unit, activate/deactivate |
| GET, PUT | `/api/admin/rates` | ADMIN | Read rates of a city / set one price |
| POST | `/api/customer/estimate` | CUSTOMER | Estimated total of a list |
| GET, POST | `/api/customer/orders` | CUSTOMER | My orders (sort, pagination) / place an order |
| GET | `/api/customer/orders/:id` | CUSTOMER | One of my orders with items, timeline and rider |
| GET, POST | `/api/customer/orders/:id/approvals` | CUSTOMER | List pending item price approvals / approve or reject with skip-or-find-another choice |
| POST | `/api/customer/orders/:id/cancel` | CUSTOMER | Cancel (until shopping starts) |
| GET, PATCH | `/api/rider/availability` | RIDER | Read / set AVAILABLE, BUSY, OFFLINE |
| GET | `/api/rider/orders` | RIDER | My active orders and last deliveries |
| PATCH | `/api/rider/orders/:id` | RIDER | `accept`, `decline`, `start`, `out`, `deliver` |
| PATCH | `/api/rider/orders/:id/items` | RIDER | Submit status and actual market price for every order item |
| POST | `/api/rider/orders/:id/items/:itemId/slip` | RIDER | Upload a JPEG/PNG/WebP shop slip (max 5 MB) |
| PATCH | `/api/rider/orders/:id/location` | RIDER | Share current GPS position during an active delivery |
| GET, PATCH | `/api/notifications` | CUSTOMER, RIDER, ADMIN | Poll own in-app feed / mark notifications read |
| PATCH | `/api/customer/orders/:id/location` | CUSTOMER | Set the delivery map pin during an active delivery |
| GET | `/api/admin/riders` | ADMIN | Approved riders with their workload |
| GET | `/api/admin/orders` | ADMIN | All orders (filter, sort, pagination) |
| PATCH | `/api/admin/orders/:id` | ADMIN | Assign / re-assign a rider, or cancel |

## Cities
The seed contains the Pakistani cities where inDrive operates (the riders of ApnaRider are inDrive users) plus Pakpattan: Lahore, Karachi, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, Hyderabad, Sahiwal, Sialkot, Abbottabad, Gujranwala, Larkana, Kamoke, Sheikhupura, Hafizabad, Okara, Pakpattan. Quetta stays in the database but is switched off. More cities can be added with `POST /api/admin/cities`.

## Test checklist
1. Admin sets a price in `/admin/rates`; `GET /api/rates?cityId=...` shows it (first call `MISS`, then `HIT`).
2. Customer builds a list, sees the estimate, places the order. With no Available rider the order is `PENDING`.
3. Rider (approved) goes `AVAILABLE`: the pending order is assigned to him within seconds.
4. Rider: accept, start shopping, enter market prices, then out for delivery and delivered (after any price approvals). The customer's timeline updates.
5. Rider declines: the order returns to `PENDING` (or goes to another rider).
6. Customer cancels an order before shopping: allowed. After shopping started: `409`.
7. Admin assigns a pending order to a rider by hand in `/admin/orders`.
8. A customer opening another customer's order id gets `404`. A customer calling an admin API gets `403`.
9. In `SHOPPING`, enter every item's status and actual price. In-tolerance prices are saved; an above-tolerance increase creates a pending approval and moves the order to `AWAITING_APPROVAL`.
10. Try marking an order out for delivery with a pending item or approval; the API rejects the transition.
11. Upload a slip for a purchased/substituted item and verify it is available under `/uploads/slips/`.
12. Approve an above-tolerance price; when all requests are resolved, the order becomes `PURCHASED`.
13. Reject an above-tolerance price with `SKIP`; the item is skipped and the order proceeds when all requests are resolved.
14. Reject an above-tolerance price with `FIND_ANOTHER_SHOP`; after other approvals resolve, the order returns to `SHOPPING` for rider repricing.
15. Leave an approval unanswered until expiry, then load the order. The configured timeout policy skips the item or escalates the request; an above-tolerance price is never auto-approved.

## Phase 4 progress and remaining work
Riders can submit item statuses and actual prices. The system compares against the official-rate snapshot stored on the order, resolving tolerance by item, category, then global setting. Price increases beyond tolerance create pending `PriceApproval` records and pause the order. Customers can approve each request or reject it by skipping the item or asking the rider to find another shop. Expiry is checked during order/approval fetches: the configured timeout policy skips the item or escalates it for admin review. Prices within tolerance are accepted automatically; above-tolerance prices are never auto-approved. One image per purchased/substituted item can be uploaded locally under `public/uploads/slips`.

Final bill/receipt generation, rider earnings, customer bill disputes, Admin resolution of escalated approvals, in-app notifications, live rider location/ETA, and Admin reports are implemented. On delivery, the system atomically finalizes an itemized PKR bill from purchased/substituted items, attaches shop-slip references, applies the configured flat delivery fee, sets the order final total, and records the delivery fee as the rider earning. Customers can print or save a PDF receipt and raise a dispute during the configured post-delivery window; Admins can resolve disputes with separate adjustment notes and review escalated price approvals. Order status changes and price-approval requests are delivered to customer, assigned rider, and active admins through the polling notification feed. Riders can opt into GPS sharing during an active delivery; customers can set a delivery pin and see fresh coordinates with an approximate distance-based ETA and accumulated approval wait time. Admins can filter seven reports by order creation date, city, and rider, then export each report to CSV or print/save it as PDF. Orders open for at least 30 minutes are classified as delayed. ETA and map links are estimates. Apply the RiderProfile location columns to an existing database with `npx prisma db push`.
