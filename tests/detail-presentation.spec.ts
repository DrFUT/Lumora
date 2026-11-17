import {test,expect,type Page} from './fixtures/desktop-diagnostics';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const img='https://image.tmdb.org/t/p/';
const svg=(body:string,w=1600,h=900)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
async function setup(page:Page,target='/index.html') {
  await page.route(/https:\/\/(images\.unsplash\.com|picsum\.photos|fastly\.picsum\.photos)\//,route=>route.abort());
  await page.route('https://image.tmdb.org/**',route=>{
    const logo=route.request().url().includes('logo');
    const body=logo?svg('<text x="10" y="110" fill="#ece2bc" font-family="serif" font-style="italic" font-weight="bold" font-size="104">星际之旅</text><text x="16" y="160" fill="#b2a477" font-family="serif" font-size="21" letter-spacing="17">THE VOYAGE</text>',640,180):svg('<defs><radialGradient id="g"><stop stop-color="#677777"/><stop offset="1" stop-color="#0c1421"/></radialGradient></defs><rect width="1600" height="900" fill="url(#g)"/><circle cx="1140" cy="315" r="300" fill="#c4bda1"/><path d="M0 680 L230 570 430 660 720 490 980 710 1400 510 1600 630 V900 H0" fill="#121820"/><path d="M0 780 L430 720 800 840 1350 700 1600 790 V900 H0" fill="#080e17"/>');
    return route.fulfill({status:200,contentType:'image/svg+xml',body});
  });
  await page.goto(target,{waitUntil:'domcontentloaded'});
  await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await page.evaluate(({img})=>{
    const g=window as any;g.detailCalls=[];
    g.testWork={id:'series:901',kind:'series',title:'星际之旅',original:'The Voyage',year:2025,rating:8.6,quality:'4K',tmdbId:901,scrapeState:'confirmed',presentationCached:true,
      overview:'一封来自遥远星系的讯息，让一群平凡的人踏上了穿越星海的旅程。他们寻找失落的文明，也在漫长的航行中重新理解家园的意义。',genres:['科幻','冒险'],
      artwork:{backdrop:img+'w1280/bg.jpg',poster:img+'w500/poster.jpg',logo:img+'original/logo.png'},
      cast:['林远','陈星','李舟','周宁','王岚'].map((name,i)=>({tmdbId:1000+i,name,character:'角色 '+(i+1),profile:img+'w185/person'+i+'.jpg'})),
      stills:[img+'original/still1.jpg',img+'original/still2.jpg'],
      related:[{id:'movie:902',tmdbId:902,title:'星际之旅：启程',year:'2021',poster:img+'w500/poster.jpg'},{tmdbId:903,title:'星际之旅：归航',year:'2027',poster:img+'w500/poster.jpg'}],
      seasons:[{number:1,name:'第一季'},{number:2,name:'第二季'}],
      episodes:[...Array.from({length:28},(_,i)=>({id:100+i,seasonNumber:1,episodeNumber:i+1,title:'航行日志 '+(i+1),overview:'在未知星海中，一次新的探索即将开始。',runtime:45,still:img+'w780/episode.jpg',available:true})),{id:201,seasonNumber:2,episodeNumber:3,title:'新的信号',available:true},{seasonNumber:2,episodeNumber:4,title:'未入库',available:false}]};
    // Contract introduced by 28e17ea: Rust owns history; retry uses an immutable event.
    g.historyFixture={saved:false,retryFails:false,event:Object.freeze({schemaVersion:1,event_id:'3b826099-1ffc-4813-a06f-522d35a4a2f2',session_id:'459d0f72-37f9-442a-a971-c9fc4e19f3b1',work_id:901,work_kind:'series',media_file_id:1201,episode_id:201,played_at:1794873600,time_source:'player_launch'})};
    g.LUMORA={invokeSafe:async(cmd:string,args:any)=>{g.detailCalls.push({cmd,args:structuredClone(args)});
      if(cmd==='play_launch') {
        if(args.workId!=='series:901'||args.episodeId!==201)return {ok:false,error:{code:'not_found'}};
        const f=g.historyFixture;return {ok:true,data:{ok:true,historySaved:f.saved,historyEvent:f.receiptOverride==='missing'?undefined:f.receiptOverride==='malformed'?{episode_id:201}:structuredClone(f.event)}};
      }
      if(cmd==='playback_update') {
        const f=g.historyFixture;
        if(JSON.stringify(args)!==JSON.stringify({event:f.event}))throw new Error('history retry must preserve exact event');
        return f.retryFails?{ok:false,error:{code:'internal'}}:{ok:true,data:{ok:true,sessionId:f.event.session_id}};
      }
      if(cmd==='work_get') return {ok:true,data:{work:args.id==='movie:902'?{...g.testWork,id:'movie:902',title:'星际之旅：启程',kind:'movie',episodes:[],seasons:[]}:g.testWork}};
      if(cmd==='catalog_browse'&&args.request.action==='person')return {ok:true,data:{person:{id:args.request.tmdbId,name:'林远',birthday:'1990-01-02',placeOfBirth:'上海',department:'Acting',profile:img+'w185/person0.jpg',biography:'林远是一位来自上海的演员。',works:[{...g.testWork,id:'tmdb:movie:905',external:true,kind:'movie',title:'星际之外',tmdbId:905,artwork:{poster:img+'w500/poster.jpg'},year:2024}]}}};
      if(cmd==='catalog_browse'&&args.request.action==='work')return {ok:true,data:{work:{...g.testWork,id:`tmdb:${args.request.kind}:${args.request.tmdbId}`,external:true,tmdbId:args.request.tmdbId,kind:'movie',title:'星际之旅：归航',cast:[],related:[],stills:[],seasons:[],episodes:[],presentationCached:true}}};
      if(cmd==='work_presentation_refresh') {if(g.delayRefresh) return new Promise(resolve=>g.resolveRefresh=resolve);return {ok:false};}
      return {ok:true,data:{}};
    }};
    g.openDetail('series:901');
  },{img});
  await expect(page.locator('.detail-title')).toBeVisible();
}
test('official logos, sharp backdrop, full episode rail, seasons and exact playback selection',async({page})=>{
  await setup(page);
  await expect(page.locator('.detail-title')).toHaveClass(/has-logo/);
  await expect(page.locator('[data-detail-bg] img')).toHaveAttribute('src',/\/original\/bg.jpg$/);
  expect(await page.evaluate(()=>{const a=(window as any).Artwork,w={...(window as any).testWork,palette:['#17171c','#3a3a44','#6a6a78']};return [a.url(w,'backdrop','heroNear'),a.url(w,'backdrop','heroFar')];})).toEqual([img+'original/bg.jpg',img+'w780/bg.jpg']);
  await expect(page.locator('.detail-episode')).toHaveCount(28);
  await page.locator('[data-detail-season]').selectOption('2');
  await expect(page.locator('.detail-episode')).toHaveCount(2);
  await expect(page.locator('.detail-episode').last()).toBeDisabled();
  await page.locator('.detail-episode').first().click();
  await expect.poll(()=>page.evaluate(()=>(window as any).detailCalls.filter((c:any)=>c.cmd==='playback_update').length)).toBe(1);
  const calls=await page.evaluate(()=>(window as any).detailCalls);
  expect(calls.find((c:any)=>c.cmd==='play_launch').args).toEqual({workId:'series:901',episodeId:201});
  expect(calls.find((c:any)=>c.cmd==='playback_update').args.event.episode_id).toBe(201);
  expect(calls.find((c:any)=>c.cmd==='playback_update').args).toEqual({event:await page.evaluate(()=>(window as any).historyFixture.event)});
});
test('successful native history receipt never submits a duplicate frontend history write',async({page})=>{
  await setup(page);
  await page.evaluate(()=>(window as any).historyFixture.saved=true);
  await page.locator('[data-detail-season]').selectOption('2');
  await page.locator('.detail-episode').first().click();
  await expect.poll(()=>page.evaluate(()=>eval('playBusy'))).toBe(false);
  const calls=await page.evaluate(()=>(window as any).detailCalls);
  expect(calls.filter((c:any)=>c.cmd==='play_launch').map((c:any)=>c.args)).toEqual([{workId:'series:901',episodeId:201}]);
  expect(calls.filter((c:any)=>c.cmd==='playback_update')).toHaveLength(0);
  await expect(page.locator('#toast')).not.toContainText('保存失败');
});

test('failed history retry reports failure without relaunching or losing exact episode identity',async({page})=>{
  await setup(page);await page.evaluate(()=>(window as any).historyFixture.retryFails=true);
  await page.locator('[data-detail-season]').selectOption('2');await page.locator('.detail-episode').first().click();
  await expect(page.locator('#toast')).toContainText('最近播放记录保存失败');
  const calls=await page.evaluate(()=>(window as any).detailCalls);
  expect(calls.filter((c:any)=>c.cmd==='play_launch').map((c:any)=>c.args)).toEqual([{workId:'series:901',episodeId:201}]);
  expect(calls.filter((c:any)=>c.cmd==='playback_update')).toHaveLength(1);
  expect(calls.find((c:any)=>c.cmd==='playback_update').args).toEqual({event:await page.evaluate(()=>(window as any).historyFixture.event)});
});

test('cast, external collection navigation and Escape returns through detail history',async({page})=>{
  await setup(page);
  await expect(page.locator('.detail-person')).toHaveCount(5);
  await expect(page.locator('[data-person]')).toHaveCount(5);
  await page.locator('[data-still]').first().click();
  await expect(page.locator('[data-still-viewer] img')).toHaveAttribute('src',/original/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-still-viewer]')).toHaveCount(0);
  await expect(page.locator('[data-detail-panel]')).toHaveCount(1);
  await expect(page.locator('.detail-related').last()).toBeEnabled();
  await page.locator('.detail-related').first().click();
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','movie:902');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','series:901');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-detail-panel]')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/detail-open/);
});

