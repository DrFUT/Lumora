import {wakeDesktopNavigation} from './fixtures/desktop-interaction';
import {test,expect,type Page} from '@playwright/test';

async function ready(page:Page){
  await page.route(/https:\/\/(images\.unsplash\.com|picsum\.photos|fastly\.picsum\.photos)\//,r=>r.abort());
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await page.evaluate(()=>{
    const g=window as any;
    g.personalTestWorks=[{id:'movie:801',kind:'movie',title:'周末电影',year:2026,presentationCached:true},{id:'series:802',kind:'series',title:'冬日故事',year:2025,presentationCached:true}];
    g.personalTestAlbums=[];g.personalTestCalls=[];
    g.LUMORA={invokeSafe:async(cmd:string,args:any)=>{
      g.personalTestCalls.push({cmd,args});
      if(cmd==='work_get')return {ok:true,data:{work:g.personalTestWorks.find((w:any)=>w.id===args.id)}};
      if(cmd!=='personal_library')return {ok:true,data:[]};
      const r=args.request;let album=g.personalTestAlbums.find((a:any)=>a.id===r.id);
      if(r.action==='history')return {ok:true,data:{entries:Array.from({length:r.offset?1:40},(_,i)=>({id:r.offset+i,startedAt:1791990042-i,work:g.personalTestWorks[0],position:1200,completed:false})),hasMore:!r.offset}};
      if(r.action==='list')return {ok:true,data:{albums:g.personalTestAlbums}};
      if(r.action==='candidates')return {ok:true,data:{works:g.personalTestWorks.filter((w:any)=>w.title.includes(r.query)),hasMore:false}};
      if(r.action==='create'){album={id:'album:1',title:r.title,count:0,works:g.personalTestWorks.filter((w:any)=>r.workIds?.includes(w.id))};g.personalTestAlbums.push(album);}
      if(r.action==='rename')album.title=r.title;
      if(r.action==='add')album.works=[...new Map([...album.works,...g.personalTestWorks.filter((w:any)=>r.workIds.includes(w.id))].map((w:any)=>[w.id,w])).values()];
      if(r.action==='remove')album.works=album.works.filter((w:any)=>!r.workIds.includes(w.id));
      if(r.action==='delete'){g.personalTestAlbums=[];return {ok:true,data:{deleted:true}};}
      album.count=album.works.length;return {ok:true,data:{album}};
    }};
  });
}
async function menu(page:Page,action:string){await wakeDesktopNavigation(page);await page.locator('#avatarBtn').click();await page.locator(`[data-user-action="${action}"]`).click();}

test('history is a paginated secondary page and opens the selected work',async({page})=>{
  await ready(page);await menu(page,'history');
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('.history-item')).toHaveCount(40);
  await expect(page.locator('.history-item').first()).toContainText('看到 20 分钟');
  await expect(page.locator('.history-list h2').first()).toContainText('2026年');
  await page.locator('[data-history-more]').click();
  await expect(page.locator('.history-item')).toHaveCount(41);
  await expect(page.locator('[data-history-more]')).toBeHidden();
  await page.locator('.history-item').first().click();
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','movie:801');
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await expect(page.locator('#personalPage')).toBeHidden();await expect(page.locator('#main')).toBeVisible();
});

test('albums support create, search, add, rename, remove and confirmed delete',async({page})=>{
  await ready(page);await menu(page,'albums');
  await expect(page.locator('#personalPage')).toContainText('你的故事，自成一辑');
  await page.locator('[data-album-new]').click();
  await page.getByRole('textbox',{name:'专辑名称'}).fill('周末影院');
  await page.getByRole('button',{name:'创建专辑',exact:true}).click();
  await expect(page.locator('#personalPage h1')).toHaveText('周末影院');
  await page.locator('[data-album-add]').click();
  await page.getByRole('searchbox',{name:'搜索影片'}).fill('周末');
  await expect(page.locator('.work-picker-item')).toHaveCount(1);
  await page.locator('.work-picker-item input').check();
  await page.getByRole('button',{name:'添加所选作品（1）'}).click();
  await expect(page.locator('.personal-work')).toHaveCount(1);
  await page.locator('[data-album-rename]').click();
  await page.getByRole('textbox',{name:'专辑名称'}).fill('雨夜影院');await page.getByRole('button',{name:'保存',exact:true}).click();
  await expect(page.locator('#personalPage h1')).toHaveText('雨夜影院');
  await page.getByRole('button',{name:'移出专辑：周末电影'}).click();
  await expect(page.locator('.personal-work')).toHaveCount(0);
  await page.locator('[data-album-delete]').click();await page.getByRole('button',{name:'取消',exact:true}).click();
  await expect(page.locator('#personalPage h1')).toHaveText('雨夜影院');
  await page.locator('[data-album-delete]').click();await page.getByRole('dialog').getByRole('button',{name:'删除专辑',exact:true}).click();
  await expect(page.locator('#personalPage h1')).toHaveText('我的专辑');
  await expect(page.locator('.album-tile')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).personalTestCalls.some((c:any)=>c.cmd==='play_launch'))).toBe(false);
});

test('cinema settings persist after reload and switch semantics match the applied effects',async({page})=>{
  await ready(page);await menu(page,'settings');
  await page.locator('[data-layout="golden"]').click();await page.locator('#ambSeg [data-amb="0"]').click();
  for(const key of ['kenBurns','depth','autoRotate','idleFade'])await page.locator(`[data-toggle="${key}"]`).click();
  await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await menu(page,'settings');
  for(const key of ['kenBurns','depth','autoRotate','idleFade'])await expect(page.locator(`[data-toggle="${key}"]`)).toHaveAttribute('aria-checked','false');
  await expect(page.locator('[data-layout="golden"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#ambSeg [data-amb="0"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('body')).toHaveClass(/no-motion/);await expect(page.locator('body')).toHaveClass(/no-depth/);
  await page.locator('#settingsBack').click();
  expect(await page.evaluate('rotateTimer')).toBeNull();
});

test('unavailable personal IPC shows retry feedback and never fabricates albums',async({page})=>{
  await ready(page);await page.evaluate(()=>{(window as any).LUMORA={invokeSafe:async()=>({ok:false,error:{code:'internal'}})};});
  await menu(page,'albums');await expect(page.locator('#personalPage')).toContainText('暂时无法打开');
  await expect(page.locator('[data-personal-retry]')).toBeVisible();await expect(page.locator('.album-tile')).toHaveCount(0);
});
