/** Parse a single unambiguous odometer-sized value from OCR text. */
export function parseOdometerText(text: string): number | null {
  const values = new Set<number>();
  for (const line of text.split(/\\r?\\n/)) {
    const matches = line.match(/\\d{1,3}(?:[ ,.]\\d{3})+|\\d{4,8}/g) || [];
    for (const raw of matches) {
      const digits = raw.replace(/\\D/g, '');
      if (digits.length >= 4 && digits.length <= 8) values.add(Number(digits));
    }
  }
  return values.size === 1 ? [...values][0] : null;
}
