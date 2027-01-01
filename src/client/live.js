// Kursy w ciągu dnia: plik data/teraz.js, który GitHub Actions odświeża kilkanaście razy dziennie. Strona nakłada go na
// dane z pełnej, codziennej aktualizacji, więc portfel i konta są wyceniane po ostatnim znanym kursie.
// Plik to zwykły skrypt z tej samej domeny: jego wczytanie niczego nie wysyła (adres jest stały, dopisana jest tylko
// bieżąca minuta, żeby przeglądarka nie podała starej kopii), więc działa też na stronie Finansów z zablokowaną siecią.
import { clockIn, instantAt } from './core.js';
import { instAt, instReloadScript } from './instruments.js';

const LIVE_EVERY = 10 * 60 * 1000;
const liveSig = (x) => Number(x.toPrecision(8));

/** Czy dwa odczyty mają te same kursy (godzina pobrania nie ma znaczenia). */
export function liveSame(a, b) {
  if (!a || !b) return false;
  const core = (x) => JSON.stringify([x.daily, x.gpw, x.us, x.eu, x.etf && { ...x.etf, at: '' }, x.fx, x.spot?.q, x.gold, x.funds, x.crypto ? [x.crypto.date, x.crypto.q] : null]);
  return core(a) === core(b);
}

// Nowy dzień na końcu szeregu [[data, wartość], …] albo podmiana wcześniejszego odczytu z tego samego dnia.
// Punkt z codziennej aktualizacji (bez znacznika) ma pierwszeństwo: to kurs zamknięcia.
function livePush(pairs, date, value, key, marks) {
  const last = pairs[pairs.length - 1];
  if (last && last[0] > date) return false;
  if (last && last[0] === date) {
    if (marks[key] !== date || last[1] === value) return false;
    last[1] = value;
    return true;
  }
  pairs.push([date, value]);
  marks[key] = date;
  return true;
}

/** Zmiana ETF-u z USA w odczycie z sesji: [dzień zamknięcia, od którego ją policzono, zmiana] albo null. */
export const liveChange = (us, key) => (Array.isArray(us?.ch?.[key]) ? us.ch[key] : null);

/**
 * Wyniki 12-miesięczne z podglądu sygnału ({ asOf, returns: { rynek: wynik }, windowStart }) po nowszej sesji w USA.
 * windowStart – o ile z tą sesją przesuwa się także początek okna (engine.js). proxyOf – ETF każdego rynku.
 * null – nie ma nowszej sesji albo nie każdy rynek ma zmianę od tego samego zamknięcia (nie do porównania).
 */
export function liveReturns({ asOf, returns, windowStart }, us, proxyOf) {
  const start = windowStart?.[us?.date];
  if (!start || us.date <= asOf) return null;
  const out = {};
  for (const [key, r] of Object.entries(returns)) {
    const [base, change] = liveChange(us, proxyOf[key]) ?? [];
    if (base !== asOf || !Number.isFinite(change) || !(start[key] > 0)) return null;
    out[key] = ((1 + r) * (1 + change)) / start[key] - 1;
  }
  return out;
}

/**
 * Nakłada odczyt z sesji na dane strony. page: { fx, spot, library, assets, gold, crypto } – każde pole opcjonalne:
 * fx – kursy NBP, spot – kurs rynkowy walut, library – data/notowania.js, assets – fundusze strategii { waluta, proxy,
 * quotes, series, est }, gold i crypto – data/zloto.js i data/krypto.js. Odczyt dla pozostałych ETF-ów z Europy trafia do
 * library.liveEtf. Ponowne nałożenie nowszego odczytu podmienia
 * poprzedni. Fundusz strategii dostaje live: { date, at, final } – z kiedy jest jego cena (at – chwila w czasie UTC).
 * @returns {boolean} czy cokolwiek się zmieniło
 */
