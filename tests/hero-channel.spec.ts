import {wakeDesktopNavigation} from './fixtures/desktop-interaction';
import {test,expect,type Page} from '@playwright/test';
async function ready(page:Page) {
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#navLinks a').first()).toBeVisible({timeout:30000});
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.evaluate(()=>{
    const w=window as any;
    w.heroTestWorks=w.MOCK.scopeWorks('movie').slice(0,2);
    w.LUMORA={invokeSafe:async(cmd:string,args:any)=>cmd==='work_get'?{ok:true,data:{work:w.heroTestWorks.find((v:any)=>v.id===args.id)}}:{ok:true,data:{}}};
  });
}
test('legacy single Hero adds a second real work, changes slides and persists after reload',async({page})=>{
  await ready(page);
  const titles=await page.evaluate(async()=>{
    const w=window as any; const [a,b]=w.heroTestWorks;
    localStorage.setItem('lumora.hero',JSON.stringify({mode:'custom',workId:a.id}));
    await w.heroApplyCustom();w.openDetail(b.id);
    return [a.title,b.title];
  });
  await expect(page.locator('#heroDots button')).toHaveCount(1);
  await page.locator('.detail-options > summary').click();
  await page.locator('[data-hero-set]').click();
  await expect(page.locator('#heroDots button')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.locator('#heroDots button').nth(1).click();
  await expect(page.locator('#heroContent')).toContainText(titles[1]);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumora.hero')!).workIds.length)).toBe(2);
  await ready(page);
  await page.evaluate(async()=>{await (window as any).heroApplyCustom();});
  await expect(page.locator('#heroDots button')).toHaveCount(2);
  await page.evaluate(()=>{const w=window as any;w.openDetail(w.heroTestWorks[0].id);});
  await page.locator('.detail-options > summary').click();
  await page.locator('[data-hero-remove]').click();
  await expect(page.locator('#heroDots button')).toHaveCount(1);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumora.hero')!).workIds.length)).toBe(1);
});
test('real unconfigured movie channel renders scoped rail and view-all opens complete scope',async({page})=>{
  await ready(page);
  const expected=await page.evaluate(()=>{
    const w=window as any, items=w.heroTestWorks;
    const c={id:'@scope:movie',name:'最近入库',subtitle:'媒体库中的真实影片',type:'list',source:'rule',layout:'rail',section:null,items};
    w.UI_DATA.channelData.movie={id:'movie',name:'电影',theme:'neutral',moreLabel:'查看全部电影',heroItems:items,sections:[{section:null,collections:[c]}],collections:[c]};
    return items[0].title;
  });
  await wakeDesktopNavigation(page);await page.locator('#navLinks [data-view="movie"]').click();
  await expect(page.locator('#chanTitle')).toHaveText(expected);
  await expect(page.locator('.chan-rails')).toContainText('最近入库');
  await expect(page.locator('.chan-rails .card')).toHaveCount(2);
  await page.locator('.chan-rails .rail-foot-more').click();
  expect(await page.evaluate('state.libraryCollection')).toBe(null);
});
test('truly empty channel gives guidance without empty playback actions',async({page})=>{
  await ready(page);
  await page.evaluate(()=>{
    const w=window as any;w.UI_DATA.channelData.movie={id:'movie',name:'电影',theme:'neutral',moreLabel:'查看全部电影',heroItems:[],sections:[],collections:[]};
  });
  await wakeDesktopNavigation(page);await page.locator('#navLinks [data-view="movie"]').click();
  await expect(page.locator('.chan-hero')).toBeHidden();
  await expect(page.locator('.channel-empty')).toContainText('这一间影厅，静候开场');
  await expect(page.locator('.channel-empty')).toContainText('还没有可展示的电影');
  await expect(page.locator('[data-chan-play]')).toBeHidden();
  await page.locator('[data-empty-import]').click();
  await expect(page.locator('#settingsLibrary')).toBeVisible();
  await page.locator('#settingsBack').click();
  await page.locator('[data-empty-home]').click();
  await expect(page.locator('#heroUi')).toBeVisible();
});
