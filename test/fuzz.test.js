// Teste em massa: gera milhares de planos e verifica invariantes.
const E = require('../src/engine.js');
const Q = ['threshold', 'interval', 'reps', 'racepace'];
const HARD = Q.concat(['long', 'test', 'race']);
const issues = {};
let plans = 0;
function flag(k, ex) { (issues[k] = issues[k] || { n: 0, ex }).n++; }
function walkSteps(l, f, m = 1) { l.forEach((s) => s.kind === 'repeat' ? walkSteps(s.steps, f, m * s.times) : f(s, m)); }

function check(p, ctx) {
  plans++;
  if (p.weeks.length !== (ctx.mode === 'maintain' ? 6 : ctx.weeks)) flag('nº de semanas errado', ctx);
  const ids = new Set();
  p.weeks.forEach((w, i) => {
    const runs = w.days.filter((d) => d && d.type !== 'strength');
    w.days.forEach((d, di) => {
      if (!d) return;
      if (d.day !== di) flag('d.day ≠ posição', ctx);
      if (ids.has(d.id)) flag('id duplicado', ctx); ids.add(d.id);
      if (!isFinite(d.distanceKm) || !isFinite(d.durationMin)) flag('NaN em distância/duração', { ...ctx, w: w.week, t: d.title });
      if (d.type !== 'strength' && d.distanceKm <= 0) flag('treino com 0 km', { ...ctx, w: w.week, t: d.title });
      walkSteps(d.steps, (s) => {
        if (s.pace) { const ps = Array.isArray(s.pace) ? s.pace : [s.pace]; ps.forEach((x) => { if (!(x > 150 && x < 720)) flag('ritmo fora de 2:30–12:00', { ...ctx, w: w.week, t: d.title, x }); }); }
        if (s.distanceM != null && !(s.distanceM > 0)) flag('passo com distância ≤ 0', { ...ctx, w: w.week, t: d.title, s });
      });
    });
    const last = i === p.weeks.length - 1;
    const q = runs.filter((d) => Q.includes(d.type)).length;
    if (q > 2) flag('mais de 2 qualidades', { ...ctx, w: w.week });
    if (ctx.days === 3 && q > 1) flag('3 dias com >1 qualidade', { ...ctx, w: w.week });
    if (runs.length > ctx.days) flag('mais corridas do que dias', { ...ctx, w: w.week, n: runs.length });
    const long = runs.find((d) => d.type === 'long');
    if (long && runs.some((d) => d.type === 'easy' && d.distanceKm > long.distanceKm)) flag('fácil maior que o longo', { ...ctx, w: w.week });
    if (!last && w.targetKm >= 20 && !p.warnings.some((x) => /recomenda-se/.test(x)) && w.plannedKm > w.targetKm * 1.25) flag('semana >25% acima do alvo', { ...ctx, w: w.week, p: w.plannedKm, t: w.targetKm });
    if (!w.limited && !last && w.plannedKm < w.targetKm * 0.6 && !p.warnings.some((x) => /volume alvo|volume indicado/.test(x))) flag('semana <60% do alvo (4+ dias)', { ...ctx, w: w.week, p: w.plannedKm, t: w.targetKm });
    if ((w.conflicts || []).length && !w.limited) flag('treinos duros seguidos no plano base', { ...ctx, w: w.week, c: w.conflicts[0] });
    if (!ctx.adapted && i > 0 && !w.deload && !p.weeks[i - 1].deload && w.targetKm > p.weeks[i - 1].targetKm * 1.105 + 0.5) flag('volume sobe >10%', { ...ctx, w: w.week });
    if (!ctx.adapted && i > 0 && w.paces.T > p.weeks[i - 1].paces.T + 0.5) flag('ritmo piora sem motivo', { ...ctx, w: w.week });
    runs.filter((d) => d.type === 'interval').forEach((d) => { let m = 0; walkSteps(d.steps, (s, k) => { if (s.kind === 'run') m += s.distanceM * k; }); if (m > Math.max(w.targetKm * 80, 2000) + 1) flag('intervalos acima de 8%', { ...ctx, w: w.week, m }); });
    if (last) {
      const fin = runs.find((d) => d.type === 'race' || d.type === 'test');
      if (!fin && !(w.limited && !w.limited.length && ctx.mode !== 'race')) flag('última semana sem prova/teste', ctx);
      if (ctx.mode === 'race' && fin && ctx.raceDay != null && fin.day !== ctx.raceDay) flag('prova no dia errado', { ...ctx, day: fin.day });
    }
  });
  if (!isFinite(p.currentPrediction) || !isFinite(p.estimateEnd)) flag('previsão inválida', ctx);
  if (!ctx.adapted && p.estimateEnd > p.currentPrediction + 1) flag('estimativa final pior que a atual', ctx);
}

