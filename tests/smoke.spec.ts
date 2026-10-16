import { test, expect } from '@playwright/test';

test('starts, loads the home page, and exposes core navigation', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page).toHaveTitle(/MyCinema/);
  await expect(page.locator('#nav')).toBeVisible();
  await expect(page.locator('.brand')).toHaveText('MYCINEMA');
  await expect(page.locator('#navLinks')).toBeVisible();
  await expect(page.locator('#searchBtn')).toBeVisible();
  await expect(page.locator('#avatarBtn')).toBeVisible();
});
