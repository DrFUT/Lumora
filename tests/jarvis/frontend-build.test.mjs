import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {stageFrontend} from '../../tools/integration-frontend.mjs';
test('unified asset stage preserves Cinema assets, injects Jarvis once and leaves sources intact',()=>{
 const root=mkdtempSync(join(tmpdir(),'lumora-integration-assets-'));
 mkdirSync(join(root,'prototype/cinema'),{recursive:true});mkdirSync(join(root,'jarvis'));
 const index='<html><body>Lumora</body></html>';writeFileSync(join(root,'prototype/index.html'),index);writeFileSync(join(root,'prototype/cinema/panel.js'),'native service');writeFileSync(join(root,'jarvis/embedded.js'),'assistant');
 stageFrontend(root);stageFrontend(root);
 assert.equal(readFileSync(join(root,'prototype/index.html'),'utf8'),index);
 assert.equal(readFileSync(join(root,'.integration-dist/cinema/panel.js'),'utf8'),'native service');
 assert.equal(readFileSync(join(root,'.integration-dist/jarvis/embedded.js'),'utf8'),'assistant');
 assert.equal(readFileSync(join(root,'.integration-dist/index.html'),'utf8').match(/jarvis\/embedded.js/g).length,1);
 assert.ok(existsSync(join(root,'.integration-dist/asset-manifest.json')));
});
