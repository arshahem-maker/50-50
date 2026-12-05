import { expect, test } from '@playwright/test';

import { expectNoSeriousA11y } from './a11y';

test('login page renders and passes the accessibility gate', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send magic link' })).toBeVisible();
  await expectNoSeriousA11y(page);
});

test('the site is public: root lands on the overview without a session', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
});

test('overview passes the accessibility gate', async ({ page }) => {
  await page.goto('/overview');
  await expectNoSeriousA11y(page);
});
