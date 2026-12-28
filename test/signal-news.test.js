// Co wysłać na telefon po przeliczeniu sygnału: nowy miesiąc, korekta, opóźnienie danych albo zmiana podglądu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSignals } from '../src/engine.js';
import { explainSignal } from '../src/explain.js';
import { resolveRules } from '../src/strategy.js';
import { delayMessage, signalMessage, signalNews } from '../src/notify.js';
import { makeDaily, testConfig } from './helpers.js';

const signals = ({ forMonth = '2027-01', asset = 'EXUS', preview = null, pending = null } = {}) => ({ official: { forMonth, decision: { asset } }, preview: preview && { decision: { asset: preview } }, pending });
const DEC = { official: { forMonth: '2026-12', asset: 'EXUS' }, previewNotified: { forMonth: '2026-12', asset: 'EXUS' } };
const JAN = { official: { forMonth: '2027-01', asset: 'EXUS' }, previewNotified: { forMonth: '2027-01', asset: 'EXUS' } };
const PENDING = { month: '2026-12', forMonth: '2027-01', lastSession: '2026-12-31', missing: ['EXUS'] };

test('nowy miesiąc to nowy sygnał, a powtórne uruchomienie nic nie wysyła', () => {
  assert.equal(signalNews({ state: { official: null }, signals: signals(), today: '2027-01-01' }), 'nowy');
  assert.equal(signalNews({ state: DEC, signals: signals(), today: '2027-01-01' }), 'nowy');
  assert.equal(signalNews({ state: JAN, signals: signals(), today: '2027-01-04' }), null);
});

test('inny rynek w tym samym miesiącu to korekta wysłanego sygnału', () => {
  assert.equal(signalNews({ state: JAN, signals: signals({ asset: 'US' }), today: '2027-01-04' }), 'korekta');
  // Korekta jest ważniejsza niż zmiana podglądu z tego samego dnia.
  assert.equal(signalNews({ state: JAN, signals: signals({ asset: 'US', preview: 'US' }), today: '2027-01-05' }), 'korekta');
});

test('brak kursów z ostatniej sesji: wiadomość dopiero drugiego dnia i tylko raz', () => {
  const waiting = signals({ forMonth: '2026-12', pending: PENDING });
  assert.equal(signalNews({ state: DEC, signals: waiting, today: '2027-01-01' }), null);
  assert.equal(signalNews({ state: DEC, signals: waiting, today: '2027-01-02' }), 'opoznienie');
  assert.equal(signalNews({ state: { ...DEC, pendingNotified: '2027-01' }, signals: waiting, today: '2027-01-03' }), null);
});

test('czekając na nowy sygnał, nie poprawiamy tego, który właśnie się skończył', () => {
  const waiting = signals({ forMonth: '2026-12', asset: 'US', pending: PENDING });
  assert.equal(signalNews({ state: DEC, signals: waiting, today: '2027-01-01' }), null);
  assert.equal(signalNews({ state: DEC, signals: waiting, today: '2027-01-02' }), 'opoznienie');
});

test('dane cofnięte o miesiąc nie wysyłają starego sygnału jeszcze raz', () => {
  assert.equal(signalNews({ state: JAN, signals: signals({ forMonth: '2026-12', asset: 'US', pending: PENDING }), today: '2027-01-01' }), null);
});

test('zmiana podglądu w trakcie miesiąca, jeśli jest włączona', () => {
  assert.equal(signalNews({ state: JAN, signals: signals({ preview: 'US' }), today: '2027-01-12' }), 'podglad');
  assert.equal(signalNews({ state: JAN, signals: signals({ preview: 'US' }), today: '2027-01-12', previewFlip: false }), null);
  assert.equal(signalNews({ state: JAN, signals: signals({ preview: 'EXUS' }), today: '2027-01-12' }), null);
});

const config = { ...testConfig, assets: Object.fromEntries(Object.entries(testConfig.assets).map(([k, a]) => [k, { ...a, name: `Rynek ${k}`, index: k, xtb: { ...a.xtb, name: k, isin: 'X', exchange: 'Xetra', currency: 'EUR' } }])) };

test('korekta mówi, co było w poprzedniej wiadomości i co zrobić po zakupie', () => {
  const rules = resolveRules(config);
  const series = { US: makeDaily('2023-01-02', '2026-10-30', 0.012), EXUS: makeDaily('2023-01-02', '2026-10-30', 0.004), BONDS: makeDaily('2023-01-02', '2026-10-30', 0.002), TBILLS: makeDaily('2023-01-02', '2026-10-30', 0.003) };
  const s = computeSignals({ series, rules, now: new Date('2026-11-02T06:00:00Z') });
  const msg = signalMessage({ signals: s, explanation: explainSignal({ signals: s, config }), config, corrected: 'EXUS' });
  assert.match(msg.title, /poprawiony sygnał/);
  assert.match(msg.html, /poprawiony sygnał na listopad 2026/);
  assert.match(msg.html, /Poprzednia wiadomość wskazywała EXUS\.X/);
  assert.match(msg.html, /właściwy jest US\.X/);
  assert.match(msg.html, /Jeśli EXUS\.X jest już kupiony, zamień go na US\.X/);
  assert.equal(msg.priority, 5);
});

test('wiadomość o opóźnieniu podaje brakującą sesję i rynki', () => {
  const msg = delayMessage({ pending: PENDING, config });
  assert.match(msg.html, /Sygnał na styczeń 2027 się opóźnia/);
  assert.match(msg.html, /31 grudnia 2026/);
  assert.match(msg.html, /Rynek EXUS/);
  assert.match(msg.html, /nie zmieniaj ETF-u/i);
});
