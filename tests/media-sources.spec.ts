import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve, join } from 'node:path';

test.setTimeout(60_000);

// Real UI -> actual Node IPC host -> isolated persistent SQLite. No production DB access.
async function connect(page: import('@playwright/test').Page) {
  const fixture = mkdtempSync(resolve('.rc-runtime/media-source-ui-'));
  const directory = join(fixture, '中文 空格 电影');
  mkdirSync(directory);
  const dbPath = join(fixture, 'library.db');
  const host = process.env.LUMORA_TEST_HOST || resolve('service/ipc_host.ts');
  const node = process.env.LUMORA_TEST_NODE || process.execPath;
  await page.exposeFunction('sourceTestInvoke', (cmd: string, args: unknown) => new Promise((done, reject) => {
    const child = spawn(node, ['--experimental-strip-types', '--experimental-sqlite', host, '--request-stdin'], {
      env: { ...process.env, LUMORA_DB_PATH: dbPath, LUMORA_SECRET_STORE_DIR: join(fixture, 'secrets') },
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.resume();
    child.once('error', reject);
    child.once('close', () => {
      try { done(JSON.parse(stdout)); } catch { reject(new Error('Test IPC host did not return a JSON envelope')); }
    });
    child.stdin.end(JSON.stringify({ cmd, args }));
  }));
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    (window as any).LUMORA = { invokeSafe: (cmd: string, args: unknown) => (window as any).sourceTestInvoke(cmd, args) };
  });
  // init() runs after the existing image probe; wait for generated navigation
  // before clicking the static avatar, whose handler is bound by init().
  await expect(page.locator('#navLinks a').first()).toBeVisible({ timeout: 30_000 });
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="library"]').click();
  await page.locator('[data-action="source-webdav"]').click();
  await page.locator('[data-media-add-source]').click();
  await expect(page.locator('[data-media-new-source-name]')).toBeVisible();
  return { fixture, directory, dbPath };
}

async function createLocal(page: import('@playwright/test').Page, directory: string) {
  await page.locator('[data-media-new-source-name]').fill('界面测试库');
  await page.locator('[data-media-new-source]').click();
  await expect(page.locator('[data-media-source-id]')).toHaveCount(1);
  await page.locator('[data-media-build-library]').click();
  await page.locator('[data-media-wizard-path]').fill('"' + directory + '"');
  await page.locator('[data-media-wizard-next]').click();
  await page.locator('[data-media-wizard-name]').fill('电影目录');
  await page.locator('[data-media-wizard-next]').click();
  await page.locator('[data-media-wizard-confirm]').click();
  await expect(page.locator('[data-media-library-id]')).toHaveCount(1);
}

test('local source: create, disable, re-enable, invalid edit recovery and persistence after reload', async ({ page }) => {
  const { directory } = await connect(page);
  await createLocal(page, directory);
  const card = page.locator('[data-media-library-id]');
  const id = await card.getAttribute('data-media-library-id');
  await expect(card).toContainText(directory);
  await page.locator('[data-media-library-disable]').click();
  await expect(page.locator('[data-media-library-enable]')).toBeVisible();
  await page.locator('[data-media-library-enable]').click();
  await expect(page.locator('[data-media-library-disable]')).toBeVisible();
  await page.locator('[data-media-library-edit]').click();
  const editor = page.locator('[data-media-wizard]');
  await editor.locator('input').nth(1).fill(join(directory, 'missing'));
  await editor.getByRole('button', { name: '保存媒体库', exact: true }).click();
  await expect(page.locator('[data-media-msg]')).toContainText('目录不存在或无法访问');
  await expect(card).toContainText(directory);
  await editor.locator('input').nth(0).fill('修改后的电影目录');
  await editor.locator('input').nth(1).fill(directory);
  await editor.getByRole('button', { name: '保存媒体库', exact: true }).click();
  await expect(card).toContainText('修改后的电影目录');
  await expect(card).toHaveAttribute('data-media-library-id', id!);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    (window as any).LUMORA = { invokeSafe: (cmd: string, args: unknown) => (window as any).sourceTestInvoke(cmd, args) };
  });
  await expect(page.locator('#navLinks a').first()).toBeVisible({ timeout: 30_000 });
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="library"]').click();
  await page.locator('[data-action="source-webdav"]').click();
  await expect(page.locator('[data-media-library-id]')).toContainText('修改后的电影目录');
  await expect(page.locator('[data-media-library-disable]')).toBeVisible();
  await page.screenshot({ path: '.rc-runtime/media-source-ui-fixed-local.png', fullPage: true });
});

