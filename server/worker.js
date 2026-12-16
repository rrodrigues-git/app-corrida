/*
 * Servidor de sincronização da App de corrida (Cloudflare Worker, plano gratuito).
 *
 * Guarda UMA cópia do estado da app (plano, registos, atividades) num KV da Cloudflare,
 * para o telemóvel e o PC verem os mesmos dados. Só para um utilizador: o acesso é
 * protegido por um código secreto (SYNC_TOKEN) que só tu tens.
 *
 * Configuração na Cloudflare (ver server/LEIA-ME.md):
 *   - KV namespace ligado com o nome  DATA
 *   - Segredo   SYNC_TOKEN      = código gerado na app
 *   - (opcional) Variável ALLOWED_ORIGIN = site da app; por omissão https://rrodrigues-git.github.io
 *
 * API:
 *   GET  /state   → { rev, updatedAt, data }   (rev = 0 e data = null se ainda vazio)
 *   PUT  /state   ← { baseRev, data }           → { rev, updatedAt }
 *                 409 { rev, updatedAt, data } se alguém gravou entretanto (a app junta e volta a enviar)
 *   GET  /ping    → { ok: true }                 (testar a ligação; também precisa do código)
 */
const KEY = 'state-v1';
const MAX_BYTES = 20 * 1024 * 1024;

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGIN || 'https://rrodrigues-git.github.io').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  } : {};
}
function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers) });
}
// Comparação em tempo constante (não deixa adivinhar o código pela demora da resposta).
function sameSecret(a, b) {
  a = String(a || ''); b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    if (!env.SYNC_TOKEN || String(env.SYNC_TOKEN).length < 20) return json({ error: 'Servidor sem SYNC_TOKEN configurado (mín. 20 caracteres).' }, 500, h);
    if (!env.DATA) return json({ error: 'Servidor sem o KV "DATA" ligado.' }, 500, h);
    const auth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!sameSecret(auth, env.SYNC_TOKEN)) return json({ error: 'Código de acesso errado.' }, 401, h);

    if (url.pathname === '/ping') return json({ ok: true }, 200, h);

    if (url.pathname === '/state' && req.method === 'GET') {
      const cur = await env.DATA.get(KEY, 'json');
      return json(cur || { rev: 0, updatedAt: null, data: null }, 200, h);
    }

    if (url.pathname === '/state' && req.method === 'PUT') {
      const text = await req.text();
      if (text.length > MAX_BYTES) return json({ error: 'Dados demasiado grandes.' }, 413, h);
      let body;
      try { body = JSON.parse(text); } catch (e) { return json({ error: 'JSON inválido.' }, 400, h); }
      if (!body || typeof body.data !== 'object' || body.data === null) return json({ error: 'Falta "data".' }, 400, h);
      const cur = (await env.DATA.get(KEY, 'json')) || { rev: 0 };
      if ((body.baseRev | 0) !== cur.rev) return json(cur, 409, h); // alguém gravou entretanto
      const next = { rev: cur.rev + 1, updatedAt: new Date().toISOString(), data: body.data };
      await env.DATA.put(KEY, JSON.stringify(next));
      return json({ rev: next.rev, updatedAt: next.updatedAt }, 200, h);
    }
    return json({ error: 'Não encontrado.' }, 404, h);
  }
};
