import {test,expect} from '@playwright/test';

test('transparent chrome dispatches native operations and keeps accessible keyboard controls',async({page})=>{
  await page.goto('/index.html');
  await expect(page.locator('body')).not.toHaveClass(/booting/,{timeout:30000});
  await page.evaluate(()=>{
    const g=window as any;g.windowCalls=[];g.windowMax=false;
    g.__TAURI_INTERNALS__={invoke:async(cmd:string)=>{
      g.windowCalls.push(cmd);
      if(cmd==='window_toggle_maximize') g.windowMax=!g.windowMax;
      return g.windowMax;
    }};
  });
  const controls=page.locator('.window-controls button');
  await expect(controls).toHaveCount(3);
  expect(await page.locator('.window-chrome').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await page.getByRole('button',{name:'最大化',exact:true}).click();
  await expect(page.getByRole('button',{name:'还原',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'还原',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button',{name:'最大化',exact:true})).toBeVisible();
  expect(await page.locator('[data-window-action="maximize"]').evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe('none');
  await page.getByRole('button',{name:'最小化',exact:true}).click();
  await page.getByRole('button',{name:'关闭窗口',exact:true}).click();
  expect(await page.evaluate(()=>(window as any).windowCalls)).toEqual([
    'window_toggle_maximize','window_toggle_maximize','window_minimize','window_close'
  ]);
  await page.locator('[data-window-drag-region]').dblclick({position:{x:250,y:15}});
  expect(await page.evaluate(()=>(window as any).windowCalls.slice(-2))).toEqual(['window_start_dragging','window_toggle_maximize']);
  await page.evaluate(()=>{(window as any).windowMax=false;window.dispatchEvent(new Event('resize'));});
  await expect(page.getByRole('button',{name:'最大化',exact:true})).toBeVisible();
});