test('actor profile and outside-library works open, remain browse-only and return one level at a time',async({page})=>{
  await setup(page);
  await page.locator('[data-person="1000"]').click();
  await expect(page.locator('[data-person-page] h1')).toHaveText('林远');
  await expect(page.locator('[data-person-page]')).toContainText('来自上海的演员');
  const work=page.locator('[data-person-page] [data-detail]').first();
  await work.click();
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','tmdb:movie:905');
  await expect(page.locator('.external-note')).toContainText('仅供浏览');
  await expect(page.locator('[data-play], [data-add-album]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-person-page] h1')).toHaveText('林远');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','series:901');
});
test('still viewer supports arrow buttons and left/right keys; Escape returns to the work detail',async({page})=>{
  await setup(page);
  const still=page.locator('[data-still]').first();
  await still.click();
  const image=page.locator('[data-still-image]');
  await expect(image).toHaveAttribute('src',/still1\.jpg$/);
  await expect(page.locator('[data-still-count]')).toHaveText('1 / 2');
  await page.getByRole('button',{name:'下一张剧照'}).click();
  await expect(image).toHaveAttribute('src',/still2\.jpg$/);
  await expect(page.locator('[data-still-count]')).toHaveText('2 / 2');
  await page.keyboard.press('ArrowLeft');
  await expect(image).toHaveAttribute('src',/still1\.jpg$/);
  await page.keyboard.press('ArrowRight');
  await expect(image).toHaveAttribute('src',/still2\.jpg$/);
  await page.getByRole('button',{name:'上一张剧照'}).click();
  await expect(image).toHaveAttribute('src',/still1\.jpg$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-still-viewer]')).toHaveCount(0);
  await expect(page.locator('[data-detail-panel]')).toHaveCount(1);
  await expect(still).toBeFocused();
});
test('missing logo falls back to title and stale enrichment cannot replace another work',async({page})=>{
  await setup(page);
  await page.evaluate(()=>{const g=window as any;g.closeDetail();g.testWork.artwork.logo='https://evil.example/logo.png';g.testWork.presentationCached=false;g.delayRefresh=true;g.openDetail('series:901');});
  await expect(page.locator('.detail-title > span')).toBeVisible();
  await expect(page.locator('.detail-title img')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).resolveRefresh))).toBe(true);
  await page.evaluate(()=>{const g=window as any;g.staleRefresh=g.resolveRefresh;g.testWork.presentationCached=true;g.openDetail('movie:902');});
  await expect(page.locator('.detail-title')).toContainText('星际之旅：启程');
  await page.evaluate(()=>{const g=window as any;g.staleRefresh({ok:true,data:{status:'ready',work:{...g.testWork,title:'过期返回'}}});});
  await expect(page.locator('.detail-title')).toContainText('星际之旅：启程');
});

