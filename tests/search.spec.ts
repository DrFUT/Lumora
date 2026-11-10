import { test, expect } from '@playwright/test';

test('command palette searches runtime library works', async ({ page }) => {
  await page.route(/https:\/\/(picsum\.photos|fastly\.picsum\.photos|images\.unsplash\.com)\//,r=>r.abort());
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof (window as any).paletteItems==='function');
  await page.evaluate(() => {
    const data = (window as any).UI_DATA;
    data.scopeWorks = {
      ...(data.scopeWorks || {}),
      movie: [{ id: 'movie:9001', title: '熊出没之测试片', original: 'Boonie Bears Test', year: 2024, kind: 'movie', overview: '真实片库条目' }],
    };
  });

  const result = await page.evaluate(() => (window as any).paletteItems('熊出没'));
  expect(result).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'work', id: 'movie:9001', label: '熊出没之测试片' }),
  ]));
});

test('desktop search queries the database and ignores late responses and old snapshots', async ({page})=>{
  await page.route(/https:\/\/(picsum\.photos|fastly\.picsum\.photos|images\.unsplash\.com)\//,r=>r.abort());
  await page.goto('/index.html');
  await page.waitForFunction(()=>typeof (window as any).openPalette==='function');
  await page.evaluate(()=>{
    const g=window as any;
    g.searchCalls=[];
    g.LUMORA={invokeSafe:async(cmd:string,args:any)=>{
      if(cmd!=='personal_library')return {ok:false};
      const r=args.request;
      if(r.action==='list')return {ok:true,data:{albums:[]}};
      g.searchCalls.push(r.query);
      if(r.query==='慢查询')return new Promise(resolve=>g.finishSlow=()=>resolve({ok:true,data:{works:[{id:'movie:90',title:'慢查询',kind:'movie'}]}}));
      if(r.query==='失败')return {ok:false,error:{code:'internal'}};
      return {ok:true,data:{works:r.query.includes('熊')?[{id:'movie:9001',title:'熊出没 <img src=x onerror=alert(1)>',kind:'anime',year:2024}]:[],hasMore:false}};
    }};
    g.openPalette();
  });
  await page.locator('#paletteInput').fill('慢查询');
  await expect.poll(()=>page.evaluate(()=>!!(window as any).finishSlow)).toBe(true);
  await page.locator('#paletteInput').fill('熊出没');
  await expect(page.locator('#paletteList')).toContainText('熊出没 <img');
  await expect(page.locator('#paletteList img')).toHaveCount(0);
  await page.evaluate(()=>(window as any).finishSlow());
  await expect(page.locator('#paletteList')).not.toContainText('慢查询');
  await page.locator('#paletteInput').fill('失败');
  await expect(page.locator('#paletteList')).toContainText('暂时无法搜索片库');
  await page.locator('#paletteInput').fill('不存在');
  await expect(page.locator('#paletteList')).toContainText('没有匹配的结果');
  await page.keyboard.press('Escape');
  await expect(page.locator('#paletteMask')).toBeHidden();
});
