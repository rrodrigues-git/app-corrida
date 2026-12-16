/* App de corrida — interface (vanilla JS, sem dependências). Usa window.RunEngine. */
(function () {
  'use strict';
  const E = window.RunEngine;
  const D = window.RunData;
  const FW = window.FitWorkout;
  const KEY = 'app-corrida-v1';
  const root = document.getElementById('root');

  // ------------------------------------------------------------ estado
  let S = load() || { plan: null, log: {}, history: [], closed: {} };
  S.activities = S.activities || [];
  const Y = window.RunSync;
  S.deleted = S.deleted || { log: {}, act: {} };
  let snap = Y.snapshot(S);

  // ------------------------------------------------------- sincronização
  const SYNC_KEY = 'app-corrida-sync', META_KEY = 'app-corrida-syncmeta';
  const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  let syncCfg = readLS(SYNC_KEY);
  let syncMeta = readLS(META_KEY) || { rev: 0, dirty: false };
  function saveSyncMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(syncMeta)); } catch (e) { /* */ } }
  let syncTimer = null, syncBusy = false, syncAgain = false;
  function scheduleSync(ms) { if (!syncCfg) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), ms || 0); }
  async function syncNow(manual) {
    if (!syncCfg || !navigator.onLine && !manual) return;
    if (syncBusy) { syncAgain = true; return; }
    syncBusy = true; ui.syncing = true; if (manual) render();
    try {
      const r = await Y.syncOnce(syncCfg, S, syncMeta);
      syncMeta = r.meta;
      if (r.state) {
        const keepUi = { deleted: r.state.deleted };
        S = Object.assign(Y.blank(), r.state, keepUi);
        snap = Y.snapshot(S); persist();
        if (S.plan && (ui.screen === 'create' || ui.screen === 'home')) { ui.screen = 'home'; ui.week = null; }
        if (manual || r.changedLocal) toast('Dados atualizados com o outro aparelho.');
      }
    } catch (e) {
      syncMeta.error = e.message || 'Sem ligação ao servidor.';
      if (manual) toast('Sincronização: ' + syncMeta.error);
    }
    saveSyncMeta(); syncBusy = false; ui.syncing = false;
    render();
    if (syncAgain) { syncAgain = false; scheduleSync(500); }
  }
  function syncStatus() {
    if (!syncCfg) return 'Desligada';
    if (ui.syncing) return 'A sincronizar…';
    if (syncMeta.error) return 'Erro: ' + syncMeta.error;
    if (syncMeta.dirty) return 'Alterações por enviar';
    if (!syncMeta.at) return 'Ligada';
    const m = Math.round((Date.now() - syncMeta.at) / 60000);
    return 'Sincronizado ' + (m < 1 ? 'agora mesmo' : m < 60 ? 'há ' + m + ' min' : 'há ' + Math.round(m / 60) + ' h');
  }
  const ui = { screen: S.plan ? 'home' : 'create', week: null, wid: null, sheet: null, toast: null,
    draft: { mode: 'improve', goal: 10, days: 4, block: 10, strength: true, curDist: 10 } };

  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* armazenamento indisponível */ } }
  // Guardar: marca o que mudou (para a sincronização) e agenda o envio para o servidor.
  function save() {
    if (Y.track(S, snap)) { snap = Y.snapshot(S); syncMeta.dirty = true; saveSyncMeta(); scheduleSync(1500); }
    persist();
  }

  // ---------------------------------------------------------- utilitários
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
  const DAYS_LONG = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
  const TYPE = {
    easy: ['FÁC', 'var(--easy)', 'Fácil'], long: ['LON', 'var(--long)', 'Longo'], threshold: ['LIM', 'var(--threshold)', 'Limiar'],
    interval: ['INT', 'var(--interval)', 'Intervalos'], reps: ['REP', 'var(--reps)', 'Repetições'], racepace: ['PRV', 'var(--racepace)', 'Ritmo de prova'],
    test: ['TST', 'var(--test)', 'Teste'], race: ['RACE', 'var(--race)', 'Prova'], strength: ['FOR', 'var(--strength)', 'Força']
  };
  const QUALITY = ['threshold', 'interval', 'reps', 'racepace'];
  const ic = {
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Concluído"><path d="M5 12l5 5L19 7"/></svg>',
    chev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    stairs: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20h5v-5h5v-5h5V5h3"/></svg>',
    chart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    target: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
    run: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
    watch: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6V3h6v3M9 18v3h6v-3"/></svg>'
  };

  function nextMonday(d) {
    const x = new Date(d || Date.now()); x.setHours(0, 0, 0, 0);
    const wd = (x.getDay() + 6) % 7; // 0 = seg
    if (wd !== 0) x.setDate(x.getDate() + (7 - wd));
    return x;
  }
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function dateOf(week, day) {
    const d = new Date(S.plan.opts.startDate + 'T00:00:00'); d.setDate(d.getDate() + (week - 1) * 7 + day); return d;
  }
  // Diferença em dias de calendário (robusta à mudança de hora de verão).
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  function todayPos() {
    if (!S.plan) return { week: 1, day: 0 };
    const start = new Date(S.plan.opts.startDate + 'T00:00:00'); const t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = dayDiff(start, t);
    if (diff < 0) return { week: 1, day: -1, before: true };
    const week = Math.floor(diff / 7) + 1;
    if (week > S.plan.weeks.length) return { week: S.plan.weeks.length, day: 7, after: true };
    return { week, day: diff % 7 };
  }
  function findWorkout(id) {
    for (const w of S.plan.weeks) for (const d of w.days) if (d && d.id === id) return d;
    return null;
  }
  function paceTxt(p) {
    if (!p) return '';
    return Array.isArray(p) ? `${E.fmtPace(p[0])}–${E.fmtPace(p[1])} /km` : `${E.fmtPace(p)} /km`;
  }
  function mainPace(w) {
    if (w.type === 'easy' || w.type === 'long' && w.steps.length === 1) return paceTxt(w.steps[0].pace);
    const st = [];
    const walk = (l) => l.forEach((s) => s.kind === 'repeat' ? walk(s.steps) : st.push(s));
    walk(w.steps);
    const key = st.find((s) => s.kind === 'run' && s.label !== 'Fácil') || st.find((s) => s.kind === 'run');
    return key && key.pace ? paceTxt(key.pace) : '';
  }
  function subtitle(w) {
    if (w.type === 'strength') return `${w.durationMin} min · pernas e core`;
    if (w.type === 'test' || w.type === 'race') return `${w.distanceKm} km no total · esforço máximo`;
    const p = mainPace(w);
    return `${String(w.distanceKm).replace('.', ',')} km · ~${w.durationMin} min${p ? ' · ' + p : ''}`;
  }
  const kmTxt = (x) => String(Math.round(x * 10) / 10).replace('.', ',');

  // Aviso temporário. Ao desaparecer não volta a desenhar o ecrã (não apaga o que estás a escrever).
  let toastTimer = null;
  function toast(msg, keepScreen) {
    ui.toast = msg;
    if (keepScreen) { // só mostra o aviso, sem redesenhar (mantém o que está escrito num formulário)
      let t = document.querySelector('.toast');
      if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); root.appendChild(t); }
      t.textContent = msg;
    } else render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast = null; const t = document.querySelector('.toast'); if (t) t.remove(); }, 4000);
  }

  // -------------------------------------------------------------- ecrãs
  function viewCreate() {
    const d = ui.draft, imp = d.mode === 'improve';
    const goals = imp ? [[10, '10 km', 'Baixar o meu tempo'], [21.1, '21,1 km', 'Baixar o meu tempo']]
      : [[5, '5 km', 'Prova'], [10, '10 km', 'Prova'], [21.1, 'Meia', '21,1 km'], [42.2, 'Maratona', '42,2 km'], ['other', 'Outra', 'Distância à medida']];
    const pace = d.goalKind === 'pace';
    const raceDef = (() => { const x = nextMonday(); x.setDate(x.getDate() + 12 * 7 - 1); return iso(x); })();
    return `
      <div class="row">${S.plan ? `<button class="iconbtn" data-act="go" data-to="home" aria-label="Voltar">${ic.back}</button>` : ''}<span class="eyebrow">Novo plano</span></div>
      <h1 class="disp">Qual é o teu objetivo?</h1>
      <div class="seg"><button class="${!imp ? 'on' : ''}" data-act="draft" data-k="mode" data-v="race">Prova com data</button><button class="${imp ? 'on' : ''}" data-act="draft" data-k="mode" data-v="improve">Melhorar ritmo</button></div>
      <div class="grid2">${goals.map(([v, l, s]) => `<button class="goal ${d.goal === v || (v === 'other' && d.other) ? 'on' : ''}" data-act="draft" data-k="goal" data-v="${v}"><span class="disp">${l}</span><span>${s}</span></button>`).join('')}</div>
      ${!imp && d.other ? `<div class="field"><label for="f-km">Distância da prova (km)</label><input id="f-km" inputmode="decimal" placeholder="ex.: 15" value="${esc(d.km || '')}"></div>` : ''}
      ${imp ? `
        <div class="field"><label for="f-cur">O teu tempo atual nesta distância</label><input id="f-cur" inputmode="numeric" placeholder="ex.: 49:15" value="${esc(d.cur || '')}">
        <span class="small muted">De uma prova ou teste dos últimos 2 meses. Deixa vazio e a semana 1 começa com um teste de 5 km.</span></div>
        <div class="field"><span class="flabel">Duração do bloco</span><div class="pills">${[8, 10, 12].map((n) => `<button class="${d.block === n ? 'on' : ''}" data-act="draft" data-k="block" data-v="${n}">${n} sem.</button>`).join('')}</div></div>`
    : `
        <div class="field"><label for="f-date">Data da prova</label><input id="f-date" type="date" value="${esc(d.date || raceDef)}"></div>
        <div class="field"><span class="flabel">Objetivo (opcional)</span>
          <div class="seg"><button class="${!pace ? 'on' : ''}" data-act="draft" data-k="goalKind" data-v="time">Tempo final</button><button class="${pace ? 'on' : ''}" data-act="draft" data-k="goalKind" data-v="pace">Ritmo /km</button></div>
          <input id="f-goalt" aria-label="${pace ? 'Ritmo pretendido por km' : 'Tempo final pretendido'}" placeholder="${pace ? 'ex.: 4:55' : 'ex.: 1:45:00'}" value="${esc(d.goalt || '')}"></div>
        <div class="grid2"><div class="field"><label for="f-cur">Tempo recente</label><input id="f-cur" placeholder="ex.: 49:15" value="${esc(d.cur || '')}"></div>
        <div class="field"><label for="f-curd">Nessa distância</label><select id="f-curd">${[[5, '5 km'], [10, '10 km'], [21.1, '21,1 km'], [42.2, '42,2 km']].map(([v, l]) => `<option value="${v}" ${d.curDist === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`}
      ${baselineCard()}
      <div class="field"><label for="f-vol">Km por semana hoje</label><input id="f-vol" inputmode="numeric" value="${esc(d.vol || 27)}"></div>
      <div class="field"><span class="flabel">Dias de corrida por semana</span><div class="pills">${[3, 4, 5, 6].map((n) => `<button class="${d.days === n ? 'on' : ''}" data-act="draft" data-k="days" data-v="${n}" aria-label="${n} dias">${n}</button>`).join('')}</div></div>
      <button class="toggle ${d.strength ? 'on' : ''}" data-act="draft" data-k="strength" data-v="${!d.strength}"><span><b>Incluir treino de força</b><br><span class="small muted">1 sessão por semana, 30 min</span></span><span class="knob"><i></i></span></button>
      <button class="btn" data-act="generate">Gerar o meu plano</button>
      ${!S.plan ? syncCard(true) : ''}
      ${!S.plan ? `<label class="btn ghost" for="f-import" style="cursor:pointer">Já tenho uma cópia de segurança: importar</label>
        <input id="f-import" type="file" accept="application/json,.json" style="display:none">` : ''}`;
  }

  function baselineCard() {
    const b = S.activities.length ? D.baseline(S.activities) : null;
    if (b) return `<div class="card" style="gap:6px"><b class="s13">A partir das tuas ${b.runs} corridas (últimas 8 semanas)</b>
      <span class="s13 muted" style="line-height:1.45">~${b.weeklyKm} km/semana · ${b.daysPerWeek} dias${b.vdot ? ' · forma atual ≈ ' + E.fmtTime(E.predictRaceTime(b.vdot, 10000)) + ' aos 10 km' : ''}. Treinos não são provas: a estimativa é prudente; um teste afina-a.</span>
      <button class="btn ghost" data-act="baseline">Usar estes valores</button></div>`;
    return `<div class="card" style="gap:6px"><b class="s13">Tens corridas no Garmin ou no Strava?</b>
      <span class="s13 muted" style="line-height:1.45">Importa as das últimas semanas e a app calcula o teu volume, os dias e a forma atual.</span>
      <label class="btn ghost" for="f-acts" style="cursor:pointer">Importar corridas</label>
      <input id="f-acts" type="file" multiple accept=".fit,.gpx,.tcx,.zip,.csv,text/csv,application/zip,application/gpx+xml" style="display:none"></div>`;
  }

  function readDraftInputs() {
    const g = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : undefined; };
    const d = ui.draft;
    ['cur', 'goalt', 'date', 'vol', 'km'].forEach((k) => { const v = g('f-' + k); if (v !== undefined) d[k] = v; });
    const cd = g('f-curd'); if (cd) d.curDist = parseFloat(cd);
  }

  // Lê o formulário; devolve as opções do plano ou null (com aviso).
  function draftOptions() {
    readDraftInputs();
    const d = ui.draft;
    const start = nextMonday(d.startFrom ? new Date(d.startFrom + 'T00:00:00') : undefined);
    const vol = parseFloat(String(d.vol).replace(',', '.'));
    if (!(vol >= 5 && vol <= 200)) { toast('Indica quantos km corres por semana (entre 5 e 200).'); return null; }
    let km = d.goal;
    if (d.mode === 'race' && d.other) {
      km = parseFloat(String(d.km || '').replace(',', '.'));
      if (!(km >= 3 && km <= 50)) { toast('Indica a distância da prova, entre 3 e 50 km.'); return null; }
    }
    if (d.cur) { const err = E.checkTime(d.mode === 'race' ? d.curDist : km, E.parseTime(d.cur)); if (err) { toast(err); return null; } }
    let weeks = d.block, raceDay = null, goalTime = null;
    if (d.mode === 'race') {
      const race = new Date((d.date || '') + 'T00:00:00');
      if (isNaN(race)) { toast('Indica a data da prova.'); return null; }
      weeks = Math.ceil((dayDiff(start, race) + 1) / 7);
      if (weeks < 6) { toast('A prova está a menos de 6 semanas: escolhe uma data mais distante.'); return null; }
      if (weeks > 24) { toast('O plano vai até 24 semanas. Escolhe uma prova mais próxima.'); return null; }
      raceDay = (race.getDay() + 6) % 7;
      if (d.goalt) {
        const t = E.parseTime(d.goalt);
        goalTime = d.goalKind === 'pace' ? (t ? Math.round(t * km) : null) : t;
        const err = E.checkTime(km, goalTime); if (err) { toast('Objetivo: ' + err); return null; }
      }
    }
    return { mode: d.mode, distanceKm: km, weeks, daysPerWeek: d.days, weeklyKm: vol, strength: d.strength, raceDay,
      currentTime: d.cur || null, currentTimeDistanceKm: d.mode === 'race' ? d.curDist : km,
      goalTime, startDate: iso(start), checkpoints: !!d.checkpoints };
  }

  function generate(skipCheck) {
    const o = draftOptions(); if (!o) return;
    if (o.mode === 'race' && !skipCheck) {
      const a = E.assessGoal(o);
      if (a.status === 'unrealistic' || a.volumeIssues.length) { ui.feas = { a, o }; ui.sheet = 'feas'; render(); return; }
    }
    ui.pending = E.generatePlan(o); ui.screen = 'preview'; ui.sheet = false; render(); window.scrollTo(0, 0);
  }

  function viewFeas() {
    const { a, o } = ui.feas;
    const km = String(o.distanceKm).replace('.', ',');
    const later = a.weeksNeeded && !a.multiCycle && a.weeksNeeded <= 24 ? (() => { const x = new Date(o.startDate + 'T00:00:00'); x.setDate(x.getDate() + a.weeksNeeded * 7 - 1); return x; })() : null;
    const unreal = a.status === 'unrealistic';
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Avaliação do objetivo" style="max-height:90vh;overflow:auto">
      <b style="font-size:17px">${unreal ? 'Este objetivo é muito exigente para a data' : 'Atenção ao volume de treino'}</b>
      ${unreal ? `<div class="grid2">
        <div class="card" style="padding:12px;gap:2px;background:var(--s2)"><span class="small muted">Objetivo</span><span class="disp" style="font-size:26px;text-transform:none">${E.fmtTime(o.goalTime)}</span><span class="small muted">${E.fmtPace(o.goalTime / o.distanceKm)} /km</span></div>
        <div class="card" style="padding:12px;gap:2px;background:var(--s2)"><span class="small muted">Provável na data</span><span class="disp" style="font-size:26px;text-transform:none;color:var(--acc)">${E.fmtTime(a.predictedAtDate)}</span><span class="small muted">${E.fmtPace(a.predictedAtDate / o.distanceKm)} /km</span></div></div>
      <span class="s13 muted" style="line-height:1.45">Hoje fazias os ${km} km em ~${E.fmtTime(a.predictedNow)}. Sem provas pelo meio, o ganho típico é cerca de 1 VDOT a cada 4–6 semanas (Daniels); o teu objetivo pede ${String(Math.round((a.goalVdot - a.currentVdot) * 10) / 10).replace('.', ',')} VDOT em ${o.weeks} semanas.</span>` : ''}
      ${a.volumeIssues.map((v) => `<div class="warn">${esc(v)}</div>`).join('')}
      ${unreal ? `<button class="btn" data-act="feas" data-v="adjust">Ajustar objetivo para ${E.fmtTime(a.predictedAtDate)}</button>
        ${later ? `<button class="btn ghost" data-act="feas" data-v="later" data-date="${iso(later)}">Escolher prova a partir de ${later.toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' })}</button>` : `<span class="small muted">Para este objetivo precisas de mais de um ciclo de treino (~${a.weeksNeeded} semanas).</span>`}
        <button class="btn ghost" data-act="feas" data-v="keep">Manter e treinar com testes a meio</button>
        <span class="small muted" style="line-height:1.4">Se mantiveres, os ritmos de treino seguem sempre a tua forma real (não o objetivo) e há 2 testes a meio para reveres o objetivo com dados.</span>`
    : `<button class="btn" data-act="feas" data-v="go">Continuar assim</button>`}
      <button class="btn ghost" data-act="closesheet">Voltar e alterar</button></div></div>`;
  }

  function keySessions(w) {
    const list = w.days.filter(Boolean);
    const q = list.filter((x) => QUALITY.includes(x.type) || (x.type === 'test' && x.day !== 6));
    const last = list.find((x) => x.day === 6);
    const shortT = (x) => x ? x.title.replace(/^(Limiar|Intervalos|Repetições|Ritmo de prova)\s*/, (m, a) => a === 'Ritmo de prova' ? 'RP ' : a === 'Repetições' ? 'Rep. ' : '') : '—';
    return { a: shortT(q[0]), b: shortT(q[1]), long: last ? (last.type === 'long' ? kmTxt(last.distanceKm) : (last.type === 'race' ? 'Prova' : 'Teste')) : '—' };
  }

  function paceCard(plan) {
    const a = plan.weeks[0].paces || plan.paces, z = plan.weeks[plan.weeks.length - 1].paces || plan.paces;
    const vz = plan.weeks[plan.weeks.length - 1].vdot || plan.vdot;
    const row = (l, x, y) => `<div class="between s13"><span class="muted">${l}</span><span><b>${x}</b>${x !== y ? ` <span class="muted">→</span> <b style="color:var(--acc)">${y}</b>` : ''}</span></div>`;
    const sw = (p) => p.paces ? p : null;
    const changes = plan.weeks.filter((w, i) => i && w.vdot && w.vdot !== plan.weeks[i - 1].vdot).map((w) => 'S' + w.week);
    return `<div class="card" style="gap:8px"><div class="between"><b class="s13">Os teus ritmos /km</b><span class="small muted">VDOT ${String(plan.vdot).replace('.', ',')}${vz !== plan.vdot ? ' → ' + String(vz).replace('.', ',') : ''}</span></div>
      ${row('Fácil', paceTxt(a.E).replace(' /km', ''), paceTxt(z.E).replace(' /km', ''))}
      ${row('Limiar', E.fmtPace(a.T), E.fmtPace(z.T))}
      ${row('Intervalos', E.fmtPace(a.I), E.fmtPace(z.I))}
      ${row('Repetições', E.fmtPace(a.R), E.fmtPace(z.R))}
      ${row('Ritmo de prova', E.fmtPace(a.race), E.fmtPace(z.race))}
      ${changes.length ? `<span class="small muted">Os ritmos sobem nas semanas ${changes.join(', ')}.</span>` : ''}</div>`;
  }

  function viewEvolution(plan, preview) {
    const o = plan.opts;
    const counts = {}; plan.weeks.forEach((w) => { counts[w.phase] = (counts[w.phase] || 0) + 1; });
    const col = { base: 'var(--easy)', build: 'var(--threshold)', specific: 'var(--interval)', taper: 'var(--ok)', test: 'var(--ok)' };
    const order = ['base', 'build', 'specific', 'taper', 'test'].filter((k) => counts[k]);
    const dist = o.mode === 'maintain' ? 'Manutenção' : o.distanceKm === 21.1 ? '21,1 km' : o.distanceKm === 42.2 ? 'maratona' : String(o.distanceKm).replace('.', ',') + ' km';
    return `
      <div class="row">${preview ? `<button class="iconbtn" data-act="go" data-to="${plan.opts.mode === 'maintain' ? 'finish' : 'create'}" aria-label="Voltar">${ic.back}</button><span class="eyebrow">O teu plano está pronto</span>` : '<span class="eyebrow">Evolução do plano</span>'}</div>
      <div><div class="small" style="color:var(--acc);font-weight:600;text-transform:uppercase;letter-spacing:1px">${o.mode === 'improve' ? 'Melhorar ritmo' : o.mode === 'maintain' ? 'Entre objetivos' : 'Prova com data'}</div>
      <h1 class="disp" style="font-size:36px">${esc(dist)} em ${plan.weeks.length} semanas</h1></div>
      ${plan.warnings.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}
      <div class="card" style="flex-direction:row;align-items:center;justify-content:space-between">
        <div><div class="small muted">Previsão hoje</div><div class="disp" style="font-size:34px;text-transform:none">${E.fmtTime(plan.currentPrediction)}</div></div>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#9AA1AE" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        <div style="text-align:right"><div class="small muted">Estimativa no fim*</div><div class="disp" style="font-size:34px;text-transform:none;color:var(--acc)">~${E.fmtTime(plan.estimateEnd)}</div></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px"><div class="phases">${order.map((k) => `<div style="flex:${counts[k]};background:${col[k]}"></div>`).join('')}</div>
      <div style="display:flex;gap:3px;font-size:11px;color:var(--mu2);font-weight:600">${order.map((k) => `<span style="flex:${counts[k]}">${E.PHASE_LABEL[k]}</span>`).join('')}</div></div>
      ${paceCard(plan)}
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="wk head"><span>Sem.</span><span>Qualidade 1</span><span>Qualidade 2</span><span class="r">Longo</span><span class="r">Total</span></div>
        ${plan.weeks.map((w) => { const k = keySessions(w); return `<div class="wk ${w.deload ? 'dl' : ''}"><span style="display:flex;align-items:center;gap:5px;font-weight:700"><i class="dot" style="background:${col[w.phase]}"></i>${w.week}</span><span>${esc(k.a)}</span><span>${esc(k.b)}</span><span class="r">${esc(k.long)}</span><span class="r"><b>${w.plannedKm}</b></span></div>`; }).join('')}
        <span class="small muted" style="padding:0 10px">Semanas mais escuras: descarga. Longo e total em km.</span>
      </div>
      <div class="card"><b class="s13">Como o plano evolui</b>
        <div class="note"><b>1</b><span>Cerca de 80% do tempo em ritmo fácil e 20% em qualidade, com limites por sessão segundo Daniels.</span></div>
        <div class="note"><b>2</b><span>As sessões ficam mais longas semana a semana; a cada 4.ª semana há descarga (~75% do volume).</span></div>
        <div class="note"><b>3</b><span>Os ritmos ficam mais rápidos a cada 4 semanas (+1 VDOT, regra de Daniels), se os treinos estiverem a correr bem. Um teste ou semana difícil recalcula ou atrasa esta subida.</span></div>
        <span class="small muted">* Estimativa se cumprires o plano; não é uma garantia.</span>
      </div>
      ${preview ? '<button class="btn" data-act="start">Começar plano</button>' : ''}`;
  }

  function distLabel(o) {
    if (o.mode === 'maintain') return 'Manutenção';
    return o.distanceKm === 21.1 ? 'Meia maratona' : o.distanceKm === 42.2 ? 'Maratona' : String(o.distanceKm).replace('.', ',') + ' km';
  }
  function finalWorkout(plan) {
    const w = plan.weeks[plan.weeks.length - 1];
    return w.days.filter(Boolean).find((d) => d.type === 'race' || d.type === 'test') || null;
  }
  function isFinished() {
    if (!S.plan) return false;
    const f = finalWorkout(S.plan);
    return todayPos().after || !!(f && S.log[f.id] && S.log[f.id].done);
  }

  function viewFinish() {
    const plan = S.plan, o = plan.opts, f = finalWorkout(plan);
    const L = f ? S.log[f.id] : null;
    let sess = 0, done = 0, km = 0;
    plan.weeks.forEach((w) => w.days.forEach((x) => { if (!x || x.type === 'strength') return; sess++; if (S.log[x.id] && S.log[x.id].done) { done++; km += x.distanceKm; } }));
    const startV = plan.weeks[0].vdot || plan.vdot, nowV = plan.vdot;
    const fKm = f ? parseFloat(f.title.match(/[\d.,]+/)[0].replace(',', '.')) : o.distanceKm;
    const recDays = E.recoveryDays(fKm);
    const fDate = f ? dateOf(f.week, f.day) : new Date();
    const rec = new Date(fDate); rec.setDate(rec.getDate() + recDays);
    ui.nextStart = iso(rec);
    const preds = [[5, '5 km'], [10, '10 km'], [21.1, 'Meia'], [42.2, 'Maratona']];
    return `
      <div class="row"><button class="iconbtn" data-act="go" data-to="home" aria-label="Voltar">${ic.back}</button><span class="eyebrow">${esc(distLabel(o))}</span></div>
      <h1 class="disp" style="font-size:40px">Plano concluído</h1>
      ${L && L.timeS ? `<div class="card" style="gap:4px"><span class="small muted" style="font-weight:600;text-transform:uppercase;letter-spacing:1px">${esc(f.title)}</span>
        <span class="disp" style="font-size:56px;line-height:1;text-transform:none;color:var(--acc)">${E.fmtTime(L.timeS)}</span>
        <span class="small muted">${E.fmtPace(L.timeS / fKm)} /km${o.goalTime ? ' · objetivo ' + E.fmtTime(E.parseTime(o.goalTime)) : ''}</span></div>`
    : f ? `<div class="warn">Ainda não registaste o tempo do ${esc(f.title.toLowerCase())}. Regista-o para os ritmos e as previsões ficarem certos.</div>
        <button class="btn ghost" data-act="open" data-v="${f.id}">Registar ${esc(f.title.toLowerCase())}</button>` : ''}
      <div class="grid3">
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px;color:var(--acc)">${sess ? Math.round(done / sess * 100) : 0}%</span><span class="small muted">Treinos feitos</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px;text-transform:none">${Math.round(km)} km</span><span class="small muted">Corridos</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px">${String(nowV).replace('.', ',')}</span><span class="small muted">VDOT${nowV !== startV ? ' (era ' + String(startV).replace('.', ',') + ')' : ''}</span></div></div>
      <div class="card" style="gap:8px"><b class="s13">As tuas previsões agora</b>
        ${preds.map(([d, l]) => `<div class="between s13"><span class="muted">${l}</span><span><b>${E.fmtTime(E.predictRaceTime(nowV, d * 1000))}</b> <span class="muted">· ${E.fmtPace(E.predictRaceTime(nowV, d * 1000) / d)} /km</span></span></div>`).join('')}</div>
      <div class="card" style="gap:6px"><b class="s13">Recuperação</b><span class="s13 muted" style="line-height:1.45">${recDays} dias só de corrida fácil (Daniels: 1 dia por cada 3 km de prova). O próximo plano começa na segunda-feira a seguir a ${rec.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}.</span></div>
      <b style="font-size:17px;margin-top:4px">E agora?</b>
      <button class="day" data-act="next" data-v="improve"><span class="badge" style="background:var(--threshold)">MAIS</span><span class="dmain"><b>Continuar a melhorar</b><span>Novo bloco de 8–12 semanas a partir da tua forma e volume atuais</span></span>${ic.chev}</button>
      <button class="day" data-act="next" data-v="maintain"><span class="badge" style="background:var(--easy)">MAN</span><span class="dmain"><b>Manutenção</b><span>6 semanas leves: 1 treino de qualidade + longo, termina com teste de 5 km</span></span>${ic.chev}</button>
      <button class="day" data-act="next" data-v="race"><span class="badge" style="background:var(--racepace)">PRV</span><span class="dmain"><b>Preparar uma prova</b><span>Escolhes a data, a distância e o objetivo</span></span>${ic.chev}</button>`;
  }

  function nextPlan(kind) {
    const plan = S.plan, o = plan.opts, v = plan.vdot;
    const peak = Math.max(...plan.weeks.filter((w) => w.phase !== 'taper' && w.phase !== 'test').map((w) => w.targetKm), o.weeklyKm);
    const vol = Math.round(peak * 0.9);
    const t10 = E.fmtTime(E.predictRaceTime(v, 10000));
    if (kind === 'maintain') {
      const p = E.generatePlan({ mode: 'maintain', distanceKm: 10, daysPerWeek: o.daysPerWeek, weeklyKm: vol, strength: o.strength,
        currentTime: t10, currentTimeDistanceKm: 10, startDate: iso(nextMonday(new Date(ui.nextStart + 'T00:00:00'))) });
      ui.pending = p; ui.screen = 'preview'; render(); window.scrollTo(0, 0); return;
    }
    const goal = kind === 'improve' ? (E.profileKey(o.distanceKm) >= 21 ? 21.1 : 10) : 10;
    ui.draft = { mode: kind, goal, days: o.daysPerWeek, block: 10, strength: o.strength, vol: String(vol), startFrom: ui.nextStart,
      cur: kind === 'improve' ? E.fmtTime(E.predictRaceTime(v, goal * 1000)) : t10, curDist: 10, goalKind: 'time' };
    ui.screen = 'create'; ui.skipConfirm = true; render(); window.scrollTo(0, 0);
  }

  function viewHome() {
    const plan = S.plan, pos = todayPos();
    if (ui.week == null) ui.week = Math.max(1, pos.week);
    const w = plan.weeks[ui.week - 1];
    const o = plan.opts;
    const dist = distLabel(o);
    const pct = Math.round(Math.min(1, (pos.before ? 0 : (pos.week - 1 + (pos.day + 1) / 7) / plan.weeks.length)) * 100);
    const doneKm = w.days.filter((d) => d && S.log[d.id] && S.log[d.id].done).reduce((a, d) => a + d.distanceKm, 0);
    const runs = w.days.filter((d) => d && d.type !== 'strength').length, str = w.days.filter((d) => d && d.type === 'strength').length;
    const restDays = w.days.map((d, i) => d ? null : DAYS_LONG[i].toLowerCase()).filter(Boolean);
    const firstOpen = plan.weeks.findIndex((x) => !S.closed[x.week] && x.week < plan.weeks.length) + 1; // 0 = todas fechadas
    const canClose = !pos.before && firstOpen && ui.week === firstOpen && ui.week <= pos.week;
    const overdue = !pos.before && firstOpen && firstOpen < pos.week ? pos.week - firstOpen : 0;
    return `
      ${isFinished() ? `<button class="day" data-act="go" data-to="finish" style="background:var(--acc);color:#0D0F14"><span class="dmain" style="color:#0D0F14"><b>Plano concluído!</b><span style="color:#0D0F14">Vê o resumo e escolhe o que vem a seguir</span></span>${ic.chev}</button>` : ''}
      ${overdue && ui.week !== firstOpen ? `<button class="day" data-act="week" data-v="${firstOpen}" style="background:#2A2215"><span class="dmain"><b style="color:#FFD98A">${overdue === 1 ? 'A semana ' + firstOpen + ' já terminou' : overdue + ' semanas por fechar'}</b><span style="color:#FFD98A">Fecha-a para o plano se ajustar ao que fizeste</span></span>${ic.chev}</button>` : ''}
      <div class="between" style="align-items:flex-start"><div><div class="eyebrow">Semana ${ui.week} de ${plan.weeks.length} · ${esc(w.phaseLabel)}${w.deload ? ' (descarga)' : ''}</div><h1 class="disp">O teu plano</h1></div></div>
      <div class="card"><div class="between"><span class="disp" style="font-size:22px">${esc(dist)}</span><span class="s13 muted">${o.mode === 'race' && o.goalTime ? 'Objetivo <b style="color:var(--tx)">' + esc(o.goalTime) + '</b>' : 'Previsão <b style="color:var(--tx)">' + E.fmtTime(plan.currentPrediction) + '</b>'}</span></div>
        <div class="bar"><div style="width:${pct}%"></div></div>
        <div class="between small muted"><span>${pos.before ? 'Começa a ' + dateOf(1, 0).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) : 'Fase: ' + esc(plan.weeks[Math.max(0, pos.week - 1)].phaseLabel.toLowerCase())}</span><span>${pos.after ? 'Plano concluído' : 'Faltam ' + (plan.weeks.length - Math.max(1, pos.week)) + ' semanas'}</span></div></div>
      <div class="chips" id="chips">${plan.weeks.map((x) => `<button class="chip ${x.week === ui.week ? 'on' : ''} ${x.week === pos.week && !pos.before ? 'now' : ''}" data-act="week" data-v="${x.week}">S${x.week}</button>`).join('')}</div>
      <div class="between s13 muted"><span><b style="color:var(--tx)">${kmTxt(doneKm)} de ${w.plannedKm} km</b> feitos</span><span>${runs} corridas${str ? ' + ' + str + ' força' : ''}</span></div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${w.days.map((d, i) => { if (!d) return ''; const t = TYPE[d.type]; const done = S.log[d.id] && S.log[d.id].done; const today = ui.week === pos.week && i === pos.day;
          return `<button class="day ${today ? 'today' : ''} ${done ? 'done' : ''}" data-act="open" data-v="${d.id}">
            <span class="dlabel" ${today ? 'style="color:var(--acc);font-weight:700"' : ''}>${today ? 'HOJE' : DAYS[i]}<b>${dateOf(ui.week, i).getDate()}</b></span>
            <span class="badge" style="background:${t[1]};${d.type === 'strength' ? 'color:var(--tx)' : ''}">${t[0]}</span>
            <span class="dmain"><b>${esc(d.title)}</b><span>${esc(subtitle(d))}</span></span>${done ? ic.check : ic.chev}</button>`; }).join('')}
        ${restDays.length ? `<div class="rest">Descanso: ${restDays.join(', ')}</div>` : ''}
      </div>
      ${(w.conflicts || []).map((c) => `<div class="warn">${esc(c)} Tenta deixar um dia fácil ou de descanso entre treinos duros.</div>`).join('')}
      ${w.limited ? `<div class="warn" style="background:#15202B;color:#A9D8FF">Semana ajustada aos dias que tens livres: ficaram os treinos mais importantes desta fase.</div>` : ''}
      ${editable(ui.week) ? `<button class="btn ghost" data-act="exportweek">${ic.watch} Treinos da semana para o relógio</button>` : ''}
      ${editable(ui.week) ? `<button class="btn ghost" data-act="limitsheet">${w.limited ? 'Alterar dias disponíveis' : 'Não consigo treinar todos os dias desta semana'}</button>` : ''}
      ${canClose ? `<button class="btn ghost" data-act="close">Concluir semana ${ui.week} e ajustar o plano</button>` : ''}
      ${S.closed[ui.week] ? '<div class="rest">Semana fechada e plano ajustado ✓</div>' : ''}`;
  }

  function profileBars(w) {
    const out = [], P = (S.plan.weeks[w.week - 1] && S.plan.weeks[w.week - 1].paces) || S.plan.paces;
    const h = (s) => {
      if (s.kind === 'recovery') return [14, '#3A404D'];
      if (!s.pace) return s.kind === 'run' ? [56, 'var(--tx)'] : [22, 'var(--easy)'];
      const p = Array.isArray(s.pace) ? s.pace[0] : s.pace;
      if (p >= P.E[0] - 3) return [22, 'var(--easy)'];
      if (p >= P.M - 3) return [36, 'var(--racepace)'];
      if (p >= P.T - 3) return [46, 'var(--threshold)'];
      if (p >= P.I - 3) return [52, 'var(--interval)'];
      return [56, 'var(--reps)'];
    };
    const walk = (l, mult) => l.forEach((s) => { if (s.kind === 'repeat') { for (let i = 0; i < s.times; i++) walk(s.steps, 1); return; }
      const pace = s.pace ? (Array.isArray(s.pace) ? s.pace[1] : s.pace) : P.E[1];
      const dur = s.durationS || (s.distanceM / 1000 * pace); const [hh, c] = h(s); out.push(`<div style="flex:${Math.max(dur, 20)};height:${hh}px;background:${c}"></div>`); });
    walk(w.steps, 1);
    return out.join('');
  }
  function stepHtml(s) {
    const t = s.distanceM ? (s.distanceM >= 1000 ? kmTxt(s.distanceM / 1000) + ' km' : s.distanceM + ' m') : (s.durationS >= 60 ? Math.round(s.durationS / 6) / 10 + ' min' : s.durationS + ' s');
    const c = s.kind === 'recovery' ? '#3A404D' : s.kind === 'warmup' || s.kind === 'cooldown' || s.label === 'Fácil' ? 'var(--easy)' : 'var(--acc)';
    return `<div class="step"><span class="sw" style="background:${c}"></span><span class="dmain"><b>${esc(s.label)}</b><span>${s.kind === 'recovery' ? 'Trote leve ou andar' : s.pace ? '' : s.kind === 'run' ? 'Dá o máximo, de forma uniforme' : ''}</span></span>
      <span class="r"><b>${esc(t.replace('.', ','))}</b><span>${s.pace ? esc(paceTxt(s.pace)) : s.kind === 'recovery' ? 'livre' : ''}</span></span></div>`;
  }

  function viewWorkout() {
    const w = findWorkout(ui.wid); if (!w) { ui.screen = 'home'; return viewHome(); }
    const t = TYPE[w.type], L = S.log[w.id] || {};
    const dark = w.type === 'strength';
    const head = `<div class="hero" style="background:${t[1]};${dark ? 'color:var(--tx)' : ''}">
      <div class="between" style="align-items:center"><button class="iconbtn" data-act="go" data-to="home" aria-label="Voltar ao plano" style="color:inherit">${ic.back}</button>
      <span class="s13" style="font-weight:600">${DAYS_LONG[w.day]}, ${dateOf(w.week, w.day).getDate()} · Semana ${w.week}</span></div>
      <div><div class="s13" style="font-weight:600;text-transform:uppercase;letter-spacing:1px">${t[2]}</div><h1 class="disp" style="font-size:38px">${esc(w.title)}</h1></div>
      <div class="grid3">${w.type === 'strength' ? `<div><div class="big">${w.durationMin} min</div><div class="small">Duração</div></div>`
        : `<div><div class="big">${kmTxt(w.distanceKm)} km</div><div class="small">Distância</div></div><div><div class="big">~${w.durationMin} min</div><div class="small">Duração</div></div>
           <div><div class="big">${esc((mainPace(w) || '—').replace(' /km', '').split('–')[0])}</div><div class="small">Ritmo alvo /km</div></div>`}</div></div>`;
    let body = '';
    if (w.type === 'strength') body = `<div class="card">${w.exercises.map((x) => `<div class="s13">${esc(x)}</div>`).join('')}</div>`;
    else {
      body = `<div class="profile" role="img" aria-label="Perfil de intensidade do treino">${profileBars(w)}</div>
        <div style="display:flex;flex-direction:column;gap:8px">${w.steps.map((s) => s.kind === 'repeat'
    ? `<div class="repeat"><span class="lbl" style="color:var(--acc)">Repetir ${s.times}×</span>${s.steps.map(stepHtml).join('')}</div>` : stepHtml(s)).join('')}</div>`;
    }
    const la = L.activityId ? actById(L.activityId) : null;
    const doneTxt = L.done ? (la ? `Feito: ${fmtKm(la.distKm)} km em ${E.fmtTime(la.timeS)} (${E.fmtPace(la.paceS)} /km${la.hr ? ', FC ' + la.hr : ''})` : 'Feito')
      + `${L.rpe ? ' · esforço ' + L.rpe + '/10' : ''}${L.timeS ? ' · ' + (w.type === 'race' ? 'prova' : 'teste') + ' ' + E.fmtTime(L.timeS) : ''}` : null;
    return `${head}${body}
      <div><b class="s13">Porquê este treino</b><p class="why">${esc(w.why)}</p></div>
      ${doneTxt ? `<div class="warn" style="background:#15291F;color:#8FF0C6">${esc(doneTxt)}</div>` : ''}
      ${la ? `<button class="btn ghost" data-act="openact" data-v="${esc(la.id)}">Ver a corrida (voltas e melhores esforços)</button>` : ''}
      ${w.type !== 'strength' ? `<button class="btn" data-act="export">${ic.watch}<span>Enviar para o relógio</span></button>` : ''}
      <button class="btn ghost" data-act="sheet">${L.done ? 'Editar registo' : 'Marcar como feito'}</button>
      ${!L.done && editable(w.week) ? '<button class="btn ghost" data-act="movesheet">Mudar de dia</button>' : ''}`;
  }

  // Evolução a partir das corridas: forma (VDOT dos melhores esforços) e eficiência aeróbia
  // (metros por minuto por batimento) nas corridas fáceis. Agrupado por semana, últimas 12.
  function trendsCard() {
    const acts = S.activities.filter((a) => !a.manual || a.hr);
    if (acts.length < 3) return `<div class="card" style="gap:6px"><b>Evolução das corridas</b><span class="s13 muted" style="line-height:1.45">Importa as tuas corridas em Atividades para veres a evolução da forma e da eficiência.</span>
      <button class="btn ghost" data-act="go" data-to="activities">Ir para Atividades</button></div>`;
    const now = Date.now() / 1000, W = 12;
    const wk = Array(W).fill(0).map(() => ({ v: 0, eff: [], km: 0 }));
    const E1 = S.plan ? (S.plan.weeks[0].paces || S.plan.paces).E[0] - 10 : 0;
    acts.forEach((a) => {
      const i = W - 1 - Math.floor((now - a.startS) / (7 * 86400)); if (i < 0 || i >= W) return;
      const v = D.vdotOf(a); if (v && v > wk[i].v) wk[i].v = v;
      if (a.hr && a.paceS && a.paceS >= E1 && a.distKm >= 4) wk[i].eff.push(D.efficiency(a));
      wk[i].km += a.distKm;
    });
    const bars = (vals, fmt, color) => { const vs = vals.filter((x) => x); if (!vs.length) return '<span class="small muted">Sem dados suficientes.</span>';
      const lo = Math.min(...vs) * 0.97, hi = Math.max(...vs);
      return `<div class="chart" style="height:90px">${vals.map((x, i) => `<div class="col"><span>${x ? fmt(x) : ''}</span><div class="done" style="height:${x ? Math.max(4, Math.round((x - lo) / Math.max(0.01, hi - lo) * 60) + 6) : 0}px;background:${i === W - 1 ? 'var(--acc)' : color}"></div></div>`).join('')}</div>`; };
    const effs = wk.map((x) => x.eff.length ? x.eff.reduce((a, b) => a + b, 0) / x.eff.length : 0);
    return `<div class="card"><div class="between"><b>Evolução das corridas</b><span class="small muted">últimas 12 semanas</span></div>
      <div class="s13 muted">Forma (VDOT do melhor esforço da semana)</div>
      ${bars(wk.map((x) => x.v), (x) => Math.round(x), 'var(--tx)')}
      <div class="s13 muted">Eficiência nas corridas fáceis (m/min por batimento: subir é bom)</div>
      ${bars(effs, (x) => x.toFixed(2).replace('.', ','), 'var(--easy)')}
      <span class="small muted" style="line-height:1.4">Os treinos raramente são a fundo, por isso o VDOT dos treinos fica abaixo do de uma prova. Interessa a tendência.</span></div>`;
  }

  function viewProgress() {
    const plan = S.plan, pos = todayPos();
    const upto = pos.before ? 0 : pos.week;
    let sess = 0, done = 0, kmDone = 0;
    // km feitos por semana: corridas importadas/registadas (reais); sem elas, os treinos marcados.
    const actWeek = {};
    S.activities.forEach((a) => { const i = D.dayIndex(plan.opts.startDate, D.localIso(a.startS)); if (i >= 0) { const wk = Math.floor(i / 7) + 1; actWeek[wk] = (actWeek[wk] || 0) + a.distKm; } });
    const rows = plan.weeks.map((w) => {
      let d = 0;
      w.days.forEach((x) => { if (!x) return; const L = S.log[x.id];
        if (x.type !== 'strength' && w.week <= upto && (w.week < upto || x.day <= pos.day)) { sess++; if (L && L.done) done++; }
        if (L && L.done && !L.activityId) d += x.distanceKm; });
      d += actWeek[w.week] || 0;
      kmDone += d; return { w, d };
    });
    const max = Math.max(...plan.weeks.map((w) => w.plannedKm), 1);
    const tests = []; plan.weeks.forEach((w) => w.days.forEach((x) => { if (x && (x.type === 'test' || x.type === 'race') && S.log[x.id] && S.log[x.id].timeS) tests.push([x.title, S.log[x.id].timeS]); }));
    return `
      <div><div class="eyebrow">Semana ${Math.max(1, pos.week)} de ${plan.weeks.length}</div><h1 class="disp">Progresso</h1></div>
      <div class="card" style="gap:4px"><span class="small muted" style="font-weight:600;text-transform:uppercase;letter-spacing:1px">Previsão para ${plan.opts.distanceKm === 21.1 ? 'a meia' : plan.opts.distanceKm === 42.2 ? 'a maratona' : 'os ' + plan.opts.distanceKm + ' km'}</span>
        <span class="disp" style="font-size:52px;line-height:1;text-transform:none">${E.fmtTime(plan.currentPrediction)}</span>
        <span class="small muted">Com base no VDOT ${String(plan.vdot).replace('.', ',')} · estimativa no fim ~${E.fmtTime(plan.estimateEnd)}</span></div>
      <div class="grid3">
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px;color:var(--acc)">${sess ? Math.round(done / sess * 100) : 0}%</span><span class="small muted">Treinos cumpridos</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px;text-transform:none">${Math.round(kmDone)} km</span><span class="small muted">Desde o início</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px">${E.fmtPace(((plan.weeks[Math.max(1, pos.week) - 1] || {}).paces || plan.paces).T)}</span><span class="small muted">Ritmo de limiar /km</span></div></div>
      <div class="card"><div class="between"><b>Volume semanal</b><span class="small muted">km</span></div>
        <div class="chart" role="img" aria-label="Volume semanal planeado e feito">${rows.map(({ w, d }) => `<div class="col ${w.week === pos.week ? 'now' : ''}"><span>${d ? Math.round(d) : ''}</span>
          <div class="plan" style="height:${Math.round(w.plannedKm / max * 100)}px"><div class="done" style="height:${Math.round(Math.min(d, w.plannedKm) / max * 100)}px"></div></div><span>${w.week}</span></div>`).join('')}</div>
        <div class="legend"><span><i class="dot" style="background:var(--tx);border-radius:3px"></i>Feito</span><span><i class="dot" style="border:1.5px dashed #6B7280;border-radius:3px"></i>Planeado</span></div></div>
      ${trendsCard()}
      ${tests.length ? `<div class="card"><b>Testes e provas</b>${tests.map(([t, s]) => `<div class="between s13"><span class="muted">${esc(t)}</span><b>${E.fmtTime(s)}</b></div>`).join('')}</div>` : ''}
      ${(plan.adaptNotes || []).length ? `<div class="card"><b>Ajustes ao plano</b>${plan.adaptNotes.slice().reverse().map((n) => `<div class="s13"><span class="muted">S${n.week}:</span> ${esc(n.text)}</div>`).join('')}</div>` : ''}
      ${syncCard(false)}
      <div class="card"><b>Cópia de segurança</b>
        <span class="small muted" style="line-height:1.45">${syncCfg ? 'Os teus dados estão no teu servidor e neste aparelho. Uma cópia extra (por exemplo no Google Drive) nunca faz mal.' : 'Os teus dados ficam só neste aparelho. Guarda uma cópia de vez em quando (por exemplo no Google Drive), ou liga a sincronização acima.'}</span>
        <div class="grid2"><button class="btn ghost" data-act="backup">Exportar</button>
        <label class="btn ghost" for="f-import" style="cursor:pointer">Importar</label></div>
        <input id="f-import" type="file" accept="application/json,.json" style="display:none">
      </div>
      <button class="btn ghost" data-act="go" data-to="create">Criar um plano novo</button>
      <div class="rest">Versão __APP_VERSION__</div>`;
  }

  function viewSheet() {
    const w = findWorkout(ui.wid), L = S.log[w.id] || {};
    const timed = w.type === 'test' || w.type === 'race';
    const r = ui.sheetRpe != null ? ui.sheetRpe : (L.rpe || null);
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Registar treino">
      <b style="font-size:17px">${esc(w.title)}</b>
      <div class="flabel">Quão difícil foi? (1 muito fácil · 10 máximo)</div>
      <div class="rpe">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<button class="${r === n ? 'on' : ''}" data-act="rpe" data-v="${n}">${n}</button>`).join('')}</div>
      ${timed ? `<div class="field"><label for="f-time">Tempo final (${w.type === 'race' ? 'prova' : 'teste'})</label><input id="f-time" placeholder="ex.: 23:45" value="${L.timeS ? E.fmtTime(L.timeS) : ''}"></div>` : ''}
      <button class="btn" data-act="savelog">Guardar</button>
      ${L.done ? '<button class="btn ghost" data-act="unlog">Marcar como não feito</button>' : ''}
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  // Semana ainda por fechar e não totalmente no passado
  function editable(week) {
    const pos = todayPos();
    return S.plan && !S.closed[week] && (pos.before || week >= pos.week);
  }

  function viewMove() {
    const w = findWorkout(ui.wid);
    const opts = E.moveOptions(S.plan, w.week, w.day);
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Mudar de dia">
      <b style="font-size:17px">Mudar "${esc(w.title)}" para…</b>
      <div style="display:flex;flex-direction:column;gap:6px">${opts.map((o) => `<button class="day" data-act="move" data-v="${o.day}" style="min-height:52px">
        <span class="dlabel">${DAYS[o.day]}<b>${dateOf(w.week, o.day).getDate()}</b></span>
        <span class="dmain"><b>${o.occupiedBy ? 'Trocar com ' + esc(o.occupiedBy) : 'Dia livre'}</b>
        <span style="${o.warnings.length ? 'color:#FFD98A' : o.best ? 'color:var(--ok)' : ''}">${o.warnings.length ? esc(o.warnings[0]) : o.best ? 'Recomendado' : 'Sem problemas'}</span></span></button>`).join('')}</div>
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  function viewLimit() {
    const a = ui.avail || [];
    const wk = S.plan.weeks[ui.week - 1];
    const n = a.length;
    const hint = n === 0 ? 'Sem treinos esta semana. Até 5 dias parado não perdes forma; uma semana inteira abranda um pouco os ritmos e a seguinte será de reentrada.'
      : n === 1 ? 'Fica só o treino mais importante desta fase.'
        : n === 2 ? 'Ficam o treino mais importante da fase e o longo.' : `Ficam os ${n} treinos mais importantes, pela ordem do plano.`;
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Dias disponíveis">
      <b style="font-size:17px">Em que dias podes treinar na semana ${ui.week}?</b>
      <div class="grid3" style="grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">${[0, 1, 2, 3, 4, 5, 6].map((d) => `<button class="chip ${a.includes(d) ? 'on' : ''}" style="flex:none;width:100%;height:56px;line-height:1.2" data-act="availday" data-v="${d}" aria-pressed="${a.includes(d)}">${DAYS[d].slice(0, 3)}<br><span style="font-size:11px">${dateOf(ui.week, d).getDate()}</span></button>`).join('')}</div>
      <span class="s13 muted" style="line-height:1.45">${hint}</span>
      <button class="btn" data-act="savelimit">Reorganizar semana</button>
      ${wk.limited ? '<button class="btn ghost" data-act="resetlimit">Repor plano original</button>' : ''}
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  function viewCross() {
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Semana sem corridas">
      <b style="font-size:17px">Semana sem corridas</b>
      <span class="s13 muted" style="line-height:1.45">Fizeste outro desporto aeróbio esta semana (bicicleta, natação, elíptica)? Com treino cruzado perdes menos forma.</span>
      <button class="btn" data-act="cross" data-v="1">Sim, fiz treino cruzado</button>
      <button class="btn ghost" data-act="cross" data-v="0">Não</button>
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  // ---------------------------------------------------------- atividades
  const fmtKm = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
  const actDate = (a) => new Date(a.startS * 1000);
  const fmtDate = (d, opts) => d.toLocaleDateString('pt-PT', opts || { weekday: 'short', day: 'numeric', month: 'short' });

  async function importActivityFiles(files) {
    if (ui.screen === 'create') readDraftInputs();
    ui.busy = 'A ler ' + files.length + (files.length === 1 ? ' ficheiro…' : ' ficheiros…'); render();
    let added = 0, dup = 0, bad = 0, other = 0, upgraded = 0;
    const have = new Set(S.activities.map((a) => a.id));
    for (const f of files) {
      try {
        const acts = await D.parseFile(f.name, await f.arrayBuffer());
        if (!acts.length) other++;
        acts.forEach((a) => {
          if (a.distKm < 0.5) return;
          // a mesma corrida (início a menos de 2 min) já existe? Se a que existe veio do CSV e esta
          // é um ficheiro completo (.FIT/.GPX/.TCX), substitui-a para ganhar voltas e melhores esforços.
          const same = S.activities.find((x) => x.id === a.id || Math.abs(x.startS - a.startS) <= 120);
          if (!same) { have.add(a.id); S.activities.push(a); added++; return; }
          if (same.src === 'csv' && a.src !== 'csv') {
            if (!a.title) a.title = same.title;
            Object.keys(S.log).forEach((k) => { if (S.log[k] && S.log[k].activityId === same.id) S.log[k].activityId = a.id; });
            S.activities[S.activities.indexOf(same)] = a; upgraded++;
          } else dup++;
        });
      } catch (e) { bad++; }
    }
    S.activities.sort((a, b) => b.startS - a.startS);
    const linked = linkActivities(false);
    save(); ui.busy = null;
    const parts = [`${added} ${added === 1 ? 'corrida importada' : 'corridas importadas'}`];
    if (linked.n) parts.push(`${linked.n} ${linked.n === 1 ? 'treino marcado' : 'treinos marcados'} como feito`);
    if (upgraded) parts.push(`${upgraded} ${upgraded === 1 ? 'completada' : 'completadas'} com o ficheiro do relógio`);
    if (dup) parts.push(`${dup} já existia${dup === 1 ? '' : 'm'}`);
    if (other) parts.push(`${other} sem corridas (outro desporto?)`);
    if (bad) parts.push(`${bad} não lido${bad === 1 ? '' : 's'}`);
    toast(parts.join(' · ') + '.' + (linked.note ? ' ' + linked.note : ''));
  }

  // Associa as corridas aos treinos do plano; testes/provas recalculam os ritmos.
  function linkActivities(silent) {
    if (!S.plan || !S.activities.length) return { n: 0 };
    const { matches } = D.matchActivities(S.plan, S.activities, S.log);
    let note = '';
    matches.forEach((m) => {
      const w = findWorkout(m.workoutId); if (!w) return;
      S.log[m.workoutId] = { done: true, auto: true, activityId: m.actId, rpe: null, timeS: m.timeS || undefined };
      if (m.timeS && (w.type === 'test' || w.type === 'race')) {
        const r = E.adaptPlan(S.plan, w.week, { [w.id]: S.log[w.id] }, S.history);
        S.plan = r.plan; note = r.notes[0] || '';
      }
    });
    if (!silent) save();
    return { n: matches.length, note };
  }
  function actById(id) { return S.activities.find((a) => a.id === id); }
  function workoutOfAct(id) { const k = Object.keys(S.log).find((x) => S.log[x] && S.log[x].activityId === id); return k ? findWorkout(k) : null; }

  function actRow(a) {
    const w = S.plan ? workoutOfAct(a.id) : null;
    const t = w ? TYPE[w.type] : null;
    return `<button class="day" data-act="openact" data-v="${esc(a.id)}">
      <span class="dlabel">${fmtDate(actDate(a), { weekday: 'short' }).replace('.', '').toUpperCase().slice(0, 3)}<b>${actDate(a).getDate()}</b></span>
      <span class="badge" style="background:${t ? t[1] : 'var(--s2)'};${t ? '' : 'color:var(--tx)'}">${t ? t[0] : 'RUN'}</span>
      <span class="dmain"><b>${fmtKm(a.distKm)} km · ${E.fmtTime(a.timeS)}</b><span>${a.paceS ? E.fmtPace(a.paceS) + ' /km' : ''}${a.hr ? ' · FC ' + a.hr : ''}${w ? ' · ' + esc(w.title) : a.title ? ' · ' + esc(a.title) : a.manual ? ' · registo manual' : ''}</span></span>${ic.chev}</button>`;
  }

  function viewActivities() {
    const acts = S.activities;
    const byMonth = {};
    acts.forEach((a) => { const d = actDate(a); const m = d.toLocaleDateString('pt-PT', { month: 'long' }); const k = m.charAt(0).toUpperCase() + m.slice(1) + ' de ' + d.getFullYear(); (byMonth[k] = byMonth[k] || []).push(a); });
    const last28 = acts.filter((a) => a.startS > Date.now() / 1000 - 28 * 86400);
    return `
      <div><div class="eyebrow">${acts.length ? acts.length + ' corridas registadas' : 'Ainda sem corridas'}</div><h1 class="disp">Atividades</h1></div>
      ${acts.length ? `<div class="grid3">
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px;text-transform:none">${Math.round(last28.reduce((x, a) => x + a.distKm, 0) / 4)} km</span><span class="small muted">Média/semana (4 sem.)</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px">${last28.length}</span><span class="small muted">Corridas (4 sem.)</span></div>
        <div class="card" style="padding:12px;gap:2px"><span class="disp" style="font-size:28px">${(() => { const v = Math.max(0, ...acts.slice(0, 30).map((a) => D.vdotOf(a) || 0)); return v ? String(Math.round(v * 10) / 10).replace('.', ',') : '—'; })()}</span><span class="small muted">Melhor VDOT recente</span></div></div>` : ''}
      <div class="card"><b>Importar corridas</b>
        <span class="small muted" style="line-height:1.45"><b>Mais rápido:</b> no Garmin Connect (site), em Atividades, carrega em <b>Exportar CSV</b> e importa esse ficheiro: entram todas as corridas da lista de uma vez. <b>Mais detalhe</b> (voltas, melhores esforços): abre uma atividade → ⚙ → <b>Exportar original</b> (.zip/.FIT). Também aceita .GPX/.TCX do Strava.</span>
        <div class="grid2"><label class="btn" for="f-acts" style="cursor:pointer;font:700 15px Inter,sans-serif;text-transform:none;letter-spacing:0;height:46px">Importar ficheiros</label>
        <button class="btn ghost" data-act="manualsheet">Adicionar à mão</button></div>
        <input id="f-acts" type="file" multiple accept=".fit,.gpx,.tcx,.zip,.csv,text/csv,application/zip,application/gpx+xml" style="display:none"></div>
      ${ui.busy ? `<div class="warn" style="background:#15202B;color:#A9D8FF">${esc(ui.busy)}</div>` : ''}
      ${Object.entries(byMonth).map(([m, l]) => `<div class="eyebrow" style="margin-top:4px">${esc(m)} · ${fmtKm(Math.round(l.reduce((x, a) => x + a.distKm, 0) * 10) / 10)} km</div>
        <div style="display:flex;flex-direction:column;gap:8px">${l.map(actRow).join('')}</div>`).join('')}`;
  }

  function viewAct() {
    const a = actById(ui.aid); if (!a) { ui.sheet = false; return ''; }
    const w = S.plan ? workoutOfAct(a.id) : null;
    const best = Object.entries(a.best || {}).map(([d, t]) => [+d, t]).filter(([d]) => [1000, 5000, 10000, 21097, 42195].includes(d));
    const lbl = { 1000: '1 km', 5000: '5 km', 10000: '10 km', 21097: 'Meia', 42195: 'Maratona' };
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Corrida" style="max-height:88vh;overflow:auto">
      <div class="between"><b style="font-size:17px;text-transform:capitalize">${esc(fmtDate(actDate(a), { weekday: 'long', day: 'numeric', month: 'long' }))}</b><span class="small muted">${actDate(a).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</span></div>
      <div class="grid3">
        <div><div class="big" style="font-size:26px">${fmtKm(a.distKm)}</div><div class="small muted">km</div></div>
        <div><div class="big" style="font-size:26px">${E.fmtTime(a.timeS)}</div><div class="small muted">tempo</div></div>
        <div><div class="big" style="font-size:26px">${a.paceS ? E.fmtPace(a.paceS) : '—'}</div><div class="small muted">ritmo /km</div></div></div>
      ${a.hr || a.ascent ? `<div class="s13 muted">${a.hr ? 'FC média ' + a.hr + (a.maxHr ? ' · máx. ' + a.maxHr : '') : ''}${a.ascent ? ' · subida ' + a.ascent + ' m' : ''}</div>` : ''}
      ${a.title ? `<div class="s13" style="font-weight:600">${esc(a.title)}</div>` : ''}
      ${a.src === 'csv' ? '<div class="small muted" style="line-height:1.4">Importada da lista CSV (só os totais). Para teres voltas e melhores esforços, importa também o "Exportar original" desta corrida: a app completa-a sozinha.</div>' : ''}
      ${w ? `<button class="day" data-act="open" data-v="${w.id}"><span class="badge" style="background:${TYPE[w.type][1]}">${TYPE[w.type][0]}</span><span class="dmain"><b>${esc(w.title)}</b><span>Treino do plano · ${esc(subtitle(w))}</span></span>${ic.chev}</button>` : ''}
      ${best.length ? `<div><b class="s13">Melhores esforços</b>${best.map(([d, t]) => `<div class="between s13"><span class="muted">${lbl[d]}</span><span><b>${E.fmtTime(t)}</b> <span class="muted">· ${E.fmtPace(t / (d / 1000))} /km</span></span></div>`).join('')}</div>` : ''}
      ${a.laps && a.laps.length > 1 ? `<div><b class="s13">Voltas</b>${a.laps.slice(0, 40).map((l, i) => `<div class="between s13"><span class="muted">${i + 1}. ${l.distM >= 1000 ? fmtKm(l.distM / 1000) + ' km' : l.distM + ' m'}</span><span><b>${E.fmtPace(l.timeS / (l.distM / 1000))}</b> <span class="muted">/km · ${E.fmtTime(l.timeS)}${l.hr ? ' · ' + l.hr : ''}</span></span></div>`).join('')}</div>` : ''}
      <button class="btn ghost" data-act="delact">Apagar corrida</button>
      <button class="btn ghost" data-act="closesheet">Fechar</button></div></div>`;
  }

  function viewManual() {
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Adicionar corrida">
      <b style="font-size:17px">Adicionar corrida</b>
      <div class="grid2"><div class="field"><label for="m-date">Dia</label><input id="m-date" type="date" value="${iso(new Date())}"></div>
      <div class="field"><label for="m-km">Distância (km)</label><input id="m-km" inputmode="decimal" placeholder="ex.: 8"></div></div>
      <div class="grid2"><div class="field"><label for="m-time">Tempo</label><input id="m-time" placeholder="ex.: 48:30"></div>
      <div class="field"><label for="m-hr">FC média (opcional)</label><input id="m-hr" inputmode="numeric" placeholder="ex.: 150"></div></div>
      <button class="btn" data-act="savemanual">Guardar</button>
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  function downloadFile(bytes, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function viewWatch() {
    const week = ui.watchWeek;
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Enviar para o relógio" style="max-height:90vh;overflow:auto">
      <b style="font-size:17px">${week ? 'Treinos da semana ' + week + ' para o relógio' : 'Enviar este treino para o relógio'}</b>
      <span class="s13 muted" style="line-height:1.5">A app cria ${week ? 'um .zip com os treinos por fazer da semana' : 'um ficheiro .FIT'} com os passos e os ritmos-alvo. O relógio avisa-te se fores rápido ou lento demais.</span>
      <div class="card" style="background:var(--s2);gap:6px"><b class="s13">Como copiar para o relógio Garmin</b>
        <div class="note"><b>1</b><span>Liga o relógio ao computador com o cabo USB.</span></div>
        <div class="note"><b>2</b><span>Abre a pasta <b>GARMIN → NewFiles</b> do relógio${week ? ' e copia para lá os .fit de dentro do .zip' : ' e copia para lá o ficheiro'}. (No Mac usa a app gratuita OpenMTP.)</span></div>
        <div class="note"><b>3</b><span>Desliga o cabo. No relógio: <b>Corrida → Treinos</b> (ou Treino → Treinos), escolhe o treino e começa.</span></div>
        <span class="small muted" style="line-height:1.4">O Garmin não deixa importar treinos pelo Garmin Connect nem pela API pessoal; por isso é por cabo. Funciona na maioria dos Forerunner e Fenix.</span></div>
      <button class="btn" data-act="dlwatch">Descarregar ${week ? '.zip' : '.FIT'}</button>
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  function syncCard(compact) {
    return `<div class="card" style="gap:6px"><div class="between"><b>${compact ? 'Já usas a app noutro aparelho?' : 'Sincronização (telemóvel ↔ PC)'}</b>${syncCfg && !compact ? `<span class="small" style="color:${syncMeta.error ? '#FFD98A' : 'var(--ok)'}">●</span>` : ''}</div>
      <span class="s13 muted" style="line-height:1.45">${syncCfg ? esc(syncStatus()) : 'Liga a app ao teu servidor para teres o mesmo plano, registos e corridas no telemóvel e no PC.'}</span>
      <div class="grid2">${syncCfg ? '<button class="btn ghost" data-act="syncnow">Sincronizar agora</button>' : ''}<button class="btn ghost" data-act="syncsheet"${syncCfg ? '' : ' style="grid-column:1/-1"'}>${syncCfg ? 'Definições' : 'Ligar sincronização'}</button></div></div>`;
  }
  function viewSyncSheet() {
    const c = syncCfg || {};
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Sincronização" style="max-height:90vh;overflow:auto">
      <b style="font-size:17px">Sincronização</b>
      <span class="s13 muted" style="line-height:1.5">Usa o <b>mesmo endereço e o mesmo código</b> no telemóvel e no PC. O código é a tua chave: não o partilhes.</span>
      <div class="field"><label for="s-url">Endereço do servidor</label><input id="s-url" inputmode="url" autocapitalize="off" placeholder="https://app-corrida-sync.….workers.dev" value="${esc(c.url || '')}"></div>
      <div class="field"><label for="s-token">Código de acesso</label><input id="s-token" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(c.token || '')}"></div>
      <div class="grid2"><button class="btn ghost" data-act="gentoken">Gerar código novo</button><button class="btn ghost" data-act="copytoken">Copiar código</button></div>
      <span class="small muted" style="line-height:1.4">Primeira vez: gera o código aqui, copia-o para a Cloudflare (segredo SYNC_TOKEN) e depois carrega em Ligar. No outro aparelho, escreve o mesmo endereço e código.</span>
      <button class="btn" data-act="savesync">Ligar e sincronizar</button>
      ${syncCfg ? '<button class="btn ghost" data-act="unsync">Desligar neste aparelho</button>' : ''}
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  function viewConfirm() {
    return `<div class="sheet" data-act="sheetbg"><div class="in" role="dialog" aria-label="Criar plano novo">
      <b style="font-size:17px">Criar um plano novo?</b><span class="s13 muted">O plano atual e os treinos registados são substituídos.</span>
      <button class="btn" data-act="go" data-to="create" data-ok="1">Criar plano novo</button>
      <button class="btn ghost" data-act="closesheet">Cancelar</button></div></div>`;
  }

  // ------------------------------------------------------------ render
  function render() {
    let html = '';
    const tabs = (S.plan && ['home', 'evolution', 'progress', 'workout', 'finish', 'activities'].includes(ui.screen)) || (!S.plan && ui.screen === 'activities');
    if (ui.screen === 'create') html = viewCreate();
    else if (ui.screen === 'preview') html = viewEvolution(ui.pending, true);
    else if (ui.screen === 'evolution') html = viewEvolution(S.plan, false);
    else if (ui.screen === 'progress') html = viewProgress();
    else if (ui.screen === 'workout') html = viewWorkout();
    else if (ui.screen === 'finish') html = viewFinish();
    else if (ui.screen === 'activities') html = viewActivities();
    else html = viewHome();
    const nav = tabs ? `<nav class="tabs"><div class="in">
      <button class="${ui.screen === 'home' || ui.screen === 'workout' ? 'on' : ''}" data-act="go" data-to="home">${ic.cal}Plano</button>
      <button class="${ui.screen === 'evolution' ? 'on' : ''}" data-act="go" data-to="evolution">${ic.stairs}Evolução</button>
      <button class="${ui.screen === 'activities' ? 'on' : ''}" data-act="go" data-to="activities">${ic.run}Atividades</button>
      <button class="${ui.screen === 'progress' ? 'on' : ''}" data-act="go" data-to="progress">${ic.chart}Progresso</button>
      <button data-act="go" data-to="create">${ic.target}Objetivo</button></div></nav>` : '';
    const chipsScroll = document.getElementById('chips') ? document.getElementById('chips').scrollLeft : null;
    root.innerHTML = `<div class="app"><main>${html}</main>${nav}</div>${ui.sheet === 'sync' ? viewSyncSheet() : ui.sheet === 'watch' ? viewWatch() : ui.sheet === 'act' ? viewAct() : ui.sheet === 'manual' ? viewManual() : ui.sheet === 'feas' ? viewFeas() : ui.sheet === 'log' ? viewSheet() : ui.sheet === 'move' ? viewMove() : ui.sheet === 'limit' ? viewLimit() : ui.sheet === 'cross' ? viewCross() : ''}${ui.confirmNew ? viewConfirm() : ''}${ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : ''}`;
    const chips = document.getElementById('chips');
    if (chips) {
      if (chipsScroll != null && !ui.scrollChips) chips.scrollLeft = chipsScroll;
      else { const on = chips.querySelector('.on'); if (on) chips.scrollLeft = on.offsetLeft - 20; ui.scrollChips = false; }
    }
  }

  function doClose(cross) {
    const r = E.adaptPlan(S.plan, ui.week, S.log, S.history, { crossTraining: cross });
    S.plan = r.plan; S.history = r.history; S.closed[ui.week] = true; ui.sheet = false; save();
    toast(r.notes.join(' ') || 'Semana fechada. O plano segue como previsto.');
  }

  // ------------------------------------------------------------ eventos
  root.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act, v = el.dataset.v;
    if (act === 'sheetbg' && ev.target !== el) return;
    switch (act) {
      case 'go':
        if (el.dataset.to === 'create' && S.plan && ui.screen !== 'preview' && !el.dataset.ok) { ui.confirmNew = true; render(); return; }
        ui.confirmNew = false;
        if (ui.screen === 'create' || ui.screen === 'preview') readDraftInputs();
        ui.screen = el.dataset.to; ui.scrollChips = true; render(); window.scrollTo(0, 0); break;
      case 'draft': {
        readDraftInputs();
        const k = el.dataset.k;
        let val = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
        if (k === 'goal' && val === 'other') { ui.draft.other = true; render(); break; }
        if (k === 'goal') ui.draft.other = false;
        if (k === 'goalKind' && ui.draft.goalKind !== val) ui.draft.goalt = '';
        ui.draft[k] = val;
        if (k === 'mode') { ui.draft.goal = val === 'improve' ? 10 : 21.1; ui.draft.other = false; }
        render(); break;
      }
      case 'generate': ui.draft.checkpoints = false; generate(); break;
      case 'next': nextPlan(v); break;
      case 'syncsheet': ui.sheet = 'sync'; render(); break;
      case 'syncnow': syncNow(true); break;
      case 'gentoken': { const t = document.getElementById('s-token'); t.value = Y.newToken(); break; }
      case 'copytoken': {
        const t = document.getElementById('s-token').value.trim(); if (!t) { toast('Ainda não há código.', true); break; }
        try { navigator.clipboard.writeText(t).then(() => toast('Código copiado.', true), () => toast('Não foi possível copiar; seleciona e copia à mão.', true)); } catch (e) { toast('Não foi possível copiar; seleciona e copia à mão.', true); }
        break;
      }
      case 'savesync': {
        const url = document.getElementById('s-url').value.trim(), token = document.getElementById('s-token').value.trim();
        if (!/^https:\/\/[^\s/]+/.test(url) && !/^http:\/\/localhost/.test(url)) { toast('Endereço inválido (deve começar por https://).', true); break; }
        if (token.length < 20) { toast('O código tem de ter pelo menos 20 caracteres.', true); break; }
        (async () => {
          try {
            const r = await Y.request({ url, token }, 'GET', '/ping');
            if (r.status !== 200) { toast(r.body && r.body.error ? r.body.error : 'O servidor respondeu com erro ' + r.status + '.', true); return; }
          } catch (e) { toast('Não consegui falar com o servidor. Confirma o endereço.', true); return; }
          const first = !syncCfg || syncCfg.url !== url || syncCfg.token !== token;
          syncCfg = { url, token }; try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch (e) { /* */ }
          if (first) { syncMeta = { rev: 0, dirty: true }; saveSyncMeta(); } // 1.ª ligação: juntar o que houver dos dois lados
          ui.sheet = false; await syncNow(true);
        })();
        break;
      }
      case 'unsync': syncCfg = null; try { localStorage.removeItem(SYNC_KEY); localStorage.removeItem(META_KEY); } catch (e) { /* */ } syncMeta = { rev: 0, dirty: false }; ui.sheet = false; toast('Sincronização desligada neste aparelho. Os dados continuam aqui.'); break;
      case 'openact': ui.aid = v; ui.sheet = 'act'; render(); break;
      case 'manualsheet': ui.sheet = 'manual'; render(); break;
      case 'savemanual': {
        const g = (id) => document.getElementById(id).value.trim();
        const day = g('m-date'), km = parseFloat(g('m-km').replace(',', '.')), t = E.parseTime(g('m-time')), hr = parseInt(g('m-hr'), 10) || null;
        if (!day || !(km > 0.5 && km < 120)) return toast('Indica o dia e a distância.', true);
        const err = E.checkTime(km, t); if (err) return toast(err, true);
        const start = new Date(day + 'T12:00:00');
        const a = { id: 'm' + Math.round(start.getTime() / 1000), startS: Math.round(start.getTime() / 1000), distKm: km, timeS: t, paceS: Math.round(t / km), hr, maxHr: null, ascent: null, laps: [], best: {}, manual: true };
        if (km >= 3) a.best[Math.round(km * 1000)] = t;
        while (S.activities.some((x) => x.id === a.id)) { a.id += 'b'; a.startS += 1; }
        S.activities.push(a); S.activities.sort((x, y) => y.startS - x.startS);
        const r = linkActivities(false); ui.sheet = false; save();
        toast('Corrida guardada' + (r.n ? ' e associada ao treino do dia.' : '.') + (r.note ? ' ' + r.note : '')); break;
      }
      case 'delact': {
        const id = ui.aid;
        Object.keys(S.log).forEach((k) => { if (S.log[k] && S.log[k].activityId === id) delete S.log[k]; });
        S.activities = S.activities.filter((a) => a.id !== id); ui.sheet = false; save(); toast('Corrida apagada.'); break;
      }
      case 'feas': {
        const { a, o } = ui.feas;
        if (v === 'adjust') { ui.draft.goalKind = 'time'; ui.draft.goalt = E.fmtTime(a.predictedAtDate);
          const gi = document.getElementById('f-goalt'); if (gi) gi.value = ui.draft.goalt; ui.draft.checkpoints = false; ui.feas = null; generate(true); }
        else if (v === 'later') { ui.draft.date = el.dataset.date; ui.feas = null; ui.sheet = false; render(); toast('Data alterada. Confirma e gera o plano.'); }
        else if (v === 'keep') { ui.draft.checkpoints = true; generate(true); }
        else generate(true);
        break;
      }
      case 'start':
        S = { plan: ui.pending, log: {}, history: [], closed: {}, activities: S.activities || [] }; ui.pending = null;
        linkActivities(true); ui.draft.startFrom = null; ui.week = null; ui.screen = 'home'; ui.scrollChips = true; save(); render(); window.scrollTo(0, 0); break;
      case 'week': ui.week = +v; render(); break;
      case 'open': ui.wid = v; ui.screen = 'workout'; render(); window.scrollTo(0, 0); break;
      case 'sheet': ui.sheet = 'log'; ui.sheetRpe = null; render(); break;
      case 'movesheet': ui.sheet = 'move'; render(); break;
      case 'move': {
        const w = findWorkout(ui.wid); const to = +v;
        const r = E.moveWorkout(S.plan, w.week, w.day, to);
        S.plan = r.plan; save(); ui.sheet = false; ui.screen = 'home'; ui.week = w.week;
        toast(r.warnings.length ? 'Treino mudado. Atenção: ' + r.warnings[0] : `Treino mudado para ${DAYS_LONG[to].toLowerCase()}.`); break;
      }
      case 'limitsheet': {
        const wk = S.plan.weeks[ui.week - 1];
        ui.avail = wk.limited ? wk.limited.slice() : wk.days.map((d, i) => d && d.type !== 'strength' ? i : null).filter((x) => x !== null);
        ui.sheet = 'limit'; render(); break;
      }
      case 'availday': { const d = +v; ui.avail = ui.avail.includes(d) ? ui.avail.filter((x) => x !== d) : ui.avail.concat(d); render(); break; }
      case 'savelimit': {
        const r = E.limitWeek(S.plan, ui.week, ui.avail.slice().sort());
        S.plan = r.plan; save(); ui.sheet = false;
        toast(ui.avail.length ? `Semana reorganizada para ${ui.avail.length} ${ui.avail.length === 1 ? 'dia' : 'dias'}.` : 'Semana sem treinos marcada. Ao concluí-la, o plano ajusta os ritmos e prepara o regresso.'); break;
      }
      case 'resetlimit': { const r = E.limitWeek(S.plan, ui.week, null); S.plan = r.plan; save(); ui.sheet = false; toast('Plano original da semana reposto.'); break; }
      case 'cross': doClose(v === '1'); break;
      case 'closesheet': case 'sheetbg': ui.sheet = false; ui.confirmNew = false; render(); break;
      case 'baseline': {
        const b = D.baseline(S.activities);
        if (!b) return toast('Preciso de pelo menos 3 corridas nas últimas 8 semanas.');
        readDraftInputs();
        const d = ui.draft; d.vol = String(Math.max(5, b.weeklyKm)); d.days = b.daysPerWeek;
        if (b.vdot) { const km = d.mode === 'race' ? 10 : d.goal; d.cur = E.fmtTime(E.predictRaceTime(b.vdot, km * 1000)); d.curDist = 10; }
        render(); toast('Valores preenchidos a partir das tuas corridas.'); break;
      }
      case 'rpe': ui.sheetRpe = +v; { const ti = document.getElementById('f-time'); ui.sheetTime = ti ? ti.value : null; } render();
        if (ui.sheetTime != null) document.getElementById('f-time').value = ui.sheetTime; break;
      case 'savelog': {
        const w = findWorkout(ui.wid), prev = S.log[w.id] || {};
        const entry = { done: true, rpe: ui.sheetRpe != null ? ui.sheetRpe : prev.rpe || null };
        const ti = document.getElementById('f-time');
        if (ti && ti.value.trim()) {
          const s = E.parseTime(ti.value.trim()); const km = parseFloat(w.title.match(/[\d.,]+/)[0].replace(',', '.'));
          const err = E.checkTime(km, s); if (err) return toast(err, true); entry.timeS = s; }
        S.log[w.id] = entry; ui.sheet = false;
        if (entry.timeS) { // teste/prova: recalcular já os ritmos
          const r = E.adaptPlan(S.plan, w.week, { [w.id]: entry }, S.history);
          S.plan = r.plan; save(); toast(r.notes[0] || 'Guardado.');
        } else { save(); toast('Treino registado.'); }
        render(); break;
      }
      case 'unlog': delete S.log[ui.wid]; ui.sheet = false; save(); render(); break;
      case 'close': {
        const wk = S.plan.weeks[ui.week - 1];
        const runsDone = wk.days.filter((d) => d && d.type !== 'strength' && S.log[d.id] && S.log[d.id].done).length;
        if (!runsDone) { ui.sheet = 'cross'; render(); break; }
        doClose(false); break;
      }
      case 'backup': {
        const data = JSON.stringify({ app: 'app-corrida', exportedAt: new Date().toISOString(), state: S });
        const name = 'app-corrida-copia-' + iso(new Date()) + '.json';
        try {
          const file = new File([data], name, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { // Android: partilhar para o Drive, email…
            navigator.share({ files: [file], title: 'Cópia de segurança' }).catch(() => {});
            break;
          }
          const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
          document.body.appendChild(a); a.click(); a.remove();
          toast('Cópia guardada nas transferências.');
        } catch (e) { toast('Não foi possível exportar neste browser.'); }
        break;
      }
      case 'export': { ui.sheet = 'watch'; ui.watchWeek = null; render(); break; }
      case 'exportweek': { ui.sheet = 'watch'; ui.watchWeek = ui.week; render(); break; }
      case 'dlwatch': {
        try {
          if (ui.watchWeek) {
            const wk = S.plan.weeks[ui.watchWeek - 1];
            const files = wk.days.filter((d) => d && d.type !== 'strength' && !(S.log[d.id] && S.log[d.id].done))
              .map((d) => ({ name: FW.fileName(d, 'S' + d.week + '-' + DAYS[d.day].normalize('NFD').replace(/[\u0300-\u036f]/g, '')), data: FW.encodeWorkout(d, { name: DAYS[d.day].charAt(0) + DAYS[d.day].slice(1).toLowerCase() + ' ' + d.title }) }));
            if (!files.length) { toast('Não há treinos por fazer nesta semana.'); break; }
            downloadFile(FW.zip(files), 'treinos-semana-' + wk.week + '.zip', 'application/zip');
          } else {
            const w = findWorkout(ui.wid);
            downloadFile(FW.encodeWorkout(w), FW.fileName(w, 'S' + w.week + '-' + DAYS[w.day].normalize('NFD').replace(/[\u0300-\u036f]/g, '')), 'application/vnd.ant.fit');
          }
          ui.sheet = false; toast('Ficheiro guardado nas Transferências. Copia-o para a pasta GARMIN/NewFiles do relógio.');
        } catch (e) { toast('Não foi possível criar o ficheiro neste browser.'); }
        break;
      }
    }
  });

  root.addEventListener('change', (ev) => {
    if (ev.target.id === 'f-acts' && ev.target.files.length) { importActivityFiles([...ev.target.files]); return; }
    if (ev.target.id !== 'f-import' || !ev.target.files[0]) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(reader.result);
        const st = d && d.state;
        if (!st || (st.plan && !Array.isArray(st.plan.weeks)) || (!st.plan && !st.activities)) throw new Error('formato');
        S = { plan: st.plan, log: st.log || {}, history: st.history || [], closed: st.closed || {}, activities: st.activities || [] };
        save(); ui.screen = S.plan ? 'home' : 'create'; ui.week = null; toast('Cópia importada.');
      } catch (e) { toast('Este ficheiro não é uma cópia válida da app.'); }
    };
    reader.readAsText(ev.target.files[0]);
  });

  // Modo offline (só quando instalada a partir de um site https, ex.: GitHub Pages)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !/claude|claudeusercontent/.test(location.hostname)) {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(() => {});
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    } catch (e) { /* sem modo offline */ }
  }

  render();
  // Sincroniza ao abrir, ao voltar à app, ao recuperar a rede e a cada 5 min (só se estiver ligada).
  syncNow();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 5 * 60 * 1000);
})();
