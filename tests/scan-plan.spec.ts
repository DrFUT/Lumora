import { test, expect, type Page } from '@playwright/test';

async function openScan(page: Page) {
  await page.goto('/index.html');
  await expect(page.locator('body')).not.toHaveClass(/booting/, { timeout: 30000 });
  // Slow startup may reach the existing cinema idle timeout. Real pointer
  // movement wakes navigation before Playwright performs its click hit-test.
  await page.mouse.move(500, 300);
  await page.mouse.move(500, 60);
  await page.evaluate(() => {
    const w = window as any;
    w.scanCalls = [];
    w.scanPlan = { intervalMinutes: 0, batchSize: 50, maxDirectories: 5, requestDelayMs: 2000,
      progress: { totalFiles: 50, complete: false }, nextScanAt: null };
    w.LUMORA = { invokeSafe: async (cmd: string, args: any) => {
      w.scanCalls.push({ cmd, args });
      if (cmd === 'source_list') return { ok: true, data: { sources: [{ id: 2, kind: 'webdav', name: '云盘', enabled: true }] } };
      if (cmd === 'library_list') return { ok: true, data: { libraries: [{ id: 21, sourceId: 2, name: '电影', rootPath: '电影', enabled: true }] } };
      if (cmd === 'scan_plan_get') return { ok: true, data: { plan: w.scanPlan } };
      if (cmd === 'scan_plan_set') { w.scanPlan = { ...w.scanPlan, ...args }; return { ok: true, data: { plan: w.scanPlan } }; }
      if (cmd === 'library_scan') return { ok: true, data: { result: { scanned: 0 }, bridge: { created: 0, linked: 0 },
        batch: { complete: false, totalFiles: 50, totalDirectories: 5, importFailures: 0 }, metadata: { matched: 0, remaining: 12 } } };
      return { ok: true, data: {} };
    } };
  });
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="library"]').click();
  await page.locator('[data-action="scan"]').click();
  await expect(page.locator('[data-media-scan-plan-status="21"]')).toContainText('仅手动扫描');
}

test('save and pause scan plan preserve progress and display application runtime requirement', async({page},testInfo) => {
  await openScan(page);
  const plan = page.locator('[data-media-scan-plan="21"]');
  await plan.locator('summary').click();
  await plan.locator('[data-scan-setting="intervalMinutes"]').fill('30');
  await plan.locator('[data-scan-setting="batchSize"]').fill('20');
  await plan.locator('[data-scan-plan-save]').click();
  await expect(plan).toContainText('每 30 分钟执行一批');
  await expect(plan).toContainText('累计发现 50 个文件');
  await expect(plan).toContainText('仅在应用运行时执行');
  await plan.locator('[data-scan-plan-pause]').click();
  await expect(plan).toContainText('仅手动扫描');
  await expect(plan).toContainText('累计发现 50 个文件');
  expect(await page.evaluate(() => (window as any).scanCalls.filter((c: any) => c.cmd === 'scan_plan_set').map((c: any) => c.args.intervalMinutes))).toEqual([30, 0]);
  await page.screenshot({ path: testInfo.outputPath('scan-plan-ui.png'), fullPage: true });
});

test('directory-only batch is pending rather than empty and backend import is not called twice', async ({ page }) => {
  await openScan(page);
  await page.locator('[data-media-scan-run="21"]').click();
  await expect(page.locator('[data-media-state-tag]')).toHaveText('本批完成 · 待续扫');
  await expect(page.locator('[data-media-scan-result]')).toContainText('自动 TMDB');
  await expect(page.locator('[data-media-scan-result]')).not.toContainText('该目录未发现');
  expect(await page.evaluate(() => (window as any).scanCalls.some((c: any) => c.cmd === 'media_bridge'))).toBe(false);
});

test('scheduled completion refreshes plan and scan result', async ({ page }) => {
  await openScan(page);
  await page.evaluate(() => {
    const w = window as any;
    w.scanPlan.progress.totalFiles = 70;
    window.dispatchEvent(new CustomEvent('media-scan-completed', { detail: { libraryId: 21,
      result: { scanned: 20 }, bridge: { created: 20, linked: 20 },
      batch: { complete: false, totalFiles: 70, totalDirectories: 8 }, metadata: { matched: 10, remaining: 10 } } }));
  });
  await expect(page.locator('[data-media-scan-plan-status="21"]')).toContainText('累计发现 70 个文件');
  await expect(page.locator('[data-media-scan-result]')).toContainText('匹配 10');
});
