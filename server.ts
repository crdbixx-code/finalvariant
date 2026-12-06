import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { apiRouter, handleGoogleOAuthCallback } from './src/server/routes.ts';
import { store } from './src/server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Security headers (iframe-safe for preview and modern browser protection)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict origin-checked CORS for optional companion domains (never wildcard on authenticated routes)
  const allowedOrigins = new Set(
    [
      'https://playbeatdigital.world',
      'https://www.playbeatdigital.world',
      'https://playbeattv.buzz',
      'https://www.playbeattv.buzz',
      'https://playbeat.live',
      'https://magxtv.click',
      process.env.ALLOWED_ORIGIN || '',
    ].filter(Boolean)
  );

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Mount backend REST API and OAuth callback
  app.use('/api', apiRouter);
  app.get(['/oauth2callback', '/oauth2callback/'], handleGoogleOAuthCallback);
  app.get('/ads.txt', (_req, res) => {
    res.type('text/plain');
    res.sendFile(path.resolve(__dirname, isProd ? 'dist' : 'public', 'ads.txt'));
  });

  if (!isProd) {
    // Dynamic import so production Node.js runtime does not require devDependency 'vite'
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    // Express 5 safe SPA catch-all fallback (avoids path-to-regexp v8 wildcard syntax crash)
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  // Live production persistence: hydrate platform state from Neon Postgres when DATABASE_URL is set
  await store.init();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[PlaybeatDigital.world] Server listening on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[PlaybeatDigital.world] Startup error:', err);
  process.exit(1);
});
