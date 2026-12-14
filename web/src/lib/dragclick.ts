// Press inside a dialog, drag to select text, release on its backdrop: the browser reports a click on the backdrop
// (the nearest element holding both ends), which closes the dialog. A real click has the same element at both ends,
// so only a click whose press began on a descendant of its target is a drag, and it is dropped.
export function keepDragsInside(doc: Document = document) {
  let down: EventTarget | null = null;
  doc.addEventListener('mousedown', e => { down = e.target; }, true);
  doc.addEventListener('click', e => {
    if (down && down !== e.target && e.target instanceof Node && down instanceof Node && e.target.contains(down)) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}
