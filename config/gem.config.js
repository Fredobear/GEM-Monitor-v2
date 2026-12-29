// Konfiguracja GEM Monitor.
// Zmieniaj tylko wartości po dwukropkach. Opis każdej opcji: ANALIZA_GEM.md i README.md.

export default {
  strategy: {
    // 'klasyczny'   – oryginalny GEM Antonacciego: USA vs akcje poza USA, filtr: USA vs bony skarbowe.
    // 'rozszerzony' – USA vs rynki rozwinięte bez USA vs rynki wschodzące (ten sam filtr).
    variant: 'klasyczny',

    // Okno momentum w miesiącach (Antonacci: 12).
    lookbackMonths: 12,

    // Pominięcie ostatnich N miesięcy (wariant „12-1”). Oryginał: 0.
    skipMonths: 0,

    // Bezpieczna przystań przy ujemnym trendzie:
    // 'obligacje'                 – zawsze obligacje zagregowane USA (oryginał).
    // 'lepsze_z_obligacji_i_bonow' – obligacje albo bony skarbowe, zależnie od tego, co ma lepsze 12M momentum.
    safeAssetRule: 'obligacje',

    // Bufor w punktach procentowych, który chroni przed częstymi zmianami między rynkami akcji
    // w tym samym reżimie. Oryginał: 0. Wyjście do bezpiecznej przystani nigdy nie jest buforowane.
    switchBufferPct: 0,

    // Poniżej tej różnicy (pp) sygnał jest oznaczany jako „na granicy”.
    nearTiePct: 1.0,
  },

  variants: {
    klasyczny: {
      equities: ['US', 'EXUS'],
      absoluteRef: 'US', // 'US' (oryginał) albo 'WINNER' – najlepszy rynek akcji porównywany z bonami
      hurdle: 'TBILLS',
      safe: ['BONDS', 'TBILLS'],
    },
    rozszerzony: {
      equities: ['US', 'DEVX', 'EM'],
      absoluteRef: 'US',
      hurdle: 'TBILLS',
      safe: ['BONDS', 'TBILLS'],
    },
  },

  // Każdy rynek ma: ETF-proxy notowany w USA (z niego liczone jest momentum – długa historia,
  // dywidendy uwzględnione) oraz instrument do kupienia w XTB (UCITS, potwierdzony w ofercie XTB).
  // `opis` – po ludzku, co obejmuje indeks (tabela momentum na panelu), `short` – skrót do historii sygnałów.
  // `xtb` – główny wybór (na IKE/IKZE), `listings` – ten sam indeks w różnych walutach; `accounts` ogranicza notowanie
  // do wybranych rachunków. `equivalents` – inne fundusze, które też spełniają sygnał: jeśli je masz, nie musisz zamieniać.
  // Dlaczego akurat te fundusze: ANALIZA_GEM.md, rozdział 5.
  assets: {
    US: {
      name: 'Akcje USA',
      short: 'USA',
      index: 'S&P 500',
      opis: '500 największych spółek z USA',
      proxy: 'SPY',
      xtb: {
        ticker: 'LYPS.PL',
        name: 'Amundi Core S&P 500 Swap UCITS ETF (Dist)',
        isin: 'LU0496786574',
        exchange: 'GPW (Warszawa)',
        hours: '9:05–16:50',
        currency: 'PLN',
        ter: 0.05,
        ordinaryNote: 'LYPS.PL wypłaca dywidendę, a na koncie zwykłym płacisz od niej podatek',
        note: 'LYPS.PL jest notowany w złotówkach (w XTB pod nazwą „Lyxor S&P 500”, na GPW – ETFSP500), więc na IKE i IKZE omija przewalutowanie: 0,5% przy zakupie i 0,5% przy sprzedaży. Przed zleceniem porównaj cenę kupna i sprzedaży. Jeśli różnią się o więcej niż 1%, poczekaj na spokojniejszy moment sesji albo wybierz CSPX.UK. Fundusz raz w roku wypłaca dywidendę (ok. 0,9%), którą trzeba samemu dokupić.',
      },
      // Waluta notowania nie zmienia ekspozycji walutowej. LYPS.PL wypłaca dywidendę, dlatego na koncie zwykłym (podatek
      // od dywidend) lepsze są fundusze akumulujące: CSPX.UK i SXR8.DE to jeden i ten sam fundusz.
      listings: [
        { ticker: 'LYPS.PL', currency: 'PLN', exchange: 'GPW', accounts: ['IKE', 'IKZE', 'OKI'] },
        { ticker: 'CSPX.UK', currency: 'USD', exchange: 'LSE' },
        { ticker: 'SXR8.DE', currency: 'EUR', exchange: 'Xetra' },
      ],
    },
    EXUS: {
      name: 'Akcje poza USA',
      short: 'poza USA',
      index: 'MSCI ACWI ex USA',
      opis: 'cały świat bez USA, razem z rynkami wschodzącymi',
      proxy: 'ACWX',
      xtb: {
        ticker: 'VXUS.NL',
        name: 'Vanguard FTSE All-World ex-U.S. UCITS ETF (Acc)',
        isin: 'IE0009A5ADV9',
        exchange: 'Euronext Amsterdam',
        currency: 'EUR',
        ter: 0.12,
        note: 'VXUS.NL obejmuje cały świat bez USA, razem z rynkami wschodzącymi – dokładnie to, co mierzy sygnał. Masz już EXUS.DE (same kraje rozwinięte, ok. 72% tego indeksu)? Nie musisz go zamieniać: na IKE sprzedaż i nowy zakup kosztują razem ok. 1%. Kup VXUS.NL przy następnym wejściu na ten rynek. Uwaga na podobną nazwę: VXUS.US w XTB to CFD na inny fundusz.',
      },
      listings: [
        { ticker: 'VXUS.NL', currency: 'EUR', exchange: 'Amsterdam' },
        { ticker: 'AWEX.DE', currency: 'EUR', exchange: 'Xetra' },
      ],
      equivalents: ['EXUS.DE', 'XMWX.UK'],
    },
    DEVX: {
      name: 'Rynki rozwinięte bez USA',
      short: 'rozwinięte',
      index: 'MSCI EAFE (Europa, Japonia, Australia i inne)',
      opis: 'Europa, Japonia, Australia – bez USA i Kanady',
      proxy: 'EFA',
      xtb: {
        ticker: 'EXUS.DE',
        name: 'Xtrackers MSCI World ex USA UCITS ETF 1C',
        isin: 'IE0006WW1TQ4',
        exchange: 'Xetra (Frankfurt)',
        currency: 'EUR',
        ter: 0.15,
        note: 'EXUS.DE obejmuje te same kraje co MSCI EAFE i dodatkowo Kanadę (ok. 1/10 funduszu).',
      },
      listings: [
        { ticker: 'EXUS.DE', currency: 'EUR', exchange: 'Xetra' },
        { ticker: 'XMWX.UK', currency: 'GBP', exchange: 'LSE' },
      ],
    },
    EM: {
      name: 'Rynki wschodzące',
      short: 'wschodzące',
      index: 'MSCI Emerging Markets IMI',
      opis: 'm.in. Chiny, Indie, Tajwan, Korea, Brazylia',
      proxy: 'IEMG',
      xtb: {
        ticker: 'EIMI.UK',
        name: 'iShares Core MSCI EM IMI UCITS ETF (Acc)',
        isin: 'IE00BKM4GZ66',
        exchange: 'LSE (Londyn)',
        currency: 'USD',
        ter: 0.18,
      },
      listings: [
        { ticker: 'EIMI.UK', currency: 'USD', exchange: 'LSE' },
        { ticker: 'IS3N.DE', currency: 'EUR', exchange: 'Xetra' },
        { ticker: 'EMIM.UK', currency: 'GBP', exchange: 'LSE' },
      ],
    },
    BONDS: {
      name: 'Obligacje USA (zagregowane)',
      short: 'obligacje',
      index: 'Bloomberg US Aggregate',
      opis: 'obligacje skarbowe i firm z USA',
      proxy: 'AGG',
      xtb: {
        ticker: 'IUAA.UK',
        name: 'iShares US Aggregate Bond UCITS ETF (Acc)',
        isin: 'IE00BYXYYM63',
        exchange: 'LSE (Londyn)',
        currency: 'USD',
        ter: 0.25,
      },
      listings: [{ ticker: 'IUAA.UK', currency: 'USD', exchange: 'LSE' }],
    },
    TBILLS: {
      name: 'Bony skarbowe USA (odpowiednik gotówki)',
      short: 'bony',
      index: 'US Treasury Bills 1–3M',
      opis: 'bony skarbowe USA do 3 miesięcy',
      proxy: 'BIL',
      xtb: {
        ticker: 'ZPR1.DE',
        name: 'SPDR Bloomberg 1-3 Month T-Bill UCITS ETF (Acc)',
        isin: 'IE00BJXRT698',
        exchange: 'Xetra (Frankfurt)',
        currency: 'USD',
        ter: 0.05,
      },
      listings: [{ ticker: 'ZPR1.DE', currency: 'USD', exchange: 'Xetra' }],
      equivalents: ['IB01.UK'],
    },
  },

  // Waluty dostępne na rachunkach w XTB (doradca waluty zakupu). IKE i IKZE w XTB są prowadzone tylko w PLN.
  // Waluty OKI nie są jeszcze znane – do czasu potwierdzenia przyjmujemy wariant ostrożny (tylko PLN).
  accountCurrencies: {
    IKE: ['PLN'],
    IKZE: ['PLN'],
    OKI: ['PLN'],
    ZWYKLE: ['PLN', 'USD', 'EUR'],
  },

  // Rynki pokazywane w rankingu na panelu (niezależnie od wariantu).
  tracked: ['US', 'EXUS', 'DEVX', 'EM', 'BONDS', 'TBILLS'],

  // Instrumenty do wyceny portfela (zakładka GEM → Mój portfel GEM). Fundusze z GPW (.PL) mają prawdziwe kursy z giełdy.
  // Pozostałe: `ref` – ETF z USA na ten sam (albo najbliższy) indeks, `usd` – cena jednostki w dolarach przy zamknięciu
  // giełdy w USA danego dnia, wyliczona z ok. 20 sesji. Z nich powstaje cena na zamknięcie giełdy funduszu (src/europa.js).
  // Gdyby aplikacja zaczęła się stale różnić od XTB, trzeba poprawić `usd`. `proxy` – rynek GEM: wycena zapasowa, według
  // indeksu. `av` – symbol w Alpha Vantage: jeśli działa, używane są rzeczywiste ceny zamknięcia.
  // `dist` – fundusz wypłaca dywidendy (pozostałe same je dokupują).
  // `isin` – instrumenty, których nie ma jeszcze w tabeli XTB (config/xtb-instrumenty.json), trafiają z nim do wyszukiwarki.
  portfolio: {
    instruments: {
      'LYPS.PL': { name: 'Amundi Core S&P 500 Swap UCITS ETF (Dist) – PLN', isin: 'LU0496786574', currency: 'PLN', proxy: 'US', dist: true },
      'CSPX.UK': { name: 'iShares Core S&P 500 UCITS ETF (Acc)', isin: 'IE00B5BMR087', currency: 'USD', proxy: 'US', ref: 'SPY', usd: ['2026-12-24', 804.2], av: 'CSPX.LON' },
      'SXR8.DE': { name: 'iShares Core S&P 500 UCITS ETF (Acc) – EUR', isin: 'IE00B5BMR087', currency: 'EUR', proxy: 'US', ref: 'SPY', usd: ['2026-12-24', 804.2], av: 'SXR8.DEX' },
      'VXUS.NL': { name: 'Vanguard FTSE All-World ex-U.S. UCITS ETF (Acc)', isin: 'IE0009A5ADV9', currency: 'EUR', proxy: 'EXUS', ref: 'ACWX', usd: ['2026-12-24', 4.608], av: 'VXUS.AMS' },
      'AWEX.DE': { name: 'Xtrackers FTSE All-World ex US UCITS ETF (Acc)', isin: 'IE000YKHGYN2', currency: 'EUR', proxy: 'EXUS', ref: 'ACWX', usd: ['2026-12-24', 9.48], av: 'AWEX.DEX' },
      'EXUS.DE': { name: 'Xtrackers MSCI World ex USA UCITS ETF 1C', isin: 'IE0006WW1TQ4', currency: 'EUR', proxy: 'DEVX', ref: 'IDEV', usd: ['2026-12-24', 44.2], av: 'EXUS.DEX' },
      'XMWX.UK': { name: 'Xtrackers MSCI World ex USA UCITS ETF 1C – GBP', isin: 'IE0006WW1TQ4', currency: 'GBP', proxy: 'DEVX', ref: 'IDEV', usd: ['2026-12-24', 44.2] },
      'EIMI.UK': { name: 'iShares Core MSCI EM IMI UCITS ETF (Acc)', isin: 'IE00BKM4GZ66', currency: 'USD', proxy: 'EM', ref: 'IEMG', usd: ['2026-12-24', 47.7], av: 'EIMI.LON' },
      'IS3N.DE': { name: 'iShares Core MSCI EM IMI UCITS ETF (Acc) – EUR', isin: 'IE00BKM4GZ66', currency: 'EUR', proxy: 'EM', ref: 'IEMG', usd: ['2026-12-24', 47.7], av: 'IS3N.DEX' },
      'IUAA.UK': { name: 'iShares US Aggregate Bond UCITS ETF (Acc)', isin: 'IE00BYXYYM63', currency: 'USD', proxy: 'BONDS', ref: 'AGG', usd: ['2026-12-24', 5.686], av: 'IUAA.LON' },
      'ZPR1.DE': { name: 'SPDR Bloomberg 1-3 Month T-Bill UCITS ETF (Acc)', isin: 'IE00BJXRT698', currency: 'USD', proxy: 'TBILLS', ref: 'BIL', usd: ['2026-12-24', 122.53] },
      'IB01.UK': { name: 'iShares $ Treasury Bond 0-1yr UCITS ETF (Acc)', isin: 'IE00BGSF1X88', currency: 'USD', proxy: 'TBILLS', ref: 'BIL', usd: ['2026-12-24', 123.17], av: 'IB01.LON' },
    },
    historyStart: '2023-01-01',
  },

  // Kryptowaluty, złoto i obligacje skarbowe do wyceny w Finansach (konto → Aktywa). Ceny publikowane przy każdej
  // aktualizacji: złoto – NBP, kryptowaluty – CoinGecko, obligacje – inflacja GUS, stopa NBP i oferta obligacjeskarbowe.pl.
  aktywa: {
    // Ile największych kryptowalut (według kapitalizacji) publikować. Zawsze ta sama lista – nie zdradza, co masz.
    kryptoTop: 100,
    // Identyfikatory CoinGecko spoza tej listy, np. ['kaspa'] (z adresu coingecko.com/pl/waluty/kaspa).
    // Uwaga: ta lista jest widoczna w repozytorium.
    kryptoDodatkowe: [],
  },

  data: {
    // Kolejność dostawców danych. Każdy wymaga darmowego klucza (README → krok 2).
    providers: ['tiingo', 'alphavantage'],
    // Rozbieżność 12M stóp zwrotu między dostawcami (pp), powyżej której pojawia się ostrzeżenie.
    crossCheckTolerancePct: 0.75,
    // Maksymalny wiek danych (dni kalendarzowe), zanim narzędzie uzna je za nieaktualne.
    maxStaleDays: 5,
  },

  notifications: {
    // Powiadomienie o nowym sygnale miesięcznym wysyłane jest zawsze.
    notifyPreviewFlip: true, // ostrzeżenie, gdy w trakcie miesiąca zmienia się wstępny sygnał
    weeklyDigestWeekday: 1, // 1 = poniedziałek, 0 = wyłączone
  },

  ai: {
    // Komentarz AI (Claude) generowany jest tylko, gdy ustawisz ANTHROPIC_API_KEY.
    model: 'claude-opus-5-6',
    effort: 'medium',
    maxWebSearches: 5,
    // 'sygnal_i_tydzien' – przy sygnale miesięcznym i w cotygodniowym podsumowaniu; 'codziennie' – przy każdym uruchomieniu.
    frequency: 'sygnal_i_tydzien',
    // Codzienna notatka rynkowa (zakładka Rynki → Przegląd): streszczenie wydarzeń, wpływ na rynki i scenariusze.
    // Sonnet wystarcza do streszczania wiadomości i kosztuje ok. połowę mniej niż Opus (orientacyjnie 3–4 USD miesięcznie).
    marketNote: { enabled: true, model: 'claude-sonnet-5-6', effort: 'medium', maxWebSearches: 4 },
  },

  // Monitor przepisów podatkowych w Polsce (zakładka Rynki → Podatki).
  taxNews: {
    maxAgeDays: 14,
    feeds: [
      {
        name: 'Google News – podatki inwestora',
        url: 'https://news.google.com/rss/search?q=(IKE+OR+IKZE+OR+%22konto+OKI%22+OR+%22Osobiste+Konto+Inwestycyjne%22+OR+%22podatek+Belki%22+OR+PIT-38+OR+%22limit+IKE%22)+when:14d&hl=pl&gl=PL&ceid=PL:pl',
      },
      {
        name: 'Google News – brokerzy',
        url: 'https://news.google.com/rss/search?q=(XTB+OR+%22mBank+eMakler%22+OR+bossa+OR+%22DM+BO%C5%9A%22)+(IKE+OR+IKZE+OR+OKI+OR+prowizja+OR+op%C5%82aty)+when:14d&hl=pl&gl=PL&ceid=PL:pl',
      },
      { name: 'Bankier.pl Finanse', url: 'https://www.bankier.pl/rss/finanse.xml' },
      { name: 'Money.pl', url: 'https://www.money.pl/rss/rss.xml' },
    ],
  },

  news: {
    maxAgeHours: 72,
    feeds: [
      { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
      { name: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
      { name: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
      { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
      { name: 'Fed', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
      { name: 'EBC', url: 'https://www.ecb.europa.eu/rss/press.html' },
      { name: 'Bankier.pl', url: 'https://www.bankier.pl/rss/wiadomosci.xml' },
      { name: 'Bankier.pl Giełda', url: 'https://www.bankier.pl/rss/gielda.xml' },
      { name: 'Parkiet', url: 'https://www.parkiet.com/rss_main' },
      { name: 'Puls Biznesu', url: 'https://www.pb.pl/rss/najnowsze.xml' },
      { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114' },
      { name: 'MarketWatch Market Pulse', url: 'https://feeds.content.dowjones.io/public/rss/mw_marketpulse' },
      {
        name: 'Google News',
        url: 'https://news.google.com/rss/search?q=(stocks+OR+markets)+(geopolitics+OR+war+OR+sanctions+OR+tariffs+OR+election)+when:3d&hl=en-US&gl=US&ceid=US:en',
      },
      {
        name: 'Google News PL',
        url: 'https://news.google.com/rss/search?q=(gie%C5%82da+OR+rynki)+(geopolityka+OR+wojna+OR+c%C5%82a+OR+wybory)+when:3d&hl=pl&gl=PL&ceid=PL:pl',
      },
    ],
  },
};
