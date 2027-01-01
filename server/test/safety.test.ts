import { afterEach, describe, expect, it, vi } from 'vitest';
import { open, seal } from '../src/lib/vault.ts';
import { LoginAttempt, SEALED_PATHS, Session, User } from '../src/models/index.ts';
import { preparePrivateData } from '../src/services/privacy.ts';
import { PASSWORD, guest, signUp, useDatabase } from './helpers.ts';

useDatabase('safety');
afterEach(() => vi.unstubAllGlobals());

const PRIVATE = {
  profile: { dateOfBirth: '1990-05-04', gender: 'woman', pronouns: 'she/her', bio: 'Loves old bookshops', phone: '+91 98765 43210', city: 'Pune', country: 'India', languages: ['Marathi'], mobilityAids: ['Power wheelchair'], emergencyContact: { name: 'Meera', relationship: 'Sister', phone: '+91 91234 56789' } },
  prefs: { accessibilityPreferences: { requirements: ['wheelchair'], disabilities: ['pain_fatigue'], ownWords: 'Some days I walk', helpNotes: 'A seat while I wait' }, locationPreferences: { city: 'Shivajinagar', lat: 18.53, lng: 73.85, radiusKm: 5 } },
};

describe('private details in the database', () => {
  it('are unreadable when stored and complete for their owner', async () => {
    const a = await signUp();
    await a.put('/api/me/profile').send({ name: 'Asha', profile: PRIVATE.profile }).expect(200);
    await a.patch('/api/me/preferences').send(PRIVATE.prefs).expect(200);
    const raw = JSON.stringify(await User.collection.findOne({ _id: a.user._id }));
    for (const secret of ['1990-05', 'woman', 'she/her', 'bookshops', '98765', 'Pune', 'India', 'Marathi', 'Power wheelchair', 'Meera', 'Sister', '91234', '"wheelchair"', 'pain_fatigue', 'Some days', 'A seat', 'Shivajinagar', '18.53', '73.85', PASSWORD]) expect(raw).not.toContain(secret);
    const { user } = (await a.get('/api/auth/me').expect(200)).body;
    expect(user.profile).toMatchObject(PRIVATE.profile);
    expect(user).toMatchObject(PRIVATE.prefs);
    expect(JSON.stringify((await a.get('/api/me/export').expect(200)).body.account)).toContain('Some days I walk');
  });
  it('survive later changes to the account', async () => {
    const a = await signUp();
    await a.patch('/api/me/preferences').send(PRIVATE.prefs).expect(200);
    await a.patch('/api/me/preferences').send({ notificationSettings: { email: false } }).expect(200);
    await a.patch('/api/me/preferences').send({ accessibilityPreferences: { display: { textSize: 'large', highContrast: false, reducedMotion: false, underlineLinks: false, strongFocus: false } } }).expect(200);
    expect((await a.get('/api/auth/me')).body.user.accessibilityPreferences).toMatchObject({ disabilities: ['pain_fatigue'], ownWords: 'Some days I walk', display: { textSize: 'large' } });
  });
  it('cannot be altered or moved to another field', () => {
    const s = seal('Deaf', 'a'), parts = s.split('.');
    expect(open(s, 'a')).toBe('Deaf');
    expect(seal('Deaf', 'a')).not.toBe(s);
    expect(() => open(s, 'b')).toThrow();
    const body = Buffer.from(parts[4], 'base64url'); body[0] ^= 1;
    expect(() => open([...parts.slice(0, 4), body.toString('base64url')].join('.'), 'a')).toThrow();
    expect(() => open(s.replace(parts[1], '00000000'), 'a')).toThrow(/key this server does not have/);
  });
  it('are encrypted for accounts saved by an earlier version', async () => {
    const a = await signUp();
    await User.collection.updateOne({ _id: a.user._id }, { $set: { 'profile.phone': '555 0100', 'accessibilityPreferences.disabilities': ['deaf'], 'locationPreferences.lat': 18.5 } });
    expect(await preparePrivateData()).toBeGreaterThan(0);
    const raw: any = await User.collection.findOne({ _id: a.user._id });
    expect([raw.profile.phone, raw.accessibilityPreferences.disabilities, raw.locationPreferences.lat].every((v) => String(v).startsWith('v1.'))).toBe(true);
    expect((await a.get('/api/auth/me')).body.user).toMatchObject({ profile: { phone: '555 0100' }, accessibilityPreferences: { disabilities: ['deaf'] }, locationPreferences: { lat: 18.5 } });
    expect(SEALED_PATHS.length).toBe(19);
  });
});

