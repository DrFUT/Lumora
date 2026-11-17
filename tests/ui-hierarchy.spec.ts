import {wakeDesktopNavigation} from './fixtures/desktop-interaction';
import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#navLinks a').first()).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('body')).not.toHaveClass(/booting/);
}

async function settings(page: Page) {
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await expect(page.locator('#settingsPage')).toBeVisible();
}

test('avatar exposes only the user menu; homepage keeps the cinema hierarchy', async({page},testInfo) => {
  await ready(page);
  await expect(page.locator('#settingsPage')).toBeHidden();
  await expect(page.locator('#layoutSeg')).toBeHidden();
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  const menu = page.locator('#userMenu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('.user-info')).toContainText('Viewer');
  await expect(menu.locator('button')).toHaveCount(4);
  expect(await menu.locator('button').evaluateAll(items => items.map(item => item.firstChild!.textContent))).toEqual([
    '播放历史', '我的专辑', '设置', '关于',
  ]);
  await expect(menu).not.toContainText(/数据源|媒体库|TMDB|PotPlayer/);
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.locator('#heroUi')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('ui-user-menu.png') });
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-user-action="albums"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.locator('#avatarBtn')).toBeFocused();
  await expect(page.locator('#statSources, #statLibrary, #statTmdb, #statPlayer')).toHaveCount(0);
});

test('independent settings categories retain controls and clean up media/debug panels', async({page},testInfo) => {
  await ready(page);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.evaluate(() => {
    (window as any).LUMORA = { invokeSafe: async () => ({ ok: true, data: [] }) };
  });
  await settings(page);
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('#heroUi')).toBeHidden();
  await expect(page.locator('#userMenu')).toBeHidden();
  await expect(page.locator('[data-settings-category]')).toHaveCount(4);
  await page.locator('[data-layout="center"]').click();
  await expect(page.locator('[data-layout="center"]')).toHaveClass(/is-on/);
  await page.locator('#ambSeg [data-amb="3"]').click();
  await expect(page.locator('body')).toHaveClass(/amb-3/);
  await expect(page.locator('#ambSeg [data-amb="3"]')).toHaveClass(/is-on/);
  await page.locator('[data-toggle="depth"]').click();
  await expect(page.locator('body')).toHaveClass(/no-depth/);
  await page.evaluate(() => window.scrollTo(0, 0));
  expect((await page.locator('#nav').boundingBox())!.y).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('ui-settings-cinema.png'), fullPage: true });
  await page.locator('[data-settings-category="library"]').click();
  await expect(page.locator('#settingsCinema')).toBeHidden();
  await page.locator('[data-action="source-webdav"]').click();
  await page.locator('[data-media-add-source]').click();
  await expect(page.locator('[data-media-new-source-name]')).toBeVisible();
  await page.locator('[data-media-new-source-name]').fill('未保存的表单');
  await page.locator('#settingsTitle').click();
  await expect(page.locator('[data-media-new-source-name]')).toHaveValue('未保存的表单');
  await page.locator('[data-settings-category="playback"]').click();
  await expect(page.locator('[data-media-panel]')).toHaveCount(0);
  await expect(page.locator('#settingsPlayback')).toContainText('PotPlayer');
  await expect(page.locator('#settingsPlayback')).toContainText('Gateway');
  await page.locator('[data-settings-category="system"]').click();
  await expect(page.locator('#settingsSystem')).toContainText('存储');
  await page.locator('#debugCard').click();
  await expect(page.locator('#debugPanel')).toBeVisible();
  expect(await page.evaluate(() => (window as any).Artwork.PerfMonitor.running)).toBe(true);
  await page.locator('[data-settings-category="cinema"]').click();
  expect(await page.evaluate(() => (window as any).Artwork.PerfMonitor.running)).toBe(false);
  await page.locator('#settingsBack').click();
  await expect(page.locator('#settingsPage')).toBeHidden();
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.locator('#heroUi')).toBeVisible();
  await expect(page.locator('#avatarBtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('menu history opens an independent page; about remains accessible without favorites', async ({ page }) => {
  await ready(page);
  await page.evaluate(()=>{(window as any).LUMORA={invokeSafe:async()=>({ok:true,data:{entries:[],hasMore:false}})};});
  await expect(page.locator('[data-user-action="recent"]')).toHaveCount(0);
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="history"]').click();
  await expect(page.locator('#personalPage h1')).toHaveText('播放历史');
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('#personalPage')).toContainText('还没有播放记录');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-user-action="favorites"]')).toHaveCount(0);
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="about"]').click();
  await expect(page.locator('#settingsAbout')).toBeVisible();
  await expect(page.locator('[data-settings-category="system"]')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPage')).toBeHidden();
  await settings(page);
  await page.locator('.brand').click();
  await expect(page.locator('#settingsPage')).toBeHidden();
  await expect(page.locator('#heroUi')).toBeVisible();
});

