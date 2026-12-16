// Servidor local que imita a Cloudflare (para testes): node server/dev.mjs [porta]
import http from 'http';
import worker from './worker.js';
const store = new Map();
const env = {
  SYNC_TOKEN: process.env.SYNC_TOKEN || 'teste-teste-teste-teste-1234',
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || 'http://localhost:8765',
  DATA: { async get(k, t) { const v = store.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { store.set(k, v); } }
};
const port = +(process.argv[2] || 8787);
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request('http://localhost:' + port + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('sync dev em http://localhost:' + port));