export function liveApply(page, live) {
  if (!page || !live) return false;
  const marks = (page.live ??= {});
  let changed = false;
  const push = (pairs, date, value, key) => {
    if (livePush(pairs, date, value, key, marks)) changed = true;
  };
  const stamp = (asset, key, reading) => {
    if (marks[key] !== reading.date) return; // pełna aktualizacja ma już cenę z tego dnia
    if (asset.live?.date !== reading.date || asset.live.final !== reading.final) changed = true;
    asset.live = reading;
  };

  if (live.fx && page.fx) for (const [code, rate] of Object.entries(live.fx.rates ?? {})) if (page.fx[code]?.length) push(page.fx[code], live.fx.date, rate, `fx:${code}`);

  for (const [code, pairs] of Object.entries((page.spot && live.spot?.q) ?? {})) {
    const own = new Map(page.spot[code]);
    if (pairs.every(([date, rate]) => own.get(date) === rate)) continue;
    for (const [date, rate] of pairs) own.set(date, rate);
    page.spot[code] = [...own].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    changed = true;
  }

  const { library } = page;
  const assets = Object.entries(page.assets ?? {}).filter(([, a]) => !a.library);

  if (live.gpw && !(library?.gpwDate >= live.gpw.date)) {
    const { date, at, final, q } = live.gpw;
    if (library?.quotes) {
      for (const [sym, price] of Object.entries(q)) push((library.quotes[sym] ??= []), date, price, `q:${sym}`);
      library.liveGpw = { date, at, final };
    }
    const reading = { date, at: instantAt(date, at), final };
    for (const [sym, a] of assets) {
      if (!(q[sym] > 0)) continue;
      push((a.quotes ??= []), date, q[sym], `a:${sym}`);
      stamp(a, `a:${sym}`, reading);
    }
  }

  if (live.us) {
    const { date, at, final } = live.us;
    // Zmianę procentową można doliczyć tylko do zamknięcia, od którego ją policzono.
    const step = (pairs, code, key, factor = () => 1) => {
      const [base, change] = liveChange(live.us, code) ?? [];
      const from = base && pairs?.length ? instAt(pairs, base) : null;
      const k = from?.[0] === base && Number.isFinite(change) ? factor(base) : null;
      if (k > 0 && Number.isFinite(k)) push(pairs, date, liveSig(from[1] * (1 + change) * k), key);
    };
    for (const code of Object.keys(library?.proxies ?? {})) step(library.proxies[code], code, `p:${code}`);
    for (const sym of Object.keys(live.us.ch)) if (sym.endsWith('.US')) step(library?.quotes?.[sym], sym, `q:${sym}`);
    if (library) library.liveUs = { date, at, final };
    const rate = (code, base) => {
      if (code === 'PLN') return 1;
      const then = instAt(page.fx?.[code], base)?.[1];
      const now = instAt(page.fx?.[code], date)?.[1];
      return then > 0 && now > 0 ? now / then : null;
    };
    for (const [sym, a] of assets) if (a.proxy && !a.est) step(a.series, a.proxy, `s:${sym}`, (base) => (a.currency === 'USD' ? 1 : rate('USD', base) / rate(a.currency, base)));
  }

  for (const [sym, a] of assets) {
    const { date, q } = live.eu ?? {};
    if (!a.est || !q?.[sym]) continue;
    const [price, at, final] = q[sym];
    push(a.series, date, price, `s:${sym}`);
    stamp(a, `s:${sym}`, { date, at, final });
  }

  // Pozostałe ETF-y z Europy przelicza strona (instruments.js): z tego odczytu, a nie ze zmian w USA po ich zamknięciu.
  if (library && live.etf && JSON.stringify(library.liveEtf) !== JSON.stringify(live.etf)) {
    library.liveEtf = live.etf;
    changed = true;
  }

  if (live.gold && page.gold?.prices?.length) push(page.gold.prices, live.gold.date, live.gold.price, 'gold');

  const coins = page.crypto;
  if (live.crypto && coins?.dates?.length && !(coins.updatedAt >= live.crypto.at) && coins.dates.at(-1) <= live.crypto.date) {
    if (coins.dates.at(-1) !== live.crypto.date) {
      coins.dates.push(live.crypto.date);
      for (const vals of Object.values(coins.values)) vals.push(null);
      changed = true;
    }
    for (const [id, [price, day]] of Object.entries(live.crypto.q)) {
      const vals = coins.values[id];
      if (!vals || vals[vals.length - 1] === price) continue;
      vals[vals.length - 1] = price;
      const coin = coins.coins?.find((c) => c.id === id);
      if (coin) Object.assign(coin, { price, ch: { ...coin.ch, ...(day === null ? {} : { d1: day }) } });
      changed = true;
    }
  }
  return changed;
}

