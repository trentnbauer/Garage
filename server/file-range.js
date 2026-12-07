// A single HTTP byte range. Ignore unsupported units, malformed ranges and multiple ranges.
export function fileRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() || '');
  if (!match || (!match[1] && !match[2])) return null;
  const length = BigInt(size);
  const first = match[1] ? BigInt(match[1]) : null;
  const last = match[2] ? BigInt(match[2]) : null;
  if (first !== null && last !== null && first > last) return null;
  if (!length || (first !== null && first >= length) || (first === null && last === 0n)) return { unsatisfiable: true };
  const start = first ?? (last < length ? length - last : 0n);
  const end = first !== null && last !== null && last < length ? last : length - 1n;
  return { start: Number(start), end: Number(end) };
}
