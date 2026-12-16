/*
 * Sincronização entre aparelhos (telemóvel ↔ PC) através do servidor da Cloudflare.
 * - Cada alteração fica com a hora (at); o que se apaga deixa uma "lápide" (deleted),
 *   para não reaparecer quando se juntam os dados dos dois aparelhos.
 * - Junção: atividades e registos somam-se (ganha o mais recente); o plano fica o
 *   mais recente (um plano novo substitui o antigo, com os seus registos).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RunSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const blank = () => ({ plan: null, log: {}, history: [], closed: {}, activities: [], deleted: { log: {}, act: {} }, planAt: 0 });
  const stamp = (x) => (x && x.at) || 0;

  /** Junta o estado do servidor (a) com o local (b). Não altera os originais. */
  function merge(a, b) {
    a = Object.assign(blank(), a || {}); b = Object.assign(blank(), b || {});
    const out = blank();
    out.deleted = {
      log: Object.assign({}, a.deleted && a.deleted.log), act: Object.assign({}, a.deleted && a.deleted.act)
    };
    for (const k of ['log', 'act']) Object.entries((b.deleted || {})[k] || {}).forEach(([id, t]) => { out.deleted[k][id] = Math.max(out.deleted[k][id] || 0, t); });

    // Plano: o mesmo plano (mesma data de criação) → a versão alterada mais tarde; planos diferentes → o mais recente.
    const ca = a.plan ? a.plan.createdAt : '', cb = b.plan ? b.plan.createdAt : '';
    const samePlan = ca && ca === cb;
    let win = a;
    if (!a.plan) win = b;
    else if (b.plan && (samePlan ? (b.planAt || 0) > (a.planAt || 0) : cb > ca)) win = b;
    out.plan = win.plan; out.planAt = win.planAt || 0; out.history = win.history || [];

    if (samePlan) {
      const keys = new Set(Object.keys(a.log).concat(Object.keys(b.log)));
      keys.forEach((k) => {
        const x = a.log[k], y = b.log[k];
        const pick = !x ? y : !y ? x : stamp(y) > stamp(x) ? y : x;
        if (pick && !(out.deleted.log[k] >= stamp(pick))) out.log[k] = pick;
      });
      out.closed = Object.assign({}, a.closed, b.closed);
    } else {
      Object.entries(win.log || {}).forEach(([k, v]) => { if (!(out.deleted.log[k] >= stamp(v))) out.log[k] = v; });
      out.closed = Object.assign({}, win.closed);
    }

    const acts = new Map();
    (a.activities || []).concat(b.activities || []).forEach((x) => {
      if (out.deleted.act[x.id] >= (x.at || 0) && out.deleted.act[x.id]) return;
      const cur = acts.get(x.id);
      if (!cur || (cur.src === 'csv' && x.src !== 'csv') || (x.at || 0) > (cur.at || 0)) acts.set(x.id, x);
    });
    out.activities = [...acts.values()].sort((p, q) => q.startS - p.startS);
    // registos que apontam para atividades que já não existem
    Object.keys(out.log).forEach((k) => { const l = out.log[k]; if (l && l.activityId && !acts.has(l.activityId) && l.auto) delete out.log[k]; });
    return out;
  }

  /**
   * Regista as alterações feitas desde o último instantâneo: marca a hora (at) nos
   * registos/atividades novos ou mudados e cria lápides para os apagados.
   * Devolve true se mudou alguma coisa.
   */
  function track(S, snap, now) {
    now = now || Date.now();
    S.deleted = S.deleted || { log: {}, act: {} };
    let changed = false;
    const planJ = JSON.stringify(S.plan || null);
    if (planJ !== snap.plan) { S.planAt = now; changed = true; }
    const logs = {};
    Object.entries(S.log || {}).forEach(([k, v]) => {
      const j = JSON.stringify(Object.assign({}, v, { at: 0 }));
      logs[k] = j;
      if (snap.log[k] !== j) { v.at = now; changed = true; }
    });
    Object.keys(snap.log).forEach((k) => { if (!(k in logs)) { S.deleted.log[k] = now; changed = true; } });
    const acts = {};
    (S.activities || []).forEach((x) => {
      acts[x.id] = 1;
      if (!snap.act[x.id]) { x.at = x.at || now; changed = true; }
    });
    Object.keys(snap.act).forEach((id) => { if (!acts[id]) { S.deleted.act[id] = now; changed = true; } });
    if (JSON.stringify(S.closed || {}) !== snap.closed) changed = true;
    return changed;
  }
  function snapshot(S) {
    const log = {};
    Object.entries(S.log || {}).forEach(([k, v]) => { log[k] = JSON.stringify(Object.assign({}, v, { at: 0 })); });
    const act = {}; (S.activities || []).forEach((x) => { act[x.id] = 1; });
    return { plan: JSON.stringify(S.plan || null), log, act, closed: JSON.stringify(S.closed || {}) };
  }
  // Só o que vai para o servidor (sem dados locais de interface).
  function payload(S) {
    return { plan: S.plan, log: S.log, history: S.history, closed: S.closed, activities: S.activities, deleted: S.deleted, planAt: S.planAt || 0 };
  }

  /** Cliente HTTP. cfg = { url, token } */
  async function request(cfg, method, path, body) {
    const r = await fetch(cfg.url.replace(/\/+$/, '') + path, {
      method, headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
    });
    let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    return { status: r.status, body: j };
  }

  /**
   * Uma ronda de sincronização. meta = { rev, dirty }. Devolve { state, meta, changedLocal }.
   * Se houver conflito (409), junta e tenta de novo (até 3 vezes).
   */
  async function syncOnce(cfg, S, meta) {
    let local = payload(S);
    for (let attempt = 0; attempt < 3; attempt++) {
      const g = await request(cfg, 'GET', '/state');
      if (g.status !== 200) throw new Error(g.body && g.body.error || 'Erro ' + g.status);
      const srv = g.body;
      let next, changedLocal = false;
      if (srv.rev === meta.rev && !meta.dirty) return { state: null, meta: Object.assign({}, meta, { at: Date.now(), error: null }), changedLocal: false };
      if (srv.rev === meta.rev) next = local;                 // só eu mudei
      else if (!meta.dirty && srv.data) { next = srv.data; changedLocal = true; } // só o outro aparelho mudou
      else { next = merge(srv.data, local); changedLocal = true; } // os dois mudaram (ou servidor vazio)
      const needPush = !srv.data || JSON.stringify(next) !== JSON.stringify(srv.data);
      if (!needPush) return { state: changedLocal ? next : null, meta: { rev: srv.rev, dirty: false, at: Date.now(), error: null }, changedLocal };
      const p = await request(cfg, 'PUT', '/state', { baseRev: srv.rev, data: next });
      if (p.status === 200) return { state: changedLocal ? next : null, meta: { rev: p.body.rev, dirty: false, at: Date.now(), error: null }, changedLocal };
      if (p.status !== 409) throw new Error(p.body && p.body.error || 'Erro ' + p.status);
      local = next; meta = Object.assign({}, meta, { dirty: true }); // alguém gravou entretanto: repetir
    }
    throw new Error('Não foi possível sincronizar (muitas alterações em simultâneo).');
  }

  function newToken() {
    const a = new Uint8Array(32); globalThis.crypto.getRandomValues(a);
    return Array.from(a, (b) => 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 57]).join('').replace(/(.{8})(?=.)/g, '$1-');
  }

  return { merge, track, snapshot, payload, syncOnce, request, newToken, blank };
});
