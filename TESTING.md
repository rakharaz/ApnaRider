# Testing Guide

## Install

```powershell
npm install
npx playwright install chromium
```

## Unit and integration tests

These tests run without MySQL or an application server. API integration tests call the route handlers directly and mock Prisma/auth dependencies.

```powershell
npm run test:unit
npm run test:integration
npm run test:coverage
npm test
```

`npm test` runs both Vitest suites. Component tests use React Testing Library and jsdom; coverage is reported with the V8 provider.

## API testing and documentation

Import `docs/SmartRider.postman_collection.json` into Postman and configure its collection variables for your local database. Successful login/register responses set the session cookies used by subsequent requests. Use appropriate customer, rider, and admin sessions for each collection folder.

The OpenAPI 3 specification is in `docs/openapi.json`. With the app running, view the interactive Swagger UI at `http://localhost:3000/docs/swagger.html`.

## End-to-end tests

Playwright starts the Next.js development server at `http://127.0.0.1:3000` (override with `PLAYWRIGHT_BASE_URL`). The landing-page and login-validation tests do not need a database.

To run the full customer/rider workflow, configure a dedicated, seeded MySQL database in `.env`, then set credentials for an existing Admin account:

```powershell
$env:E2E_ADMIN_MOBILE="03000000000"
$env:E2E_ADMIN_PASSWORD="replace-with-a-test-admin-password"
npm run test:e2e
```

The workflow creates a customer and rider, approves the rider through the Admin UI, places an order, submits a market price, and approves it as the customer. It leaves these test records in the configured database; use a disposable test database, not production data. Without Admin credentials, the database-dependent workflow is skipped and the browser-only smoke tests still run.

## Test layout

- `tests/unit/` — price/tolerance math, order rules, validation, and rider eligibility.
- `tests/integration/` — route-handler tests with mocked Prisma and auth.
- `tests/e2e/` — browser-level page and full workflow tests.
