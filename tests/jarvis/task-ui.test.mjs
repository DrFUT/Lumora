import {test} from 'node:test';
import assert from 'node:assert/strict';
import {taskMarkup} from '../../jarvis/task-ui.js';
const t={id:'t',messageId:'m',name:'search_media',status:'completed',result:{items:[{id:'movie:1',title:'<星际>',year:2014,kind:'movie',fileAvailability:'catalogued'}]}};
test('task media actions bind only real result ids and escape titles',()=>{const s=taskMarkup('m',{tasks:[t]});assert.match(s,/data-media="movie:1"/);assert.match(s,/&lt;星际&gt;/);assert.doesNotMatch(s,/<星际>/);});
test('unrelated conversation messages do not inherit task cards',()=>assert.equal(taskMarkup('other',{tasks:[t]}),''));
test('confirmation contains immutable task id and explicit reject action',()=>{const s=taskMarkup('m',{tasks:[{...t,name:'play_media',args:{id:'movie:1'},timestamp:Date.now(),status:'awaiting_confirmation'}]});assert.match(s,/data-confirm="t"/);assert.match(s,/data-reject="t"/);});
test('failed tasks show unavailable error without successful media actions',()=>{const s=taskMarkup('m',{tasks:[{...t,result:null,status:'failed',error:'playback_api_unavailable'}]});assert.match(s,/播放/);assert.doesNotMatch(s,/data-media=/);});
