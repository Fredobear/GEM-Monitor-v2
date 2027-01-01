# Dziennik finansowy – instrukcja

Zakładka **Finanse** to osobna strona aplikacji (`finanse.html`) do śledzenia wydatków i przychodów. Układ jest wzorowany na aplikacji *Money Manager: finanse, przychody i wydatki* (Orange Dog). Na górze jest sześć zakładek:

| Zakładka | Co tam jest |
|---|---|
| **Przegląd** | majątek netto, wydatki i przychody za dzień, tydzień, miesiąc, rok albo dowolny okres, wykres kategorii, duże przyciski **− Wydatek** i **+ Przychód**, raporty |
| **Operacje** | lista wszystkich operacji z wyszukiwaniem i filtrami albo **kalendarz** (przełącznik Lista / Kalendarz), eksport do CSV |
| **Majątek** | jak zmienia się majątek, skąd bierze się przyrost, ile odkładasz, z czego majątek się składa i **prognoza** na przyszłość |
| **Konta** | konta pogrupowane według rodzaju (konta i gotówka, pożyczone innym, inwestycje, karty, kredyty) z sumami, karty kredytowe, konta inwestycyjne z aktywami |
| **Stałe** | stałe dochody, płatności i przelewy (pensja, czynsz, rachunki, subskrypcje) |
| **Więcej** | kategorie i reguły, [widżet](#widżet-wydatki-z-ekranu-początkowego) do wpisywania wydatków z ekranu początkowego, Apple Pay, import (Money Manager, wyciąg CSV), dokumenty (paski płacowe, paragony), kopia zapasowa |

## Prywatność: dlaczego dane nie wychodzą do sieci

- **Dane są tylko na Twoim urządzeniu**, w pamięci przeglądarki (localStorage). Nie trafiają na GitHub, do mnie ani do nikogo innego. Synchronizacja portfela GEM (GEM → Mój portfel GEM) ich nie obejmuje.
- **Strona ma zablokowaną sieć.** W nagłówku ma politykę bezpieczeństwa `Content-Security-Policy: connect-src 'none'`. Przeglądarka odrzuci każdą próbę połączenia z tej strony, także wysłanie danych w tle. Sprawdziłem to: wszystkie próby połączeń zostały zablokowane.
- **Import też działa bez sieci.** Pliki .mmbackup i CSV są odczytywane w telefonie, w przeglądarce.
- **Dokumenty** (paski płacowe, paragony, umowy) są zapisywane w pamięci przeglądarki na urządzeniu (IndexedDB), tak samo bez sieci.
- **Kursów walut i cen ETF-ów** dziennik nie pobiera z giełd ani banków. Robi to automat na GitHubie (ten sam, który liczy sygnał GEM): raz dziennie w całości, a w dni robocze w ciągu dnia dodatkowo odświeża bieżące kursy. Zapisuje je w gotowych plikach strony (`data/ceny.js`, `data/teraz.js` i podobne). Telefon tylko wczytuje te pliki i nic nie wysyła. Więcej: [Jak często odświeżają się kursy](#jak-często-odświeżają-się-kursy).
- **Działa bez internetu.** Service worker zapisuje aplikację w pamięci telefonu, więc dziennik otworzysz w trybie samolotowym.
- **Kopia zapasowa jest ręczna**: *Finanse → Więcej → Kopia i opcje → Eksportuj kopię*. Plik zapisz w *Plikach* na iPhonie. Szczegóły: [Kopia zapasowa](#kopia-zapasowa).

Ważne na iPhonie:
- Używaj aplikacji **dodanej do ekranu początkowego**. Safari i aplikacja z ekranu początkowego mają osobne pamięci, więc dane wpisane w jednym miejscu nie będą widoczne w drugim.
- Usunięcie danych witryny w ustawieniach Safari usuwa też dziennik, dlatego rób kopie.

## Zakrywanie kwot

Po włączeniu aplikacji kwoty, z których widać, ile masz i ile zarabiasz, są zakryte kropkami (••••• zł). Możesz więc komuś pokazać aplikację bez zdradzania majątku. Działa to tak samo w Finansach i w portfelu GEM.

- **Zakryte są:** majątek, salda kont, przychody i bilans, inwestycje razem z liczbą jednostek, cele, długi, pożyczone pieniądze, przelewy i wpłaty.
- **Zawsze widać:** wydatki i budżety, kursy i ceny, ustawowe limity IKE i IKZE oraz procenty, np. zysk w procentach. Wyjątkiem jest procent przychodów, który Ci zostaje: razem z wydatkami zdradzałby zarobki. Wykres majątku zostaje, ale bez kwot na osi.
- **Odkrywanie:** dotknij ikony oka w prawym górnym rogu. Jest też w oknach, w których są kwoty. Drugie dotknięcie zakrywa je z powrotem. Przy przechodzeniu między GEM a Finansami kwoty zostają odkryte.
- **Pola formularzy** (np. saldo przy edycji konta) mają kropki, dopóki ich nie dotkniesz.
- **Kiedy zakrywają się same:** przy następnym włączeniu aplikacji i wtedy, gdy wyjdziesz z niej na dłużej niż minutę.
- **Wyłączenie:** odznacz *Więcej → Kopia i opcje → Zakrywaj kwoty po włączeniu aplikacji* albo tę samą opcję w części GEM po dotknięciu ⚙️. Kwoty widać wtedy zawsze, a ikona oka znika.

Zakrywanie dotyczy tylko ekranu: w kopii zapasowej i w plikach z eksportu są prawdziwe kwoty. Nie jest to też blokada hasłem – kto trzyma Twój odblokowany telefon, może dotknąć oka.

## Pierwsze kroki

Masz dwie drogi.

**A. Przenosisz dane z Money Managera (Orange Dog)** – patrz [Import z Money Managera](#import-z-money-managera). Konta, salda, kategorie i cała historia pojawią się od razu.

**B. Zaczynasz od zera:**
1. **Konta → + Dodaj konto.** Podaj nazwę, rodzaj i **saldo obecne** (ile jest teraz na koncie). Dla karty kredytowej podajesz **zadłużenie** – patrz niżej.
2. **Więcej → Kategorie**: zmień nazwy, emoji i kolory, dodaj własne kategorie, ustaw miesięczne budżety.
3. **Stałe → + Dodaj**: pensja, czynsz, rachunki, subskrypcje.
4. Wydatki dodajesz przyciskiem **− Wydatek** w Przeglądzie: kwota, kategoria jednym dotknięciem, konto. Kursor od razu stoi w kwocie, na początku są kategorie, których ostatnio używasz najczęściej, a przycisk **Zapisz** jest cały czas na dole okna. Przelew między własnymi kontami nie jest wydatkiem. Możesz też wpisywać je z ekranu początkowego iPhone'a, bez otwierania aplikacji: [Widżet](#widżet-wydatki-z-ekranu-początkowego).

Saldo konta zmienia każda zapisana operacja, także dopisana z datą wsteczną. Jeśli saldo się rozjedzie z bankiem, wejdź w **Konta → Edytuj** i wpisz prawidłowe saldo obecne – różnica zapisze się jako [korekta salda](#korekta-salda).

## Przegląd

- **Okres:** Dzień, Tydzień (poniedziałek–niedziela), Miesiąc, Rok albo Okres (dowolne daty). Strzałki ‹ › przesuwają okres, a „wróć do dziś” wraca do bieżącego.
- **Wydatki / Przychody:** przełącznik nad wykresem. Pod nim bilans okresu i jaka część przychodów zostaje.
- **Kategorie:** dotknięcie kategorii rozwija jej operacje z tego okresu. W widoku miesiąca pasek pokazuje wykorzystanie budżetu (czerwony po przekroczeniu).
- **Raporty pod spodem:**
  - miesiąc: każda kategoria w porównaniu z poprzednim miesiącem (gdy miesiąc jeszcze trwa – z tymi samymi dniami poprzedniego, np. 1–12 lis) i średnią z 3 poprzednich [pełnych miesięcy](#pełne-miesiące) (w młodym dzienniku – z tylu, ile ich jest). **Dotknij dowolnej kwoty**, a w dymku zobaczysz wydatki, z których się składa (w średniej – wszystkie z miesięcy średniej). Dotknięcie wydatku w dymku otwiera go do edycji, a dotknięcie poza dymkiem go zamyka;
  - rok: przychody i wydatki miesiąc po miesiącu, średnie miesięczne z pełnych miesięcy;
  - każdy okres: **największe wydatki** (dotknij, aby otworzyć) i sprzedawcy, u których wydajesz najwięcej.
- Na kafelku majątku **Inwestycje** to wszystko, co masz na kontach inwestycyjnych (np. na IKE): pozycje i wolne środki. Pod kwotą widać zysk i to, ile z niej czeka jeszcze na zakupy. Pod kafelkiem jest godzina kursów i przycisk **Odśwież**, który wczytuje nowsze.
- Na górze pojawiają się przypomnienia: operacje bez kategorii, stałe pozycje do zatwierdzenia, zbliżający się termin spłaty karty.

## Kalendarz

Kalendarz jest w zakładce **Operacje** – przełącznik **Lista / Kalendarz** na górze.

- Każdy dzień miesiąca pokazuje kwotę wydatków. Im ciemniejsze pole, tym więcej wydane.
- Zielona kropka oznacza przychód, a symbol ↻ zaplanowaną stałą pozycję.
- **Dotknij dnia**, a pod kalendarzem zobaczysz wszystkie operacje z tego dnia i zaplanowane stałe pozycje. Przycisk **+ Dodaj operację w tym dniu** wpisuje datę za Ciebie.
- Miesiąc zmieniasz strzałkami albo przesunięciem palca po kalendarzu.
- Nad kalendarzem: suma wydatków i przychodów w miesiącu oraz średni wydatek dzienny.

## Konta i karty kredytowe

**Karta kredytowa ma saldo ujemne – to Twoje zadłużenie.**
- Przy dodawaniu karty (*Konta → + Dodaj konto → Karta kredytowa*) wpisujesz **zadłużenie na karcie**, np. 1250. Saldo karty pokaże się jako −1250,00 zł.
- Możesz podać **limit** (aplikacja pokaże wykorzystanie i ile zostało do wykorzystania) i **dzień spłaty** (5 dni przed terminem w Przeglądzie pojawi się przypomnienie).
- Opcjonalnie **oprocentowanie karty** (np. 18,5%) i **minimalną spłatę** (% zadłużenia, np. 3%). Przy karcie pojawi się wtedy kwota minimalnej spłaty i szacunek odsetek, które bank naliczy, jeśli nie spłacisz całości w terminie (okres bezodsetkowy obejmuje tylko spłatę w terminie).
- **Każdy wydatek opłacony kartą** zwiększa zadłużenie: po zakupie za 200 zł saldo spada z −1250 do −1450 zł. Okno operacji przypomina o tym, gdy wybierzesz kartę.

**Spłata karty** (*Konta → Spłać kartę*):
1. Kwota jest od razu wpisana jako całe zadłużenie. Możesz ją zmienić, np. na minimalną spłatę.
2. Wybierz konto, z którego spłacasz. Aplikacja zapamięta je przy karcie.
3. Pod formularzem widać salda po spłacie, np. „karta 0,00 zł · mBank 3784,50 zł”.
4. **Spłać kartę**: zadłużenie karty spada, a z konta schodzi ta sama kwota. Spłata to przelew między Twoimi kontami, więc nie liczy się jako wydatek – wydatkami były zakupy kartą.

Inne:
- **Majątek** sumuje wszystkie aktywne konta w złotych: konta w innych walutach po bieżącym kursie NBP, konta inwestycyjne razem z aktywami, a zadłużenie kart odejmuje się samo. Pomijane są tylko konta oznaczone „Nie wliczaj do salda łącznego” (np. PPE, z którego nie możesz swobodnie korzystać) – na liście mają dopisek „poza majątkiem”. Ich przychody i wydatki nie wchodzą też do kwoty, którą odkładasz, ani do prognozy, a przelew na takie konto zmniejsza odłożoną kwotę. W raportach na Przeglądzie są widoczne jak zwykle.
- **Historia** przy koncie pokazuje wszystkie jego operacje i saldo.
- **Ukryj** chowa konto, którego już nie używasz, ale zostawia jego historię. **Usuń…** – patrz [Usuwanie i cofanie zmian](#usuwanie-i-cofanie-zmian).

## Przelew na IKE (konto powiązane z portfelem GEM)

Wpłatę na IKE, IKZE albo OKI zapisujesz raz, a trafia w dwa miejsca: do dziennika jako **przelew między Twoimi kontami** (nie wydatek, więc nie psuje budżetu) i do zakładki **GEM → Mój portfel GEM** jako **wpłata** (liczy się do rocznego limitu).

1. *Konta → + Dodaj konto* (albo **Edytuj** istniejące) → rodzaj **Konto inwestycyjne** → pole **Rachunek w portfelu GEM**: wybierz **IKE** (albo IKZE, OKI, konto zwykłe). Saldo zostaw 0.
2. Zostaw zaznaczone **Wartość konta według wyceny portfela GEM**. Konto pokazuje wtedy wszystko, co jest na rachunku: **ETF-y** po bieżących cenach i **wolne środki**, czyli pieniądze wpłacone, za które jeszcze nic nie kupiłeś. Całe konto, czyli ETF-y i wolne środki, liczy się do majątku i do inwestycji. ETF-ów nie trzeba wpisywać drugi raz – dziennik liczy je z wpisów w portfelu GEM.
3. Przy koncie jest przycisk **Wpłać na IKE**. Otwiera przelew z Twojego konta bankowego na IKE z zaznaczonym polem **„Zapisz też w portfelu GEM jako wpłatę na IKE (liczy się do limitu)”**. To samo pole pojawia się przy każdym przelewie na powiązane konto. Przelew z IKE na konto bankowe zapisze się jako wypłata.
4. Przy koncie widać, ile jest w ETF-ach, a ile w wolnych środkach, każdy fundusz z liczbą jednostek i zyskiem, sumę wpłat, wynik i **wykorzystanie limitu** w tym roku (np. „Wpłaty w 2026: 1990,00 zł z 28 260 zł limitu IKE”).

**Konto różni się od XTB?** Dotknij **Zgraj z XTB** (przy koncie albo w zakładce *GEM → Mój portfel GEM*) i przepisz z aplikacji XTB: wolne środki, pozostały limit wpłat, liczbę jednostek i wartość rynkową funduszu. Wystarczy to, co masz pod ręką – puste pola są pomijane. Aplikacja od razu pokaże:
- czego brakuje: wpłaty (wynika z limitu) albo zakupu (wynika z liczby jednostek). Podpowie datę i cenę, a po zapisaniu dopisze je do historii. Cenę zakupu funduszu w złotówkach liczy z tego, ile ubyło wolnych środków. Datę i cenę sprawdź w historii operacji XTB;
- ile wolnych środków nie tłumaczą wpisy. Mała różnica to kurs wymiany w XTB, więc poprawia koszt zakupu. Większa wchodzi do zysku, a aplikacja zapyta, czy nie brakuje zakupu albo wpłaty;
- czy cena funduszu zgadza się z XTB. Jeśli nie, zapis ją poprawi. Najlepiej przepisz wartość po 18:00, gdy giełda jest już zamknięta – poprawka obejmie wtedy także następne dni. W czasie sesji liczy się tylko do następnego odczytu kursów. Wartości, która wygląda na wartość całego konta albo nie pasuje do liczby jednostek, aplikacja nie zapisze, dopóki jej nie poprawisz;
- jaki będzie zysk po zapisaniu.

**Kupujesz albo sprzedajesz po zgraniu?** Przepisane wolne środki to stan z tej chwili. Transakcję albo wpłatę, którą zapiszesz później tego samego dnia, aplikacja doliczy. Jeśli dopiszesz zakup, którego brakowało już przy zgraniu, kwota się nie zmieni. Zawsze możesz też zgrać konto jeszcze raz.

Gdy zakup kosztował więcej, niż według wpisów było na rachunku, zakładka GEM pokaże to sama, z przyciskami **Zgraj z XTB** i **Dopisz wpłatę**.

**Skąd różnica kilku złotych względem XTB?** Prawdziwych notowań z Xetry, Amsterdamu i Londynu nie ma za darmo. Aplikacja liczy cenę funduszu na zamknięciu tych giełd z amerykańskiego ETF-u na ten sam indeks i bieżącego kursu waluty, a wynik różni się od giełdy zwykle o mniej niż 0,3%. Wartość funduszu w euro, dolarach czy funtach na IKE, IKZE i OKI jest już po odjęciu 0,5%, które XTB pobierze za przewalutowanie przy sprzedaży – tak samo pokazuje ją XTB. Dlatego zaraz po zakupie zysk jest zwykle trochę poniżej zera. Większa różnica bywa rano i w ciągu dnia przed 15:30, bo aplikacja zna wtedy tylko ostatnie zamknięcie w USA.

**A fundusz w złotówkach (LYPS.PL)?** Przy zakupie i sprzedaży nie ma przewalutowania, więc aplikacja niczego nie odejmuje: wartość to liczba jednostek razy ostatni kurs z GPW. Zaraz po zakupie zysk jest bliski zera. Kurs jest opóźniony o co najmniej 15 minut, dlatego XTB może pokazywać trochę inną wartość. Jeśli przepiszesz ją w **Zgraj z XTB**, zostanie do następnego kursu. Raz w roku fundusz wypłaca dywidendę i o tyle spada jego kurs. Zapisz ją w zakładce GEM jako **Dywidenda, odsetki** i wybierz fundusz, a stopa zwrotu nie będzie przez to zaniżona.

**Skąd różne kwoty zysku?** Na górze zakładki GEM, w tabeli *Co jest na koncie* (wiersz „Razem”) i pod wykresem całej historii jest ta sama kwota. Jeśli zysk przy funduszu jest inny, tabela pokazuje dlaczego: sprzedane jednostki, dywidendy albo **różnica w wolnych środkach**. Ta ostatnia to zwykle mały zakup, którego nie ma we wpisach: pieniędzy na rachunku już ubyło, a jednostek jeszcze nie przybyło. Procent przy funduszu jest liczony od kosztu zakupu (tak jak w XTB), a przy całym koncie – od wszystkich wpłat.

**Wpłata dodana w zakładce GEM.** Jeśli wpiszesz wpłatę w *GEM → Mój portfel GEM*, przy koncie w Finansach pojawi się ramka „W portfelu GEM jest operacja na IKE, której nie ma w Finansach”. Wybierz konto, z którego były pieniądze, i dotknij **Zapisz jako przelew**. Ramka pokazuje wpłaty od dnia powiązania konta (starsze są już zwykle w saldach).

**Edycja i usuwanie.** Zmiana kwoty lub daty przelewu poprawia też wpłatę w portfelu GEM, a usunięcie przelewu usuwa ją (z możliwością „Cofnij”).

Prywatność: Finanse i portfel GEM działają w tej samej przeglądarce na Twoim urządzeniu. Dziennik czyta i dopisuje wpłaty w portfelu GEM lokalnie – nic nie jest wysyłane. Jeśli masz włączoną synchronizację portfela GEM z prywatnym repozytorium, wpłata trafi tam przy następnym otwarciu zakładki GEM (jak każda inna wpłata w portfelu). Dane dziennika nadal nie są synchronizowane.

## Pożyczone komuś

Rodzaj konta **Pożyczone komuś** śledzi pieniądze, które ktoś jest Ci winien. Saldo jest dodatnie – to kwota do zwrotu – i liczy się do majątku (osobno jako „Pożyczone innym” w podsumowaniu i strukturze majątku, ale nie do poduszki finansowej, bo tych pieniędzy nie masz pod ręką).

1. *Konta → + Dodaj konto → Pożyczone komuś*: nazwa (np. „Pożyczka – Kuba”), kwota, **skąd pieniądze** i opcjonalnie **termin zwrotu**.
   - **przelew z konta** (np. mBank) – zapisze się przelew na konto pożyczki z datą pożyczki; majątek się nie zmienia, pieniądze zmieniają tylko miejsce;
   - **pożyczone wcześniej** – aplikacja tylko zapisze kwotę (np. pożyczka sprzed założenia dziennika), więc majątek rośnie o tę należność.
2. **Zwrot** przy koncie otwiera przelew z pożyczki na Twoje konto z kwotą do oddania (zmień ją przy zwrocie części). **Pożycz więcej** – przelew w drugą stronę.
3. Przy koncie widać, ile zostało do zwrotu, ile oddano i termin. Na 3 dni przed terminem i po nim na Przeglądzie pojawia się przypomnienie z przyciskiem „Zapisz zwrot”. Spłaconą pożyczkę możesz ukryć (Edytuj → Ukryj).

Pożyczki i zwroty to przelewy, więc nie są przychodami ani wydatkami. Jeśli część pieniędzy przepadnie, popraw kwotę w *Edytuj* – zapisze się korekta salda.

## Kredyty i pożyczki

Rodzaj konta **Kredyt / pożyczka** śledzi kredyt hipoteczny, gotówkowy, samochodowy, zakup na raty (także 0%), kredyt konsolidacyjny albo pożyczkę. Saldo jest ujemne: to kapitał, który został do spłaty (zadłużenie liczy się w majątku jak karta kredytowa).

**Dodanie kredytu** (*Konta → + Dodaj konto → Kredyt / pożyczka*):
- **Rodzaj**, **kwota z umowy**, **data uruchomienia**, **liczba rat** i **termin pierwszej raty** (jego dzień miesiąca to dzień każdej raty).
- **Kredyt spłacany od dawna?** Zaznacz „Kredyt jest już spłacany – podam stan na dziś” i przepisz z aplikacji banku: **kapitał do spłaty**, **ile rat zostało** i **termin najbliższej raty**. To dokładniejsze niż liczenie od początku, bo uwzględnia wszystkie dawne zmiany stóp.
- **Oprocentowanie**:
  - **stałe** – stopa z umowy (nominalna, nie RRSO) i opcjonalnie data końca okresu stałej stopy. Na 120 dni przed końcem przy kredycie pojawi się przypomnienie;
  - **zmienne** – stawka referencyjna (WIBOR 3M, WIBOR 6M, WIRON, EURIBOR…), jej obecna wartość i marża banku. Oprocentowanie to ich suma;
  - **0%** – raty bez odsetek.
- **Raty**: równe albo malejące; opcjonalnie **karencja** (pierwsze miesiące tylko odsetki) i **rata z harmonogramu banku**, jeśli bank podaje inną kwotę niż wyliczona.
- **Koszty**: **prowizja** (zapłacona albo doliczona do kredytu) i **ubezpieczenie oraz opłaty** co miesiąc – wchodzą do całkowitego kosztu kredytu i RRSO.
- **Spłata**: konto, z którego idą raty, i **zapisywanie rat w dzienniku**. W dniu raty część kapitałowa zapisze się jako przelew na kredyt (zmniejsza zadłużenie, nie jest wydatkiem), a odsetki z opłatami jako wydatek w kategorii **Kredyty i odsetki**. Raty zapisują się od dnia dodania kredytu (wcześniejsze są już w saldach kont).
- Na dole formularza widać na żywo: ratę, ile zostało do spłaty, koniec spłaty, odsetki do końca, całkowity koszt i RRSO.

**Przy kredycie na liście kont**: pasek spłaconego kapitału, „zostało X z Y”, najbliższa rata z podziałem na kapitał, odsetki i opłaty, oprocentowanie (np. „6,31% – WIBOR 3M 4,21% + marża 2,10%”) i liczba rat do końca. Raty widać też w **Kalendarzu**, w **Stałych** (razem z miesięczną sumą rat) i na liście najbliższych 30 dni.

**Szczegóły kredytu** (przycisk przy kredycie):
- podsumowanie: zostało do spłaty, spłacono (%), najbliższa rata, RRSO, odsetki zapłacone i do końca, prowizja, ubezpieczenie, **całkowity koszt kredytu**, nadpłaty;
- **zmiana oprocentowania**: data i nowa stopa (przy zmiennym – nowa wartość WIBOR/WIRON, marża dolicza się sama). Obowiązuje od pierwszej raty po tym dniu. Historia zmian zostaje na liście;
- **gdyby oprocentowanie się zmieniło**: rata przy −1, +1 i +2 punktach procentowych;
- **nadpłata z symulacją**: wpisz kwotę i wybierz **Skróć okres** albo **Zmniejsz ratę** – zobaczysz, o ile miesięcy krócej spłacasz albo o ile spadnie rata i ile zaoszczędzisz na odsetkach. **Zapisz nadpłatę** dopisuje przelew z wybranego konta na kredyt i przelicza harmonogram;
- **harmonogram**: każda rata z podziałem na kapitał i odsetki oraz saldo po racie (najbliższe raty albo cały).

**Dokładność.** Odsetki liczone są jak w typowym kalkulatorze kredytowym (saldo × oprocentowanie / 12, stopa z początku okresu). Bank liczy według liczby dni, więc kwoty mogą różnić się o kilka złotych. Jeśli saldo w dzienniku rozjedzie się z harmonogramem, przy kredycie pojawi się różnica i przycisk **Ustaw według harmonogramu** (korekta salda). Gdy bank przyśle nowy harmonogram, wpisz ratę z banku w *Edytuj parametry*.

## Waluty

- Przy zakładaniu konta (albo w *Edytuj*) wybierasz **walutę**: PLN, EUR, USD, GBP albo CHF. Walutę można zmienić, dopóki konto nie ma operacji.
- Kwoty na koncie w euro wpisujesz w euro. Okno operacji pokazuje od razu przeliczenie, np. „≈ 44,19 zł · kurs średni NBP 4,4185 z 2 lis 2026”.
- **W raportach** (wydatki, przychody, kategorie) operacja liczy się w złotych po kursie NBP z jej dnia. **W majątku** saldo konta walutowego liczy się po bieżącym kursie NBP.
- **Przelew między walutami**, np. z konta w złotych na konto maklerskie w euro: wpisujesz kwotę w złotych, a pole **Na konto wpłynie (EUR)** wypełnia się po kursie NBP. Wpisz tam kwotę, która faktycznie wpłynęła (np. po kursie z XTB) – tę zapiszę.
- Kursy pochodzą z tabeli A NBP i są odświeżane w dni robocze razem z aplikacją (data kursu jest widoczna w zakładce Konta).

## Konto inwestycyjne

Rodzaj konta **Konto inwestycyjne** (np. XTB, IKE, IKZE, PPE). Jego wartość to **wolna gotówka** (saldo konta) **+ aktywa** wyceniane po bieżących cenach.

**Zysk z inwestycji.** Przy każdym koncie inwestycyjnym z aktywami widać trzy liczby: **Zainwestowano** (ilość × cena zakupu, w złotych po kursie NBP z dnia zakupu), **Wartość aktywów** (po bieżących cenach i kursach) i **Zysk** w złotych i procentach. Pod spodem każda pozycja ma swój wynik, np. „zainwestowano 10 000,00 zł · +1234,50 zł (+12,3%)”; przy instrumentach w obcej walucie dodatkowo zmiana samej ceny (np. „cena w USD +9,8%”), bo zysk w złotych obejmuje też zmianę kursu waluty. Sprzedane pozycje dają **zysk zrealizowany**. **Konto w euro** (albo innej walucie) pokazuje wartość, koszt i zysk w swojej walucie – tak jak XTB – a pod spodem te same liczby w złotych (tam zysk obejmuje też zmianę kursu euro). Koszt w złotych liczony jest po kursie NBP zapamiętanym przy zapisie pozycji, więc nie zmienia się sam, gdy NBP opublikuje nowy kurs. Łączny zysk z inwestycji (kont wliczanych do majątku) widać w karcie Majątek i na Przeglądzie.

1. *Konta → przy koncie inwestycyjnym → **Aktywa***.
2. **+ Instrument z XTB**: wyszukaj dowolną akcję albo ETF z oferty XTB – po nazwie (np. „all world”), symbolu (np. „CDR”, „VWCE”) albo ISIN. Zanim cokolwiek wpiszesz, lista podpowiada ETF-y strategii GEM. Wpisz ilość i cenę zakupu za sztukę (albo od razu kwotę **Zainwestowano** – cenę aplikacja wyliczy) oraz datę zakupu. Każdy zakup możesz dodać jako osobną pozycję albo jedną pozycję ze średnią ceną. Przy instrumencie widać, skąd pochodzi jego cena.
3. **+ Fundusz ING TFI (PPE)**: wybierz fundusz i **kategorię jednostek** (w PPE zwykle E, F, S, T albo W – sprawdzisz ją w serwisie ING TFI24 przy nazwie funduszu albo w umowie PPE pracodawcy; każda kategoria ma inną cenę jednostki). Wpisz **liczbę jednostek** i **sumę wpłat** (zainwestowane środki) – średnia cena jednostki wyliczy się sama, bo ING jej nie podaje. Gdy w PPE masz kilka funduszy, a ING pokazuje tylko **łączną sumę wpłat**, wpisz liczbę jednostek przy każdym funduszu, a łączną sumę w polu **Łączna suma wpłat na fundusze** pod listą → **Rozdziel sumę na fundusze**: aplikacja podzieli ją według dzisiejszej wartości funduszy (każdy dostanie tę samą stopę zysku). Aplikacja zapamięta kategorię dla tego konta i przy kolejnym funduszu podpowie ją sama. Wycena jednostek przychodzi z ING TFI w każdy dzień roboczy.
4. **+ Obligacje skarbowe**, **+ Złoto**, **+ Kryptowaluta** – zob. [niżej](#obligacje-skarbowe-złoto-i-kryptowaluty).
5. **+ Inne aktywo (wycena ręczna)**: np. lokata, mieszkanie, kryptowaluta spoza listy. Wpisujesz wartość, a gdy się zmieni – nową wartość (aplikacja zapamięta historię wycen do wykresu). Instrument z XTB bez darmowych notowań (np. akcja z Frankfurtu) aplikacja sama doda w tym trybie, z nazwą i walutą z katalogu.
6. Opcja **Rozlicz zmianę z wolną gotówką na koncie** (domyślnie włączona):
   - nowa pozycja (albo dokupienie – większa ilość) zmniejsza wolną gotówkę o swoją wartość – tak jest, gdy kupujesz ETF za pieniądze z rachunku albo gdy saldo konta (np. z Money Managera) obejmowało już wartość ETF-ów;
   - usunięcie pozycji to sprzedaż: jej wartość wraca do gotówki, a w historii pozycja zostaje do dnia sprzedaży;
   - sama zmiana wyceny (np. wpisanie kursu z XTB) nie rusza gotówki.

   Wyłącz tę opcję, gdy saldo konta to tylko gotówka, a aktywa dopisujesz osobno.
7. **Wolna gotówka na rachunku teraz** (opcjonalnie): wpisz kwotę „Wolne środki” z XTB, a saldo konta ustawi się dokładnie na nią. Przydaje się, gdy saldo zawierało dotąd także wartość ETF-ów – reszta wartości konta to wtedy aktywa i ich zysk, a nie gotówka.

**Pozycje ze średnią ceną (bez całej historii transakcji).** Nie musisz wpisywać każdego zakupu z przeszłości. Wpisz **ilość** i **średnią cenę zakupu** z XTB (albo kwotę „Zainwestowano”), datę możesz zostawić dzisiejszą. Dla ETF-ów z Xetry, Paryża czy Londynu nie ma bezpłatnego źródła dokładnych kursów, więc po dodaniu pozycji użyj **Zgraj z XTB**. Od razu zobaczysz prawdziwą wartość i zysk, a w kolejne dni cena będzie się zmieniać razem z indeksem, który śledzi ETF. Akcje i ETF-y z GPW, ETF-y strategii GEM, fundusze ING TFI i obserwowane akcje z USA mają kursy same.

**Zgraj z XTB** (przycisk przy koncie, na którym masz akcje albo ETF-y; konto powiązane z portfelem GEM, np. IKE, ma [własne okno](#przelew-na-ike-konto-powiązane-z-portfelem-gem)). Otwórz to konto w aplikacji XTB i przepisz z niego **wartość** i **zysk** każdego ETF-u oraz **wolną gotówkę**. W XTB gotówka jest osobno w każdym planie i osobno na rachunku – dodaj tyle pól, ile widzisz kwot, a aplikacja je zsumuje. Puste pola są pomijane. Zanim zapiszesz, okno pokazuje, co się zmieni i jaki będzie zysk. Po zapisaniu wartość, zysk i gotówka są takie jak w XTB, co do grosza. Dziennik poprawia przy tym:
- **cenę** ETF-u. Gdy zgrasz konto po zamknięciu giełdy, najlepiej po 18:00, od tej ceny liczą się też kolejne dni. Cena przepisana w czasie sesji, po sesji skróconej albo w święto w USA wystarcza do następnego odczytu, bo kursy w aplikacji są wtedy z innej chwili niż w XTB;
- **liczbę jednostek i koszt**, gdy wpłaty do planu podzieliły się w XTB inaczej niż w aplikacji, np. przez pomylone udziały. Przepisz wtedy wszystkie ETF-y z tego planu. Wpłat nie trzeba usuwać ani wpisywać od nowa, a okno zaproponuje też poprawienie udziałów;
- **brakujący zakup** – dopisze go z dzisiejszą datą. Gdy liczby nie pasują do liczby jednostek, najpierw o nią zapyta;
- **wolną gotówkę** – korektą salda, która nie jest wydatkiem ani przychodem.

Każde zgranie można od razu cofnąć („Cofnij”). W następnych dniach aplikacja i XTB mogą się trochę różnić. XTB ma kursy na żywo, a tu odświeżają się mniej więcej co pół godziny i są liczone z ETF-ów z USA, więc dzisiejsze zmiany widać dopiero od 15:30, gdy otwiera się tamtejsza giełda. Po zamknięciu sesji różnica to zwykle ok. 0,1% wartości, rzadko więcej niż 0,5%. Gdy Ci przeszkadza, zgraj konto jeszcze raz po 18:00.

Gdy chcesz poprawić cenę jednego ETF-u, wpisz ją w **Aktywach** w polu **Kurs teraz z XTB** (pozycja w XTB → aktualna cena).

Na liście kont pozycje tego samego instrumentu (np. kolejne zakupy w planie) pokazują się razem: łączna ilość, koszt, wartość i zysk.

**PPE w ING – przykład.** Konto „PPE ING” (zaznacz „nie wliczaj do salda łącznego”, jeśli nie chcesz liczyć PPE do majątku) → Aktywa → + Fundusz ING TFI (PPE) → „ING Akcji”, kategoria E → 12,3456 jednostki, suma wpłat 12 100 zł → Zapisz. Przy włączonym rozliczeniu z gotówką wartość funduszu zmniejszy wolną gotówkę konta, więc jeśli saldo PPE było wpisane jako gotówka, po dodaniu funduszy zostanie ono zastąpione wyceną funduszy. Kolejne składki dopisuj przez **plan inwestycyjny** (niżej) – podzielą się na fundusze same.

### Obligacje skarbowe, złoto i kryptowaluty

**Obligacje skarbowe** (EDO, COI, ROS, ROD, TOS, DOR, ROR, OTS): *Aktywa → **+ Obligacje skarbowe***.
1. Wybierz **rodzaj** i **datę zakupu** – aplikacja wyznaczy serię (np. EDO kupione 9.11.2026 to EDO1136). Dla serii z oferty od listopada 2026 sama uzupełni **oprocentowanie w 1. roku**, **marżę** i **opłatę za wcześniejszy wykup**. Dla starszej serii przepisz je raz z serwisu obligacji PKO (Moje obligacje) albo z listu emisyjnego.
2. Wpisz **liczbę obligacji** (po 100 zł) i cenę: 100 zł przy zakupie albo 99,90 zł przy zamianie.
3. Wybierz konto, na które mają się zapisywać **odsetki i kwota z wykupu** (np. konto w PKO), albo „Nie zapisuj w dzienniku”. Zaznacz **IKE/IKZE**, jeśli obligacje są na takim koncie (bez podatku Belki i bez opłaty przy wypłacie z IKE).

Aplikacja liczy wartość według wzorów z list emisyjnych: od 2. roku COI, ROS, EDO i ROD mają inflację z GUS (ogłoszoną w miesiącu przed początkiem okresu, czyli za miesiąc o dwa wcześniejszy) + marżę, a ROR i DOR – stopę referencyjną NBP + marżę. EDO, ROS, ROD i TOS dopisują odsetki co rok, COI wypłaca je co rok, ROR i DOR – co miesiąc. Przy koncie widać: odsetki narosłe, oprocentowanie w bieżącym okresie, wypłacone odsetki, najbliższą wypłatę, datę wykupu i **ile dostaniesz na rękę przy wcześniejszym wykupie** (po opłacie i 19% podatku). Zysk pozycji obejmuje też odsetki już wypłacone (po podatku – tyle wpłynęło na konto). Gdy usuniesz obligacje przed terminem wykupu z włączonym rozliczeniem z gotówką, do gotówki trafi kwota przedterminowego wykupu na rękę (po opłacie i podatku).

**Wypłaty zapisują się same:** po terminie (przy otwarciu aplikacji) odsetki z COI, ROR i DOR trafiają na wybrane konto jako przychód w kategorii „Odsetki z obligacji” – po 19% podatku, z kwotą brutto i podatkiem w notatce. Przy wykupie zapisuje się też zwrot wartości nominalnej, a obligacje znikają z aktywów (ich wynik jest w zysku zrealizowanym). Zapisują się wypłaty od dnia dodania obligacji do aplikacji – wcześniejsze masz już na koncie w banku. Usunięta wypłata nie wraca.

Gdy GUS albo NBP nie opublikował jeszcze danych na kolejny okres, wartość jest szacunkiem (ze stałym oprocentowaniem) – aplikacja to zaznacza, a wypłata zapisze się po najbliższej aktualizacji.

**Złoto**: *Aktywa → **+ Złoto*** → wyrób (moneta bulionowa 1 oz, 1/2, 1/4 lub 1/10 oz, sztabka 1 g – 1 kg, złoto w gramach albo inny wyrób z masą i próbą), **liczba sztuk**, **cena zakupu za sztukę** i data. Wycena: gramy czystego złota × cena 1 g z NBP. To cena referencyjna – mennica w skupie zapłaci zwykle kilka procent mniej.

**Kryptowaluty**: *Aktywa → **+ Kryptowaluta*** → wyszukaj (np. „BTC”, „Ethereum”) wśród 100 największych → **ilość** (do 8 miejsc po przecinku) i **średnia cena zakupu** w złotych. Kurs w złotych z CoinGecko, odświeżany codziennie. Kryptowalutę możesz też dodać do **planu inwestycyjnego** (np. co miesiąc 200 zł w BTC).

### Plany inwestycyjne (podział wpłaty na kilka ETF-ów albo funduszy)

Tak działają plany inwestycyjne w XTB i alokacja wpłat w PPE: wpłacasz jedną kwotę, a ona dzieli się procentowo na kilka instrumentów.

1. Przy koncie inwestycyjnym: **+ Plan inwestycyjny**. Aplikacja od razu podpowiada instrumenty, które masz na koncie, z udziałami według ich obecnej wartości – popraw je tak, jak w planie w XTB (np. akcje z całego świata 70%, rynki wschodzące 20%, obligacje 10%). Suma musi dawać 100% („rozłóż po równo” dzieli równo). Udział może wynosić **0%** – instrument zostaje w planie i na koncie, ale wpłaty na niego nie idą (np. w PPE masz trzy fundusze, a całą składkę wpłacasz do jednego). Instrument możesz też usunąć z planu („usuń”) – jego jednostki na koncie zostają.
2. Instrumenty dodasz też spoza konta: **+ Instrument z XTB** (wyszukiwarka), **+ Fundusz ING TFI** (fundusz i kategoria jednostek – dla PPE) albo **+ Kryptowaluta**.
3. **Wpłata cykliczna** (opcjonalnie): kwota, dzień miesiąca, najbliższy termin i **skąd pieniądze**:
   - **z wolnej gotówki na tym koncie** – zakup zmniejsza wolną gotówkę (pieniądze przelane wcześniej, np. przelewem z banku na konto w euro – trafiają tam w walucie konta);
   - **nowy przelew z konta** (np. mBank) – wpłata sama zapisze przelew na konto inwestycyjne, a gotówka na nim się nie zmieni (pieniądze od razu idą w ETF-y). Wybierz to tylko wtedy, gdy przelewu nie zapisujesz osobno – inaczej pieniądze zejdą z konta dwa razy;
   - **spoza aplikacji** – np. składka pracodawcy do PPE (nie zmienia innych kont).
   
   Z zaznaczonym **Kupuj automatycznie** wpłata zapisze się sama w dniu terminu (po otwarciu aplikacji). Bez zaznaczenia w Przeglądzie pojawi się prośba „Wpłata do planu – Zapisz wpłatę / Pomiń” – przydaje się, gdy kwota co miesiąc jest inna (np. składka PPE zależna od pensji).
4. **Wpłać do planu**: kwota i data, a pod spodem podział – ile pójdzie na każdy instrument, po jakiej cenie i ile jednostek kupisz. Ceny funduszy ING TFI i akcji z GPW są z notowań z dnia wpłaty, a ETF-ów z Xetry czy Londynu – szacunek według indeksu. Możesz je poprawić według potwierdzenia z XTB albo ING.

   **Przychód albo przelew na konto z planem** (np. składka PPE zapisana jako przychód na koncie PPE): po zapisaniu aplikacja zapyta „Kupić jednostki za tę wpłatę?” – „Kup według planu” otwiera zakup na tę kwotę z wolnej gotówki. Gdy na koncie zostaje wolna gotówka (co najmniej 20 zł), przy planie widać „Kup za nią jednostki według planu”.

   Gdy na koncie jest wolna gotówka, wpłata domyślnie kupuje z niej. Okno wpłaty ostrzega, gdy wybierzesz przelew z banku, a na koncie są już pieniądze (przelew był pewnie zapisany osobno), albo gdy wolnej gotówki brakuje.

Każda wpłata zapisuje się jako osobne pozycje z ceną zakupu z tego dnia (dokładny koszt i historia), a na liście kont widać je razem z pozostałymi pozycjami tego instrumentu. Przy planie widać sumę wpłat, a w **Historii wpłat** – każdą wpłatę z datą, kwotą i źródłem pieniędzy. Przy wpłacie z przelewu jest **kup z wolnej gotówki** (usuwa przelew zapisany przez wpłatę), a przy każdej – **usuń** (znikają jej jednostki, przelew i kupno). Usunięcie planu nie usuwa kupionych aktywów.

**Naprawa podwójnych wpłat.** Jeśli przelew na konto inwestycyjne jest zapisany osobno, a wpłata do planu zapisała jeszcze „nowy przelew z konta”, pieniądze zeszły z banku dwa razy, a wolna gotówka się nie zmieniła. Aplikacja wykrywa takie wpłaty (przelew z tego samego konta w dniu wpłaty albo do 7 dni wcześniej, na co najmniej tę kwotę) i pokazuje na Przeglądzie baner **Napraw** – zakup przechodzi wtedy na wolną gotówkę, a pieniądze wracają na konto bankowe. Wykrywa też:
- wpłaty wpisane dwa razy (te same instrumenty, jednostki i ceny) – proponuje usunięcie jednej;
- **składkę zapisaną jako przychód i jeszcze raz jako wpłata „spoza aplikacji”** (zdarza się przy PPE). Przychody są wtedy zawyżone, a wynik inwestycji zaniżony. **Napraw** kupuje te same jednostki z pieniędzy z przychodu; liczba jednostek się nie zmienia.

Każdą naprawę można cofnąć („Cofnij”), a „To nie błąd” / „To nie duplikat” wyłącza ostrzeżenie.

**Jak liczona jest cena** (tak samo jak w portfelu GEM):
- **akcje, ETF-y, ETC i ETN z GPW i NewConnect** – kurs z giełdy: w czasie sesji ostatnia transakcja z opóźnieniem 15 minut, po sesji kurs zamknięcia. Dotyczy to także LYPS.PL, funduszu na S&P 500 ze strategii GEM na IKE;
- **fundusze ING TFI** (PPE, PPK, IKE) – wycena jednostki z ING TFI dla wybranej kategorii (raz dziennie, zwykle z 1–2-dniowym opóźnieniem);
- **ETF-y strategii GEM z innych giełd** (np. EXUS.DE, VXUS.NL, CSPX.UK, IUAA.UK, ZPR1.DE) – cena na zamknięciu giełdy funduszu, policzona z amerykańskiego ETF-u na ten sam indeks i kursu waluty z tej samej godziny. Zwykle różni się od prawdziwej o mniej niż 0,3%. W ciągu dnia zmienia się od 15:30, gdy otwiera się giełda w USA, a po 17:35 zostaje cena z zamknięcia;
- **pozostałe ETF-y UCITS** (np. VWCE, IWDA, SXR8) – od kursu przepisanego z XTB (a gdy go nie ma, od ceny zakupu) według zmiany amerykańskiego ETF-u na ten sam lub bardzo podobny indeks, przeliczonej na walutę funduszu. Zmiana jest liczona między zamknięciami giełdy, na której jest fundusz, tak jak przy ETF-ach strategii: w ciągu dnia od 15:30, a po 17:35 zostaje cena z zamknięcia. To wycena przybliżona, oznaczona „≈” (może się różnić np. o koszty funduszu i dywidendy w funduszach dystrybuujących);
- **akcje i ETF-y z USA** – kurs zamknięcia, a w czasie sesji bieżący, gdy symbol jest na liście obserwowanych (*Rynki → Instrumenty → Edytuj listę obserwowanych*); bez tego – cena zakupu;
- **obligacje skarbowe** – nominał z odsetkami według list emisyjnych (inflacja GUS, stopa referencyjna NBP);
- **złoto** – cena 1 g z NBP; **kryptowaluty** – kurs w złotych z CoinGecko;
- fundusz strategii i instrument z kursem z giełdy ma jedną cenę na wszystkich kontach: cena z zakupu nowszego niż ostatni kurs albo przepisana w **Zgraj z XTB** liczy się także na pozostałych;
- dokładną cenę zawsze widzisz w XTB albo w ING TFI24.

### Jak często odświeżają się kursy

- **Raz dziennie, rano w dni robocze**, automat robi pełną aktualizację: ceny zamknięcia, sygnał GEM, dane do wykresów.
- **W dni robocze mniej więcej co pół godziny** (od rana do wieczora) odświeża bieżące kursy: GPW i NewConnect, giełdy w USA, kursy walut i cenę złota z NBP (raz dziennie, ok. 12:00), bieżące kursy walut do wyceny portfela GEM, kryptowaluty, wyceny ING TFI. W nocy i w weekend co ok. 4 godziny, bo zmieniają się wtedy tylko kryptowaluty.
- **Otwarta strona** wczytuje nowe kursy sama: przy otwarciu, po powrocie do aplikacji i co 10 minut. Na Przeglądzie i w Kontach (a także w portfelu GEM) widać, z której godziny są, i przycisk **Odśwież**.
- Następną aktualizację odlicza zegar na GitHubie (README, krok 6). Podczas awarii GitHuba kursy mogą się spóźnić, dlatego zawsze jest przy nich godzina.

Ceny strona wczytuje z plików aplikacji (`data/teraz.js` – bieżące kursy, `data/ceny.js` – fundusze strategii i kursy walut, `data/notowania.js` – pozostałe instrumenty, `data/fundusze.js`, `data/zloto.js`, `data/krypto.js`, `data/obligacje.js`). To zwykłe pobranie gotowego pliku z tej samej strony – nic nie jest wysyłane, a blokada połączeń sieciowych (`connect-src 'none'`) działa jak dotąd.

## Majątek: wykres, struktura i prognoza

Zakładka **Majątek** odpowiada na siedem pytań.

**1. Ile mam?** Na górze **majątek netto** (aktywa minus długi), zmiana w tym miesiącu i przez 12 miesięcy oraz gotówka, inwestycje i długi – pełne kwoty z groszami. **Inwestycje** to całe konta inwestycyjne, razem z wolnymi środkami, a **gotówka** to konta w banku, oszczędności i gotówka, czyli te same sumy, co na liście kont. Ten sam kafel jest na Przeglądzie i w Kontach – dotknięcie otwiera zakładkę Majątek.

**2. Czy inwestowanie się opłaca? – Majątek dzień po dniu.** Wykres z punktem na każdy dzień (przy długiej historii – co tydzień), zakres: miesiąc, 3 miesiące, rok albo całość. Dwa widoki:
- **Cały majątek** – linia **Majątek całkowity** i linia **Majątek zarobiony**, czyli majątek bez zysków z inwestycji (to, co pochodzi z pracy, oszczędności i wpłat). Odstęp między liniami to zysk z inwestowania – widać, ile dokładnie dało inwestowanie i jaką część majątku stanowi.
- **Inwestycje** – linia **Wartość inwestycji** (wszystko, co jest na kontach inwestycyjnych: akcje, ETF-y, fundusze, obligacje, złoto, kryptowaluty, portfel GEM i wolne środki) i linia **Wpłacone pieniądze** (ta wartość bez zysku: wpłaty minus wypłaty, razem z korektami salda), jak w aplikacjach do śledzenia portfela. Zysk jest ten sam, co w widoku całego majątku i na Przeglądzie.

Pod wykresem **dzienna analiza**: o ile zmienił się majątek dziś, w tym miesiącu i w tym roku – i ile z tego dały inwestycje, a ile pieniądze zarobione (dochody minus wydatki, wpłaty). Niżej krótka **prognoza** z wariantu bazowego: majątek na koniec roku i za rok oraz ile z tego to przyszłe zyski z inwestycji. Wszystko przelicza się z Twoich operacji i cen z każdego dnia, przy każdej [aktualizacji kursów](#jak-często-odświeżają-się-kursy).
- **Zysk z inwestycji** to wartość pozycji minus ich koszt zakupu, razem z wypłaconymi odsetkami i zyskiem z pozycji już sprzedanych (po sprzedaży nie staje się „zarobiony”).
- Pozycja dopisana później z rozliczeniem gotówki (jej wartość była wcześniej w saldzie konta): zysk, który miała w dniu dopisania, liczy się od początku dziennika – majątek zarobiony nie spada w dniu dopisania pozycji.
- Aktywa z wyceną ręczną (np. mieszkanie) są na kafelku w kwocie **Inwestycje**, ale nie ma ich na wykresie inwestycji ani w zysku – ich wartość jest w majątku całkowitym i zarobionym.
- Gdy dla części okresu brakuje notowań, wartość pozycji jest tam równa cenie zakupu – w widoku inwestycji widać, do kiedy.
- Portfel GEM: wartość (ETF-y i wolne środki) i wpłaty liczone z wpisów w zakładce GEM → Mój portfel GEM.

**3. Jak się zmienia majątek?** Wykres miesiąc po miesiącu (ostatni punkt to dziś), zakres: 6 miesięcy, rok, 3 lata albo całość. Dwa widoki:
- **Majątek netto** – jedna linia;
- **Aktywa i długi** – słupki: gotówka i inwestycje nad osią, długi pod osią, a na tym linia majątku netto.

Dotknięcie wykresu pokazuje wartości z danego miesiąca, a „Pokaż liczby w tabeli” – te same dane w tabeli. Konto powiązane z portfelem GEM (np. IKE) ma w historii wartość rachunku z końca każdego miesiąca, policzoną z wpisów w portfelu GEM i cen z tego dnia.

**4. Skąd ta zmiana?** Zmiana majątku w wybranym zakresie (do dziś) rozłożona na części, które dają razem dokładnie tę zmianę:
- **odłożone z dochodów** – przychody minus wydatki, bez kont „poza majątkiem”; przelew z Twoich kont na takie konto zmniejsza tę kwotę, a [korekty sald](#korekta-salda) na zwykłych kontach liczą się jak niezapisane wydatki albo przychody;
- **wpłaty spoza budżetu** – np. składki pracodawcy do PPE (plan z wpłatą „spoza aplikacji”) i aktywa dopisane bez rozliczenia z gotówką;
- **wynik inwestycji** – zmiana zysku z inwestycji (ten sam, co na wykresie „Majątek dzień po dniu”: wartość pozycji minus koszt zakupu, z odsetkami i zyskiem ze sprzedanych);
- **pozostałe** – korekty sald na kontach inwestycyjnych (np. wolna gotówka poprawiona według brokera) i zmiany kursów walut na kontach walutowych.

Spłata kapitału kredytu nie zmienia majątku (ubywa gotówki i długu jednocześnie); odsetki są w wydatkach.

**5. Ile odkładam i z czego składa się majątek?**
- **Ile odkładasz:** średnia z ostatnich [pełnych miesięcy](#pełne-miesiące) (do 12), stopa oszczędności (jaka część przychodów zostaje), wykres kwoty odłożonej w każdym miesiącu i **poduszka finansowa** – na ile miesięcy wydatków wystarczą pieniądze z kont, oszczędności i gotówki (zwykle zaleca się 3–6 miesięcy). Pod spodem widać, które miesiące są liczone, a które pominięte i dlaczego. Jeśli poprawiałeś salda kont, zobaczysz też, ile średnio brakowało: to najpewniej wydatki, których nie ma w dzienniku, więc są odjęte od odkładanej kwoty i doliczone do wydatków przy poduszce.
- **Z czego składa się majątek:** aktywa według rodzaju (konta, oszczędności, akcje i ETF-y, portfel GEM, fundusze, obligacje skarbowe, złoto, kryptowaluty, wolne środki na inwestycje, inne) z udziałem procentowym oraz długi (kredyty, karty).

Jeśli masz kredyt, a w aplikacji nie ma tego, co za niego kupiłeś (mieszkania, samochodu), majątek netto jest zaniżony. Możesz dopisać wartość: konto inwestycyjne (np. „Nieruchomości”) → Aktywa → **Inne aktywo (wycena ręczna)**.

### Pełne miesiące

Średnie miesięczne (ile odkładasz, stopa oszczędności, poduszka finansowa, założenia prognozy, średnia kategorii w porównaniu i średnia w widoku roku) liczą się tylko z miesięcy zapisanych w całości – od pierwszego do ostatniego dnia:
- **bieżący miesiąc** wchodzi do średnich dopiero po swoim końcu – zanim wpłynie np. wypłata, jego liczby są niepełne;
- **pierwszy miesiąc dziennika** liczy się tylko wtedy, gdy pierwsza operacja jest z 1. dnia. Jeśli dziennik zaczyna się np. 15 września, wrzesień jest pominięty – wcześniejsze wpływy i wydatki z tego miesiąca (np. wypłata) mogły nie zostać zapisane.

O początku dziennika decydują wpisane i zaimportowane przychody i wydatki. Raty kredytów i odsetki z obligacji, które aplikacja zapisuje sama według harmonogramu (także wstecz), nie przesuwają go.

**6. Dokąd zmierzam? – prognoza.** Wykres pokazuje dotychczasowy majątek (linia ciągła), **wariant bazowy** (linia przerywana) i przedział od **ostrożnego** do **optymistycznego** (pasmo). Horyzont: 1 rok, 5, 10, 20 albo 30 lat. Nad wykresem: ile z prognozowanej kwoty to zyski z inwestycji, które dopiero przyjdą. Pod wykresem tabela wariantów, kamienie milowe (spłata kredytów, wyjście na plus, kolejne okrągłe kwoty, niezależność finansowa) i podpowiedź, ile daje każde dodatkowe 100 zł odkładane co miesiąc (i podnoszone o inflację) – osobno zainwestowane i trzymane w gotówce.

Prognoza opiera się na Twojej historii i nawykach:
- **Co miesiąc odkładasz** – średnia z ostatnich [pełnych miesięcy](#pełne-miesiące) (przychody minus wydatki, bez kont „poza majątkiem”). Przy krótszej historii niż 3 pełne miesiące aplikacja korzysta ze stałych pozycji (np. wynagrodzenie i rachunki) i planów inwestycyjnych – ale tylko wtedy, gdy stałe pozycje obejmują większość Twoich dochodów; bez pensji wśród stałych pozycji liczy się krótka historia.
- **Cele finansowe** – zakupy z celów (np. samochód) zmniejszają majątek w miesiącu celu, po cenie z inflacją. Przełącznik „Uwzględnij cele finansowe” pod wykresem pokazuje prognozę bez nich.
- **Z tego inwestujesz** – ile średnio co miesiąc przenosisz na konta inwestycyjne (przelewy, wpłaty do planów). Reszta zostaje w gotówce. Gdy inwestujesz więcej, niż odkładasz, różnica schodzi z gotówki, ale tylko do **poduszki finansowej**: 3 miesiące wydatków albo tyle, ile masz dziś na kontach, oszczędnościach i w gotówce, jeśli to mniej. Od tego momentu prognoza zakłada, że inwestujesz tyle, ile zostaje, a pod wykresem widać, kiedy to nastąpi.
- **Zysk z inwestycji** – wynika ze składu portfela: akcje, ETF-y i portfel GEM ok. 7% rocznie, fundusze 6%, obligacje indeksowane: inflacja + marża, obligacje zmiennoprocentowe: stopa NBP + marża, złoto: inflacja + 1,5 pkt proc., kryptowaluty 7% (z bardzo szerokim przedziałem). To założenia długoterminowe, a nie wynik z ostatnich miesięcy – krótka historia własnego portfela niczego nie przesądza.
- **Kredyty** spłacają się według harmonogramów: dług maleje, odsetki z każdą ratą są mniejsze, a po spłacie co miesiąc zostaje więcej.
- **Wpłaty spoza budżetu** (np. PPE od pracodawcy) są doliczane do inwestycji.
- Odkładane kwoty rosną razem z **inflacją** (domyślnie 3% rocznie), czyli realnie się nie zmieniają. Domyślnie wynik jest pokazany **w dzisiejszych pieniądzach** – przełącznik pod wykresem.
- Wariant ostrożny i optymistyczny: odkładana kwota mniejsza lub większa o 10–40% (im równiejsze miesiące i dłuższa historia, tym węższy przedział) i zysk z inwestycji niższy lub wyższy o kilka punktów procentowych (zależnie od składu portfela).
- Prognoza nie zależy od dnia miesiąca: aplikacja dolicza to, co zwykle jeszcze wpływa i wypływa do końca bieżącego miesiąca (np. wypłatę pod koniec miesiąca).

Każde założenie możesz zmienić w polach pod wykresem („Co miesiąc odkładasz”, „Z tego inwestujesz”, „Zysk z inwestycji”, „Inflacja”) i od razu zobaczyć wynik – np. co da odkładanie 500 zł więcej. „Przywróć założenia wyliczone z historii” wraca do wartości domyślnych. Uproszczenia: gotówka nie jest oprocentowana, podatki od przyszłych zysków nie są odliczane, a „niezależność finansowa” to popularna reguła 25-krotności rocznych wydatków.

Prognoza to szacunek przy dzisiejszych nawykach, a nie obietnica ani porada inwestycyjna: zmiana pracy, duży wydatek albo bessa mogą ją znacząco zmienić.

**7. Na co oszczędzam? – cele finansowe.** Karta **Cele finansowe** (*Majątek → + Dodaj cel*): na co oszczędzasz (np. samochód), ile kosztuje dziś, kiedy chcesz kupić, czy cena ma rosnąć z inflacją i gdzie odkładasz – osobne konto na cel (postęp z jego salda) albo kwota, którą już masz. Aplikacja tylko sugeruje – nic nie przelewa i nie zmienia sama.

Na górze karty – **podział miesięcznej nadwyżki** (przychody minus wydatki z [pełnych miesięcy](#pełne-miesiące)) w rozsądnej kolejności:
1. **poduszka finansowa** – jeśli pieniędzy na kontach, oszczędnościach i w gotówce (bez odłożonych na cele) jest mniej niż na 3 miesiące wydatków, część nadwyżki idzie najpierw na nią (brakująca kwota w 6 miesięcy, najwyżej połowa nadwyżki);
2. **cele** od najbliższego terminu;
3. **inwestycje** – reszta; aplikacja porównuje ją z tym, ile inwestujesz teraz, i podpowiada, czy do czasu zakupu inwestować mniej.

Przy każdym celu: cena w dniu zakupu, ile masz i ile brakuje, **ile odkładać co miesiąc** i **Plan i uzasadnienie**:
- **gdzie trzymać pieniądze** – im bliżej zakupu, tym bezpieczniej: do 3 miesięcy konto oszczędnościowe albo lokata, do roku obligacje roczne ROR, do 2 lat DOR, do 3 lat TOS (stałe oprocentowanie), dłużej obligacje indeksowane inflacją (COI, EDO) i część w funduszach akcji (do 20% przy 3–5 latach, 40% przy 5–8, 60% powyżej), którą na 2–3 lata przed zakupem przenosisz do bezpiecznych aktywów. Oprocentowanie obligacji jest z bieżącej oferty (aktualizowanej w dni robocze), a zysk liczony po podatku 19%;
- ile dzięki temu mniej trzeba odkładać niż bez żadnego zysku;
- **wpłata jednorazowa** – jeśli masz gotówkę ponad 6 miesięcy wydatków, ile z niej przeznaczyć od razu i ile wtedy odkładać co miesiąc;
- gdy nadwyżki nie starcza – propozycje: kiedy uzbierasz przy kwocie, na którą Cię stać (przesunięcie terminu), wstrzymanie albo zmniejszenie dokładania do inwestycji do czasu zakupu, albo pokrycie brakującej kwoty z inwestycji tuż przed zakupem (z podatkiem 19% od zysku i ryzykiem spadku kursu).

To prosty, jawny model liczony z Twoich średnich – nie porada inwestycyjna.

## Korekta salda

Korekta salda zmienia saldo konta, ale **nie jest wydatkiem ani przychodem**. Powstaje:
- gdy w *Konta → Edytuj* wpiszesz inne saldo obecne – różnica zapisze się z dzisiejszą datą (ikona ⚖️);
- przy imporcie z Money Managera – saldo początkowe i późniejsze zmiany salda kont;
- przy rozliczeniu aktywów z gotówką na koncie inwestycyjnym.

W raportach wydatków korekt nie ma, ale w zakładce Majątek liczą się do tego, **ile odkładasz**: gdy na zwykłym koncie jest mniej pieniędzy, niż wynika z wpisów, to najpewniej brakuje jakiegoś wydatku. Pomijane są korekty z pierwszego tygodnia konta (ustawianie salda początkowego) i na kontach inwestycyjnych.

Korekty widać w historii konta i w Operacjach (filtr „Korekta salda”). Można je poprawić albo usunąć jak zwykłą operację.

## Usuwanie i cofanie zmian

Wszystko można zmienić albo usunąć, ale nie przez przypadek:
- **Operacja**: dotknij jej, a potem **Usuń…** – pojawi się okno z podsumowaniem i przyciskiem *Usuń operację*. Dołączone dokumenty zostają w zakładce Dokumenty.
- **Konto**: *Konta → Edytuj → Usuń…*. Wybierasz, co zrobić z operacjami:
  - **przenieść je na inne konto** – np. gdy to samo konto jest wpisane dwa razy. Opcja „Zachowaj obecne saldo konta docelowego” zostawia saldo tego konta bez zmian;
  - **usunąć razem z kontem** – przelewy z innymi kontami zostają, więc salda pozostałych kont się nie zmienią.

  Trzeba jeszcze zaznaczyć „Tak, chcę usunąć to konto”.
- **Kategoria**: *Więcej → Kategorie → Usuń…* – operacje przenosisz do innej kategorii albo do „Do przypisania”.
- **Stała pozycja, dokument, dane z importu, cały dziennik** – też zawsze przez okno potwierdzenia.

Po każdym usunięciu przez 10 sekund widać przycisk **Cofnij**, który przywraca wszystko, jak było. Wydatek z widżetu albo z Apple Pay usunięty w dzienniku nie wraca, gdy wczytasz ten sam plik wydatki.txt jeszcze raz.

## Dokumenty: paski płacowe, paragony, umowy

- **Przy operacji**: w oknie operacji przycisk **📎 Dodaj dokument** (PDF albo zdjęcie – na iPhonie możesz od razu zrobić zdjęcie). Przy wpisywaniu wypłaty okno samo podpowiada dołączenie paska płacowego.
- **Osobno**: *Więcej → Dokumenty → Dodaj dokument* – np. PIT, umowa, wyciąg.
- Lista w *Więcej → Dokumenty* jest pogrupowana według lat. Przy każdym dokumencie: **Otwórz**, **Udostępnij / zapisz** (np. do Plików) i **Usuń…**.
- Dokumenty są zapisane tylko na tym urządzeniu. Kopia zapasowa (*Więcej → Kopia i opcje*) może je zawierać – wtedy plik kopii jest większy.

## Stałe przelewy i dochody

*Stałe → + Dodaj* (albo przy dodawaniu operacji pole **Powtarzaj**):
- typ: dochód (np. pensja), płatność (czynsz, rachunek, subskrypcja) albo przelew między kontami (np. na oszczędności);
- jak często: co tydzień, co 2 tygodnie, co 4 tygodnie, co miesiąc, co 2 miesiące, co kwartał, co rok;
- najbliższy termin i opcjonalnie ostatni termin (np. ostatnia rata).

Dwa tryby:
- **Zapisuj automatycznie** (domyślnie): w dniu terminu operacja zapisze się sama, przy otwarciu aplikacji. Gdy aplikacja była zamknięta dłużej, zaległe terminy też się zapiszą.
- **Z potwierdzeniem** (wyłącz „Zapisuj automatycznie”): dla rachunków, których kwota co miesiąc jest inna, np. prąd. W dniu terminu w Przeglądzie i w zakładce Stałe pojawi się prośba **Zapisz / Pomiń ten termin**. „Zapisz” otwiera okno z wpisaną kwotą, którą możesz poprawić.

Na górze zakładki Stałe widać stałe przychody i wydatki w przeliczeniu na miesiąc oraz ile z tego zostaje. Jeśli nie ma tam jeszcze wypłaty, przycisk **Dodaj wypłatę** otworzy okno z kwotą, kontem i terminem z dziennika, do potwierdzania co miesiąc. Niżej jest lista terminów z najbliższych 30 dni. Zaplanowane terminy widać też w kalendarzu.

## Widżet: wydatki z ekranu początkowego

Dotykasz widżetu na ekranie początkowym, wpisujesz kwotę, wybierasz kategorię i gotowe – dziennika nie trzeba otwierać. iPhone nie pozwala stronom internetowym na własne widżety, więc działa to przez aplikację **Skróty** od Apple, którą masz już w telefonie. Skrót dopisuje wydatek do pliku `wydatki.txt` w telefonie, a dziennik wczytuje go jednym przyciskiem. Wszystko działa bez internetu.

> Nie mogłem sprawdzić skrótu na prawdziwym iPhonie. Kroki opierają się na instrukcjach Apple, a wczytywanie pliku sprawdziłem na przykładowych wpisach. Nazwy czynności mogą się trochę różnić między wersjami iOS.

Te same kroki, z przyciskami do kopiowania Twoich kategorii i nazw kont, masz w aplikacji: *Finanse → Więcej → Widżet*. Najwygodniej otworzyć tę stronę i przechodzić między nią a Skrótami.

**Zanim zaczniesz – plik tylko w telefonie.** Folder aplikacji Skróty jest zwykle w iCloud Drive, więc `wydatki.txt` trafiłby też do Twojego iCloud. Żeby tak się nie stało: *Ustawienia → Twoje imię i nazwisko → iCloud → Drive* → wyłącz **Skróty**. Plik będzie wtedy w *Plikach → Na moim iPhonie → Skróty*.

### 1. Skrót (robisz raz, ok. 10 minut)

1. W *Finanse → Więcej → Widżet* dotknij **Kopiuj kategorie**. Skopiuje się lista Twoich kategorii wydatków, od najczęściej używanych.
2. Otwórz **Skróty**, dotknij **+**, a potem **Nowy skrót → Zmień nazwę**. Nazwij go jak konto, z którego płacisz, np. „Mój bank”. Przyciskiem **Dodaj czynność** dodaj po kolei:
3. **Prośba o informacje** – typ wejścia **Liczba**, pytanie „Kwota”.
4. **Tekst** – wklej skopiowane kategorie (każda w osobnym wierszu).
5. **Rozdziel tekst** (ang. *Split Text*) – podział na nowe wiersze.
6. **Wybierz z listy** – listą jest wynik kroku 5.
7. **Tekst** – wklej wzór dla swojego konta (w aplikacji jest przy nim przycisk **Kopiuj**) i zamień trzy słowa na zmienne: DATA → **Bieżąca data**, KWOTA → wynik kroku 3, KATEGORIA → wynik kroku 6. Wzór dla konta „Mój bank”:

   ```
   DATA;KWOTA;widżet;KATEGORIA;Mój bank
   ```
8. **Dołącz do pliku tekstowego** (ang. *Append to Text File*) – plik `wydatki.txt`, opcja **Utwórz nowy wiersz** włączona. Na koniec możesz dodać **Pokaż powiadomienie** z kwotą.
9. Uruchom skrót raz w aplikacji Skróty i pozwól mu zapisywać plik.

**Kilka kont:** przytrzymaj skrót → **Powiel**, zmień jego nazwę i nazwę konta na końcu wiersza z kroku 7. Przenieś te skróty do jednego folderu, np. „Wydatki” (przytrzymaj skrót → **Przenieś**).

### 2. Widżet na ekranie

1. Przytrzymaj puste miejsce na ekranie początkowym i dodaj widżet **Skróty**.
2. Mały widżet uruchamia jeden skrót, większy pokazuje kilka z wybranego folderu (np. po jednym na konto).
3. Przytrzymaj widżet → **Edycja widżetu** i wskaż skrót albo folder „Wydatki”.

Ten sam skrót uruchomisz też stuknięciem w tył iPhone'a: *Ustawienia → Dostępność → Dotyk → Stuknięcie w tył*.

### 3. Wczytanie do dziennika

*Finanse → Więcej → Widżet → **Wczytaj wydatki z widżetu*** i wskaż `wydatki.txt` z folderu Skróty (w iCloud Drive albo *Na moim iPhonie*).

- Możesz to robić raz dziennie albo raz w tygodniu – każdy wydatek trafia do dnia, w którym go wpisałeś.
- Pliku nie trzeba czyścić. Wpisy wczytane wcześniej są pomijane, a usunięte w dzienniku nie wracają.
- Ten sam plik może zbierać płatności Apple Pay i wydatki z widżetu.
- Pod przyciskiem widać, ile wydatków jest z widżetu i które wiersze mają błąd (np. słowo KWOTA niezamienione na zmienną).

Wiersz w pliku ma postać `data;kwota;widżet;kategoria;konto`, a po koncie możesz dopisać `;opis`. Nazwa konta musi być taka jak w dzienniku. Wydatek z nieznaną albo pustą kategorią trafi do okna **Do przypisania**.

### Gdy coś nie działa

- **„Nie można wczytać” w widżecie** – dodaj na początku skrótu czynność **Kontynuuj skrót w aplikacji**.
- **Otwiera się aplikacja Skróty** – iOS robi to, gdy nie może wykonać czynności w samym widżecie. Dokończ wpis tam, zapisze się tak samo.
- **Błąd zapisu po wyłączeniu iCloud** – w czynności **Dołącz do pliku tekstowego** dotknij pola pliku i wskaż folder **Skróty** jeszcze raz.
- **Bez wybierania kategorii** – pomiń kroki 1 i 4–6, a we wzorze zostaw puste miejsce zamiast słowa KATEGORIA. Kategorię wybierzesz po wczytaniu.
- **Nowa kategoria** – dopisz ją w skrócie w kroku 4, tak samo jak w dzienniku.

## Kopia zapasowa

*Finanse → Więcej → Kopia i opcje → **Eksportuj kopię*** zapisuje jeden plik z całym dziennikiem i **portfelem GEM** (wpisy z IKE, IKZE, OKI i konta zwykłego), a jeśli zaznaczysz – także z dokumentami. Zapisz go w *Plikach*.

- **Wczytaj kopię…** na nowym telefonie albo po wyczyszczeniu przeglądarki odtwarza dziennik i portfel GEM. Zaraz potem można to cofnąć.
- Ten sam plik wczytasz też w *GEM → Mój portfel GEM* – stamtąd odtworzy się tylko portfel GEM.
- Klucz do synchronizacji portfela GEM z prywatnym repozytorium nie jest zapisywany w kopii.
- Starsze kopie, bez portfela GEM, nadal się wczytują.

## Import z Money Managera

Przenosi dane z aplikacji *Money Manager: finanse, przychody i wydatki* (Orange Dog), która zapisuje kopię zapasową jako plik **.mmbackup**.

1. W Money Managerze utwórz kopię zapasową i zapisz plik `.mmbackup` w aplikacji *Pliki* na iPhonie (np. *Na moim iPhonie*).
2. W dzienniku: *Finanse → Więcej → Import → Wybierz plik .mmbackup* i wskaż ten plik.
3. Pojawi się **kreator importu** w trzech krokach. Każdą propozycję możesz zmienić:
   - **Konta** – dla każdego konta z Money Managera: *połącz z kontem z dziennika* (aplikacja sama proponuje konto o podobnej nazwie, nawet z literówką, np. „MBNAK DEBIT” → „mBank konto”), *nowe konto* albo *nie importuj*. Operacje, które już są na połączonym koncie (ta sama kwota, data ± 1 dzień), nie zostaną dodane drugi raz. Opcja „Ustaw salda połączonych kont tak jak w Money Managerze” ustawia saldo z kopii.
   - **Kategorie** – dla każdej kategorii z Money Managera: odpowiednik w dzienniku (np. „Jedzenie na mieście” → „Restauracje i kawiarnie”, „Hobby” → „Rozrywka i hobby”), *nowa kategoria* albo *Do przypisania*. Gdy kategoria ma 3 operacje lub więcej, a nie ma odpowiednika, aplikacja proponuje utworzenie nowej. Przy mniejszej liczbie operacji trafiają one do „Do przypisania”, żeby lista kategorii została przejrzysta.
   - **Stałe płatności** – stałe płatności z Money Managera (np. czynsz, abonament) trafią do zakładki Stałe z kolejnym terminem.
4. **Importuj.** Przez 10 sekund możesz jeszcze kliknąć *Cofnij*.

**Korekty salda.** Money Manager zapisuje saldo początkowe przy zakładaniu konta i każdą zmianę salda (np. aktualizację wyceny XTB albo PPE) jako operację bez kategorii. Takie operacje są importowane jako [korekty salda](#korekta-salda): zmieniają saldo konta, ale nie są liczone jako przychody ani wydatki – tak samo jak w Money Managerze.

**Dane z pierwszej wersji importu.** Pierwsza wersja importu liczyła korekty salda jako przychody i wydatki (stąd bardzo duże kwoty) i tworzyła nowe konta zamiast łączyć je z istniejącymi. Po aktualizacji aplikacji:
- korekty zostaną poprawione automatycznie (zobaczysz komunikat w Przeglądzie);
- aby połączyć konta ze swoimi: *Więcej → Import → Wybierz plik .mmbackup* → w kreatorze kliknij **usuń poprzedni import** → sprawdź propozycje → **Importuj**.

**Usunięcie danych z importu**: *Więcej → Import → Usuń dane z importu…* usuwa operacje, stałe pozycje oraz konta i kategorie utworzone przy imporcie (o ile nie mają Twoich operacji). Konta połączone z Twoimi wracają do sald sprzed importu.

**Ponowny import** tej samej albo nowszej kopii nic nie zdubluje. Dojdą nowe operacje, a zmiany i usunięcia z Money Managera zostaną uwzględnione. Operacji zmienionych już w dzienniku import nie nadpisze. Aplikacja zapamiętuje, z czym połączono konta i kategorie, więc kolejne importy są szybkie.

> Import sprawdziłem na prawdziwej kopii .mmbackup (z listopada 2026 r.): salda wszystkich kont zgadzają się z Money Managerem, a przychody i wydatki obejmują tylko prawdziwe operacje.

## Apple Pay: okienko z kategoriami przy każdej płatności

iOS nie pozwala stronom ani zwykłym aplikacjom czytać historii płatności z Portfela. Interfejs Apple (FinanceKit) działa tylko w USA i tylko dla Apple Card.

Działa natomiast **automatyzacja w aplikacji Skróty**. Uruchamia się przy każdej płatności Apple Pay dowolną kartą z Portfela i dostaje kwotę, sprzedawcę i nazwę karty. Skrót **najpierw od razu zapisuje płatność** w pliku tekstowym w telefonie, a dopiero potem pokazuje listę Twoich kategorii i dopisuje wybór. Aplikacja wczytuje ten plik jednym przyciskiem i łączy oba wiersze tej samej płatności w jedną operację.

Płacisz też kartą fizyczną, BLIK-iem albo gotówką? Takie wydatki najszybciej wpiszesz [z widżetu](#widżet-wydatki-z-ekranu-początkowego). Trafiają do tego samego pliku.

**Czy Apple Pay jest już podłączone?** Nie samo z siebie – dopóki nie ustawisz automatyzacji w Skrótach (kroki niżej), dziennik nie dostaje żadnych płatności. Stan sprawdzisz w *Finanse → Więcej → Apple Pay*: jest tam data ostatniego importu, liczba wierszy w pliku, nowe płatności, uzupełnione kategorie, wiersze z błędem (z opisem przyczyny) i lista kart przypisanych do kont.

**Z jakiej karty była płatność.** Skrót zapisuje nazwę karty z Portfela (np. „mBank Visa”). Gdy pierwszy raz pojawi się płatność kartą, która nie jest przypisana do żadnego konta, w Przeglądzie zobaczysz okienko **Karty bez przypisanego konta**. Wybierz konto i kliknij **Przypisz** – ta i kolejne płatności tą kartą trafią na to konto. Jeśli to karta kredytowa, zakup od razu zwiększy jej zadłużenie.

> Nie mogłem przetestować Skrótu na prawdziwym iPhonie. Opis bazuje na funkcjach iOS 17–26. Nazwy akcji mogą się nieco różnić między wersjami systemu (w nawiasach podaję nazwy angielskie).

### Dlaczego okienko z kategoriami często się nie pokazuje i skąd komunikat „skrót nie zadziałał poprawnie”

Automatyzacja z opcją *Uruchom natychmiast* działa w tle. Akcja **Wybierz z listy** potrzebuje jednak Twojej reakcji na ekranie, a przy płatności telefon zwykle jest zablokowany (płacisz z ekranu blokady). iOS pokazuje wtedy listę jako małe powiadomienie, które łatwo przeoczyć. Jeśli nie wybierzesz kategorii w ciągu kilkudziesięciu sekund albo zamkniesz okno, iOS **przerywa cały skrót** i wyświetla komunikat o błędzie automatyzacji.

W pierwszej wersji instrukcji zapis do pliku był **po** liście, więc przerwany skrót oznaczał płatność, która w ogóle nie trafiła do pliku. Nowa wersja zapisuje płatność **przed** pokazaniem listy:

- płatność jest w pliku zawsze, nawet gdy lista się nie pokaże, wygaśnie albo iOS przerwie skrót,
- wybrana kategoria dopisuje się jako drugi wiersz, a aplikacja łączy oba wiersze przy imporcie,
- płatności bez kategorii trafiają do okna **Do przypisania**, a „Zapamiętaj dla tego sprzedawcy” sprawia, że kolejne zakupy w tym sklepie dostają kategorię same.

Komunikat o błędzie może się nadal czasem pojawić, gdy lista wygaśnie. Nic wtedy nie ginie. Jeśli komunikaty przeszkadzają, wybierz **tryb cichy** (niżej).

Drugą przyczyną braku okienka jest sam wyzwalacz: uruchamia się dopiero wtedy, gdy Portfel dostanie od banku informację o transakcji. Jeśli w *Portfelu → karta → Ostatnie transakcje* nie widać płatności (albo widać ją bez kwoty i sklepu), ten bank nie przekazuje danych do Portfela i automatyzacja nie ma czego zapisać.

### 1. Pliki tylko na iPhonie (bez iCloud)

Aby plik z wydatkami nie trafiał do iCloud: *Ustawienia → [Twoje imię] → iCloud → Drive* → wyłącz synchronizację dla aplikacji **Skróty**. Folder Skrótów będzie wtedy w *Plikach → Na moim iPhonie → Skróty*. Jeśli po tej zmianie akcja zapisu zgłasza błąd, otwórz w niej pole pliku i wskaż folder **Skróty** ręcznie.

### 2. Automatyzacja krok po kroku

Lista kategorii jest wpisana w samym skrócie, więc nie trzeba pobierać żadnego pliku. Akcje dodajesz przyciskiem **Dodaj czynność** / ikoną wyszukiwania na dole ekranu – wpisz fragment nazwy (podany niżej), a potem dotknij akcji. Kolejność akcji zmienisz, przytrzymując akcję i przeciągając ją wyżej lub niżej.

**Masz już automatyzację z poprzedniej instrukcji?** Nie musisz zaczynać od nowa. Otwórz ją (*Skróty → Automatyzacja* → dotknij jej), dodaj na samej górze kroki 4 i 5 z listy poniżej (Tekst z pustą kategorią i Dołącz do pliku tekstowego), a w akcji **Wybierz z listy** popraw pole **Komunikat**. Reszta zostaje bez zmian.

1. Otwórz **Skróty** → zakładka **Automatyzacja** (na dole) → **+** (albo **Nowa automatyzacja**).
2. Przewiń listę wyzwalaczy i wybierz **Portfel** (w niektórych wersjach iOS: **Transakcja**). Wymaga iOS 17 lub nowszego.
3. **Karty:** zaznacz karty z Portfela (albo wszystkie). **Kategorie** zostaw wszystkie. Zaznacz **Uruchom natychmiast** (bez pytania). → **Dalej** → **Nowy pusty skrót**.
4. **Zapis płatności – akcja Tekst** (wyszukaj „tekst”, ang. *Text*). Wpisz pięć pól oddzielonych średnikiem, wstawiając zmienne z paska nad klawiaturą:
   - **Bieżąca data** → dotknij jej i ustaw **Format daty: ISO 8601** (z godziną);
   - `;` → **Dane wejściowe skrótu** → **Kwota**;
   - `;` → **Dane wejściowe skrótu** → **Sprzedawca**;
   - `;;` (dwa średniki – kategoria zostaje pusta);
   - **Dane wejściowe skrótu** → **Karta** (może się nazywać „Karta lub karta Wallet” / „Nazwa”).

   Gotowy tekst wygląda tak: `Bieżąca data;Kwota;Sprzedawca;;Karta`.
5. Akcja **Dołącz do pliku tekstowego** (wyszukaj „dołącz”, ang. *Append to Text File*). Tekst: wynik kroku 4. Plik/ścieżka: `wydatki.txt`. Włącz **Utwórz nowy wiersz**. Od tej chwili płatność jest zapisana, cokolwiek stanie się dalej.
6. Akcja **Lista** (wyszukaj „lista”, ang. *List*). Wpisz po kolei nazwy kategorii, **dokładnie tak jak w aplikacji** (*Finanse → Więcej → Kategorie*), np. „Zakupy spożywcze”, „Restauracje i kawiarnie”, „Transport i paliwo”… Na końcu dodaj dwie pozycje: **Później** i **Pomiń**.
7. Akcja **Wybierz z listy** (wyszukaj „wybierz z”, ang. *Choose from List*). Powinna sama połączyć się z Listą z kroku 6. Rozwiń ją (strzałka) i w polu **Komunikat** (ang. *Prompt*) wpisz `Kategoria:`, a potem wstaw zmienne: **Dane wejściowe skrótu** → **Kwota** i **Dane wejściowe skrótu** → **Sprzedawca**. Przełącznik **Zaznaczanie wielokrotne** zostaw wyłączony.
8. **Zapis kategorii – akcja Tekst**. Tak samo jak w kroku 4, ale w czwartym polu wstaw **Wybrany element** (wynik kroku 7): `Bieżąca data;Kwota;Sprzedawca;Wybrany element;Karta`.
9. Akcja **Dołącz do pliku tekstowego**. Tekst: wynik kroku 8. Ten sam plik `wydatki.txt`, **Utwórz nowy wiersz** włączone.
10. *(opcjonalnie)* Akcja **Pokaż powiadomienie**: `Zapisano: Kwota – Wybrany element`.
11. **Gotowe** (prawy górny róg).

W skrócie kolejność akcji to: **Tekst → Dołącz do pliku → Lista → Wybierz z listy → Tekst → Dołącz do pliku**.

**Tryb cichy** (bez okienek i bez komunikatów o błędach): zostaw tylko kroki 1–5. Każda płatność trafi do pliku bez kategorii. Po imporcie przypiszesz kategorie w oknie **Do przypisania**, zaznaczając „Zapamiętaj dla tego sprzedawcy” – po kilku tygodniach większość płatności będzie dostawać kategorię automatycznie.

**Sprawdzenie:** zapłać telefonem (np. drobny zakup). Potem w *Plikach* otwórz `wydatki.txt` w folderze **Skróty** (w iCloud Drive albo Na moim iPhonie). Po płatności powinien tam być jeden wiersz z pustą kategorią (`…;Biedronka;;mBank Visa`), a po wyborze z listy – drugi z kategorią. Brak pierwszego wiersza oznacza, że automatyzacja się nie uruchomiła (zob. przyczyny wyżej) albo zapis do pliku zgłosił błąd.

Co oznaczają pozycje na liście:
- **Pomiń** – płatność zostanie usunięta przy imporcie (np. zwrot, przelew między kontami).
- **Później** – płatność trafi do aplikacji jako „Do przypisania”; kategorię wybierzesz przy imporcie.
- Zamknięcie listy, jej wygaśnięcie albo błąd skrótu – płatność zostaje zapisana bez kategorii (też trafi do „Do przypisania”).

Gdy dodasz albo zmienisz kategorię w aplikacji, popraw też akcję **Lista** w skrócie (Skróty → Automatyzacja → dotknij automatyzacji). Pomocą jest przycisk *Więcej → Apple Pay → Pobierz kategorie.txt*, który zapisuje aktualne nazwy do skopiowania.

**Jeśli nie ma akcji „Dołącz do pliku tekstowego”** (inna wersja iOS): użyj akcji **Dołącz do notatki** (aplikacja Notatki, ang. *Append to Note*) z notatką „Wydatki” – w obu miejscach (kroki 5 i 9). Raz na jakiś czas skopiuj zawartość notatki i wklej ją w *Więcej → Apple Pay → Wklej wpisy ręcznie*.

Płatność trafi na konto, przy którym w polu **Karty w Apple Pay** wpiszesz nazwę karty z Portfela (np. „mBank Visa”). Jeśli to karta kredytowa, zakup od razu zwiększy jej zadłużenie.

### 3. Import do aplikacji

*Finanse → Więcej → Apple Pay → Importuj wydatki.txt* → wybierz plik z folderu Skróty.
- Oba wiersze tej samej płatności (bez kategorii i z kategorią) łączą się w jedną operację: ta sama kwota, sprzedawca i karta, do 15 minut różnicy. Działa to także wtedy, gdy zaimportujesz plik pomiędzy zapisem płatności a wyborem kategorii – kategoria uzupełni się przy następnym imporcie.
- Wpisy już zaimportowane są pomijane, więc plik może się wydłużać, a Ty importujesz go tyle razy, ile chcesz. Działają też pliki zapisane według poprzedniej instrukcji (jeden wiersz z kategorią).
- Płatności bez kategorii otwierają się od razu w oknie **Do przypisania**: kategoria jednym dotknięciem, z opcją zapamiętania dla tego sprzedawcy.
- Po imporcie w *Więcej → Apple Pay* zobaczysz podsumowanie: ile wierszy przeczytano, ile płatności dodano, ile kategorii uzupełniono i które wiersze mają błąd (np. „brak kwoty” – bank nie przekazał kwoty do Portfela, albo „nie rozpoznano daty” – w akcji Tekst nie ustawiono formatu ISO 8601).

Format wiersza, jeśli chcesz coś wkleić ręcznie (*Wklej wpisy ręcznie*):

```
2026-11-02T14:33:00+01:00;45,20 zł;Biedronka;;mBank Visa
2026-11-02T14:33:20+01:00;45,20 zł;Biedronka;Zakupy spożywcze;mBank Visa
```

### Ograniczenia automatyzacji

- Działa tylko dla **płatności Apple Pay** (telefonem lub zegarkiem). Nie obejmuje płatności fizyczną kartą, BLIK-iem, przelewów ani poleceń zapłaty. Te operacje dodasz [z widżetu](#widżet-wydatki-z-ekranu-początkowego), z wyciągu CSV, ręcznie albo jako stałe pozycje.
- Niektórzy wydawcy kart nie przekazują kwoty albo nazwy sprzedawcy. Takie wiersze aplikacja pokaże w podsumowaniu importu jako błędne albo bez nazwy sklepu.
- Automatyzacja może się uruchomić także dla płatności odrzuconej. Taki wpis usuniesz w aplikacji.
- Przy zablokowanym telefonie lista pojawia się jako powiadomienie. Dotknij go, aby wybrać kategorię – a jeśli nie zdążysz, płatność i tak jest już zapisana.

## Import wyciągu z banku (CSV)

Automatyczne podłączenie konta bankowego (open banking, PSD2) wymaga licencjonowanego pośrednika i stałego połączenia z internetem. To sprzeczne z zasadą „dane nie wychodzą do sieci”, dlatego dziennik korzysta z eksportu CSV, który każdy polski bank udostępnia w bankowości internetowej.

1. W bankowości internetowej pobierz historię operacji w formacie **CSV**.
2. *Finanse → Więcej → Import → Wybierz plik CSV*.
3. Aplikacja sama rozpozna:
   - kodowanie (UTF-8 albo Windows-1250, typowe dla polskich banków);
   - separator i wiersz nagłówka;
   - kolumny daty, kwoty, opisu i kontrahenta.

   Możesz je poprawić i zobaczyć podgląd przed importem.
4. Wybierz konto. Opcja **Zachowaj obecne saldo konta** (domyślnie włączona) jest dla historii, która jest już ujęta w saldzie wpisanym przy zakładaniu konta: operacje dojdą do raportów, a saldo się nie zmieni.
5. Kliknij **Importuj**. Reguły przypiszą kategorie.

Duplikaty są pomijane. Dotyczy to też płatności zapisanej wcześniej z Apple Pay, która pojawia się w wyciągu: ta sama kwota, data w odstępie do 3 dni i nazwa sprzedawcy w opisie operacji. Taka płatność nie zostanie policzona drugi raz, a dostanie przypisanie do konta z wyciągu.

## Reguły

Gdy w oknie „Do przypisania” zaznaczysz *Zapamiętaj*, kolejne płatności u tego sprzedawcy dostaną kategorię same. Wielkość liter i polskie znaki nie mają znaczenia, więc „ŻABKA” i „ZABKA” to ta sama reguła. Reguły przejrzysz i dodasz ręcznie w *Więcej → Kategorie*.
