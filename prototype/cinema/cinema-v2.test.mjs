import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cinemaTitle} from './cinema-title.mjs';

test('Cinema UI V2 keeps release noise out of the title rail',()=>{
  assert.equal(cinemaTitle('C:/media/魔方小姐.Its.My.Time.2026.2160p.WEB-DL.H.265.mp4'),'魔方小姐 Its My Time 2026');
  assert.equal(cinemaTitle('movie.mkv'),'movie');
});

test('Cinema UI V2 keeps performance and advanced information collapsed',async()=>{
  const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
  const css=await readFile(new URL('./cinema-v2.css',import.meta.url),'utf8');
  assert.match(html,/cinema-v2\.css/);
  assert.match(html,/details id="cinemaInfoPerformance"/);
  assert.match(html,/details id="cinemaInfoAdvanced"/);
  assert.match(css,/--lumora-blue:\s*#8bafff/i);
  assert.match(css,/\.cinema-hidden \.cinema-top/);
});

