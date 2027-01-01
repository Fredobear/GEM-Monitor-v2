# Strategia podatkowa GEM dla polskiego rezydenta podatkowego

Stan prawny i rynkowy: grudzień 2026. Parametry używane przez aplikację są w [config/podatki.js](config/podatki.js), każdy ze źródłem i datą weryfikacji. Narzędzie co dzień śledzi wiadomości o zmianach, a raz w miesiącu (z kluczem AI) sprawdza, czy parametry są aktualne.

> **Zastrzeżenie.** To opis przepisów i ich skutków dla strategii GEM, a nie porada podatkowa ani inwestycyjna. W nietypowej sytuacji (np. działalność gospodarcza, dochody zagraniczne, rezydencja w dwóch krajach) skonsultuj się z doradcą podatkowym.

---

## 0. Najważniejsze wnioski

1. **Podatek Belki zjada przewagę GEM.** Strategia zmienia pozycję średnio 1,5 raza w roku. Na koncie zwykłym każda zmiana oznacza 19% podatku od zysku. W backteście 1991–2026 obniża to wynik z 11,7% do 8,2–9,4% rocznie, czyli poniżej strategii „kup i trzymaj” po podatku (10,4%).
2. **Kolejność kont:** IKZE → IKE → OKI (od 2027 r.) → konto zwykłe. W 2026 r. z ulgą możesz zainwestować 39 564 zł (IKE 28 260 zł + IKZE 11 304 zł). W 2027 r. będzie to 42 138,60 zł (IKE 30 099 zł + IKZE 12 039,60 zł). Prowadzący firmę mogą zainwestować 45 216 zł, a w 2027 r. 48 158,40 zł. Małżonkowie mają limity osobno, więc razem dwa razy więcej.
3. **Na IKE/IKZE liczy się przewalutowanie.** W XTB te konta działają tylko w złotówkach, więc zakup i sprzedaż funduszu w obcej walucie kosztują po 0,5%. Gdy wszystkie fundusze są w obcych walutach, to ok. 1,5% wartości rocznie. **Najprostsza oszczędność: akcje USA kupuj w złotówkach na GPW (LYPS.PL)** – koszt spada do ok. 1,2%, a wynik w backteście rośnie z 10,0% do 10,3% rocznie. Broker z tańszym przewalutowaniem albo subkontem USD na IKE dawał od 0,3 do 0,9 punktu procentowego rocznie więcej (szczegóły w rozdz. 3, stawki do weryfikacji).
4. **IKZE to natychmiastowy zwrot podatku:** przy progu 32% to 3 617 zł rocznie, przy podatku liniowym 2 148 zł, przy progu 12% 1 356 zł. Zwrot najlepiej wpłacić na IKE.
5. **OKI od 1 stycznia 2027 r.** to nowe konto bez limitu wpłat. Zagraniczne ETF-y nie są na nim zwolnione: płacisz 0,85% ich wartości rocznie, ale nie płacisz podatku od zysku. W XTB OKI będzie tylko w złotówkach i GEM wypada tam w backteście tak samo jak na koncie zwykłym z subkontem USD (9,4% rocznie), a wyraźnie lepiej niż na koncie zwykłym w złotówkach (8,2%). U brokera, który dałby na OKI subkonto USD, byłoby to 10,2%.
6. **Na koncie zwykłym** stosuj:
   - subkonto USD (bez przewalutowania między ETF-ami w dolarach);
   - realizację strat przed końcem roku;
   - rozliczanie strat przez 5 kolejnych lat.

   Aplikacja liczy zysk do PIT-38 dokładnie według przepisów: kolejką FIFO i kursem NBP z dnia poprzedniego.
7. **Obserwuj** propozycję połączenia IKE i IKZE w jedno konto IKE+ (na razie tylko propozycja, Ministerstwo Finansów jest sceptyczne).

### Ile to znaczy w złotych

100 000 zł zainwestowane w GEM na 20 lat, przy średnich wynikach z backtestu po kosztach i podatku:

