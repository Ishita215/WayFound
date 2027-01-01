import mongoose from 'mongoose';
import { isSealed, open, seal } from '../lib/vault.ts';
import { SEALED_PATHS, User } from '../models/index.ts';

const at = (o: any, p: string) => p.split('.').reduce((x, k) => x?.[k], o);

/** Runs before the API accepts requests. Stops if the key is wrong, and seals details saved by earlier versions. */
export async function preparePrivateData() {
  const users = User.collection, meta = mongoose.connection.collection<{ _id: string; sample?: string }>('meta');
  const mark = await meta.findOne({ _id: 'private-data' });
  if (mark?.sample) return void open(mark.sample, 'meta');
  let sealed = 0;
  for await (const u of users.find({})) {
    const set: Record<string, string> = {};
    for (const p of SEALED_PATHS) {
      const v = at(u, p);
      if (isSealed(v)) open(v, p);
      else if (v != null) set[p] = seal(v, p);
    }
    if (Object.keys(set).length) { await users.updateOne({ _id: u._id }, { $set: set }); sealed++; }
  }
  await meta.updateOne({ _id: 'private-data' }, { $set: { sample: seal('ok', 'meta') } }, { upsert: true });
  return sealed;
}
