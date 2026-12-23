import { expect, test } from '@playwright/test';

test('landing page presents the ApnaRider entry points', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /ApnaRider/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/register');
  await expect(page.getByRole('main').getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
});

test('login displays an authentication error for invalid credentials', async ({ page }) => {
  await page.route('**/api/auth/login', (route) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Invalid mobile/email or password.' })
  }));
  await page.goto('/login');
  await page.getByPlaceholder('03001234567').fill('03000000000');
  await page.locator('input[name="password"]').fill('incorrect-password');
  await page.getByRole('button', { name: 'Login' }).click();

  await expect(page.getByText('Invalid mobile/email or password.')).toBeVisible();
});
