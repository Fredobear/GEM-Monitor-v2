import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { parseFeed, classify, decodeEntities } from '../src/news.js';
import { readZip } from '../src/lib/zip.js';
import { parseFrenchMonthly } from '../src/providers/french.js';
import { parseFredCsv } from '../src/providers/fred.js';
import { bondPrice, parBondReturns, emShare, runResearch, SCENARIOS } from '../src/research.js';
import { runStrategy, runBuyAndHold, metrics, buildIndex } from '../src/backtest.js';
import { explainSignal } from '../src/explain.js';
import { fitHtml, signalMessage, stripTags } from '../src/notify.js';
import { riskSummary } from '../src/macro.js';
import { computeSignals } from '../src/engine.js';
import { resolveRules } from '../src/strategy.js';
import { addMonths } from '../src/lib/dates.js';
import { addExchangeQuotes, convertFromUsd } from '../src/prices.js';
import { loadCatalog } from '../src/instruments.js';
import { makeDaily, testConfig } from './helpers.js';

test('parser RSS i Atom, encje i CDATA', () => {
  const rss = `<rss><channel><item><title><![CDATA[Fed &amp; markets: rate cut]]></title><link>https://x.test/a?b=1&amp;c=2</link><pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Stocks rally&lt;/p&gt;</description></item></channel></rss>`;
  const [item] = parseFeed(rss, 'Test');
  assert.equal(item.title, 'Fed & markets: rate cut');
  assert.equal(item.link, 'https://x.test/a?b=1&c=2');
  assert.equal(item.date, '2026-11-02T10:00:00.000Z');
  assert.equal(item.summary, 'Stocks rally');
  const atom = `<feed><entry><title>Wojna handlowa: nowe cła</title><link href="https://y.test/1"/><updated>2026-11-01T08:00:00Z</updated></entry></feed>`;
  const [e] = parseFeed(atom, 'Atom');
  assert.equal(e.link, 'https://y.test/1');
  assert.equal(decodeEntities('&#322;&#x105;'), 'łą');
});

test('klasyfikacja wiadomości: całe słowa vs rdzenie, filtr istotności rynkowej', () => {
  const tariff = classify({ title: 'US imposes new tariffs on Chinese goods, markets slide', summary: '' });
  assert.ok(tariff.themes.includes('Sankcje i cła'));
  assert.ok(tariff.regions.includes('USA') && tariff.regions.includes('Azja'));
  assert.ok(tariff.relevant);
  // „warning” nie może zostać uznane za „war”
  assert.deepEqual(classify({ title: 'Weather warning issued for the weekend', summary: '' }).themes, []);
  // konflikt bez kontekstu rynkowego jest odfiltrowany
  assert.equal(classify({ title: 'Five arrested after farmer attack', summary: '' }).relevant, false);
  assert.ok(classify({ title: 'Wojna na Bliskim Wschodzie podbija ceny ropy', summary: '' }).relevant);
  assert.ok(classify({ title: 'RPP obniżyła stopy procentowe', summary: '' }).themes.includes('Banki centralne i stopy'));
});

test('czytnik ZIP (deflate)', () => {
  const content = Buffer.from('hello,świat\n'.repeat(50));
  const compressed = deflateRawSync(content);
  const name = Buffer.from('a.csv');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + name.length + compressed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + name.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  const zip = Buffer.concat([local, name, compressed, central, name, eocd]);
  const [entry] = readZip(zip);
  assert.equal(entry.name, 'a.csv');
  assert.equal(entry.data.toString(), content.toString());
});

