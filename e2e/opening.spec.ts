import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Uses the plain test, because the shared one skips the opening scene.
const scene = (page: Page) => page.getByRole('dialog', { name: 'Welcome to EVERYONE' });
const circle = (page: Page) => page.getByRole('button', { name: 'Press and hold to come in' });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('opening: loads, a held press fills the ball with light, which leads to the front page', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|React/.test(m.text())) errors.push(m.text()); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  const box = (await circle(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  // The button is still held here: the full press alone must be enough.
  await expect(scene(page)).toHaveAttribute('data-phase', 'charge');
  await page.mouse.up();
  await expect(page.getByText('We are here for you.')).toBeVisible();
  const skin = () => page.locator('.op-right canvas').evaluate((c: HTMLCanvasElement) => { const [r, g, b, a] = c.getContext('2d')!.getImageData(600, 380, 1, 1).data; return a > 250 && r > g && g > b; });
  await expect.poll(skin).toBe(true);
  await expect(scene(page)).toHaveAttribute('data-phase', 'light');
  await expect(scene(page)).toHaveCount(0);
  await expect(heading(page)).toHaveText('You matter to us, today and always.');
  // The page scrolls again, and coming back from another page does not replay the scene.
  await page.mouse.wheel(0, 600); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Login' }).click(); await expect(page).toHaveURL('/login'); await page.goBack();
  await expect(heading(page)).toBeVisible(); await expect(scene(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('opening: works from the keyboard, passes accessibility checks, and can be skipped', async ({ page }) => {
  await page.goto('/');
  await expect(circle(page)).toBeVisible();
  await page.waitForTimeout(1000);
  expect((await new AxeBuilder({ page }).include('dialog').analyze()).violations).toEqual([]);
  await page.keyboard.press('Tab'); await expect(circle(page)).toBeFocused();
  await page.keyboard.press('Enter'); await expect(scene(page)).toHaveAttribute('data-phase', 'charge');
  await page.keyboard.press('Escape'); await expect(scene(page)).toHaveCount(0);
  await page.reload(); await page.getByRole('button', { name: 'Skip' }).click(); await expect(scene(page)).toHaveCount(0);
  await page.goto('/start'); await expect(heading(page)).toBeVisible(); await expect(scene(page)).toHaveCount(0);
});

test('opening: stays still for people who avoid movement, and never traps anyone when pictures fail', async ({ browser }) => {
  const still = await browser.newPage({ reducedMotion: 'reduce' });
  await still.goto('/'); await circle(still).click();
  await expect(still.locator('.op-words')).toBeVisible();
  expect(await still.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(scene(still)).toHaveCount(0); await still.close();
  const broken = await browser.newPage(); await broken.route('**/hands/**', (r) => r.abort());
  await broken.goto('/'); await circle(broken).tap().catch(() => circle(broken).click());
  await expect(broken.locator('.op-words')).toBeVisible(); await expect(scene(broken)).toHaveCount(0); await broken.close();
});
