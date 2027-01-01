import mongoose from 'mongoose';
import { aiStatus } from './ai/provider.ts';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { logger } from './lib/logger.ts';
import './models/index.ts';

mongoose.set('strictQuery', true);
try {
  await mongoose.connect(config.MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
  await mongoose.syncIndexes();
} catch (err) {
  logger.fatal({ err: String(err) }, 'Could not connect to MongoDB. Is it running, and is MONGO_URI correct?');
  process.exit(1);
}
const server = createApp().listen(config.PORT, () => logger.info({ port: config.PORT, ai: aiStatus() }, 'EVERYONE API is ready'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
