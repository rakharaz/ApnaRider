# SmartRider / ApnaRider — Project Architecture Report

**Reviewed:** 2026-12-16
**Scope:** Current working tree in this repository. This report describes the files as they exist now; it does not assume that uncommitted changes are deployed or committed.

## Executive summary

SmartRider (branded in the UI as ApnaRider) is a role-based shopping and delivery web application for three kinds of users: customers, riders, and administrators. It is implemented as a **Next.js 14 modular monolith**: page rendering, API endpoints, authentication, business rules, and persistence all run within one Next.js application. Prisma provides database access to MySQL. Redis is an optional cache; the application can instead use a process-local in-memory cache.

The main end-to-end feature currently present is:

1. A customer registers with a city and delivery address.
2. The customer builds a shopping list from city-specific official reference prices.
3. The server independently validates and prices the list, creates an order, and attempts to assign an available approved rider in the same city.
4. The rider advances the order through acceptance and shopping, records actual item prices/statuses, and uploads shop slips.
5. Above-tolerance price increases move the order to `AWAITING_APPROVAL` with pending `PriceApproval` records; customers can approve or reject each one, choosing skip or find-another-shop on rejection.
6. When all requests resolve, the order moves to `PURCHASED`, or back to `SHOPPING` if another shop was requested.
7. Customer and admin screens refresh periodically to show current order state.

Authentication and the core order lifecycle are implemented, along with rider market-price entry, customer approval decisions, timeout handling on order fetch, local shop-slip uploads, billing, disputes, notification delivery, rider earnings, live rider location, and ETA. Admin reports are available at `/admin/reports`; they cover orders, finalized sales, rider performance, price approvals, pending/delayed orders, customer activity, and cancellations.

**Current validation:** `npm run build` and `npx prisma validate` pass.

## Architecture at a glance

```text
Browser
  ├─ Server-rendered App Router pages (role checks and initial data)
  └─ Client components ── fetch/periodic polling ──> Next.js Route Handlers
                                                       ├─ JWT / role guard
                                                       ├─ domain rules and workflows
                                                       ├─ cache-aside helpers ──> Redis (optional)
                                                       │                         └─ process memory fallback
                                                       └─ Prisma Client ──> MySQL
```

This is not a separate frontend/API deployment: the Next.js application serves both pages and JSON APIs. The boundary between UI and backend is primarily the `/api/*` route-handler tree. Shared domain logic is concentrated under `src/lib`.

## Technology and runtime

| Area | Current implementation |
|---|---|
| Web framework | Next.js 14 App Router; React 18 |
| Rendering | Server Components for protected page shells and initial server-side reads; Client Components for forms, interactive order flows, and polling |
| Styling | Tailwind CSS 3 with ApnaRider brand colors in `tailwind.config.js` |
| Persistence | MySQL through Prisma Client (`prisma/schema.prisma`) |
| Authentication | `jose` HS256 JWT access tokens and database-backed opaque refresh tokens; HttpOnly cookies |
| Passwords | `bcryptjs` hashes, cost factor 10 in registration and seeding |
| Cache | Optional ioredis, with per-process `Map` fallback |
| Deployment scripts | `dev`, `build`, `start`, Prisma `db:push`, `db:seed`, and `db:studio` in `package.json` |

`next.config.js` externalizes ioredis so the Redis client can load directly in the Node runtime. The codebase does not show a separately deployed Express server; Express-related packages appear in `package.json`, but the application route handlers use Next.js APIs.

## Main code areas

- `src/app/` — App Router pages and API route handlers.
- `src/app/api/auth/` — registration, login, refresh, logout, and current-user API.
- `src/app/api/customer/` — estimate, order creation/list/detail, and cancellation.
- `src/app/api/rider/` — availability and rider order operations.
- `src/app/api/admin/` — rates, catalog, cities, settings, cache operations, users, riders, and orders.
- `src/lib/` — Prisma client, authentication, API authorization, caching, pricing, assignment, settings, query parsing, and validation.
- `src/components/` — shared navigation, status badge, logo, and phase placeholder.
- `prisma/` — data model, initial migration, and repeatable seed script.
- `docs/` — product/SRS document and the existing Phase 2–3 implementation notes.

## Application routes and roles

### Public and authentication pages

- `/` — landing page and product claims.
- `/login` — mobile/email and password login.
- `/register` — customer or rider registration, including active-city selection.

### Customer pages

- `/customer` — customer dashboard.
- `/customer/shopping-list` — official-rate catalog and estimated total.
- `/customer/orders` — order list.
- `/customer/orders/[id]` — order detail, status timeline, rider details, and cancellation button.