const liveDm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

/** Z kiedy jest cena funduszu liczona na zamknięcie jego giełdy (est). Rano to jeszcze zamknięcie giełdy w USA. */
export function fundPriceWhen(inst, { now = new Date(), timeZone = 'Europe/Warsaw' } = {}) {
  const last = inst.series.at(-1)[0];
  const today = clockIn(now, timeZone).date;
  if (inst.live?.date !== last || inst.live.final) return last === today ? 'dzisiejsze zamknięcie giełdy' : `zamknięcie giełdy ${liveDm(last)}`;
  const at = clockIn(new Date(inst.live.at), timeZone);
  if (at.date !== last) return `zamknięcie giełdy w USA ${liveDm(at.date)}`;
  return last === today ? `dziś ${at.time}` : `${liveDm(last)}, ${at.time}`;
}

/** Skąd jest cena funduszu, do pokazania przy wycenie. basis – wynik priceBasis (core.js), gdy jest w portfelu GEM. */
export function fundPriceNote(inst, basis = null, opts = {}) {
  if (basis?.own) return basis.own.session ? `cena z XTB, zamknięcie giełdy ${liveDm(basis.own.session)}` : `cena z Twojego wpisu z ${liveDm(basis.own.date)}`;
  const quoted = inst.quotes?.at(-1)?.[0];
  if (quoted) {
    if (inst.live?.date !== quoted || inst.live.final) return `kurs zamknięcia z ${liveDm(quoted)}`;
    const { now = new Date(), timeZone = 'Europe/Warsaw' } = opts;
    return `kurs z GPW z ${clockIn(now, timeZone).date === quoted ? '' : `${liveDm(quoted)}, `}${clockIn(new Date(inst.live.at), timeZone).time}`;
  }
  return `${fundPriceWhen(inst, opts)} (szacunek ${basis?.fix ? `od ceny z XTB z ${liveDm(basis.fix.session)}` : `według ETF-u ${inst.proxy}`})`;
}

/**
 * Skąd i z której godziny są kursy: { short, parts, nbp, crypto } – teksty do pokazania obok wyceny. nbp – tabela NBP,
 * po której liczą się konta walutowe i złoto; w parts jest tylko wtedy, gdy nie ma kursu rynkowego walut.
 */
