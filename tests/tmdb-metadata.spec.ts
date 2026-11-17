import {test, expect, type Page} from '@playwright/test';

// UI contracts use fixtures; tools/tmdb_rc_check.mjs verifies the real service and SQLite.
async function setup(page: Page) {
  await page.goto('/index.html', {waitUntil:'domcontentloaded'});
  await expect(page.locator('#navLinks a').first()).toBeAttached({timeout:30000});
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.evaluate(() => {
    const w = window as any; w.tmdbCalls = []; w.tmdbSaved = false;
    w.tmdbWork = {id:'movie:101',kind:'movie',title:'Interstellar',original:'Interstellar',year:2014,scrapeState:'pending',tmdbId:null};
    w.LUMORA = {invokeSafe:async (cmd:string,args:any={}) => {
      w.tmdbCalls.push({cmd,args});
      if(cmd==='tmdb_config_get') return {ok:true,data:{configured:w.tmdbSaved}};
      if(cmd==='tmdb_config_set') {w.tmdbSaved=true;return {ok:true,data:{configured:true}};}
      if(cmd==='tmdb_config_test') return w.tmdbFail ? {ok:false,error:{code:'internal',detail:{outcome:'auth_failed'}}} : {ok:true,data:{connected:w.tmdbSaved,outcome:'no_key'}};
      if(cmd==='work_metadata_queue') return {ok:true,data:{works:w.tmdbWork.scrapeState==='confirmed'?[]:[w.tmdbWork]}};
      if(cmd==='work_metadata_batch') {
        if(args.action==='start') w.tmdbBatchState='running';
        if(args.action==='pause') w.tmdbBatchState='paused';
        return {ok:true,data:{batch:{state:w.tmdbBatchState||'idle',processed:0,total:w.tmdbBatchState?300:0,remaining:300,matched:0,review:0,skipped:0,nextAt:0,outcome:''}}};
      }
      if(cmd==='work_get') return {ok:true,data:{work:w.tmdbWork}};
      if(cmd==='work_metadata_search') {
        if(w.tmdbWait) return new Promise(resolve=>{w.tmdbResolve=resolve;});
        return {ok:true,data:{candidates:w.tmdbEmpty?[]:[{tmdbId:157336,title:'星际穿越',originalTitle:'Interstellar',year:2014,overview:'搜索结果简介'}]}};
      }
      if(cmd==='work_match') return {ok:true,data:{result:{outcome:'conflict',candidateDetails:[{tmdbId:157336,title:'星际穿越',year:2014}]}}};
      if(cmd==='work_metadata_apply') {
        w.tmdbWork={...w.tmdbWork,title:'星际穿越',tmdbId:args.tmdbId,scrapeState:'confirmed',overview:'TMDB 详情简介',releaseDate:'2014-11-05',artwork:{poster:'https://image.tmdb.org/t/p/w500/test.jpg'}};
        return {ok:true,data:{result:{outcome:'matched',tmdbId:args.tmdbId}}};
      }
      return {ok:true,data:{}};
    }};
  });
  await page.mouse.move(20,20); await page.mouse.move(300,40);
  await page.locator('#avatarBtn').click();
  await page.locator('[data-user-action="settings"]').click();
  await page.locator('[data-settings-category="library"]').click();
  await page.locator('[data-action="scrape"]').click();
  await expect(page.locator('[data-tmdb-work]')).toBeVisible();
}
test('secure key configuration, empty input protection and authentication feedback', async ({page})=>{
  await setup(page);
  await expect(page.locator('[data-tmdb-key]')).toHaveAttribute('type','password');
  await expect(page.locator('[data-tmdb-key]')).toHaveValue('');
  await page.locator('[data-tmdb-save]').click();
  expect(await page.evaluate(()=>(window as any).tmdbCalls.some((c:any)=>c.cmd==='tmdb_config_set'))).toBe(false);
  await page.locator('[data-tmdb-key]').fill('UI-TEST-KEY'); await page.locator('[data-tmdb-save]').click();
  await expect(page.locator('[data-tmdb-key]')).toHaveValue('');
  await expect(page.locator('[data-media-state-tag]')).toHaveText('已配置');
  await page.locator('[data-tmdb-test]').click(); await expect(page.locator('[data-media-state-tag]')).toHaveText('连接正常');
  await page.evaluate(()=>{(window as any).tmdbFail=true;}); await page.locator('[data-tmdb-test]').click();
  await expect(page.locator('[data-media-panel]')).toContainText('TMDB 凭据无效');
});

