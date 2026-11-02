import { test, expect, type Page } from '@playwright/test';

async function openUpdater(page: Page) {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#navLinks a').first()).toBeAttached({ timeout: 30_000 });
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="system"]').click();
  await expect(page.locator('[data-updater-check]')).toBeVisible();
}

test('manual no-update result stays quiet except for the explicit check status', async ({ page }) => {
  await openUpdater(page);
  await page.evaluate(() => {
    (window as any).LUMORA = {
      invokeSafe: async (command: string) => command === 'updater_check'
        ? { ok: true, data: null }
        : { ok: true, data: '1.0.0' },
    };
  });

  await page.locator('[data-updater-check]').click();
  await expect(page.locator('[data-updater-release]')).toBeHidden();
  await expect(page.locator('[data-updater-message]')).toHaveText('当前已是最新版本。');
});

test('new release is shown and download progress advances through install state', async ({ page }) => {
  await openUpdater(page);
  await page.evaluate(() => {
    let finishInstall!: () => void;
    (window as any).finishUpdaterInstall = () => finishInstall();
    (window as any).LUMORA = {
      invokeSafe: async (command: string) => {
        if (command === 'updater_check') {
          return { ok: true, data: { version: '1.0.1', notes: '修复更新测试问题。' } };
        }
        if (command === 'updater_install') {
          return { ok: true, data: await new Promise<void>((resolve) => { finishInstall = resolve; }) };
        }
        if (command === 'updater_progress') {
          return { ok: true, data: { state: 'downloading', downloaded: 45, total: 100 } };
        }
        return { ok: true, data: '1.0.0' };
      },
    };
  });

  await page.locator('[data-updater-check]').click();
  await expect(page.locator('[data-updater-title]')).toHaveText('Lumora 1.0.1 已发布');
  await expect(page.locator('[data-updater-notes]')).toHaveText('修复更新测试问题。');
  await page.locator('[data-updater-install]').click();
  await expect(page.locator('[data-updater-progress]')).toBeVisible();
  await expect(page.locator('[data-updater-percent]')).toHaveText('45%', { timeout: 5_000 });

  await page.evaluate(() => {
    (window as any).LUMORA.invokeSafe = async (command: string) => command === 'updater_progress'
      ? { ok: true, data: { state: 'installing', downloaded: 100, total: 100 } }
      : { ok: true, data: undefined };
  });
  await expect(page.locator('[data-updater-status]')).toHaveText('正在安装更新……', { timeout: 5_000 });
  await page.evaluate(() => (window as any).finishUpdaterInstall());
});