describe('guessing passwords', () => {
  it('stops after ten wrong tries on one account, even with the right password, until the wait is over', async () => {
    const a = await signUp(), other = await signUp();
    for (let i = 0; i < 10; i++) await guest().post('/api/auth/login').send({ email: a.email, password: `wrong-guess-${i}` }).expect(401);
    await guest().post('/api/auth/login').send({ email: a.email.toUpperCase(), password: PASSWORD }).expect(429);
    await guest().post('/api/auth/login').send({ email: other.email, password: PASSWORD }).expect(200);
    await a.get('/api/me/sessions').expect(200);
    await LoginAttempt.updateMany({}, { expiresAt: new Date(Date.now() - 1) });
    await guest().post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(200);
    expect(await LoginAttempt.countDocuments({ count: { $gte: 10 } })).toBe(0);
  });
  it('treats unknown addresses the same way and does not store them', async () => {
    for (let i = 0; i < 10; i++) await guest().post('/api/auth/login').send({ email: 'ghost@test.example', password: 'wrong-guess-1' }).expect(401);
    await guest().post('/api/auth/login').send({ email: 'ghost@test.example', password: 'wrong-guess-1' }).expect(429);
    expect(JSON.stringify(await LoginAttempt.find().lean())).not.toContain('ghost');
  });
  it('refuses passwords that are easy to guess', async () => {
    for (const password of ['password123', 'Qwerty12345', 'iloveyou2024', 'abc1abc1abc1', 'a1234567890']) await guest().post('/api/auth/register').send({ name: 'Al', email: 'weak@test.example', password }).expect(422);
  });
  it('ends the earlier session when the same browser logs in again', async () => {
    const a = await signUp();
    await a.post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(200);
    expect(await Session.countDocuments({ userId: a.id })).toBe(1);
  });
});

describe('Google login', () => {
  /** Plays Google's two servers. Checks that we send the code, the secret and the PKCE proof. */
  const google = (who: object) => vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      const b = new URLSearchParams(init.body);
      return b.get('code') === 'good' && b.get('client_secret') === 'test-secret' && b.get('code_verifier')!.length > 40 ? Response.json({ access_token: 'token' }) : new Response('', { status: 400 });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo' && init.headers.Authorization === 'Bearer token') return Response.json(who);
    throw new Error(`Unexpected request to ${url}`);
  }));
  async function enter(agent: ReturnType<typeof guest>, who: object, change: Record<string, string> = {}) {
    google(who);
    const to = new URL((await agent.get('/api/auth/google').expect(302)).headers.location);
    expect(to.origin).toBe('https://accounts.google.com');
    return (await agent.get('/api/auth/google/callback').query({ code: 'good', state: to.searchParams.get('state')!, ...change }).expect(302)).headers.location as string;
  }
  const person = (n: string, more = {}) => ({ sub: `g-${n}`, email: `${n}@gmail.example`, email_verified: true, name: `Google ${n}`, ...more });

  it('creates an account once, then logs in to the same one', async () => {
    const one = guest(), two = guest();
    expect(await enter(one, person('new'))).toMatch(/\/onboarding$/);
    expect((await one.get('/api/auth/me')).body.user).toMatchObject({ email: 'new@gmail.example', name: 'Google new', emailVerified: true, role: 'user' });
    await enter(two, person('new', { email: 'renamed@gmail.example' }));
    expect((await two.get('/api/auth/me')).body.user.email).toBe('new@gmail.example');
    expect(await User.countDocuments({ googleId: 'g-new' })).toBe(1);
    expect((await one.get('/api/me/sessions')).body).toMatchObject({ hasPassword: false, google: true });
  });
  it('joins an existing confirmed account and keeps its details', async () => {
    const a = await signUp(), g = guest();
    await a.patch('/api/me/preferences').send(PRIVATE.prefs).expect(200);
    await enter(g, person('join', { email: a.email }));
    expect((await g.get('/api/auth/me')).body.user).toMatchObject({ id: a.id, accessibilityPreferences: { ownWords: 'Some days I walk' } });
    await guest().post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(200);
  });
  it('locks out someone who registered an address they do not own', async () => {
    const thief = await signUp('user', false);
    await enter(guest(), person('owner', { email: thief.email }));
    expect((await thief.get('/api/auth/me')).body.user).toBeNull();
    await guest().post('/api/auth/login').send({ email: thief.email, password: PASSWORD }).expect(401);
  });
  it('refuses a different Google account, a forged or repeated return, an unconfirmed address and suspended people', async () => {
    const a = await signUp(), failed = async (who: object, change = {}) => { const g = guest(), to = await enter(g, who, change); expect((await g.get('/api/auth/me')).body.user).toBeNull(); return to; };
    await enter(guest(), person('first', { email: a.email }));
    expect(await failed(person('second', { email: a.email }))).toContain('error=google_other');
    expect(await failed(person('x'), { state: 'forged' })).toContain('error=google_failed');
    expect(await failed(person('x'), { code: 'bad' })).toContain('error=google_failed');
    expect(await failed(person('x', { email_verified: false }))).toContain('error=google_unverified');
    await guest().get('/api/auth/google/callback?code=good&state=x').expect(302).expect('location', /google_failed/);
    await User.updateOne({ _id: a.id }, { status: 'suspended' });
    expect(await failed(person('first'))).toContain('error=suspended');
  });
  it('can be disconnected only once there is a password', async () => {
    const g = guest();
    await enter(g, person('leave'));
    await g.delete('/api/me/google').expect(409);
    await g.post('/api/me/password').send({ password: 'river-lamp-stone-7' }).expect(200);
    await g.delete('/api/me/google').expect(200);
    await guest().post('/api/auth/login').send({ email: 'leave@gmail.example', password: 'river-lamp-stone-7' }).expect(200);
  });
});
