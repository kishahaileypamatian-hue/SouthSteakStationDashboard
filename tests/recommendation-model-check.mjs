import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

let forecastResponse = { products: [] };
let inventoryResponse = { balances: [] };
let forecastError = null;
let inventoryError = null;
const context = vm.createContext({ Date, Map, Number, Math, Error, DOMException, Promise });
const forecastModule = new vm.SyntheticModule(['loadForecasts'], function () {
  this.setExport('loadForecasts', async () => { if (forecastError) throw forecastError; return forecastResponse; });
}, { context });
const stockModule = new vm.SyntheticModule(['loadStocksData'], function () {
  this.setExport('loadStocksData', async () => { if (inventoryError) throw inventoryError; return inventoryResponse; });
}, { context });
const source = await readFile(new URL('../src/data/recommendationData.js', import.meta.url), 'utf8');
const model = new vm.SourceTextModule(source, { context });
await model.link(name => name === './forecastData' ? forecastModule : stockModule);
await model.evaluate();
const { calculateReplenishment, replenishmentReadiness, forecastDemand, forecastRange, loadRecommendationData } = model.namespace;
const run = { runId: 1, stale: false, trainingEnd: '2026-10-03', forecastStart: '2026-10-04', forecastEnd: '2026-10-10', values: Array.from({ length: 7 }, (_, index) => ({ date: `2026-10-${String(index + 4).padStart(2,'0')}`, quantityKg: 2.25 })) };
const stock = { complete: true, kg: 3.125, count: { id: 1 }, reason: 'Verified' };
const inputs = { leadDays: '1', reviewDays: '2', safetyKg: '1.5', minimumKg: '0', incrementKg: '2.5', incomingKg: '1', reservedKg: '0.5', capacityKg: '' };
let checks = 0;
function check(name, action) { action(); checks++; console.log(`PASS ${name}`); }
function blocked(name, changedRun, changedStock, changedInputs = inputs, pattern) {
  check(name, () => { const result = calculateReplenishment(changedRun,changedStock,'2026-10-03',changedInputs); assert.equal(result.ready,false); if (pattern) assert.match(result.reason,pattern); });
}
check('Fractional quantities, coverage and supplier rounding', () => {
  const result = calculateReplenishment(run,stock,'2026-10-03',inputs);
  assert.equal(result.ready,true); assert.equal(result.days,3); assert.equal(result.coverageStart,'2026-10-04'); assert.equal(result.coverageEnd,'2026-10-06'); assert.equal(result.demandKg,6.75); assert.equal(result.targetKg,8.25); assert.equal(result.positionKg,3.625); assert.equal(result.orderKg,5);
});
blocked('No physical count',run,null,inputs,/Stock count needed/);
blocked('Missing sales',run,{...stock,complete:false,kg:null},inputs,/incomplete/);
blocked('Negative stock',run,{...stock,kg:-1});
blocked('Absent forecast',null,stock);
blocked('Changed source sales', {...run,stale:true},stock);
blocked('Historical forecast', {...run,forecastStart:'2026-01-01',forecastEnd:'2026-01-07',trainingEnd:'2025-12-31'},stock,inputs,/Current forecast needed/);
blocked('Forecast starts too late', {...run,forecastStart:'2026-10-05'},stock);
blocked('Hindsight training date', {...run,trainingEnd:'2026-10-04'},stock);
blocked('Insufficient forecast horizon',run,stock,{...inputs,reviewDays:'7'},/does not cover/);
blocked('Missing forecast day', {...run,values:run.values.filter(value=>value.date !== '2026-10-05')},stock);
blocked('Duplicate forecast day', {...run,values:[...run.values,run.values[0]]},stock);
blocked('Negative forecast', {...run,values:[{...run.values[0],quantityKg:-1},...run.values.slice(1)]},stock);
blocked('Capacity is exceeded',run,stock,{...inputs,capacityKg:'9'},/capacity/);
blocked('Missing ordering input is not zero',run,stock,{...inputs,incomingKg:''});
blocked('Zero supplier increment',run,stock,{...inputs,incrementKg:'0'});
blocked('Fractional lead time',run,stock,{...inputs,leadDays:'1.5'});
blocked('Zero review period',run,stock,{...inputs,reviewDays:'0'});
blocked('Scientific notation rejected',run,stock,{...inputs,safetyKg:'1e3'});
check('Verified zero stock is valid',()=>assert.equal(calculateReplenishment(run,{...stock,kg:0},'2026-10-03',inputs).ready,true));
check('Enough stock produces zero order',()=>assert.equal(calculateReplenishment(run,{...stock,kg:100},'2026-10-03',inputs).orderKg,0));
check('Minimum target overrides low forecast demand',()=>assert.equal(calculateReplenishment(run,stock,'2026-10-03',{...inputs,minimumKg:'20'}).targetKg,20));
check('Lead time shortage warning',()=>assert.match(calculateReplenishment(run,{...stock,kg:0},'2026-10-03',inputs).warning,/before the new order arrives/));
check('Date-filtered demand uses saved daily values',()=>{const result=forecastDemand(run,{start:'2026-10-05',end:'2026-10-06'});assert.equal(result.kg,4.5);assert.equal(result.days,2);});
check('No matching dates means unavailable demand',()=>assert.equal(forecastDemand(run,{start:'2026-09-01',end:'2026-09-30'}).kg,null));
check('Default range follows actual forecast dates',()=>{const range=forecastRange({forecasts:{products:[{run}]}});assert.equal(range.start,'2026-10-04');assert.equal(range.end,'2026-10-10');});
check('Ready inputs do not require an arbitrary opening year',()=>assert.equal(replenishmentReadiness(run,stock,'2026-10-03'),''));
const loaded = await loadRecommendationData();
check('Both API results loaded',()=>{assert.equal(loaded.forecasts,forecastResponse);assert.equal(loaded.inventory,inventoryResponse);});
inventoryError = new Error('Inventory offline');
const partial = await loadRecommendationData();
check('Inventory failure preserves forecast demand',()=>{assert.equal(partial.forecasts,forecastResponse);assert.equal(partial.inventory,null);assert.equal(partial.errors[0],'Inventory offline');});
await assert.rejects(loadRecommendationData({aborted:true}),{name:'AbortError'});
console.log(`PASS ${checks + 1} checks including cancelled requests`);
