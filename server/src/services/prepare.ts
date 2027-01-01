import { wordsOf } from '../lib/words.ts';
import { Location } from '../models/index.ts';

/** Gives places saved by an earlier version the fields that search needs. Does nothing once they all have them. */
export async function prepareSearch() {
  let writes: any[] = [], n = 0;
  const save = async () => { if (writes.length) await Location.bulkWrite(writes, { ordered: false, timestamps: false }); n += writes.length; writes = []; };
  for await (const l of Location.find({ words: { $in: [null, []] } }).select('name address city category accessibilityFeatures').lean().cursor()) {
    writes.push({ updateOne: { filter: { _id: l._id }, update: { $set: { words: wordsOf(l), known: l.accessibilityFeatures.filter((f) => f.status !== 'unknown').length } } } });
    if (writes.length >= 1000) await save();
  }
  await save();
  return n;
}
