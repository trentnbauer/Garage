/** Parse a single unambiguous odometer-sized value from OCR text. */
export function parseOdometerText(text: string): number | null {
  const values: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    // Treat only three-digit groups as thousands separators. Other numeric
    // fragments (trip meters, dates, etc.) remain separate and make the line
    // ambiguous rather than being silently ignored.
    const matches = line.match(/\d+(?:[ ,. ]\d{3})*/g) || [];
    for (const raw of matches) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length < 4 || digits.length > 8) return null;
      values.push(Number(digits));
    }
  }
  return values.length === 1 ? values[0] : null;
}
