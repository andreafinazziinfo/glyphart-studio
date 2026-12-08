/**
 * Stable DOM serialisation for characterization snapshots (Piano v9 M5).
 * - React `useId` values (`:r1:`) are renumbered by order of first appearance (`:r1:` and the `_r_1_` form used by React 19), so a pure component split
 *   that changes tree positions does not change the snapshot while real id/label wiring changes still do;
 * - `<pre>` / `<textarea>` bodies longer than `maxText` (generated code) are replaced by their length;
 * - `checked` is serialised from the live property (see below);
 * - one tag per line, to keep diffs readable.
 */
export function serializeDom(root: ParentNode = document.body, maxText = 200): string {
  const clone = (root instanceof Element ? root : (root as Document).body).cloneNode(true) as Element;
  for (const el of Array.from(clone.querySelectorAll('pre'))) {
    const text = el.textContent ?? '';
    if (text.length > maxText) el.textContent = `<<${text.length} chars>>`;
  }
  // React updates the `checked` PROPERTY when it reuses a DOM node (e.g. a checkbox of another tab in the same
  // tree position) and leaves the stale attribute behind: serialise the live state instead of the attribute.
  const live = root instanceof Element ? root : (root as Document).body;
  const liveInputs = Array.from(live.querySelectorAll('input[type="checkbox"], input[type="radio"]'));
  Array.from(clone.querySelectorAll('input[type="checkbox"], input[type="radio"]')).forEach((el, i) => {
    if ((liveInputs[i] as HTMLInputElement).checked) el.setAttribute('checked', '');
    else el.removeAttribute('checked');
  });
  let html = clone.innerHTML;
  const ids = new Map<string, string>();
  html = html.replace(/(:r[0-9a-z]+:|_r_[0-9a-z]+_)/gi, (m) => {
    if (!ids.has(m)) ids.set(m, `:id${ids.size + 1}:`);
    return ids.get(m) as string;
  });
  return html.replace(/></g, '>\n<');
}