test('messages, settings, profile and personal pages replace each other instead of stacking', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    (window as any).LUMORA = { invokeSafe: async () => ({ ok: true, data: { entries: [], hasMore: false, albums: [] } }) };
  });
  const pages = ['#messagesPage', '#settingsPage', '#profilePage', '#personalPage'];
  const expectOnly = async (active: string) => {
    for (const selector of pages) {
      if (selector === active) await expect(page.locator(selector)).toBeVisible();
      else await expect(page.locator(selector)).toBeHidden();
    }
    await expect(page.locator('#main')).toBeHidden();
  };

  await wakeDesktopNavigation(page);await page.locator('#messageBtn').click();
  await expectOnly('#messagesPage');
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await expectOnly('#settingsPage');

  await wakeDesktopNavigation(page);await page.locator('#messageBtn').click();
  await expectOnly('#messagesPage');
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="profile"]').click();
  await expectOnly('#profilePage');

  await wakeDesktopNavigation(page);await page.locator('#messageBtn').click();
  await expectOnly('#messagesPage');
  await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="albums"]').click();
  await expectOnly('#personalPage');

  await wakeDesktopNavigation(page);await page.locator('#messageBtn').click();
  await expectOnly('#messagesPage');
  await wakeDesktopNavigation(page);await page.locator('#navLinks [data-view="movie"]').click();
  await expect(page.locator('#messagesPage')).toBeHidden();
  await expect(page.locator('#personalPage')).toBeHidden();
  await expect(page.locator('#main')).toBeVisible();

  await wakeDesktopNavigation(page);await page.locator('#messageBtn').click();
  await expectOnly('#messagesPage');
  await page.keyboard.press('Escape');
  await expect(page.locator('#messagesPage')).toBeHidden();
  await expect(page.locator('#main')).toBeVisible();
});

test('cinema preview buttons select current built-in Hero presets', async ({ page }) => {
  await ready(page);
  await settings(page);
  await page.locator('[data-settings-category="system"]').click();
  await page.locator('#heroTest [data-hero="movie:13"]').click();
  await expect(page.locator('#heroContent .hero-title')).toContainText('爱乐之城');
  await expect(page.locator('#heroTest [data-hero="movie:13"]')).toHaveClass(/is-on/);
  await page.locator('#settingsBack').click();
  await expect(page.locator('#heroContent .hero-title')).toContainText('爱乐之城');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#heroContent .hero-title')).not.toContainText('爱乐之城');
});

test('settings stay usable in a narrow window and navigation does not idle away', async({page},testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await settings(page);
  for (const category of ['cinema', 'library', 'playback', 'system']) {
    await page.locator(`[data-settings-category="${category}"]`).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  // Existing idle threshold is 4.2 seconds: settings must keep its navigation visible.
  await page.evaluate(() => { (window as any).armIdle(); });
  await page.waitForTimeout(4500);
  await expect(page.locator('body')).not.toHaveClass(/is-idle/);
  await page.screenshot({ path: testInfo.outputPath('ui-settings-narrow.png'), fullPage: true });
  await page.locator('#settingsBack').click();
  await expect(page.locator('#main')).toBeVisible();
});

test('return restores cinema scroll and channel; empty-library action opens the new media settings', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 500));
  const y = await page.evaluate(() => window.scrollY);
  // Bring back the existing auto-hiding navigation as a user does when scrolling up.
  await page.mouse.wheel(0, -20);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(480);
  const returnY = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await settings(page);
  await page.locator('#settingsBack').click();
  expect(await page.evaluate(() => window.scrollY)).toBe(returnY);
  await wakeDesktopNavigation(page);await page.locator('#navLinks [data-view="movie"]').click();
  await expect(page.locator('body')).toHaveClass(/is-list/);
  await settings(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPage')).toBeHidden();
  await expect(page.locator('#navLinks [data-view="movie"]')).toHaveClass(/is-active/);
  await expect(page.locator('body')).toHaveClass(/is-list/);
  await page.locator('.brand').click();
  // Exercise the existing empty-Hero renderer with its empty-library state.
  await page.evaluate('heroState = "empty"; heroRenderDefaultContent();');
  await page.locator('[data-hero-library]').click();
  await expect(page.locator('#settingsLibrary')).toBeVisible();
  await expect(page.locator('[data-settings-category="library"]')).toHaveAttribute('aria-current', 'page');
});