| Gdzie | Rocznie | Po 20 latach | Po 30 latach |
|---|---:|---:|---:|
| IKE/IKZE z tanim przewalutowaniem | 11,2% | 831 811 zł | 2 399 038 zł |
| IKE/IKZE z subkontem USD | 10,6% | 751 287 zł | 2 059 250 zł |
| **IKE/IKZE w XTB, akcje USA w złotówkach (LYPS.PL)** | **10,3%** | **711 415 zł** | **1 897 512 zł** |
| OKI z subkontem USD (od 2027 r.) | 10,2% | 698 082 zł | 1 844 420 zł |
| IKE/IKZE w XTB, wszystko z przewalutowaniem | 10,0% | 675 686 zł | 1 756 376 zł |
| OKI w XTB, akcje USA w złotówkach (od 2027 r.) | 9,4% | 600 160 zł | 1 470 281 zł |
| Konto zwykłe z subkontem USD | 9,4% | 597 833 zł | 1 461 738 zł |
| Konto zwykłe w PLN | 8,2% | 486 884 zł | 1 074 333 zł |

Różnica między najlepszym a najgorszym kontem po 20 latach wynosi ok. 345 000 zł przy tej samej strategii. Wyniki historyczne nie gwarantują przyszłych, ale różnice kosztów i podatków są pewne.

---

## 1. Konta z ulgą – zasady na 2026 i 2027 r.

### IKZE – Indywidualne Konto Zabezpieczenia Emerytalnego

- **Limit wpłat 2026:** 11 304 zł (1,2 × prognozowane przeciętne wynagrodzenie). Dla prowadzących działalność 16 956 zł (1,8 ×). **W 2027 r.:** 12 039,60 zł i 18 059,40 zł (M.P. 2026 poz. 1062).
- **Ulga przy wpłacie:** wpłatę odliczasz od dochodu w rocznym PIT (PIT-37, PIT-36, PIT-36L). Na ryczałcie odliczasz ją od przychodu (PIT-28). Zwrot = wpłata × Twoja stawka krańcowa.

| Twoja stawka | Zwrot przy pełnym limicie 2026 | 2027 | Firma 2026 | Firma 2027 |
|---|---:|---:|---:|---:|
| 12% (skala) | 1 356 zł | 1 445 zł | 2 035 zł | 2 167 zł |
| 19% (liniowy) | 2 148 zł | 2 288 zł | 3 222 zł | 3 431 zł |
| 32% (skala) | 3 617 zł | 3 853 zł | 5 426 zł | 5 779 zł |

- **W środku konta:** zmiany pozycji GEM bez podatku.
- **Wypłata:** po 65. roku życia, jeśli wpłacałeś w co najmniej 5 latach kalendarzowych, płacisz 10% ryczałtu od całej kwoty. Wcześniejsza wypłata oznacza doliczenie całej kwoty do dochodu, co jest kosztowne. Pieniądze na IKZE traktuj jako zamrożone do emerytury.
- **Kiedy się opłaca:**
  - Przy stawce 32% i 19% bardzo: dostajesz 32% lub 19% teraz, a oddajesz 10% za kilkadziesiąt lat.
  - Przy 12% nadal tak: 2 punkty procentowe różnicy plus wzrost bez podatku przez całe życie konta.
  - Na ryczałcie 8,5% albo niższym odliczenie jest mniejsze niż późniejsze 10%, więc najpierw wypełnij IKE.
- **Dobry nawyk:** wpłacaj na IKZE co roku, choćby niewiele, żeby spełnić warunek 5 lat. Zwrot z PIT wpłać na IKE.

### IKE – Indywidualne Konto Emerytalne

- **Limit wpłat 2026:** 28 260 zł (3 × prognozowane przeciętne wynagrodzenie). **W 2027 r.:** 30 099 zł (M.P. 2026 poz. 1081). Limit dotyczy wpłat, nie zysków. Niewykorzystany limit przepada 31 grudnia.
- **W środku konta:** zmiany pozycji GEM bez podatku Belki.
- **Wypłata bez podatku:** po 60. roku życia (albo po 55., jeśli nabędziesz prawo do emerytury), jeśli wpłacałeś w co najmniej 5 latach kalendarzowych albo ponad połowę wpłat zrobiłeś ponad 5 lat przed wypłatą.
- **Wcześniejszy zwrot:** zapłacisz 19% tylko od zysku, tak jak na koncie zwykłym. IKE nigdy nie jest gorsze od konta zwykłego. Jedyną ceną jest limit i formalności przy wypłacie.
- **Jedno IKE i jedno IKZE na osobę.** Mogą być w różnych instytucjach. Można je przenieść do innego brokera bez utraty ulgi (wypłata transferowa). Przy przeniesieniu w ciągu 12 miesięcy instytucja może pobrać opłatę.

### OKI – Osobiste Konto Inwestycyjne (od 1 stycznia 2027 r.)

