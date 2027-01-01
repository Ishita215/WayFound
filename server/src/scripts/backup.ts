// Saves a compressed copy of the database to server/var/backups and keeps the newest 14. Needs MongoDB's `mongodump`.
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config, varDir } from '../config.ts';

const dir = path.join(varDir, 'backups'), file = path.join(dir, `everyone-${new Date().toISOString().replace(/[:.]/g, '-')}.archive.gz`), settings = path.join(dir, `.dump-${process.pid}.yaml`);
await mkdir(dir, { recursive: true, mode: 0o700 });
try {
  // The address can hold a password, so it goes in a private file instead of the command line.
  await writeFile(settings, `uri: ${JSON.stringify(config.MONGO_URI)}\n`, { mode: 0o600 });
  const r = spawnSync('mongodump', [`--config=${settings}`, `--archive=${file}`, '--gzip', '--quiet'], { stdio: 'inherit' });
  if (r.error || r.status !== 0) { await rm(file, { force: true }); console.error(r.error ? 'mongodump was not found. Install the MongoDB Database Tools.' : 'The backup failed.'); process.exitCode = 1; }
  else {
    await chmod(file, 0o600);
    const old = (await readdir(dir)).filter((f) => /^everyone-.*\.archive\.gz$/.test(f)).sort().slice(0, -14);
    await Promise.all(old.map((f) => rm(path.join(dir, f))));
    console.log(`Saved ${file}\nKeep DATA_KEY somewhere else: private details in this copy cannot be opened without it.`);
  }
} finally { await rm(settings, { force: true }); }