const times = { 5: ['18:30', '25:00', '35:00'], 10: ['38:00', '49:15', '65:00'], 21.1: ['1:25:00', '1:50:00', '2:30:00'], 42.2: ['3:00:00', '4:00:00', '5:15:00'] };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
for (const mode of ['improve', 'race', 'maintain']) {
  const dists = mode === 'improve' ? [10, 21.1] : mode === 'maintain' ? [10] : [5, 8, 10, 15, 21.1, 30, 42.2];
  for (const distanceKm of dists) for (const days of [3, 4, 5, 6]) for (const vol of [10, 20, 30, 45, 70, 110]) {
    const weeksList = mode === 'improve' ? [8, 10, 12] : mode === 'maintain' ? [6] : [6, 9, 12, 16, 20, 24];
    for (const weeks of weeksList) {
      const pk = E.profileKey(distanceKm);
      const cur = pick([null].concat(times[pk]));
      const raceDay = mode === 'race' ? pick([5, 6, 6, 6, 3]) : null;
      const goal = mode === 'race' && cur && rnd() < 0.6 ? E.fmtTime(E.predictRaceTime(E.vdotFromRace(pk * 1000, E.parseTime(cur)) + pick([-1, 1, 3, 8]), distanceKm * 1000)) : null;
      const ctx = { mode, distanceKm, days, vol, weeks, cur, raceDay, goal };
      try {
        const p = E.generatePlan({ mode, distanceKm, weeks, daysPerWeek: days, weeklyKm: vol, currentTime: cur, currentTimeDistanceKm: pk, goalTime: goal, raceDay, strength: rnd() < 0.7, checkpoints: rnd() < 0.3 });
        check(p, ctx);
        // simular o uso: fechar semanas com registos aleatórios
        let plan = p, hist = [];
        for (let w = 1; w < plan.weeks.length; w++) {
          const log = {}; const r = rnd();
          plan.weeks[w - 1].days.forEach((d) => { if (!d) return; if (r > 0.15 && rnd() < (r > 0.5 ? 0.95 : 0.4)) log[d.id] = { done: true, rpe: Math.ceil(rnd() * 10) }; if (d.type === 'test' && log[d.id]) log[d.id].timeS = Math.round(E.predictRaceTime(plan.weeks[w - 1].vdot + pick([-2, 0, 2]), parseFloat(d.title.match(/[\d.,]+/)[0].replace(',', '.')) * 1000)); });
          if (rnd() < 0.1) plan = E.limitWeek(plan, w + 1 <= plan.weeks.length ? w + 1 : w, pick([[], [2], [1, 6], [0, 2, 4]])).plan;
          const res = E.adaptPlan(plan, w, log, hist, { crossTraining: rnd() < 0.3 }); plan = res.plan; hist = res.history;
        }
        check(plan, { ...ctx, adapted: true });
      } catch (e) { flag('EXCEÇÃO: ' + e.message, ctx); }
    }
  }
}
console.log('planos verificados:', plans);
process.on('exit', () => { process.exitCode = Object.keys(issues).length ? 1 : 0; });
const keys = Object.keys(issues);
if (!keys.length) console.log('sem problemas');
keys.sort((a, b) => issues[b].n - issues[a].n).forEach((k) => console.log(String(issues[k].n).padStart(5), k, '→ ex.:', JSON.stringify(issues[k].ex).slice(0, 220)));
