// Tab bars wider than the screen hide their scrollbar, so a mouse can't scroll them. Any element with the drag-x
// class can be dragged sideways with the mouse instead. A drag past a few pixels scrolls and swallows the click it
// ends with, so a tab isn't opened by letting go of it. Touch and trackpads scroll natively and are left alone.
const SLOP = 5;

export function dragScroll(doc: Document = document) {
  let el: HTMLElement | null = null, x0 = 0, s0 = 0, moved = false;
  doc.addEventListener('pointerdown', e => {
    const t = e.target as Element | null;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !t?.closest) return;
    const bar = t.closest<HTMLElement>('.drag-x');
    if (!bar || bar.scrollWidth <= bar.clientWidth || t.closest('input, textarea, select, [contenteditable="true"], [draggable="true"]')) return;
    el = bar; x0 = e.clientX; s0 = bar.scrollLeft; moved = false;
  });
  doc.addEventListener('pointermove', e => {
    if (!el) return;
    if (!(e.buttons & 1)) { end(); return; } // released outside the window
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) < SLOP) return;
    if (!moved) { moved = true; el.classList.add('dragging'); }
    el.scrollLeft = s0 - dx;
  });
  const end = () => {
    if (!el) return;
    if (moved) {
      el.classList.remove('dragging');
      const swallow = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
      doc.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => doc.removeEventListener('click', swallow, { capture: true }), 0); // a drag that ends off the bar fires no click
    }
    el = null;
  };
  doc.addEventListener('pointerup', end);
  doc.addEventListener('pointercancel', end);
  doc.addEventListener('dragstart', e => { if (el) e.preventDefault(); }); // links and images in a bar don't start a native drag
}
