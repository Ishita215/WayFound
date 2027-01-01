import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { AuditLog, Business, Location, Notification, Report, User } from '../src/models/index.ts';
import { guest, place, report, signUp, useDatabase } from './helpers.ts';

useDatabase('journeys');
const photo = () => sharp({ create: { width: 40, height: 30, channels: 3, background: 'teal' } }).withExif({ IFD0: { Copyright: 'secret-metadata' } }).jpeg().toBuffer();

describe('reporting a barrier', () => {
  it('needs an account with a confirmed email', async () => {
    const l = await place();
    await guest().post('/api/reports').send(report(l._id)).expect(401);
    const a = await signUp('user', false);
    expect((await a.post('/api/reports').send(report(l._id)).expect(403)).body.code).toBe('email_unverified');
  });
  it('explains what is wrong with each field', async () => {
    const a = await signUp();
    const r = await a.post('/api/reports').send({ description: 'short', impact: [] }).expect(422);
    expect(Object.keys(r.body.fields)).toEqual(expect.arrayContaining(['locationId', 'category', 'description', 'severity', 'impact']));
  });
  it('goes from submission to resolution and tells the reporter each time', async () => {
    const [a, admin, l] = [await signUp(), await signUp('admin'), await place({ accessibilityFeatures: [{ key: 'elevator', status: 'available', source: 'osm' }], markerStatus: 'reported' })];
    let req = a.post('/api/reports').attach('images', await photo(), 'lift.jpg').field('imageAlts', JSON.stringify(['Closed lift']));
    for (const [k, v] of Object.entries(report(l._id))) req = req.field(k, typeof v === 'string' ? v : JSON.stringify(v));
    const { id } = (await req.expect(201)).body;

    // Unreviewed claims are not shown to the public and do not change the map.
    let shown = (await guest().get(`/api/locations/${l._id}`)).body;
    expect(shown).toMatchObject({ reports: [], pendingReports: 1, markerStatus: 'reported' });

    // The AI suggestion exists, and is marked as not reviewed.
    await vi.waitFor(async () => expect((await Report.findById(id))!.AIClassification?.provider).toBe('rules'));
    const [queued] = (await admin.get('/api/admin/reports?status=pending')).body.items;
    expect(queued.ai).toMatchObject({ category: 'broken_elevator', reviewed: false });
    expect(queued.images[0].alt).toBe('Closed lift');

    await admin.patch(`/api/admin/reports/${id}`).send({ status: 'action_required', publicNote: 'Confirmed by phone.', applyFeature: { key: 'elevator', status: 'not_available' } }).expect(200);
    shown = (await guest().get(`/api/locations/${l._id}`)).body;
    expect(shown.markerStatus).toBe('barrier');
    expect(shown.features[0]).toMatchObject({ status: 'not_available', source: 'community' });
    expect(JSON.stringify(shown.reports)).not.toContain(a.user.name);
    let me = (await User.findById(a.id))!;
    expect(me.reputation).toBe(10);
    expect(me.badges.map((b) => b.key)).toEqual(['first_contributor']);

    await admin.patch(`/api/admin/reports/${id}`).send({ status: 'resolved' }).expect(200);
    expect((await Location.findById(l._id))!.openBarriers).toBe(0);
    me = (await User.findById(a.id))!;
    expect(me.reputation).toBe(15);
    const mine = (await a.get('/api/me/reports')).body.items[0];
    expect(mine.history.map((h: any) => h.status)).toEqual(['submitted', 'action_required', 'resolved']);
    expect(await Notification.countDocuments({ userId: a.id, type: 'report' })).toBe(3);
  });
  it('gives nothing for volume and takes points for rejected reports', async () => {
    const [a, admin, l] = [await signUp(), await signUp('admin'), await place()];
    for (let i = 0; i < 3; i++) await a.post('/api/reports').send(report(l._id)).expect(201);
    expect((await User.findById(a.id))!.reputation).toBe(0);
    const [r] = await Report.find({ submittedBy: a.id });
    await admin.patch(`/api/admin/reports/${r._id}`).send({ status: 'rejected' }).expect(422);
    await admin.patch(`/api/admin/reports/${r._id}`).send({ status: 'rejected', publicNote: 'We could not confirm this.' }).expect(200);
    expect((await a.get('/api/me/contributions')).body.items[0].points).toBe(-3);
  });
  it('keeps one person out of the reports of another', async () => {
    const [a, b, l] = [await signUp(), await signUp(), await place()];
    const { id } = (await a.post('/api/reports').send(report(l._id)).expect(201)).body;
    await b.get(`/api/reports/${id}`).expect(404);
    await b.delete(`/api/reports/${id}`).expect(404);
    await b.patch(`/api/admin/reports/${id}`).send({ status: 'verified' }).expect(403);
    await a.delete(`/api/reports/${id}`).expect(200);
  });
});

