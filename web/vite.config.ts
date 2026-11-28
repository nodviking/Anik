import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// The dev server serves web/ only (security item 4): never the state database, the session key, operator data or
// backend source next to it, and inside web/ no .env, key, database or build output. The page gets case files from
// the unit server after sign-in; only the unit tests read data/ps03, through Node, not through this server.
// /api goes to the FastAPI unit server, as the Caddy gateway does in deployment. When the unit server is not running
// the proxy answers {"unit":"down"} with status 200, so the page falls back to the in-page server without console errors.
const WEB = fileURLToPath(new URL('.', import.meta.url))
const UNIT = process.env.ANIK_UNIT_URL || 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  // ANIK_TRAINING_MODE is read at build time as a literal, so a production build drops every training-only import
  define: { __ANIK_TRAINING__: JSON.stringify(process.env.ANIK_TRAINING_MODE === '1') },
  server: {
    fs: {
      strict: true,
      allow: [WEB],
      // build output is anchored to web/ (a bare **/dist/** would also block Vite's own client in node_modules)
      deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/*.{db,sqlite,sqlite3}', ...['.bundle-check', 'dist', '.e2e-out', '.canary'].map((d) => `${WEB}${d}/**`)],
    },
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