test('old-library batch entry queues all works, reports background state and can pause/resume without scanning', async ({page})=>{
  await setup(page);
  await page.locator('[data-tmdb-batch-start]').click();
  await expect(page.locator('[data-tmdb-batch-status]')).toContainText('后台补刮中 · 0/300');
  await expect(page.locator('[data-tmdb-batch-start]')).toBeDisabled();
  await page.locator('[data-tmdb-batch-pause]').click();
  await expect(page.locator('[data-tmdb-batch-status]')).toContainText('已暂停');
  await expect(page.locator('[data-tmdb-batch-start]')).toHaveText('继续补刮');
  await page.locator('[data-tmdb-batch-start]').click();
  const calls=await page.evaluate(()=>(window as any).tmdbCalls);
  expect(calls.filter((c:any)=>c.cmd==='work_metadata_batch'&&c.args.action!=='status').map((c:any)=>c.args.action)).toEqual(['start','pause','start']);
  expect(calls.some((c:any)=>c.cmd==='library_scan')).toBe(false);
});
test('candidate search, explicit confirmation and refresh of queue and real details', async ({page})=>{
  await setup(page);
  await page.evaluate(()=>{
    const w=window as any;
    w.UI_DATA={homeWorks:[{id:'movie:101',kind:'movie',title:'OLD'}]};
    w.LumoraHomeRefresh=async()=>{ w.tmdbHomeRefreshed=true; return true; };
    w.renderHome=()=>{document.querySelector('#content')!.textContent=w.tmdbWork.title;};
  });
  await page.locator('[data-tmdb-work]').click();
  await expect(page.locator('[data-tmdb-query]')).toHaveValue('Interstellar');
  await expect(page.locator('[data-tmdb-confirm]')).toBeDisabled();
  await page.locator('[data-tmdb-search]').click(); await expect(page.locator('[data-tmdb-candidate]')).toContainText('星际穿越');
  expect(await page.evaluate(()=>(window as any).tmdbCalls.some((c:any)=>c.cmd==='work_metadata_apply'))).toBe(false);
  await page.locator('[data-tmdb-candidate]').click(); await expect(page.locator('[data-tmdb-candidate]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-tmdb-confirm]').click(); await expect(page.locator('[data-tmdb-message]')).toContainText('已保存 TMDB #157336');
  await expect(page.locator('[data-tmdb-work]')).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(page.locator('[data-tmdb-dialog]')).toHaveCount(0);
  await page.locator('#settingsBack').click();
  await expect(page.locator('#content')).toHaveText('星际穿越');
  expect(await page.evaluate(()=>(window as any).tmdbHomeRefreshed)).toBe(true);
  expect(await page.evaluate(()=>(window as any).UI_DATA.homeWorks[0].title)).toBe('星际穿越');
  await page.evaluate(()=>{(window as any).openDetail('movie:101');});
  await expect(page.locator('[data-detail-tmdb]')).toHaveCount(0);
  await expect(page.locator('[data-detail-for]')).toContainText('TMDB 详情简介');
  await expect(page.locator('[data-detail-for]')).toContainText('2014-11-05');
});
test('automatic ambiguity, empty search, keyboard dismissal and narrow-window layout', async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844}); await setup(page); await page.locator('[data-tmdb-work]').click();
  await page.locator('[data-tmdb-auto]').click(); await expect(page.locator('[data-tmdb-candidate]')).toHaveCount(1);
  await page.evaluate(()=>{(window as any).tmdbEmpty=true;}); await page.locator('[data-tmdb-search]').click();
  await expect(page.locator('[data-tmdb-message]')).toContainText('未找到作品');
  await expect(page.locator('[data-tmdb-confirm]')).toBeDisabled();
  const rect=await page.locator('[data-tmdb-dialog]').boundingBox(); expect(rect!.x).toBeGreaterThanOrEqual(0); expect(rect!.width).toBeLessThanOrEqual(390);
  await page.locator('[data-tmdb-query]').focus(); await page.keyboard.press('Shift+Tab');
  expect(await page.locator('[data-tmdb-dialog]').evaluate(el=>el.contains(document.activeElement))).toBe(true);
  await page.screenshot({path:testInfo.outputPath('tmdb-narrow.png')});
  await page.keyboard.press('Escape'); await expect(page.locator('[data-tmdb-work]')).toBeFocused();
});
test('closing a pending search never resurrects the dialog or changes metadata', async ({page})=>{
  await setup(page); await page.locator('[data-tmdb-work]').click();
  await page.evaluate(()=>{(window as any).tmdbWait=true;}); await page.locator('[data-tmdb-search]').click();
  await expect(page.locator('[data-tmdb-auto]')).toBeDisabled(); await page.keyboard.press('Escape');
  await page.evaluate(()=>{(window as any).tmdbResolve({ok:true,data:{candidates:[]}});});
  await expect(page.locator('[data-tmdb-dialog]')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).tmdbCalls.some((c:any)=>c.cmd==='work_metadata_apply'))).toBe(false);
});

