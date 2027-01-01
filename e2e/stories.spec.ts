import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers.ts';

const STORIES = 7, page_ = (n: number) => `.bk-page[data-n="${n}"]`;

test('front page: words sit in boxes that hold them, above the character', async ({ page }) => {
  for (const size of [{ width: 1440, height: 820 }, { width: 1024, height: 700 }, { width: 390, height: 800 }]) {
    await page.setViewportSize(size); await page.goto('/'); await expect(page.locator('.front-box').first()).toBeVisible();
    await page.getByRole('link', { name: 'Login' }).hover();
    const spill = await page.locator('.front-box').evaluateAll((all) => all.filter((b) => { const o = b.getBoundingClientRect(); return [...b.children].some((c) => { const r = document.createRange(); r.selectNodeContents(c); const i = r.getBoundingClientRect(); return i.right > o.right - 8 || i.left < o.left + 8; }); }).map((b) => b.textContent));
    expect(spill).toEqual([]);
    await expect(page.locator('.front-box')).toHaveCount(6);
  }
});

test('stories: scrolling turns the pages, each with a date and a source', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Login' }).hover();
  const pages = page.locator('.bk-page'); await expect(pages).toHaveCount(STORIES + 2);
  for (let n = 1; n <= STORIES; n++) { await expect(page.locator(`${page_(n)} .bk-when b`)).toHaveText(/\d{1,2} [A-Z][a-z]+ \d{4}/); expect(await page.locator(`${page_(n)} a[href^="https://"]`).count()).toBeGreaterThan(0); }
  await page.locator('.bk').evaluate((s) => scrollTo({ top: s.getBoundingClientRect().top + scrollY, behavior: 'instant' }));
  await expect(page.getByText('1 of 9')).toBeVisible();
  await page.mouse.move(600, 400); await page.mouse.wheel(0, 720);
  await expect(page.locator(page_(1))).toHaveAttribute('data-on', 'true');
  const next = page.getByRole('button', { name: 'Next page' });
  await next.click(); await expect(page.locator(page_(2))).toHaveAttribute('data-on', 'true');
  await expect(page.locator(`${page_(2)} h3`)).toBeInViewport();
  // Reaching a link by keyboard turns to its page.
  await page.waitForTimeout(900); await page.locator(`${page_(2)} a`).last().focus(); await page.keyboard.press('Tab');
  await expect(page.locator(page_(3))).toHaveAttribute('data-on', 'true');
  await page.locator('.bk').evaluate((s) => scrollTo({ top: s.getBoundingClientRect().bottom + scrollY, behavior: 'instant' }));
  await page.getByRole('link', { name: 'Share your story' }).click(); await expect(page).toHaveURL('/community');
});

test('stories: plain cards without movement or with little room, and no accessibility problems', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await expect(page.locator('.bk-flat .bk-page')).toHaveCount(STORIES + 2);
  await page.getByRole('link', { name: 'Share your story' }).scrollIntoViewIfNeeded();
  expect((await new AxeBuilder({ page }).include('.bk').analyze()).violations).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.setViewportSize({ width: 360, height: 480 }); await page.goto('/');
  await expect(page.locator('.bk-flat')).toHaveCount(1);
  // It stays a book on common laptop, tablet and phone screens.
  for (const [width, height] of [[1440, 850], [1280, 720], [1366, 620], [1024, 700], [768, 1000], [390, 740]]) { await page.setViewportSize({ width, height }); await expect(page.locator('.bk-flat'), `${width}x${height}`).toHaveCount(0); await page.waitForTimeout(250); await expect(page.locator('.bk-flat'), `${width}x${height}`).toHaveCount(0); }
});
