/**
 * Darkens the whole screen to black, 0..1, set from the render loop. Written
 * straight to the element so a per-frame change does not re-render React.
 */
let current = -1;
export function setScreenDim(value: number) {
  const v = Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
  if (v === current) return;
  const el = document.getElementById('screen-dim');
  if (!el) return;
  current = v;
  el.style.opacity = String(v);
}