test('parser plików Kennetha Frencha i FRED', () => {
  const csv = `This file was created...\n\n,Mkt-RF,SMB,HML,RF\n202608,   1.50,  0.1, 0.2,   0.30\n202609,  -99.99, 0.1, 0.2, 0.31\n202610,  -1.00, 0.1, 0.2, 0.30\n\n Annual Factors\n,Mkt-RF\n2025, 10\n`;
  const pad = Array.from({ length: 12 }, (_, i) => `2025${String(i + 1).padStart(2, '0')}, 1.0, 0, 0, 0.3`).join('\n');
  const m = parseFrenchMonthly(csv.replace(',Mkt-RF,SMB,HML,RF\n', `,Mkt-RF,SMB,HML,RF\n${pad}\n`));
  assert.ok(Math.abs(m.get('2026-08').market - 0.018) < 1e-12);
  assert.equal(m.has('2026-09'), false); // brak danych (-99.99) jest pomijany
  assert.ok(Math.abs(m.get('2026-10').rf - 0.003) < 1e-12);
  assert.deepEqual(parseFredCsv('observation_date,X\n2026-01-01,1.5\n2026-01-02,\n2026-01-03,.\n2026-01-04,-0.2\n'), [
    { date: '2026-01-01', value: 1.5 },
    { date: '2026-01-04', value: -0.2 },
  ]);
});

test('wycena obligacji: obligacja po nominale, wzrost rentowności = strata', () => {
  assert.ok(Math.abs(bondPrice(0.04, 0.04, 5) - 100) < 1e-9);
  const ends = new Map([
    ['2026-01', { value: 4 }],
    ['2026-02', { value: 5 }],
  ]);
  const r = parBondReturns(ends, 10).get('2026-02');
  // duracja ok. 8 lat → spadek o ok. 7–8% przy +1 pp
  assert.ok(r < -0.06 && r > -0.09, `r=${r}`);
  assert.ok(emShare('2026-01') > 0.25 && emShare('1990-01') === 0.05);
});

test('backtest bez zaglądania w przyszłość i poprawne metryki', () => {
  const months = Array.from({ length: 36 }, (_, i) => addMonths('2020-01', i));
  // USA rośnie 1%/mies. do końca 2021, potem gwałtowny spadek; bony 0,2%/mies.
  const us = new Map(months.map((m) => [m, m < '2022-01' ? 0.01 : -0.08]));
  const exus = new Map(months.map((m) => [m, 0.0]));
  const bonds = new Map(months.map((m) => [m, 0.005]));
  const bills = new Map(months.map((m) => [m, 0.002]));
  const rules = resolveRules(testConfig);
  const res = runStrategy({ monthly: { US: us, EXUS: exus, BONDS: bonds, TBILLS: bills }, rules, from: '2021-01', to: '2022-12' });
  const jan22 = res.path.find((p) => p.month === '2022-01');
  // Decyzja na styczeń 2022 zapadła na danych do grudnia 2021 → nadal USA i strata −8% w styczniu.
  assert.equal(jan22.asset, 'US');
  const later = res.path.find((p) => p.month === '2022-12');
  assert.equal(later.asset, 'BONDS');

  const flat = runBuyAndHold({ weights: { BONDS: 1 }, monthly: { BONDS: new Map(months.map((m) => [m, 0.01])) }, from: '2020-01', to: '2022-12' });
  const m = metrics(flat, new Map());
  assert.ok(Math.abs(m.cagr - (1.01 ** 12 - 1)) < 1e-9);
  assert.equal(m.maxDrawdown, 0);
  assert.equal(buildIndex(new Map([['2020-01', 0.1]])).get('2020-01').value, 1.1);
});

test('koszt zmiany pozycji i podatek obniżają wynik', () => {
  const months = Array.from({ length: 48 }, (_, i) => addMonths('2019-01', i));
  const zig = new Map(months.map((m, i) => [m, Math.floor(i / 6) % 2 ? 0.03 : -0.01]));
  const zag = new Map(months.map((m, i) => [m, Math.floor(i / 6) % 2 ? -0.01 : 0.03]));
  const flat = new Map(months.map((m) => [m, 0.001]));
  const rules = resolveRules(testConfig);
  const monthly = { US: zig, EXUS: zag, BONDS: flat, TBILLS: flat };
  const gross = runStrategy({ monthly, rules, from: '2020-02', to: '2022-12' });
  const net = runStrategy({ monthly, rules, from: '2020-02', to: '2022-12', switchCost: () => 0.01, taxRate: 0.19 });
  assert.ok(gross.switches > 0);
  assert.ok(net.liquidationValue < gross.path[gross.path.length - 1].value);
  assert.ok(net.taxPaid >= 0);
});