export function liveFreshness(live, { now = new Date(), timeZone = 'Europe/Warsaw' } = {}) {
  if (!live) return null;
  const today = clockIn(now, timeZone).date;
  const when = ({ date, time }) => (date === today ? `dziś ${time}` : `${liveDm(date)}, ${time}`);
  const day = (date) => (date === today ? 'dziś' : liveDm(date));
  const marks = [];
  const parts = [];
  if (live.gpw?.at) {
    const m = { date: live.gpw.date, time: live.gpw.at };
    marks.push(m);
    parts.push(live.gpw.final ? `GPW – zamknięcie ${day(m.date)}` : `GPW ${when(m)} (z opóźnieniem 15 min)`);
  }
  if (live.us?.at) {
    const m = clockIn(new Date(live.us.at), timeZone);
    marks.push(m);
    parts.push(live.us.final ? `giełdy w USA – zamknięcie ${liveDm(live.us.date)}` : `giełdy w USA ${when(m)}`);
  }
  const funds = Object.values(live.eu?.q ?? {});
  if (funds.length) {
    const m = clockIn(new Date(funds.map(([, at]) => at).sort().at(-1)), timeZone);
    if (m.date !== live.eu.date) parts.push(`giełdy w Europie – szacunek z zamknięcia w USA ${liveDm(m.date)}`);
    else {
      marks.push(m);
      parts.push(funds.every(([, , final]) => final) ? `giełdy w Europie – zamknięcie ${day(m.date)} (szacunek)` : `giełdy w Europie ${when(m)} (szacunek)`);
    }
  }
  const nbp = live.fx?.date ? `NBP ${liveDm(live.fx.date)}` : '';
  if (live.spot?.at) {
    const m = clockIn(new Date(live.spot.at), timeZone);
    if (!marks.length) marks.push(m);
    parts.push(`waluty ${when(m)}`);
  } else if (nbp) parts.push(nbp);
  marks.sort((a, b) => (`${a.date} ${a.time}` < `${b.date} ${b.time}` ? 1 : -1));
  return { short: marks.length ? when(marks[0]) : '', parts, nbp, crypto: live.crypto?.at ? when(clockIn(new Date(live.crypto.at), timeZone)) : '' };
}

/** Odpowiedź na „Odśwież”: czy przyszły nowsze kursy, z kiedy są ostatnie i czy w ogóle jest internet. */
export function liveMessage({ changed = false, before = '', after = '', online = true } = {}) {
  const last = after ? ` (ostatnie: ${after})` : '';
  if (!online) return `Nie ma internetu, więc zostają zapisane kursy${last}.`;
  if (changed || before !== after) return `Kursy odświeżone${after ? `: ${after}` : ''}.`;
  return `Nowszych kursów jeszcze nie ma${last}. W czasie sesji przychodzą mniej więcej co pół godziny.`;
}

/** Czy strona pochodzi sprzed ostatniej pełnej aktualizacji danych (np. aplikacja otwarta od wczoraj w tle). */
export const liveOutdated = (generatedAt, live) => Boolean(generatedAt && live?.daily && live.daily > generatedAt);

/** Wczytuje aktualny plik kursów (albo null, gdy nie ma internetu i kopii w pamięci). */
export const liveLoad = (now = Date.now()) => instReloadScript('data/teraz.js', 'GEM_TERAZ', Math.floor(now / 60000));

/**
 * Po nowej pełnej aktualizacji (nowy sygnał, notatka, historia cen) strona otwarta wcześniej wczytuje się od nowa.
 * Raz na aktualizację, żeby przy starej kopii strony w pamięci nie wpaść w pętlę.
 * @returns {boolean} czy strona właśnie się przeładowuje
 */
export function liveReload(daily) {
  try {
    if (sessionStorage.getItem('gem.reload') === daily) return false;
    sessionStorage.setItem('gem.reload', daily);
  } catch {
    return false;
  }
  location.reload();
  return true;
}

/**
 * Pilnuje świeżych kursów: przy otwarciu, po powrocie do aplikacji i co 10 minut, gdy jest na ekranie.
 * onLive(live, { manual, opened }) dostaje każdy odczyt: manual – na prośbę użytkownika, opened – właśnie otwarto
 * aplikację. Zwracana funkcja odświeża na żądanie (przycisk „Odśwież”).
 */
export function liveStart(onLive) {
  let last = 0;
  let running = null;
  let asked = {};
  const refresh = ({ manual = false, opened = false } = {}) => {
    asked = { manual: asked.manual || manual, opened: asked.opened || opened };
    running ??= liveLoad()
      .then((live) => {
        last = Date.now();
        const how = asked;
        asked = {};
        onLive(live, how);
        return live;
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
  const due = () => document.visibilityState === 'visible' && Date.now() - last > 60 * 1000;
  document.addEventListener('visibilitychange', () => due() && refresh({ opened: true }));
  setInterval(() => due() && refresh(), LIVE_EVERY);
  refresh({ opened: true });
  return refresh;
}
