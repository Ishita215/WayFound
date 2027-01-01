import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { cloudinaryEnabled, config, uploadDir } from '../config.ts';
import { HttpError } from '../lib/http.ts';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 5, fields: 30 } });

/**
 * Decodes and re-encodes every photo. That proves it is an image, removes anything appended to it, and
 * drops metadata such as GPS position.
 */
export async function normaliseImage(buffer: Buffer, size = 1600): Promise<Buffer> {
  try {
    const img = sharp(buffer, { limitInputPixels: 50_000_000 });
    const { format } = await img.metadata();
    if (!format || !['jpeg', 'png', 'webp', 'heif', 'avif'].includes(format)) throw new Error('format');
    return await img.rotate().resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    const message = 'Photos must be JPEG, PNG, WebP or AVIF images.';
    throw new HttpError(422, message, { images: message });
  }
}

export async function storeImage(buffer: Buffer, size?: number): Promise<string> {
  const data = await normaliseImage(buffer, size);
  if (cloudinaryEnabled) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'everyone';
    const signature = createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${config.CLOUDINARY_API_SECRET}`).digest('hex');
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array(data)], { type: 'image/webp' }));
    form.set('api_key', config.CLOUDINARY_API_KEY!);
    form.set('timestamp', String(timestamp));
    form.set('folder', folder);
    form.set('signature', signature);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${config.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new HttpError(502, 'The photo could not be stored. Please try again.');
    return ((await res.json()) as { secure_url: string }).secure_url;
  }
  await mkdir(uploadDir, { recursive: true });
  const name = `${randomUUID()}.webp`;
  await writeFile(path.join(uploadDir, name), data);
  return `/uploads/${name}`;
}

export async function storeImages(files: Express.Multer.File[] | undefined, alts: string[] = []) {
  return Promise.all((files ?? []).map(async (f, i) => ({ url: await storeImage(f.buffer), alt: (alts[i] ?? '').slice(0, 200) })));
}
