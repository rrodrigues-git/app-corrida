const E = require('../src/engine.js');
const assert = require('assert');
let fails = 0;
function check(name, fn){ try{ fn(); console.log('OK  ', name);}catch(e){ fails++; console.log('FAIL', name, '-', e.message);} }
check('VDOT 5k 20:00 ≈ 49.8', ()=>{ const v=E.vdotFromRace(5000,1200); assert(Math.abs(v-49.8)<0.3, v.toFixed(2)); });
check('VDOT 5k 25:00 ≈ 38.3', ()=>{ const v=E.vdotFromRace(5000,1500); assert(Math.abs(v-38.3)<0.3, v.toFixed(2)); });
check('Ritmo fácil VDOT 49.8 ≈ 5:06–5:28', ()=>{ const p=E.trainingPaces(49.8); console.log('     E',E.fmtPace(p.E[0]),E.fmtPace(p.E[1]),'T',E.fmtPace(p.T),'I',E.fmtPace(p.I),'R',E.fmtPace(p.R),'M',E.fmtPace(p.M)); assert(Math.abs(p.E[0]-306)<5 && Math.abs(p.E[1]-328)<5); });
check('VDOT 51 T≈4:11 I≈3:51 M≈4:27', ()=>{ const p=E.trainingPaces(51); assert(Math.abs(p.T-251)<5, E.fmtPace(p.T)); assert(Math.abs(p.I-231)<5, E.fmtPace(p.I)); assert(Math.abs(p.M-267)<5, E.fmtPace(p.M)); });
check('Previsão inversa consistente', ()=>{ const t=E.predictRaceTime(49.8,5000); assert(Math.abs(t-1200)<10, t); });

function summary(plan){
  console.log(`\n  ${plan.opts.mode} ${plan.opts.distanceKm}k ${plan.opts.weeks}sem ${plan.opts.daysPerWeek}d  VDOT ${plan.vdot} prev ${E.fmtTime(plan.currentPrediction)} → ${E.fmtTime(plan.estimateEnd)}  ritmo prova ${E.fmtPace(plan.paces.race)}`);
  plan.warnings.forEach(w=>console.log('  !', w));
  plan.weeks.forEach(w=>{
    const s=w.days.map((d,i)=>d? d.title+(d.distanceKm?` (${d.distanceKm})`:''):null).filter(Boolean).join(' | ');
    console.log(`  S${String(w.week).padStart(2)} ${w.phase.padEnd(8)}${w.deload?'D':' '} alvo ${String(w.targetKm).padStart(3)} plan ${String(w.plannedKm).padStart(3)} : ${s}`);
  });
}
const p1=E.generatePlan({mode:'improve',distanceKm:10,weeks:10,daysPerWeek:4,weeklyKm:27,currentTime:'49:15',strength:true});
summary(p1);
const p2=E.generatePlan({mode:'race',distanceKm:21.1,weeks:12,daysPerWeek:4,weeklyKm:28,currentTime:'49:15',currentTimeDistanceKm:10,goalTime:'1:45:00'});
summary(p2);
const p3=E.generatePlan({mode:'improve',distanceKm:21.1,weeks:8,daysPerWeek:3,weeklyKm:25,currentTime:null});
summary(p3);
const p4=E.generatePlan({mode:'race',distanceKm:42.2,weeks:16,daysPerWeek:5,weeklyKm:40,currentTime:'1:50:00',currentTimeDistanceKm:21.1,goalTime:'3:50:00'});
summary(p4);

