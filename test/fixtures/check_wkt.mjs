import { Decoder, Stream } from '@garmin/fitsdk';
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('/home/claude/app-corrida/src/engine.js');
const F = require('/home/claude/app-corrida/src/fitworkout.js');
const p = E.generatePlan({ mode: 'improve', distanceKm: 10, weeks: 10, daysPerWeek: 4, weeklyKm: 30, currentTime: '49:15', startDate: '2026-12-14' });
let fails = 0, n = 0;
for (const w of p.weeks) for (const d of w.days) {
  if (!d || d.type === 'strength') continue;
  const bytes = F.encodeWorkout(d, { now: Date.parse('2026-12-13T12:00:00Z') });
  const dec = new Decoder(Stream.fromByteArray(bytes));
  const ok = dec.isFIT() && dec.checkIntegrity();
  const { messages, errors } = new Decoder(Stream.fromByteArray(bytes)).read({ convertTypesToStrings: true });
  const steps = messages.workoutStepMesgs || [];
  const wk = (messages.workoutMesgs || [])[0];
  n++;
  if (!ok || errors.length || !wk || wk.numValidSteps !== steps.length || messages.fileIdMesgs[0].type !== 'workout') { fails++; console.log('FALHA', d.title, ok, errors, wk); }
  if (n === 1 || d.type === 'interval' && fails === 0 && !globalThis.shown) {
    globalThis.shown = d.type === 'interval';
    console.log('\n' + wk.wktName, '| desporto', wk.sport, '| passos', steps.length);
    steps.forEach((s) => console.log('  ', s.messageIndex, (s.wktStepName || '').padEnd(14), s.durationType, s.durationDistance ?? s.durationTime ?? s.durationStep ?? '', '|', s.targetType, s.customTargetSpeedLow ? (1000 / s.customTargetSpeedLow).toFixed(0) + '-' + (1000 / s.customTargetSpeedHigh).toFixed(0) + ' s/km' : (s.repeatSteps ?? s.targetValue ?? ''), '|', s.intensity));
    fs.writeFileSync('/tmp/fit/' + F.fileName(d, 'S' + d.week), bytes);
  }
}
console.log('\nficheiros verificados com o SDK oficial:', n, 'falhas:', fails);
// zip
const files = p.weeks[4].days.filter((d) => d && d.type !== 'strength').map((d) => ({ name: F.fileName(d, 'S5'), data: F.encodeWorkout(d) }));
fs.writeFileSync('/tmp/fit/semana5.zip', F.zip(files));
