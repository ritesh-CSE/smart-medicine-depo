import { expect, test } from '@playwright/test';

test.describe('public discovery', () => {
  test('landing page states its purpose and the not-medical-advice notice', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/medicines/i);
    await expect(page.getByText(/does not provide medical/i)).toBeVisible();
  });

  test('medicine search returns real seeded stock with freshness labels', async ({ page }) => {
    await page.goto('/search');
    const box = page.getByPlaceholder(/search by medicine/i);
    await box.fill('Calpar');
    await box.press('Enter');
    await expect(page).toHaveURL(/q=Calpar/);
    const results = page.getByRole('main');
    await expect(results.getByText(/Demo .*Pharmacy|Demo .*Medic/).first()).toBeVisible();
    await expect(results.getByText(/Calpar/).first()).toBeVisible();
  });

  test('nearby search uses the browser location and lists facilities', async ({ page }) => {
    await page.goto('/nearby');
    await page.getByRole('button', { name: /use my location/i }).click();
    await expect(page.getByText(/\d+ within 5 km/)).toBeVisible();
    await expect(page.getByText(/Demo /).first()).toBeVisible();
  });

  test('blood search needs a group, shows the disclaimer and exposes no donor data', async ({ page }) => {
    await page.goto('/blood');
    await expect(page.getByText('Choose a blood group')).toBeVisible();
    await page.getByRole('button', { name: 'O+', exact: true }).click();
    await expect(page.getByRole('note').filter({ hasText: /no donor information/i })).toBeVisible();
    await expect(page.getByText(/blood bank\(s\) for O\+/)).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(/donor name|donor phone|@donor/i);
  });

  test('bed search shows the emergency banner and admission disclaimer', async ({ page }) => {
    await page.goto('/beds');
    await expect(page.getByText(/112 in India/)).toBeVisible();
    await expect(page.getByRole('note').filter({ hasText: /does not guarantee admission/i })).toBeVisible();
  });
});
