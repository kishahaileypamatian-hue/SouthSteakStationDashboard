import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { demandChartData } from '../src/data/demandChartData.js';

const dates = ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02'];
const rows = dates.map(date => ({ date, actual: null, forecast: null }));
const ribeye = { id: 'ribeye', label: 'Ribeye Steak', color: '#f62e36', values: [
  { date: dates[0], actual: 0, forecast: null },
  { date: dates[1], actual: 3, forecast: null },
  { date: dates[2], actual: null, forecast: 4 },
] };
const wagyu = { id: 'wagyu', label: 'Wagyu Cubes', values: [
  { date: dates[0], actual: 2, forecast: null },
  { date: dates[2], actual: null, forecast: 0 },
] };
let checks = 0;
function check(actual, expected) { assert.deepEqual(actual, expected); checks++; }
const both = demandChartData(rows, [ribeye, wagyu]);
check(both.length, 4);
check(both.map(item => item.label), ['Ribeye Steak · Actual', 'Ribeye Steak · Forecast', 'Wagyu Cubes · Actual', 'Wagyu Cubes · Forecast']);
check(both[0].data, [0, 3, null, null]);
check(both[1].data, [null, null, 4, null]);
check(both[2].data, [2, null, null, null]);
check(both[3].data, [null, null, 0, null]);
check(both.map(item => item.spanGaps), [false, false, false, false]);
check(both.map(item => item.borderDash), [[], [7,5], [], [7,5]]);
check(both[0].borderColor === both[1].borderColor && both[2].borderColor === both[3].borderColor && both[0].borderColor !== both[2].borderColor, true);
check(demandChartData(rows, [wagyu]).length, 2);
check(demandChartData(rows, [{ ...wagyu, values: [] }])[1].data, [null,null,null,null]);
check(demandChartData([{ date: dates[0], actual: 0, forecast: 0 }]).map(item => item.data), [[0],[0]]);

let calls = [];
let status = 200;
let payload = { user: { id: 2, name: 'Updated' }, message: 'Saved' };
let invalidJson = false;
let failNetwork = false;
let csrfCalls = 0;
let expired = 0;
const context = vm.createContext({
  fetch: async (url, options) => {
    if (failNetwork) throw new Error('offline');
    calls.push({ url, ...options });
    return { status, ok: status >= 200 && status < 300, json: async () => {
      if (invalidJson) throw new Error('html');
      return payload;
    } };
  },
  window: { dispatchEvent: () => { expired++; } }, Event: class { constructor(type) { this.type = type; } },
});
const auth = new vm.SyntheticModule(['getCsrfToken'], function () {
  this.setExport('getCsrfToken', async () => { csrfCalls++; return 'csrf-test'; });
}, { context });
const source = await fs.readFile(new URL('../src/data/profileData.js', import.meta.url), 'utf8');
const client = new vm.SourceTextModule(source, { context });
await client.link(() => auth);
await client.evaluate();
const request = client.namespace.profileRequest;
await request();
check(calls[0].url, '/api/profile.php');
check(calls[0].method, 'GET');
check(calls[0].credentials, 'same-origin');
check(csrfCalls, 0);
await request({ action: 'name', name: 'New name' });
check(calls[1].method, 'POST');
check(calls[1].headers['X-CSRF-Token'], 'csrf-test');
check(JSON.parse(calls[1].body), { action: 'name', name: 'New name' });
await request({ action: 'password', currentPassword: 'old-pass', password: 'new-pass', confirmPassword: 'new-pass' });
check(JSON.parse(calls[2].body).currentPassword, 'old-pass');
check(csrfCalls, 2);
status = 422; payload = { message: 'Current password is incorrect.' };
await assert.rejects(request({ action: 'password' }), /Current password is incorrect/); checks++;
status = 401; payload = { message: 'Session ended' };
await assert.rejects(request(), /Session ended/); checks++;
check(expired, 1);
status = 200; invalidJson = true;
await assert.rejects(request(), /invalid response/); checks++;
invalidJson = false; failNetwork = true;
await assert.rejects(request(), /Cannot reach/); checks++;
console.log(`${checks} dashboard/profile checks passed.`);
