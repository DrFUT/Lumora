import {test,expect,type Page,type Locator} from '@playwright/test';

async function ready(page:Page) {
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await page.evaluate(()=>{
    const g=window as any,base=g.MOCK.scopeWorks('movie')[0];
    g.railFixture=Array.from({length:30},(_,i)=>({...base,id:'movie:'+(8000+i),title:'横向浏览验证 '+i}));
    g.LUMORA={invokeSafe:async(cmd:string,args:any)=>{
      if(cmd==='work_scope'||cmd==='work_recent')return {ok:true,data:{works:g.railFixture}};
      if(cmd==='catalog_browse')return {ok:true,data:{works:g.railFixture}};
      if(cmd==='work_get')return {ok:true,data:{work:{...g.railFixture.find((w:any)=>w.id===args.id),presentationCached:true}}};
      return {ok:false};
    }};
  });
}

async function browse(page:Page,rail:Locator) {
  await rail.scrollIntoViewIfNeeded();
  expect(await rail.evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);
  const minimum=Math.min(40,await rail.evaluate(e=>(e.scrollWidth-e.clientWidth)/2));
  const b=(await rail.boundingBox())!,x=b.x+Math.min(220,b.width/2),y=b.y+Math.min(50,b.height/2);
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-110,y,{steps:8});await page.mouse.up();
  await expect.poll(()=>rail.evaluate(e=>e.scrollLeft)).toBeGreaterThan(minimum);
  await rail.evaluate(e=>{(e as HTMLElement).style.scrollBehavior='auto';e.scrollLeft=0;});
  await rail.hover();await page.mouse.wheel(0,160);
  await expect.poll(()=>rail.evaluate(e=>e.scrollLeft)).toBeGreaterThan(minimum);
  await rail.evaluate(e=>e.scrollLeft=0);await rail.focus();await page.keyboard.press('ArrowRight');
  await expect.poll(()=>rail.evaluate(e=>e.scrollLeft)).toBeGreaterThan(minimum);
  await expect(rail).not.toHaveClass(/is-dragging/);
  await expect(page.locator('[data-detail-panel]')).toHaveCount(0);
}

test('home retained rails and channel rail retain drag, wheel, keys and card clicks',async({page})=>{
  await ready(page);
  for(const key of ['continue','popular','albums','jarvis']) await expect(page.locator(`[data-home-rail="${key}"]`)).toHaveCount(1);
  await expect(page.locator('[data-home-rail="added"], [data-home-rail="played"]')).toHaveCount(0);
  await expect(page.locator('[data-home-rail="popular"] .rail-title')).toHaveText('热门推荐');
  await page.evaluate(async()=>{await (window as any).homeRealRails(document.querySelector('#content'));});
  for(const key of ['popular','continue','albums','jarvis']) {
    const rail=page.locator(`[data-home-rail="${key}"] .rail-viewport`);
    if(key==='popular'||key==='jarvis') {
      await expect(rail.locator('.card')).toHaveCount(20);
      await browse(page,rail);
    }
  }
  await page.locator('[data-home-rail="popular"] .card').nth(2).click();
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','movie:8002');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    const g=window as any,items=g.railFixture;
    const c={id:'@scope:movie',name:'验证栏目',type:'list',source:'rule',layout:'rail',section:null,items};
    g.UI_DATA.channelData.movie={id:'movie',name:'电影',theme:'neutral',heroItems:items.slice(0,1),sections:[{section:null,collections:[c]}],collections:[c]};
  });
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.mouse.move(500,300);await page.mouse.move(500,60);
  await page.locator('#navLinks [data-view="movie"]').click();
  const rail=page.locator('.chan-rails .rail-viewport');
  await browse(page,rail);
  await rail.locator('.card').nth(2).click();
  await expect(page.locator('[data-detail-for]')).toHaveAttribute('data-detail-for','movie:8002');
});

test('narrow library batch actions scroll and ordinary button clicks remain usable',async({page})=>{
  // With fewer actions the bar fits at 280px; use a smaller viewport to exercise overflow.
  await page.setViewportSize({width:160,height:844});await ready(page);
  await page.evaluate(()=>(window as any).openLibrary('movie',null));
  await page.locator('#libSelectBtn').click();
  const rail=page.locator('#libBatch');await expect(rail).toBeVisible();
  await expect(rail.locator('[data-batch="fav"], [data-batch="unfav"]')).toHaveCount(0);
  await browse(page,rail);
  await rail.locator('[data-batch="all"]').click();
  await expect(rail.locator('.lib-batch-count b')).not.toHaveText('0');
  await rail.locator('[data-batch="clear"]').click();
  await expect(rail.locator('.lib-batch-count b')).toHaveText('0');
});
