/*
 * Treinos estruturados em .FIT para relógios Garmin (sem bibliotecas).
 * Mensagens: file_id (tipo workout), workout e workout_step, conforme o FIT SDK
 * ("Encoding FIT Workout Files"). O ficheiro copia-se para GARMIN/NewFiles no relógio.
 * Inclui um zip simples (sem compressão) para descarregar a semana toda.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FitWorkout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIT_EPOCH = 631065600;
  const CRC_T = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
  function fitCrc(bytes, crc) {
    crc = crc || 0;
    for (const b of bytes) {
      let t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[b & 0xF];
      t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[(b >> 4) & 0xF];
    }
    return crc;
  }

  // Tipos base FIT: [tamanho, código]
  const T = { enum: [1, 0x00], uint8: [1, 0x02], uint16: [2, 0x84], uint32: [4, 0x86], uint32z: [4, 0x8C], string: [0, 0x07] };

  class Writer {
    constructor() { this.out = []; this.local = 0; }
    bytes(arr) { for (const b of arr) this.out.push(b & 0xFF); }
    u16(v) { this.bytes([v, v >> 8]); }
    u32(v) { v = v >>> 0; this.bytes([v, v >> 8, v >> 16, v >>> 24]); }
    // fields: [[num, type, value, size?]]
    message(global, fields) {
      const local = this.local; this.local = (this.local + 1) % 16;
      const defs = fields.map(([num, type, value, size]) => {
        if (type === 'string') {
          const enc = new TextEncoder().encode(String(value));
          const sz = size || Math.min(64, enc.length + 1);
          const buf = new Uint8Array(sz); buf.set(enc.slice(0, sz - 1)); // termina em 0
          // não cortar a meio de um carácter UTF-8
          let end = Math.min(enc.length, sz - 1);
          while (end > 0 && (enc[end] & 0xC0) === 0x80) end--;
          buf.fill(0, end);
          return { num, size: sz, code: T.string[1], write: () => this.bytes(buf) };
        }
        const [sz, code] = T[type];
        return { num, size: sz, code, write: () => (sz === 1 ? this.bytes([value]) : sz === 2 ? this.u16(value) : this.u32(value)) };
      });
      this.bytes([0x40 | local, 0, 0]); this.u16(global); this.bytes([defs.length]);
      defs.forEach((d) => this.bytes([d.num, d.size, d.code]));
      this.bytes([local]); defs.forEach((d) => d.write());
    }
    finish() {
      const data = this.out;
      const header = [14, 0x20, 0x54, 0x08, 0, 0, 0, 0, 0x2E, 0x46, 0x49, 0x54]; // perfil 21.32
      const n = data.length;
      header[4] = n & 0xFF; header[5] = (n >> 8) & 0xFF; header[6] = (n >> 16) & 0xFF; header[7] = (n >>> 24) & 0xFF;
      const hcrc = fitCrc(header);
      const all = header.concat([hcrc & 0xFF, hcrc >> 8], data);
      const crc = fitCrc(all);
      return new Uint8Array(all.concat([crc & 0xFF, crc >> 8]));
    }
  }

  // Ritmo (s/km) → velocidade FIT (m/s × 1000)
  const spd = (pace) => Math.round(1000 / pace * 1000);
  const INTENSITY = { warmup: 2, cooldown: 3, recovery: 4, run: 0 };

  /**
   * Converte um treino da app (title + steps) num ficheiro .FIT de treino.
   * Passos: distância (m) ou tempo (s); alvo de ritmo [rápido, lento] ou valor ±5 s/km.
   */
  function encodeWorkout(workout, opts) {
    opts = opts || {};
    const steps = [];
    const add = (s) => {
      if (s.kind === 'repeat' && s.times <= 1) { s.steps.forEach(add); return; }
      if (s.kind === 'repeat') {
        const first = steps.length;
        s.steps.forEach(add);
        steps.push({ repeatFrom: first, times: s.times });
        return;
      }
      steps.push(s);
    };
    (workout.steps || []).forEach(add);
    const w = new Writer();
    const now = Math.round((opts.now || Date.now()) / 1000) - FIT_EPOCH;
    w.message(0, [[0, 'enum', 5], [1, 'uint16', 255], [2, 'uint16', 0], [3, 'uint32z', (opts.serial || now) >>> 0 || 1], [4, 'uint32', now]]);
    const name = (opts.name || workout.title || 'Treino').slice(0, 30);
    w.message(26, [[4, 'enum', 1], [6, 'uint16', steps.length], [8, 'string', name, 32]]);
    steps.forEach((s, i) => {
      if (s.repeatFrom != null) {
        w.message(27, [[254, 'uint16', i], [1, 'enum', 6], [2, 'uint32', s.repeatFrom], [4, 'uint32', s.times]]); // repetir desde o passo X, N vezes
        return;
      }
      const f = [[254, 'uint16', i], [0, 'string', (s.label || '').slice(0, 15), 16]];
      if (s.distanceM) f.push([1, 'enum', 1], [2, 'uint32', Math.round(s.distanceM * 100)]);
      else if (s.durationS) f.push([1, 'enum', 0], [2, 'uint32', Math.round(s.durationS * 1000)]);
      else f.push([1, 'enum', 5], [2, 'uint32', 0]); // até carregar em volta
      if (s.pace) {
        const [fast, slow] = Array.isArray(s.pace) ? s.pace : [s.pace - 5, s.pace + 5];
        f.push([3, 'enum', 0], [4, 'uint32', 0], [5, 'uint32', spd(slow)], [6, 'uint32', spd(fast)]);
      } else f.push([3, 'enum', 2], [4, 'uint32', 0]);
      f.push([7, 'enum', INTENSITY[s.kind] != null ? INTENSITY[s.kind] : 0]);
      w.message(27, f);
    });
    return w.finish();
  }

  // ------------------------------------------------------------- zip simples
  const CRC32 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC32[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) { // files: [{name, data: Uint8Array}]
    const parts = [], central = [];
    let off = 0;
    const le = (n, s) => { const a = []; for (let i = 0; i < s; i++) a.push((n >>> (8 * i)) & 0xFF); return a; };
    files.forEach((f) => {
      const name = new TextEncoder().encode(f.name), c = crc32(f.data), sz = f.data.length;
      const head = [].concat(le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(c, 4), le(sz, 4), le(sz, 4), le(name.length, 2), le(0, 2));
      parts.push(new Uint8Array(head), name, f.data);
      central.push(new Uint8Array([].concat(le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(c, 4), le(sz, 4), le(sz, 4),
        le(name.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4))), name);
      off += head.length + name.length + sz;
    });
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new Uint8Array([].concat(le(0x06054b50, 4), le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(cdSize, 4), le(off, 4), le(0, 2)));
    const all = parts.concat(central, [end]);
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; all.forEach((b) => { out.set(b, p); p += b.length; });
    return out;
  }

  // Nome de ficheiro seguro: letras, números, hífen.
  function fileName(w, prefix) {
    const base = (prefix ? prefix + '-' : '') + w.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/×/g, 'x').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return base.slice(0, 60) + '.fit';
  }

  return { encodeWorkout, zip, fileName, fitCrc };
});
