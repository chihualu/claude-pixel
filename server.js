import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { buildDashboard, createTelemetrySource, WINDOWS } from './telemetry.js';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/peaks.js', ['peaks.js', 'text/javascript; charset=utf-8']],
  ['/scene.js', ['scene.js', 'text/javascript; charset=utf-8']],
]);
const publicDirectory = new URL('./public/', import.meta.url);
const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 3000);
let source;

try {
  source = createTelemetrySource(process.env);
} catch {
  console.error('Invalid Loki configuration. Check the dashboard environment variables.');
  process.exit(1);
}

function respond(response, status, contentType, body, head = false) {
  response.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(head ? undefined : body);
}

function json(response, status, body) {
  respond(response, status, 'application/json; charset=utf-8', JSON.stringify(body));
}

const server = createServer(async (request, response) => {
  let url;
  try {
    url = new URL(request.url, 'http://localhost');
  } catch {
    json(response, 400, { error: 'Invalid request URL.' });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/dashboard') {
    const window = url.searchParams.get('window') ?? '1h';
    if (!Object.hasOwn(WINDOWS, window)) {
      json(response, 400, { error: 'Choose a window of 15m, 1h, 6h, or 24h.' });
      return;
    }

    try {
      json(response, 200, await buildDashboard(source, window));
    } catch {
      json(response, 502, { error: 'Configured Loki source is unavailable.' });
    }
    return;
  }

  const asset = assets.get(url.pathname);
  if (asset && (request.method === 'GET' || request.method === 'HEAD')) {
    try {
      const [filename, contentType] = asset;
      const body = await readFile(new URL(filename, publicDirectory));
      respond(response, 200, contentType, body, request.method === 'HEAD');
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        json(response, 500, { error: 'Unable to load the dashboard asset.' });
        return;
      }
    }
  }

  respond(response, 404, 'text/plain; charset=utf-8', 'Not found\n', request.method === 'HEAD');
});

server.listen(port, host, () => {
  console.log(`Claude Pixel is listening on ${host}:${server.address().port} (${source.mode} mode)`);
});
