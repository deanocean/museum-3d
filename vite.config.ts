import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' keeps every asset path relative, so the build runs from any
// folder or static host (GitHub Pages sub-path, artifact hosting, file server).
export default defineConfig({
  base: './',
  // Appended to every data file the page loads (src/lib/fresh.ts), so a new deploy never meets the last one's cached models.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
  },
});
