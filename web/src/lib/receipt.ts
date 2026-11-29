export type ReceiptItem = { name: string; qty: number; cost: number; selected: boolean };
const money = (s: string) => { const m = s.match(/\\$\\s*([\\d,]+\\.\\d{2})/); return m ? Number(m[1].replace(/,/g, '')) : null; };
const summary = /^(subtotal|grand total|total|gst|tax|payment|discount|amount due)\\b/i;
export async function receiptItems(file: File): Promise<ReceiptItem[]> {
  const rows: ReceiptItem[] = [];
  const add = (name: string, qty: number, total: number) => { if (name && !summary.test(name)) rows.push({ name, qty, cost: Math.round(total / qty * 100) / 100, selected: true }); };
  if (/\\.eml$/i.test(file.name)) {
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
      return parseLines(template.content.textContent || '');
    }
    return parseLines(mail.text || '');
  }
  if (/\\.pdf$/i.test(file.name)) {
    const { readPages } = await import('./manual');
    return parseLines((await readPages(file, () => {}, true)).join('\\n'));
  }
  if (file.type.startsWith('image/')) {
    const url = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
    const mod = await import(/* @vite-ignore */ url);
    const worker = await (mod.createWorker ?? mod.default?.createWorker)('eng');
    try { return parseLines((await worker.recognize(file)).data.text); } finally { await worker.terminate(); }
  }
  throw new Error('Use an email (.eml), PDF or receipt image.');
}
function parseLines(text: string): ReceiptItem[] {
  if (/Autobarn/i.test(text) && /SKU Code:/i.test(text)) {
    const lines = text.split(/\\r?\\n/).map(x => x.trim()).filter(Boolean), items: ReceiptItem[] = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(.+?)\\s+\\$([\\d,]+\\.\\d{2})$/);
      if (!m || summary.test(m[1])) continue;
      const next = lines.slice(i + 1, i + 5), sku = next.findIndex(x => /SKU Code:/i.test(x));
      if (sku < 0) continue;
      const q = next.join(' ').match(/Qty:\\s*(\\d+)/i);
      const suffix = next.slice(0, sku).filter(x => !/Qty:/i.test(x)).join(' ');
      items.push({ name: [m[1], suffix].filter(Boolean).join(' '), qty: Number(q?.[1] || 1), cost: Number(m[2].replace(/,/g, '')), selected: true });
    }
    if (items.length) return items;
  }
  return text.split(/\\r?\\n/).flatMap(line => {
    const m = line.trim().match(/^(.+?)\\s+\\$?([\\d,]+\\.\\d{2})\\s*$/);
    if (!m || summary.test(m[1])) return [];
    return [{ name: m[1].trim(), qty: 1, cost: Number(m[2].replace(/,/g, '')), selected: true }];
  });
}
