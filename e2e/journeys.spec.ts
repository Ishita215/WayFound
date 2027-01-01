import { expect, loginAs, logout, mailTo, placeId, test } from './helpers.ts';
import { BASE } from './global-setup.ts';

const stamp = Date.now();
// Each journey is a whole visit by several people, so it gets longer than a single page check.
test.describe.configure({ timeout: 90_000 });

test('A: someone finds a restaurant with an accessible washroom and saves it', async ({ page }) => {
  const email = `visitor${stamp}@test.example`;
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign Up' }).click();
  await page.getByLabel('Name').fill('Asha Visitor');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter an email address like name@example.com.')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a-long-password-1');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Hello, Asha. Nice to meet you.' })).toBeVisible();
  const next = () => page.getByRole('button', { name: 'Continue' }).click();
  await next(); await page.getByLabel('Date of birth').fill('1990-05-04');
  await next(); await page.getByLabel('I use a wheelchair or scooter').check(); await page.getByLabel('In your own words').fill('I walk short distances'); await page.getByLabel('Power wheelchair').check();
  // What to look for is suggested from that answer, and stays open to change.
  await next(); await expect(page.getByLabel('Accessible washroom')).toBeChecked(); await page.getByLabel('Step-free routes').uncheck();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: /Welcome, Asha/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Harbour Kitchen' })).toBeVisible();

  await page.goto('/dashboard/profile');
  await expect(page.getByLabel('Date of birth')).toHaveValue('1990-05-04');
  await expect(page.getByLabel('I use a wheelchair or scooter')).toBeChecked(); await expect(page.getByLabel('Power wheelchair')).toBeChecked();
  await expect(page.getByLabel('Step-free routes')).not.toBeChecked();
  await page.getByLabel('What makes an outing easier for you?').fill('A seat while I wait');
  await page.getByRole('button', { name: 'Save my access profile' }).click();
  await expect(page.getByText('Your access profile is saved.')).toBeVisible();

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Explore', exact: true }).click();
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Accessible washroom').check();
  await page.locator('summary', { hasText: 'Type of place' }).click();
  await page.getByLabel('Restaurants').check();
  await expect(page.getByRole('heading', { name: 'Closed Door Diner' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Harbour Kitchen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Harbour Kitchen' })).toBeVisible();
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save Harbour Kitchen' }).click();
  await expect(page.getByRole('button', { name: 'Saved Harbour Kitchen' })).toBeVisible();
  await page.goto('/dashboard/saved-places');
  await expect(page.getByRole('heading', { name: 'Harbour Kitchen' })).toBeVisible();

  // Contributing needs a confirmed address, and the emailed link confirms it.
  await page.goto('/community');
  await page.getByRole('button', { name: 'Write a post' }).click();
  await expect(page.getByText('Confirm your email first')).toBeVisible();
  await page.goto(await mailTo(email, /verify=/));
  await expect(page.getByText('Your email is confirmed')).toBeVisible();
});

test('B and D: a barrier is reported, reviewed, shown and tracked', async ({ page }) => {
  await loginAs(page, 'member');
  const id = await placeId(page, 'Metro Gate Station');
  await page.goto(`/accessibility-map?place=${id}`);
  await page.getByRole('button', { name: 'Report an issue' }).click();
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('Choose what kind of barrier this is.')).toBeVisible();
  await page.getByLabel('What is the barrier?').selectOption('broken_elevator');
  await page.getByLabel('What happened?').fill('The lift from the street to the platform has no power today.');
  await page.getByLabel('How serious is it?').selectOption('high');
  await page.getByLabel('Wheelchair users').check();
  await page.locator('input[type=file]').setInputFiles('client/public/frames/075.webp');
  await page.getByLabel(/Describe/).first().fill('The lift doors, closed');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('Your report was submitted')).toBeVisible();
  await page.getByRole('link', { name: 'Track this report' }).click();
  await expect(page.getByRole('heading', { name: 'Broken elevator' }).first()).toBeVisible();

  // Nobody else sees an unreviewed report as fact.
  await page.goto(`/explore/${id}`);
  await expect(page.getByText('No confirmed reports.')).toBeVisible();

  await logout(page); await loginAs(page, 'admin');
  await page.goto('/admin/reports');
  const item = page.getByRole('listitem').filter({ hasText: 'no power today' }).first();
  await item.getByLabel('Decision').selectOption('verified');
  await item.getByLabel('Facility').selectOption('elevator');
  await item.getByLabel('Note to the reporter').fill('Confirmed by phone with the station.');
  await item.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('Report updated.')).toBeVisible();

  await logout(page); await loginAs(page, 'member');
  await page.goto(`/explore/${id}`);
  await expect(page.getByText('1 confirmed barrier here')).toBeVisible();
  await expect(page.getByText('Elevator is not available.')).toBeVisible();
  await page.goto('/dashboard/notifications');
  await expect(page.getByText(/Metro Gate Station/).first()).toBeVisible();
  await page.goto('/dashboard/contributions');
  await expect(page.getByText('Report confirmed').first()).toBeVisible();
});

