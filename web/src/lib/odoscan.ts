import { ocrImage } from './receipt.ts';
import { dataUrl, shrink } from './files.ts';

type Ask = (req: { prompt: string; json?: boolean; temperature?: number; image?: string }) => Promise<{ text?: string; error?: string }>;

export type OdometerScan = { reading: number; method: 'OCR' | 'AI' };

/** OCR is accepted only when it finds one unambiguous odometer-sized number. */
export function parseOdometerText(text: string): number | null {
  const values = new Set<number>();
  for (const line of text.split(/\r?\n/)) {
    const matches = line.match(/\d{1,3}(?:[ ,.]\d{3})+|\d{4,8}/g) || [];
    for (const raw of matches) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length >= 4 && digits.length <= 8) values.add(Number(digits));
    }
  }
  return values.size === 1 ? [...values][0] : null;
}

/** Read an odometer. Ambiguous OCR falls back to image-capable AI; no value is guessed. */
export async function scanOdometer(file: File, ai: Ask, aiEnabled: boolean): Promise<OdometerScan> {
  const text = await ocrImage(file).catch(() => '');
  const reading = parseOdometerText(text);
  if (reading != null) return { reading, method: 'OCR' };
  if (!aiEnabled) throw new Error(text ? 'The photo was unclear. Turn on AI help or enter the reading manually.' : 'Couldn’t read the photo. Enter the reading manually.');
  const image = await shrink(file, 1280, 0.8).then(dataUrl);
  const r = await ai({ json: true, temperature: 0, image, prompt: 'Read the odometer display in this vehicle photo. Return JSON only in this exact shape: {"odometer": 123456}. Return {"odometer": null} if the odometer digits are not clearly readable. Read the main distance odometer, not the trip meter, clock, fuel gauge, or other numbers. Do not infer missing digits or guess.' });
  if (r.error) throw new Error(r.error);
  let value: unknown;
  try { value = JSON.parse((r.text || '').match(/\{[\s\S]*\}/)?.[0] || '').odometer; } catch { value = null; }
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,8}$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < 0 || n >= 100_000_000) throw new Error('AI couldn’t read the odometer clearly. Enter the reading manually.');
  return { reading: n, method: 'AI' };
}
