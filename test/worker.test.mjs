import assert from 'assert';
import worker from '../server/worker.js';
const store = new Map();
const env = { SYNC_TOKEN: 'x'.repeat(32), ALLOWED_ORIGIN: 'https://rrodrigues-git.github.io',
  DATA: { async get(k, t) { const v = store.get(k); return v == null ? null : JSON.parse(v); }, async put(k, v) { store.set(k, v); } } };
const call = (path, opts = {}) => worker.fetch(new Request('https://w.dev' + path, { headers: { Authorization: 'Bearer ' + (opts.token || env.SYNC_TOKEN), Origin: opts.origin || 'https://rrodrigues-git.github.io', 'Content-Type': 'application/json' }, method: opts.method || 'GET', body: opts.body ? JSON.stringify(opts.body) : undefined }), env);
let fails = 0;
const check = async (n, f) => { try { await f(); console.log('OK  ', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message); } };
await check('Código errado → 401', async () => { const r = await call('/state', { token: 'errado' }); assert.strictEqual(r.status, 401); });
await check('Estado vazio', async () => { const r = await (await call('/state')).json(); assert.strictEqual(r.rev, 0); assert.strictEqual(r.data, null); });
await check('Gravar e ler', async () => {
  const p = await call('/state', { method: 'PUT', body: { baseRev: 0, data: { a: 1 } } }); assert.strictEqual(p.status, 200); assert.strictEqual((await p.json()).rev, 1);
  const g = await (await call('/state')).json(); assert.deepStrictEqual(g.data, { a: 1 });
});
await check('Conflito → 409 com o estado atual', async () => {
  const p = await call('/state', { method: 'PUT', body: { baseRev: 0, data: { a: 2 } } }); assert.strictEqual(p.status, 409); assert.deepStrictEqual((await p.json()).data, { a: 1 });
});
await check('CORS só para o site configurado', async () => {
  const ok = await call('/ping'); assert.strictEqual(ok.headers.get('Access-Control-Allow-Origin'), 'https://rrodrigues-git.github.io');
  const bad = await call('/ping', { origin: 'https://mau.example' }); assert.strictEqual(bad.headers.get('Access-Control-Allow-Origin'), null);
});
await check('Pré-pedido OPTIONS sem código', async () => {
  const r = await worker.fetch(new Request('https://w.dev/state', { method: 'OPTIONS', headers: { Origin: 'https://rrodrigues-git.github.io' } }), env); assert.strictEqual(r.status, 204);
});
await check('Sem SYNC_TOKEN configurado → erro claro', async () => {
  const r = await worker.fetch(new Request('https://w.dev/ping'), { DATA: env.DATA }); assert.strictEqual(r.status, 500);
});
console.log(fails ? 'FAIL' : 'OK  ', 'servidor de sincronização'); process.exit(fails ? 1 : 0);
