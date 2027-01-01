// „Zgraj z XTB” na zwykłym koncie inwestycyjnym: wartość, zysk i wolna gotówka przepisane z aplikacji XTB wyrównują
// ceny, liczbę jednostek i koszt zapisane w dzienniku. Wszystko liczy się w przeglądarce, nic nie jest wysyłane.
import { isBondLot, isCryptoLot, isGoldLot } from './assets.js';
import { MISTAKE } from './core.js';
import { exchangeNow, fullSession, monthEndLevel, symbolMarket } from './exchanges.js';
import { adjustBalance, balances, brokerBasisPrice, crossRate, daysBetween, hasMarketPrice, investSummary, localToday, lotActive, lotCost, lotCurrency, lotPrice, rateOn, round2, withBrokerPrices } from './finance-core.js';
import { FUND_PREFIX, instAt } from './instruments.js';

const BROKER_KEEP = 100; // tyle cen jednego instrumentu zostaje w historii
const FRESH_READING = 3600e3; // odczyt sprzed ponad godziny to już inny kurs niż ten, który widać w XTB
const PLAN_LEFT = 0.015; // tyle najwyżej z wpłat do planu XTB zostawia w gotówce
const EXCHANGE_COST = 0.015; // przewalutowanie w XTB: prowizja i inny kurs niż z tabeli NBP
const BUY_PRICE = 0.03; // dokupione jednostki: tyle może się różnić cena wyliczona tak, jakby kupiono je dziś

/** Aktywa, które na koncie są w XTB: Map symbol → otwarte pozycje. Bez wyceny ręcznej, funduszy z PPE, złota, krypto i obligacji. */
export function brokerAssets(account, today) {
  const out = new Map();
  for (const l of account?.lots ?? []) {
    if (!l.asset || l.asset === 'manual' || l.asset.startsWith(FUND_PREFIX) || isGoldLot(l) || isCryptoLot(l) || isBondLot(l) || !lotActive(l, today)) continue;
    out.set(l.asset, [...(out.get(l.asset) ?? []), l]);
  }
  return out;
}

const lasting = (e) => Boolean(e.close || e.ref);

/**
 * Cena widoczna w XTB w chwili now jako wpis do historii cen (opis pól: finance-core.js). Kurs z giełdy liczy się do
 * następnego kursu, a przy ETF-ie wycenianym według indeksu – od ceny z zamknięcia zwykłej sesji liczą się też kolejne
 * dni. W czasie sesji, po skróconej i w święto w USA indeks jest z innej chwili niż kurs w XTB, więc różnica między nimi
 * zostałaby w cenie na następne dni. Taka cena liczy się tylko do następnego odczytu, o ile jednostki (lots – otwarte
 * pozycje) mają już cenę rynkową z XTB albo z zakupu.
 */
export function brokerPrice(market, asset, price, now, lots = []) {
  const a = market?.assets?.[asset];
  const place = symbolMarket(asset);
  const today = localToday(new Date(now));
  const { day, open } = exchangeNow(place, now);
  if (a?.quotes?.length) return { at: now, day: today, price };
  if (a?.est) return { at: now, day, price, ...(open ? {} : { close: true }) };
  if (!a?.series?.length) return { at: now, day: today, price, close: true };

  const brief = open || !fullSession(place, day);
  const exact = brief && market.xtb?.[asset]?.some((e) => lasting(e) && !e.rough) ? brokerBasisPrice(market, asset, day) : null;
  if (brief) {
    const own = { ...market, xtb: null };
    const known = exact ?? (lots.length && lots.every((l) => l.mark) ? sumBy(lots, (l) => l.qty * lotPrice(own, l, today)) / lotsUnits(lots) : 0);
    if (Math.abs(price / known - 1) <= MISTAKE) return { at: now, day, price };
  }
  // Punkt z ostatnich dni może się jeszcze trochę zmienić, dlatego co najmniej sprzed trzech dni.
  const from = a.series.findLast(([d]) => daysBetween(d, day) >= 3 && monthEndLevel(place, d)) ?? a.series[0];
  const entry = { at: now, day, price, ref: [from[0], (price * from[1]) / (instAt(a.series, day) ?? a.series[0])[1]] };
  if (!open) entry.close = true;
  // Gdy giełda w USA już działa, świeży odczyt obejmuje dzisiejsze zmiany.
  const read = open && a.live?.date === day && a.live.usa && now - Date.parse(a.live.at) <= FRESH_READING;
  if (brief && !exact && !read) entry.rough = true;
  return entry;
}