### Rider pages

- `/rider` — verification state and rider dashboard.
- `/rider/orders` — availability controls, assigned orders, lifecycle actions, and recent deliveries.

### Admin pages

- `/admin` — cached dashboard counters.
- `/admin/riders` — approve or suspend rider profiles.
- `/admin/orders` — filter, sort, inspect, assign/reassign, and cancel orders.
- `/admin/rates` — manage catalog prices by city and item/category tolerance overrides.
- `/admin/settings` — edit global delivery-fee and approval/dispute-window settings.

The route wrappers generally call `requireRole()` before rendering their protected content. `src/middleware.js` also checks the role encoded in the access JWT for `/customer`, `/rider`, and `/admin` route prefixes.

## API surface

All API route handlers are under `src/app/api`. `withAuth()` in `src/lib/guard.js` validates the access token, reloads the user from MySQL, rejects inactive/blocked accounts, checks the role, and disables response caching for protected handlers.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/auth/register` | Public | Create customer or rider account |
| `POST /api/auth/login` | Public | Authenticate and issue access/refresh cookies |
| `GET`, `POST /api/auth/refresh` | Refresh cookie | Rotate refresh token; GET redirects back to the requested page |
| `POST /api/auth/logout` | Refresh cookie if present | Revoke refresh token and clear cookies |
| `GET /api/auth/me` | Access token | Return the active user profile |
| `GET /api/cities` | Public | Return active cities, with cache metadata |
| `GET /api/rates?cityId=...` | Public | Return active item rates for a city |
| `POST /api/customer/estimate` | Customer | Calculate an estimate against official rates |
| `GET`, `POST /api/customer/orders` | Customer | List own orders / place a new order |
| `GET /api/customer/orders/[id]` | Customer | Read own order details and timeline |
| `GET`, `POST /api/customer/orders/[id]/approvals` | Customer | List pending price approvals / record an approve or reject decision |
| `POST /api/customer/orders/[id]/cancel` | Customer | Cancel while order is in a cancellable state |
| `GET`, `PATCH /api/rider/availability` | Rider | Read or change availability |
| `GET /api/rider/orders` | Rider | List own active orders and last deliveries |
| `PATCH /api/rider/orders/[id]` | Rider | Accept, decline, start shopping, mark out for delivery, or deliver |
| `PATCH /api/rider/orders/[id]/items` | Rider | Submit item statuses and actual prices; create approval records when needed |
| `POST /api/rider/orders/[id]/items/[itemId]/slip` | Rider | Save a validated shop-slip image under `public/uploads/slips` |
| `GET /api/admin/orders` | Admin | Filter, sort, and paginate orders |
| `PATCH /api/admin/orders/[id]` | Admin | Assign/reassign or cancel an order |
| `GET /api/admin/riders` | Admin | List approved riders and active workload |
| `GET /api/admin/users` | Admin | Search/filter/paginate users |
| `GET`, `POST /api/admin/items` | Admin | Read catalog and categories / add an item |
| `PATCH /api/admin/items/[id]` | Admin | Edit item, active status, or tolerance override |
| `PATCH /api/admin/categories/[id]` | Admin | Edit category tolerance override |
| `GET`, `PUT /api/admin/rates` | Admin | Read or write one city/item price |
| `POST /api/admin/cities` | Admin | Add a city |
| `PATCH /api/admin/cities/[id]` | Admin | Activate/deactivate a city |
| `GET`, `PUT /api/admin/settings` | Admin | Read/write global settings |
| `GET`, `DELETE /api/admin/cache` | Admin | Inspect cache statistics / clear cache |

`parseListQuery()` centralizes sorting allowlists and pagination limits for list endpoints. The API handlers use explicit role allowlists for customer, rider, and admin operations.

## Authentication and authorization flow

1. Registration validates input, normalizes mobile/CNIC values, hashes the password, and creates a customer address or a pending rider profile.
2. Login looks up the user by normalized mobile or lowercased email, checks the password hash, and sets an account lock after repeated failed attempts.
3. `issueTokens()` issues a short-lived access JWT and a longer-lived random refresh token. Only a SHA-256 hash of the refresh token is stored in the `RefreshToken` table.
4. Access cookies are HttpOnly, SameSite=Lax, and marked Secure in production. The access TTL defaults to 15 minutes; refresh TTL is seven days.
5. Middleware redirects protected page requests to `/api/auth/refresh` when the access token is absent/expired and a refresh cookie exists. The refresh handler rotates the token and redirects to the original relative path.
6. API requests go through `withAuth()`, which checks the JWT and current database user status/role. The browser helper retries once after a `401` by calling the refresh POST endpoint.

`getSession()` reads identity/role/name from the access token for display; `getCurrentUser()` and `requireRole()` perform database-backed checks for server-rendered pages. API authorization is database-backed as well.

## Core business flows

### Catalog, rates, and estimates

- Catalog items belong to categories and have units; an `OfficialRate` is unique for each item/city pair and stores an integer PKR price.
- `GET /api/rates` and the admin rates editor use `src/lib/rates.js`. Only active catalog items are returned publicly.
- `buildOrderLines()` in `src/lib/orderRules.js` verifies the requested items against server-loaded rates, rejects duplicate items, and checks quantity bounds. Prices sent by the browser are not trusted.
- The client computes a live preview while the user types, but estimate/order APIs calculate the authoritative result on the server.
- Seed prices are explicitly sample/test data, and the admin is expected to replace them with a real official price list.

### Order creation and rider assignment

1. A customer can create a list only when a city and delivery address are available.
2. The API creates an `Order`, nested `OrderItem` rows, and an initial status log in `PENDING`.
3. `assignOrder()` selects approved, available riders in the same city who have not declined this order. It counts active orders and chooses the rider with the smallest count (ties by profile ID), subject to a limit of three.
4. If no eligible rider is found, the order stays `PENDING`.
5. The pending queue is retried oldest-first when a rider becomes available, delivers an order, or a customer cancels one.
6. Automatic assignment uses a compare-and-set update on the order status to avoid assigning one order twice.

### Rider and customer order lifecycle

The implemented lifecycle is:

```text
PENDING -> ASSIGNED -> ACCEPTED -> SHOPPING -> PURCHASED -> OUT_FOR_DELIVERY -> DELIVERED
   ^          |                         |            ^
   └─ declined┘                         └─ find shop┘

