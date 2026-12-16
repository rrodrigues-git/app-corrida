const assert = require('assert');
const Y = require('../src/sync.js');
const E = require('../src/engine.js');
let fails = 0;
const check = (n, f) => { try { f(); console.log('OK  ', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message); } };
const plan = E.generatePlan({ mode: 'improve', distanceKm: 10, weeks: 8, daysPerWeek: 4, weeklyKm: 30, currentTime: '49:15', startDate: '2026-12-14' });
const base = () => { const S = { plan: JSON.parse(JSON.stringify(plan)), log: {}, history: [], closed: {}, activities: [] }; const snap = Y.snapshot(S); Y.track(S, snap, 1000); return S; };
check('Registos dos dois aparelhos somam-se; o mais recente ganha', () => {
  const A = base(), B = base(); const sa = Y.snapshot(A), sb = Y.snapshot(B);
  A.log.w1d1 = { done: true, rpe: 6 }; Y.track(A, sa, 2000);
  B.log.w1d2 = { done: true, rpe: 4 }; B.log.w1d1 = { done: true, rpe: 8 }; Y.track(B, sb, 3000);
  const m = Y.merge(Y.payload(A), Y.payload(B));
  assert.strictEqual(m.log.w1d2.rpe, 4); assert.strictEqual(m.log.w1d1.rpe, 8);
});
check('Apagar num aparelho não volta a aparecer', () => {
  const A = base(); let s = Y.snapshot(A); A.log.w1d1 = { done: true }; Y.track(A, s, 2000);
  const B = JSON.parse(JSON.stringify(A)); s = Y.snapshot(B); delete B.log.w1d1; Y.track(B, s, 3000);
  const m = Y.merge(Y.payload(A), Y.payload(B)); assert(!m.log.w1d1, 'reapareceu');
  const m2 = Y.merge(Y.payload(B), Y.payload(A)); assert(!m2.log.w1d1, 'reapareceu (ordem inversa)');
});
check('Atividades: união, sem duplicar, apagadas ficam apagadas', () => {
  const A = base(), B = base(); let sa = Y.snapshot(A), sb = Y.snapshot(B);
  A.activities.push({ id: 'a1', startS: 10, distKm: 5 }); Y.track(A, sa, 2000);
  B.activities.push({ id: 'a2', startS: 20, distKm: 7 }, { id: 'a1', startS: 10, distKm: 5 }); Y.track(B, sb, 2500);
  let m = Y.merge(Y.payload(A), Y.payload(B)); assert.deepStrictEqual(m.activities.map((x) => x.id), ['a2', 'a1']);
  sb = Y.snapshot(B); B.activities = B.activities.filter((x) => x.id !== 'a1'); Y.track(B, sb, 4000);
  m = Y.merge(Y.payload(A), Y.payload(B)); assert.deepStrictEqual(m.activities.map((x) => x.id), ['a2']);
});
check('Plano adaptado mais tarde ganha; plano novo substitui o antigo com os seus registos', () => {
  const A = base(), B = base(); let sb = Y.snapshot(B);
  B.plan = E.adaptPlan(B.plan, 1, {}).plan; Y.track(B, sb, 5000);
  let m = Y.merge(Y.payload(A), Y.payload(B)); assert.strictEqual(JSON.stringify(m.plan), JSON.stringify(B.plan));
  const C = base(); const sc = Y.snapshot(C); C.log.w1d1 = { done: true }; Y.track(C, sc, 2000);
  const D = { plan: E.generatePlan({ mode: 'improve', distanceKm: 21.1, weeks: 10, daysPerWeek: 4, weeklyKm: 30, currentTime: '1:50:00', startDate: '2027-01-04' }), log: {}, history: [], closed: {}, activities: [] };
  D.plan.createdAt = '2099-01-01T00:00:00Z';
  m = Y.merge(Y.payload(C), D); assert.strictEqual(m.plan.opts.distanceKm, 21.1); assert.deepStrictEqual(m.log, {});
});
check('Código de acesso aleatório e longo', () => { const t = Y.newToken(); assert(t.length >= 30, t); assert.notStrictEqual(t, Y.newToken()); });
console.log(fails ? 'FAIL' : 'OK  ', 'junção de dados'); process.exit(fails ? 1 : 0);
