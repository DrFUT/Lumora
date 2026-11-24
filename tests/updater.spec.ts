import { test, expect, type Page } from '@playwright/test';

async function openSystemSettings(page: Page) {
  await page.locator('#avatarBtn').click({ force: true });
  await expect(page.locator('#userMenu')).toBeVisible({ timeout: 5000 });
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="system"]').click();
}

test('user can cancel an in-progress update without installing', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__TAURI_INTERNALS__ = { invoke: () => Promise.resolve(null) };
    const calls: string[] = [];
    (window as any).__updaterCalls = calls;
    (window as any).LUMORA = {
      invokeSafe: async (command: string) => {
        calls.push(command);
        if (command === 'updater_version') return { ok: true, data: '1.1.2' };
        if (command === 'updater_check') return { ok: true, data: { version: '1.1.4', notes: '修复 Windows 系统代理环境下的更新连接。' } };
        if (command === 'updater_progress') return { ok: true, data: { state: 'downloading', downloaded: 50, total: 100, error: null } };
        if (command === 'updater_install') return new Promise(() => {});
        if (command === 'updater_cancel') return { ok: true, data: null };
        return { ok: true, data: null };
      },
    };
  });
  await page.goto('/index.html');
  await openSystemSettings(page);
  await page.locator('[data-updater-check]').click();
  await expect(page.locator('[data-updater-release]')).toBeVisible();
  await page.locator('[data-updater-install]').click();
  await expect(page.locator('[data-updater-progress]')).toBeVisible();
  await page.locator('[data-updater-cancel]').click();
  await expect(page.locator('[data-updater-message]')).toHaveText('更新已取消。');
  await expect(page.locator('[data-updater-release]')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__updaterCalls)).toContain('updater_cancel');
  expect(await page.evaluate(() => (window as any).__updaterCalls)).not.toContain('updater_install_completed');
});

test('manual check exposes a safe categorized diagnostic when the updater fails', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__TAURI_INTERNALS__ = { invoke: () => Promise.resolve(null) };
    (window as any).LUMORA = { invokeSafe: async (command: string) => {
      if (command === 'updater_version') return { ok: true, data: '1.1.4' };
      if (command === 'updater_check') return { ok: false, error: { code: 'internal', message: '更新检查失败 [endpoint]: Updater does not have any endpoints set.' } };
      return { ok: true, data: null };
    } };
  });
  await page.goto('/index.html');
  await openSystemSettings(page);
  await page.locator('[data-updater-check]').click();
  await expect(page.locator('[data-updater-message]')).toContainText('endpoint');
  await expect(page.locator('[data-updater-message]')).toContainText('暂时无法检查更新');
});
