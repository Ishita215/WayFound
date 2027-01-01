import { describe, expect, it } from 'vitest';
import { Session, User } from '../src/models/index.ts';
import { PASSWORD, guest, place, plantToken, signUp, useDatabase } from './helpers.ts';

useDatabase('auth');

describe('accounts', () => {
  it('registers, hashes the password and never returns it', async () => {
    const a = await signUp('user', false);
    const stored = await User.findOne({ email: a.email }).select('+passwordHash');
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$/);
    const me = await a.get('/api/auth/me').expect(200);
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
  });
  it('cannot register as an administrator', async () => {
    await guest().post('/api/auth/register').send({ name: 'Eve Example', email: 'eve@test.example', password: PASSWORD, role: 'admin', accountType: 'admin' }).expect(422);
    await guest().post('/api/auth/register').send({ name: 'Eve Example', email: 'eve@test.example', password: PASSWORD, role: 'admin' }).expect(201);
    expect((await User.findOne({ email: 'eve@test.example' }))!.role).toBe('user');
  });
  it('explains weak passwords and duplicate emails by field', async () => {
    const a = await signUp();
    expect((await guest().post('/api/auth/register').send({ name: 'Al', email: 'x@test.example', password: 'short' }).expect(422)).body.fields.password).toBeTruthy();
    expect((await guest().post('/api/auth/register').send({ name: 'Al', email: a.email, password: PASSWORD }).expect(409)).body.fields.email).toBeTruthy();
  });
  it('sets an httpOnly, same-site cookie', async () => {
    const a = await signUp();
    const cookie = (await guest().post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(200)).headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const a = await signUp();
    const wrong = await guest().post('/api/auth/login').send({ email: a.email, password: 'wrong-password-1' }).expect(401);
    const unknown = await guest().post('/api/auth/login').send({ email: 'nobody@test.example', password: 'wrong-password-1' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });
  it('rejects operator objects in place of strings', async () => {
    await guest().post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } }).expect(422);
  });
  it('ends the session on logout', async () => {
    const a = await signUp();
    await a.post('/api/auth/logout').expect(200);
    expect((await a.get('/api/auth/me')).body.user).toBeNull();
  });
  it('suspension applies to sessions that are already open', async () => {
    const a = await signUp(), admin = await signUp('admin');
    await admin.patch(`/api/admin/users/${a.id}`).send({ status: 'suspended', reason: 'Abuse' }).expect(200);
    await a.get('/api/me/dashboard').expect(401);
    await guest().post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(403);
  });
});

describe('links sent by email', () => {
  it('verifies an address once', async () => {
    const a = await signUp('user', false), token = 'v'.repeat(43);
    await plantToken(a.user._id, 'verify_email', token);
    await guest().post('/api/auth/verify-email').send({ token }).expect(200);
    await guest().post('/api/auth/verify-email').send({ token }).expect(400);
    expect((await User.findById(a.id))!.emailVerified).toBe(true);
  });
  it('resets a password, ends every session and refuses expired links', async () => {
    const a = await signUp(), token = 'r'.repeat(43), old = 'o'.repeat(43);
    await plantToken(a.user._id, 'reset_password', old, new Date(Date.now() - 1000));
    await guest().post('/api/auth/reset-password').send({ token: old, password: 'new-password-77' }).expect(400);
    await plantToken(a.user._id, 'reset_password', token);
    await guest().post('/api/auth/reset-password').send({ token, password: 'new-password-77' }).expect(200);
    expect(await Session.countDocuments({ userId: a.id })).toBe(0);
    await guest().post('/api/auth/login').send({ email: a.email, password: PASSWORD }).expect(401);
    await guest().post('/api/auth/login').send({ email: a.email, password: 'new-password-77' }).expect(200);
  });
  it('does not reveal whether an account exists', async () => {
    const a = await signUp();
    const known = await guest().post('/api/auth/forgot-password').send({ email: a.email }).expect(200);
    const unknown = await guest().post('/api/auth/forgot-password').send({ email: 'nobody@test.example' }).expect(200);
    expect(known.body).toEqual(unknown.body);
  });
});

