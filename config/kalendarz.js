// Kalendarz wydarzeń do zakładki Rynki → Przegląd (sekcja „Najbliższe dni”).
// Daty decyzji banków centralnych (dzień ogłoszenia, RRRR-MM-DD). Terminy publikują:
//  • Fed:  https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm (drugi dzień posiedzenia),
//  • EBC:  https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html (posiedzenie w sprawie polityki pieniężnej, dzień 2),
//  • RPP:  https://nbp.pl/polityka-pieniezna/rada-polityki-pienieznej/harmonogram-rpp/ (drugi dzień posiedzenia decyzyjnego).
// Uzupełnij kolejny rok, gdy banki opublikują terminy (zwykle latem lub jesienią roku poprzedniego).
// Aplikacja ostrzeże, gdy zabraknie przyszłych terminów Fed.
// Dane cykliczne (raport z rynku pracy w USA, szybki szacunek inflacji w Polsce) i dzień nowego sygnału GEM
// aplikacja wylicza sama – jako terminy orientacyjne.

export default {
  fed: ['2026-12-09', '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-10-27', '2027-12-08'],
  ebc: ['2026-12-17', '2027-02-04', '2027-03-18', '2027-04-29', '2027-06-10', '2027-07-22', '2027-09-09', '2027-10-28', '2027-12-16'],
  // Harmonogram na 2027 r. NBP ogłosił w listopadzie 2026 r. (posiedzenie 24 sierpnia jest bez decyzji).
  rpp: ['2026-12-02', '2027-01-13', '2027-02-03', '2027-03-03', '2027-04-07', '2027-05-06', '2027-06-02', '2027-07-07', '2027-09-08', '2027-10-06', '2027-11-04', '2027-12-08'],
  // Własne wydarzenia, np. { date: '2027-01-15', title: 'Wypłata premii – dopłata do IKE', note: '' }.
  inne: [],
};
