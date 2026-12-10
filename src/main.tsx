import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './lib/fresh';
import { App } from './App';
import { PAINTINGS } from './content/paintings';
import { ROOMS } from './content/rooms';
import { SITE } from './content/site';
import './ui/styles.css';

/**
 * Every string that ends up on a canvas texture. Google Fonts serves CJK fonts
 * in many small unicode-range slices, so a font is only "loaded" for the
 * characters asked for: any other glyph would be drawn in a fallback font.
 */
function canvasText(): string {
  const parts: string[] = [SITE.name, SITE.tagline, '您在此處籌備中第一二三四五六室・0123456789'];
  for (const r of ROOMS) parts.push(JSON.stringify(r));
  for (const p of PAINTINGS) parts.push(JSON.stringify(p));
  return Array.from(new Set(Array.from(parts.join('')))).filter((c) => c.charCodeAt(0) > 0x2e7f).join('');
}

/**
 * Wall labels and signs are drawn onto canvases once, so the web fonts must be
 * ready first. Wait for them, but never longer than a moment.
 */
async function fontsReady() {
  const wanted = ['600 64px "Noto Serif TC"', '400 40px "Noto Serif TC"', '400 40px "Noto Sans TC"', '600 40px "Noto Sans TC"'];
  const text = canvasText();
  const timeout = new Promise((r) => setTimeout(r, 4000));
  await Promise.race([Promise.all(wanted.map((f) => document.fonts.load(f, text))), timeout]);
}

await fontsReady();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
