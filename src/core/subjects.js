import { readdir } from 'node:fs/promises';

const CODE = /^[A-Z]{3,5}\d{3}$/;
export const OTHER = { code: 'OTHER', name: 'Other' };

// "MTCF114 Calculus for Computing I" -> { code: 'MTCF114', name: 'Calculus for Computing I' }
export function parseSubjectFolder(folderName) {
  const [first, ...rest] = folderName.split(' ');
  if (CODE.test(first) && rest.length) return { code: first, name: rest.join(' ') };
  if (CODE.test(first)) return { code: first, name: first };
  return { code: folderName, name: folderName };
}

// Reads course folders. A missing folder (e.g. OneDrive offline) yields just "Other".
export async function listSubjects(dir) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [OTHER];
  }
  const subjects = entries
    .filter((e) => e.isDirectory())
    .map((e) => parseSubjectFolder(e.name))
    .sort((a, b) => a.code.localeCompare(b.code));
  return [...subjects, OTHER];
}
