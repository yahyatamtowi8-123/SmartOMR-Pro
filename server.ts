import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleOmrSyncHttpRequest } from './netlify/functions/_lib/omrSyncService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || '3000');

async function startServer() {
  const app = express();
  app.use(express.text({ type: 'application/json', limit: '6mb' }));

  app.all('/.netlify/functions/omr-sync', async (req, res) => {
    const result = await handleOmrSyncHttpRequest({
      method: req.method,
      url: req.originalUrl,
      authorizationHeader: req.headers.authorization,
      bodyText: typeof req.body === 'string' ? req.body : undefined,
    });
    res.status(result.status).setHeader('Cache-Control', 'no-store').json(result.body);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartOMR Pro server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
