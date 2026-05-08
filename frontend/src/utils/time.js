// Replacement for moment().fromNow(). ~20 LOC, zero deps.
const UNITS = [
  { ms: 60_000, name: 'minute' },
  { ms: 3_600_000, name: 'hour' },
  { ms: 86_400_000, name: 'day' },
  { ms: 2_592_000_000, name: 'month' },
  { ms: 31_536_000_000, name: 'year' },
];

export function fromNow(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return 'just now';
  let chosen = UNITS[0];
  for (const u of UNITS) {
    if (diff >= u.ms) chosen = u;
  }
  const value = Math.floor(diff / chosen.ms);
  return `${value} ${chosen.name}${value === 1 ? '' : 's'} ago`;
}

export function truncate(str, max) {
  if (!str || str.length <= max) return str || '';
  return str.slice(0, max - 1).trimEnd() + '…';
}