Podstawa prawna: ustawa z 3 lipca 2026 r. o osobistych kontach inwestycyjnych (Dz.U. 2026 poz. 1098).

- **Kto i ile:** każda osoba pełnoletnia może mieć kilka kont OKI, ale zwolnienie z podatku jest jedno, wspólne dla wszystkich. Nie ma limitu wpłat ani wieku wypłaty. Wypłaty są możliwe w każdej chwili.
- **Zwolnienie (do średnio 100 000 zł wartości, w tym do 25 000 zł aktywów oszczędnościowych):** obejmuje polskie akcje, obligacje w PLN, gotówkę w PLN oraz fundusze i ETF-y, które co najmniej 70% aktywów lokują w takich instrumentach. Do 2029 r. limity są stałe, potem waloryzowane inflacją.
- **Fundusze używane w GEM nie są zwolnione.** Dotyczy to także LYPS.PL: jest notowany w złotówkach, ale śledzi akcje amerykańskie. Płacisz podatek od średniej wartości:
  - w 2027 r. 0,85%;
  - od 2028 r. 19% stopy referencyjnej NBP z 31 października poprzedniego roku, nie mniej niż 0,1% (np. przy stopie 3,75% wyniesie to 0,71%).
- **Bez podatku od zysków i dywidend.** Strat nie rozliczasz, a podatek od wartości płacisz także w roku straty.
- **Rozliczenie:** instytucja przesyła informację do końca lutego. Zeznanie składasz w e-Urzędzie Skarbowym między 15 marca a 31 maja, pierwszy raz w 2028 r. za 2027 r.
- **Dla GEM:** OKI wygrywa z kontem zwykłym, gdy roczny zrealizowany zysk przekracza ok. 4,5% wartości portfela (0,85% ÷ 19%). GEM często realizuje zyski, więc w backteście OKI z subkontem USD dawało 10,2% wobec 9,4% na takim samym koncie zwykłym. W XTB, gdzie OKI będzie tylko w złotówkach, tę przewagę zjada przewalutowanie i wynik jest taki sam (9,4%). W roku straty OKI wypada gorzej, bo podatek od wartości i tak trzeba zapłacić.
- **W XTB** OKI ruszy w styczniu 2027 r.: wpłaty i wypłaty w złotówkach, 0,5% za przewalutowanie, 0% prowizji do 100 000 EUR obrotu miesięcznie, te same akcje i ETF-y co na IKE i IKZE.
- **U innego brokera** sprawdź przed otwarciem, czy pozwala trzymać na OKI waluty (subkonto USD), czy ma ETF-y używane w GEM i jakie pobiera opłaty.

### PPK – Pracownicze Plany Kapitałowe

To nie jest narzędzie do GEM, bo PPK zarządza TFI. Jeśli jesteś zatrudniony, pozostanie w PPK zwykle się opłaca. Pracodawca wpłaca co najmniej 1,5% Twojej pensji, a państwo dopłaca (wpłata powitalna i dopłaty roczne).

### Konto zwykłe (maklerskie)

- **Podatek:** 19% od dochodu ze sprzedaży (PIT-38), płacony za cały rok do 30 kwietnia. Polski broker przesyła PIT-8C. Przy zagranicznym brokerze (np. Interactive Brokers) liczysz zysk sam.
- **Jak liczy się dochód** (aplikacja robi to automatycznie):
  - kolejka FIFO;
  - przychód i koszt przeliczane po średnim kursie NBP z ostatniego dnia roboczego przed transakcją (art. 11a ustawy o PIT);
  - prowizje i opłaty są kosztem.
- **Straty:** strata z danego roku obniża dochody z tego samego źródła w kolejnych 5 latach. W jednym roku możesz odliczyć do 50% straty albo jednorazowo do 5 mln zł.
- **Realizacja strat przed końcem roku:** w Polsce nie ma zakazu odkupienia tego samego papieru zaraz po sprzedaży. Jeśli masz w roku zysk, a jakaś pozycja jest pod kreską, sprzedaj ją i od razu odkup. Strata obniży podatek o 19% jej wartości. Rozliczenie trwa 2 sesje (T+2), więc zrób to kilka dni przed 31 grudnia. Aplikacja pokazuje takie pozycje i możliwą oszczędność.
- **ETF-y akumulujące** nie wypłacają dywidend, więc nie ma podatku od dywidend przed sprzedażą. Na koncie zwykłym aplikacja wskazuje tylko takie fundusze. LYPS.PL wypłaca dywidendę (ok. 0,9% rocznie), dlatego nadaje się na IKE i IKZE, a nie na konto zwykłe.
- **Subkonto USD w XTB:** zmiany między CSPX.UK, IUAA.UK i ZPR1.DE bez przewalutowania. Koszt pojawia się tylko przy ETF-ie w EUR (VXUS.NL), w 63% zmian pozycji.