/** Zapisuje cenę na koncie (zmienia account). Każda następna usuwa przybliżone, a cena „do następnego odczytu” jest jedna. */
export function keepBrokerPrice(account, asset, entry) {
  const prices = ((account.xtb ??= {}).prices ??= {});
  const old = (prices[asset] ?? []).filter((e) => lasting(e) && !e.rough && !(lasting(entry) && e.day === entry.day));
  prices[asset] = [...old, entry].slice(-BROKER_KEEP);
}

/**
 * Kiedy zgrać konto jeszcze raz, żeby cena zgadzała się też w następne dni: 'dzis' – po tej sesji, 'pozniej' – po
 * następnej zwykłej, null – nie trzeba, bo cena przepisana teraz zostanie na dłużej albo taka już jest.
 */
export function brokerAgain(market, asset, now) {
  const a = market?.assets?.[asset];
  const place = symbolMarket(asset);
  const { day, open } = exchangeNow(place, now);
  const full = fullSession(place, day);
  if (!a?.series?.length || a.quotes?.length || (full && !open)) return null;
  if (market.xtb?.[asset]?.some((e) => e.close && !e.rough && fullSession(place, e.day))) return null;
  return full ? 'dzis' : 'pozniej';
}

const sumBy = (list, f) => list.reduce((s, x) => s + f(x), 0);
const lotsUnits = (lots) => sumBy(lots, (l) => l.qty);

/**
 * ETF-y konta według dziennika: Map symbol → { asset, name, currency, lots, rate (kurs do waluty konta), units, cost,
 * value, gain, price }. Kwoty są w walucie konta, price – w walucie ETF-u; null, gdy aplikacja zna tylko średnią cenę
 * zakupu, więc nie ma z czym porównać kursu z XTB.
 */
export function brokerHoldings(account, market, today) {
  const cur = account.currency || 'PLN';
  const out = new Map();
  for (const [asset, lots] of brokerAssets(account, today)) {
    const currency = lotCurrency(market, lots[0]);
    const rate = crossRate(market, currency, cur, today);
    const cost = sumBy(lots, (l) => lotCost(market, l, cur).costIn ?? NaN);
    const units = lotsUnits(lots);
    const worth = (list) => sumBy(list, (l) => l.qty * lotPrice(market, l, today));
    const sure = lots.filter((l) => hasMarketPrice(market, l, today));
    const value = rate === null ? null : worth(lots) * rate;
    out.set(asset, { asset, name: lots[0].name, currency, lots, rate, units, cost, value, gain: value - cost, price: sure.length ? worth(sure) / lotsUnits(sure) : null });
  }
  return out;
}

// Plany, z których są pozycje: { plans, assets }. Plany ze wspólnym ETF-em idą razem, bo nie widać, który wpisano źle.
function planGroups(account, held) {
  let groups = [];
  for (const plan of account.plans ?? []) {
    const assets = [...held.values()].filter((h) => h.lots.some((l) => l.planId === plan.id)).map((h) => h.asset);
    if (!assets.length) continue;
    const joined = groups.filter((g) => g.assets.some((a) => assets.includes(a)));
    groups = [...groups.filter((g) => !joined.includes(g)), { plans: [...joined.flatMap((g) => g.plans), plan], assets: [...new Set([...joined.flatMap((g) => g.assets), ...assets])] }];
  }
  return groups;
}

