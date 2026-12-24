import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error plain JavaScript
import { packable, packDist } from './scripts/pack-dist.mjs';

// base: './' keeps every asset path relative, so the build runs from any
// folder or static host (GitHub Pages sub-path, artifact hosting, file server).
export default defineConfig(({ command }) => {
  // A build ships its models and lightmaps packed (scripts/pack-dist.mjs); `npm run dev` serves them as they are.
  const packed: string[] = command === 'build' ? packable('public') : [];
  return {
    base: './',
    // Appended to every data file the page loads (src/lib/fresh.ts), so a new deploy never meets the last one's cached models.
    define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)), __PACKED__: JSON.stringify(packed) },
    plugins: [react(), { name: 'pack-dist', apply: 'build', closeBundle: () => packDist('dist', packed) }],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1600,
    },
  };
});