---

## 2. Plan na każdy rok (dla GEM)

1. **Styczeń:** wpłać na IKZE i IKE, ile możesz. Wcześniejsza wpłata dłużej pracuje bez podatku. Dodaj wpis „Wpłata” w aplikacji, aby śledzić limity.
2. **Pierwszy dzień sesyjny każdego miesiąca:** wykonaj sygnał GEM na wszystkich kontach. Rynek jest wszędzie ten sam, a różnić się może tylko fundusz na akcje USA: LYPS.PL na IKE, IKZE i OKI, CSPX.UK albo SXR8.DE na koncie zwykłym.
3. **Do 30 kwietnia:** odlicz wpłaty na IKZE w PIT i złóż PIT-38. Zwrot z IKZE wpłać na IKE.
4. **Grudzień:**
   - wykorzystaj limity IKE i IKZE (przelew do ok. 20 grudnia);
   - na koncie zwykłym zrealizuj straty, jeśli masz w roku zysk.
5. **Od 2028 r.:** do 31 maja rozlicz podatek od OKI.

Przykład na 2026 r.: 50 000 zł do zainwestowania, podatek liniowy 19%.

| Krok | Konto | Kwota | Efekt |
|---|---|---:|---|
| 1 | IKZE | 11 304 zł | zwrot 2 148 zł w PIT za 2026 r. |
| 2 | IKE | 28 260 zł | GEM bez podatku |
| 3 | Konto zwykłe (od 2027 r. OKI) | 10 436 zł | subkonto USD, realizacja strat w grudniu |

W zakładce **Podatki → Twój plan wpłat** aplikacja liczy to dla Twojej kwoty, formy opodatkowania i już dokonanych wpłat.

---

## 3. Gdzie inwestować: porównanie platform

Opłaty sprawdzone 2 listopada 2026 r., XTB ponownie 26 grudnia 2026 r.

| | XTB | mBank eMakler | DM BOŚ (bossa) | Interactive Brokers |
|---|---|---|---|---|
| IKE / IKZE | tak / tak | tak / tak | tak / tak | nie |
| OKI | od stycznia 2027 r. | brak informacji | brak informacji | nie |
| Waluty na IKE | **tylko PLN** (potwierdzone) | tylko PLN | PLN, USD, EUR (do weryfikacji) | – |
| Przewalutowanie | 0,5% (potwierdzone) | ok. 0,15% (do weryfikacji) | ok. 0,1% (do weryfikacji) | ok. 0,01% (do weryfikacji) |
| Prowizja ETF | 0% do 100 tys. EUR obrotu/mies. | 0 zł za 550+ ETF-ów na IKE/IKZE | 0% do 28.02.2027, potem 0,29% (do weryfikacji) | ok. 0,05% z minimum |
| Koszt jednej zmiany GEM na IKE | 0,83% z LYPS.PL, 1,00% bez | 0,30% | 0,06% (po promocji 0,64%) | – |
| Rocznie przy 100 000 zł na IKE | ok. 1 220 zł z LYPS.PL, ok. 1 475 zł bez | ok. 440 zł | ok. 90 zł (po promocji ok. 950 zł) | – |

Moja ocena:
- **Do IKE/IKZE z GEM:** najważniejsze jest przewalutowanie. Jeśli bossa potwierdzi subkonta USD na IKE/IKZE i marżę ok. 0,1%, albo mBank potwierdzi marżę ok. 0,15% i obecność CSPX, VXUS, IUAA i ZPR1 (lub odpowiedników) na liście ETF-ów bez prowizji, to IKE/IKZE u tego brokera będzie tańsze niż w XTB, nawet o ok. 0,9 punktu procentowego rocznie.
- **XTB:** najlepsze miejsce na konto zwykłe (0% prowizji, subkonto USD, ułamkowe ETF-y, dobra aplikacja, PIT-8C). OKI rusza tam w styczniu 2027 r., ale tylko w złotówkach.
- **Jeśli wolisz wszystko w XTB** (prostota też ma wartość): na IKE/IKZE akcje USA kupuj w złotówkach (LYPS.PL) i rozważ bufor 2 punktów procentowych (`switchBufferPct: 2`). W backteście jedno i drugie razem podniosło wynik z 10,0% do 10,5% rocznie.
- **Interactive Brokers** ma najniższe koszty, ale tylko na koncie zwykłym, bez IKE, IKZE i OKI, i bez PIT-8C. Opłaca się przy dużych kwotach ponad limity, o ile chcesz sam rozliczać podatek. Aplikacja liczy go według polskich zasad.

