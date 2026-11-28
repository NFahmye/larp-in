const MIN_LEN = 6;

// Which study item is this window showing? Longest matching name wins,
// so "Chapter 6-10" beats "Chapter 6-1".
export function matchItem(title, items) {
  if (typeof title !== 'string' || !title) return null;
  const t = title.toLowerCase();
  let best = null;
  let bestLen = 0;
  for (const it of items) {
    const raw = it.fileName.replace(/\.[^.]+$/, '');
    for (const cand of [raw, it.autoName]) {
      if (!cand || cand.length < MIN_LEN || cand.length <= bestLen) continue;
      if (t.includes(cand.toLowerCase())) {
        best = it.id;
        bestLen = cand.length;
      }
    }
  }
  return best;
}
