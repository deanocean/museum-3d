/**
 * Darkens the whole screen to black, 0..1, set from the render loop. Written
 * straight to the element so a per-frame change does not re-render React.
 */
let current = -1;
let currentColor = '#000000';
/** `color` is what the screen fades to: black by default, cloud-white for the summit. */
export function setScreenDim(value: number, color = '#000000') {
  const v = Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
  if (v === current && color === currentColor) return;
  const el = document.getElementById('screen-dim');
  if (!el) return;
  current = v;
  if (color !== currentColor) el.style.background = color;
  currentColor = color;
  el.style.opacity = String(v);
}