Przed wyborem sprawdź w aktualnej tabeli opłat:
- dostępność ETF-ów;
- marżę walutową na IKE/IKZE;
- koniec promocji;
- opłaty za przechowywanie zagranicznych papierów.

Kalkulator w zakładce **Podatki → Koszt GEM u brokerów** liczy roczny koszt dla Twojej kwoty.

### IKE i IKZE w XTB – jak ograniczyć koszty

XTB prowadzi zarówno IKE, jak i IKZE. Jeśli zostajesz przy XTB (jeden broker, jedna aplikacja, 0% prowizji):

1. **Akcje USA kupuj w złotówkach na GPW: LYPS.PL** (Amundi Core S&P 500 Swap, na GPW jako ETFSP500). To jedyny rynek z GEM, na który jest taki fundusz bez zabezpieczenia walutowego. Zamiast 1% na przewalutowaniu płacisz tylko różnicę między ceną kupna i sprzedaży. Sprawdź ją przed zleceniem: jeśli przekracza 1%, tańszy będzie CSPX.UK. Dywidendę, którą LYPS.PL wypłaca na konto, zainwestuj przy następnym zakupie. ETFBSPXPL.PL (Beta ETF S&P 500 PLN-Hedged) to inny fundusz: jest zabezpieczony przed zmianą kursu dolara, więc nie zastępuje LYPS.PL.
2. **Bufor 2 pp** (`switchBufferPct: 2` w `config/gem.config.js`) ogranicza liczbę zmian pozycji. W backteście poprawił wynik IKE w XTB z 10,3% do 10,5% rocznie.
3. **Pozostałe fundusze:** na IKE/IKZE waluta notowania nie ma znaczenia dla kosztu, bo z EUR i z USD przewalutowanie kosztuje tyle samo. Wybieraj najpłynniejsze notowanie.
4. **Na koncie zwykłym w XTB** otwórz subkonta USD i EUR i kupuj w walucie, którą już masz po sprzedaży. Na przykład po sprzedaży VXUS.NL (EUR) kup S&P 500 jako **SXR8.DE** (EUR), a nie CSPX.UK (USD). To ten sam fundusz, a unikasz przewalutowania. Przy nowych złotówkach aplikacja wybiera walutę, której GEM najczęściej potrzebuje przy następnej zmianie. Z historii sygnałów: z akcji USA w 61% przypadków przejście było do akcji poza USA (EUR), a w 39% do obligacji (USD).

Karta **GEM → Sygnał → W jakiej walucie kupić** pokazuje to przy każdym sygnale, a **GEM → Mój portfel GEM** – konkretnie dla każdego Twojego rachunku.

**Waluta notowania nie zmienia ryzyka walutowego.** Fundusz na S&P 500 trzyma akcje amerykańskie, więc zarabia i traci na kursie dolara tak samo, czy kupisz go w USD, w EUR, czy w złotówkach. Wybór waluty decyduje tylko o liczbie przewalutowań.

---

## 4. Kalendarz inwestora

| Termin | Co zrobić |
|---|---|
| 2 stycznia | Nowe limity IKE/IKZE – wpłać jak najwcześniej |
| do końca lutego | PIT-8C od brokera; informacje o wpłatach na IKZE; od 2028 r. informacje o OKI |
| 15 lutego – 30 kwietnia | PIT-38 i odliczenie IKZE w rocznym PIT |
| 15 marca – 31 maja | Podatek od OKI (od 2028 r. za rok poprzedni) |
| do 30 listopada | Minister Finansów ogłasza stawkę podatku OKI na kolejny rok |
| grudzień | Obwieszczenie limitów IKE/IKZE na kolejny rok |
| 1–20 grudnia | Ostatnie wpłaty na IKE/IKZE w danym roku |
| ok. 15–27 grudnia | Realizacja strat na koncie zwykłym |

Najważniejsze terminy aplikacja wysyła jako przypomnienia (Telegram/ntfy).

---

## 5. Co robi aplikacja

