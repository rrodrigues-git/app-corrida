// Cria uma corrida com o SDK oficial da Garmin: strings, campos de developer (potência Stryd-like),
// enhanced_speed, mensagens extra (event, device_info, hrv) e depois compara o meu leitor com o descodificador oficial.
import { Encoder, Profile, Decoder, Stream } from '@garmin/fitsdk';
import fs from 'fs';
const start = new Date('2026-12-08T18:00:00Z');
const devId = { mesgNum: Profile.MesgNum.DEVELOPER_DATA_ID, developerDataIndex: 0, applicationId: Array(16).fill(1), applicationVersion: 1 };
const fd = { mesgNum: Profile.MesgNum.FIELD_DESCRIPTION, developerDataIndex: 0, fieldDefinitionNumber: 0, fitBaseTypeId: Profile.types.fitBaseType ? 0x84 : 0x84, fieldName: 'Power', units: 'watts', nativeMesgNum: Profile.MesgNum.RECORD };
const enc = new Encoder({ fieldDescriptions: { 0: { developerDataIdMesg: devId, fieldDescriptionMesg: fd } } });
enc.onMesg(Profile.MesgNum.FILE_ID, { manufacturer: 'garmin', product: 4315, timeCreated: start, type: 'activity', serialNumber: 99, productName: 'Forerunner teste' });
enc.onMesg(Profile.MesgNum.DEVELOPER_DATA_ID, devId);
enc.onMesg(Profile.MesgNum.FIELD_DESCRIPTION, fd);
enc.onMesg(Profile.MesgNum.DEVICE_INFO, { timestamp: start, manufacturer: 'garmin', productName: 'HRM-Pro', deviceIndex: 1 });
enc.onMesg(Profile.MesgNum.EVENT, { timestamp: start, event: 'timer', eventType: 'start' });
let d = 0; const recs = [];
for (let t = 0; t <= 3000; t++) {
  const pace = t < 600 ? 360 : t < 2400 ? 290 : 380; d += 1000 / pace;
  enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + t * 1000), distance: d, enhancedSpeed: 1000 / pace, heartRate: 140 + Math.round((360 - pace) / 3), cadence: 85, developerFields: { 0: 250 } });
}
enc.onMesg(Profile.MesgNum.LAP, { timestamp: new Date(start.getTime() + 3000e3/1000), startTime: start, totalTimerTime: 3000, totalElapsedTime: 3000, totalDistance: d, avgHeartRate: 160, enhancedAvgSpeed: d / 3000 });
enc.onMesg(Profile.MesgNum.SESSION, { timestamp: new Date(start.getTime() + 3000e3/1000), startTime: start, sport: 'running', subSport: 'street', totalTimerTime: 3000, totalElapsedTime: 3010, totalDistance: d, avgHeartRate: 160, maxHeartRate: 178, totalAscent: 42, enhancedAvgSpeed: d / 3000 });
enc.onMesg(Profile.MesgNum.ACTIVITY, { timestamp: new Date(start.getTime() + 3000e3/1000), numSessions: 1, totalTimerTime: 3000 });
const bytes = enc.close();
fs.writeFileSync('garmin_sdk.fit', bytes);
// oficial
const { messages, errors } = new Decoder(Stream.fromByteArray(bytes)).read();
const s = messages.sessionMesgs[0];
console.log('oficial:', 'dist', s.totalDistance.toFixed(1), 'timer', s.totalTimerTime, 'hr', s.avgHeartRate, 'max', s.maxHeartRate, 'asc', s.totalAscent, 'records', messages.recordMesgs.length, 'erros', errors.length);