describe('photos', () => {
  it('re-encodes uploads and removes their metadata', async () => {
    const a = await signUp();
    const r = await a.post('/api/me/avatar').attach('image', await photo(), 'me.jpg').expect(200);
    const file = await guest().get(r.body.user.profileImage).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect((await sharp(file.body).metadata()).exif).toBeUndefined();
  });
  it('refuses files that only pretend to be images', async () => {
    const a = await signUp();
    await a.post('/api/me/avatar').attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'x.png', contentType: 'image/png' }).expect(422);
    await a.post('/api/me/avatar').attach('image', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>'), { filename: 'x.svg', contentType: 'image/svg+xml' }).expect(422);
  });
});

describe('a business', () => {
  const claim = (locationId: unknown) => ({ locationId: String(locationId), businessName: 'Test Bistro', businessCategory: 'restaurant', evidence: 'I am the registered owner of this restaurant.' });
  it('controls a listing only after approval, then handles a barrier', async () => {
    const [owner, rival, reporter, admin, l] = [await signUp('business'), await signUp('business'), await signUp(), await signUp('admin'), await place()];
    const { id } = (await owner.post('/api/business/claims').send(claim(l._id)).expect(201)).body;
    const features = [{ key: 'step_free_entrance', status: 'available' }];
    expect((await owner.put(`/api/business/${id}/accessibility`).send({ features }).expect(403)).body.code).toBe('claim_not_approved');
    await owner.post(`/api/admin/claims/${id}`).send({ decision: 'approved', note: 'self approve' }).expect(403);

    await admin.post(`/api/admin/claims/${id}`).send({ decision: 'approved', note: 'Papers checked.' }).expect(200);
    await rival.post('/api/business/claims').send(claim(l._id)).expect(409);
    await rival.put(`/api/business/${id}/accessibility`).send({ features }).expect(404);
    await owner.put(`/api/business/${id}/accessibility`).send({ features }).expect(200);
    expect((await Location.findById(l._id))!.accessibilityFeatures[0]).toMatchObject({ status: 'available', source: 'business' });
    expect((await AuditLog.findOne({ action: 'business.accessibility' }))!.detail.changes).toEqual([{ key: 'step_free_entrance', from: 'unknown', to: 'available' }]);

    // Verification is granted by a reviewer and lapses when the facts change.
    await owner.post(`/api/business/${id}/request-verification`).expect(200);
    await admin.post(`/api/admin/verifications/${l._id}`).send({ outcome: 'verified', evidence: 'Visited in person and checked the door.' }).expect(200);
    expect((await Location.findById(l._id))!.markerStatus).toBe('verified');
    await owner.put(`/api/business/${id}/accessibility`).send({ features: [{ key: 'ramp', status: 'available' }] }).expect(200);
    expect((await Location.findById(l._id))!.verificationStatus).toBe('pending');

    const r = (await reporter.post('/api/reports').send(report(l._id)).expect(201)).body;
    expect((await owner.get(`/api/business/${id}/reports`)).body.total).toBe(0);
    await owner.post(`/api/business/${id}/reports/${r.id}/respond`).send({ message: 'We fixed the lift today.', resolved: true }).expect(404);
    await admin.patch(`/api/admin/reports/${r.id}`).send({ status: 'verified' }).expect(200);
    const seen = (await owner.get(`/api/business/${id}/reports`)).body;
    expect(seen.total).toBe(1);
    expect(JSON.stringify(seen)).not.toContain(reporter.email);
    await owner.post(`/api/business/${id}/reports/${r.id}/respond`).send({ message: 'We fixed the lift today.', resolved: true }).expect(200);
    expect((await reporter.get('/api/me/reports')).body.items[0]).toMatchObject({ status: 'resolved', businessResponse: { message: 'We fixed the lift today.' } });
    for (const p of ['dashboard', 'analytics', 'accessibility']) await owner.get(`/api/business/${id}/${p}`).expect(200);
    expect((await guest().get(`/api/businesses/${id}`).expect(200)).body).not.toHaveProperty('evidence');
  });
  it('keeps a new listing hidden until approval', async () => {
    const [owner, admin] = [await signUp('business'), await signUp('admin')];
    const { id } = (await owner.post('/api/business/claims').send({ ...claim(''), newPlace: { address: '5 New Road', city: 'Testville', lat: 28.6, lng: 77.2 } }).expect(201)).body;
    const b = (await Business.findById(id))!;
    await guest().get(`/api/locations/${b.locationId}`).expect(404);
    await admin.post(`/api/admin/claims/${id}`).send({ decision: 'approved', note: 'Checked.' }).expect(200);
    await guest().get(`/api/locations/${b.locationId}`).expect(200);
  });
});

