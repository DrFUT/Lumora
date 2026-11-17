import {wakeDesktopNavigation} from './fixtures/desktop-interaction';
import { test, expect, type Page } from '@playwright/test';

// UI contract fixtures only. Real persistence/credential flows live in media-sources.spec.ts.
async function mediaSettings(page: Page) {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#navLinks a').first()).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('body')).not.toHaveClass(/booting/, { timeout: 30_000 });
  await page.evaluate(() => {
    const sources = [
      { id: 1, name: '本地电影', kind: 'local', enabled: true },
      { id: 2, name: '家庭 NAS', kind: 'webdav', enabled: true, baseUrl: 'http://nas.test:5244/dav' },
      { id: 3, name: '暂时停用的云盘', kind: 'webdav', enabled: false },
      { id: 5, name: '未选目录的 WebDAV', kind: 'webdav', enabled: true, baseUrl: 'http://127.0.0.1:5244/dav' },
    ];
    const libraries = [
      { id: 11, sourceId: 1, name: '中文电影', rootPath: 'D:/视频/中文 空格/电影', enabled: true },
      { id: 12, sourceId: 1, name: '停用目录', rootPath: 'D:/视频/旧库', enabled: false },
      { id: 21, sourceId: 2, name: '云端电影', rootPath: '/电影/长目录/'.repeat(12), enabled: true },
      { id: 31, sourceId: 3, name: '关联停用数据源的库', rootPath: '/电影', enabled: true },
    ];
    const w = window as any;
    w.mediaCalls = [];
    w.LUMORA = { invokeSafe: async (cmd: string, args: any = {}, options?: any) => {
      w.mediaCalls.push({ cmd, args, options });
      if (cmd === 'source_list') return { ok: true, data: { sources } };
      if (cmd === 'library_list') return { ok: true, data: { libraries: libraries.filter(lb => !args.sourceId || lb.sourceId === args.sourceId) } };
      if (cmd === 'source_create') {
        const source = { id: 4, name: args.name, kind: args.kind, enabled: true };
        sources.push(source);
        return { ok: true, data: { source } };
      }
      if (cmd === 'library_scan') {
        if (w.failScan) return { ok: false, error: { code: 'internal' } };
        return await new Promise(resolve => { w.finishMediaScan = () => resolve({ ok: true, data: { result: { scanned: 3, created: 3 } } }); });
      }
      if (cmd === 'media_bridge') return { ok: true, data: { result: { created: 3, linked: 3 } } };
      return { ok: true, data: {} };
    } };
  });
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="library"]').click();
}

test('browse, edit and add are separate; cancel never writes and created source is selected', async({page},testInfo) => {
  await mediaSettings(page);
  await page.locator('[data-action="source-webdav"]').click();
  await expect(page.locator('[data-media-source-id]')).toHaveCount(4);
  await expect(page.locator('[data-media-state-tag]')).toHaveText('已载入');
  await expect(page.locator('[data-media-source-editor], [data-media-new-source-name]')).toHaveCount(0);
  await expect(page.locator('[data-media-library-id="11"]')).toContainText('D:/视频/中文 空格/电影');
  await page.locator('[data-media-library-id="11"]').getByRole('button', { name: '去扫描', exact: true }).click();
  await expect(page.locator('[data-media-scan-library-id="11"]')).toHaveClass(/is-selected/);
  await expect(page.locator('[data-media-scan-run="11"]')).toBeFocused();
  expect(await page.evaluate(() => (window as any).mediaCalls.some((c: any) => c.cmd === 'library_scan'))).toBe(false);
  await page.locator('[data-action="source-webdav"]').click();
  await page.locator('[data-media-source-id="2"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-media-source-id="2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-media-library-id="21"]')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('media-settings-sources-desktop.png'), fullPage: true });
  await page.locator('[data-media-edit-source]').click();
  await page.locator('[data-media-source-editor] input').first().fill('未保存名称');
  await expect(page.locator('[data-media-source-list], [data-media-new-source-name]')).toHaveCount(0);
  await page.locator('[data-media-source-back]').click();
  await expect(page.locator('[data-media-source-id="2"]')).toContainText('家庭 NAS');
  expect(await page.evaluate(() => (window as any).mediaCalls.some((c: any) => /update|create/.test(c.cmd)))).toBe(false);
  await page.locator('[data-media-add-source]').click();
  await expect(page.locator('[data-media-new-source-dav]')).toBeHidden();
  await expect(page.locator('[data-media-library-holder], [data-media-source-list]')).toHaveCount(0);
  await page.locator('[data-media-new-source-name]').fill('新本地源');
  await page.locator('[data-media-new-source]').click();
  await expect(page.locator('[data-media-source-id="4"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-media-build-library]')).toBeVisible();
  await expect(page.locator('[data-media-new-source-name]')).toHaveCount(0);
});

