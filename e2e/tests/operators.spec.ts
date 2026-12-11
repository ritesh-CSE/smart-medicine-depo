import { expect, test } from '@playwright/test';
import { accounts, login } from './helpers';

test.describe('facility operators', () => {
  test('pharmacy owner updates stock and sees it in the change history', async ({ page }) => {
    await login(page, accounts.pharmacy);
    await page.goto('/owner/inventory');
    const edit = page.getByRole('button', { name: /^Edit / }).first();
    const name = ((await edit.getAttribute('aria-label')) ?? '').replace(/^Edit /, '');
    await edit.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Quantity (units)').fill('42');
    await dialog.getByLabel('Note (optional)').fill('E2E shelf count');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: `History for ${name}` }).click();
    await expect(page.getByText('E2E shelf count').first()).toBeVisible();
    await expect(page.getByText(/→ 42/).first()).toBeVisible();
  });

  test('hospital operator cannot report more occupied than total beds, then saves a valid count', async ({ page }) => {
    await login(page, accounts.hospital);
    await page.goto('/operator/beds');
    await page.getByLabel('Total ICU beds').fill('20');
    await page.getByLabel('Occupied ICU beds').fill('25');
    const icuRow = page.getByRole('row').filter({ has: page.getByLabel('Total ICU beds') });
    await icuRow.getByRole('button', { name: 'Save' }).click();
    await expect(icuRow.getByRole('alert')).toHaveText('Cannot exceed total beds');
    await page.getByLabel('Occupied ICU beds').fill('17');
    await expect(page.getByLabel('Free ICU beds')).toHaveText('3');
    await icuRow.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('ICU: 3 of 20 beds free')).toBeVisible();
    await expect(icuRow.getByText('Beds available')).toBeVisible();
  });

  test('blood bank operator reports units and the public page shows them as reported', async ({ page }) => {
    await login(page, accounts.bloodbank);
    await page.goto('/operator/blood');
    await page.getByLabel('Units of AB-').fill('4');
    await page.getByRole('row').filter({ has: page.getByLabel('Units of AB-') }).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('AB-: 4 unit(s) saved')).toBeVisible();
    await page.getByRole('link', { name: /public page/i }).click();
    const tile = page.getByRole('listitem').filter({ hasText: 'AB-' });
    await expect(tile.getByText('4', { exact: true })).toBeVisible();
    await expect(tile.getByText('Low')).toBeVisible();
  });
});