test('failed official logo keeps the readable title and cached details work offline',async({page})=>{
  await setup(page);
  await page.route('https://image.tmdb.org/**/broken-logo.png',route=>route.abort());
  await page.evaluate(()=>{const g=window as any;g.closeDetail();g.testWork.artwork.logo='https://image.tmdb.org/t/p/original/broken-logo.png';g.openDetail('series:901');});
  await expect(page.locator('.detail-title > span')).toBeVisible();
  await expect(page.locator('.detail-title')).not.toHaveClass(/has-logo/);
  await page.context().setOffline(true);
  await page.evaluate(()=>{const g=window as any;g.closeDetail();g.openDetail('series:901');});
  await expect(page.locator('.detail-person')).toHaveCount(5);
  await expect(page.locator('.detail-episode')).toHaveCount(28);
  expect(await page.evaluate(()=>(window as any).detailCalls.some((c:any)=>c.cmd==='work_presentation_refresh'))).toBe(false);
});
test('desktop and narrow layout remain scrollable without horizontal page overflow',async({page},testInfo)=>{
  await page.setViewportSize({width:1600,height:1000});
  await setup(page);
  await expect(page.locator('[data-fav], [data-detail-album]')).toHaveCount(0);
  const actions=page.locator('.detail-actions');
  await expect(actions.locator('button')).toHaveCount(2);
  await expect(actions.getByRole('button',{name:'加入专辑',exact:true})).toBeVisible();
  const checkPlacement=async()=>{
    const meta=(await page.locator('.detail-meta').boundingBox())!;
    const row=(await actions.boundingBox())!;
    const overview=(await page.locator('.detail-overview').boundingBox())!;
    const play=(await actions.locator('[data-play]').boundingBox())!;
    const album=(await actions.locator('[data-add-album]').boundingBox())!;
    expect(row.y).toBeGreaterThanOrEqual(meta.y+meta.height);
    expect(row.y+row.height).toBeLessThanOrEqual(overview.y);
    expect(Math.abs(play.y+play.height/2-album.y-album.height/2)).toBeLessThan(2);
    expect(album.x).toBeGreaterThan(play.x+play.width);
  };
  await checkPlacement();
  await actions.getByRole('button',{name:'加入专辑',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'加入专辑'})).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>(window as any).detailCalls.some((c:any)=>c.cmd==='play_launch'))).toBe(false);
  await page.screenshot({path:testInfo.outputPath('detail-desktop-fixture.png')});
  await page.locator('.detail-scroll').evaluate(el=>el.scrollTop=650);
  await page.screenshot({path:testInfo.outputPath('detail-sections-fixture.png')});
  await page.setViewportSize({width:480,height:860});
  await page.locator('.detail-scroll').evaluate(el=>el.scrollTop=0);
  expect(await page.locator('.detail-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await expect(page.locator('.detail-actions [data-play]')).toBeVisible();
  await checkPlacement();
  await page.screenshot({path:testInfo.outputPath('detail-narrow-fixture.png')});
});

