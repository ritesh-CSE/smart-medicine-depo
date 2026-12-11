import { expect, test } from '@playwright/test';
import { accounts, login, logout, unique } from './helpers';

test.describe('authentication and role-based access', () => {
  const landing: [keyof typeof accounts, RegExp][] = [
    ['admin', /\/admin$/],
    ['user', /\/dashboard\/user$/],
    ['pharmacy', /\/dashboard\/pharmacy$/],
    ['hospital', /\/dashboard\/hospital$/],
    ['bloodbank', /\/dashboard\/blood-bank$/],
  ];
  for (const [role, url] of landing) {
    test(`${role} lands on their own dashboard`, async ({ page }) => {
      await login(page, accounts[role]);
      await expect(page).toHaveURL(url);
    });
  }

  test('a wrong password is rejected without signing in', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(accounts.user);
    await page.getByLabel('Password').fill('Wrong@12345');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('protected pages send anonymous visitors to the login page', async ({ page }) => {
    await page.goto('/owner/inventory');
    await expect(page).toHaveURL(/\/login/);
  });

  test('a regular user cannot open admin or operator pages', async ({ page }) => {
    await login(page, accounts.user);
    await page.goto('/admin/approvals');
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    await page.goto('/operator/beds');
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  });

  test('a new user can register, sign out and sign back in', async ({ page }) => {
    const email = `e2e.${unique().toLowerCase()}@example.test`;
    await page.goto('/register');
    await page.getByLabel('Full name').fill('E2E Test Person');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Strong@Pass123');
    await page.getByLabel('Confirm password').fill('Strong@Pass123');
    await page.getByRole('button', { name: /create account|sign up|register/i }).click();
    await expect(page).toHaveURL(/\/dashboard\/user/);
    await logout(page);
    await login(page, email, 'Strong@Pass123');
    await expect(page).toHaveURL(/\/dashboard\/user/);
  });
});
