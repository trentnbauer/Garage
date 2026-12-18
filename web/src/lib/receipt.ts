export type ReceiptItem = { name: string; qty: number; cost: number; selected: boolean };
const money = (s: string) => { const m = s.match(/\$\s*([\d,]+\.\d{2})/); return m ? Number(m[1].replace(/,/g, '')) : null; };
// Totals and tax lines, wherever the receipt puts the word: "Item total - ex GST", "Invoice amount (inc GST)".
const summary = /^(subtotal|grand total|total|gst|tax|payment|discount|amount due)\b|\b(item|invoice|sub|grand) ?total\b|\binvoice amount\b|\b(amount|balance) due\b|\b(ex|inc|incl)\.? gst\b/i;
type Ask = (req: { prompt: string; json?: boolean; temperature?: number }) => Promise<{ text?: string; error?: string }>;
/** A receipt's line items. ai: when the receipt's layout isn't one Garage knows and nothing is found, AI reads the text instead. */
export async function receiptItems(file: File, ai?: Ask): Promise<ReceiptItem[]> {
  const rows: ReceiptItem[] = [];
  const parse = async (text: string) => { const r = parseLines(text); return r.length || !ai || !text.trim() ? r : aiReceipt(text, ai); };
  const add = (name: string, qty: number, total: number) => { if (name && !summary.test(name)) rows.push({ name, qty, cost: Math.round(total / qty * 100) / 100, selected: true }); };
  if (/\.eml$/i.test(file.name)) {
    const url = 'https://cdn.jsdelivr.net/npm/postal-mime@2.4.3/+esm';
    const { default: PostalMime } = await import(/* @vite-ignore */ url);
    const mail = await PostalMime.parse(await file.arrayBuffer());
    if (mail.html) {
      const template = document.createElement('template');
      template.innerHTML = mail.html;
      for (const tr of template.content.querySelectorAll('tr')) {
        const name = tr.querySelector('.product-name')?.textContent?.trim();
        const qty = Number(tr.querySelector('.item-qty')?.textContent?.trim()) || 1;
        const price = money(tr.querySelector('.item-price')?.textContent || '');
        if (name && price !== null) add(name, qty, price);
        else if (tr.classList.contains('shipping')) { const p = money(tr.textContent || ''); if (p !== null) add('Shipping & Handling', 1, p); }
      }
      if (rows.length) return rows;
      return parse(template.content.textContent || '');
    }
    return parse(mail.text || '');
  }
  if (/\.pdf$/i.test(file.name)) {
    const { readPages } = await import('./manual');
    return parse((await readPages(file, () => {}, true)).join('\n'));
  }
  if (file.type.startsWith('image/')) {
    return parse(await ocrImage(file));
  }
  throw new Error('Use an email (.eml), PDF or receipt image.');
}
function parseLines(text: string): ReceiptItem[] {
  if (/Autobarn/i.test(text) && /SKU Code:/i.test(text)) {
    const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean), items: ReceiptItem[] = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(.+?)\s+\$([\d,]+\.\d{2})$/);
      if (!m || summary.test(m[1])) continue;
      const next = lines.slice(i + 1, i + 5), sku = next.findIndex(x => /SKU Code:/i.test(x));
      if (sku < 0) continue;
      const q = next.join(' ').match(/Qty:\s*(\d+)/i);
      const suffix = next.slice(0, sku).filter(x => !/Qty:/i.test(x)).join(' ');
      items.push({ name: [m[1], suffix].filter(Boolean).join(' '), qty: Number(q?.[1] || 1), cost: Number(m[2].replace(/,/g, '')), selected: true });
    }
    if (items.length) return items;
  }
  return text.split(/\r?\n/).flatMap(line => {
    const m = line.trim().match(/^(.+?)\s+\$?([\d,]+\.\d{2})\s*$/);
    if (!m || summary.test(m[1])) return [];
    return [{ name: m[1].trim(), qty: 1, cost: Number(m[2].replace(/,/g, '')), selected: true }];
  });
}

/** AI reads the items off a receipt. An item is kept only if its price is printed on the receipt, so nothing is made up; totals and tax lines are dropped. */
export async function aiReceipt(text: string, ai: Ask): Promise<ReceiptItem[]> {
  const r = await ai({ json: true, temperature: 0, prompt: `List the items bought on this receipt. Leave out subtotals, totals, tax, payments and discounts. price is the line's total exactly as printed. Reply with JSON only:\n{"items": [{"name": "Oil filter Z386", "qty": 1, "price": "12.95"}]}\n\n--- RECEIPT ---\n${text.slice(0, 12000)}\n--- END ---` });
  if (r.error) throw new Error(r.error);
  const m = (r.text || '').match(/\{[\s\S]*\}/); let data: { items?: unknown };
  try { data = JSON.parse(m ? m[0] : ''); } catch { return []; }
  const printed = new Set((text.match(/\d[\d,]*\.\d{2}/g) || []).map(n => n.replace(/,/g, '')));
  return (Array.isArray(data.items) ? data.items : []).flatMap((x: Record<string, unknown>) => {
    const name = String(x?.name ?? '').trim(), price = String(x?.price ?? '').replace(/[^\d.]/g, ''), qty = Math.max(1, Math.round(+(x?.qty as number) || 1));
    if (!name || name.length > 80 || summary.test(name) || !printed.has((+price).toFixed(2))) return [];
    return [{ name, qty, cost: Math.round((+price / qty) * 100) / 100, selected: true }];
  });
}

let noServerOcr = false;
/** Reads the text in an image on the server. null when it can't (no OCR there, offline, the demo), so the browser reads it instead. */
export async function serverOcr(img: Blob): Promise<string | null> {
  if (noServerOcr) return null;
  try {
    const image = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(img); });
    const r = await fetch('/api/ocr', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image }), credentials: 'same-origin' });
    if (r.status === 501 || r.status === 404) noServerOcr = true; // not installed, or an older server: stop asking
    return r.ok ? String((await r.json()).text || '') : null;
  } catch { return null; }
}

/** The text in a photo: read on the server, else in the browser (Tesseract loads only when needed). */
export async function ocrImage(file: Blob): Promise<string> {
  const small = file instanceof File ? await (await import('./files.ts')).shrink(file, 2400, 0.9).catch(() => file) : file; // a phone photo can be over the server's 5 MB limit
  const got = await serverOcr(small);
  if (got != null) return got;
  const url = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
  const mod = await import(/* @vite-ignore */ url);
  const worker = await (mod.createWorker ?? mod.default?.createWorker)('eng');
  try { return (await worker.recognize(file)).data.text; } finally { await worker.terminate(); }
}