test('scenariusz IKE z funduszem na USA w złotówkach: przewalutowanie tylko po stronie pozostałych rynków', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ≠ ${b}`);
  near(SCENARIOS.ike.switchCost('US', 'EXUS'), 0.01);
  near(SCENARIOS.ike_pln.switchCost('US', 'EXUS'), 0.008); // połowa spreadu na GPW + przewalutowanie zakupu
  near(SCENARIOS.ike_pln.switchCost('BONDS', 'US'), 0.008);
  near(SCENARIOS.ike_pln.switchCost('EXUS', 'BONDS'), 0.01);
  // Statystyka zmian: jaka część zmian ma po jednej stronie akcje USA (do kalkulatora kosztów).
  const months = Array.from({ length: 120 }, (_, i) => addMonths('2010-01', i));
  const series = (f) => new Map(months.map((m, i) => [m, f(i)]));
  const monthly = { US: series((i) => (i % 24 < 12 ? 0.03 : -0.02)), EXUS: series((i) => (i % 24 < 12 ? 0.0 : 0.02)), DEVX: series(() => 0.001), EM: series(() => 0.001), BONDS: series(() => 0.002), TBILLS: series(() => 0.001) };
  const res = runResearch({ monthly, first: months[0], last: months.at(-1) });
  const log = res.signalLog.map((s) => s.asset);
  const changes = log.slice(1).map((b, i) => [log[i], b]).filter(([a, b]) => a !== b);
  assert.ok(changes.length > 0);
  near(res.switchStats.usShare, changes.filter(([a, b]) => a === 'US' || b === 'US').length / changes.length);
  assert.ok(res.scenarios.ike_pln.rows.gem.cagr >= res.scenarios.ike.rows.gem.cagr);
  // OKI w XTB: te same koszty zmian co na IKE, a do tego podatek od wartości.
  near(SCENARIOS.oki_pln.switchCost('US', 'EXUS'), SCENARIOS.ike_pln.switchCost('US', 'EXUS'));
  assert.ok(res.scenarios.oki_pln.rows.gem.cagr < res.scenarios.ike_pln.rows.gem.cagr);
});

test('uzasadnienie: fundusze zamienne, godziny giełdy i osobna podpowiedź dla konta zwykłego', () => {
  const config = {
    ...testConfig,
    accountCurrencies: { IKE: ['PLN'], ZWYKLE: ['PLN', 'USD', 'EUR'] },
    assets: {
      ...testConfig.assets,
      US: {
        name: 'Akcje USA',
        index: 'S&P 500',
        proxy: 'SPY',
        xtb: { ticker: 'LYPS.PL', name: 'Amundi S&P 500', isin: 'LU0496786574', exchange: 'GPW (Warszawa)', hours: '9:05–16:50', currency: 'PLN', note: 'Notatka o funduszu.' },
        listings: [{ ticker: 'LYPS.PL', currency: 'PLN', exchange: 'GPW', accounts: ['IKE', 'IKZE', 'OKI'] }, { ticker: 'CSPX.UK', currency: 'USD', exchange: 'LSE' }, { ticker: 'SXR8.DE', currency: 'EUR', exchange: 'Xetra' }],
      },
      EXUS: {
        name: 'Akcje poza USA',
        index: 'MSCI ACWI ex USA',
        proxy: 'ACWX',
        xtb: { ticker: 'VXUS.NL', name: 'Vanguard ex-US', isin: 'IE0009A5ADV9', exchange: 'Euronext Amsterdam', currency: 'EUR' },
        listings: [{ ticker: 'VXUS.NL', currency: 'EUR', exchange: 'Amsterdam' }],
        equivalents: ['EXUS.DE', 'XMWX.UK'],
      },
    },
  };
  const rules = resolveRules(config);
  const now = new Date('2026-11-02T06:00:00Z');
  const flat = { BONDS: makeDaily('2023-01-02', '2026-10-30', 0.002), TBILLS: makeDaily('2023-01-02', '2026-10-30', 0.003) };
  // Zmiana z akcji poza USA na akcje USA na koniec października.
  const toUs = computeSignals({ series: { ...flat, US: makeDaily('2023-01-02', '2026-10-30', (m) => (m === '2026-10' ? 0.2 : 0.01)), EXUS: makeDaily('2023-01-02', '2026-10-30', 0.012) }, rules, now });
  const us = explainSignal({ signals: toUs, config });
  assert.equal(us.action.type, 'zmiana');
  assert.equal(us.action.text, 'ZMIANA: sprzedaj VXUS.NL lub EXUS.DE (co masz), kup LYPS.PL');
  assert.match(us.execution[0], /GPW \(Warszawa\), 9:05–16:50/);
  assert.ok(us.execution.includes('Notatka o funduszu.'));
  assert.equal(us.target.ordinary, 'CSPX.UK (USD) albo SXR8.DE (EUR)');
  assert.ok(us.execution.some((e) => e.startsWith('Konto zwykłe: kup CSPX.UK (USD) albo SXR8.DE (EUR)')));
  assert.equal(us.currency.find((r) => r.key === 'IKE').ticker, 'LYPS.PL');
  assert.ok(us.currency.filter((r) => r.key.startsWith('ZWYKLE')).every((r) => r.ticker !== 'LYPS.PL'));
  // Brak zmiany w rynku poza USA: posiadany EXUS.DE też spełnia sygnał.
  const stay = computeSignals({ series: { ...flat, US: makeDaily('2023-01-02', '2026-10-30', 0.004), EXUS: makeDaily('2023-01-02', '2026-10-30', 0.012) }, rules, now });
  const ex = explainSignal({ signals: stay, config });
  assert.equal(ex.action.text, 'BEZ ZMIAN: trzymaj VXUS.NL lub EXUS.DE (co masz)');
  assert.equal(ex.target.ordinary, undefined);
  assert.match(ex.execution[0], /ok\. 9:00–17:30/);
  assert.ok(ex.execution.some((e) => /przy zakupie i 0,5% przy sprzedaży/.test(e)));
});

test('ceny do wyceny: fundusz w złotówkach z indeksu w USD i prawdziwe kursy z GPW', () => {
  const fxPairs = { USD: [['2026-12-01', 4], ['2026-12-02', 4.1]], EUR: [['2026-12-01', 4.4], ['2026-12-02', 4.4]] };
  const proxy = [{ date: '2026-12-01', value: 100 }, { date: '2026-12-02', value: 101 }];
  assert.deepEqual(convertFromUsd(proxy, 'PLN', fxPairs), [['2026-12-01', 400], ['2026-12-02', 414.1]]);
  assert.deepEqual(convertFromUsd(proxy, 'USD', fxPairs), [['2026-12-01', 100], ['2026-12-02', 101]]);
  const prices = { instruments: { 'LYPS.PL': { currency: 'PLN', series: [], quotes: [['2026-12-01', 310]] }, 'CSPX.UK': { currency: 'USD', series: [], quotes: [] } } };
  addExchangeQuotes(prices, { quotes: { 'LYPS.PL': [['2026-12-01', 310], ['2026-12-02', 312.2]], 'CSPX.UK': [['2026-12-02', 1]] }, src: { 'LYPS.PL': 'gpw', 'CSPX.UK': 'proxy' } });
  assert.deepEqual(prices.instruments['LYPS.PL'].quotes, [['2026-12-01', 310], ['2026-12-02', 312.2]]);
  assert.deepEqual(prices.instruments['CSPX.UK'].quotes, []);
  assert.doesNotThrow(() => addExchangeQuotes(null, null));
});

test('konfiguracja: każdy fundusz strategii ma wycenę, a wybrane notowania zgadzają się z tabelą XTB', async () => {
  const { default: config } = await import('../config/gem.config.js');
  const { items } = await loadCatalog(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), config);
  const bySymbol = new Map(items.map((r) => [r[0], r]));
  for (const [key, a] of Object.entries(config.assets)) {
    const tickers = [a.xtb.ticker, ...a.listings.map((l) => l.ticker), ...(a.equivalents ?? [])];
    assert.ok(a.short && a.name && a.xtb.isin, key);
    assert.equal(a.listings[0].ticker, a.xtb.ticker, `${key}: główny fundusz jest pierwszym notowaniem`);
    for (const t of tickers) assert.ok(bySymbol.has(t), `${key}: ${t} nie ma w katalogu`);
    for (const l of a.listings) assert.equal(bySymbol.get(l.ticker)[3], l.currency, `${l.ticker}: waluta`);
    assert.equal(bySymbol.get(a.xtb.ticker)[2], a.xtb.isin, `${a.xtb.ticker}: ISIN`);
    assert.ok(config.portfolio.instruments[a.xtb.ticker], `${a.xtb.ticker}: brak wyceny`);
  }
  for (const [t, i] of Object.entries(config.portfolio.instruments)) {
    assert.equal(bySymbol.get(t)[2], i.isin, t);
    assert.equal(bySymbol.get(t)[3], i.currency, t);
    assert.ok(config.assets[i.proxy], t);
  }
});

test('uzasadnienie i treść powiadomienia zawierają ticker XTB i liczby', () => {
  const config = {
    ...testConfig,
    assets: {
      ...testConfig.assets,
      US: { name: 'Akcje USA', index: 'S&P 500', proxy: 'SPY', xtb: { ticker: 'CSPX.UK', name: 'iShares Core S&P 500', isin: 'IE00B5BMR087', exchange: 'LSE', currency: 'USD' } },
    },
  };
  const rules = resolveRules(config);
  const series = {
    US: makeDaily('2023-01-02', '2026-10-30', 0.012),
    EXUS: makeDaily('2023-01-02', '2026-10-30', 0.004),
    BONDS: makeDaily('2023-01-02', '2026-10-30', 0.002),
    TBILLS: makeDaily('2023-01-02', '2026-10-30', 0.003),
  };
  const signals = computeSignals({ series, rules, now: new Date('2026-11-02T06:00:00Z') });
  const explanation = explainSignal({ signals, config });
  assert.equal(explanation.target.ticker, 'CSPX.UK');
  assert.equal(explanation.action.type, 'trzymaj');
  assert.match(explanation.reasons[0], /S&P 500 zarobił \+15,4%/);
  const msg = signalMessage({ signals, explanation, macro: null, ai: null, config, dashboardUrl: 'https://example.test/' });
  assert.match(msg.html, /sygnał na listopad 2026/);
  assert.match(msg.html, /S&amp;P 500/);
  assert.match(msg.html, /To nie jest porada inwestycyjna/);
});

test('za długa wiadomość na Telegram jest skracana całymi akapitami, a link na końcu zostaje', () => {
  const link = '🔗 https://example.test/';
  const short = ['<b>Nagłówek</b>', 'Treść', link].join('\n\n');
  assert.equal(fitHtml(short), short);
  const parts = ['<b>Nagłówek</b>', ...Array.from({ length: 80 }, (_, i) => `• <i>punkt ${i}</i> S&amp;P 500 ${'x'.repeat(60)}`), link];
  const cut = fitHtml(parts.join('\n\n'), 1000);
  assert.ok(cut.length <= 1000);
  assert.ok(cut.startsWith('<b>Nagłówek</b>') && cut.endsWith(`…\n\n${link}`));
  assert.equal((cut.match(/<i>/g) ?? []).length, (cut.match(/<\/i>/g) ?? []).length); // znaczniki domknięte
  // Jeden ogromny akapit: zwykły tekst bez znaczników, ze znakami specjalnymi zapisanymi bezpiecznie.
  const one = fitHtml(`<b>${'a &lt; b '.repeat(200)}</b>`, 1000);
  assert.doesNotMatch(one, /<b>/);
  assert.match(stripTags(one), /^a < b /);
});

test('podsumowanie wskaźników ryzyka: poprawna odmiana', () => {
  assert.equal(riskSummary(0), 'Wskaźniki ryzyka w normie.');
  assert.match(riskSummary(1), /^Jeden wskaźnik ryzyka podwyższony/);
  assert.match(riskSummary(3), /^3 wskaźniki ryzyka podwyższone /);
  assert.match(riskSummary(5), /^5 wskaźników ryzyka podwyższonych /);
});
