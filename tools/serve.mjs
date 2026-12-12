// 開発用の静的サーバー。リポジトリ直下を配信し、/samples/* だけをリポジトリ外の samplesDir から配信する。
// サンプル写真をリポジトリに入れずに dev/eval.html から読むため。
//
// 使い方: node tools/serve.mjs <port> <samplesDir>
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
};

// base の外に出るパス（../ など）は null
function safeJoin(base, urlPath) {
  const p = resolve(base, '.' + sep + normalize(decodeURIComponent(urlPath)));
  return p === base || p.startsWith(base + sep) ? p : null;
}

export function startServer(port, samplesDir) {
  const samples = resolve(samplesDir);
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    let file = path.startsWith('/samples/') ? safeJoin(samples, path.slice('/samples/'.length)) : safeJoin(ROOT, path);
    try {
      if (!file) throw new Error('forbidden');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
    }
  });
  return new Promise((ok, ng) => {
    server.once('error', ng);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [port = '8080', samplesDir] = process.argv.slice(2);
  if (!samplesDir) {
    console.error('usage: node tools/serve.mjs <port> <samplesDir>');
    process.exit(2);
  }
  const server = await startServer(Number(port), samplesDir);
  console.log(`http://127.0.0.1:${server.address().port}/ （/samples/ → ${resolve(samplesDir)}）`);
}
