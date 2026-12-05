import { expect, test } from '@playwright/test';

import { expectNoSeriousA11y } from './a11y';

test('login page renders and passes the accessibility gate', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send magic link' })).toBeVisible();
  await expectNoSeriousA11y(page);
});

test('protected routes redirect to login without a session', async ({ page }) => {
  await page.goto('/ledger');
  await expect(page).toHaveURL(/\/login/);
});
