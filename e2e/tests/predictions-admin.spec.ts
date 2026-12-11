import { expect, test } from '@playwright/test';
import { accounts, login, logout, unique } from './helpers';

test.describe('shortage prediction (ML service)', () => {
  test('owner runs the model and sees explained estimates next to the baseline', async ({ page }) => {
    await login(page, accounts.pharmacy);
    await page.goto('/owner/predictions');
    await expect(page.getByRole('table', { name: /hold-out metrics/i })).toBeVisible();
    await expect(page.getByText(/synthetic data/).first()).toBeVisible();
    await page.getByRole('button', { name: /estimate all medicines/i }).click();
    await expect(page.getByText(/^Estimated \d+ medicine/)).toBeVisible({ timeout: 30_000 });
    const firstDetails = page.getByRole('button', { name: /^Details for / }).first();
    await expect(firstDetails).toBeVisible();
    await firstDetails.click();
    await expect(page.getByRole('dialog').getByText(/estimated chance of a stock-out/)).toBeVisible();
  });
});

test.describe('admin approval workflow', () => {
  test('a new hospital stays private until an admin approves it, and the operator is notified', async ({ page }) => {
    const name = `E2E Riverside Hospital ${unique()}`;
    await login(page, accounts.hospital);
    await page.goto('/operator/hospitals/new');
    await page.getByLabel('Hospital name').fill(name);
    await page.getByLabel('Street address').fill('12 Test Road, Ellisbridge');
    await page.getByLabel('City').fill('Ahmedabad');
    await page.getByLabel('State').fill('Gujarat');
    await page.getByLabel('Postal code').fill('380006');
    await page.getByLabel('Phone', { exact: true }).fill('+91 79 4000 1234');
    await page.getByLabel('Hospital registration number').fill(`E2E-${unique()}`);
    await page.getByLabel('Latitude').fill('23.0225');
    await page.getByLabel('Longitude').fill('72.5714');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByText(/submitted for administrator approval/)).toBeVisible();
    await expect(page).toHaveURL(/\/operator\/beds\?hospital=(\d+)/);
    const hospitalId = new URL(page.url()).searchParams.get('hospital');

    await expect(page.getByText('Awaiting administrator approval — not yet public.')).toBeVisible();
    await logout(page);
    await page.goto(`/hospitals/${hospitalId}`);
    await expect(page.getByText(/not found/i).first()).toBeVisible();

    await login(page, accounts.admin);
    await page.goto('/admin/approvals?type=hospital');
    await page.getByRole('button', { name: `Review ${name}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText(new RegExp(`${name}: approved`))).toBeVisible();
    await logout(page);

    await page.goto(`/hospitals/${hospitalId}`);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText('Demo data · location unverified')).toHaveCount(0);

    await login(page, accounts.hospital);
    await page.goto('/notifications');
    await expect(page.getByText('Hospital approved').first()).toBeVisible();
  });

  test('admin broadcast reaches users of the chosen role in-app', async ({ page }) => {
    const title = `E2E notice ${unique()}`;
    await login(page, accounts.admin);
    await page.goto('/admin/broadcast');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Message').fill('Pharmacies will update stock overnight.');
    await page.getByLabel('User', { exact: true }).check();
    await page.getByRole('button', { name: 'Send notice' }).click();
    await expect(page.getByText(/Notice delivered in-app/)).toBeVisible();
    await logout(page);

    await login(page, accounts.user);
    await page.goto('/notifications');
    await expect(page.getByText(title)).toBeVisible();
  });
});