test('static file URL can render and select cached episodes without a server',async({page})=>{
  await setup(page,pathToFileURL(resolve('prototype/index.html')).href);
  await expect(page.locator('.detail-title')).toHaveClass(/has-logo/);
  await page.locator('[data-detail-season]').selectOption('2');
  await expect(page.locator('.detail-episode')).toHaveCount(2);
  await expect(page.locator('.detail-episode').first()).toHaveAttribute('data-episode-id','201');
});

async function overflowingDetails(page:Page) {
  await setup(page);
  await page.evaluate(()=>{
    const g=window as any,w=g.testWork;
    w.cast=Array.from({length:30},(_,i)=>({...w.cast[i%5],name:'演员 '+i}));
    w.stills=Array.from({length:15},(_,i)=>`https://image.tmdb.org/t/p/original/still${i}.jpg`);
    w.related=Array.from({length:15},()=>({...w.related[0]}));
    g.closeDetail();g.openDetail(w.id);
  });
  await expect(page.locator('.detail-person')).toHaveCount(30);
}

for(const selector of ['.detail-cast','.detail-stills','.detail-related-row','.detail-episodes']) {
  test(`${selector}: mouse drag, outside release, wheel, keyboard and hidden scrollbar`,async({page})=>{
    await overflowingDetails(page);
    const rail=page.locator(selector);
    await rail.scrollIntoViewIfNeeded();
    const box=(await rail.boundingBox())!;
    const x=box.x+Math.min(220,box.width/2),y=box.y+40;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x-120,y,{steps:8});
    await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(60);
    await page.mouse.move(x-130,box.y-30);await page.mouse.up();
    await expect(rail).not.toHaveClass(/is-dragging/);
    await expect(page.locator('[data-still-viewer]')).toHaveCount(0);
    await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','series:901');
    expect(await page.evaluate(()=>(window as any).detailCalls.some((c:any)=>c.cmd==='play_launch'))).toBe(false);
    await rail.evaluate(el=>el.scrollLeft=0);
    await page.mouse.move(x,y);await page.mouse.wheel(0,350);
    await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
    await rail.evaluate(el=>el.scrollLeft=0);
    await rail.focus();await page.keyboard.press('ArrowRight');
    await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(100);
    expect(await rail.evaluate(el=>getComputedStyle(el).scrollbarWidth)).toBe('none');
    expect(await rail.evaluate(el=>getComputedStyle(el).touchAction)).toBe('auto');
  });
}

