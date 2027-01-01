import { readFile, readdir } from 'node:fs/promises';
import { expect, test as base, type Page } from '@playwright/test';
import { BASE, PASSWORD } from './global-setup.ts';

export { expect };
/** Map tiles are replaced, so tests never load the public tile server. Any script error fails the test. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Warning|React/.test(m.text())) errors.push(m.text()); });
    await page.route('**/*.tile.openstreetmap.org/**', (r) => r.fulfill({ status: 204 }));
    await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 204 }));
    // Steps past the opening scene wherever it appears. It has a test of its own.
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await page.addLocatorHandler(skip, () => skip.click());
    await use(page);
    expect(errors).toEqual([]);
  },
});
export async function loginAs(page: Page, who: string, password = PASSWORD) {
  const r = await page.request.post('/api/auth/login', { data: { email: who.includes('@') ? who : `${who}@demo.example`, password }, headers: { origin: BASE } });
  expect(r.ok()).toBeTruthy();
}
export async function logout(page: Page) { await page.request.post('/api/auth/logout', { headers: { origin: BASE } }); }
/** Reads the newest message for an address from the development outbox. */
export async function mailTo(email: string, subject: RegExp) {
  // The API answers before the message is written, so that timing does not reveal who has an account.
  let link = '';
  await expect.poll(async () => (link = await newest(email, subject))).not.toBe('');
  return link;
}
async function newest(email: string, subject: RegExp) {
  const dir = 'server/var/outbox', names = (await readdir(dir)).filter((n) => n.includes(email)).sort().reverse();
  for (const n of names) { const t = await readFile(`${dir}/${n}`, 'utf8'); if (subject.test(t)) return t.match(/https?:\/\/\S+/)![0]; }
  return '';
}
export async function placeId(page: Page, name: string) { return (await (await page.request.get(`/api/locations?q=${encodeURIComponent(name)}&limit=1`)).json()).items[0].id as string; }
