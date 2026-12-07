import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/styles.css';

/**
 * Wall labels and signs are drawn onto canvases once, so the web fonts must be
 * ready first. Wait for them, but never longer than a moment.
 */
async function fontsReady() {
  const wanted = ['600 64px "Noto Serif TC"', '400 40px "Noto Sans TC"'];
  const timeout = new Promise((r) => setTimeout(r, 2500));
  await Promise.race([Promise.all(wanted.map((f) => document.fonts.load(f, '美術館'))), timeout]);
}

await fontsReady();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