test('small movement remains a click, dragging does not open, next click works',async({page})=>{
  await overflowingDetails(page);
  const still=page.locator('[data-still]').first();
  await still.scrollIntoViewIfNeeded();
  const b=(await still.boundingBox())!,x=b.x+70,y=b.y+60;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-4,y);await page.mouse.up();
  await expect(page.locator('[data-still-viewer]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-100,y,{steps:10});await page.mouse.up();
  await expect(page.locator('[data-still-viewer]')).toHaveCount(0);
  await page.locator('[data-still]').nth(1).click();
  await expect(page.locator('[data-still-viewer]')).toHaveCount(1);
});

test('native horizontal wheel passes through; boundaries release vertical page scrolling',async({page})=>{
  await overflowingDetails(page);
  const rail=page.locator('.detail-cast');
  await rail.scrollIntoViewIfNeeded();
  const consumed=await rail.evaluate(el=>{
    const send=(opts:WheelEventInit)=>!el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,...opts}));
    el.scrollLeft=0;
    return {horizontal:send({deltaX:40,deltaY:20}),zoom:send({deltaY:100,ctrlKey:true})};
  });
  expect(consumed).toEqual({horizontal:false,zoom:false});
  await rail.evaluate(el=>{(el as HTMLElement).style.scrollBehavior='auto';el.scrollLeft=el.scrollWidth;});
  await page.waitForTimeout(200);
  const before=await page.locator('.detail-scroll').evaluate(el=>el.scrollTop);
  await rail.hover();await page.mouse.wheel(0,220);
  await expect.poll(()=>page.locator('.detail-scroll').evaluate(el=>el.scrollTop)).toBeGreaterThan(before+30);
  await rail.evaluate(el=>el.scrollLeft=0);
  await rail.hover();await page.mouse.wheel(300,0);
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
});

test('buttons keep arrow keys and keyboard clicks are not swallowed after a drag',async({page})=>{
  await overflowingDetails(page);
  const rail=page.locator('.detail-stills');
  await rail.scrollIntoViewIfNeeded();
  const box=(await rail.boundingBox())!;
  await page.mouse.move(box.x+200,box.y+50);await page.mouse.down();
  await page.mouse.move(box.x+100,box.y+50,{steps:5});await page.mouse.up();
  await expect(page.locator('[data-still-viewer]')).toHaveCount(0);
  await page.locator('[data-still]').first().focus();
  expect(await page.locator('[data-still]').first().evaluate(el=>!el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})))).toBe(false);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-still-viewer]')).toHaveCount(1);
});

// Adversarial control: corrupt a received DTO in-place; canonical receipt must survive.
test('history fixture rejects an in-place mutation of the returned receipt',async({page})=>{
 await setup(page);
 const actual=await page.evaluate(async()=>{
  const g=window as any,launch=await g.LUMORA.invokeSafe('play_launch',{workId:'series:901',episodeId:201});
  const event=launch.data.historyEvent;event.played_at++;
  let rejected=false;try{await g.LUMORA.invokeSafe('playback_update',{event});}catch{rejected=true;}
  return {sameReference:event===g.historyFixture.event,canonicalPlayedAt:g.historyFixture.event.played_at,rejected};
 });
 expect(actual).toEqual({sameReference:false,canonicalPlayedAt:1794873600,rejected:true});
});

for(const receiptOverride of ['missing','malformed'])test(receiptOverride+' history receipt reports failed persistence and never relaunches',async({page})=>{
 await setup(page);await page.evaluate(value=>(window as any).historyFixture.receiptOverride=value,receiptOverride);
 await page.locator('[data-detail-season]').selectOption('2');await page.locator('.detail-episode').first().click();
 await expect(page.locator('#toast')).toContainText('最近播放记录保存失败');
 const calls=await page.evaluate(()=>(window as any).detailCalls);
 expect(calls.filter((c:any)=>c.cmd==='play_launch').map((c:any)=>c.args)).toEqual([{workId:'series:901',episodeId:201}]);
 expect(calls.filter((c:any)=>c.cmd==='playback_update')).toHaveLength(receiptOverride==='missing'?0:1);
});
