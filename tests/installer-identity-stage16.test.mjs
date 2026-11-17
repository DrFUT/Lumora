import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src-tauri/nsis/installer.nsi', import.meta.url), 'utf8');

test('installer keeps Lumora identity while detecting and safely migrating MyCinema installs', () => {
  assert.match(source, /LEGACY_PRODUCTNAME\s+"MyCinema"/);
  assert.match(source, /LEGACY_UNINSTKEY/);
  assert.match(source, /LEGACY_MANUPRODUCTKEY/);
  assert.match(source, /ReadRegStr .*LEGACY_UNINSTKEY/);
  assert.match(source, /ReadRegStr .*LEGACY_MANUPRODUCTKEY/);
  assert.match(source, /legacy.*install|Install.*legacy/i);
  assert.match(source, /DeleteRegKey .*LEGACY_UNINSTKEY/);
  assert.match(source, /DeleteRegKey .*LEGACY_MANUPRODUCTKEY/);
  assert.match(source, /\$\{LEGACY_PRODUCTNAME\}\.lnk/);
  assert.match(source, /IsShortcutTarget .*LEGACY_PRODUCTNAME.*\.lnk/);
  assert.match(source, /WriteRegStr .*UNINSTKEY.*DisplayVersion/);
  assert.match(source, /Call CleanupLegacyIdentity/);
});
