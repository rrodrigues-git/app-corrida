/*
 * Motor de planos de corrida
 * ---------------------------------------------------------------
 * Base científica (resumo):
 *  - Ritmos: modelo VDOT de Daniels & Gilbert (1979), "Daniels' Running
 *    Formula". O VDOT é calculado a partir de um resultado de prova e dá os
 *    ritmos E (fácil), M (maratona), T (limiar), I (intervalos), R (repetições).
 *  - Limites por sessão (Daniels): I ≤ min(8% do volume semanal, 10 km);
 *    T ≤ 10% do volume semanal (com mínimo prático de 20 min); R ≤ 5%.
 *  - Distribuição de intensidade ~80/20 (Seiler; meta-análises de 2018-2024):
 *    2 sessões de qualidade por semana, o resto fácil.
 *  - Progressão: volume sobe ≤10%/semana, semana de descarga a cada 4.ª
 *    (≈75% do volume), afinação no fim.
 *  - Adaptação: ritmos recalculados após cada teste/prova e ajustados com o
 *    cumprimento e o esforço percebido (RPE) registados.
 *
 * Unidades: distâncias em metros (m) ou km, ritmos em segundos por km,
 * tempos em segundos. Dias: 0 = segunda ... 6 = domingo.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RunEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- VDOT
  function vo2AtVelocity(v) { // v em m/min
    return -4.60 + 0.182258 * v + 0.000104 * v * v;
  }
  function fractionSustainable(tMin) {
    return 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);
  }
  function vdotFromRace(distanceM, timeS) {
    const t = timeS / 60;
    const v = distanceM / t;
    return vo2AtVelocity(v) / fractionSustainable(t);
  }
  function velocityForVo2(vo2) { // inverso de vo2AtVelocity
    const a = 0.000104, b = 0.182258, c = -4.60 - vo2;
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }
  function paceAtFraction(vdot, f) { // s/km
    return 60000 / velocityForVo2(vdot * f);
  }
  function predictRaceTime(vdot, distanceM) {
    let lo = distanceM / 1000 * 120, hi = distanceM / 1000 * 900; // 2:00 a 15:00 /km
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (vdotFromRace(distanceM, mid) > vdot) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function trainingPaces(vdot) {
    const mPace = predictRaceTime(vdot, 42195) / 42.195;
    return {
      E: [paceAtFraction(vdot, 0.70), paceAtFraction(vdot, 0.65)], // [rápido, lento] ≈ tabelas de Daniels
      M: mPace,
      T: paceAtFraction(vdot, 0.88),
      I: paceAtFraction(vdot, 0.975),
      R: paceAtFraction(vdot, 0.975) - 15, // ≈ 6 s/400 m mais rápido que I
      race: (dKm) => predictRaceTime(vdot, dKm * 1000) / dKm
    };
  }

  // ------------------------------------------------------------- formatos
  function fmtPace(s) {
    s = Math.round(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function fmtTime(s) {
    s = Math.round(s);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')
      : m + ':' + String(r).padStart(2, '0');
  }
  // Aceita "49:15", "49.15", "49,15", "49'15", "49m15s", "1:45:00", "1h45", "1.45.00".
  // Um número sozinho ("49") é lido como minutos.
  function parseTime(str) {
    if (str == null || str === '') return null;
    if (typeof str === 'number') return str > 0 ? str : null;
    let t = String(str).trim().toLowerCase()
      .replace(/\s*(min|m|')\s*/g, ':').replace(/\s*h\s*/g, ':').replace(/["″s]/g, '')
      .replace(/[.,;\s]+/g, ':').replace(/:+/g, ':').replace(/^:|:$/g, '');
    if (!t) return null;
    const p = t.split(':');
    if (/h/.test(String(str).toLowerCase()) && p.length === 2) p.push('0'); // "1h45" = 1:45:00
    if (p.length > 3 || p.some((x) => !/^\d+$/.test(x))) return null;
    const n = p.map(Number);
    if (n.length === 1) return n[0] > 0 ? n[0] * 60 : null; // só minutos
    if (n.slice(1).some((x) => x >= 60)) return null;
    const s = n.reduce((acc, x) => acc * 60 + x, 0);
    return s > 0 ? s : null;
  }
  // Ritmo plausível para um resultado de prova: entre 2:30 e 12:00 por km.
  function checkTime(distanceKm, s) {
    if (!s) return 'Tempo inválido. Escreve, por exemplo, 49:15 ou 1:45:00.';
    const pace = s / distanceKm;
    if (pace < 150) return `${fmtTime(s)} em ${String(distanceKm).replace('.', ',')} km dá ${fmtPace(pace)}/km, rápido demais. Confirma o tempo (ex.: 49:15).`;
    if (pace > 720) return `${fmtTime(s)} em ${String(distanceKm).replace('.', ',')} km dá ${fmtPace(pace)}/km, lento demais para calcular ritmos. Confirma o tempo.`;
    return null;
  }

  // ------------------------------------------------------------ escadas
  // Sessões ordenadas da mais fácil para a mais exigente.
  const Q_TYPES = ['threshold', 'interval', 'reps', 'racepace'];
  // Formatos ordenados do mais fácil para o mais exigente. As repetições são
  // calculadas a partir do limite da sessão, por isso a progressão faz-se
  // sobretudo com blocos mais longos (mais difícil de sustentar) e, quando o
  // volume sobe, também com mais trabalho total.
  const T_FORMATS = [5, 6, 8, 10, 12, 15, 20, 25, 30]; // minutos por bloco
  const I_FORMATS = [400, 500, 600, 800, 1000, 1200, 1600]; // metros
  const R_FORMATS = [200, 300, 400];
  const RP_FORMATS = { 5: [800, 1000, 1200, 1600], 10: [1000, 1500, 2000, 2500, 3000],
    21.1: [2000, 3000, 4000, 5000, 6000], 42.2: [6000, 8000, 10000, 12000, 14000, 16000] };
  const LONG_TARGET = { 5: 12, 10: 16, 21.1: 20, 42.2: 32 };
  const LONG_FRACTION = { 5: 0.35, 10: 0.35, 21.1: 0.38, 42.2: 0.45 }; // fração máx. do volume semanal
  const LONG_MAX_MIN = { 5: 150, 10: 150, 21.1: 150, 42.2: 180 };
  const VOLUME_CAP = { 5: 45, 10: 55, 21.1: 65, 42.2: 85 };

  // Escolhe [comprimento, repetições] dentro do limite `cap`, avançando na lista
  // com o progresso da fase (0 → 1).
  function pickFormat(lengths, progress, cap, minReps, maxReps, extra) {
    const ok = lengths.map((l) => [l, Math.min(maxReps, Math.floor(cap / l))])
      .filter(([l, r]) => r >= minReps && (!extra || extra(r, l)));
    if (!ok.length) return [lengths[0], minReps];
    return ok[Math.min(ok.length - 1, Math.round(Math.max(0, progress) * (ok.length - 1)))];
  }

  // ------------------------------------------------------- construtores
  // Aquecimento/arrefecimento: mais curtos com volumes baixos (definidos semana a semana).
  const cfg = { wu: 2000, cd: 1500 };

  function stepDist(m, pace) { return m / 1000 * pace; }

  function makeWorkout(type, title, steps, why, paces) {
    let dist = 0, dur = 0;
    const walk = (list, mult) => list.forEach((s) => {
      if (s.kind === 'repeat') return walk(s.steps, mult * s.times);
      const pace = s.pace ? (Array.isArray(s.pace) ? (s.pace[0] + s.pace[1]) / 2 : s.pace) : paces.E[1];
      if (s.distanceM) { dist += s.distanceM * mult; dur += stepDist(s.distanceM, pace) * mult; }
      else if (s.durationS) { dur += s.durationS * mult; dist += s.durationS / pace * 1000 * mult; }
    });
    walk(steps, 1);
    return { type, title, steps, why, distanceKm: Math.round(dist / 100) / 10, durationMin: Math.round(dur / 60) };
  }

  const WHY = {
    easy: 'Corrida fácil: constrói a base aeróbia e ajuda a recuperar. Deves conseguir conversar.',
    long: 'O longo aumenta a resistência e a capacidade de usar gordura como combustível.',
    threshold: 'O limiar treina-te a aguentar ritmos rápidos durante mais tempo sem acumular fadiga.',
    interval: 'Os intervalos melhoram o VO2máx, a tua potência aeróbia máxima.',
    reps: 'Repetições curtas e rápidas melhoram a economia e a técnica de corrida, sem grande fadiga.',
    racepace: 'Treino ao ritmo de prova: ensina o corpo e a cabeça a sentir o ritmo alvo.',
    test: 'Teste de esforço máximo: serve para recalcular todos os teus ritmos.',
    race: 'Dia de prova! Arranca controlado e acelera na segunda metade.',
    strength: 'A força reduz o risco de lesão e melhora a economia de corrida.'
  };

  function easyRun(km, paces) {
    return makeWorkout('easy', 'Corrida fácil', [{ kind: 'run', distanceM: km * 1000, pace: paces.E, label: 'Fácil' }], WHY.easy, paces);
  }
  function longRun(km, paces, finish) {
    const steps = [];
    if (finish) {
      steps.push({ kind: 'run', distanceM: (km - finish.km) * 1000, pace: paces.E, label: 'Fácil' });
      steps.push({ kind: 'run', distanceM: finish.km * 1000, pace: finish.pace, label: finish.label });
    } else steps.push({ kind: 'run', distanceM: km * 1000, pace: paces.E, label: 'Fácil' });
    return makeWorkout('long', finish ? 'Longo com final rápido' : 'Longo', steps, WHY.long, paces);
  }
  function thresholdRun(reps, min, paces) {
    const work = { kind: 'run', durationS: min * 60, pace: paces.T, label: 'Limiar' };
    const main = reps > 1
      ? { kind: 'repeat', times: reps, steps: [work, { kind: 'recovery', durationS: Math.max(60, min * 12), pace: null, label: 'Trote' }] }
      : work;
    return makeWorkout('threshold', reps > 1 ? `Limiar ${reps}×${min} min` : `Limiar ${min} min seguidos`,
      [{ kind: 'warmup', distanceM: cfg.wu, pace: paces.E, label: 'Aquecimento' }, main,
        { kind: 'cooldown', distanceM: cfg.cd, pace: paces.E, label: 'Arrefecimento' }], WHY.threshold, paces);
  }
  function intervalRun(m, reps, pace, paces, type, label) {
    const workS = m / 1000 * pace;
    const recS = type === 'reps' ? workS * 2 : Math.max(60, workS * 0.9);
    const t = type || 'interval';
    const distTxt = m >= 1000 ? (m / 1000).toString().replace('.', ',') + ' km' : m + ' m';
    return makeWorkout(t, `${label || 'Intervalos'} ${reps > 1 ? reps + '×' : ''}${distTxt}`,
      [{ kind: 'warmup', distanceM: cfg.wu, pace: paces.E, label: 'Aquecimento' },
        reps > 1 ? { kind: 'repeat', times: reps, steps: [{ kind: 'run', distanceM: m, pace, label: label || 'Intervalo' }, { kind: 'recovery', durationS: Math.round(recS), pace: null, label: 'Trote' }] }
          : { kind: 'run', distanceM: m, pace, label: label || 'Intervalo' },
        { kind: 'cooldown', distanceM: cfg.cd, pace: paces.E, label: 'Arrefecimento' }], WHY[t], paces);
  }
  function testRun(km, paces, isRace) {
    return makeWorkout(isRace ? 'race' : 'test', isRace ? `Prova ${km} km` : `Teste ${km} km`,
      [{ kind: 'warmup', distanceM: cfg.wu, pace: paces.E, label: 'Aquecimento + 4 acelerações' },
        { kind: 'run', distanceM: km * 1000, pace: null, label: 'Esforço máximo' },
        { kind: 'cooldown', distanceM: cfg.cd, pace: paces.E, label: 'Arrefecimento' }], isRace ? WHY.race : WHY.test, paces);
  }
  // A força também progride: resistência muscular → força → potência → manutenção.
  function strengthSession(w, phase) {
    const P = {
      base: { t: 'Força: base', ex: ['Agachamento com peso do corpo 3×12', 'Lunges alternados 3×10 por perna', 'Elevação de gémeos 3×15', 'Prancha 3×30 s', 'Ponte de glúteos 3×15'] },
      build: { t: 'Força: carga', ex: ['Agachamento búlgaro 3×8 por perna (com carga)', 'Peso morto romeno 3×8', 'Elevação de gémeos a uma perna 3×12', 'Prancha lateral 3×30 s por lado', 'Step-up 3×8 por perna'] },
      specific: { t: 'Força: potência', ex: ['Agachamento búlgaro 3×6 por perna (carga alta)', 'Peso morto romeno 3×6', 'Saltos para caixa 3×5', 'Saltitar (pogo jumps) 3×20', 'Prancha 3×45 s'] },
      taper: { t: 'Força: manutenção', ex: ['Agachamento búlgaro 2×6 por perna', 'Elevação de gémeos 2×12', 'Prancha 2×30 s'] }
    };
    const k = P[phase] ? phase : 'taper';
    return { type: 'strength', title: P[k].t, steps: [], why: WHY.strength, distanceKm: 0, durationMin: k === 'taper' ? 20 : 30, exercises: P[k].ex };
  }

  // ------------------------------------------------------------ fases
  function phasesFor(weeks, distanceKm, mode) {
    if (mode === 'maintain') {
      const l = [];
      for (let i = 0; i < weeks - 1; i++) l.push({ phase: 'maintain', i, n: weeks - 1 });
      l.push({ phase: 'test', i: 0, n: 1 });
      return l;
    }
    const taper = distanceKm >= 42 ? 2 : 1;
    const rest = weeks - taper;
    const base = Math.max(1, Math.round(rest * 0.3));
    const specific = Math.max(1, Math.round(rest * 0.25));
    const build = Math.max(1, rest - base - specific);
    const list = [];
    for (let i = 0; i < base; i++) list.push({ phase: 'base', i, n: base });
    for (let i = 0; i < build; i++) list.push({ phase: 'build', i, n: build });
    for (let i = 0; i < specific; i++) list.push({ phase: 'specific', i, n: specific });
    for (let i = 0; i < taper; i++) list.push({ phase: mode === 'race' ? 'taper' : 'test', i, n: taper });
    return list.slice(0, weeks);
  }
  const PHASE_LABEL = { base: 'Base', build: 'Desenvolvimento', specific: 'Específico', taper: 'Afinação', test: 'Teste', maintain: 'Manutenção' };

  // Qualquer distância usa o "perfil" de treino da distância-padrão mais próxima.
  function profileKey(km) { return km <= 7 ? 5 : km <= 15 ? 10 : km <= 30 ? 21.1 : 42.2; }
  // Volume mínimo recomendado no pico, por perfil (km/semana) e dias mínimos.
  const MIN_PEAK = { 5: 20, 10: 25, 21.1: 35, 42.2: 50 };
  const MIN_DAYS = { 5: 3, 10: 3, 21.1: 3, 42.2: 4 };

  /**
   * Avalia se um objetivo é realista até à data da prova.
   * Base: Daniels — sem provas pelo meio, ganha-se ~1 VDOT a cada 4-6 semanas
   * (usamos 5). Ganho esperado = semanas / 5 (máx. 4).
   *  realista: diferença ≤ ganho esperado; ambicioso: ≤ 1,5× + 0,5; senão irrealista.
   */
  function assessGoal(a) {
    const PK = profileKey(a.distanceKm);
    const out = { status: 'nogoal', volumeIssues: [] };
    const curS = parseTime(a.currentTime);
    const goalS = parseTime(a.goalTime);
    const v0 = Math.max(10, a.weeklyKm || 0);
    const peak = Math.min(Math.max(v0, VOLUME_CAP[PK]), v0 * 1.4);
    if (peak < MIN_PEAK[PK]) out.volumeIssues.push(`Com ${Math.round(v0)} km/semana chegas a ~${Math.round(peak)} km no pico; para ${String(a.distanceKm).replace('.', ',')} km recomenda-se pelo menos ${MIN_PEAK[PK]} km. Começa com mais volume ou escolhe uma prova mais tarde.`);
    if ((a.daysPerWeek || 4) < MIN_DAYS[PK]) out.volumeIssues.push(`Para esta distância recomenda-se pelo menos ${MIN_DAYS[PK]} dias de corrida por semana.`);
    if (!curS) { out.status = goalS ? 'unknown' : 'nogoal'; return out; }
    const cur = vdotFromRace((a.currentTimeDistanceKm || a.distanceKm) * 1000, curS);
    out.currentVdot = cur;
    out.predictedNow = predictRaceTime(cur, a.distanceKm * 1000);
    const gain = Math.min(4, (a.weeks || 10) / 5);
    out.expectedVdot = cur + gain;
    out.predictedAtDate = predictRaceTime(cur + gain, a.distanceKm * 1000);
    if (!goalS) return out;
    const g = vdotFromRace(a.distanceKm * 1000, goalS);
    out.goalVdot = g;
    const gap = g - cur;
    out.weeksNeeded = Math.max(0, Math.ceil(gap * 5));
    out.status = gap <= gain ? 'realistic' : gap <= gain * 1.5 + 0.5 ? 'ambitious' : 'unrealistic';
    if (gap > 4) out.multiCycle = true; // mais de um ciclo de treino
    return out;
  }

  // dias das sessões (0 = seg): [Q1, Q2, longo, ...fáceis]
  const SCHEDULE = {
    3: { q1: 1, q2: 3, long: 6, easy: [], strength: 4 },
    4: { q1: 1, q2: 4, long: 6, easy: [2], strength: 3 },
    5: { q1: 1, q2: 4, long: 6, easy: [2, 5], strength: 3 },
    6: { q1: 1, q2: 4, long: 6, easy: [0, 2, 5], strength: 3 }
  };

  // ----------------------------------------------------------- gerador
  /**
   * opts: {
   *   mode: 'race' | 'improve',
   *   distanceKm: 5 | 10 | 21.1 | 42.2,
   *   weeks: número de semanas (6-24),
   *   daysPerWeek: 3-6,
   *   weeklyKm: volume atual,
   *   currentTime: "49:15" (na distância do objetivo) ou null,
   *   currentTimeDistanceKm: distância desse tempo (por omissão = distanceKm),
   *   goalTime: "1:45:00" (opcional, modo prova),
   *   strength: bool,
   *   startDate: "2026-12-07" (segunda-feira)
   *   mods: { vdotDelta, volumeFactor, holds: {semana: n} } (adaptação)
   * }
   */
  function generatePlan(opts) {
    const o = Object.assign({ mode: 'improve', distanceKm: 10, weeks: 10, daysPerWeek: 4, weeklyKm: 25, strength: true, mods: {} }, opts);
    o.daysPerWeek = Math.min(6, Math.max(3, o.daysPerWeek));
    o.weeks = Math.min(24, Math.max(6, o.weeks));
    if (o.mode === 'maintain') o.weeks = 6;
    const mods = Object.assign({ vdotDelta: 0, volumeFactor: 1, holds: {}, moves: {}, limits: {}, reentry: {} }, o.mods);
    const warnings = [];
    const PK = profileKey(o.distanceKm);

    // Forma física atual
    let vdot, needsTest = false;
    let curS = parseTime(o.currentTime);
    if (curS && checkTime(o.currentTimeDistanceKm || o.distanceKm, curS)) {
      warnings.push('O tempo atual indicado não é plausível e foi ignorado.');
      curS = null;
    }
    if (curS) vdot = vdotFromRace((o.currentTimeDistanceKm || o.distanceKm) * 1000, curS);
    else {
      needsTest = true;
      // estimativa conservadora a partir do volume até ao teste da semana 1
      vdot = Math.min(45, 28 + o.weeklyKm * 0.25);
      warnings.push('Sem tempo atual: a semana 1 começa com um teste de 5 km para calcular os teus ritmos.');
    }
    vdot += mods.vdotDelta;
    const paces = trainingPaces(vdot); // ritmos da semana de partida

    // Ritmo de prova (objetivo realista ou ambicioso?)
    let goalVdot = null;
    const goalS = parseTime(o.goalTime);
    if (goalS && !checkTime(o.distanceKm, goalS)) {
      goalVdot = vdotFromRace(o.distanceKm * 1000, goalS);
      const ag = assessGoal(Object.assign({}, o, { currentTime: curS }));
      if (ag.status === 'ambitious') warnings.push('Objetivo ambicioso: possível, mas só se o treino correr muito bem.');
      if (ag.status === 'unrealistic') warnings.push(`Objetivo acima do que é provável até à data (previsão ~${fmtTime(ag.predictedAtDate)}). Os ritmos de treino seguem a tua forma real e há testes a meio para rever o objetivo.`);
    }
    if (o.mode !== 'maintain') assessGoal(o).volumeIssues.forEach((v) => warnings.push(v));

    // Volumes semanais
    const phases = phasesFor(o.weeks, PK, o.mode);
    if (o.weeklyKm < 15) warnings.push('Abaixo de 15 km por semana o plano parte de 15 km. Se estás a começar a correr, faz primeiro umas semanas só de corrida fácil.');
    const v0 = Math.max(15, Math.min(120, o.weeklyKm)) * mods.volumeFactor;
    const cap = Math.max(v0, VOLUME_CAP[PK] || 55);
    const peak = o.mode === 'maintain' ? v0 : Math.min(cap, v0 * 1.4);
    const volumes = [];
    let last = v0, lastLoad = v0;
    const buildWeeks = phases.filter((p) => p.phase !== 'taper' && p.phase !== 'test').length;
    const step = buildWeeks > 1 ? (peak - v0) / (buildWeeks - 1) : 0;
    phases.forEach((p, w) => {
      const deload = (w + 1) % 4 === 0 && p.phase !== 'taper' && p.phase !== 'test';
      let v;
      if (o.mode === 'maintain') v = (deload || p.phase === 'test') ? v0 * 0.8 : v0;
      else if (p.phase === 'taper' || p.phase === 'test') v = p.i === p.n - 1 ? peak * 0.6 : peak * 0.8;
      else if (deload) v = lastLoad * 0.75;
      else { v = Math.min(lastLoad * 1.10, v0 + step * w, peak); lastLoad = v; }
      p.deload = deload;
      volumes.push(Math.round(v));
      last = v;
    });

    // Progressão dos ritmos (Daniels): sem prova pelo meio e com os treinos a
    // correr bem, +1 VDOT a cada 4-6 semanas, nunca mais depressa. Aqui: +1 a
    // cada 4 semanas desde a última medição (teste/prova), no máximo +3.
    // Semanas "seguradas" pela adaptação atrasam esta subida.
    const anchor = mods.anchorWeek || (needsTest ? 1 : 0);
    // Testes intermédios (objetivo irrealista mantido): a ~45% e ~75% do plano, fora de descargas.
    const checkpoints = [];
    if (o.checkpoints && o.mode === 'race') [0.45, 0.75].forEach((f) => {
      let i = Math.round((o.weeks - 1) * f);
      while (i < o.weeks - 2 && phases[i] && phases[i].deload) i++;
      if (i > 0 && i < o.weeks - 2 && !checkpoints.includes(i)) checkpoints.push(i);
    });
    let held = 0, alt = 0;
    const sched = SCHEDULE[o.daysPerWeek];
    const weeksOut = phases.map((p, w) => {
      held += mods.holds[w + 1] || 0;
      const reentry = !!mods.reentry[w + 1];
      const vol = reentry ? Math.round(volumes[w] * 0.65) : volumes[w];
      const lowVol = vol < 25;
      cfg.wu = lowVol ? 1500 : 2000; cfg.cd = lowVol ? 1000 : 1500;
      const bumps = w > anchor ? Math.min(3, Math.max(0, Math.floor((w - anchor - held) / 4))) : 0;
      const wVdot = vdot + bumps;
      const paces = trainingPaces(wVdot);
      const rpVdot = goalVdot ? Math.min(goalVdot, wVdot + 2) : wVdot;
      const racePace = predictRaceTime(rpVdot, o.distanceKm * 1000) / o.distanceKm;

      const prog = p.n > 1 ? Math.max(0, (p.i - held) / (p.n - 1)) : 1;
      const progEff = p.deload ? Math.max(0, prog - 0.34) : prog;
      // Limites por sessão (Daniels): T ≤ 10% (mín. 20 min), I ≤ min(8%, 10 km), R ≤ 5%.
      const tCapMin = Math.max(20, vol * 0.10 * paces.T / 60);
      const iCapM = Math.min(10000, vol * 0.08 * 1000);
      const rCapM = Math.max(1200, vol * 0.05 * 1000);
      const rpCapM = Math.max(3000, vol * 0.2 * 1000);

      let q1 = null, q2 = null, long = null;
      const lf = LONG_FRACTION[PK] || 0.35;
      const longKm = Math.round(Math.min(LONG_TARGET[PK] || 16,
        Math.max(vol * 0.28, Math.min(vol * lf, o.weeklyKm * 0.35 + w * 1.2)),
        (LONG_MAX_MIN[PK] || 150) * 60 / paces.E[1]));
      const lastWeek = w === o.weeks - 1;
      const T = (pp) => { const f = pickFormat(T_FORMATS, pp, tCapMin, 1, 5, (r, l) => r >= 2 || l >= 15); return thresholdRun(f[1], f[0], paces); };
      const I = (pp) => { const f = pickFormat(I_FORMATS, pp, iCapM, 3, 8); return intervalRun(f[0], f[1], paces.I, paces); };
      const R = (pp) => { const f = pickFormat(R_FORMATS, pp, rCapM, 4, 10); return intervalRun(f[0], f[1], paces.R, paces, 'reps', 'Repetições'); };
      const RP = (pp) => { const L = RP_FORMATS[PK] || RP_FORMATS[10]; const single = PK >= 42;
        const f = pickFormat(L, pp, rpCapM, single ? 1 : 2, single ? 1 : 6);
        return intervalRun(f[0], f[1], racePace, paces, 'racepace', 'Ritmo de prova'); };

      if (w === 0 && needsTest) q1 = testRun(5, paces, false);
      const checkpoint = checkpoints.includes(w);
      if (checkpoint && !q1) q1 = testRun(PK >= 21 ? 10 : 5, paces, false);
      if (p.phase === 'maintain') {
        // Manutenção: 1 qualidade por semana (limiar e intervalos alternados), +1 curta com 5+ dias.
        if (!q1) q1 = w % 2 === 0 ? T(0.4 + progEff * 0.4) : I(0.4 + progEff * 0.4);
        q2 = !p.deload && o.daysPerWeek >= 5 ? R(progEff) : null;
        long = longRun(longKm, paces);
      } else if (p.phase === 'base') {
        if (!q1) q1 = T(progEff * 0.5);
        q2 = p.deload ? null : R(progEff);
        long = longRun(longKm, paces);
      } else if (p.phase === 'build') {
        if (!q1) q1 = T(0.35 + progEff * 0.65);
        q2 = p.deload ? null : I(progEff);
        long = longRun(longKm, paces);
      } else if (p.phase === 'specific') {
        if (!q1) q1 = RP(progEff);
        if (PK <= 10) {
          q2 = p.deload ? null : I(0.5 + progEff * 0.5);
          long = longRun(longKm, paces);
        } else {
          q2 = p.deload ? null : T(0.6 + progEff * 0.4);
          long = longRun(longKm, paces, p.deload ? null : { km: PK >= 42 ? 6 : 3, pace: racePace, label: 'Ritmo de prova' });
        }
      } else if (o.mode === 'maintain') { // semana de teste da manutenção
        q1 = null; q2 = null;
        long = testRun(5, paces, false);
      } else { // afinação / teste
        q1 = intervalRun(1000, PK >= 21 ? 3 : 4, racePace, paces, 'racepace', 'Ritmo de prova');
        q2 = null;
        long = lastWeek ? testRun(o.distanceKm, paces, o.mode === 'race')
          : longRun(Math.round(longKm * 0.7), paces);
      }

      // Com 3 dias por semana, ou com pouco volume (< 25 km), fica 1 treino de qualidade
      // + fácil(eis) + longo, para manter ~80% das sessões fáceis (Seiler). O tipo de
      // qualidade alterna de semana para semana; o teste tem sempre prioridade.
      let oneQuality = false;
      if ((o.daysPerWeek === 3 || lowVol) && q1 && q2) {
        if (!(q1.type === 'test' || alt % 2 === 0)) q1 = q2;
        alt++;
        q2 = null; oneQuality = true;
      }

      // Semana de reentrada depois de uma paragem: só fácil, longo mais curto.
      if (reentry && !(lastWeek)) {
        if (!(q1 && q1.type === 'test')) q1 = null;
        q2 = null;
        if (long && long.type === 'long') long = longRun(Math.max(6, Math.round(longKm * 0.75)), paces);
      }

      // O longo é a corrida mais longa da semana (mín. 6 km).
      const finOf = (l) => l && l.steps.length > 1 ? { km: l.steps[1].distanceM / 1000, pace: l.steps[1].pace, label: l.steps[1].label } : null;
      if (long && long.type === 'long') {
        const minLong = Math.min(LONG_TARGET[PK] || 16, Math.max(6, ...[q1, q2].filter((x) => x && x.type !== 'test').map((x) => Math.ceil(x.distanceKm))));
        if (long.distanceKm < minLong) { const f = finOf(long); long = longRun(minLong, paces, f && minLong > f.km + 4 ? f : null); }
      }

      // Distribuir o resto do volume pelos dias fáceis
      const days = Array(7).fill(null);
      days[sched.q1] = q1;
      if (q2) days[sched.q2] = q2;
      days[sched.long] = long;
      const fixedKm = [q1, q2, long].filter(Boolean).reduce((a, x) => a + x.distanceKm, 0);
      let easyDays = sched.easy.slice();
      if (!q2) easyDays.push(sched.q2);
      if (!q1) easyDays.push(sched.q1);
      if (lastWeek) easyDays = easyDays.slice(0, 1);
      const minEasy = lowVol ? 3 : 4;
      const longKmNow = () => (days[sched.long] && days[sched.long].type === 'long' ? days[sched.long].distanceKm : 99);
      const makeEasy = (km, d) => {
        const er = easyRun(km, paces);
        if ((p.deload || reentry || oneQuality) && d === sched.q2) { // fácil com acelerações
          er.title = 'Fácil + 6 acelerações';
          er.steps.push({ kind: 'repeat', times: 6, steps: [{ kind: 'run', durationS: 20, pace: paces.R, label: 'Aceleração' }, { kind: 'recovery', durationS: 60, pace: null, label: 'Andar/trote' }] });
        }
        return er;
      };
      if (easyDays.length) {
        // Uma corrida fácil nunca passa de ~85% do longo.
        const longCap = Math.max(minEasy, longKmNow() * 0.85);
        const per = Math.max(minEasy, Math.min(14, longCap, (vol - fixedKm) / easyDays.length));
        easyDays.forEach((d) => { days[d] = makeEasy(Math.round(per), d); });
      }
      if (o.strength && !p.deload && !reentry && !(lastWeek)) {
        const sd = days[sched.strength] ? [0, 2, 3, 5].find((d) => !days[d]) : sched.strength;
        if (sd !== undefined) days[sd] = strengthSession(w, p.phase);
      }
      // Semana >12% acima do alvo (fora da semana final): aliviar por esta ordem:
      // 1) no específico, a 2.ª qualidade passa a fácil; 2) tirar corridas fáceis simples
      // (nunca abaixo de 2 corridas); 3) encurtar o longo até 25% (sem ficar abaixo das fáceis).
      const total = () => days.filter(Boolean).reduce((a, x) => a + x.distanceKm, 0);
      const runsN = () => days.filter((x) => x && x.type !== 'strength').length;
      if (!lastWeek) {
        if (total() > vol * 1.12 && days[sched.q2] && Q_TYPES.includes(days[sched.q2].type) && p.phase === 'specific') days[sched.q2] = makeEasy(5, sched.q2);
        const plainEasy = () => days.map((x, i) => (x && x.type === 'easy' && x.steps.length === 1 ? i : -1)).filter((i) => i >= 0);
        while (total() > vol * 1.15 && runsN() > 2 && plainEasy().length) days[plainEasy()[0]] = null;
        const lg = days[sched.long];
        if (total() > vol * 1.12 && lg && lg.type === 'long') {
          const maxEasy = Math.max(0, ...days.filter((x) => x && x.type === 'easy').map((x) => x.distanceKm));
          const over = total() - vol * 1.08;
          const newKm = Math.max(6, Math.ceil(maxEasy / 0.85), Math.round(lg.distanceKm * 0.75), Math.round(lg.distanceKm - over));
          if (newKm < lg.distanceKm) { const f = finOf(lg); days[sched.long] = longRun(newKm, paces, f && newKm > f.km + 4 ? f : null); }
        }
      }
      days.forEach((d, i) => { if (d) { d.week = w + 1; d.day = i; d.id = `w${w + 1}d${i}`; } });
      let arranged = days;
      let limited = null;
      if (mods.limits[w + 1]) { limited = mods.limits[w + 1]; arranged = applyLimit(days, limited, p.phase); }
      if (lastWeek && o.raceDay != null && o.raceDay !== sched.long) arranged = swapDays(arranged, sched.long, o.raceDay); // prova no dia certo
      (mods.moves[w + 1] || []).forEach(([from, to]) => { arranged = swapDays(arranged, from, to); });
      const plannedKm = Math.round(arranged.filter(Boolean).reduce((a, x) => a + x.distanceKm, 0));
      return { week: w + 1, phase: p.phase, phaseLabel: reentry ? 'Reentrada' : PHASE_LABEL[p.phase], deload: !!p.deload, reentry, limited,
        conflicts: weekConflicts(arranged), targetKm: vol, plannedKm,
        vdot: Math.round(wVdot * 10) / 10, paces: serializePaces(paces, o.distanceKm, racePace), days: arranged };
    });

    const mid = weeksOut.slice(0, -1).filter((w) => !w.deload && !w.reentry);
    if (mid.length && mid.reduce((a, w) => a + w.plannedKm, 0) < mid.reduce((a, w) => a + w.targetKm, 0) * 0.85)
      warnings.push(o.daysPerWeek <= 4
        ? `Com ${o.daysPerWeek} dias por semana não dá para chegar ao volume alvo sem corridas demasiado longas: o plano dá prioridade à qualidade e ao longo.`
        : 'O volume indicado é alto para estes dias: o plano fica um pouco abaixo, sem corridas fáceis acima de 14 km.');

    // Estimativa no fim = VDOT da última semana (assume que os treinos correm bem).
    const endVdot = weeksOut[weeksOut.length - 1].vdot;

    return {
      version: 2,
      createdAt: new Date().toISOString(),
      opts: o,
      vdot: Math.round(vdot * 10) / 10,
      paces: weeksOut[0].paces,
      currentPrediction: predictRaceTime(vdot, o.distanceKm * 1000),
      estimateEnd: predictRaceTime(endVdot, o.distanceKm * 1000),
      warnings,
      weeks: weeksOut
    };
  }

  function serializePaces(p, dKm, racePace) {
    return { E: p.E, M: p.M, T: p.T, I: p.I, R: p.R, race: racePace };
  }

  // --------------------------------------------------------- adaptação
  // Recuperação após prova/teste (Daniels): 1 dia fácil por cada 3 km de prova.
  function recoveryDays(km) { return Math.ceil(km / 3); }

  // ------------------------------------------------ dias e semanas
  const HARD = ['threshold', 'interval', 'reps', 'racepace', 'long', 'test', 'race'];
  const DAY_PT = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

  // Treinos duros em dias seguidos (ou qualidade na véspera do longo) somam fadiga.
  function weekConflicts(days) {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const a = days[i], b = days[i + 1];
      if (a && b && HARD.includes(a.type) && HARD.includes(b.type))
        out.push(`${a.title} (${DAY_PT[i]}) e ${b.title} (${DAY_PT[i + 1]}) ficam em dias seguidos.`);
    }
    return out;
  }
  function swapDays(days, from, to) {
    const out = days.slice();
    const a = out[from], b = out[to];
    out[from] = b || null; out[to] = a || null;
    if (out[from]) out[from].day = from;
    if (out[to]) out[to].day = to;
    return out;
  }
  // Mantém só os treinos mais importantes da fase, nos dias disponíveis.
  const PRIORITY = {
    base: ['test', 'race', 'threshold', 'long', 'reps', 'easy'],
    build: ['test', 'race', 'interval', 'long', 'threshold', 'easy'],
    specific: ['test', 'race', 'racepace', 'long', 'interval', 'threshold', 'easy'],
    taper: ['race', 'test', 'racepace', 'long', 'easy'],
    test: ['test', 'race', 'racepace', 'long', 'easy']
  };
  function applyLimit(days, avail, phase) {
    const order = PRIORITY[phase] || PRIORITY.base;
    const race = days.find((d) => d && d.type === 'race'); // a prova fica sempre no seu dia
    if (race) avail = avail.filter((x) => x !== race.day);
    const runs = days.filter((d) => d && d.type !== 'strength' && d !== race);
    const rank = (d) => { const r = order.indexOf(d.type); return r < 0 ? 99 : r; };
    const slots = avail.slice().sort((a, b) => a - b);
    const keep = runs.slice().sort((a, b) => rank(a) - rank(b) || b.distanceKm - a.distanceKm).slice(0, slots.length);
    keep.sort((a, b) => a.day - b.day); // mantém a ordem original (qualidade antes do longo)
    const out = Array(7).fill(null);
    if (race) out[race.day] = race;
    keep.forEach((d, i) => { d.day = slots[i]; out[slots[i]] = d; });
    // se sobrar um dia livre e havia força, mete-a
    const str = days.find((d) => d && d.type === 'strength');
    const free = slots.find((x) => !out[x]);
    if (str && free !== undefined) { str.day = free; out[free] = str; }
    return out;
  }
  function regenerate(plan, o, fromWeek) {
    const fresh = generatePlan(o);
    fresh.weeks = plan.weeks.slice(0, fromWeek - 1).concat(fresh.weeks.slice(fromWeek - 1));
    fresh.createdAt = plan.createdAt;
    fresh.adaptNotes = plan.adaptNotes || [];
    return fresh;
  }
  function cloneOpts(plan) {
    const o = JSON.parse(JSON.stringify(plan.opts));
    o.mods = Object.assign({ vdotDelta: 0, volumeFactor: 1, holds: {}, moves: {}, limits: {}, reentry: {} }, o.mods);
    return o;
  }

  /** Opções para mudar um treino de dia: cada dia com o que lá está e avisos. */
  function moveOptions(plan, weekNo, fromDay) {
    const days = plan.weeks[weekNo - 1].days;
    const before = new Set(weekConflicts(days));
    return [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== fromDay).map((d) => {
      const sim = swapDays(days.map((x) => x && Object.assign({}, x)), fromDay, d);
      const warnings = weekConflicts(sim).filter((c) => !before.has(c));
      return { day: d, occupiedBy: days[d] ? days[d].title : null, warnings, best: !days[d] && !warnings.length };
    });
  }
  /** Muda (ou troca) um treino de dia dentro da semana. */
  function moveWorkout(plan, weekNo, fromDay, toDay) {
    const o = cloneOpts(plan);
    (o.mods.moves[weekNo] = o.mods.moves[weekNo] || []).push([fromDay, toDay]);
    const fresh = regenerate(plan, o, weekNo);
    return { plan: fresh, warnings: fresh.weeks[weekNo - 1].conflicts };
  }
  /** Semana com poucos dias livres: availDays = [0..6]. null repõe o plano original. */
  function limitWeek(plan, weekNo, availDays) {
    const o = cloneOpts(plan);
    if (availDays == null) delete o.mods.limits[weekNo]; else o.mods.limits[weekNo] = availDays.slice();
    delete o.mods.moves[weekNo];
    return { plan: regenerate(plan, o, weekNo) };
  }

  // Perda de forma por dias sem correr (Daniels, tabela de regresso após paragem).
  // [dias, sem treino cruzado, com treino cruzado]
  const DETRAIN = [[5, 1, 1], [6, 0.997, 0.998], [7, 0.994, 0.997], [10, 0.985, 0.992], [14, 0.973, 0.986],
    [21, 0.952, 0.976], [28, 0.931, 0.965], [35, 0.910, 0.955], [42, 0.889, 0.944]];
  function detrainFactor(daysOff, cross) {
    const c = cross ? 2 : 1;
    if (daysOff <= 5) return 1;
    for (let i = 1; i < DETRAIN.length; i++) {
      const [d0] = DETRAIN[i - 1], [d1] = DETRAIN[i];
      if (daysOff <= d1) { const t = (daysOff - d0) / (d1 - d0); return DETRAIN[i - 1][c] + t * (DETRAIN[i][c] - DETRAIN[i - 1][c]); }
    }
    return DETRAIN[DETRAIN.length - 1][c];
  }

  /**
   * Ajusta o plano a partir de uma semana concluída.
   * log: { [workoutId]: { done: bool, rpe: 1-10, timeS?: número (testes/provas) } }
   * Regras:
   *  - Teste ou prova registado → recalcula o VDOT com esse tempo.
   *  - Cumpriste < 60% das sessões ou RPE médio da qualidade ≥ 9 →
   *    a próxima semana repete o degrau de progressão e o volume baixa 5%.
   *  - Duas semanas seguidas com tudo feito e RPE de qualidade ≤ 6 →
   *    ritmos +0,5 VDOT (ficam ligeiramente mais rápidos).
   * Devolve um plano novo: semanas já feitas mantêm-se, as seguintes são regeneradas.
   */
  function adaptPlan(plan, weekNo, log, history, extra) {
    history = history || [];
    extra = extra || {};
    const o = cloneOpts(plan);
    const wk = plan.weeks[weekNo - 1];
    const sessions = wk.days.filter((d) => d && d.type !== 'strength');
    const quality = sessions.filter((d) => ['threshold', 'interval', 'reps', 'racepace'].includes(d.type));
    const done = sessions.filter((d) => log[d.id] && log[d.id].done).length;
    const rpes = quality.map((d) => log[d.id] && log[d.id].rpe).filter(Boolean);
    const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
    const notes = [];

    const test = sessions.find((d) => (d.type === 'test' || d.type === 'race') && log[d.id] && log[d.id].timeS);
    if (test) {
      const km = parseFloat(test.title.match(/[\d.,]+/)[0].replace(',', '.'));
      o.currentTime = log[test.id].timeS;
      o.currentTimeDistanceKm = km;
      o.mods.vdotDelta = 0;
      o.mods.anchorWeek = weekNo; // a subida de ritmos volta a contar a partir daqui
      o.mods.holds = {};
      notes.push(`Ritmos recalculados com o teu ${test.title.toLowerCase()} em ${fmtTime(log[test.id].timeS)}.`);
    } else if (done === 0 && sessions.length) {
      // Semana falhada: perda de forma (tabela de Daniels) + semana de reentrada.
      const prev = history[history.length - 1];
      const streak = (prev && prev.missed && prev.week === weekNo - 1 ? prev.streak : 0) + 1;
      const daysOff = 7 * streak;
      // VDOT desta semana (inclui as subidas já ganhas); fica como nova base.
      const weekVdot = wk.vdot || plan.vdot;
      const prevFactor = streak > 1 ? detrainFactor(7 * (streak - 1), extra.crossTraining) : 1;
      const f = detrainFactor(daysOff, extra.crossTraining) / prevFactor;
      o.mods.vdotDelta += (weekVdot - plan.vdot) + weekVdot * (f - 1);
      o.mods.reentry[weekNo + 1] = true;
      o.mods.holds[weekNo + 1] = (o.mods.holds[weekNo + 1] || 0) + Math.min(2, streak);
      o.mods.anchorWeek = weekNo + 1;
      notes.push(streak === 1
        ? `Semana sem treinos: ritmos ${f < 1 ? 'ligeiramente mais lentos' : 'iguais'} e a próxima é de reentrada (só fácil, menos volume).`
        : `${streak} semanas sem treinos: ritmos mais lentos (≈${String(Math.round((1 - detrainFactor(daysOff, extra.crossTraining)) * 1000) / 10).replace('.', ',')}% de forma perdida) e o plano recua na progressão.`);
      const left = plan.weeks.length - weekNo;
      if (o.mode === 'race' && streak >= 2 && left < 6)
        notes.push('Faltam poucas semanas para a prova: o tempo objetivo deve ser revisto em baixa.');
      history.push({ week: weekNo, good: false, missed: true, streak });
    } else if (sessions.length && (done <= 1 || done / sessions.length < 0.6 || (avgRpe && avgRpe >= 9))) {
      o.mods.holds[weekNo + 1] = (o.mods.holds[weekNo + 1] || 0) + 1;
      o.mods.volumeFactor = Math.max(0.8, o.mods.volumeFactor * 0.95);
      notes.push('Semana dura ou incompleta: a próxima repete o degrau de progressão, com um pouco menos de volume.');
    } else {
      const prev = history[history.length - 1];
      const good = done === sessions.length && avgRpe !== null && avgRpe <= 6;
      if (good && prev && prev.good) {
        o.mods.vdotDelta += 0.5;
        notes.push('Duas semanas a cumprir com folga: os ritmos ficaram um pouco mais rápidos.');
      }
      history.push({ week: weekNo, good });
    }
    if (!test && done > 0 && (done / sessions.length < 0.6 || done <= 1)) history.push({ week: weekNo, good: false });

    const fresh = generatePlan(o);
    fresh.weeks = plan.weeks.slice(0, weekNo).concat(fresh.weeks.slice(weekNo));
    fresh.createdAt = plan.createdAt;
    fresh.adaptNotes = (plan.adaptNotes || []).concat(notes.map((n) => ({ week: weekNo, text: n })));
    return { plan: fresh, notes, history };
  }

  // ------------------------------------------- exportação estruturada
  // Formato neutro de passos (aquecimento, repetir N×, alvo de ritmo) pensado
  // para converter mais tarde para a Garmin Training API.
  function toStructured(workout) {
    const conv = (s) => s.kind === 'repeat'
      ? { type: 'repeat', iterations: s.times, steps: s.steps.map(conv) }
      : { type: s.kind, label: s.label,
        end: s.distanceM ? { distanceM: s.distanceM } : { durationS: s.durationS },
        paceTarget: s.pace ? (Array.isArray(s.pace) ? { fastSecKm: Math.round(s.pace[0]), slowSecKm: Math.round(s.pace[1]) }
          : { fastSecKm: Math.round(s.pace - 5), slowSecKm: Math.round(s.pace + 5) }) : null };
    return { name: workout.title, sport: 'running', steps: workout.steps.map(conv) };
  }

  return { vdotFromRace, predictRaceTime, trainingPaces, generatePlan, adaptPlan, toStructured,
    moveOptions, moveWorkout, limitWeek, weekConflicts, detrainFactor, assessGoal, profileKey, recoveryDays,
    fmtPace, fmtTime, parseTime, checkTime, PHASE_LABEL };
});