test('scan names its target, blocks disabled sources and concurrent clicks, then restores eligible actions', async({page},testInfo) => {
  await mediaSettings(page);
  await page.locator('[data-action="scan"]').click();
  await expect(page.locator('[data-media-state-tag]')).toHaveText('请选择媒体库');
  await expect(page.locator('[data-media-scan-run="12"]')).toBeDisabled();
  await expect(page.locator('[data-media-scan-run="31"]')).toBeDisabled();
  await expect(page.locator('[data-media-scan-run="31"]')).toHaveText('数据源已禁用');
  await expect(page.locator('[data-media-scan-library-id="11"] [data-media-scan-run="11"]')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).mediaCalls.filter((c: any) => c.cmd === 'library_scan').length)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('media-settings-scan-desktop.png'), fullPage: true });
  await page.clock.install();
  await page.locator('[data-media-scan-run="11"]').click();
  await expect(page.locator('[data-media-scan-result]')).toContainText('中文电影');
  await expect(page.locator('[data-media-scan-run="21"]')).toBeDisabled();
  await page.evaluate(() => (document.querySelector('[data-media-scan-run="21"]') as HTMLElement).click());
  expect(await page.evaluate(() => (window as any).mediaCalls.filter((c: any) => c.cmd === 'library_scan').length)).toBe(1);
  await page.clock.fastForward(21_000);
  await expect(page.locator('[data-media-state-tag]')).not.toHaveText('失败');
  await expect(page.locator('[data-media-scan-result]')).toContainText('正在扫描');
  await page.evaluate(() => (window as any).finishMediaScan());
  await expect(page.locator('[data-media-state-tag]')).toHaveText('扫描完成');
  await expect(page.locator('[data-media-scan-result]')).toContainText('发现 3 个媒体文件');
  await expect(page.locator('[data-media-scan-run="21"]')).toBeEnabled();
  await expect(page.locator('[data-media-scan-run="12"]')).toBeDisabled();
  expect(await page.evaluate(() => (window as any).mediaCalls.find((c: any) => c.cmd === 'media_bridge').args)).toEqual({ libraryId: 11 });
  await page.evaluate(() => { (window as any).failScan = true; });
  await page.locator('[data-media-scan-run="21"]').click();
  await expect(page.locator('[data-media-state-tag]')).toHaveText('失败');
  await expect(page.locator('[data-media-retry]')).toBeVisible();
  await expect(page.locator('[data-media-scan-run="11"]')).toBeEnabled();
});

test('long paths fit narrow windows; disabled scan links back to the corresponding source', async({page},testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mediaSettings(page);
  await page.locator('[data-action="source-webdav"]').click();
  await page.locator('[data-media-source-id="2"]').click();
  await expect(page.locator('[data-media-library-id="21"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('media-settings-sources-narrow.png'), fullPage: true });
  await page.locator('[data-action="scan"]').click();
  await expect(page.locator('[data-media-scan-run="31"]')).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('media-settings-scan-narrow.png'), fullPage: true });
  await page.locator('[data-media-scan-library-id="31"]').getByRole('button', { name: '去管理' }).click();
  await expect(page.locator('[data-media-source-id="3"]')).toHaveAttribute('aria-pressed', 'true');
});

test('WebDAV without a library stays visible in scan and leads to its directory wizard', async ({ page }) => {
  await mediaSettings(page);
  await page.locator('[data-action="scan"]').click();
  const source = page.locator('[data-media-scan-source-id="5"]');
  await expect(source).toContainText('尚未选择视频目录');
  await expect(source).toContainText('http://127.0.0.1:5244/dav');
  await source.getByRole('button', { name: '选择视频目录' }).click();
  await expect(page.locator('[data-media-source-id="5"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-media-build-library]').click();
  await expect(page.locator('[data-media-wizard-path]')).toHaveValue('/');
  expect(await page.evaluate(() => (window as any).mediaCalls.some((c: any) => c.cmd === 'library_scan'))).toBe(false);
});

test('quoted media file input becomes an explicit folder confirmation and scan errors explain recovery', async ({ page }) => {
  await mediaSettings(page);
  await page.locator('[data-action="source-webdav"]').click();
  await page.locator('[data-media-build-library]').click();
  await page.locator('[data-media-wizard-path]').fill('"C:\\电影\\特立独行\\特立独行.Keep.Real.2026.mp4"');
  await page.locator('[data-media-wizard-next]').click();
  await expect(page.locator('[data-media-wizard]')).toContainText('将扫描它所在的文件夹');
  await expect(page.locator('[data-media-wizard-name]')).toHaveValue('特立独行');
  await page.locator('[data-media-wizard-next]').click();
  await expect(page.locator('[data-media-wizard]')).toContainText('路径：C:\\电影\\特立独行\\');
  await expect(page.locator('[data-media-wizard]')).not.toContainText('.mp4');
  await page.locator('[data-action="scan"]').click();
  await page.evaluate(() => {
    const api = (window as any).LUMORA;
    const invoke = api.invokeSafe;
    api.invokeSafe = (cmd: string, args: any, options: any) => cmd === 'library_scan'
      ? ((window as any).scanBudget = options, Promise.resolve({ ok: false, error: {
        code: 'source_unreachable', message: '请选择视频所在的文件夹，不能把视频文件作为媒体库根目录' } }))
      : invoke(cmd, args, options);
  });
  await page.locator('[data-media-scan-run="11"]').click();
  await expect(page.locator('[data-media-msg]')).toContainText('不能把视频文件作为媒体库根目录');
  expect(await page.evaluate(() => (window as any).scanBudget.timeoutMs)).toBe(600000);
  await page.getByRole('button', { name: '检查数据源 / 视频目录' }).click();
  await expect(page.locator('[data-media-source-id="1"]')).toHaveAttribute('aria-pressed', 'true');
});
