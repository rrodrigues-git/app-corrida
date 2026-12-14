const fs = require('fs');
const assert = require('assert');
const D = require('../src/activities.js');
const E = require('../src/engine.js');
const dir = process.argv[2] || '/tmp/fit';
const rd = (f) => { const b = fs.readFileSync(dir + '/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
let fails = 0;
const check = async (n, fn) => { try { await fn(); console.log('OK  ', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message); } };
(async () => {
  let all = [];
  await check('FIT intervalos: distância, tempo, voltas, FC', async () => {
    const [a] = await D.parseFile('intervals.fit', rd('intervals.fit')); all.push(a);
    assert.strictEqual(a.distKm, 10.5); assert.strictEqual(a.timeS, 3450); assert.strictEqual(a.laps.length, 12); assert(a.hr > 150 && a.hr < 190, a.hr);
    assert.strictEqual(new Date(a.startS * 1000).toISOString(), '2026-11-17T18:30:00.000Z');
    assert(Math.abs(a.best[1000] - 270) <= 2, 'melhor 1 km ' + a.best[1000]);
    console.log('      ', a.distKm, 'km', E.fmtTime(a.timeS), 'ritmo', E.fmtPace(a.paceS), 'FC', a.hr, 'melhor 1 km', E.fmtTime(a.best[1000]));
  });
  await check('FIT teste 10 km: melhor esforço de 10 km ≈ 47:30', async () => {
    const [a] = await D.parseFile('test10k.fit', rd('test10k.fit')); all.push(a);
    assert(Math.abs(a.best[10000] - 2850) <= 3, a.best[10000]); console.log('       melhor 10 km', E.fmtTime(a.best[10000]), 'VDOT', D.vdotOf(a).toFixed(1));
  });
  await check('GPX: distância por coordenadas e FC', async () => {
    const [a] = await D.parseFile('easy.gpx', rd('easy.gpx')); all.push(a);
    assert(Math.abs(a.distKm - 8) < 0.05, a.distKm); assert(Math.abs(a.timeS - 2920) < 10, a.timeS); assert(a.hr, 'sem FC');
  });
  await check('TCX: voltas e registos', async () => {
    const [a] = await D.parseFile('long.tcx', rd('long.tcx')); all.push(a);
    assert(Math.abs(a.distKm - 14) < 0.01, a.distKm); assert(Math.abs(a.timeS - 5180) < 5, a.timeS);
  });
  await check('ZIP do Garmin (export original) e zip dentro de zip', async () => {
    const a = await D.parseFile('export.zip', rd('export.zip')); assert.strictEqual(a.length, 1); assert.strictEqual(a[0].distKm, 10.5);
    const b = await D.parseFile('bulk.zip', rd('bulk.zip')); assert.strictEqual(b.length, 2, b.length);
  });
  await check('FIT do SDK oficial da Garmin (campos de developer, strings, enhanced speed)', async () => {
    const [a] = await D.parseFile('garmin_sdk.fit', rd('garmin_sdk.fit'));
    assert(Math.abs(a.distKm - 9.455) < 0.01, a.distKm); assert.strictEqual(a.timeS, 3000); assert.strictEqual(a.hr, 160);
    assert.strictEqual(a.maxHr, 178); assert.strictEqual(a.ascent, 42); assert(Math.abs(a.best[5000] - 1450) <= 2, a.best[5000]);
  });
  await check('CSV do Garmin Connect em português (lista de atividades)', async () => {
    const a = await D.parseFile('Activities.csv', rd('garmin_pt.csv'));
    assert.strictEqual(a.length, 10, 'só corridas: ' + a.length);
    const l = a[0]; assert.strictEqual(l.distKm, 15.03); assert.strictEqual(l.timeS, 85 * 60 + 2); assert.strictEqual(l.hr, 158); assert.strictEqual(l.ascent, 257);
    assert.strictEqual(new Date(l.startS * 1000).getHours(), 7); assert.strictEqual(l.title, 'Loulé - 15km Long Run');
    const b = D.baseline(a, new Date(2026, 11, 13, 12).getTime() / 1000);
    console.log('       base:', JSON.stringify({ km: b.weeklyKm, dias: b.daysPerWeek, vdot: b.vdot, corridas: b.runs }), '→ 10 km ≈', E.fmtTime(E.predictRaceTime(b.vdot, 10000)));
    assert(b.weeklyKm >= 15 && b.weeklyKm <= 20); assert(b.vdot > 38 && b.vdot < 46);
  });
  await check('CSV em inglês (vírgulas dentro de aspas, milhares, passadeira, caminhada excluída)', async () => {
    const a = await D.parseFile('Activities.csv', rd('garmin_en.csv'));
    assert.strictEqual(a.length, 2); assert.strictEqual(a[0].ascent, 1257); assert.strictEqual(a[0].title, 'Run, with comma');
  });
  await check('CSV com ponto e vírgula e vírgula decimal', async () => {
    const t = 'Tipo de atividade;Data;Distância;Tempo;FC Média\nCorrida;11/12/2026 07:30;15,03;01:25:11;158\n';
    const a = D.parseCsv(t); assert.strictEqual(a.length, 1); assert.strictEqual(a[0].distKm, 15.03);
    const d = new Date(a[0].startS * 1000); assert.strictEqual(d.getDate(), 11); assert.strictEqual(d.getMonth(), 11);
  });
  await check('Ficheiro inválido dá erro claro', async () => {
    await assert.rejects(D.parseFile('x.fit', new ArrayBuffer(20)));
  });
  await check('Base inicial a partir das corridas', async () => {
    const now = Date.parse('2026-12-01T12:00:00Z') / 1000;
    const b = D.baseline(all, now); console.log('      ', JSON.stringify({ km: b.weeklyKm, dias: b.daysPerWeek, vdot: b.vdot, corridas: b.runs }));
    assert(b.vdot > 40 && b.vdot < 45, b.vdot); assert.strictEqual(b.runs, 4);
  });
  await check('Ligação ao plano: marca treinos e lê o tempo do teste', async () => {
    const plan = E.generatePlan({ mode: 'improve', distanceKm: 10, weeks: 10, daysPerWeek: 4, weeklyKm: 27, currentTime: '49:15', startDate: '2026-11-16' });
    // corrida de terça 17/11 = treino de terça; teste 10 km a 22/11 (domingo S1 é longo, não teste) → associa ao longo
    const r = D.matchActivities(plan, all, {});
    console.log('      ', r.matches.map((m) => m.workoutId + (m.timeS ? ' ' + E.fmtTime(m.timeS) : '')).join(', '));
    assert(r.matches.find((m) => m.workoutId === 'w1d1'), 'terça S1');
    const final = plan.weeks[9].days.find((d) => d && d.type === 'test');
    const fake = { ...all[1], id: 'aT', startS: Date.parse('2027-01-24T09:00:00Z') / 1000 };
    const r2 = D.matchActivities(plan, [fake], {}); const m = r2.matches[0];
    assert.strictEqual(m.workoutId, final.id); assert(Math.abs(m.timeS - 2850) < 5, m.timeS);
  });
  process.exit(fails ? 1 : 0);
})();
