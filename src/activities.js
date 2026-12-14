/*
 * Atividades: leitura de ficheiros (.FIT, .GPX, .TCX, .zip), melhores esforços,
 * base inicial a partir das corridas e ligação ao plano.
 * Sem dependências; funciona no browser e em Node (>= 18).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.RunData = factory(root.RunEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z em segundos Unix
  const EFFORTS = [1000, 1609, 3000, 5000, 10000, 15000, 21097, 42195];

  // ------------------------------------------------------------------ FIT
  // Lê só o que precisamos: session (18), lap (19), record (20).
  const BASE = { 0x00: [1, 'u', 0xFF], 0x01: [1, 's', 0x7F], 0x02: [1, 'u', 0xFF], 0x83: [2, 's', 0x7FFF], 0x84: [2, 'u', 0xFFFF],
    0x85: [4, 's', 0x7FFFFFFF], 0x86: [4, 'u', 0xFFFFFFFF], 0x07: [1, 'str'], 0x88: [4, 'f'], 0x89: [8, 'd'], 0x0A: [1, 'u', 0x00],
    0x8B: [2, 'u', 0x0000], 0x8C: [4, 'u', 0x00000000], 0x0D: [1, 'u', 0xFF], 0x8E: [8, 'skip'], 0x8F: [8, 'skip'], 0x90: [8, 'skip'] };
  const WANT = {
    18: { 2: 'start', 253: 'end', 5: 'sport', 7: 'elapsed', 8: 'timer', 9: 'dist', 14: 'speed', 124: 'espeed', 16: 'hr', 17: 'maxhr', 22: 'ascent' },
    19: { 2: 'start', 8: 'timer', 9: 'dist', 13: 'speed', 110: 'espeed', 15: 'hr' },
    20: { 253: 'ts', 3: 'hr', 5: 'dist', 6: 'speed', 73: 'espeed' }
  };

  function parseFit(buf) {
    const dv = new DataView(buf);
    const hsize = dv.getUint8(0);
    if (buf.byteLength < 12 || String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11)) !== '.FIT') throw new Error('não é um ficheiro FIT');
    const end = Math.min(buf.byteLength, hsize + dv.getUint32(4, true));
    const defs = {};
    const out = { sessions: [], laps: [], records: [] };
    let p = hsize, lastTs = 0;
    while (p < end) {
      const h = dv.getUint8(p++);
      let local, compressedTs = null;
      if (h & 0x80) { // cabeçalho com timestamp comprimido
        local = (h >> 5) & 0x03;
        const off = h & 0x1F;
        compressedTs = (lastTs & ~0x1F) + off + (off < (lastTs & 0x1F) ? 0x20 : 0);
        lastTs = compressedTs;
      } else if (h & 0x40) { // definição
        local = h & 0x0F;
        const little = dv.getUint8(p + 1) === 0;
        const global = dv.getUint16(p + 2, little);
        const n = dv.getUint8(p + 4);
        p += 5;
        const fields = [];
        for (let i = 0; i < n; i++, p += 3) fields.push([dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2)]);
        let devSize = 0;
        if (h & 0x20) { const nd = dv.getUint8(p++); for (let i = 0; i < nd; i++, p += 3) devSize += dv.getUint8(p + 1); }
        defs[local] = { global, little, fields, devSize };
        continue;
      } else local = h & 0x0F;
      const d = defs[local];
      if (!d) throw new Error('FIT inválido (mensagem sem definição)');
      const want = WANT[d.global];
      const msg = want ? {} : null;
      for (const [num, size, bt] of d.fields) {
        if (msg && want[num] !== undefined || num === 253) {
          const t = BASE[bt] || BASE[0x0D];
          let v = null;
          if (t[1] !== 'str' && t[1] !== 'skip' && size === t[0]) {
            if (t[0] === 1) v = t[1] === 's' ? dv.getInt8(p) : dv.getUint8(p);
            else if (t[1] === 'f') v = dv.getFloat32(p, d.little);
            else if (t[1] === 'd') v = dv.getFloat64(p, d.little);
            else if (t[0] === 2) v = t[1] === 's' ? dv.getInt16(p, d.little) : dv.getUint16(p, d.little);
            else if (t[0] === 4) v = t[1] === 's' ? dv.getInt32(p, d.little) : dv.getUint32(p, d.little);
            if (t[2] !== undefined && v === t[2]) v = null;
          }
          if (num === 253 && v != null) lastTs = v;
          if (msg && want[num] !== undefined && v != null) msg[want[num]] = v;
        }
        p += size;
      }
      p += d.devSize;
      if (!msg) continue;
      if (compressedTs != null && msg.ts == null && d.global === 20) msg.ts = compressedTs;
      if (d.global === 18) out.sessions.push(msg); else if (d.global === 19) out.laps.push(msg); else out.records.push(msg);
    }
    return fromFitMessages(out);
  }

  function fromFitMessages(m) {
    const acts = [];
    const sessions = m.sessions.length ? m.sessions : [{}];
    sessions.forEach((s) => {
      if (s.sport != null && s.sport !== 1) return; // só corrida (1 = running)
      const startS = (s.start != null ? s.start : (m.records[0] || {}).ts) + FIT_EPOCH;
      const timer = s.timer != null ? s.timer / 1000 : s.elapsed != null ? s.elapsed / 1000 : null;
      const recs = m.records.filter((r) => r.ts != null && r.dist != null).map((r) => ({ t: r.ts + FIT_EPOCH, d: r.dist / 100, hr: r.hr || null }));
      const dist = s.dist != null ? s.dist / 100 : recs.length ? recs[recs.length - 1].d : 0;
      const laps = m.laps.map((l) => ({ distM: (l.dist || 0) / 100, timeS: (l.timer || 0) / 1000, hr: l.hr || null }))
        .filter((l) => l.distM > 0 && l.timeS > 0);
      acts.push(finalize({ startS, distM: dist, timeS: timer || (recs.length ? recs[recs.length - 1].t - recs[0].t : 0),
        hr: s.hr || avgHr(recs), maxHr: s.maxhr || null, ascent: s.ascent || null, laps, recs }));
    });
    return acts;
  }

  // ----------------------------------------------------------- GPX / TCX
  const R = 6371000;
  function hav(a, b) {
    const toR = Math.PI / 180, dLat = (b[0] - a[0]) * toR, dLon = (b[1] - a[1]) * toR;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  function tag(s, name) { const m = s.match(new RegExp('<(?:\\w+:)?' + name + '[^>]*>([^<]*)<', 'i')); return m ? m[1].trim() : null; }

  function parseGpx(text) {
    if (/<type>\s*(cycling|biking|ride|hiking|walking|swim)/i.test(text)) return [];
    const pts = [];
    const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
    let m;
    while ((m = re.exec(text))) {
      const lat = parseFloat((m[1].match(/lat="([^"]+)"/) || [])[1]);
      const lon = parseFloat((m[1].match(/lon="([^"]+)"/) || [])[1]);
      const time = tag(m[2], 'time');
      const hr = tag(m[2], 'hr');
      if (isFinite(lat) && isFinite(lon) && time) pts.push({ ll: [lat, lon], t: Date.parse(time) / 1000, hr: hr ? +hr : null });
    }
    if (pts.length < 2) return [];
    let d = 0;
    const recs = pts.map((pt, i) => { if (i) d += hav(pts[i - 1].ll, pt.ll); return { t: pt.t, d, hr: pt.hr }; });
    return [finalize({ startS: recs[0].t, distM: d, timeS: movingTime(recs), hr: avgHr(recs), laps: [], recs })];
  }

  function parseTcx(text) {
    const acts = [];
    const reA = /<Activity\b([^>]*)>([\s\S]*?)<\/Activity>/gi;
    let a;
    while ((a = reA.exec(text))) {
      if (!/Sport="Running"/i.test(a[1])) continue;
      const body = a[2];
      const laps = [];
      const reL = /<Lap\b[^>]*>([\s\S]*?)<\/Lap>/gi;
      let l;
      while ((l = reL.exec(body))) {
        const lb = l[1].replace(/<Track>[\s\S]*<\/Track>/i, '');
        laps.push({ distM: +tag(lb, 'DistanceMeters') || 0, timeS: +tag(lb, 'TotalTimeSeconds') || 0,
          hr: +(tag(lb.match(/<AverageHeartRateBpm>[\s\S]*?<\/AverageHeartRateBpm>/i) ? lb.match(/<AverageHeartRateBpm>[\s\S]*?<\/AverageHeartRateBpm>/i)[0] : '', 'Value')) || null });
      }
      const recs = [];
      const reT = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/gi;
      let t;
      while ((t = reT.exec(body))) {
        const time = tag(t[1], 'Time'), dm = tag(t[1], 'DistanceMeters');
        const hrBlock = t[1].match(/<HeartRateBpm>[\s\S]*?<\/HeartRateBpm>/i);
        if (time && dm != null) recs.push({ t: Date.parse(time) / 1000, d: +dm, hr: hrBlock ? +tag(hrBlock[0], 'Value') : null });
      }
      const distM = laps.reduce((x, y) => x + y.distM, 0) || (recs.length ? recs[recs.length - 1].d : 0);
      const timeS = laps.reduce((x, y) => x + y.timeS, 0) || movingTime(recs);
      const startS = recs.length ? recs[0].t : Date.parse(tag(body, 'Id')) / 1000;
      if (distM > 0 && timeS > 0) acts.push(finalize({ startS, distM, timeS, hr: avgHr(recs), laps: laps.filter((x) => x.distM > 0), recs }));
    }
    return acts;
  }

  // ---------------------------------------------------------------- CSV
  // Lista de atividades exportada do Garmin Connect ("Exportar CSV"). As colunas mudam com
  // o idioma e com as atividades exportadas, por isso procuram-se pelo nome (PT/EN/ES).
  const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const COLS = {
    type: ['activity type', 'tipo de atividade', 'tipo de actividad', 'tipo atividade', 'type'],
    date: ['date', 'data', 'fecha', 'start time', 'hora de inicio'],
    title: ['title', 'titulo', 'nome', 'name'],
    dist: ['distance', 'distancia', 'distance km', 'distancia km'],
    time: ['time', 'tempo', 'tiempo', 'duration', 'duracao', 'duracion'],
    moving: ['moving time', 'tempo em movimento', 'tiempo en movimiento'],
    elapsed: ['elapsed time', 'tempo decorrido', 'tiempo transcurrido'],
    hr: ['avg hr', 'fc media', 'frecuencia cardiaca media', 'frequencia cardiaca media', 'fc med', 'average heart rate'],
    maxhr: ['max hr', 'fc maxima', 'fc max', 'frecuencia cardiaca maxima', 'frequencia cardiaca maxima'],
    ascent: ['total ascent', 'subida total', 'ascenso total', 'elevation gain', 'ganho de elevacao']
  };
  function splitCsv(text, sep) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  function num(v, decimalComma) {
    let x = String(v || '').trim().replace(/\s/g, '');
    if (!x || x === '--') return null;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(x)) x = x.replace(/,/g, '');           // 1,257 ou 1,257.5
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x) && decimalComma) x = x.replace(/\./g, '').replace(',', '.'); // 1.257,5
    else if (/^\d+,\d+$/.test(x)) x = x.replace(',', '.');                          // 15,03
    const n = parseFloat(x);
    return isFinite(n) ? n : null;
  }
  function hms(v) {
    const x = String(v || '').trim(); if (!x || x === '--') return null;
    const p = x.split(':').map((y) => parseFloat(y.replace(',', '.')));
    if (p.some((y) => !isFinite(y))) return null;
    return Math.round(p.reduce((a, y) => a * 60 + y, 0));
  }
  function csvDate(v, dayFirst) {
    const x = String(v || '').trim();
    let m = x.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() / 1000;
    m = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i);
    if (m) {
      let [a, b] = [+m[1], +m[2]];
      if (!dayFirst || b > 12) [a, b] = a > 12 ? [a, b] : [b, a]; // EN: mês/dia
      let h = +(m[4] || 12); if (m[7]) { if (/pm/i.test(m[7]) && h < 12) h += 12; if (/am/i.test(m[7]) && h === 12) h = 0; }
      return new Date(+m[3], b - 1, a, h, +(m[5] || 0), +(m[6] || 0)).getTime() / 1000;
    }
    const t = Date.parse(x); return isFinite(t) ? t / 1000 : null;
  }
  const RUN_RE = /corrida|running|run|trail|passadeira|treadmill|pista|track|carrera|correr/;
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/)[0];
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
    const rows = splitCsv(text, sep);
    if (rows.length < 2) return [];
    const head = rows[0].map(norm);
    const col = {};
    Object.entries(COLS).forEach(([k, names]) => { const i = head.findIndex((h) => names.includes(h)); if (i >= 0) col[k] = i; });
    if (col.date == null || col.dist == null || (col.time == null && col.moving == null && col.elapsed == null))
      throw new Error('CSV sem as colunas Data, Distância e Tempo');
    const pt = head.includes('data') || head.includes('distancia') || head.includes('tempo');
    const decimalComma = sep === ';';
    const acts = [];
    rows.slice(1).forEach((r) => {
      if (col.type != null && !RUN_RE.test(norm(r[col.type]))) return;
      const startS = csvDate(r[col.date], pt);
      let dist = num(r[col.dist], decimalComma);
      const timeS = hms(r[col.moving != null && r[col.moving] && r[col.moving] !== '--' ? col.moving : col.time != null ? col.time : col.elapsed]);
      if (!startS || !dist || !timeS) return;
      if (/\bm\b|metros|meters/.test(head[col.dist]) || dist > 300) dist = dist / 1000; // coluna em metros
      const a = finalize({ startS, distM: dist * 1000, timeS, hr: col.hr != null ? num(r[col.hr]) : null, maxHr: col.maxhr != null ? num(r[col.maxhr]) : null,
        ascent: col.ascent != null ? num(r[col.ascent], decimalComma) : null, laps: [], recs: [] });
      a.title = col.title != null ? String(r[col.title] || '').slice(0, 60) : '';
      a.src = 'csv';
      acts.push(a);
    });
    return acts;
  }

  // ---------------------------------------------------------------- ZIP
  async function unzip(buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip inválido');
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = [];
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen));
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const raw = buf.slice(start, start + csize);
      files.push({ name, get: async () => method === 0 ? raw : method === 8 ? inflate(raw) : null });
    }
    return files;
  }
  async function inflate(raw) {
    const ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
  }

  /** Lê um ficheiro (nome + ArrayBuffer) e devolve uma lista de corridas. */
  async function parseFile(name, buf, depth) {
    depth = depth || 0;
    const low = name.toLowerCase();
    if (low.endsWith('.zip')) {
      if (depth > 2) return [];
      const out = [];
      for (const f of await unzip(buf)) {
        if (!/\.(fit|gpx|tcx|zip|csv)$/i.test(f.name)) continue;
        try { const b = await f.get(); if (b) out.push(...await parseFile(f.name, b, depth + 1)); } catch (e) { /* ficheiro ignorado */ }
      }
      return out;
    }
    if (low.endsWith('.fit')) return parseFit(buf);
    const text = new TextDecoder().decode(buf);
    if (low.endsWith('.gpx')) return parseGpx(text);
    if (low.endsWith('.tcx')) return parseTcx(text);
    if (low.endsWith('.csv')) return parseCsv(text);
    throw new Error('formato não suportado');
  }

  // ----------------------------------------------------------- análise
  function avgHr(recs) { const h = recs.map((r) => r.hr).filter((x) => x > 30 && x < 240); return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : null; }
  function movingTime(recs) { // ignora pausas > 30 s sem movimento
    let t = 0;
    for (let i = 1; i < recs.length; i++) { const dt = recs[i].t - recs[i - 1].t, dd = recs[i].d - recs[i - 1].d; if (dt > 0 && (dt <= 30 || dd / dt > 0.8)) t += dt; }
    return t;
  }
  // Melhor tempo para cada distância (janela deslizante sobre os registos).
  function bestEfforts(recs) {
    const out = {};
    if (!recs || recs.length < 2) return out;
    EFFORTS.forEach((D) => {
      if (recs[recs.length - 1].d - recs[0].d < D) return;
      let best = Infinity, j = 0;
      for (let i = 0; i < recs.length; i++) {
        while (j < recs.length && recs[j].d - recs[i].d < D) j++;
        if (j >= recs.length) break;
        const a = recs[j - 1], b = recs[j];
        const f = b.d > a.d ? (recs[i].d + D - a.d) / (b.d - a.d) : 1;
        const tEnd = a.t + f * (b.t - a.t);
        if (tEnd - recs[i].t < best) best = tEnd - recs[i].t;
      }
      if (isFinite(best) && best > D / 1000 * 140) out[D] = Math.round(best); // ignora valores impossíveis (< 2:20/km)
    });
    return out;
  }
  function finalize(a) {
    const best = bestEfforts(a.recs);
    const timeS = Math.round(a.timeS);
    const act = { id: 'a' + Math.round(a.startS), startS: Math.round(a.startS), distKm: Math.round(a.distM / 10) / 100, timeS,
      paceS: a.distM > 0 ? Math.round(timeS / (a.distM / 1000)) : null, hr: a.hr || null, maxHr: a.maxHr || null, ascent: a.ascent || null,
      laps: (a.laps || []).map((l) => ({ distM: Math.round(l.distM), timeS: Math.round(l.timeS), hr: l.hr || null })), best };
    return act;
  }

  // VDOT estimado de uma corrida: o melhor dos melhores esforços (≥ 3 km).
  function vdotOf(act) {
    let v = null;
    Object.entries(act.best || {}).forEach(([d, t]) => { if (+d >= 3000) { const x = E.vdotFromRace(+d, t); if (!v || x > v) v = x; } });
    if (!v && act.distKm >= 3 && act.timeS) v = E.vdotFromRace(act.distKm * 1000, act.timeS);
    return v;
  }

  /**
   * Base inicial a partir das corridas das últimas `weeks` semanas (por omissão 8).
   * Volume = média das últimas 4 semanas completas; dias = mediana de corridas/semana;
   * forma = melhor VDOT (melhores esforços ≥ 3 km). Treinos não são provas: a
   * estimativa tende a ser prudente.
   */
  function baseline(acts, nowS, weeks) {
    nowS = nowS || Date.now() / 1000; weeks = weeks || 8;
    const from = nowS - weeks * 7 * 86400;
    const recent = acts.filter((a) => a.startS >= from && a.startS <= nowS);
    if (recent.length < 3) return null;
    const wk = (a) => Math.floor((nowS - a.startS) / (7 * 86400));
    const perWeek = Array(weeks).fill(0).map(() => ({ km: 0, n: 0 }));
    recent.forEach((a) => { const i = wk(a); if (i < weeks) { perWeek[i].km += a.distKm; perWeek[i].n++; } });
    const last4 = perWeek.slice(0, 4);
    const weeklyKm = Math.round(last4.reduce((x, y) => x + y.km, 0) / 4);
    const ns = perWeek.slice(0, 6).map((x) => x.n).sort((a, b) => a - b);
    const days = Math.min(6, Math.max(3, ns[Math.floor(ns.length / 2)]));
    let best = null;
    recent.forEach((a) => { const v = vdotOf(a); if (v && (!best || v > best.vdot)) best = { vdot: v, act: a }; });
    return { runs: recent.length, weeklyKm, daysPerWeek: days, vdot: best ? Math.round(best.vdot * 10) / 10 : null,
      from: best ? best.act : null, longest: Math.max(...recent.map((a) => a.distKm)) };
  }

  // Data local (AAAA-MM-DD) de um instante.
  function localIso(s) { const d = new Date(s * 1000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dayIndex(startIso, iso) {
    const a = startIso.split('-').map(Number), b = iso.split('-').map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }
  function testKm(w) { const m = w.title.match(/[\d.,]+/); return m ? parseFloat(m[0].replace(',', '.')) : null; }

  /**
   * Associa corridas a treinos do plano. Primeiro no próprio dia; se nesse dia não
   * houver treino livre, no dia anterior ou seguinte (treino mudado de dia).
   * Devolve { matches: [{actId, workoutId, timeS?}] }. Não mexe em treinos já registados à mão.
   */
  function matchActivities(plan, acts, log) {
    const used = new Set(Object.values(log).map((l) => l && l.activityId).filter(Boolean));
    const taken = new Set(Object.keys(log).filter((k) => log[k] && log[k].done));
    const matches = [];
    const byDay = {};
    plan.weeks.forEach((w) => w.days.forEach((d) => { if (d && d.type !== 'strength') byDay[(w.week - 1) * 7 + d.day] = d; }));
    const sorted = acts.filter((a) => !used.has(a.id)).sort((a, b) => b.distKm - a.distKm);
    sorted.forEach((a) => {
      const idx = dayIndex(plan.opts.startDate, localIso(a.startS));
      for (const off of [0, -1, 1]) {
        const w = byDay[idx + off];
        if (!w || taken.has(w.id)) continue;
        if (off !== 0 && Math.abs(a.distKm - w.distanceKm) > Math.max(2, w.distanceKm * 0.35)) continue;
        const m = { actId: a.id, workoutId: w.id };
        if (w.type === 'test' || w.type === 'race') {
          const km = testKm(w);
          const D = km ? Math.round(km * 1000) : null;
          const exact = D && (a.best[D] || (Math.abs(a.distKm - km) / km < 0.04 ? a.timeS : null));
          if (exact) m.timeS = exact;
          else if (D && a.distKm >= km * 0.96) { // distância "estranha" (ex.: 21,1 km): aproxima pelo melhor esforço
            const keys = Object.keys(a.best).map(Number).filter((k) => k <= D).sort((x, y) => y - x);
            if (keys.length && keys[0] >= D * 0.7) m.timeS = Math.round(E.predictRaceTime(E.vdotFromRace(keys[0], a.best[keys[0]]), D));
          }
        }
        matches.push(m); taken.add(w.id);
        break;
      }
    });
    return { matches };
  }

  // Eficiência aeróbia: metros por batimento em corridas fáceis (sobe com a forma).
  function efficiency(act) { return act.hr && act.timeS ? Math.round((act.distKm * 1000) / (act.timeS / 60) / act.hr * 100) / 100 : null; }

  return { parseFile, parseFit, parseGpx, parseTcx, parseCsv, bestEfforts, baseline, matchActivities, vdotOf, efficiency, localIso, dayIndex, EFFORTS };
});
