# GEM Monitor · XTB

Narzędzie, które codziennie analizuje rynki według strategii **Global Equity Momentum (GEM)** i mówi, w który rynek inwestować, z dokładnym tickerem ETF-u dostępnego w **XTB**. Pokazuje też, dlaczego warto teraz wybrać ten instrument, i śledzi wiadomości polityczne, geopolityczne oraz wskaźniki ryzyka. Działa samo w chmurze (GitHub Actions). Wyniki widzisz w panelu na telefonie i dostajesz w powiadomieniach.

📄 **Dogłębna analiza strategii i wyniki historyczne: [ANALIZA_GEM.md](ANALIZA_GEM.md)**
🧾 **Strategia podatkowa dla polskiego rezydenta (IKE, IKZE, OKI, konto zwykłe, wybór brokera): [PODATKI_STRATEGIA.md](PODATKI_STRATEGIA.md)**
💳 **Dziennik finansowy offline (wydatki, kategorie, raporty, Apple Pay, wyciągi CSV): [FINANSE.md](FINANSE.md)**

> To nie jest porada inwestycyjna. Narzędzie mechanicznie realizuje opublikowaną strategię na Twoich ustawieniach. Decyzje i ich skutki podatkowe należą do Ciebie.

## Co dostajesz

Aplikacja ma trzy części (menu na dole ekranu): **GEM** – strategia i jej portfel, **Finanse** – Twoje pieniądze (konta, wydatki, inwestycje, PPE), **Rynki** – co się dzieje na świecie, wyszukiwarka instrumentów i podatki. Stronę, która otwiera się na starcie, wybierzesz w Ustawieniach (koło zębate) albo w Finansach (Więcej → Kopia i opcje).