test('WebDAV source: reject bare host, save encrypted credentials, edit base URL and create remote root', async ({ page }) => {
  await connect(page);
  await page.locator('[data-media-new-source-name]').fill('WebDAV 界面测试');
  await page.locator('[data-media-new-source-kind-webdav]').click();
  await page.locator('[data-media-new-source-username]').fill('fixture-user');
  const password = page.locator('[data-media-new-source-password]');
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('FIXTURE_UI_PASSWORD');
  await page.locator('[data-media-new-source-baseurl]').fill('127.0.0.1/dav');
  await page.locator('[data-media-new-source]').click();
  await expect(page.locator('[data-media-msg]')).toContainText('地址须包含');
  await expect(page.locator('[data-media-source-id]')).toHaveCount(0);
  await expect(password).toHaveValue('FIXTURE_UI_PASSWORD');
  await page.locator('[data-media-new-source-baseurl]').fill('http://127.0.0.1:5244/dav');
  await page.locator('[data-media-new-source]').click();
  await expect(page.locator('[data-media-source-id]')).toHaveCount(1);
  await page.locator('[data-media-edit-source]').click();
  const source = page.locator('[data-media-source-editor]');
  await expect(source).toContainText('已保存本机加密凭据');
  await source.locator('input').nth(2).fill('different-user');
  await source.getByRole('button', { name: '保存数据源', exact: true }).click();
  await expect(page.locator('[data-media-msg]')).toContainText('修改认证用户名时请同时填写新密码');
  await source.locator('input').nth(2).fill('fixture-user');
  await source.locator('input').nth(1).fill('http://127.0.0.1:5244/dav/movies');
  await source.getByRole('button', { name: '保存数据源', exact: true }).click();
  await expect(source).toHaveCount(0);
  await page.locator('[data-media-edit-source]').click();
  await expect(source.locator('input').nth(1)).toHaveValue('http://127.0.0.1:5244/dav/movies');
  await expect(source).toContainText('已保存本机加密凭据');
  await page.locator('[data-media-source-back]').click();
  await page.locator('[data-media-build-library]').click();
  await expect(page.locator('[data-media-wizard-path]')).toHaveAttribute('placeholder', /WebDAV/);
  await page.locator('[data-media-wizard-path]').fill('/');
  await page.locator('[data-media-wizard-next]').click();
  await page.locator('[data-media-wizard-next]').click();
  await page.locator('[data-media-wizard-confirm]').click();
  await expect(page.locator('[data-media-library-id] .media-path')).toHaveText('/');
  await expect(page.locator('[data-media-body]')).not.toContainText('FIXTURE_UI_PASSWORD');
  await page.screenshot({ path: '.rc-runtime/media-source-ui-fixed-webdav.png', fullPage: true });
});

test('partial zero-result scan is a failure requiring retry, not an empty library', async ({ page }) => {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  const state = await page.evaluate(() => {
    const panel = document.createElement('section');
    panel.innerHTML = '<span data-media-state-tag></span><div data-media-msg></div><div data-media-scan-result></div>';
    document.body.append(panel);
    (window as any).mediaShowScanResult(panel, { scanned: 0, partial: true, failedDirs: ['failed'] }, { linked: 0, created: 0 });
    return { state: panel.dataset.mediaState, text: panel.textContent };
  });
  expect(state.state).toBe('FAILED');
  expect(state.text).toContain('扫描不完整');
  expect(state.text).not.toContain('目录为空');
});

test('pasting a quoted Chinese video path scans its folder and persists a linked work', async ({ page }) => {
  const { directory, dbPath } = await connect(page);
  const video = join(directory, "特立独行 Keep.Real.2026 & #1.mp4");
  writeFileSync(video, Buffer.alloc(2048));
  await page.locator('[data-media-new-source-name]').fill('文件路径回归');
  await page.locator('[data-media-new-source]').click();
  await expect(page.locator('[data-media-source-id]')).toHaveCount(1);
  await page.locator('[data-media-build-library]').click();
  await page.locator('[data-media-wizard-path]').fill('"' + video + '"');
  await page.locator('[data-media-wizard-next]').click();
  await expect(page.locator('[data-media-wizard]')).toContainText('将扫描它所在的文件夹');
  await page.locator('[data-media-wizard-next]').click();
  await page.locator('[data-media-wizard-confirm]').click();
  await expect(page.locator('[data-media-library-id]')).toHaveCount(1);
  await page.locator('[data-media-library-id]').getByRole('button', { name: '去扫描', exact: true }).click();
  await page.locator('[data-media-scan-run]').click();
  await expect(page.locator('[data-media-scan-result]')).toContainText('发现 1 个媒体文件', { timeout: 30_000 });
  await expect(page.locator('[data-media-scan-result]')).toContainText('关联 1 个文件');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const files = db.prepare('SELECT rel_path,work_id FROM media_file').all();
    expect(files).toHaveLength(1);
    expect(join(directory, files[0].rel_path as string)).toBe(video);
    expect(files[0].work_id).toBeTruthy();
    expect(db.prepare('SELECT COUNT(*) AS n FROM work').get()?.n).toBe(1);
  } finally { db.close(); }
});
