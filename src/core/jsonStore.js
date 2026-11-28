import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';

let seq = 0;

// A small JSON file store: safe against corrupt files and overlapping writes.
export function createJsonStore(filePath, empty, isValid) {
  let queue = Promise.resolve();

  async function load() {
    let text;
    try {
      text = await readFile(filePath, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return empty();
      throw e;
    }
    try {
      const v = JSON.parse(text);
      if (isValid(v)) return v;
    } catch {
      // fall through to backup
    }
    const base = path.basename(filePath, '.json');
    const bak = path.join(path.dirname(filePath), `${base}.${Date.now()}-${process.pid}-${++seq}.bak`);
    try {
      await rename(filePath, bak);
    } catch {
      // locked (OneDrive/antivirus): leave it, start empty this time
    }
    return empty();
  }

  async function write(value) {
    await mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}-${++seq}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
    await rename(tmp, filePath);
  }

  function update(fn) {
    const next = queue.catch(() => {}).then(async () => {
      const value = fn(await load());
      await write(value);
      return value;
    });
    queue = next;
    return next;
  }

  return { load, update };
}
