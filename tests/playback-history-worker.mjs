// Test process only. Every caller supplies an explicit isolated fixture path.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {handle} from '../service/ipc_host.ts';
import {seed} from './playback-history-fixture.mjs';
const [mode,path,arg]=process.argv.slice(2);
if(mode==='seed')console.log(JSON.stringify(seed(path)));
else if(mode==='commit-wait') {
  const request=JSON.parse(readFileSync(arg,'utf8'));
  const result=handle(request,{dbPath:path});
  writeFileSync(join(dirname(arg),'committed.json'),JSON.stringify(result));
  setInterval(()=>{},1000); // parent terminates after commit, before reply
} else {
  const db=new DatabaseSync(path);
  try {
    if(mode==='primary')db.prepare('UPDATE media_file SET is_primary=CASE WHEN id=? THEN 1 ELSE 0 END WHERE work_id=(SELECT work_id FROM media_file WHERE id=?)').run(Number(arg),Number(arg));
    else if(mode==='deny')db.exec("CREATE TRIGGER deny_history BEFORE INSERT ON play_history BEGIN SELECT RAISE(ABORT,'test_write_failure'); END");
    else if(mode==='allow')db.exec('DROP TRIGGER deny_history');
    else if(mode==='inspect')console.log(JSON.stringify({history:db.prepare('SELECT * FROM play_history').all(),state:db.prepare('SELECT * FROM playback_state').all(),receipts:db.prepare('SELECT * FROM playback_event_receipt').all()}));
    else throw new Error('unknown test mode');
  } finally {db.close();}
}
