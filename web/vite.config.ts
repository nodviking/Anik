import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The PS03 dataset lives outside web/ (data/ps03, read only); the dev server may read it.
// /api goes to the FastAPI unit server, as the Caddy gateway does in deployment. When the unit server is not running
// the proxy answers {"unit":"down"} with status 200, so the page falls back to the in-page server without console errors.
const UNIT = process.env.ANIK_UNIT_URL || 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  // ANIK_TRAINING_MODE is read at build time as a literal, so a production build drops every training-only import
  define: { __ANIK_TRAINING__: JSON.stringify(process.env.ANIK_TRAINING_MODE === '1') },
  server: {
    fs: { allow: ['..'] },
    proxy: {
      '/api': {
        target: UNIT,
        changeOrigin: false,
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"unit":"down"}'); }
          })
        },
      },
    },
  },
})
