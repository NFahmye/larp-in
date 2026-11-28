import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseSubjectFolder } from './subjects.js';

const LECTURE = /lecture notes|nota kuliah/i;
const PREP = /exam prep/i;
const EXT = /\.(pdf|pptx?|docx?)$/i;

export function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function tidyName(fileName) {
  let s = fileName.replace(/\.[^.]+$/, '');
  s = s.replace(/_[0-9a-f]{32}$/i, '');
  let prev;
  do {
    prev = s;
    s = s.replace(/\s*\(\d+\)$/, '').replace(/\s+copy$/i, '').trim();
  } while (s !== prev);
  s = s.replace(/^[A-Z]{3,5}\d{3}\s*-\s*/, '');
  return s.trim();
}

async function dirs(p) {
  try {
    return (await readdir(p, { withFileTypes: true })).filter((e) => e.isDirectory());
  } catch {
    return [];
  }
}

async function filesUnder(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries) {
    if (e.name.startsWith('~$') || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesUnder(full)));
    else if (e.isFile() && EXT.test(e.name)) out.push(full);
  }
  return out;
}

// Item = { id, subject, kind: 'lecture'|'prep', fileName, path, autoName }
export async function scanItems(classDir) {
  const items = [];
  for (const subj of await dirs(classDir)) {
    const { code } = parseSubjectFolder(subj.name);
    const subjDir = path.join(classDir, subj.name);
    for (const sub of await dirs(subjDir)) {
      const kind = LECTURE.test(sub.name) ? 'lecture' : PREP.test(sub.name) ? 'prep' : null;
      if (!kind) continue;
      for (const full of await filesUnder(path.join(subjDir, sub.name))) {
        const fileName = path.basename(full);
        items.push({
          id: path.relative(classDir, full).split(path.sep).join('/'),
          subject: code,
          kind,
          fileName,
          path: full,
          autoName: tidyName(fileName),
        });
      }
    }
  }
  const kindRank = { lecture: 0, prep: 1 };
  return items.sort((a, b) =>
    a.subject.localeCompare(b.subject) || kindRank[a.kind] - kindRank[b.kind] || naturalCompare(a.autoName, b.autoName));
}