// Udziały w pełnych procentach, razem 100.
function wholePercents(parts) {
  const all = sumBy(parts, (x) => x);
  const out = parts.map((x) => Math.floor((x / all) * 100));
  const order = parts.map((x, i) => [(x / all) * 100 - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0, left = 100 - sumBy(out, (x) => x); k < left; k++) out[order[k][1]]++;
  return out;
}

/**
 * Wyrównuje konto do liczb z XTB. typed: { assets: { symbol: { value, gain, units } }, cash } – w walucie konta, każde pole
 * może być puste (null). Wynik: { fin – dziennik po zmianach (podany się nie zmienia), rows, shares, rest, before, after }.
 * rows – po jednym wierszu na wpisany ETF, fix – co się zmienia:
 *   'kurs' – sama cena; 'koszt' – cena i dokładny koszt; 'podzial' – jednostki z wpłat do planu (pomylone udziały albo
 *   reszta, której XTB nie wydało); 'zakup' – dopisany brakujący zakup; 'mniej' – w XTB jest mniej jednostek;
 * ask – czego brakuje, żeby zapisać: 'zysk', 'wartosc', 'jednostki', 'zero' (wartość 0), 'plan' (pozostałe ETF-y z planu,
 * lista w polu missing) albo 'waluta' (brak kursu). shares – udziały do poprawienia w planach, rest – ile z wpłat do planu
 * zostało w gotówce, before i after – { value, gain, cash, total } całego konta.
 */
export function brokerSync(fin, accountId, { assets = {}, cash = null }, { market, today, now = Date.now(), newId }) {
  const source = fin.accounts.find((a) => a.id === accountId);
  const account = JSON.parse(JSON.stringify(source));
  const next = { ...fin, accounts: fin.accounts.map((a) => (a === source ? account : a)), txs: [...fin.txs], updatedAt: now };
  const cur = account.currency || 'PLN';
  const costOf = (lots) => sumBy(lots, (l) => lotCost(market, l, cur).costIn);
  const held = brokerHoldings(account, market, today);
  const planIds = new Set((account.plans ?? []).map((p) => p.id));

  const rows = [];
  for (const h of held.values()) {
    const { value = null, gain = null, units = null } = assets[h.asset] ?? {};
    if (value === null && gain === null) continue;
    const r = { ...h, fix: null, ask: null, typedUnits: units, newUnits: h.units, newCost: h.cost, newValue: value ?? h.cost + gain, delta: null, plan: h.lots.filter((l) => planIds.has(l.planId)) };
    rows.push(r);
    if (h.rate === null || !Number.isFinite(h.cost)) r.ask = 'waluta';
    else if (!(r.newValue > 0)) r.ask = value === null ? 'zysk' : 'zero';
    else if (value === null || gain === null) r.fix = 'kurs';
    else if (!(value > gain)) r.ask = 'zysk';
    else {
      r.newCost = value - gain;
      r.delta = r.newCost - h.cost;
      // XTB pokazuje średnią cenę zakupu z dwoma miejscami po przecinku, więc przepisana może zmienić koszt o grosze.
      const rounding = 0.02 + 0.0051 * lotsUnits(h.lots.filter((l) => !r.plan.includes(l))) * h.rate;
      const sameUnits = units !== null && Math.abs(units - h.units) <= 0.00011;
      if (sameUnits || Math.abs(r.delta) <= rounding || (h.currency !== cur && Math.abs(r.delta) <= h.cost * EXCHANGE_COST)) r.fix = 'koszt';
    }
  }

  // ETF-y z planu kupuje się razem: pomylone udziały przesuwają koszt między nimi, a suma zostaje.
  const split = [];
  for (const g of planGroups(account, held)) {
    const known = rows.filter((r) => r.delta !== null && g.assets.includes(r.asset));
    const off = known.filter((r) => !r.fix && !r.ask);
    if (!off.length) continue;
    const limit = Math.max(1, sumBy(g.assets, (a) => costOf(held.get(a).lots.filter((l) => planIds.has(l.planId)))) * PLAN_LEFT);
    const others = g.assets.filter((a) => !known.some((r) => r.asset === a));
    const moved = !others.length && Math.abs(sumBy(known, (r) => r.delta)) <= limit;
    if (moved && g.plans.length === 1) split.push(g.plans[0]);
    for (const r of off) {
      if (moved || Math.abs(r.delta) <= limit) r.fix = 'podzial';
      else if (others.length) Object.assign(r, { ask: 'plan', missing: others });
    }
  }

  const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits;
  // Pozycje mają razem tyle jednostek i tyle kosztują. Koszt zmienia cena zakupu, a przy przewalutowaniu – kurs waluty.
  const rescale = (lots, units, cost) => {
    const k = units / lotsUnits(lots);
    if (Math.abs(k - 1) > 1e-9) for (const l of lots) l.qty = round(l.qty * k, 8);
    const c = cost / costOf(lots);
    if (Math.abs(c - 1) * cost < 0.0005) return;
    for (const l of lots) {
      const currency = lotCurrency(market, l);
      if (currency === cur || Math.abs(c - 1) > EXCHANGE_COST) l.price = round(l.price * c, 6);
      else l.fxCost = (l.fxCost > 0 ? l.fxCost : rateOn(market, currency, l.date)) * c;
    }
  };

  for (const r of rows) {
    if (r.ask) continue;
    const typed = r.typedUnits;
    r.fix ??= r.delta > 0 ? 'zakup' : 'mniej';
    let apply = () => {};
    if (r.fix === 'podzial') {
      const cost = costOf(r.plan);
      const units = typed === null ? (lotsUnits(r.plan) * (cost + r.delta)) / cost : lotsUnits(r.plan) + typed - r.units;
      if (cost + r.delta < 0 || units < 0) r.fix = 'mniej';
      else {
        r.newUnits = r.units - lotsUnits(r.plan) + units;
        apply = () => {
          rescale(r.plan, units, cost + r.delta);
          for (const e of (account.plans ?? []).flatMap((p) => p.log ?? [])) {
            for (const b of e.buys ?? []) if (b.asset === r.asset) b.qty = r.plan.find((l) => e.lotIds?.includes(l.id))?.qty ?? b.qty;
          }
        };
      }
    }
    if (r.fix === 'zakup' && typed !== null && typed <= r.units) r.fix = 'koszt';
    if (r.fix === 'zakup') {
      const price = (r.newValue - r.delta) / r.units / r.rate; // dzisiejszy zakup nie ma jeszcze zysku
      if (typed === null && !(r.price > 0 && Math.abs(price / r.price - 1) <= BUY_PRICE)) r.ask = 'jednostki';
      r.newUnits = typed ?? r.units + r.delta / price / r.rate;
      apply = () => {
        const qty = round(r.newUnits - r.units, 8);
        const lot = { id: newId(), asset: r.asset, name: r.name, currency: r.currency, qty, price: round(r.delta / qty / r.rate, 6), date: today, mark: [today, round(r.newValue / r.newUnits / r.rate, 6)] };
        if (cash !== null) lot.since = today; // zapłacony z wolnej gotówki, którą też wpisano
        if (r.currency !== 'PLN') lot.fxCost = rateOn(market, r.currency, today);
        account.lots.push(lot);
      };
    } else if (r.fix === 'mniej' || r.fix === 'koszt') {
      r.newUnits = typed !== null && Math.abs(typed - r.units) > 0.00011 ? typed : r.fix === 'mniej' ? (r.units * r.newCost) / r.cost : r.units;
      apply = () => {
        // Zaokrąglenie dotyczy ceny, którą przepisano ręcznie, a nie zakupów z planu.
        const own = r.lots.filter((l) => !r.plan.includes(l));
        if (r.newUnits === r.units && own.length && Math.abs(r.delta) < costOf(own) * PLAN_LEFT) rescale(own, lotsUnits(own), costOf(own) + r.delta);
        else rescale(r.lots, r.newUnits, r.newCost);
      };
    }
    const price = r.newValue / r.newUnits / r.rate;
    if (typed === null && r.price && Math.abs(price / r.price - 1) > MISTAKE) r.ask = assets[r.asset].gain == null ? 'zysk' : assets[r.asset].value == null ? 'wartosc' : 'jednostki';
    if (r.ask) continue;
    apply();
    const lots = account.lots.filter((l) => l.asset === r.asset && lotActive(l, today));
    keepBrokerPrice(account, r.asset, brokerPrice(market, r.asset, r.newValue / lotsUnits(lots) / r.rate, now, lots));
  }
  account.lots = (account.lots ?? []).filter((l) => l.qty > 1e-7);
  account.xtb = { ...account.xtb, at: now };

  const rest = round2(-sumBy(rows.filter((r) => r.fix === 'podzial' && !r.ask), (r) => r.delta)) || 0;
  if (cash !== null) adjustBalance(next, accountId, cash, { date: today, newId, now, market, note: 'Wolna gotówka wg XTB' });
  else if (rest) adjustBalance(next, accountId, balances(fin)[accountId] + rest, { date: today, newId, now, market, note: 'Reszta z wpłat do planu' });

  const shares = [];
  for (const plan of split) {
    const parts = plan.items.map((i) => costOf(account.lots.filter((l) => l.planId === plan.id && l.asset === i.asset)));
    const all = sumBy(parts, (x) => x);
    if (!(all > 0) || plan.items.some((i, k) => i.pct > 0 && !parts[k])) continue;
    if (plan.items.some((i, k) => Math.abs((parts[k] / all) * 100 - i.pct) > 1)) shares.push({ planId: plan.id, items: wholePercents(parts).map((pct, k) => ({ asset: plan.items[k].asset, pct })) });
  }

  const state = (f, m) => {
    const s = investSummary(m, f.accounts.find((a) => a.id === accountId), today, cur) ?? { value: 0, gain: 0 };
    const free = balances(f)[accountId];
    return { value: s.value, gain: s.gain, cash: free, total: s.value + free };
  };
  return { fin: next, rows, shares, rest, before: state(fin, market), after: state(next, withBrokerPrices(market, next)) };
}
