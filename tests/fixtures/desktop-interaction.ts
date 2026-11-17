import type {Page} from '@playwright/test';
// Cinema deliberately hides idle navigation. A human moves the pointer first;
// Playwright actionability checks happen before locator.click can do that.
// Use real input, never force clicks or mutate product state/preferences.
export async function wakeDesktopNavigation(page:Page) {
 await page.mouse.move(1,1);await page.mouse.move(500,60);
}