describe('request protection', () => {
  it('refuses changes from another website', async () => {
    const a = await signUp();
    await a.post('/api/auth/logout').set('Origin', 'https://evil.example').expect(403);
    await a.post('/api/auth/logout').set('Origin', 'http://localhost:5180').expect(200);
  });
  it('sends security headers', async () => {
    const r = await guest().get('/api/config').expect(200);
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
  it('blocks every admin route for guests and members', async () => {
    const a = await signUp();
    for (const p of ['overview', 'analytics', 'users', 'locations', 'reports', 'verifications', 'claims', 'flags', 'messages', 'audit']) {
      await guest().get(`/api/admin/${p}`).expect(401);
      await a.get(`/api/admin/${p}`).expect(403);
    }
  });
});

describe('profile and preferences', () => {
  it('saves full profile details and cannot change protected fields', async () => {
    const a = await signUp();
    const r = await a.put('/api/me/profile').send({ name: 'New Name', role: 'admin', reputation: 999, profile: { bio: 'Hello', city: 'Pune', languages: ['Hindi', 'English'], mobilityAids: ['Wheelchair'], emergencyContact: { name: 'Sam', relationship: 'Sibling', phone: '+91 98765 43210' } } }).expect(200);
    expect(r.body.user).toMatchObject({ name: 'New Name', role: 'user', reputation: 0, profile: { city: 'Pune', languages: ['Hindi', 'English'] } });
  });
  it('changes and deletes accessibility preferences', async () => {
    const a = await signUp();
    const set = await a.patch('/api/me/preferences').send({ accessibilityPreferences: { requirements: ['wheelchair'], display: { textSize: 'large', highContrast: true, reducedMotion: false, underlineLinks: false, strongFocus: false } } }).expect(200);
    expect(set.body.user.accessibilityPreferences.requirements).toEqual(['wheelchair']);
    const cleared = await a.delete('/api/me/preferences').expect(200);
    expect(cleared.body.user.accessibilityPreferences.requirements).toEqual([]);
  });
  it('keeps optional disability details private, validated and deletable', async () => {
    const a = await signUp();
    const about = { disabilities: ['wheelchair', 'deaf'], ownWords: 'Some days I walk', helpNotes: 'A seat while I wait' };
    const r = await a.patch('/api/me/preferences').send({ accessibilityPreferences: about }).expect(200);
    expect(r.body.user.accessibilityPreferences).toMatchObject(about);
    await a.patch('/api/me/preferences').send({ accessibilityPreferences: { disabilities: ['made_up'] } }).expect(422);
    await a.put('/api/me/profile').send({ name: 'New Name', profile: { dateOfBirth: '2990-01-01' } }).expect(422);
    const born = await a.put('/api/me/profile').send({ name: 'New Name', profile: { dateOfBirth: '1990-05-04' } }).expect(200);
    expect(born.body.user.profile.dateOfBirth).toBe('1990-05-04');
    const gone = await a.delete('/api/me/preferences').expect(200);
    expect(gone.body.user.accessibilityPreferences?.disabilities ?? []).toEqual([]);
    expect(gone.body.user.accessibilityPreferences?.ownWords).toBeUndefined();
  });
  it('keeps preferences out of the admin view', async () => {
    const a = await signUp(), admin = await signUp('admin');
    await a.patch('/api/me/preferences').send({ accessibilityPreferences: { requirements: ['hearing'] } }).expect(200);
    const list = await admin.get('/api/admin/users').expect(200), one = await admin.get(`/api/admin/users/${a.id}`).expect(200);
    expect(JSON.stringify([list.body, one.body])).not.toMatch(/accessibilityPreferences|hearing/);
  });
  it('exports and deletes an account', async () => {
    const a = await signUp(), l = await place();
    await a.post(`/api/locations/${l._id}/reviews`).field('rating', '4').field('reviewText', 'A decent place to visit.').expect(201);
    expect((await a.get('/api/me/export').expect(200)).body.reviews).toHaveLength(1);
    await a.delete('/api/me').send({ confirm: 'nope' }).expect(422);
    await a.delete('/api/me').send({ confirm: 'DELETE' }).expect(200);
    expect(await User.findById(a.id)).toBeNull();
    expect((await guest().get(`/api/locations/${l._id}`)).body.ratingCount).toBe(0);
  });
});
