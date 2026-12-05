import { expect, test } from '@playwright/test';

import { expectNoSeriousA11y } from './a11y';

test('login page renders and passes the accessibility gate', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send magic link' })).toBeVisible();
  await expectNoSeriousA11y(page);
});

test('root shows the Kyvra landing page with the live demo button', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Let your AI shop.');
  await expect(page.getByRole('button', { name: 'Try the live demo' })).toBeVisible();
  await expectNoSeriousA11y(page);
});

test('overview passes the accessibility gate', async ({ page }) => {
  await page.goto('/overview');
  await expectNoSeriousA11y(page);
});