check('Limite de intervalos ≤ 8% (ou ≥ 3 reps mínimas)', ()=>{
  [p1,p2,p3,p4].forEach(p=>p.weeks.forEach(w=>w.days.filter(d=>d&&d.type==='interval').forEach(d=>{
    const rep=d.steps[1]; const work=rep.times*rep.steps[0].distanceM;
    assert(work<=Math.max(w.targetKm*80,2000)+1, `S${w.week} ${d.title} ${work}m vol ${w.targetKm}`);
  })));
});
check('Volume sobe ≤ 10%/semana', ()=>{
  [p1,p2,p3,p4].forEach(p=>p.weeks.forEach((w,i)=>{ if(i&&!w.deload){ assert(w.targetKm<=p.weeks[i-1].targetKm*1.1+1 || p.weeks[i-1].deload, `S${w.week}`);} }));
});
check('Adaptação: teste recalcula VDOT', ()=>{
  const wk=p3.weeks[0]; const t=wk.days.find(d=>d&&d.type==='test'); assert(t,'sem teste na S1');
  const r=E.adaptPlan(p3,1,{[t.id]:{done:true,timeS:24*60}});
  console.log('     VDOT', p3.vdot,'→',r.plan.vdot, r.notes.join(' '));
  assert(r.plan.vdot!==p3.vdot);
});
check('Adaptação: semana falhada segura progressão', ()=>{
  const r=E.adaptPlan(p1,5,{});
  assert(r.plan.weeks[5].targetKm < p1.weeks[5].targetKm, 'volume não baixou'); console.log('     ', r.notes.join(' '));
});
check('Exportação estruturada', ()=>{ const s=E.toStructured(p1.weeks[4].days[4]); assert(s.steps.length===3); });
check('Formatos de tempo', ()=>{
  const cases={'49:15':2955,'49.15':2955,'49,15':2955,"49'15":2955,'49m15s':2955,'49':2940,'1:45:00':6300,'1h45':6300,'1.45.00':6300,'0:49:15':2955,'abc':null,'49:75':null,'':null};
  for (const [k,v] of Object.entries(cases)) assert.strictEqual(E.parseTime(k), v, k);
});
check('Tempos implausíveis rejeitados', ()=>{
  assert(E.checkTime(10, 49)); assert(E.checkTime(10, 3*3600)); assert(!E.checkTime(10, 2955));
  const p=E.generatePlan({currentTime:'0:49',distanceKm:10}); assert(p.paces.T>200, 'ritmo absurdo'); assert(p.warnings.length);
});
check('Ritmos sempre plausíveis (3:00–9:00 /km) com tempos válidos', ()=>{
  for (const [d,t] of [[5,'18:00'],[5,'35:00'],[10,'38:00'],[10,'70:00'],[21.1,'1:25:00'],[21.1,'2:30:00'],[42.2,'3:00:00'],[42.2,'5:30:00']]) {
    const p=E.generatePlan({currentTime:t,distanceKm:d}); const P=p.paces;
    [P.E[0],P.E[1],P.T,P.I,P.R,P.race].forEach(x=>assert(x>150&&x<600, d+' '+t+' '+E.fmtPace(x)));
  }
});
check('Ritmos evoluem ao longo do plano', ()=>{
  const T=p1.weeks.map(w=>Math.round(w.paces.T)); assert(T[T.length-1] < T[0]-5, T.join(','));
  for (let i=1;i<T.length;i++) assert(T[i]<=T[i-1], 'ritmo piorou S'+(i+1));
});
check('Sessões de qualidade variam semana a semana', ()=>{
  [p1,p2,p4].forEach(p=>{ const q=p.weeks.map(w=>w.days.filter(d=>d&&['threshold','interval','reps','racepace'].includes(d.type)).map(d=>d.title).join('|'));
    const distinct=new Set(q).size; assert(distinct>=Math.ceil(p.weeks.length*0.7), distinct+'/'+p.weeks.length); });
});
check('Teste reinicia a contagem da subida de ritmos', ()=>{
  const t=p3.weeks[0].days.find(d=>d&&d.type==='test'); const r=E.adaptPlan(p3,1,{[t.id]:{done:true,timeS:24*60}});
  assert.strictEqual(r.plan.weeks[1].vdot, r.plan.vdot); assert(r.plan.weeks[5].vdot > r.plan.vdot);
});
check('Mudar treino de dia (troca e avisos)', ()=>{
  const wk=p1.weeks[1]; const from=wk.days.findIndex(d=>d&&d.type==='threshold');
  const opts=E.moveOptions(p1,2,from); assert(opts.length===6);
  const bad=opts.find(x=>x.warnings.length); assert(bad,'devia haver um dia com aviso');
  const best=opts.find(x=>x.best); assert(best,'devia haver um dia livre sem aviso');
  const r=E.moveWorkout(p1,2,from,best.day); const moved=r.plan.weeks[1].days[best.day];
  assert(moved&&moved.type==='threshold'); assert.strictEqual(moved.id, wk.days[from].id, 'id deve manter-se');
  assert.deepStrictEqual(r.plan.weeks[0], p1.weeks[0]);
  const sw=E.moveWorkout(p1,2,from,6); assert(sw.plan.weeks[1].days[from].type==='long', 'troca com o longo'); assert(sw.warnings.length>=0);
});
check('Semana com 1 ou 2 dias livres mantém os treinos-chave', ()=>{
  const one=E.limitWeek(p1,6,[2]).plan.weeks[5]; const runs=one.days.filter(d=>d&&d.type!=='strength');
  assert.strictEqual(runs.length,1); assert.strictEqual(runs[0].type,'interval', runs[0].type); assert.strictEqual(runs[0].day,2);
  const two=E.limitWeek(p1,6,[1,5]).plan.weeks[5].days.filter(Boolean).map(d=>d.type);
  assert.deepStrictEqual(two.filter(t=>t!=='strength'),['interval','long']);
  const reset=E.limitWeek(E.limitWeek(p1,6,[2]).plan,6,null).plan.weeks[5]; assert.strictEqual(reset.plannedKm,p1.weeks[5].plannedKm);
});
check('Semana falhada: ritmos mais lentos + reentrada', ()=>{
  const r=E.adaptPlan(p1,6,{}); const n=r.plan.weeks[6];
  assert(n.reentry, 'S7 devia ser reentrada'); assert(!n.days.some(d=>d&&['threshold','interval','reps','racepace'].includes(d.type)),'sem qualidade');
  assert(n.paces.T > p1.weeks[5].paces.T, 'ritmo devia abrandar'); assert(n.paces.T - p1.weeks[5].paces.T < 8, 'abrandamento pequeno (1 semana)');
  assert(n.plannedKm < p1.weeks[6].plannedKm); console.log('     ', r.notes.join(' '));
  const r2=E.adaptPlan(r.plan,7,{},r.history); console.log('     ', r2.notes.join(' '));
  assert(r2.plan.weeks[7].paces.T > n.paces.T, '2.ª semana falhada abranda mais');
});
check('Treino cruzado perde menos forma', ()=>{
  const a=E.adaptPlan(p1,6,{},[]).plan.weeks[6].paces.T, b=E.adaptPlan(p1,6,{},[],{crossTraining:true}).plan.weeks[6].paces.T; assert(b<a);
});
check('Semana com 1 treino feito segura a progressão', ()=>{
  const wk=p1.weeks[5]; const one=wk.days.find(d=>d&&d.type==='long'); const r=E.adaptPlan(p1,6,{[one.id]:{done:true,rpe:5}});
  assert(!r.plan.weeks[6].reentry); assert(r.plan.weeks[6].targetKm < p1.weeks[6].targetKm);
});
check('Distância à medida (15 km) usa o perfil dos 10 km e termina com a prova', ()=>{
  const p=E.generatePlan({mode:'race',distanceKm:15,weeks:10,daysPerWeek:4,weeklyKm:30,currentTime:'49:15',currentTimeDistanceKm:10,goalTime:'1:15:00'});
  const last=p.weeks[9].days.find(d=>d&&d.type==='race'); assert(last && /15 km/.test(last.title), last&&last.title);
  console.log('     prova 15 km: ritmo de prova', E.fmtPace(p.weeks[8].paces.race), '| previsão hoje', E.fmtTime(p.currentPrediction));
});
check('Avaliação do objetivo: realista / ambicioso / irrealista', ()=>{
  const base={distanceKm:10,weeks:12,weeklyKm:30,daysPerWeek:4,currentTime:'49:15'};
  const r=E.assessGoal({...base,goalTime:'47:30'}), a=E.assessGoal({...base,goalTime:'45:30'}), u=E.assessGoal({...base,goalTime:'42:00'});
  console.log('     ', r.status, a.status, u.status, '| previsto na data', E.fmtTime(u.predictedAtDate), '| semanas p/ 42:00:', u.weeksNeeded);
  assert.strictEqual(r.status,'realistic'); assert.strictEqual(a.status,'ambitious'); assert.strictEqual(u.status,'unrealistic');
  assert(u.weeksNeeded>12);
});
check('Volume insuficiente para maratona é sinalizado', ()=>{
  const m=E.assessGoal({distanceKm:42.2,weeks:16,weeklyKm:20,daysPerWeek:3,currentTime:'1:50:00',currentTimeDistanceKm:21.1,goalTime:'3:59:00'});
  assert(m.volumeIssues.length===2, m.volumeIssues.join(' / '));
});
check('Testes intermédios quando o objetivo irrealista é mantido', ()=>{
  const p=E.generatePlan({mode:'race',distanceKm:10,weeks:12,daysPerWeek:4,weeklyKm:30,currentTime:'49:15',goalTime:'42:00',checkpoints:true});
  const tests=p.weeks.filter(w=>w.days.some(d=>d&&d.type==='test')).map(w=>w.week); assert(tests.length===2, tests.join(',')); console.log('      testes nas semanas', tests.join(', '));
});
check('Manutenção: 6 semanas, volume estável, 1 qualidade/semana e teste de 5 km no fim', ()=>{
  const p=E.generatePlan({mode:'maintain',distanceKm:10,daysPerWeek:4,weeklyKm:32,currentTime:'47:30'});
  assert.strictEqual(p.weeks.length,6); const q=p.weeks.slice(0,5).map(w=>w.days.filter(d=>d&&['threshold','interval','reps'].includes(d.type)).length);
  assert(q.every(n=>n===1), q.join(',')); assert(p.weeks[5].days.some(d=>d&&d.type==='test'&&/5 km/.test(d.title)));
  assert(Math.max(...p.weeks.map(w=>w.targetKm))<=32);
});
check('Recuperação após prova: 1 dia fácil por 3 km', ()=>{ assert.strictEqual(E.recoveryDays(21.1),8); assert.strictEqual(E.recoveryDays(10),4); });
check('3 dias/semana: 1 qualidade + 1 fácil + longo, a alternar o tipo', ()=>{
  const p=E.generatePlan({mode:'improve',distanceKm:10,weeks:10,daysPerWeek:3,weeklyKm:27,currentTime:'49:15'});
  const Q=['threshold','interval','reps','racepace'];
  p.weeks.slice(0,8).forEach(w=>{ const runs=w.days.filter(d=>d&&d.type!=='strength'); const q=runs.filter(d=>Q.includes(d.type)).length;
    assert(q<=1, 'S'+w.week+' tem '+q+' qualidades'); assert(runs.some(d=>d.type==='easy'), 'S'+w.week+' sem fácil'); });
  const types=p.weeks.slice(1,7).map(w=>(w.days.find(d=>d&&Q.includes(d.type))||{}).type); console.log('      ', types.join(' → '));
  assert(new Set(types).size>=2);
});
process.exit(fails?1:0);
