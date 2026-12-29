// Zakrywanie kwot. Po włączeniu aplikacji majątek, salda, przychody, inwestycje i długi pokazują się jako kropki, żeby
// można było komuś pokazać ekran. Wydatki, kursy i procenty widać zawsze. Kwoty odkrywa i zakrywa ikona oka (na obu
// stronach i w oknach), a całą opcję wyłącza się w ustawieniach.
// Strony nie chowają gotowych kwot, tylko pytają covered() w funkcjach, które kwoty zapisują (zl, money, pln…). Nowa kwota
// jest więc zakryta od razu, a to, co ma być widoczne zawsze, trzeba zapisać wprost wersją „Open”.

export const COVER_KEY = 'gem.cover'; // localStorage: „off” – opcja wyłączona
export const SHOWN_KEY = 'gem.shown'; // sessionStorage: kiedy ostatnio opuszczono stronę z odkrytymi kwotami
export const COVER_AFTER = 60 * 1000; // tyle można być poza aplikacją, zanim kwoty zakryją się same
export const DOTS = '•••••';

const cover = { on: true, shown: false };

/** Czy kwoty są teraz zakryte. */
export const covered = () => cover.on && !cover.shown;

/**
 * Stan zapisany w przeglądarce. Odkryte kwoty zostają odkryte przy przejściu między GEM a Finansami i po krótkim
 * wyjściu z aplikacji. Nowe włączenie, dłuższa przerwa, cofnięty zegar i brak pamięci przeglądarki znaczą: zakryte.
 */
export function coverRead(local, session, now = Date.now()) {
  const get = (box, key) => {
    try {
      return box?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const left = Number(get(session, SHOWN_KEY) ?? NaN);
  return { on: get(local, COVER_KEY) !== 'off', shown: now >= left && now - left < COVER_AFTER };
}

const coverBox = (name) => {
  try {
    return window[name];
  } catch {
    return null; // przeglądarka blokuje pamięć strony
  }
};
function coverKeep(name, key, value) {
  try {
    if (value === null) coverBox(name).removeItem(key);
    else coverBox(name).setItem(key, value);
  } catch {
    // bez pamięci stan działa do zamknięcia strony, a następnym razem kwoty będą zakryte
  }
}

// Pole, którego użytkownik dotknął albo w którym pisze, zostaje czytelne (data-seen). Pozostałe pola z kwotami mają kropki
// (style w dashboard.js), także to, w którym kursor ustawiła przeglądarka przy otwarciu okna.
const coverSeen = (ev) => ev.target.matches?.('input') && (ev.target.dataset.seen = '1');
function coverForget(root) {
  for (const el of root.querySelectorAll?.('[data-seen]') ?? []) delete el.dataset.seen;
}

// Powiadomienie sprzed chwili mogło podać kwotę. Znika, a jeśli da się w nim cofnąć zmianę – zostaje bez kwoty.
function coverToast() {
  const el = document.querySelector('#toast');
  if (!el || el.hidden) return;
  if (el.innerHTML.includes('<button')) el.querySelector('span').textContent = 'Zmiana zapisana.';
  else el.hidden = true;
}

function coverSync() {
  const root = document.documentElement;
  root.classList.toggle('cover-on', cover.on);
  root.classList.toggle('covered', covered());
  for (const b of document.querySelectorAll('[data-cover]')) b.setAttribute('aria-label', covered() ? 'Pokaż kwoty' : 'Zakryj kwoty');
}

/** Rysuje fragment strony od nowa, a zostawia wpisany tekst, rozwinięte szczegóły i miejsce, na które się patrzy. */
export function redrawInPlace(root, draw) {
  const list = (sel) => [...root.querySelectorAll(sel)];
  const fields = () => list('input:not([type=file]),select,textarea');
  const values = fields().map((el) => [el.value, el.checked]);
  const open = list('details').map((el) => el.open);
  const topOf = (el) => el.getBoundingClientRect().top;
  const at = list('.card').findIndex((el) => el.getBoundingClientRect().bottom > 80); // pierwsza karta pod nagłówkiem
  const top = at < 0 ? 0 : topOf(list('.card')[at]);
  draw();
  const now = fields();
  if (now.length === values.length) now.forEach((el, i) => ([el.value, el.checked] = values[i]));
  const details = list('details');
  if (details.length === open.length) details.forEach((el, i) => (el.open = open[i]));
  const card = at < 0 ? null : list('.card')[at];
  if (card) window.scrollBy(0, topOf(card) - top);
}

let coverDraw = () => {};
function coverApply(next) {
  const before = covered();
  Object.assign(cover, next);
  coverSync();
  if (covered() === before) return;
  document.activeElement?.blur?.(); // zapisuje to, co właśnie wpisano, zanim ekran narysuje się od nowa
  if (covered()) {
    coverForget(document);
    coverToast();
  }
  coverDraw();
}

/** Czy opcja jest włączona (do przełącznika w ustawieniach). */
export const coverOn = () => cover.on;

/** Włącza opcję (kwoty zakrywają się od razu) albo wyłącza ją całkiem: kwoty widać zawsze i nie ma ikony oka. */
export function coverSwitch(on) {
  coverKeep('localStorage', COVER_KEY, on ? null : 'off');
  coverKeep('sessionStorage', SHOWN_KEY, null);
  coverApply({ on, shown: false });
}

/**
 * Uruchamia zakrywanie – przed pierwszym rysowaniem strony. draw() rysuje od nowa ekran i otwarte okna.
 * Przy wyjściu z aplikacji odkryte kwoty znikają z ekranu (klasa „away”), więc nie widać ich w podglądzie otwartych
 * aplikacji ani przez chwilę po powrocie. Po powrocie wracają albo – po dłuższej przerwie – zostają zakryte.
 */
export function coverStart(draw) {
  const root = document.documentElement;
  const read = () => coverRead(coverBox('localStorage'), coverBox('sessionStorage'));
  let left = false;
  const leave = () => {
    left = true;
    if (!cover.on || !cover.shown) return;
    coverKeep('sessionStorage', SHOWN_KEY, String(Date.now()));
    root.classList.add('away');
  };
  const back = () => {
    if (!left) return;
    left = false;
    coverApply(read());
    root.classList.remove('away');
  };
  coverDraw = draw;
  Object.assign(cover, read());
  coverSync();
  document.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('[data-cover]')) return;
    if (cover.shown) coverKeep('sessionStorage', SHOWN_KEY, null);
    coverApply({ shown: !cover.shown });
  });
  for (const type of ['click', 'input']) document.addEventListener(type, coverSeen, true);
  document.addEventListener('close', (ev) => coverForget(ev.target), true);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? leave() : back()));
  window.addEventListener('pagehide', leave);
  // Gdyby przeglądarka nie zgłosiła powrotu, ekran wraca przy pierwszym dotknięciu.
  window.addEventListener('pageshow', back);
  window.addEventListener('focus', back);
  document.addEventListener('pointerdown', back, true);
}