- **Portfel GEM:**
  - ile masz na każdym koncie: ETF-y, wolne środki, wpłaty, zysk i wykorzystany limit;
  - dziennik wpłat, zakupów, sprzedaży i wycen dla kont IKE, IKZE, OKI i zwykłego;
  - wycena w PLN po kursach NBP;
  - stopa zwrotu ważona czasem (TWR) i zysk w złotych.
- **Wykres** w trybie stopy zwrotu albo wartości:
  - zakres wybierasz przyciskami (1 mies. – całość), datami od–do albo przeciągając myszą po wykresie (na telefonie palec tylko odczytuje wartości);
  - porównanie z modelem GEM i z S&P 500 w PLN.
- **Podatki:**
  - szacunek PIT-38 (FIFO, kurs NBP z dnia poprzedniego);
  - pozycje do realizacji straty;
  - wykorzystanie limitów i zwrot z IKZE;
  - plan wpłat i kalkulator kosztów brokerów;
  - monitor zmian w przepisach (wiadomości oraz comiesięczny raport AI, który porównuje parametry z aktualnymi przepisami).
- **Synchronizacja:** dane są zapisane w przeglądarce. Opcjonalnie trafiają do prywatnego repozytorium GitHub, dzięki czemu masz je na telefonie i komputerze (README, krok 9).

---

## 6. Ryzyka i ograniczenia

- **Przepisy się zmieniają.** Szczegóły OKI u większości brokerów nie są jeszcze znane, a IKE+ to na razie propozycja. Narzędzie śledzi zmiany, ale parametry w `config/podatki.js` zmieniasz sam po weryfikacji.
- **Stawki brokerów** oznaczone „do weryfikacji” pochodzą z porównań i stron promocyjnych, a nie z tabel opłat.
- **IKZE jest niepłynne do 65. roku życia.** Wcześniejsza wypłata jest kosztowna.
- **OKI pobiera podatek także w latach strat.**
- **Wycena funduszy spoza GPW to przybliżenie.** Aplikacja liczy ją z amerykańskiego ETF-u na ten sam indeks i z kursu waluty. Jeśli różni się od XTB, użyj **Zgraj z XTB**. LYPS.PL ma prawdziwe kursy z GPW. Wiążące są dokumenty brokera (PIT-8C).

---

## 7. Źródła

- [XTB – IKE (limity 2026, waluta PLN)](https://www.xtb.com/pl/ike), [XTB – IKZE](https://www.xtb.com/pl/ikze), [XTB – OKI](https://www.xtb.com/pl/oki), [XTB – konto i opłaty](https://www.xtb.com/pl/konto-i-oplaty)
- [mBank – IKE eMakler (0 zł za ETF-y)](https://www.mbank.pl/indywidualny/inwestycje-i-oszczednosci/emerytura/ike-emakler)
- [ETFkalkulator – porównanie IKE 2026](https://etfkalkulator.pl/blog/gdzie-otworzyc-ike-2026-porownanie-brokerow.html), [Analizy.pl – DM BOŚ przedłuża 0% na ETF-y na IKE/IKZE](https://www.analizy.pl/puls-rynku/39381/dm-bos-przedluza-zerowe-prowizje-na-etf-y-ike-ikze)
- [Analizy.pl – limity IKE, IKZE, OIPE, PPE 2026](https://www.analizy.pl/oszczedzanie-na-emeryture/24551/limity-wplat-na-ike-ikze-i-ppe), limity na 2027 r.: [IKE – M.P. 2026 poz. 1081](https://monitorpolski.gov.pl/MP/2026/1081), [IKZE – M.P. 2026 poz. 1062](https://monitorpolski.gov.pl/MP/2026/1062)
- [Finwire – OKI 2027](https://finwire.pl/konta/oki), [Inwestomat – OKI](https://inwestomat.eu/jak-ma-dzialac-osobiste-konto-inwestycyjne-oki/)
- [Bankier – IKE+ (propozycja)](https://www.bankier.pl/wiadomosc/Rewolucja-w-oszczedzaniu-Jedno-konto-IKE-i-wyplata-pieniedzy-w-wieku-60-lat-9218328.html), [Rzeczpospolita – propozycje zmian IKE/IKZE/PPE/PPK](https://www.rp.pl/ekonomia/art45379631-rewolucja-w-oszczedzaniu-na-emeryture-ike-i-ikze-moga-zniknac)
- Backtest: [research/wyniki.md](research/wyniki.md) (Ken French Data Library, FRED)
