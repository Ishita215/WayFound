import mongoose from 'mongoose';
import { aiStatus } from './ai/provider.ts';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { logger } from './lib/logger.ts';
import './models/index.ts';
import { prepareSearch } from './services/prepare.ts';
import { preparePrivateData } from './services/privacy.ts';

mongoose.set('strictQuery', true);
try {
  await mongoose.connect(config.MONGO_URI, {
    serverSelectionTimeoutMS: 10_000,
    // A save counts only once it is on disk, and on most copies when the database has several.
    writeConcern: { w: 'majority', journal: true },
  });
  await mongoose.syncIndexes();
} catch (err) {
  logger.fatal({ err: String(err) }, 'Could not connect to MongoDB. Is it running, and is MONGO_URI correct?');
  process.exit(1);
}
try {
  const sealed = await preparePrivateData();
await prepareSearch();
  if (sealed) logger.info({ accounts: sealed }, 'Encrypted private details saved by an earlier version');
} catch (err) {
  logger.fatal({ err: String(err) }, 'Private details could not be opened, so the API did not start');
  process.exit(1);
}
const server = createApp().listen(config.PORT, () => logger.info({ port: config.PORT, ai: aiStatus() }, 'EVERYONE API is ready'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