for (const mode of ['library','channel']) test(`metadata confirmation refreshes the preserved ${mode} view`, async ({page})=>{
  await setup(page);
  await page.evaluate(`settingsReturn.mode = '${mode}'`);
  await page.evaluate(()=>{
    const w=window as any;
    w.UI_DATA={scopeWorks:{movie:[{id:'movie:101',kind:'movie',title:'OLD'}]}};
    w.LumoraHomeRefresh=async()=>true;
    w.renderGrid=()=>{document.querySelector('#content')!.textContent='GRID '+w.UI_DATA.scopeWorks.movie[0].title;};
    w.renderChannel=()=>{document.querySelector('#content')!.textContent='CHANNEL '+w.UI_DATA.scopeWorks.movie[0].title;};
  });
  await page.locator('[data-tmdb-work]').click(); await page.locator('[data-tmdb-search]').click();
  await page.locator('[data-tmdb-candidate]').click(); await page.locator('[data-tmdb-confirm]').click();
  await expect(page.locator('[data-tmdb-message]')).toContainText('已保存');
  await expect(page.locator('[data-tmdb-work]')).toHaveCount(0);
  await page.keyboard.press('Escape'); await page.locator('#settingsBack').click();
  await expect(page.locator('#content')).toHaveText((mode==='library'?'GRID':'CHANNEL')+' 星际穿越');
});

for (const mode of ['library','channel']) test(`background batch completion refreshes the visible ${mode} without reopening settings`, async ({page})=>{
  await setup(page);
  await page.locator('#settingsBack').click();
  await page.evaluate((mode)=>{
    const w=window as any;
    w.UI_DATA={scopeWorks:{movie:[{id:'movie:101',kind:'movie',title:'OLD'}]}};
    const invoke=w.LUMORA.invokeSafe;
    w.LUMORA.invokeSafe=async(cmd:string,args:any)=>{
      if(cmd==='channel_list') return {ok:true,data:{channels:[{id:'movie'}]}};
      if(cmd==='work_scope') return {ok:true,data:{works:[{...w.tmdbWork,title:'批量刮削后的真实标题',scrapeState:'matched',tmdbId:157336}]}};
      if(cmd==='channel_data') return {ok:true,data:{data:{id:'movie',sections:[],collections:[]}}};
      return invoke(cmd,args);
    };
    w.LumoraHomeRefresh=async()=>true;
    w.renderGrid=()=>{document.querySelector('#content')!.textContent='GRID '+w.UI_DATA.scopeWorks.movie[0].title;};
    w.renderChannel=()=>{document.querySelector('#content')!.textContent='CHANNEL '+w.UI_DATA.scopeWorks.movie[0].title;};
    w.eval(`state.mode='${mode}';state.view='movie';`);
    window.dispatchEvent(new CustomEvent('media-scan-completed',{detail:{batch:{matched:1,state:'complete'}}}));
  },mode);
  await expect(page.locator('#content')).toHaveText((mode==='library'?'GRID':'CHANNEL')+' 批量刮削后的真实标题');
});

test('external metadata is displayed as text in cards and Hero',async({page})=>{
  await setup(page);
  const proof=await page.evaluate(()=>{
    const w=window as any;
    w.tmdbInjected=false;
    const title='<img src=x onerror="window.tmdbInjected=true">';
    const item={id:'movie:101',kind:'movie',title,original:null,year:2014,overview:title,runtime:100,genres:[],palette:['#111111','#222222','#333333']};
    const card=w.workCard(item);document.body.append(card);
    const hero=w.heroRenderList;
    w.heroRenderList=()=>[item];w.showHero(0);w.heroRenderList=hero;
    const result={card:card.querySelector('h4').textContent,hero:document.querySelector('.hero-title')!.textContent,
      overview:document.querySelector('.hero-overview')!.textContent,imgs:card.querySelector('h4').querySelectorAll('img').length+
      document.querySelector('.hero-overview')!.querySelectorAll('img').length};
    card.remove();return result;
  });
  expect(proof.card).toBe('<img src=x onerror="window.tmdbInjected=true">');
  expect(proof.hero).toBe(proof.card);expect(proof.overview).toBe(proof.card);expect(proof.imgs).toBe(0);
  expect(await page.evaluate(()=>(window as any).tmdbInjected)).toBe(false);
});
