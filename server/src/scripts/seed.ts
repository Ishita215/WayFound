// Loads real places from OpenStreetMap, plus clearly labelled demo accounts and one made-up sample place.
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { config, isProd } from '../config.ts';
import { Business, Location, Post, Report, Review, User } from '../models/index.ts';
import { loadArea } from '../services/osm.ts';
import { refreshBarriers, refreshRating } from '../services/places.ts';

if (isProd) { console.error('The seed creates demo accounts and does not run in production.'); process.exit(1); }
await mongoose.connect(config.MONGO_URI);
await mongoose.syncIndexes();

const { DEFAULT_LAT: lat, DEFAULT_LNG: lng, DEFAULT_CITY: city } = config;
if (process.argv.includes('--offline')) console.log('Skipping OpenStreetMap.');
else {
  try {
    let r, n = 0;
    do { r = await loadArea([lng - 0.04, lat - 0.04, lng + 0.04, lat + 0.04]); n += r.imported; } while (r.done < r.total);
    console.log(n ? `Loaded ${n} places around ${city} from OpenStreetMap.` : `Places around ${city} are already loaded.`);
  } catch { console.warn('OpenStreetMap did not answer. Run the seed again later, or load places from the map.'); }
}

if (!config.SEED_DEMO_PASSWORD) console.log('Set SEED_DEMO_PASSWORD in server/.env to create demo accounts.');
else {
  const passwordHash = await bcrypt.hash(config.SEED_DEMO_PASSWORD, 12);
  const account = async (key: string, name: string, role: string) => (await User.findOneAndUpdate(
    { email: `${key}@demo.example` }, { $set: { passwordHash }, $setOnInsert: { name, role, emailVerified: true, onboardingCompleted: true, isDemo: true, status: 'active' } }, { upsert: true, returnDocument: 'after' }))!;
  const [member, owner, admin] = [await account('member', 'Demo Member', 'user'), await account('business', 'Demo Business', 'business'), await account('admin', 'Demo Admin', 'admin')];

  let sample = await Location.findOne({ source: 'sample' });
  if (!sample) {
    const now = new Date();
    sample = await Location.create({
      name: 'Sample Café (demo listing)', category: 'cafe', source: 'sample', isDemo: true, city, address: `Not a real place, ${city}`, lastUpdated: now,
      description: 'A made-up listing that shows how a page looks once people have contributed. Nothing here describes a real café.',
      coordinates: { type: 'Point', coordinates: [lng + 0.003, lat + 0.002] }, openingHours: 'Mo-Su 08:00-22:00',
      accessibilityFeatures: [['step_free_entrance', 'available'], ['wheelchair_entrance', 'available'], ['accessible_washroom', 'not_available', 'The washroom is up four steps'], ['elevator', 'available'], ['accessible_parking', 'available'], ['accessible_seating', 'available']]
        .map(([key, status, note]) => ({ key, status, note, source: 'sample', updatedAt: now })) as any,
    });
    await Business.create({ ownerId: owner._id, locationId: sample._id, businessName: sample.name, businessCategory: 'cafe', description: sample.description, evidence: 'Created by the demo seed.', verificationStatus: 'approved', decidedBy: admin._id, decidedAt: now, decisionNote: 'Demo' });
    await Report.create([
      { submittedBy: member._id, locationId: sample._id, category: 'broken_elevator', description: 'Demo report: the lift to the first floor has been out of order since the morning.', observedAt: now, severity: 'high', impact: ['wheelchair', 'mobility'], status: 'action_required', statusHistory: [{ status: 'submitted', byRole: 'reporter' }, { status: 'action_required', note: 'Demo decision.', byRole: 'reviewer' }], isDemo: true },
      { submittedBy: member._id, locationId: sample._id, category: 'blocked_pathway', description: 'Demo report: delivery boxes are blocking the ramp beside the front door.', observedAt: now, severity: 'medium', impact: ['wheelchair', 'stroller'], status: 'submitted', statusHistory: [{ status: 'submitted', byRole: 'reporter' }], isDemo: true },
    ]);
    await Review.create({ userId: member._id, locationId: sample._id, rating: 4, reviewText: 'Demo review: easy to get in, and staff moved a chair without being asked.', accessibilityExperience: 'Demo: the washroom was not usable with a wheelchair.', isDemo: true });
    await Post.create({ userId: member._id, title: 'Demo post: how do you check a lift before you travel?', content: 'This is a demo post, so the community page is not blank on a new installation. Real posts replace it over time.', category: 'question', isDemo: true });
    await refreshBarriers(sample._id);
    await refreshRating(sample._id);
  }
  console.log('Demo accounts: member@demo.example, business@demo.example, admin@demo.example (password: SEED_DEMO_PASSWORD in server/.env).');
}
await mongoose.disconnect();
