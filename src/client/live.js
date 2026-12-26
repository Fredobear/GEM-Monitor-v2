// Kursy w ciągu dnia: plik data/teraz.js, który GitHub Actions odświeża kilkanaście razy dziennie. Strona nakłada go na
// dane z pełnej, codziennej aktualizacji, więc portfel i konta są wyceniane po ostatnim znanym kursie.
// Plik to zwykły skrypt z tej samej domeny: jego wczytanie niczego nie wysyła (adres jest stały, dopisana jest tylko
// bieżąca minuta, żeby przeglądarka nie podała starej kopii), więc działa też na stronie Finansów z zablokowaną siecią.
import { instAt, instReloadScript } from './instruments.js';

const LIVE_EVERY = 10 * 60 * 1000;
const liveSig = (x) => Number(x.toPrecision(8));

/** Czy dwa odczyty mają te same kursy (godzina pobrania nie ma znaczenia). */
export function liveSame(a, b) {
  if (!a || !b) return false;
  const core = (x) => JSON.stringify([x.daily, x.gpw, x.us, x.fx, x.gold, x.funds, x.crypto ? [x.crypto.date, x.crypto.q] : null]);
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

/**
 * Nakłada odczyt z sesji na dane strony. page: { fx, library, assets, gold, crypto } – każde pole opcjonalne:
 * fx – kursy NBP, library – data/notowania.js, assets – fundusze strategii { waluta, proxy, quotes, series },
 * gold i crypto – data/zloto.js i data/krypto.js. Ponowne nałożenie nowszego odczytu podmienia poprzedni.
 * @returns {boolean} czy cokolwiek się zmieniło
 */
export function liveApply(page, live) {
  if (!page || !live) return false;
  const marks = (page.live ??= {});
  let changed = false;
  const push = (pairs, date, value, key) => {
    if (livePush(pairs, date, value, key, marks)) changed = true;
  };

  if (live.fx && page.fx) for (const [code, rate] of Object.entries(live.fx.rates ?? {})) if (page.fx[code]?.length) push(page.fx[code], live.fx.date, rate, `fx:${code}`);

  const { library } = page;
  const assets = Object.entries(page.assets ?? {}).filter(([, a]) => !a.library);

  if (live.gpw && !(library?.gpwDate >= live.gpw.date)) {
    const { date, at, final, q } = live.gpw;
    if (library?.quotes) {
      for (const [sym, price] of Object.entries(q)) push((library.quotes[sym] ??= []), date, price, `q:${sym}`);
      library.liveGpw = { date, at, final };
    }
    for (const [sym, a] of assets) if (q[sym] > 0) push((a.quotes ??= []), date, q[sym], `a:${sym}`);
  }

  if (live.us) {
    const { date, base, at, final, ch } = live.us;
    // Zmianę procentową można doliczyć tylko do zamknięcia, od którego ją policzono.
    const step = (pairs, change, key, factor = 1) => {
      const from = pairs?.length ? instAt(pairs, base) : null;
      if (from?.[0] === base && Number.isFinite(change)) push(pairs, date, liveSig(from[1] * (1 + change) * factor), key);
    };
    for (const code of Object.keys(library?.proxies ?? {})) step(library.proxies[code], ch[code], `p:${code}`);
    for (const sym of Object.keys(ch)) if (sym.endsWith('.US')) step(library?.quotes?.[sym], ch[sym], `q:${sym}`);
    if (library) library.liveUs = { date, at, final };
    const rate = (code) => {
      if (code === 'PLN') return 1;
      const then = instAt(page.fx?.[code], base)?.[1];
      const now = instAt(page.fx?.[code], date)?.[1];
      return then > 0 && now > 0 ? now / then : null;
    };
    for (const [sym, a] of assets) {
      const [usd, own] = [rate('USD'), rate(a.currency)];
      if (a.proxy && (a.currency === 'USD' || (usd && own))) step(a.series, ch[a.proxy], `s:${sym}`, a.currency === 'USD' ? 1 : usd / own);
    }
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

// Data i godzina w podanej strefie: { date: 'RRRR-MM-DD', time: 'GG:MM' }.
function liveClock(date, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Skąd i z której godziny są kursy: { short, parts, crypto } – teksty do pokazania obok wyceny. */
export function liveFreshness(live, { now = new Date(), timeZone = 'Europe/Warsaw' } = {}) {
  if (!live) return null;
  const today = liveClock(now, timeZone).date;
  const dm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  const when = ({ date, time }) => (date === today ? `dziś ${time}` : `${dm(date)}, ${time}`);
  const day = (date) => (date === today ? 'dziś' : dm(date));
  const marks = [];
  const parts = [];
  if (live.gpw?.at) {
    const m = { date: live.gpw.date, time: live.gpw.at };
    marks.push(m);
    parts.push(live.gpw.final ? `GPW – zamknięcie ${day(m.date)}` : `GPW ${when(m)} (z opóźnieniem 15 min)`);
  }
  if (live.us?.at) {
    const m = liveClock(new Date(live.us.at), timeZone);
    marks.push(m);
    parts.push(live.us.final ? `giełdy w USA – zamknięcie ${dm(live.us.date)}` : `giełdy w USA ${when(m)}`);
  }
  if (live.fx?.date) parts.push(`NBP ${dm(live.fx.date)}`);
  marks.sort((a, b) => (`${a.date} ${a.time}` < `${b.date} ${b.time}` ? 1 : -1));
  return { short: marks.length ? when(marks[0]) : '', parts, crypto: live.crypto?.at ? when(liveClock(new Date(live.crypto.at), timeZone)) : '' };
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