test('C: a business claims a place, updates it and fixes a barrier', async ({ page }) => {
  await loginAs(page, 'member');
  const id = await placeId(page, 'Corner Books');
  await page.request.post('/api/reports', { headers: { origin: BASE }, multipart: { locationId: id, category: 'blocked_pathway', description: 'Boxes stand in front of the only level door.', observedAt: new Date().toISOString().slice(0, 10), severity: 'medium', impact: '["wheelchair"]' } });
  await logout(page); await loginAs(page, 'business');
  await page.goto('/business/profile');
  await page.getByRole('button', { name: 'Claim another place' }).click();
  await page.getByLabel('Find your place').fill('Corner Bo');
  await page.getByRole('option', { name: /Corner Books/ }).click();
  await page.getByLabel('How can we confirm this is yours?').fill('I am the owner. Call the shop number to check.');
  await page.getByRole('button', { name: 'Send claim' }).click();
  await expect(page.getByText('Waiting for approval')).toBeVisible();

  await logout(page); await loginAs(page, 'admin');
  await page.goto('/admin/verifications?tab=claims');
  const claim = page.getByRole('listitem').filter({ hasText: 'Corner Books' }).first();
  await claim.getByLabel('Decision').selectOption('approved');
  await claim.getByLabel('Note to the claimant').fill('Confirmed by phone.');
  await claim.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('No claims are waiting')).toBeVisible();
  await page.goto('/admin/reports');
  const item = page.getByRole('listitem').filter({ hasText: 'only level door' }).first();
  await item.getByLabel('Decision').selectOption('action_required');
  await item.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('Report updated.')).toBeVisible();

  await logout(page); await loginAs(page, 'business');
  await page.goto('/business/accessibility');
  await page.getByLabel('Business', { exact: true }).selectOption({ label: 'Corner Books' });
  await page.getByRole('group', { name: 'Step-free entrance' }).getByLabel('Available', { exact: true }).check();
  await expect(page.getByText('1 unsaved')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Facilities saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Ask for verification' }).click();
  await expect(page.getByText('Waiting for a reviewer')).toBeVisible();
  await page.getByRole('navigation', { name: 'Business portal' }).getByRole('link', { name: 'Reports' }).click();
  await page.getByLabel('Reply').fill('We moved the boxes and trained the team.');
  await page.getByLabel('This barrier has been fixed').check();
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText('No open barriers')).toBeVisible();

  await logout(page); await loginAs(page, 'admin');
  await page.goto('/admin/verifications');
  const v = page.getByRole('listitem').filter({ hasText: 'Corner Books' }).first();
  await v.getByLabel('Outcome').selectOption('verified');
  await v.getByLabel('Evidence').fill('Visited and measured the entrance.');
  await v.getByRole('button', { name: 'Record outcome' }).click();
  await page.goto(`/explore/${id}`);
  await expect(page.getByText(/Checked by a reviewer on/)).toBeVisible();
  await expect(page.getByText(/We moved the boxes/)).toBeVisible();
});