Po włączeniu aplikacji majątek, salda, przychody i inwestycje są **zakryte**, więc możesz komuś pokazać ekran. Odkrywa je jedno dotknięcie ikony oka, a całą opcję wyłączysz w ustawieniach. Szczegóły: [Zakrywanie kwot](FINANSE.md#zakrywanie-kwot).

- **GEM → Sygnał:**
  - sygnał miesięczny dzień po ostatniej sesji miesiąca, np. „BEZ ZMIAN: trzymaj LYPS.PL” albo „ZMIANA: sprzedaj LYPS.PL, kup IUAA.UK”, z nazwą ETF-u, ISIN, giełdą, walutą i uzasadnieniem opartym na liczbach;
  - podgląd w trakcie miesiąca, w czasie sesji w USA liczony z bieżących kursów: ostrzeżenie, gdy wstępny sygnał zaczyna wskazywać inny rynek (po ostatniej sesji miesiąca liczy dokładnie to, co sygnał następnego dnia);
  - ranking rynków, historia sygnałów i wyniki strategii od 1991 r.;
  - który fundusz na którym koncie: na IKE i IKZE w XTB (rachunek tylko w złotówkach) akcje USA kupujesz w PLN, bez przewalutowania (LYPS.PL), a na koncie zwykłym CSPX.UK w USD albo SXR8.DE w EUR;
  - komentarz AI (opcjonalnie): Claude z wyszukiwaniem w sieci opisuje kontekst sygnału i ryzyka do obserwowania.
- **GEM → Mój portfel GEM:**
  - na górze: **ile masz na koncie** (np. na IKE), ile z tego jest w ETF-ach, a ile w wolnych środkach, suma wpłat, zysk i limit; gdy w historii brakuje wpłaty albo zakupu, aplikacja to pokaże i poda kwotę;
  - **jeden zysk w każdym miejscu**: na górze, w tabeli „Co jest na koncie” (wiersz „Razem”) i pod wykresem całej historii jest ta sama kwota, a tabela pokazuje, z czego się składa;
  - **Zgraj z XTB**: przepisujesz z XTB wolne środki, pozostały limit wpłat, liczbę jednostek i wartość funduszu, a aplikacja mówi, której wpłaty albo zakupu brakuje we wpisach, dopisuje je po zapisaniu i poprawia cenę funduszu; transakcje, które zapiszesz później tego samego dnia, dolicza do przepisanej kwoty;
  - dziennik wpłat, zakupów, sprzedaży i wycen dla kont IKE, IKZE, OKI i zwykłego;
  - wycena w złotych po bieżących kursach, odświeżana w ciągu dnia; na IKE, IKZE i OKI wartość funduszu w obcej walucie jest po odjęciu 0,5%, które XTB pobierze za przewalutowanie przy sprzedaży – tak samo pokazuje ją XTB, a od funduszu w złotówkach (LYPS.PL) nic nie jest odejmowane (zob. [Jak często odświeżają się dane](#jak-często-odświeżają-się-dane));
  - ostrzeżenie „Zanim kupisz”, gdy tuż przed decyzją podgląd wskazuje inny rynek niż obecny sygnał;
  - wykres zwrotu z dowolnym zakresem dat (przyciski, daty od–do, a na komputerze także przeciągnięcie myszą), porównanie z modelem GEM i S&P 500;
  - zysk do PIT-38 liczony według przepisów i podpowiedzi realizacji strat;
  - limity IKE i IKZE oraz eksport danych do pliku.
- **Rynki → Przegląd** – zob. [Przegląd rynku i notatka](#przegląd-rynku-i-notatka):
  - codzienna **notatka rynkowa**: co się dzieje na świecie, jak to zwykle wpływa na rynki, najbliższe dni i co z tego wynika dla inwestora długoterminowego (z reguł aplikacji, a z kluczem `ANTHROPIC_API_KEY` – pisana przez AI z wyszukiwaniem najnowszych wiadomości i scenariuszami);
  - **termometr nastroju** (defensywne – ostrożne – neutralne – sprzyjające) z wyjaśnieniem, które wskaźniki o nim decydują;
  - **rynki świata**: S&P 500, Nasdaq, Europa, Japonia, rynki wschodzące, WIG20, WIG, mWIG40, sWIG80, obligacje (USA i Polska), złoto, ropa, bitcoin, kursy złotego – zmiana dzienna, tygodniowa, miesięczna, od początku roku i trend;
  - **najbliższe wydarzenia**: decyzje Fed, EBC i RPP, dane z rynku pracy w USA, inflacja w Polsce, nowy sygnał GEM;
  - **statystyka**: co zwykle działo się z S&P 500 w kolejnym tygodniu, miesiącu i kwartale w podobnych warunkach od 1993 r.;
  - wskaźniki ryzyka (VIX, spready kredytowe, krzywa rentowności, niepewność polityczna, dolar, ropa, USD/PLN) i wiadomości z kilkunastu źródeł.
- **Rynki → Instrumenty:**
  - **biblioteka instrumentów XTB**: wyszukiwarka wszystkich ok. 9 000 akcji i ETF/ETN/ETC z oferty XTB (nazwa, symbol albo ISIN) z automatyczną wyceną – zob. [Biblioteka instrumentów XTB](#biblioteka-instrumentów-xtb);
  - **fundusze ING TFI** (PPE, PPK, IKE): porównanie wycen i stóp zwrotu w wybranej kategorii jednostek – zob. [Fundusze ING TFI (PPE)](#fundusze-ing-tfi-ppe);
  - **obligacje skarbowe**: bieżąca oferta (oprocentowanie w 1. roku, marża, opłaty) z inflacją GUS i stopą referencyjną NBP, **złoto** (cena NBP za gram, monety i sztabki) i **kryptowaluty** (100 największych, kursy w złotych) – zob. [Obligacje skarbowe, złoto i kryptowaluty](#obligacje-skarbowe-złoto-i-kryptowaluty).
- **Rynki → Podatki:**
  - plan wpłat (IKZE → IKE → OKI → konto zwykłe) ze zwrotem z IKZE;
  - porównanie kosztów brokerów;
  - kalendarz i przypomnienia;
  - monitor zmian w przepisach (wiadomości oraz comiesięczny raport AI).
- **Finanse (offline):**
  - dziennik wydatków i przychodów: konta, własne kategorie, budżety, reguły;
  - przegląd jak w aplikacji Money Manager: dzień, tydzień, miesiąc, rok albo dowolny okres, wykres kategorii;
  - kalendarz (w zakładce Operacje): wydatki dzień po dniu, jedno dotknięcie pokazuje operacje z danego dnia;
  - stałe przelewy i dochody (pensja, czynsz, subskrypcje), zapisywane automatycznie albo po zatwierdzeniu;
  - karty kredytowe: zadłużenie jako saldo ujemne, limit, termin, oprocentowanie, minimalna spłata i spłata z wybranego konta;
  - **kredyty i pożyczki**: oprocentowanie stałe, zmienne (WIBOR/WIRON + marża) albo 0%, raty równe lub malejące, karencja, prowizja, ubezpieczenie, harmonogram, RRSO, całkowity koszt, zmiany oprocentowania, nadpłaty z symulacją (krótszy okres albo niższa rata) i raty zapisywane w dzienniku (kapitał jako przelew, odsetki jako wydatek);
  - **przelew na IKE/IKZE/OKI**: konto powiązane z portfelem GEM – przelew zapisuje się w dzienniku i jako wpłata w portfelu GEM (limit), a konto pokazuje ETF-y i wolne środki; całe konto liczy się do majątku i do inwestycji;
  - konta w złotych, euro, dolarach, funtach i frankach – przeliczane na złote po kursie średnim NBP;
  - konto inwestycyjne z aktywami: dowolny instrument z oferty XTB (wycena automatyczna, gdy jest darmowe źródło notowań), fundusz ING TFI z PPE (wycena jednostki z ING TFI), **obligacje skarbowe** (EDO, COI, ROS, ROD, TOS, DOR, ROR, OTS – wartość z odsetkami według list emisyjnych, wypłaty odsetek i wykup zapisywane same, kwota na rękę przy wcześniejszym wykupie), **złoto** (monety i sztabki, cena NBP), **kryptowaluty** (kurs z CoinGecko) albo inne aktywo z wyceną ręczną;
  - przy każdym koncie inwestycyjnym i każdej pozycji: **ile zainwestowano, ile to jest warte i jaki jest zysk** (w złotych i procentach, z efektem kursu walut), a w podsumowaniu majątku – łączny zysk z inwestycji; pozycje można wpisać ze średnią ceną (bez całej historii transakcji), a **Zgraj z XTB** wyrównuje wartość, zysk i gotówkę do liczb przepisanych z aplikacji XTB;
  - **plany inwestycyjne**: wpłata dzielona procentowo na kilka ETF-ów, funduszy albo kryptowalut (jak plany w XTB i alokacja w PPE), także cyklicznie i automatycznie; udział 0% dla instrumentów bez wpłat, zakup z wolnej gotówki na koncie (np. po przelewie z banku na konto w euro albo po składce PPE zapisanej jako przychód), historia wpłat i naprawa wpłat, które pobrały pieniądze drugi raz albo są wpisane dwa razy;
  - tabela porównania kategorii z poprzednim miesiącem (bieżący miesiąc z tymi samymi dniami poprzedniego): dotknięcie kwoty pokazuje dymek z wydatkami, z których się składa;
  - **cele finansowe** (np. samochód): ile odkładać co miesiąc, gdzie trzymać pieniądze zależnie od terminu (konto oszczędnościowe, obligacje skarbowe z bieżącej oferty, przy długim terminie część w ETF-ach), poduszka finansowa i ile dalej inwestować – liczone z Twoich średnich; cele w prognozie majątku;
  - **pożyczone komuś**: konto z kwotą do zwrotu, terminem i przypomnieniem, liczone do majątku (przelew z konta przy pożyczce, przycisk „Zwrot”);
  - zakładka **Majątek**: majątek dzień po dniu – całkowity i zarobiony (bez zysków z inwestycji; odstęp pokazuje, ile dało inwestowanie) albo wartość inwestycji i wpłacone pieniądze, z dzienną analizą (dziś, miesiąc, rok) i krótką prognozą; majątek netto miesiąc po miesiącu (gotówka, inwestycje, długi), skąd bierze się przyrost (odłożone z dochodów, wynik inwestycji, wpłaty pracodawcy), stopa oszczędności i poduszka finansowa, struktura majątku oraz **prognoza** na 1–30 lat z wariantem ostrożnym i optymistycznym, liczona z Twojej historii i nawyków (założenia można zmienić);
  - dokumenty offline (paski płacowe, paragony, umowy) przy operacjach i w osobnej zakładce;
  - usuwanie i zmiany zawsze z potwierdzeniem i przyciskiem „Cofnij”;
  - **widżet na ekran początkowy iPhone'a** (przez aplikację Skróty): kwota i kategoria wpisane bez otwierania dziennika – instrukcja w [FINANSE.md](FINANSE.md#widżet-wydatki-z-ekranu-początkowego);
  - import z aplikacji Money Manager (plik .mmbackup) z łączeniem kont i kategorii, płatności Apple Pay przez Skróty (karta → konto, zapis dwuetapowy – płatność nie ginie, nawet gdy okno z kategoriami się nie pokaże) i wyciągi CSV z banku;
  - strona ma zablokowaną sieć, więc dane zostają na urządzeniu.
- **Bezpieczniki:**
  - bez kompletnych i aktualnych danych sygnał nie powstaje, a Ty dostajesz komunikat o problemie;
  - gdy dodasz klucz Alpha Vantage, sygnał jest porównywany z drugim, niezależnym źródłem danych;
  - ponad 200 testów automatycznych.

| Rola | ETF w XTB | Waluta |
|---|---|---|
| Akcje USA – IKE, IKZE, OKI | **LYPS.PL** – Amundi Core S&P 500 Swap UCITS ETF (Dist), na GPW jako ETFSP500 | PLN |
| Akcje USA – konto zwykłe | **CSPX.UK** / **SXR8.DE** – iShares Core S&P 500 UCITS ETF (Acc) | USD / EUR |
| Akcje poza USA | **VXUS.NL** – Vanguard FTSE All-World ex-U.S. UCITS ETF (Acc) | EUR |
| Obligacje USA | **IUAA.UK** – iShares US Aggregate Bond UCITS ETF (Acc) | USD |
| Bony skarbowe USA | **ZPR1.DE** – SPDR Bloomberg 1-3 Month T-Bill UCITS ETF (Acc) | USD |
| Rynki rozwinięte / wschodzące (wariant rozszerzony) | **EXUS.DE** – Xtrackers MSCI World ex USA / **EIMI.UK** – iShares Core MSCI EM IMI | EUR / USD |

Dlaczego akurat te fundusze i ile to daje: [ANALIZA_GEM.md, rozdział 5](ANALIZA_GEM.md#5-implementacja-w-xtb).

## Jak często odświeżają się dane

| Co | Kiedy |
|---|---|
| Sygnał GEM, notatka rynkowa, historia cen | raz dziennie w dni robocze, rano (pierwsza aktualizacja po 7:00, a latem po 8:00), a po ostatniej sesji miesiąca także w weekend |
| Podgląd sygnału na dziś | w czasie sesji w USA (zwykle od 15:30 do 22:00) mniej więcej co pół godziny, potem według ceny zamknięcia |
| Kursy GPW i NewConnect (z opóźnieniem 15 minut), ETF-y i akcje z USA, wyceny ING TFI | w dni robocze mniej więcej co pół godziny, gdy działa dana giełda |
| ETF-y z Xetry, Amsterdamu, Paryża i Londynu (szacunek) | w dni robocze od 15:30 mniej więcej co pół godziny, a po 17:35 cena na zamknięcie giełdy |
| Bieżące kursy walut (do wyceny portfela GEM) | przy każdym odświeżeniu kursów |
| Kursy walut i cena złota z NBP | w dni robocze ok. 12:00 |
| Kryptowaluty | w dni robocze mniej więcej co pół godziny, w nocy i w weekend co ok. 4 godziny |

Otwarta aplikacja wczytuje nowe kursy sama (przy otwarciu, po powrocie do niej i co 10 minut), a przycisk **Odśwież** robi to od razu. Obok widać, z której godziny są kursy. ETF-y z Xetry, Amsterdamu, Paryża i Londynu są wyceniane według amerykańskiego ETF-u na ten sam indeks, więc w ciągu dnia zmieniają się dopiero od 15:30, gdy otwiera się giełda w USA. Rano widać jeszcze szacunek z ostatniego zamknięcia w USA. Kursy z sesji służą do wyceny i do podglądu sygnału, a sam sygnał powstaje wyłącznie z cen zamknięcia.

**Nowy sygnał** pojawia się zwykle rano po ostatniej sesji miesiąca. Gdy miesiąc kończy się w piątek, przychodzi w sobotę. Aplikacja liczy go dopiero wtedy, gdy ma kursy z tej sesji dla wszystkich rynków, które o nim decydują. Jeśli któregoś brakuje, sprawdza ponownie mniej więcej co 2 godziny, także w weekend. Do tego czasu strona GEM pokazuje na górze ostrzeżenie, że widzisz jeszcze poprzedni sygnał.

**Zegar aktualizacji.** Harmonogram GitHuba potrafi spóźnić się o kilka godzin albo nie ruszyć wcale, dlatego aktualizacje na niego nie czekają. Każda włącza na GitHubie zegar, który odlicza 30 minut i uruchamia następną (ustawiasz go raz, w kroku 6). Gdy GitHub ma awarię, zegar ponawia próby przez kilka godzin. Harmonogram zostaje w zapasie i wznawia aktualizacje, gdyby zegar się zatrzymał. Świeże dane na żądanie: *Actions → GEM Monitor → Run workflow*.

## Wdrożenie krok po kroku (ok. 30 minut, bez programowania)

### Krok 1. Repozytorium na GitHubie

1. Załóż darmowe konto na [github.com](https://github.com), jeśli jeszcze go nie masz.
2. Kliknij **New repository**. Nazwa: np. `gem-monitor`, widoczność: **Public** (darmowy panel GitHub Pages wymaga repozytorium publicznego; zob. „Prywatność” niżej). Kliknij **Create repository**.
3. Wgraj pliki z tego folderu. Najprościej przez [GitHub Desktop](https://desktop.github.com): *File → Add local repository*, wskaż ten folder, a potem *Publish*. Możesz też przeciągnąć pliki na stronie repozytorium (*uploading an existing file*). **Nie wgrywaj pliku `.env`** (zawiera Twoje klucze) ani folderu `node_modules`. Upewnij się, że trafił tam folder `.github`.

### Krok 2. Klucz do danych rynkowych (darmowy)

- **Tiingo** (zalecane): załóż konto na [tiingo.com](https://www.tiingo.com), wejdź w *Account → API → Token* i skopiuj token.
- **Alpha Vantage** (opcjonalnie, jako drugie źródło do kontroli danych): pobierz klucz na [alphavantage.co/support/#api-key](https://www.alphavantage.co/support/#api-key).

### Krok 3. Powiadomienia na telefon (wybierz jedno lub oba)

**A. ntfy (najprostsze, bez zakładania konta)**
1. Zainstaluj aplikację **ntfy** (Google Play / App Store).
2. Stuknij **+** → *Subscribe to topic* i wpisz długą, losową nazwę, np. `gem-xtb-7f3k9q2m1x`. Ta nazwa działa jak hasło: kto ją zna, ten czyta powiadomienia.

**B. Telegram**
1. W Telegramie napisz do **@BotFather** → `/newbot` → podaj nazwę. Dostaniesz **token** bota.
2. Napisz do swojego nowego bota `/start`.
3. Odczytaj **chat ID**. Otwórz w przeglądarce `https://api.telegram.org/bot<TOKEN>/getUpdates` i znajdź `"chat":{"id":123456789`. Możesz też uruchomić lokalnie `node src/cli.js telegram-chat-id`.

### Krok 4. Sekrety w GitHubie

W repozytorium otwórz **Settings → Secrets and variables → Actions → New repository secret** i dodaj:

| Nazwa | Wartość | Wymagane |
|---|---|---|
| `TIINGO_API_KEY` | token z Tiingo | tak (albo `ALPHAVANTAGE_API_KEY`) |
| `ALPHAVANTAGE_API_KEY` | klucz Alpha Vantage | nie, ale zalecane do kontroli danych |
| `NTFY_TOPIC` | nazwa tematu z kroku 3A | jeden z kanałów |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | z kroku 3B | jeden z kanałów |
| `ANTHROPIC_API_KEY` | klucz z [console.anthropic.com](https://console.anthropic.com) | nie – tylko dla notatki rynkowej AI i komentarza AI |
| `COINGECKO_API_KEY` | darmowy klucz Demo z [coingecko.com/en/api](https://www.coingecko.com/en/api/pricing) | nie – kursy kryptowalut działają też bez niego; z kluczem pobieranie jest stabilniejsze |

### Krok 5. Panel WWW (GitHub Pages)

**Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder: `/docs` → Save.**
Panel będzie pod adresem `https://<twój-login>.github.io/gem-monitor/`.

### Krok 6. Zegar aktualizacji

1. Otwórz **Settings → Environments → New environment**.
2. Wpisz nazwę `zegar` i kliknij **Configure environment**.
3. Zaznacz **Wait timer**, wpisz `30` i kliknij **Save protection rules**.

Dzięki temu następna aktualizacja rusza 30 minut po poprzedniej. Bez tego kroku aplikacja też działa, ale czeka na harmonogram GitHuba, a ten bywa mocno spóźniony.

### Krok 7. Pierwsze uruchomienie

Otwórz **Actions → GEM Monitor → Run workflow** (pola w okienku zostaw puste). Po 1–2 minutach dostaniesz powiadomienie z aktualnym sygnałem, a panel się zaktualizuje. Od tej pory narzędzie uruchamia się samo: raz dziennie robi pełną aktualizację, a potem odświeża kursy (zob. [Jak często odświeżają się dane](#jak-często-odświeżają-się-dane)). W zakładce *Actions* będzie wtedy widać **Zegar aktualizacji** w stanie „Waiting”, czyli odliczanie do następnej.

Pełna aktualizacja rusza też sama po każdym wysłaniu zmian w kodzie na GitHub. Ta z kroku 1 kończy się błędem, bo nie ma jeszcze kluczy – możesz ją pominąć.

Jeśli krok „Zapis panelu” zgłasza błąd uprawnień: **Settings → Actions → General → Workflow permissions → Read and write permissions → Save**.

### Krok 8. Ikona na telefonie

Otwórz adres panelu w telefonie:
- **iPhone (Safari):** *Udostępnij → Do ekranu początkowego*.
- **Android (Chrome):** *⋮ → Dodaj do ekranu głównego*.

Panel otwiera się wtedy jak aplikacja.

### Krok 9 (opcjonalnie). Ten sam portfel na telefonie i komputerze

Dziennik transakcji zapisuje się w przeglądarce, w której go prowadzisz. Aby mieć te same dane na kilku urządzeniach, możesz je synchronizować przez **prywatne** repozytorium GitHub:

1. Utwórz nowe repozytorium, np. `gem-dane`, i ustaw je jako **Private**. Repozytorium z aplikacją jest publiczne, więc danych o portfelu nie trzymaj w nim.
2. Utwórz token: *Settings (profil) → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*.
   - Repository access: *Only select repositories → gem-dane*.
   - Permissions: *Contents → Read and write*.
3. W aplikacji stuknij ⚙️ → *Synchronizacja między urządzeniami*. Wpisz `login/gem-dane` i token, a potem zapisz. Zrób to samo na drugim urządzeniu.

Token zostaje tylko w przeglądarce i daje dostęp wyłącznie do tego jednego repozytorium. Bez synchronizacji rób czasem kopię: *GEM → Mój portfel GEM → Twoje dane → Eksportuj kopię*.

## Jak czytać powiadomienia

| Wiadomość | Kiedy | Co zrobić |
|---|---|---|
| 📊 **Sygnał na [miesiąc]** | dzień po ostatniej sesji miesiąca, rano (także w weekend) | **Na jej podstawie działasz.** „BEZ ZMIAN”: nic nie robisz. „ZMIANA”: sprzedajesz stary ETF i kupujesz nowy na pierwszej sesji miesiąca. |
| 📊 **Poprawiony sygnał na [miesiąc]** | rzadko: gdy dane z końca miesiąca zmieniły się po wysłaniu sygnału i teraz wskazują inny rynek | Kieruj się nowszą wiadomością. Jeśli masz już fundusz z poprzedniej, zamień go. |
| ⏳ **Sygnał na [miesiąc] się opóźnia** | gdy drugiego dnia nadal brakuje kursów z ostatniej sesji | Nic. Zostań przy obecnym funduszu, sygnał przyjdzie w osobnej wiadomości. |
| ⚠️ **Zmienił się wstępny sygnał** | w trakcie miesiąca | Nic. To uprzedzenie, że na koniec miesiąca sygnał może się zmienić. |
| 🗞️ **Podsumowanie tygodnia** | poniedziałek | Przegląd ryzyka i wiadomości. |
| ❗ **Problem z danymi** | gdy dane są niepełne lub nieaktualne | Nie podejmuj decyzji, dopóki nie przyjdzie poprawny sygnał. |
| 🗓️ **Przypomnienie** | terminy podatkowe (limity IKE/IKZE, PIT-38, realizacja strat) | Zajrzyj do zakładki Rynki → Podatki. |
| 📜 **Zmiany dla inwestorów** | ważne wiadomości o IKE, IKZE, OKI, podatku Belki | Sprawdź, czy dotyczą Twoich kont. |

## Konfiguracja

Wszystkie ustawienia są w [config/gem.config.js](config/gem.config.js), z opisem każdej opcji. Najważniejsze:

| Opcja | Domyślnie | Opis |
|---|---|---|
| `variant` | `klasyczny` | `klasyczny` (USA kontra reszta świata, jak w oryginale) albo `rozszerzony` (USA, rynki rozwinięte, rynki wschodzące) |
| `safeAssetRule` | `obligacje` | `lepsze_z_obligacji_i_bonow` chroni przed scenariuszem z 2022 r., gdy obligacje traciły |
| `switchBufferPct` | `0` | np. `2` ogranicza częste zmiany (warto rozważyć na IKE, gdzie każda zmiana kosztuje ok. 1% na przewalutowaniu) |
| `assets.*.xtb` | ETF-y z tabeli wyżej | tu zmienisz instrument, jeśli XTB zmieni ofertę |

Zanim cokolwiek zmienisz, przeczytaj [ANALIZA_GEM.md](ANALIZA_GEM.md), rozdz. 8.

Parametry podatkowe (limity, OKI, opłaty brokerów, kalendarz) są w [config/podatki.js](config/podatki.js). Każdy ma źródło i status („oficjalne”, „prognoza”, „do weryfikacji”). Narzędzie ostrzeże Cię, gdy raport AI wykryje rozbieżność z aktualnymi przepisami, ale wartości zmieniasz sam.

## Biblioteka instrumentów XTB

Katalog [config/xtb-instrumenty.json](config/xtb-instrumenty.json) zawiera wszystkie akcje oraz ETF-y, ETN i ETC z oferty XTB (ok. 7 000 akcji i 2 000 funduszy z 18 giełd), przepisane z oficjalnej tabeli specyfikacji instrumentów XTB. Wyszukasz je w zakładce **Rynki → Instrumenty**, w oknie transakcji portfela GEM oraz w Finansach (konto inwestycyjne → **Aktywa** → **+ Instrument z XTB**) – po nazwie, symbolu albo ISIN.

Skąd aplikacja bierze ceny (kiedy: [Jak często odświeżają się dane](#jak-często-odświeżają-się-dane)):

| Instrumenty | Źródło ceny | Dokładność |
|---|---|---|
| Akcje, ETF-y, ETC i ETN z GPW (ok. 420, w tym LYPS.PL ze strategii GEM) i NewConnect (ok. 290) | oficjalne archiwum notowań GPW, a w czasie sesji tabele notowań GPW i NewConnect | ostatni kurs z opóźnieniem 15 minut, po sesji kurs zamknięcia; sesje pominięte przez spóźnioną aktualizację są pobierane przy następnej |
| Pozostałe ETF-y strategii GEM (VXUS.NL, EXUS.DE, CSPX.UK, IUAA.UK, ZPR1.DE…) | cena na zamknięciu giełdy funduszu, policzona z kursu amerykańskiego ETF-u na ten sam indeks i kursu waluty z tej samej godziny (Tiingo); z kluczem Alpha Vantage także prawdziwe kursy zamknięcia części z nich | przybliżona: różnica od kursu z giełdy to zwykle mniej niż 0,3% (sprawdzone na 20 sesjach z listopada i grudnia 2026 r.) |
| ETF-y UCITS na popularne indeksy (ok. 450, np. VWCE, IWDA, SXR8, VUAA, CNDX, złoto, obligacje USA) | zmiana amerykańskiego ETF-u na ten sam indeks (Tiingo) między zamknięciami giełdy funduszu, przeliczona na jego walutę kursem z tej samej godziny | przybliżona (oznaczona „≈”) – od kursu przepisanego z XTB albo ceny zakupu; cena z zamknięcia różni się od prawdziwej średnio o ok. 0,1% (sprawdzone na kursach z listopada i grudnia 2026 r.) |
| Akcje i ETF-y z USA | Tiingo – po dopisaniu symbolu do [config/obserwowane.txt](config/obserwowane.txt) (do 20 symboli) | kurs zamknięcia, w czasie sesji bieżący |
| Pozostałe (np. akcje z Frankfurtu, Paryża, Londynu) | brak darmowego źródła | wycena ręczna |

- **Ceny ETF-ów strategii** liczą się od znanej ceny każdego funduszu (pole `usd` w [config/gem.config.js](config/gem.config.js)). Gdyby aplikacja zaczęła stale różnić się od XTB, przepisz wartość funduszu w **Zgraj z XTB** po 18:00 – cena poprawi się także na następne dni. Wartość funduszu z kursem z GPW (LYPS.PL) przepisana z XTB zostaje do następnego kursu.
- **Lista obserwowanych** to zwykły plik tekstowy: jeden symbol XTB w wierszu (np. `AAPL.US`). Edytujesz go na GitHubie (link w karcie Instrumenty XTB), a ceny pojawiają się od następnej aktualizacji. Plik jest publiczny jak całe repozytorium – widać w nim tylko symbole, nigdy ilości ani kwoty.
- **Odświeżenie katalogu**, gdy XTB opublikuje nową tabelę (kilka razy w roku): pobierz PDF ze strony XTB i uruchom `node tools/xtb-katalog.mjs <plik.pdf> <data obowiązywania>` (instrukcja w nagłówku pliku). Codzienna aktualizacja nie potrzebuje do tego żadnych dodatkowych pakietów.
- Strona Finanse wczytuje ceny z pliku aplikacji `data/notowania.js` (to zwykłe pobranie pliku z tej samej strony), więc blokada sieci i prywatność dziennika zostają bez zmian.

## Fundusze ING TFI (PPE)

Pracownicze programy emerytalne w ING prowadzi **ING TFI** (dawniej NN Investment Partners i Goldman Sachs TFI). W PPE dostępnych jest 29 funduszy (akcji, mieszanych, obligacji, cyklu życia „Perspektywa” i innych) w kategoriach jednostek dla PPE: **E, F, S, T albo W** – kategorię wyznacza umowa Twojego pracodawcy i widać ją w serwisie ING TFI24 przy nazwie funduszu. Każda kategoria ma inną cenę jednostki (inne opłaty), dlatego aplikacja zapisuje wszystkie.

- **Skąd dane:** w dni robocze, kilka razy dziennie, automat odwiedza publiczną stronę notowań [ingtfi.pl/notowania-funduszy](https://www.ingtfi.pl/notowania-funduszy) – tak jak przeglądarka – i pobiera z niej wyceny wszystkich funduszy (46) we wszystkich kategoriach. Za pierwszym razem uzupełnia historię z końców miesięcy z ostatnich 3 lat. Wynik trafia do pliku `data/fundusze.js`. Jeśli ING TFI zmieni zasady strony, aplikacja zostawi ostatnie wyceny i pokaże ostrzeżenie w logu Actions.
- **Śledzenie zysku z PPE:** Finanse → konto inwestycyjne (np. „PPE ING”) → **Aktywa** → **+ Fundusz ING TFI (PPE)** → wybierz fundusz i kategorię, wpisz **liczbę jednostek** i **sumę wpłat** (obie liczby są w ING TFI24). Aplikacja pokaże wartość według najnowszej wyceny jednostki i zysk w złotych i procentach.
- **Porównanie funduszy:** Rynki → Instrumenty → **Fundusze ING TFI** – wycena jednostki i stopy zwrotu (miesiąc, 12 miesięcy, od początku roku, 5 lat) w wybranej kategorii.

## Obligacje skarbowe, złoto i kryptowaluty

Trzy rodzaje inwestycji dostępne dla każdego – obok akcji, ETF-ów i funduszy – z bieżącą wyceną w Finansach (konto inwestycyjne → **Aktywa**). Wszystkie dane pobiera GitHub Actions i zapisuje w plikach aplikacji (`data/obligacje.js`, `data/zloto.js`, `data/krypto.js`); strona Finansów tylko je wczytuje – Twoje obligacje, monety czy kryptowaluty nigdzie nie trafiają.

- **Obligacje skarbowe (oszczędnościowe):**
  - **skąd dane:** inflacja z GUS (plik „Miesięczne wskaźniki cen towarów i usług konsumpcyjnych od 1982 roku”), stopa referencyjna NBP (archiwum i bieżąca tabela stóp) oraz bieżąca oferta z [obligacjeskarbowe.pl](https://www.obligacjeskarbowe.pl/) – oprocentowanie w 1. okresie, marża, opłata za wcześniejszy wykup i cena zamiany. Parametry każdej nowej emisji aplikacja zapisuje sama (od listopada 2026);
  - **jak liczona jest wartość:** według wzorów z list emisyjnych Ministra Finansów – od 2. roku oprocentowanie COI, ROS, EDO i ROD to inflacja ogłoszona przez GUS w miesiącu przed początkiem okresu + marża (przy deflacji sama marża), a ROR i DOR – stopa referencyjna NBP z 10. dnia roboczego przed początkiem miesiąca + marża. EDO, ROS, ROD i TOS dopisują odsetki co rok, COI wypłaca je co rok, a ROR i DOR co miesiąc. Wynik sprawdzono na przykładzie z obligacjeskarbowe.pl (EDO, wcześniejszy wykup: 101,75 zł co do grosza);
  - **co widzisz:** wartość z narosłymi odsetkami, oprocentowanie w bieżącym okresie, wypłacone odsetki, najbliższą wypłatę, datę wykupu i **ile dostaniesz na rękę przy wcześniejszym wykupie** (po opłacie i 19% podatku; na IKE/IKZE bez nich);
  - **wypłaty same w dzienniku:** odsetki z COI, ROR i DOR oraz kwota z wykupu zapisują się na wybranym koncie (np. konto w PKO) jako przychód „Odsetki z obligacji”, po podatku – od dnia dodania obligacji do aplikacji;
  - **starsze serie:** dla obligacji kupionych przed listopadem 2026 wpisz raz oprocentowanie w 1. roku i marżę (są w serwisie obligacji PKO → Moje obligacje albo w liście emisyjnym).
- **Złoto:** cena 1 g złota w próbie 1000 z NBP (dni robocze, historia od 2013 r.). Wybierasz wyrób – monetę bulionową 1 oz (Krugerrand, Filharmonik, Maple Leaf, Orzeł Bielik…), 1/2, 1/4, 1/10 oz, sztabkę 1 g – 1 kg albo dowolny wyrób z masą i próbą – liczbę sztuk i cenę zakupu. To cena referencyjna: mennice skupują zwykle kilka procent taniej.
- **Kryptowaluty:** kursy w złotych 100 największych kryptowalut z CoinGecko (w dni robocze co pół godziny, w nocy i w weekend co ok. 4 godziny; historia z ostatniego roku uzupełniana stopniowo). Lista jest zawsze ta sama, więc z repozytorium nie wynika, co masz. Kryptowalutę spoza listy dopiszesz w `config/gem.config.js` (`aktywa.kryptoDodatkowe` – ta lista jest widoczna w repozytorium) albo dodasz jako „Inne aktywo”. Darmowy klucz `COINGECKO_API_KEY` jest opcjonalny.
- **Rynki → Instrumenty** pokazuje bieżącą ofertę obligacji (z szacunkiem oprocentowania od 2. roku przy obecnej inflacji), cenę złota ze zmianami i tabelę kryptowalut.

## Przegląd rynku i notatka

Zakładka **Rynki → Przegląd** zbiera dane ze świata w każdy dzień roboczy (przed otwarciem giełd w Europie):

| Co | Źródło |
|---|---|
| S&P 500, Nasdaq, rentowności obligacji USA (2 i 10 lat), ropa Brent, EUR/USD | FRED (Bank Rezerwy Federalnej w St. Louis) |
| Europa, Japonia, rynki wschodzące, akcje świata, małe spółki USA, obligacje USA 20+, złoto, bitcoin | ETF-y z USA (Tiingo – ten sam klucz co dla GEM) |
| WIG20, WIG, mWIG40, sWIG80, indeks obligacji skarbowych TBSP | archiwum notowań GPW |
| EUR/PLN, USD/PLN | NBP |
| Wiadomości | kanały RSS: BBC, CNBC, MarketWatch, Al Jazeera, Fed, EBC, Bankier.pl, Parkiet, Puls Biznesu, Google News |
| Decyzje banków centralnych | [config/kalendarz.js](config/kalendarz.js) – terminy Fed, EBC i RPP z oficjalnych terminarzy (uzupełnij kolejny rok, gdy banki je opublikują; aplikacja przypomni) |

Z tych danych powstają:
- **Notatka rynkowa** – podsumowanie tygodnia, najważniejsze tematy z wiadomości z wyjaśnieniem, jak zwykle wpływają na rynki, największe zmiany, najbliższe wydarzenia i wnioski: co mówi sygnał GEM, czy utrzymać regularne wpłaty, kiedy rozłożyć większą kwotę na raty, rola poduszki finansowej.
- **Termometr nastroju** – suma punktów za: trend S&P 500 (średnia 200 sesji), szerokość rynku (ile rynków akcji jest w trendzie wzrostowym), obsunięcie od szczytu, VIX, stres kredytowy, niepewność polityczną, krzywą rentowności i sygnał GEM. Wynik: defensywne, ostrożne, neutralne albo sprzyjające.
- **Co zwykle działo się dalej** – statystyka S&P 500 od 1993 r.: w podobnych warunkach (trend i zmienność jak dziś) jak często indeks rósł w ciągu tygodnia, miesiąca i 3 miesięcy, mediana i typowy zakres. To uczciwsza „prognoza” niż zgadywanie kursu: pokazuje szanse i rozrzut, a nie jedną liczbę.

Nikt nie przewiduje rynku w krótkim terminie. Notatka i statystyka to kontekst edukacyjny, a nie rekomendacja inwestycyjna – decyzje w portfelu GEM nadal podejmuje sygnał na koniec miesiąca.

### Notatka rynkowa AI

Bez klucza notatka powstaje z reguł aplikacji (liczby i tematy wiadomości). Gdy dodasz sekret `ANTHROPIC_API_KEY` (krok 4), codziennie rano model Claude (`claude-sonnet-5-6`) dostaje te same dane, sprawdza w wyszukiwarce najnowsze wydarzenia i kalendarz na 7 dni i pisze notatkę po polsku: **W skrócie**, **Co się dzieje na świecie**, **Wpływ na rynki** (USA, Europa i rynki wschodzące, Polska i złoty, obligacje, surowce), **Najbliższe dni** (wydarzenia z datami i trzy scenariusze – bazowy, pozytywny, negatywny – z orientacyjnym prawdopodobieństwem) i **Co z tym zrobić** (ogólnie, bez osobistych rekomendacji). Źródła są pod notatką.

- Klucz założysz na [console.anthropic.com](https://console.anthropic.com) → API Keys (potrzebne doładowanie konta, np. 10 USD). W konsoli ustaw też miesięczny limit wydatków.
- Koszt: orientacyjnie 3–5 USD miesięcznie za notatkę (22 dni robocze, do 4 wyszukiwań dziennie) plus 1–2 USD za komentarz do sygnału GEM.
- Model, poziom wysiłku i liczbę wyszukiwań zmienisz w [config/gem.config.js](config/gem.config.js) (`ai.marketNote`); `enabled: false` wyłącza notatkę AI.

## Komentarz AI do sygnału (opcjonalnie)

Gdy dodasz `ANTHROPIC_API_KEY`, przy sygnale miesięcznym i raz w tygodniu model Claude (`claude-opus-5-6`) przeszuka sieć i napisze krótki komentarz po polsku (zakładka GEM → Sygnał):
- dlaczego teraz ten rynek;
- kontekst polityczny i geopolityczny;
- ryzyka do obserwowania.

Model ma polecenie nie zmieniać sygnału. Szacunkowy koszt to ok. 1–2 USD miesięcznie. Limit wydatków ustawisz w konsoli Anthropic. Bez klucza panel nadal zawiera uzasadnienie liczbowe, wskaźniki ryzyka i wiadomości.

## Uruchomienie na komputerze (opcjonalnie)

Wymaga Node.js w wersji 20 lub nowszej.

```bash
npm test
```

```bash
node src/cli.js demo
```

```bash
node scripts/serve.js
```

- `npm test` uruchamia wszystkie testy (ponad 300).
- `node src/cli.js kursy` odświeża tylko bieżące kursy, a `node src/cli.js auto` robi to, co automat na GitHubie: pierwsze uruchomienie w dniu roboczym to pełna aktualizacja, kolejne – same kursy, a w nocy i w weekend kursy co ok. 4 godziny.
- `node src/cli.js demo` buduje aplikację demonstracyjną bez kluczy API. Sygnał pochodzi z danych historycznych, a w zakładce GEM → Mój portfel GEM możesz wczytać przykładowe transakcje.
- `node scripts/serve.js` udostępnia panel pod adresem http://localhost:8080.

Z kluczami: skopiuj `.env.example` jako `.env`, uzupełnij i uruchom `node src/cli.js run --dry` (bez wysyłania powiadomień) albo `npm run research` (backtest od 1991 r.).

## Struktura

```
config/gem.config.js      ustawienia strategii, mapowanie ETF-ów XTB, instrumenty portfela
config/podatki.js         limity IKE/IKZE, OKI, brokerzy, kalendarz (ze źródłami)
config/kalendarz.js       terminy decyzji Fed, EBC i RPP (przegląd rynku)
src/strategy.js           reguły GEM (czyste funkcje)
src/engine.js             sygnał miesięczny, podgląd, historia
src/data.js, providers/   dane: Tiingo, Alpha Vantage, FRED, Ken French
src/validate.js           kontrola jakości danych i porównanie źródeł
src/explain.js            uzasadnienie po polsku
src/macro.js, news.js     wskaźniki ryzyka i wiadomości
src/markets.js            przegląd rynku: rynki świata i GPW, termometr, statystyka, kalendarz, notatka
src/funds.js              fundusze ING TFI (PPE): wyceny jednostek wszystkich kategorii
src/bonds.js              obligacje skarbowe: inflacja GUS, stopa referencyjna NBP, oferta obligacjeskarbowe.pl
src/gold.js, crypto.js    cena złota z NBP i kursy kryptowalut z CoinGecko
src/client/assets.js      wycena obligacji (wzory z list emisyjnych), złota i kryptowalut w przeglądarce
src/prices.js             kursy NBP i historia cen do wyceny portfela
src/europa.js             ceny ETF-ów na zamknięciu giełd w Europie: strategia i dane dla biblioteki
src/client/exchanges.js   kalendarz giełd i poziom indeksu na zamknięciu giełdy w Europie
src/client/broker.js      „Zgraj z XTB” na zwykłych kontach: cena, jednostki, koszt i gotówka
src/live.js               kursy w ciągu dnia (data/teraz.js) i wybór trybu automatu
src/zegar.js              aktualizacje co pół godziny: odliczanie i włączanie następnej
src/client/live.js        nakładanie bieżących kursów na dane strony, odświeżanie
src/client/preview.js     podgląd sygnału na dziś: ostrzeżenie, tabela i opis z jednego odczytu kursów
src/instruments.js        biblioteka instrumentów XTB: katalog, kursy GPW/NewConnect, Tiingo, wycena przez indeks
src/xls.js                czytnik plików Excel (.xls) z archiwum notowań GPW, bez zależności
src/client/instruments.js wyszukiwarka instrumentów, fundusze ING TFI i wycena w przeglądarce
config/xtb-instrumenty.json  katalog akcji i ETF-ów z oferty XTB (z tabeli specyfikacji XTB)
config/obserwowane.txt    obserwowane instrumenty z USA (ceny z Tiingo)
tools/xtb-katalog.mjs     odświeżenie katalogu z nowej tabeli XTB (PDF)
src/taxmonitor.js         monitor przepisów, przypomnienia, raport podatkowy AI
src/ai.js                 notatka rynkowa i komentarz AI (opcjonalne)
src/notify.js             Telegram i ntfy
src/dashboard.js          aplikacja WWW (docs/) – GEM (Sygnał, Mój portfel GEM), Finanse, Rynki (Przegląd, Instrumenty, Podatki)
src/client/core.js        obliczenia portfela i podatków (przeglądarka + testy)
src/client/ui.js          interfejs: dziennik, wykres, kalkulatory, synchronizacja
src/client/dialogs.js     okna z formularzami: pole na start i przyciski nad klawiaturą telefonu
src/client/cover.js       zakrywanie kwot po włączeniu aplikacji (ikona oka)
src/client/finance-*.js   dziennik finansowy offline (obliczenia, import, raporty, interfejs)
src/client/mmbackup.js    odczyt kopii .mmbackup z aplikacji Money Manager (ZIP + SQLite, bez sieci)
src/financePage.js        strona finanse.html (blokada sieci) i service worker (praca offline)
src/backtest.js, research.js  backtest od 1991 r. i scenariusze podatkowe (research/)
.github/workflows/        GitHub Actions: aktualizacja (gem.yml) i odliczanie do następnej (zegar.yml)
test/                     testy automatyczne
```

## Prywatność i ograniczenia

- **Klucze API** są bezpieczne w *Secrets* i nie trafiają do repozytorium ani na panel.
- **Panel i historia sygnałów** w publicznym repozytorium są widoczne dla każdego, kto zna adres. Strona nie jest indeksowana przez wyszukiwarki. Jeśli wolisz pełną prywatność, ustaw repozytorium jako prywatne i korzystaj tylko z powiadomień (GitHub Pages dla repozytoriów prywatnych wymaga płatnego planu).
- Aktualizacje działają na serwerach GitHuba, więc podczas jego awarii kursy się spóźniają. Przy cenach zawsze widać, z której są godziny. O nieudanych aktualizacjach włączonych przez zegar GitHub nie wysyła maili – widać je w zakładce *Actions*.
- Żeby zatrzymać aktualizacje, otwórz *Actions → GEM Monitor → „…” → Disable workflow*. Zegar nie ma wtedy czego włączyć i sam się zatrzyma. Po ponownym włączeniu (*Enable workflow*) kliknij **Run workflow**.
- Przed transakcją upewnij się, że ticker jest nadal w ofercie XTB. Instrumenty sprawdzono 26 grudnia 2026 r.
- Kursy w plikach `docs/data` pochodzą m.in. z GPW i Tiingo, które udostępniają je do użytku osobistego. Korzystaj z nich na własne potrzeby i nie rozpowszechniaj ich dalej.
