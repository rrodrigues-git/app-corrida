// Valida os treinos .FIT com o descodificador oficial da Garmin (npm i -D @garmin/fitsdk).
import { Decoder, Stream } from '@garmin/fitsdk';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('../src/engine.js');
const F = require('../src/fitworkout.js');
let n = 0, fails = 0;
for (const [mode, km, days] of [['improve', 10, 4], ['race', 21.1, 5], ['race', 42.2, 6], ['improve', 21.1, 3]]) {
  const p = E.generatePlan({ mode, distanceKm: km, weeks: 12, daysPerWeek: days, weeklyKm: 35, currentTime: km === 10 ? '49:15' : '1:50:00', currentTimeDistanceKm: km === 10 ? 10 : 21.1, startDate: '2026-12-14' });
  for (const w of p.weeks) for (const d of w.days) {
    if (!d || d.type === 'strength') continue;
    const bytes = F.encodeWorkout(d);
    const ok = new Decoder(Stream.fromByteArray(bytes)).checkIntegrity();
    const { messages, errors } = new Decoder(Stream.fromByteArray(bytes)).read({ convertTypesToStrings: true });
    const steps = messages.workoutStepMesgs || [], wk = (messages.workoutMesgs || [])[0];
    n++;
    const bad = !ok || errors.length || !wk || wk.sport !== 'running' || wk.numValidSteps !== steps.length ||
      steps.some((s) => s.durationType === 'repeatUntilStepsCmplt' ? !(s.targetValue >= 2) : s.targetType === 'speed' && !(s.customTargetSpeedLow < s.customTargetSpeedHigh));
    if (bad) { fails++; console.log('FAIL', d.title, errors); }
  }
}
const z = F.zip([{ name: 'a.fit', data: new Uint8Array([1, 2, 3]) }]);
if (z[0] !== 0x50 || z[1] !== 0x4b) { fails++; console.log('FAIL zip'); }
console.log(fails ? 'FAIL' : 'OK  ', `treinos .FIT validados com o SDK oficial: ${n}, falhas: ${fails}`);
process.exit(fails ? 1 : 0);
