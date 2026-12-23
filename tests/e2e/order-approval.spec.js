import { expect, test } from '@playwright/test';

const adminMobile = process.env.E2E_ADMIN_MOBILE;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;

test('customer order is shopped by a rider and its price is approved', async ({ browser, request }) => {
  test.skip(!adminMobile || !adminPassword, 'Set E2E_ADMIN_MOBILE and E2E_ADMIN_PASSWORD to run the database workflow.');

  const citiesResponse = await request.get('/api/cities');
  expect(citiesResponse.ok()).toBeTruthy();
  const { cities } = await citiesResponse.json();
  test.skip(!cities.length, 'The E2E database needs at least one active city.');

  const ratesResponse = await request.get(`/api/rates?cityId=${cities[0].id}`);
  expect(ratesResponse.ok()).toBeTruthy();
  const { rates } = await ratesResponse.json();
  test.skip(!rates.length, 'The E2E city needs at least one active official rate.');
  test.skip(Number(rates[0].price) >= 50000, 'The first E2E official rate must be below Rs 50,000 for the configured maximum tolerance.');

  const suffix = Date.now().toString().slice(-9);
  const customerMobile = `03${suffix.slice(0, 9)}`;
  const riderMobile = `03${String(Number(suffix) + 1).padStart(9, '0').slice(-9)}`;
  const customerResponse = await request.post('/api/auth/register', {
    data: {
      name: `E2E Customer ${suffix}`,
      mobile: customerMobile,
      email: `customer-${suffix}@example.test`,
      password: 'TestPassword123!',
      cityId: cities[0].id,
      address: 'E2E test address, Main Street'
    }
  });
  expect(customerResponse.status(), await customerResponse.text()).toBe(201);
  const riderResponse = await request.post('/api/auth/register', {
    data: {
      name: `E2E Rider ${suffix}`,
      mobile: riderMobile,
      email: `rider-${suffix}@example.test`,
      password: 'TestPassword123!',
      cityId: cities[0].id,
      role: 'RIDER',
      cnic: String(Date.now()).slice(-13),
      vehicleType: 'Motorcycle',
      vehicleNo: `E2E-${suffix.slice(-5)}`
    }
  });
  expect(riderResponse.status(), await riderResponse.text()).toBe(201);

  const adminPage = await browser.newPage();
  await login(adminPage, adminMobile, adminPassword);
  await adminPage.goto('/admin/riders');
  const riderRow = adminPage.locator('tbody tr').filter({ hasText: riderMobile });
  await expect(riderRow).toBeVisible();
  await riderRow.getByRole('button', { name: 'Approve' }).click();
  await expect(riderRow.getByText('APPROVED')).toBeVisible();

  const riderPage = await browser.newPage();
  await login(riderPage, riderMobile, 'TestPassword123!');
  await riderPage.goto('/rider/orders');
  await riderPage.getByRole('button', { name: 'Available' }).click();

  const customerPage = await browser.newPage();
  await login(customerPage, customerMobile, 'TestPassword123!');
  await customerPage.goto('/customer/shopping-list');
  await customerPage.getByPlaceholder('0').first().fill('1');
  await customerPage.getByRole('button', { name: 'Place order' }).click();
  await expect(customerPage).toHaveURL(/\/customer\/orders\/\d+$/);
  const orderId = new URL(customerPage.url()).pathname.split('/').pop();

  const orderCard = riderPage.locator('.card').filter({ hasText: `Order #${orderId} •` });
  await expect(orderCard).toBeVisible({ timeout: 25000 });
  await orderCard.getByRole('button', { name: 'Accept' }).click();
  await orderCard.getByRole('button', { name: 'Start shopping' }).click();
  await orderCard.getByRole('combobox').first().selectOption('PURCHASED');
  await orderCard.getByPlaceholder(/Actual price per/).first().fill('100000');
  await orderCard.getByRole('button', { name: 'Save market prices' }).click();
  await expect(orderCard.getByText(/price difference.*sent to the customer/i)).toBeVisible();

  await customerPage.getByRole('heading', { name: 'Price approval needed' }).waitFor();
  await customerPage.getByRole('button', { name: 'Approve price' }).click();
  await expect(customerPage.getByText('Purchased', { exact: true })).toBeVisible({ timeout: 10000 });

  await adminPage.close();
  await riderPage.close();
  await customerPage.close();
});

async function login(page, mobile, password) {
  await page.goto('/login');
  await page.getByPlaceholder('03001234567').fill(mobile);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
