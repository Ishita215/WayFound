// Compresses the original 300 PNG frames into a small WebP sequence for the homepage.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'client/public/frames');
const STEP = 2;
await mkdir(out, { recursive: true });
const frames = (await readdir(root)).filter((f) => /^male\d{4}\.png$/.test(f)).sort().filter((_, i) => i % STEP === 0);
let total = 0;
const queue = frames.map((f, i) => [f, i]);
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = queue.shift()); ) {
    const [file, i] = job;
    const info = await sharp(path.join(root, file)).resize({ width: 1920 }).webp({ quality: 72, alphaQuality: 80 })
      .toFile(path.join(out, `${String(i).padStart(3, '0')}.webp`));
    total += info.size;
  }
}));
console.log(`${frames.length} frames, ${(total / 1e6).toFixed(1)} MB`);
