// Optional break suggestions. Never enforced, never screen-based.
export const TIPS = {
  short: [
    'Stand up and stretch your arms and back.',
    '20-20-20: look at something 20 feet away for 20 seconds.',
    'Drink a glass of water.',
    'Try a few slow breaths: in for 4, hold for 7, out for 8.',
    'Walk to a window and look outside.',
    'Tidy your desk for the next round.',
  ],
  long: [
    'Take a short walk, even just around the room or corridor.',
    'Grab a light snack.',
    'Have a quick chat with someone.',
    'Lie down and close your eyes for a few minutes.',
    'Put on a song you like and just listen.',
  ],
};

export function pickTip(kind, previous, rand = Math.random) {
  const list = TIPS[kind] ?? TIPS.short;
  const pool = list.length > 1 ? list.filter((t) => t !== previous) : list;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
