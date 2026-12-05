import { expect, test } from '@playwright/test';

import { expectNoSeriousA11y } from './a11y';

test('Fraud & Risk is in the Human group and reachable from the keyboard', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/fraud-risk');
  await expect(page.getByRole('heading', { level: 1, name: 'Fraud & Risk' })).toBeVisible();

  const human = page.getByRole('list', { name: 'Human' });
  await expect(human).toBeVisible();
  const link = human.getByRole('link', { name: 'Fraud & Risk' });
  await expect(link).toHaveAttribute('href', '/fraud-risk');

  await link.focus();
  await expect(link).toBeFocused();
  expect(errors.filter((e) => !e.includes('Failed to load resource'))).toEqual([]);
});

test('signed-out visitors see the specific Fraud & Risk message', async ({ page }) => {
  await page.goto('/fraud-risk');
  await expect(page.getByText('Sign in to see your risk activity.')).toBeVisible();
});

test('the window toggle is reflected in the URL state', async ({ page }) => {
  await page.goto('/fraud-risk');
  await page.getByRole('button', { name: 'Last 30 days' }).click();
  await expect(page).toHaveURL(/days=30/);
  await expect(page.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'true');
});

test('fraud-risk passes the accessibility gate', async ({ page }) => {
  await page.goto('/fraud-risk');
  await expectNoSeriousA11y(page);
});
