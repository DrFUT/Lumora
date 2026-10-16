import {test,expect} from '@playwright/test';

test('hero plus means album; favorites are absent from menu, filters and batch actions',async({page})=>{
  await page.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await page.evaluate(`
    stopRotate();
    heroSave({mode:'custom',workIds:['movie:8801']});
    heroCustomWorks=[{...MOCK.scopeWorks('movie')[0],id:'movie:8801',__heroPreset:false,tmdbId:null}];
    showHero(0);
  `);
  const plus=page.locator('#heroContent').getByRole('button',{name:'加入专辑',exact:true});
  await expect(plus).toBeEnabled();
  await expect(plus).toHaveAttribute('data-add-album','movie:8801');
  await page.evaluate(()=>{(window as any).LUMORA={invokeSafe:async()=>({ok:true,data:{albums:[]}})};});
  await plus.click();
  await expect(page.getByRole('dialog',{name:'加入专辑'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-fav], [data-user-action="favorites"]')).toHaveCount(0);
  await page.evaluate(`openLibrary('movie',null)`);
  await expect(page.locator('[data-group="status"]')).not.toContainText('收藏');
  await page.locator('#libSelectBtn').click();
  const batch=page.locator('#libBatch');
  await expect(batch).not.toContainText('收藏');
  await expect(batch.getByRole('button',{name:'加入专辑',exact:true})).toBeVisible();
  await page.evaluate(`
    heroSave({mode:'default'}); setView('home'); stopRotate(); showHero(0);
  `);
  const preset=page.locator('#heroContent').getByRole('button',{name:'加入专辑',exact:true});
  await expect(preset).toBeDisabled();
  await expect(preset).not.toHaveAttribute('data-add-album',/.+/);
});
