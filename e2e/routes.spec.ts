import AxeBuilder from '@axe-core/playwright';
import type { Result } from 'axe-core';
import { expect, loginAs, placeId, test } from './helpers.ts';

/**
 * Fixed map controls cover whatever marker is beneath them until the map moves, and an open place is never grouped
 * with its neighbours. WCAG 2.5.8 allows both, because the list opens the same places. Two ordinary markers that
 * cover each other still fail.
 */
const marker = /leaflet-marker|places here/;
const real = (violations: Result[]) => violations.map((v) => (v.id !== 'target-size' ? v : { ...v, nodes: v.nodes.filter((n) => {
  const near = n.any.flatMap((c) => c.relatedNodes ?? []);
  if (!/leaflet-marker|title=|places here/.test(String(n.target))) return true;
  return near.every((r) => marker.test(r.html)) && ![n.html, ...near.map((r) => r.html)].some((h) => h.includes('selected'));
}) })).filter((v) => v.nodes.length);

const PUBLIC = ['/', '/about', '/how-it-works', '/needs', '/start', '/ultron', '/impact', '/explore', '/explore?view=map', '/explore/:place', '/explore/:sample', '/accessibility-map', '/accessibility-map?place=:sample', '/community', '/community/:post', '/businesses', '/businesses/:business', '/accessibility-guide', '/contact', '/privacy', '/terms', '/login', '/register', '/forgot-password', '/reset-password', '/no-such-page'];
const MEMBER = ['/', '/ultron', '/onboarding', '/dashboard', '/dashboard/profile', '/dashboard/preferences', '/dashboard/saved-places', '/dashboard/my-reports', '/dashboard/my-reviews', '/dashboard/contributions', '/dashboard/notifications'];
const BUSINESS = ['/business/dashboard', '/business/profile', '/business/accessibility', '/business/reports', '/business/analytics'];
const ADMIN = ['/admin', '/admin/users', '/admin/locations', '/admin/reports', '/admin/verifications', '/admin/verifications?tab=claims', '/admin/analytics', '/admin/moderation', '/admin/moderation?tab=audit'];

for (const [who, routes] of [['guest', PUBLIC], ['member', MEMBER], ['business', BUSINESS], ['admin', ADMIN]] as const) for (const route of routes) {
  test(`${who} ${route}: no accessibility violations, no sideways scrolling`, async ({ page }) => {
    if (who !== 'guest') await loginAs(page, who);
    const get = async (u: string) => (await page.request.get(u)).json();
    let url: string = route;
    if (url.includes(':place')) url = url.replace(':place', await placeId(page, 'Harbour Kitchen'));
    if (url.includes(':sample')) url = url.replace(':sample', await placeId(page, 'Sample'));
    if (url.includes(':post')) url = url.replace(':post', (await get('/api/community?q=Demo')).items[0].id);
    if (url.includes(':business')) url = url.replace(':business', (await get('/api/businesses')).items[0].id);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url);
    await expect(page.locator('h1').first()).toBeAttached();
    await expect(page.locator('main .skeleton')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await page.locator('h1').count()).toBe(1);
    expect(await page.title()).not.toBe('');
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `overflow at ${width}`).toBeLessThanOrEqual(0);
      if (width === 768) continue;
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(real(violations).map((v) => `${width} ${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]);
    }
  });
}

test('every internal link on public pages leads somewhere', async ({ page }) => {
  const seen = new Set<string>();
  for (const r of ['/', '/start', '/ultron', '/needs', '/impact', '/about', '/how-it-works', '/businesses', '/accessibility-guide', '/privacy', '/terms']) {
    await page.goto(r); await page.waitForTimeout(400);
    for (const h of await page.locator('a[href^="/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href')!))) seen.add(h.split('#')[0]);
    expect(await page.locator('a[href="#"]:not(.leaflet-control a), a:not([href])').count()).toBe(0);
  }
  const all = [...seen];
  await Promise.all([0, 1, 2].map(async (n) => {
    const tab = await page.context().newPage();
    for (const h of all.filter((_, i) => i % 3 === n)) { await tab.goto(h, { waitUntil: 'domcontentloaded' }); await expect(tab.locator('h1').first()).toBeAttached(); await expect(tab.locator('h1').first(), h).not.toHaveText('Page not found'); }
    await tab.close();
  }));
});

test('high contrast and larger text stay accessible', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('everyone.display', JSON.stringify({ textSize: 'larger', highContrast: true, reducedMotion: true, underlineLinks: true, strongFocus: true })));
  for (const r of ['/', '/start', '/ultron', '/explore', '/accessibility-map', '/login']) {
    await page.goto(r); await page.waitForTimeout(700);
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(real(violations).map((v) => `${r} ${v.id}: ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test('keyboard: skip link, menus, search and dialogs', async ({ page }) => {
  await page.goto('/start'); await expect(page.locator('h1')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  const about = page.getByRole('button', { name: 'About, menu' });
  await about.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'How it works' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(about).toHaveAttribute('aria-expanded', 'false'); await expect(about).toBeFocused();
  await page.getByRole('combobox').first().fill('Harbour');
  await expect(page.getByRole('option', { name: /Harbour Kitchen/ })).toBeVisible();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Harbour Kitchen' })).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  const report = page.getByRole('button', { name: 'Report an issue' }).first();
  await report.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('dialog,[role=dialog]') || document.activeElement === document.body)).toBe(true); }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(report).toBeFocused();
});

test('front page: keeps the scrolling character, and its buttons lead on', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everyone deserves a real welcome in every place.');
  const picture = () => page.locator('canvas').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(c.width / 2 - 100, c.height / 2 - 100, 200, 200).data; let n = 0; for (let i = 0; i < d.length; i += 4) n = (n * 31 + d[i]) >>> 0; return n; });
  await expect.poll(picture).not.toBe(0);
  const before = await picture();
  await page.evaluate(() => scrollTo(0, innerHeight * 3));
  await expect.poll(picture).not.toBe(before);
  // Both buttons stay on screen for the whole story.
  for (const name of [/begin our search/, /ULTRON/]) await expect(page.getByRole('link', { name })).toBeInViewport();
  for (const [name, url] of [['Login', '/login'], ['Sign Up', '/register'], ['ULTRON, talk to our AI', '/ultron'], ["Let's begin our search", '/start']]) { await page.goto('/'); await page.getByRole('link', { name }).click(); await expect(page).toHaveURL(url); }
});

test('each option opens its own page', async ({ page }) => {
  await page.goto('/start');
  const options = page.getByRole('navigation', { name: 'Options' }).getByRole('link');
  await expect(options).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    const to = await options.nth(i).getAttribute('href');
    await options.nth(i).click();
    await expect(page).toHaveURL(to!);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.goBack();
    await expect(options).toHaveCount(10);
  }
});

test('guests and members cannot open areas that are not theirs', async ({ page }) => {
  await page.goto('/dashboard'); await expect(page).toHaveURL('/login');
  await loginAs(page, 'member');
  await page.goto('/admin'); await expect(page.getByText('You do not have access to this area')).toBeVisible();
  expect((await page.request.get('/api/admin/users')).status()).toBe(403);
});
