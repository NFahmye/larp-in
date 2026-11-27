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
  // Keep the damaged file so nothing is silently lost.
  await rename(filePath, path.join(path.dirname(filePath), 'history.json.bak'));
  return [];
}

async function writeAtomic(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await rename(tmp, filePath);
}

export async function appendRound(filePath, round) {
  const rounds = await loadHistory(filePath);
  rounds.push(round);
  await writeAtomic(filePath, rounds);
}
