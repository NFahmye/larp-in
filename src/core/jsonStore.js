import * as realFs from 'node:fs/promises';
import path from 'node:path';

let seq = 0;

// A small JSON file store: safe against corrupt files and overlapping writes.
// `fsOps` is only for tests (simulating a locked file).
export function createJsonStore(filePath, empty, isValid, fsOps = realFs) {
  const { readFile, writeFile, rename, mkdir, copyFile } = fsOps;
  let queue = Promise.resolve();
  // Set when a damaged file could not be backed up: writing would destroy it.
  let unsafe = false;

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
      unsafe = false;
    } catch {
      try {
        await copyFile(filePath, bak); // locked against moving: copy it instead
        unsafe = false;
      } catch {
        unsafe = true; // can't back it up; never overwrite it
      }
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
      const current = await load();
      if (unsafe) throw new Error(`No backup could be made of damaged ${path.basename(filePath)}, so it was not overwritten.`);
      const value = fn(current);
      await write(value);
      return value;
    });
    queue = next;
    return next;
  }

  return { load, update };
}