SHOPPING -> AWAITING_APPROVAL -> PURCHASED (approved/skipped)
                            └-> SHOPPING (find another shop)

PENDING / ASSIGNED / ACCEPTED -> CANCELLED (customer)
Non-terminal states -> CANCELLED (admin)
```

Riders can accept/decline newly assigned orders, start shopping, enter every item's actual price/status, upload slips, and mark a completed purchase out for delivery. Prices within tolerance are accepted; above-tolerance increases wait for the customer's item-level decision. Rejecting with "find another shop" resets that item for repricing. A decline is recorded per order/rider so automatic dispatch will not offer that order to the same rider again. Customers can cancel before shopping begins. Order details include item snapshots, delivery address, rider name/vehicle, pending approvals, and a status log.

Approval expiry is evaluated when the customer fetches the order or approval list. Expired approvals skip the item under the default policy, or remain blocked as `ESCALATED` when configured for admin review; no scheduled worker is configured. The customer order list polls every 10 seconds, order detail every 5 seconds, rider orders every 8 seconds, and admin orders every 10 seconds. These are HTTP polling loops, not push notifications or WebSockets.

## Data model

The schema is broader than the currently active workflows:

- **Accounts and access:** `User`, `RefreshToken`, `Role`, `AccountStatus`.
- **Geography and delivery:** `City`, `Address`, `RiderProfile`, `Availability`, `RiderVerification`.
- **Catalog and prices:** `Category`, `Item`, `OfficialRate`, `ToleranceType`.
- **Orders:** `Order`, `OrderItem`, `OrderStatusLog`, `OrderDecline`, `OrderStatus`, `OrderItemStatus`.
- **Planned price approvals and billing:** `SystemSetting`, `PriceApproval`, `Bill`, `BillAdjustment`.
- **Planned disputes, earnings, notifications:** `Dispute`, `RiderEarning`, `Notification` and their enums.

Important relationships include users having addresses/orders and optional rider profiles; rider profiles having assigned orders; orders having items, status logs, declines, approvals, a bill, disputes, and notifications; and rates being unique per city/item pair. Order item names, units, and official prices are stored as snapshots, so historical order lines need not depend on later catalog edits.

The current migrations directory contains only the initial migration, whereas the current Prisma schema includes later feature models. The README setup uses `prisma db push`; production migration/versioning practices are not described.

## Caching

`src/lib/cache.js` implements cache-aside with Redis when connected, otherwise a `globalThis`-backed in-memory `Map`.

| Data | Key | TTL | Invalidation |
|---|---|---:|---|
| City rates | `rates:city:<id>` | 120 seconds | Price update invalidates that city; item/category changes invalidate all rate keys |
| Active city list | `cities:active` | 300 seconds | City create/activation change |
| System settings | `system:settings` | 60 seconds | Admin settings update |
| Admin dashboard counts | `admin:stats` | 30 seconds | Rider/city/order mutations call invalidation |

The rates and city public APIs report cache hit/store metadata in response headers. Redis is an optimization, not a required data store; process-local fallback does not share cache contents or invalidations between application instances.

## Seed and local setup

`prisma/seed.js` upserts the catalog, sample city rates, active cities, admin account, and default system settings. Most upserts use empty update objects so a rerun does not overwrite admin-maintained prices/settings. The README documents local development with Node.js, MySQL/XAMPP, `npm install`, `prisma db push`, `npm run db:seed`, and `npm run dev`.

Do not treat seed pricing as production pricing. The README and seed script both state that the prices are samples.

## Implemented versus planned

### Working code paths present

- Customer/rider registration, login, logout, access renewal, and role-based pages/APIs.
- Rider verification status in the admin UI.
- City/item/rate administration and customer-side rate-based shopping lists.
- Order estimation, creation, history/detail, cancellation, automatic rider dispatch, rider availability, status transitions, admin assignment, and status polling.
- Global settings and rate tolerance values can be stored and edited.

### Schema/UI concepts without a complete workflow

- Rider price entry compares actual prices with the order's stored official-rate snapshot and resolves item/category/global tolerance. Above-tolerance increases create pending `PriceApproval` records and pause the order. Customers can approve or reject individually, choosing skip or find another shop; when all requests resolve the order moves to `PURCHASED` or back to `SHOPPING` as appropriate.
- Approval expiry is checked when the customer fetches/polls the order or approval list. The configured timeout policy skips the item or escalates the approval; an above-tolerance price is never auto-approved. Escalated approvals remain blocked pending an admin resolution workflow.
- The schema has bills, adjustments, disputes, rider earnings, and notifications, but the inspected APIs do not implement final bills, receipts, customer disputes, earnings calculation, or delivery of notifications.
- Settings for approval timeout, dispute window, and delivery charge can be edited; approval expiry is evaluated on customer fetch/poll rather than by a scheduled worker.
- Riders can upload one JPEG, PNG, or WebP slip per purchased/substituted order item. Files are stored locally under `public/uploads/slips`, so production deployments need persistent writable storage or an object-storage replacement.
- Live rider coordinates, map tracking, and ETA are not present. The package includes `ws`, but the UI uses polling and no WebSocket/location route was found.
- Admin reports can be filtered by order creation date, city, and rider, and each report supports CSV export and printing.
- Admin APIs exist for user listing and city/catalog operations, but no corresponding general user-management or city-management page is present in the inspected page tree.
- The README still describes the app as a Phase 1 starter and lists later phases as future work; `PHASE-2-3.md` now documents the partial rider price-entry workflow.

## Findings and recommended priorities

### Resolved — Build and assignment correctness

The `Logo.js` syntax error is fixed and the production build passes. Automatic and manual assignment serialize on the rider row before checking workload; manual assignment enforces availability and capacity, and admin cancellation triggers pending-order reassignment.

### P1 — Separate “settings stored” from “feature operational”

Rider price entry, customer approval/rejection, and fetch-triggered timeout handling are implemented. Admin resolution of escalated approvals, final bills, receipts, and dispute handling remain unimplemented.

### P2 — Improve deployability and quality gates

- Add versioned migrations for the current schema and document the intended production migration path; current migrations do not represent the full schema.
- Add focused tests for pricing validation, status transitions, assignment eligibility/capacity, and refresh-token rotation.
- Add a lint/test script or CI check; `package.json` currently exposes no test or lint script and no test/spec files were found in `src`/`prisma`.
- Keep README phase/status documentation aligned with the actual page and API tree.

### P2 — Clarify scalability and operational boundaries

- The in-memory cache is per process and diverges across multiple server instances; Redis should be configured where shared cache behavior is required.
- Polling creates repeated API/database reads as users leave order screens open. A push mechanism may be appropriate if usage grows, but none is currently wired.
- Public rate lookup validates presence of `cityId`, but does not first verify that the city exists and is active; invalid/inactive IDs can return an empty rates list.

## Validation performed

- Inspected application source, route handlers, shared libraries, Prisma schema/seed/migrations, package scripts, README, and Phase 2–3 notes.
- Ran `npm run build`: **passed**.
- Ran `npx prisma validate`: **passed**.
- Checked for tests/specs under `src` and `prisma`: none found.
- No dependency installation, database migration, seed execution, or application-code edits were performed.