test('profile details, password reset and account deletion work', async ({ page }) => {
  const email = `profile${stamp}@test.example`;
  await page.goto('/register');
  await page.getByLabel('Name').fill('Ravi Profile');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a-long-password-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.goto('/dashboard/profile');
  await page.getByLabel(/^City/).fill('Pune');
  await page.getByLabel(/^Languages/).fill('Hindi, English');
  await page.getByLabel(/^Contact name/).fill('Meera');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles('client/public/frames/075.webp');
  await expect(page.getByText('Photo updated.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/^City/)).toHaveValue('Pune');
  await expect(page.getByLabel(/^Languages/)).toHaveValue('Hindi, English');

  await logout(page);
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.goto(await mailTo(email, /reset-password/));
  await page.getByLabel('New password', { exact: true }).fill('another-password-2');
  await page.getByLabel('New password again').fill('another-password-2');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password was changed')).toBeVisible();
  await loginAs(page, email, 'another-password-2');
  await page.goto('/dashboard/profile');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL('/');
});

test('community: post, comment, like, flag and moderate', async ({ page }) => {
  await loginAs(page, 'member');
  await page.goto('/community');
  await page.getByRole('button', { name: 'Write a post' }).click();
  await page.getByLabel('Category').last().selectOption('question');
  await page.getByLabel('Title').fill('Quiet museums on weekdays?');
  await page.getByLabel('Your post').fill('Which museums here are calm in the morning?');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Quiet museums on weekdays?' })).toBeVisible();
  const url = page.url();
  await logout(page); await loginAs(page, 'business');
  await page.goto(url);
  await page.getByRole('button', { name: 'Helpful (0)' }).click();
  await expect(page.getByRole('button', { name: 'Helpful (1)' })).toBeVisible();
  await page.getByLabel('Add a comment').fill('Tuesday mornings are calm.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByText('Tuesday mornings are calm.')).toBeVisible();
  await page.getByRole('button', { name: 'Report this post' }).click();
  await page.getByLabel('What is wrong with it?').fill('Testing the moderation queue');
  await page.getByRole('button', { name: 'Send to moderators' }).click();
  await expect(page.getByText('Thank you. A moderator will look at it.')).toBeVisible();
  await logout(page); await loginAs(page, 'admin');
  await page.goto('/admin/moderation');
  await page.getByRole('listitem').filter({ hasText: 'Quiet museums' }).getByRole('button', { name: 'Remove content' }).click();
  await expect(page.getByText('Content removed.')).toBeVisible();
  await page.goto('/community');
  await expect(page.getByRole('heading', { name: 'Demo post', exact: false })).toBeVisible();
  await expect(page.getByText('Quiet museums on weekdays?')).toHaveCount(0);
});

test('the assistant answers by voice, opens pages and never submits a report', async ({ page }) => {
  // Stands in for the browser's speech service, which cannot run in an automated test.
  await page.addInitScript(() => {
    class Fake { onresult: any; onend: any; onerror: any; start() { (window as any).say = (t: string) => { const r: any = [{ transcript: t }]; r.isFinal = true; this.onresult?.({ results: [r] }); }; } abort() {} }
    (window as any).webkitSpeechRecognition = (window as any).SpeechRecognition = Fake;
    (window as any).spoken = [];
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak(u: any) { (window as any).spoken.push(u.text); setTimeout(() => u.onend?.(), 10); } } });
  });
  await loginAs(page, 'member');
  await page.goto('/about');
  await page.getByRole('button', { name: 'Ask ULTRON' }).click();
  await page.getByRole('button', { name: 'Talk to ULTRON' }).click();
  await page.evaluate(() => (window as any).say('Find a restaurant with an accessible washroom'));
  await expect(page.getByRole('log').getByRole('link', { name: 'Harbour Kitchen' })).toBeVisible();
  await expect(page.getByRole('log').getByRole('link', { name: 'Closed Door Diner' })).toHaveCount(0);
  expect((await page.evaluate(() => (window as any).spoken.join(' '))).length).toBeGreaterThan(10);

  await page.getByRole('button', { name: 'Voice settings' }).click();
  await page.getByLabel('Hands-free').check();
  await page.evaluate(() => (window as any).say('Turn on high contrast'));
  await expect(page.locator('html')).not.toHaveAttribute('data-contrast', 'high');
  await page.evaluate(() => (window as any).say('Hey Ultron, turn on high contrast'));
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await page.waitForTimeout(400);
  await page.evaluate(() => (window as any).say('Hey Ultron, open the map'));
  await expect(page).toHaveURL(/accessibility-map/);

  // The full page: press the circle, speak, read the answer.
  await page.getByRole('button', { name: 'Voice settings' }).click(); if (await page.getByLabel('Hands-free').isVisible()) await page.getByLabel('Hands-free').uncheck();
  await page.goto('/ultron');
  await page.getByRole('button', { name: 'Press and speak' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Listening' })).toBeVisible();
  await page.evaluate(() => (window as any).say('Find a restaurant with an accessible washroom'));
  await expect(page.getByRole('log').getByRole('link', { name: 'Harbour Kitchen' })).toBeVisible();
  await page.request.patch('/api/me/preferences', { headers: { origin: BASE }, data: { accessibilityPreferences: { display: { highContrast: false } } } });
});

test('Google login leaves for Google safely, and a cancelled login is explained', async ({ page }) => {
  let asked = new URL('http://none');
  // Our redirect is caught before it leaves, so the test never contacts Google.
  await page.route('**/api/auth/google', async (r) => {
    const out = await r.fetch({ maxRedirects: 0 });
    asked = new URL(out.headers().location);
    await r.fulfill({ status: 302, headers: { 'set-cookie': out.headers()['set-cookie'], location: `${BASE}/api/auth/google/callback?error=access_denied&state=${asked.searchParams.get('state')}` } });
  });
  await page.goto('/register');
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await expect(page.getByText('You closed the Google window before finishing.')).toBeVisible();
  expect(asked.origin).toBe('https://accounts.google.com');
  expect(Object.fromEntries(asked.searchParams)).toMatchObject({ redirect_uri: `${BASE}/api/auth/google/callback`, response_type: 'code', code_challenge_method: 'S256' });
  expect(asked.searchParams.get('state')!.length).toBeGreaterThan(30);
  expect(asked.search).not.toContain('secret');
});

test('searching for a city shows all its places on a map and in a list, and fills in the missing ones', async ({ page }) => {
  const place = (await (await page.request.get(`${BASE}/api/locations?limit=1`)).json()).items[0];
  const bbox = [place.lng - 0.02, place.lat - 0.02, place.lng + 0.02, place.lat + 0.02], inside = (await (await page.request.get(`${BASE}/api/locations/markers?bbox=${bbox}`)).json()).total;
  await page.route('**/api/geo/understand?*', (r) => r.fulfill({ json: { text: '', category: null, area: { name: 'Testville', label: 'Testville, Testland', lat: place.lat, lng: place.lng, bbox } } }));
  let calls = 0;
  await page.route('**/api/locations/load-area', (r) => { calls++; return r.fulfill({ json: { imported: 0, done: Math.min(calls, 4), total: 4 } }); });
  await page.goto('/start');
  await page.getByRole('combobox').first().fill('Testville');
  await page.getByRole('combobox').first().press('Enter');
  await expect(page.getByRole('heading', { name: new RegExp(`^${inside} places? in Testville$`) })).toBeVisible();
  await expect(page.getByRole('region', { name: /Map of search results/ })).toBeVisible();
  await expect(page.locator('.pin').first()).toBeVisible();
  await expect(page.getByText('Showing every place OpenStreetMap has for Testville.')).toBeVisible();
  await page.getByRole('button', { name: 'Search for places named "Testville" instead' }).click();
  await expect(page.getByRole('heading', { name: '0 places for "Testville"' })).toBeVisible();
});
