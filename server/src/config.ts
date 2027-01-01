import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Works from src/ in development and from any depth of dist/ in production.
let dir = path.dirname(fileURLToPath(import.meta.url));
while (!existsSync(path.join(dir, 'package.json'))) dir = path.dirname(dir);
export const serverRoot = dir;
dotenv.config({ path: path.join(serverRoot, '.env'), quiet: true });

const optional = z.string().trim().optional().transform((v) => v || undefined);
const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4100),
  MONGO_URI: z.string().default('mongodb://127.0.0.1:27017/everyone'),
  CLIENT_URL: z.string().url().default('http://localhost:5180'),
  EXTRA_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.coerce.number().default(0),
  COOKIE_SECURE: optional,
  DATA_KEY: optional,
  DATA_KEYS_OLD: z.string().default(''),
  SESSION_DAYS: z.coerce.number().default(14),
  SERVE_CLIENT: bool,
  LOG_LEVEL: z.string().default('info'),

  AI_PROVIDER: z.enum(['auto', 'anthropic', 'ollama', 'none']).default('auto'),
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: z.string().default('claude-opus-5-6'),
  OLLAMA_URL: optional,
  OLLAMA_MODEL: z.string().default('llama3.2'),
  OLLAMA_VISION_MODEL: z.string().default('llama3.2-vision'),

  SMTP_URL: optional,
  MAIL_FROM: z.string().default('EVERYONE <no-reply@everyone.invalid>'),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,

  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,

  OPENROUTESERVICE_API_KEY: optional,
  NOMINATIM_URL: z.string().default('https://nominatim.openstreetmap.org'),
  OVERPASS_URL: z.string().default('https://overpass-api.de/api/interpreter'),
  OSRM_FOOT_URL: z.string().default('https://routing.openstreetmap.de/routed-foot'),
  OVERPASS_DAILY_LIMIT: z.coerce.number().int().min(0).default(100),
  HTTP_USER_AGENT: z.string().default('everyone-accessibility-app/1.0'),

  DEFAULT_CITY: z.string().default('New Delhi'),
  DEFAULT_LAT: z.coerce.number().default(28.6304),
  DEFAULT_LNG: z.coerce.number().default(77.2177),
  SEED_DEMO_PASSWORD: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n' + z.prettifyError(parsed.error));
  process.exit(1);
}
export const config = parsed.data;
export const isProd = config.NODE_ENV === 'production';
export const isTest = config.NODE_ENV === 'test';
export const varDir = path.join(serverRoot, 'var');
export const uploadDir = path.join(varDir, 'uploads');
export const allowedOrigins = [config.CLIENT_URL, ...config.EXTRA_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)];
/** Secure cookies follow the public URL, so a local http deployment still works. */
export const secureCookies = config.COOKIE_SECURE ? config.COOKIE_SECURE === 'true' : config.CLIENT_URL.startsWith('https://');
export const googleEnabled = Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
export const cloudinaryEnabled = Boolean(config.CLOUDINARY_CLOUD_NAME && config.CLOUDINARY_API_KEY && config.CLOUDINARY_API_SECRET);
