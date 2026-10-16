import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';

test('a scanned movie appears when full library is entered before startup hydration settles', async ({ page }) => {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#navLinks a').first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as any;
    const movie = { ...w.UI_DATA.scopeWorks.movie[0], id: 'movie:9999', title: '特立独行 扫描回归' };
    w.scanDisplayCalls = [];
    w.LUMORA = { invokeSafe: async (cmd: string, args: unknown) => {
      w.scanDisplayCalls.push({ cmd, args });
      return cmd === 'work_scope' ? { ok: true, data: { works: [movie] } } : { ok: false };
    } };
    w.__LUMORA_MIGRATION_PROMISE__ = new Promise(done => { w.finishScanDisplayMigration = done; });
  });
  await page.addScriptTag({ path: resolve('bridge/query-core.js') });
  await page.waitForFunction(() => !!(window as any).LUMORA.query);
  await page.locator('#navLinks [data-view="movie"]').click();
  await page.locator('.chan-more-btn').click();
  await expect(page.locator('.card[data-id="movie:9999"]')).toHaveCount(0);
  await page.evaluate(() => (window as any).finishScanDisplayMigration());
  await expect(page.locator('.card[data-id="movie:9999"]')).toBeVisible();
  await page.locator('#libQuery').fill('特立独行');
  await expect(page.locator('.grid .card')).toHaveCount(1);
  const calls = await page.evaluate(() => (window as any).scanDisplayCalls);
  expect(calls.filter((call: any) => call.cmd === 'work_scope')).toEqual([
    { cmd: 'work_scope', args: { channelKey: 'movie' } },
  ]);
});
