import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';

// Round = { id, subject, mode, startedAt, endedAt, focusMs, distractedMs, completed, broken }

export async function loadHistory(filePath) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) return data;
  } catch {
    // fall through to backup
  }
  // Keep the damaged file (timestamped, so older backups survive).
  const bak = path.join(path.dirname(filePath), `history.json.${Date.now()}-${process.pid}-${++seq}.bak`);
  try {
    await rename(filePath, bak);
  } catch {
    // Locked by OneDrive/antivirus: leave it in place, start empty this time.
  }
  return [];
}

let seq = 0;
const queues = new Map();

async function writeAtomic(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}-${++seq}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await rename(tmp, filePath);
}

// Saves for one file run one at a time, so overlapping saves never lose a round.
export function appendRound(filePath, round) {
  const prev = queues.get(filePath) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const rounds = await loadHistory(filePath);
    rounds.push(round);
    await writeAtomic(filePath, rounds);
  });
  queues.set(filePath, next);
  return next;
}