describe('community and moderation', () => {
  it('posts, comments, likes, saves, flags and removes', async () => {
    const [a, b, admin] = [await signUp(), await signUp(), await signUp('admin')];
    const { id } = (await a.post('/api/community').send({ title: 'Quiet cafés in town', content: 'Which cafés are calm in the morning?', category: 'question' }).expect(201)).body;
    await a.post(`/api/community/${id}/like`).expect(403);
    expect((await b.post(`/api/community/${id}/like`).expect(200)).body).toEqual({ likes: 1, liked: true });
    await b.post(`/api/community/${id}/comments`).send({ content: 'Try the one by the river.' }).expect(201);
    await b.put(`/api/me/saved/posts/${id}`).expect(200);
    await b.delete(`/api/community/${id}`).expect(404);
    expect((await guest().get(`/api/community/${id}`)).body).toMatchObject({ likes: 1, comments: 1, thread: [{ content: 'Try the one by the river.' }] });
    expect((await guest().get('/api/community?sort=helpful')).body.items[0].id).toBe(id);

    await b.post('/api/flags').send({ targetType: 'post', targetId: id, reason: 'This is advertising' }).expect(201);
    await b.post('/api/flags').send({ targetType: 'post', targetId: id, reason: 'This is advertising' }).expect(409);
    const [flag] = (await admin.get('/api/admin/flags')).body.items;
    await admin.post(`/api/admin/flags/${flag.id}`).send({ decision: 'removed' }).expect(200);
    await guest().get(`/api/community/${id}`).expect(404);
  });
  it('allows one review for each person and place', async () => {
    const [a, b, l] = [await signUp(), await signUp(), await place()];
    const review = { rating: 5, reviewText: 'Level entrance and kind staff.' };
    const { id } = (await a.post(`/api/locations/${l._id}/reviews`).send(review).expect(201)).body;
    await a.post(`/api/locations/${l._id}/reviews`).send(review).expect(409);
    await b.post(`/api/locations/${l._id}/reviews`).send({ ...review, rating: 2 }).expect(201);
    expect((await guest().get(`/api/locations/${l._id}`)).body).toMatchObject({ ratingAverage: 3.5, ratingCount: 2 });
    await b.delete(`/api/locations/${l._id}/reviews/${id}`).expect(404);
  });
});

describe('administration', () => {
  it('manages places, merges duplicates and records everything', async () => {
    const [admin, a] = [await signUp('admin'), await signUp()];
    const fields = { name: 'Twin Museum', category: 'culture', address: '9 Long Road', city: 'Testville', lat: 28.61, lng: 77.21 };
    const one = (await admin.post('/api/admin/locations').send(fields).expect(201)).body, two = (await admin.post('/api/admin/locations').send(fields).expect(201)).body;
    expect((await admin.get('/api/admin/locations/duplicates')).body.groups.filter((g: any) => g[0].name === 'Twin Museum')).toHaveLength(1);
    await a.post('/api/reports').send(report(two.id)).expect(201);
    await admin.post(`/api/admin/locations/${one.id}/merge`).send({ duplicateId: two.id }).expect(200);
    expect(await Report.countDocuments({ locationId: one.id })).toBe(1);
    await guest().get(`/api/locations/${two.id}`).expect(404);
    await admin.patch(`/api/admin/locations/${one.id}`).send({ limitations: ['Heavy front door'] }).expect(200);
    expect((await guest().get(`/api/locations/${one.id}`)).body.markerStatus).toBe('partial');
    expect((await admin.get('/api/admin/audit')).body.items.map((x: any) => x.action)).toEqual(expect.arrayContaining(['admin.location_merge', 'admin.location_create']));
    await admin.get('/api/admin/overview').expect(200);
    await admin.get('/api/admin/analytics').expect(200);
  });
  it('cannot verify a place without information, or change its own role', async () => {
    const admin = await signUp('admin'), l = await place();
    await admin.post(`/api/admin/verifications/${l._id}`).send({ outcome: 'verified', evidence: 'Looks fine to me overall.' }).expect(422);
    await admin.patch(`/api/admin/users/${admin.id}`).send({ role: 'user' }).expect(403);
  });
  it('receives contact messages', async () => {
    const admin = await signUp('admin');
    await guest().post('/api/contact').send({ name: 'Ann', email: 'ann@test.example', topic: 'support', message: 'I need help with my account.' }).expect(201);
    const [m] = (await admin.get('/api/admin/messages')).body.items;
    await admin.post(`/api/admin/messages/${m._id}/handled`).expect(200);
    expect((await admin.get('/api/admin/messages')).body.total).toBe(0);
  });
});
