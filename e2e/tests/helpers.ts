import { expect, type Page } from '@playwright/test';

/** Seeded development-only demo accounts (documented in the README). */
export const DEMO_PASSWORD = 'Demo@12345';
export const accounts = {
  admin: 'admin@demo.local',
  user: 'user@demo.local',
  pharmacy: 'pharmacy@demo.local',
  hospital: 'hospital@demo.local',
  bloodbank: 'bloodbank@demo.local',
} as const;

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).first().click();
  await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
}

export const unique = () => Date.now().toString(36).toUpperCase();
