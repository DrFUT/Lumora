import {test} from 'node:test';
import assert from 'node:assert/strict';
globalThis.window={};
const {navigationStillActive}=await import('../../jarvis/lumora-bridge.js');
test('navigation guard rejects cancellation after delayed preparation',async()=>{let active=true;const guard=()=>navigationStillActive(()=>active,Date.now()+5000);assert.equal(await guard(),true);active=false;assert.equal(await guard(),false);});
test('navigation guard rejects expired deadline',async()=>assert.equal(await navigationStillActive(()=>true,Date.now()-1),false));
