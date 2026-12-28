// Przełom miesiąca od początku do końca (podstawiony fetch): brak ostatniej sesji, nowy sygnał, poprawione dane i weekend.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/run.js';
import { readState } from '../src/state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOLIDAYS = new Set(['2026-12-25', '2027-01-01', '2027-01-18']);
const DAYS = [];
for (let d = Date.parse('2021-01-04'); d <= Date.parse('2027-02-03'); d += 86400000) {
  const iso = new Date(d).toISOString().slice(0, 10);
  if (new Date(d).getUTCDay() % 6 && !HOLIDAYS.has(iso)) DAYS.push(iso);
}
// Równy wzrost; lastDay – dodatkowa zmiana w ostatniej sesji 2026 r.
const grow = (yearly, lastDay = 0) => {
  let value = 100;
  return DAYS.map((date) => ({ date, value: (value *= (1 + yearly) ** (1 / 260) * (date === '2026-12-31' ? 1 + lastDay : 1)) }));
};
// Świat bez USA prowadzi, ale 31 grudnia spada o 3% i prowadzenie przejmują USA.
const DROP = { spy: grow(0.12), acwx: grow(0.14, -0.03), efa: grow(0.13), iemg: grow(0.1), agg: grow(0.02), bil: grow(0.04) };
const FIXED = { ...DROP, acwx: grow(0.14) }; // dostawca poprawił kurs: spadku nie było

let tmp;
let sent;
const realFetch = globalThis.fetch;
const env = { TIINGO_API_KEY: 'test', TELEGRAM_BOT_TOKEN: 'bot', TELEGRAM_CHAT_ID: '1', GITHUB_REPOSITORY: 'ktos/gem' };

async function runAt(iso, { series = DROP, until = null } = {}) {
  const now = new Date(iso);
  sent = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.tiingo.com') {
      const cutoff = until ?? iso.slice(0, 10);
      return Response.json((series[u.pathname.split('/')[3]] ?? []).filter((p) => p.date < cutoff).map((p) => ({ date: `${p.date}T00:00:00.000Z`, adjClose: p.value })));
    }
    if (u.hostname === 'fred.stlouisfed.org') return new Response(`observation_date,${u.searchParams.get('id')}\n${DAYS.slice(0, 1500).map((d) => `${d},1.5`).join('\n')}\n`);
    if (u.hostname === 'api.nbp.pl') return Response.json({ rates: [{ effectiveDate: '2025-11-03', mid: 3.7 }, { effectiveDate: '2026-12-02', mid: 3.9 }] });
    if (u.hostname === 'api.telegram.org') {
      sent.push(JSON.parse(opts.body).text);
      return Response.json({ ok: true });
    }
    return new Response('<rss><channel></channel></rss>');
  };
  const log = console.log;
  console.log = () => {};
  try {
    const result = await run({ root: tmp, env, now });
    return { ...result, state: await readState(tmp), signalMsgs: sent.filter((m) => /sygnał/i.test(m) && !m.startsWith('🗓️')) };
  } finally {
    console.log = log;
  }
}
const pageData = async () => JSON.parse(/<script id="gem-data" type="application\/json">(.*?)<\/script>/s.exec(await readFile(path.join(tmp, 'docs', 'index.html'), 'utf8'))[1]);

before(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'gem-'));
  await mkdir(path.join(tmp, 'config'));
  for (const f of ['config/gem.config.js', 'config/podatki.js', 'package.json']) await copyFile(path.join(ROOT, f), path.join(tmp, f));
});
after(async () => {
  globalThis.fetch = realFetch;
  await rm(tmp, { recursive: true, force: true });
});

test('przełom miesiąca: sygnał czeka na ostatnią sesję, potem przychodzi raz, a po poprawieniu danych jest korekta', async () => {
  const dec = await runAt('2026-12-02T07:15:00Z');
  assert.equal(dec.state.official.asset, 'EXUS');
  assert.equal(dec.signalMsgs.length, 1);
  assert.equal((await pageData()).pending, null);

  // 1 stycznia dostawca nie ma jeszcze sesji z 31 grudnia: zostaje sygnał grudniowy, bez wiadomości.
  const waiting = await runAt('2027-01-01T07:15:00Z', { until: '2026-12-31' });
  assert.equal(waiting.signals.official.forMonth, '2026-12');
  assert.deepEqual(waiting.signalMsgs, []);
  assert.equal(waiting.state.official.forMonth, '2026-12');
  const page = await pageData();
  assert.equal(page.nextDecision, '2026-12-31');
  assert.equal(page.pending.missing.length, 4);
  assert.equal(page.updateUrl, 'https://github.com/ktos/gem/actions/workflows/gem.yml');

  // Drugi dzień bez kursów: jedna wiadomość o opóźnieniu.
  const late = await runAt('2027-01-02T08:23:00Z', { until: '2026-12-31' });
  assert.equal(late.signalMsgs.length, 1);
  assert.match(late.signalMsgs[0], /Sygnał na styczeń 2027 się opóźnia/);
  assert.deepEqual((await runAt('2027-01-03T08:23:00Z', { until: '2026-12-31' })).signalMsgs, []);

  // Pełne dane: prawdziwy sygnał, czyli zmiana.
  const jan = await runAt('2027-01-04T07:15:00Z');
  assert.equal(jan.state.official.asset, 'US');
  assert.equal(jan.signalMsgs.length, 1);
  assert.match(jan.signalMsgs[0], /sygnał na styczeń 2027/);
  assert.match(jan.signalMsgs[0], /ZMIANA/);

  // Dostawca poprawia kurs z 31 grudnia i na ten sam miesiąc wychodzi inny rynek: korekta, tylko raz.
  const fixed = await runAt('2027-01-05T07:15:00Z', { series: FIXED });
  assert.equal(fixed.state.official.asset, 'EXUS');
  assert.equal(fixed.signalMsgs.length, 1);
  assert.match(fixed.signalMsgs[0], /poprawiony sygnał na styczeń 2027/);
  assert.deepEqual((await runAt('2027-01-06T07:15:00Z', { series: FIXED })).signalMsgs, []);

  // Styczeń kończy się w piątek: sygnał na luty jest już w sobotę.
  const sat = await runAt('2027-01-30T08:23:00Z', { series: FIXED });
  assert.equal(sat.state.official.forMonth, '2027-02');
  assert.equal(sat.signalMsgs.length, 1);
  assert.match(sat.signalMsgs[0], /sygnał na luty 2027/);
});
