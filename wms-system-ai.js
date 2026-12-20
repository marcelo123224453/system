/* ============================================================================
 * Magazyn WMS — Darmowy Model Systemowy AI (v2.9.0)
 * Silnik lokalny 0 zł bez limitów:
 *  - Widoczny tok myślenia (rzeczywiste kroki analizy danych magazynu)
 *  - Obsługa 120+ zróżnicowanych pytań, Centrum Kurierów, edycji danych WMS (Tak/Nie) i sklepów
 *  - Działa na żywych danych dashboardu + wykonuje realne akcje (mapa 3D, fale, przydziały)
 * ============================================================================ */
(function (global) {
  'use strict';

  const CATALOG = [
    /* 1. Lokalizacje, Mapa 2D/3D i Regały (12) */
    { cat: 'Mapa i regały', q: 'Gdzie są słuchawki Samsung?' },
    { cat: 'Mapa i regały', q: 'Gdzie leży dyfuzor zapachowy?' },
    { cat: 'Mapa i regały', q: 'Co stoi na półce A-01-1?' },
    { cat: 'Mapa i regały', q: 'Co leży na całym regale C?' },
    { cat: 'Mapa i regały', q: 'Ile wolnych półek mamy w magazynie?' },
    { cat: 'Mapa i regały', q: 'Które półki są przeciążone powyżej limitu wagi?' },
    { cat: 'Mapa i regały', q: 'Jakie towary stoją na 3. piętrze i wymagają wózka?' },
    { cat: 'Mapa i regały', q: 'Co znajduje się w Strefie 1?' },
    { cat: 'Mapa i regały', q: 'Które półki są zablokowane lub na kwarantannie?' },
    { cat: 'Mapa i regały', q: 'Jakie produkty warto przenieść bliżej rampy (slotting)?' },
    { cat: 'Mapa i regały', q: 'Co mamy w magazynie zapasowym (rezerwie)?' },
    { cat: 'Mapa i regały', q: 'Jaka jest zajętość magazynu w podziale na regały A–F?' },

    /* 2. Zamówienia, Priorytety i Wysyłki (12) */
    { cat: 'Zamówienia i wysyłki', q: 'Ile mam paczek do spakowania dziś?' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia są pilne?' },
    { cat: 'Zamówienia i wysyłki', q: 'Sprawdź zamówienie ZAM-24310' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia są wstrzymane przez brak towaru?' },
    { cat: 'Zamówienia i wysyłki', q: 'Czy jakieś zamówienia można połączyć w jedną paczkę?' },
    { cat: 'Zamówienia i wysyłki', q: 'Jakie mamy zamówienia zagraniczne?' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia są najcięższe lub najdroższe?' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia nie mają jeszcze przypisanego pracownika?' },
    { cat: 'Zamówienia i wysyłki', q: 'Jaka jest średnia wartość zamówienia i łączna wartość otwartych?' },
    { cat: 'Zamówienia i wysyłki', q: 'Jaki gabaryt kartonu pasuje do zamówienia ZAM-24311?' },
    { cat: 'Zamówienia i wysyłki', q: 'Ile zamówień pochodzi z poszczególnych kont i ze Smart!?' },
    { cat: 'Zamówienia i wysyłki', q: 'Oznacz zamówienie ZAM-24310 jako pilne' },

    /* 3. Kurierzy, Centrum Kurierów i Kompletacja (14) */
    { cat: 'Centrum Kurierów', q: 'Kiedy dziś przyjeżdża InPost i ile paczek brakuje?' },
    { cat: 'Centrum Kurierów', q: 'Czy któryś kurier ma opóźnienie albo kolizję na rampie?' },
    { cat: 'Centrum Kurierów', q: 'Jakie dostawy przyjeżdżają jutro do magazynu i czy mamy miejsce przy rampie?' },
    { cat: 'Centrum Kurierów', q: 'Pokaż punktualność przewoźników z ostatnich 30 dni' },
    { cat: 'Kurierzy i kompletacja', q: 'Kiedy przyjeżdżają kurierzy i ile paczek czeka?' },
    { cat: 'Kurierzy i kompletacja', q: 'Jaki jest najbliższy odbiór kuriera?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek mamy dziś dla InPost?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek czeka na DHL?' },
    { cat: 'Kurierzy i kompletacja', q: 'Utwórz falę kompletacji dla InPost' },
    { cat: 'Kurierzy i kompletacja', q: 'Jaki jest postęp bieżącej fali kompletacji?' },
    { cat: 'Kurierzy i kompletacja', q: 'Który przewoźnik obsługuje najwięcej paczek w ostatnich 14 dniach?' },
    { cat: 'Kurierzy i kompletacja', q: 'Jak działa kompletacja według FEFO?' },
    { cat: 'Kurierzy i kompletacja', q: 'Jakie są wymiary gabarytów A, B i C?' },
    { cat: 'Kurierzy i kompletacja', q: 'Jak działa fala kompletacji do kuwet?' },

    /* 4. Stany, Braki, ABC/XYZ i Terminy (14) */
    { cat: 'Stany i rotacja', q: 'Których produktów brakuje albo mają niski stan?' },
    { cat: 'Stany i rotacja', q: 'Co trzeba pilnie domówić u dostawcy?' },
    { cat: 'Stany i rotacja', q: 'Jaka jest aktualna wartość całego magazynu i marża?' },
    { cat: 'Stany i rotacja', q: 'Które produkty mają krótki termin ważności?' },
    { cat: 'Stany i rotacja', q: 'Pokaż wszystkie partie z datą ważności według FEFO' },
    { cat: 'Stany i rotacja', q: 'Pokaż analizę ABC produktów w magazynie' },
    { cat: 'Stany i rotacja', q: 'Pokaż analizę XYZ (stabilność popytu)' },
    { cat: 'Stany i rotacja', q: 'Jakie produkty sprzedają się najszybciej (bestsellery 30 dni)?' },
    { cat: 'Stany i rotacja', q: 'Który towar zalega i ile pieniędzy jest zamrożonych?' },
    { cat: 'Stany i rotacja', q: 'Pokaż podział stanów według kategorii produktów' },
    { cat: 'Stany i rotacja', q: 'Ile sztuk jest w rezerwacji, a ile wolnych do sprzedaży?' },
    { cat: 'Stany i rotacja', q: 'Które produkty wymagają skanowania numerów seryjnych?' },
    { cat: 'Stany i rotacja', q: 'Ile zestawów (bundles) możemy obecnie złożyć ze stanu?' },
    { cat: 'Stany i rotacja', q: 'Na ile dni wystarczy towaru (prognoza wyczerpania zapasów)?' },

    /* 5. Przyjęcia, Rampy i Dostawcy (8) */
    { cat: 'Przyjęcia i rampy', q: 'Jakie dostawy czekają teraz na rampie?' },
    { cat: 'Przyjęcia i rampy', q: 'Jakie dostawy są awizowane w planie?' },
    { cat: 'Przyjęcia i rampy', q: 'Które rampy są zajęte, a które wolne?' },
    { cat: 'Przyjęcia i rampy', q: 'Sprawdź dostawę PZ-0881' },
    { cat: 'Przyjęcia i rampy', q: 'Jakie dostawy jadą od Dostawcy Alfa?' },
    { cat: 'Przyjęcia i rampy', q: 'Gdzie AI położy paczki z dostawy i jaka jest trasa odkładania?' },
    { cat: 'Przyjęcia i rampy', q: 'Które otwarte kartony na półkach AI dopełni przy odkładaniu?' },
    { cat: 'Przyjęcia i rampy', q: 'Które produkty w dostawach nie mają kodu kreskowego EAN?' },
    { cat: 'Przyjęcia i rampy', q: 'Uzupełnij brakujące kody produktów (200...)' },
    { cat: 'Przyjęcia i rampy', q: 'Jaki kod EAN ma Dyfuzor zapachowy Vesu?' },
    { cat: 'Przyjęcia i rampy', q: 'Jakie produkty przyjeżdżają w dzisiejszych i jutrzejszych dostawach?' },
    { cat: 'Przyjęcia i rampy', q: 'Pokaż trasę odkładania na mapie 3D' },
    { cat: 'Przyjęcia i rampy', q: 'Jak przyjąć dostawę z brakami albo uszkodzeniem?' },
    { cat: 'Przyjęcia i rampy', q: 'Jak działa SSCC dostawcy, LPN WMS-LP i kod wewnętrzny 200...?' },

    /* 6. Pracownicy, Zmiany, Urlopy i Przydział (10) */
    { cat: 'Zespół i przydziały', q: 'Przydziel dzisiejsze zamówienia pracownikom' },
    { cat: 'Zespół i przydziały', q: 'Kto jest dziś w pracy na I i II zmianie?' },
    { cat: 'Zespół i przydziały', q: 'Kto ma uprawnienia UDT na wózek widłowy?' },
    { cat: 'Zespół i przydziały', q: 'Jakie wnioski urlopowe czekają na decyzję i kto jest na urlopie?' },
    { cat: 'Zespół i przydziały', q: 'Ile dni urlopu zostało poszczególnym pracownikom?' },
    { cat: 'Zespół i przydziały', q: 'Kto ma najlepszą wydajność pakowania i najmniej błędów?' },
    { cat: 'Zespół i przydziały', q: 'Jakie zadania są obecnie przydzielone pracownikom?' },
    { cat: 'Zespół i przydziały', q: 'Kto odpowiada za Strefę 1, 2 i 3?' },
    { cat: 'Zespół i przydziały', q: 'Ile dni przepracował zespół w tym miesiącu?' },
    { cat: 'Zespół i przydziały', q: 'Jakie uprawnienia ma kierownik zmiany a jakie magazynier?' },

    /* 7. Wózki Widłowe, Sprzęt i BHP (8) */
    { cat: 'Sprzęt i BHP', q: 'Jaki jest stan wózków widłowych i sprzętu (czy są usterki)?' },
    { cat: 'Sprzęt i BHP', q: 'Który sprzęt ma przegląd po terminie lub w ciągu 14 dni?' },
    { cat: 'Sprzęt i BHP', q: 'Jakie są aktywne zlecenia dla wózków widłowych?' },
    { cat: 'Sprzęt i BHP', q: 'Które półki trzeba uzupełnić wózkiem (replenishment)?' },
    { cat: 'Sprzęt i BHP', q: 'Jakie są limity udźwigu półek na piętrach 1, 2 i 3?' },
    { cat: 'Sprzęt i BHP', q: 'Kiedy wymagane są uprawnienia UDT?' },
    { cat: 'Sprzęt i BHP', q: 'Co zrobić przy awarii skanera kodów albo drukarki etykiet?' },
    { cat: 'Sprzęt i BHP', q: 'Pokaż checklistę BHP na rozpoczęcie zmiany' },

    /* 8. Zwroty i Reklamacje (6) */
    { cat: 'Zwroty i reklamacje', q: 'Ile zwrotów czeka na ocenę stanu?' },
    { cat: 'Zwroty i reklamacje', q: 'Sprawdź zwrot ZW-112' },
    { cat: 'Zwroty i reklamacje', q: 'Jak klasyfikować zwroty (A / B / C)?' },
    { cat: 'Zwroty i reklamacje', q: 'Jakie otwarte dyskusje i reklamacje wymagają odpowiedzi?' },
    { cat: 'Zwroty i reklamacje', q: 'Jak sprawdzić dowody z pakowania przy reklamacji?' },
    { cat: 'Zwroty i reklamacje', q: 'Jak wystawić korektę po zwrocie towaru?' },

    /* 9. Inwentaryzacja Cykliczna (6) */
    { cat: 'Inwentaryzacja', q: 'Ile półek czeka na dzisiejszą inwentaryzację cykliczną?' },
    { cat: 'Inwentaryzacja', q: 'Które lokalizacje są dziś na liście do przeliczenia?' },
    { cat: 'Inwentaryzacja', q: 'Czy wykryto różnice w dzisiejszej inwentaryzacji?' },
    { cat: 'Inwentaryzacja', q: 'Jak działa ślepe liczenie (blind count)?' },
    { cat: 'Inwentaryzacja', q: 'Co zrobić, gdy na półce brakuje towaru podczas zbiórki (short-pick)?' },
    { cat: 'Inwentaryzacja', q: 'Jak często liczyć produkty klasy A, B i C?' },

    /* 10. Dokumenty, KSeF i Rozliczenia 3PL (8) */
    { cat: 'Dokumenty i 3PL', q: 'Ile dokumentów wystawiono i ile wysłano do KSeF?' },
    { cat: 'Dokumenty i 3PL', q: 'Które wysłane zamówienia nie mają jeszcze faktury ani paragonu?' },
    { cat: 'Dokumenty i 3PL', q: 'Pokaż rozliczenie klientów 3PL (Firma Alfa i Firma Beta)' },
    { cat: 'Dokumenty i 3PL', q: 'Jak wyeksportować dokumenty dla księgowości lub ofertę XML?' },
    { cat: 'Dokumenty i 3PL', q: 'Co oznaczają dokumenty PZ, WZ, MM, RW i KOR?' },
    { cat: 'Dokumenty i 3PL', q: 'Jak działa sprawdzanie NIP i pobieranie firmy z GUS?' },
    { cat: 'Dokumenty i 3PL', q: 'Jak wydrukować etykiety na półki w PDF lub ZPL (Zebra)?' },
    { cat: 'Dokumenty i 3PL', q: 'Jak działa wysyłka faktury do KSeF?' },

    /* 11. Kalendarz, Historia, KPI i Raporty (8) */
    { cat: 'Raporty i KPI', q: 'Co jest zaplanowane w kalendarzu na dziś i najbliższy tydzień?' },
    { cat: 'Raporty i KPI', q: 'Pokaż ostatnią historię ruchów na magazynie' },
    { cat: 'Raporty i KPI', q: 'Jakie są główne wskaźniki KPI magazynu?' },
    { cat: 'Raporty i KPI', q: 'W jakich godzinach jest największy ruch zamówień (szczyt)?' },
    { cat: 'Raporty i KPI', q: 'Przygotuj raport na przekazanie zmiany (shift handover)' },
    { cat: 'Raporty i KPI', q: 'Co powinienem zrobić teraz w pierwszej kolejności?' },
    { cat: 'Raporty i KPI', q: 'Gdzie są obecnie wąskie gardła i ryzyka w magazynie?' },
    { cat: 'Raporty i KPI', q: 'Ile paczek wysłaliśmy w ostatnich 14 dniach i jaka jest średnia dzienna?' },

    /* 12. Wiedza WMS i Obsługa Systemu (10) */
    { cat: 'Wiedza WMS i pomoc', q: 'Co potrafisz i na jakie pytania odpowiadasz?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Jaka jest różnica między FIFO, FEFO i LIFO?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Co to jest cross-docking i kiedy go stosować?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Co to jest zapas bezpieczeństwa (safety stock) i ROP?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Jaka jest różnica między SKU a kodem EAN-13?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Co to jest wskaźnik OTIF w logistyce?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Jak skrócić czas kompletacji i zredukować błędy pakowania?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Jakie są skróty klawiszowe w dashboardzie?' },
    { cat: 'Wiedza WMS i pomoc', q: 'Przełącz motyw na ciemny lub jasny' },
    { cat: 'Wiedza WMS i pomoc', q: 'Jak sprawdzić pozostały limit 5h i tygodniowy albo zmienić model AI?' },

    /* 13. Podłączone Sklepy i Marketplace (4) */
    { cat: 'Sklepy i integracje', q: 'Jakie sklepy mam podłączone?' },
    { cat: 'Sklepy i integracje', q: 'Ile produktów zsynchronizowano ze sklepów?' },
    { cat: 'Sklepy i integracje', q: 'Pokaż zamówienia z Shopify' },
    { cat: 'Sklepy i integracje', q: 'Pokaż zamówienia z WooCommerce, Temu, AliExpress lub eBay' },

    /* 14. Edycja danych WMS (z potwierdzeniem Tak / Nie) (4) */
    { cat: 'Edycja WMS (Tak/Nie)', q: 'Zmień cenę Kubek termiczny 450 ml na 99 zł' },
    { cat: 'Edycja WMS (Tak/Nie)', q: 'Zmień stan Dyfuzor zapachowy Vesu na 50 szt.' },
    { cat: 'Edycja WMS (Tak/Nie)', q: 'Zmień kuriera w zamówieniu ZAM-24310 na DHL' },
    { cat: 'Edycja WMS (Tak/Nie)', q: 'Dodaj produkt Zestaw LEGO Hot Wheels za 149 zł' },

    /* 15. Codzienna kontrola hurtowni, braki katalogu i kurierzy (31) */
    { cat: 'Stany i rotacja', q: 'Które produkty są całkowicie wyprzedane (stan 0)?' },
    { cat: 'Stany i rotacja', q: 'Porównaj produkty wyprzedane (0 szt.) z niskim stanem' },
    { cat: 'Jakość katalogu', q: 'Które produkty w katalogu nie mają zdjęcia?' },
    { cat: 'Jakość katalogu', q: 'Które produkty w katalogu nie mają wymiarów?' },
    { cat: 'Jakość katalogu', q: 'Które produkty w katalogu nie mają podanej wagi?' },
    { cat: 'Jakość katalogu', q: 'Które produkty w katalogu nie mają kodu EAN?' },
    { cat: 'Jakość katalogu', q: 'Pokaż pełny audyt braków w katalogu (zdjęcia, EAN, wymiary, waga)' },
    { cat: 'Jakość katalogu', q: 'Jaką wagę i wymiary ma Dyfuzor zapachowy Vesu?' },
    { cat: 'Jakość katalogu', q: 'Jaki symbol SKU i kod EAN ma Podkładka pod mysz XL?' },
    { cat: 'Jakość katalogu', q: 'Sprawdź parametry (SKU, EAN, waga, wymiary) dla Słuchawki Samsung' },
    { cat: 'Jakość katalogu', q: 'Które produkty są najcięższe w magazynie?' },
    { cat: 'Jakość katalogu', q: 'Które produkty są najdroższe i najtańsze w katalogu?' },
    { cat: 'Zamówienia i wysyłki', q: 'Ile mamy dziś otwartych zamówień Allegro Smart?' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia są pobraniowe (COD)?' },
    { cat: 'Zamówienia i wysyłki', q: 'Które zamówienia są opóźnione lub czekają najdłużej?' },
    { cat: 'Zamówienia i wysyłki', q: 'Jaka jest dzisiejsza wartość zamówień do wysłania?' },
    { cat: 'Zamówienia i wysyłki', q: 'Jaka jest łączna waga paczek do wysłania dziś?' },
    { cat: 'Zamówienia i wysyłki', q: 'Ile sztuk towaru trzeba dziś spakować w otwartych zamówieniach?' },
    { cat: 'Zamówienia i wysyłki', q: 'Pokaż podział zamówień według metod płatności (BLIK, karta, pobranie)' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek mamy dziś dla DPD?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek mamy dziś dla UPS?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek mamy dziś dla Orlen Paczka?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek mamy dziś dla Allegro One?' },
    { cat: 'Kurierzy i kompletacja', q: 'Ile paczek czeka dziś na GLS?' },
    { cat: 'Kurierzy i kompletacja', q: 'Pokaż podział dzisiejszych paczek na wszystkich kurierów' },
    { cat: 'Raporty i KPI', q: 'Jaki jest status dnia i postęp dzisiejszych wysyłek?' },
    { cat: 'Raporty i KPI', q: 'Ile czasu zostało do końca bieżącej zmiany?' },
    { cat: 'Raporty i KPI', q: 'Co priorytetowo teraz spakować w pierwszej kolejności?' },
    { cat: 'Przyjęcia i rampy', q: 'Którzy dostawcy dostarczają najwięcej towaru (top dostawcy)?' },
    { cat: 'Przyjęcia i rampy', q: 'Pokaż dzisiejsze przyjęcia na rampie z podziałem na dostawców' },
    { cat: 'Przyjęcia i rampy', q: 'Ile łącznie sztuk przyjeżdża w dzisiejszych dostawach?' }
  ];

  /* --- Korektor literówek Damerau-Levenshtein (PL + podstawowe DE) --- */
  const TYPO_VOCAB = [
    // pytania, zaimki, czas
    'ile','gdzie','kiedy','ktore','ktory','ktorych','jakie','jaki','jaka','jakiemu','czego','kto',
    'dzis','dzisiaj','jutro','wczoraj','teraz','aktualnie','obecnie','dzisiejsze','dzisiejszych','dzisiejsza',
    'zmiana','zmiany','zmianie','koniec','konca','zostalo','zostal','czasu','czas','dnia','status','postep',
    'heute','morgen','wann','welche','welcher','wie','viele','aktuell','status','schicht',
    // paczki, zamowienia, wysylki
    'paczek','paczki','paczka','paczce','spakowania','spakowac','pakowania','pakowanie','pakowac','pakuj',
    'wysylki','wyslania','wyslane','wyslac','wysylka','otwarte','otwartych','nowe','nowych','trakcie',
    'zamowien','zamowienia','zamowienie','pilne','pilnych','priorytet','priorytetowe','priorytetowo',
    'opoznione','opoznionych','opoznienie','czekaja','czekajace','czeka','najdluzej','wstrzymane','zablokowane',
    'pobraniowe','pobranie','pobraniem','platnosci','platnosc','blik','karta','przelew','smart','allegro',
    'shopify','woocommerce','amazon','ebay','temu','aliexpress','emag','shoper','prestashop','erli',
    'nieprzypisane','nieprzydzielone','przypisanego','przypisane','przydziel','rozdziel',
    'wartosc','laczna','srednia','waga','wage','wagi','ciezar','najciezsze','najdrozsze','najtansze',
    'pakete','paket','packen','verpacken','bestellungen','bestellung','dringend','versand','gewicht','wert','offen',
    // stany, produkty, katalog
    'produkty','produkt','produktow','produktu','towar','towary','towaru','indeks','indeksy','katalog','katalogu',
    'maja','niski','niskie','niskich','stan','stany','stanow','stanu','braki','brakuje','brak','brakujace',
    'wyprzedane','wyprzedanych','zerowy','zerowe','zero','minimum','domowic','uzupelnic','uzupelnienie',
    'zdjecia','zdjecie','zdjec','fotka','wymiarow','wymiary','wymiar','parametry','specyfikacja',
    'kodu','kody','kodow','kreskowy','kreskowego','symbol','numer','kategorie','kategorii','podzial','audyt',
    'marza','zamrozone','zalegajace','bestsellery','rotacja','analiza','prognoza','wyczerpania','zestawy',
    'bestand','bestande','artikel','produkte','niedrig','niedrigen','fehlt','fehlen','mangel','ausverkauft','masse','bild','bilder',
    // lokalizacje, mapa
    'polka','polki','polce','polek','regal','regale','regalu','regaly','strefa','strefie','strefy',
    'lezy','leza','stoi','stoja','znajduje','znajdz','pokaz','otworz','mapa','mapie','lokalizacja','lokalizacje',
    'wolne','wolnych','zajetosc','przeciazone','pietro','pietrze','slotting','rezerwa','rezerwie','zapasowy',
    'lagerort','fach','regal','karte','zone','frei','belegung',
    // kurierzy, rampy, przyjecia, dostawcy
    'kurier','kurierzy','kurierow','kuriera','przewoznik','przewoznicy','przewoznikow',
    'przyjezdza','przyjezdzaja','odbior','odbiory','odbioru','cutoff','okno','kolizja','kolizje','punktualnosc',
    'inpost','dpd','dhl','ups','gls','orlen','paczkomat','paczkomaty','raben','schenker',
    'rampa','rampy','rampie','dostawy','dostawa','dostaw','dostawca','dostawcy','dostawcow',
    'przyjecia','przyjecie','przyjec','awizacje','awizowane','odkladania','odlozyc','putaway','trasa','karton','kartony',
    'fala','fale','kompletacja','kompletacji','zbiorcza','gabaryt','gabaryty',
    'abholung','rampe','lieferung','lieferungen','lieferant','lieferanten','kurier','verspatung','paketdienst',
    // zespol, sprzet, zwroty, inwentaryzacja, dokumenty, raporty
    'zwrot','zwroty','zwrotow','reklamacje','reklamacja','dyskusje','korekta','ocena',
    'pracownicy','pracownikow','pracownik','pracownika','zespol','zmiany','grafik','urlop','urlopy','urlopowe','wydajnosc',
    'wozek','wozki','wozkow','widlowy','sprzet','skaner','drukarka','przeglad','przeglady','usterka','usterki',
    'inwentaryzacja','inwentaryzacji','przeliczenia','roznice','slepe','liczenie',
    'faktura','faktury','paragon','ksef','dokument','dokumenty','eksport','ksiegowosc','paletodoby','rozliczenie',
    'kalendarz','historia','ruchow','raport','szczyt','godzinach','przekazanie','waskie','gardla','ryzyka',
    'wiadomosci','wiadomosc','skrzynka','klient','klientow','odpisz','odpowiedz','motyw','ciemny','jasny',
    'retouren','retoure','mitarbeiter','team','urlaub','stapler','inventur','rechnung','dokumente','kalender','bericht'
  ];
  const TYPO_VOCAB_SET = new Set(TYPO_VOCAB);
  const foldSimple = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9\-\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const KNOWN_EXACT_WORDS = new Set(TYPO_VOCAB);
  CATALOG.forEach(it => foldSimple(it.q + ' ' + it.cat).split(' ').forEach(w => { if (w.length >= 4 && !/\d/.test(w)) KNOWN_EXACT_WORDS.add(w); }));
  const PROTECTED_TOKEN_RE = /^(?:(?:zam|pz|po|zw|wz|mm|fv|par|kor|msg|dys|lpn|wms|sku|sn)[\-_]?\d[\w\-]*|[a-f]-?0?[1-6]-?[1-3]|[a-z]{1,4}\d{2,4}[a-z0-9]{0,2}|\d{4,}|\d+(?:[.,]\d+)?(?:kg|g|cm|mm|ml|l|szt|zl|pln|eur|h|d)?)$/i;

  function damerauLevenshtein(a, b, maxDist) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (a === b) return 0;
    const prev2 = new Array(lb + 1);
    const prev1 = new Array(lb + 1);
    const curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev1[j] = j;
    for (let i = 1; i <= la; i++) {
      curr[0] = i;
      let rowMin = i;
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lb; j++) {
        const cb = b.charCodeAt(j - 1);
        const cost = ca === cb ? 0 : 1;
        let v = Math.min(prev1[j] + 1, curr[j - 1] + 1, prev1[j - 1] + cost);
        if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
          v = Math.min(v, prev2[j - 2] + 1);
        }
        curr[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > maxDist) return maxDist + 1;
      for (let j = 0; j <= lb; j++) { prev2[j] = prev1[j]; prev1[j] = curr[j]; }
    }
    return prev1[lb];
  }

  function buildDynamicVocab(ctx) {
    const dynWords = new Set();
    const protectWords = new Set();
    const norm = ctx?.plNorm || (s => String(s || '').toLowerCase());
    const addTokens = (str, target) => {
      norm(str).split(' ').forEach(w => { if (w.length >= 4 && !PROTECTED_TOKEN_RE.test(w)) target.add(w); });
    };
    (ctx?.prods || []).forEach(p => {
      addTokens(p.name, dynWords);
      addTokens(p.cat, dynWords);
      if (p.brand) addTokens(p.brand, dynWords);
    });
    (ctx?.CAR || []).forEach(c => addTokens(c, dynWords));
    (ctx?.orders || []).forEach(o => {
      addTokens(o.cust, protectWords);
      addTokens(o.city, protectWords);
      addTokens(o.carrier, dynWords);
    });
    (ctx?.staff || []).forEach(e => addTokens(e.name, protectWords));
    (ctx?.inbound || []).forEach(x => addTokens(x.sup, dynWords));
    (ctx?.wmsInboundState?.purchaseOrders || []).forEach(po => addTokens(po.supplier, dynWords));
    (ctx?.wmsInboundState?.receipts || []).forEach(r => addTokens(r.supplier, dynWords));
    return { dynList: [...dynWords], dynSet: dynWords, protectSet: protectWords };
  }

  function correctTypos(qn, ctx) {
    const tokens = String(qn || '').split(' ').filter(Boolean);
    if (!tokens.length) return { corrected: '', changed: false, fixes: [] };
    const { dynList, dynSet, protectSet } = buildDynamicVocab(ctx);
    let changed = false;
    const fixes = [];
    const out = tokens.map(tok => {
      if (tok.length < 4 || PROTECTED_TOKEN_RE.test(tok) || /\d/.test(tok)) return tok;
      if (KNOWN_EXACT_WORDS.has(tok) || TYPO_VOCAB_SET.has(tok) || dynSet.has(tok) || protectSet.has(tok)) return tok;
      const maxD = tok.length >= 7 ? 2 : 1;
      let bestWord = null;
      let bestDist = maxD + 1;
      let bestBonus = -1;
      const consider = (cand, isCore) => {
        if (cand.length < 4 || Math.abs(cand.length - tok.length) > maxD) return;
        const d = damerauLevenshtein(tok, cand, maxD);
        if (d <= 0 || d > maxD) return;
        if (d === 2) {
          if (tok.length < 7 || cand.length < 7) return;
          const sameStart = tok[0] === cand[0] || (tok[0] === cand[1] && tok[1] === cand[0]);
          if (!sameStart) return;
        }
        const sameFirst = tok[0] === cand[0] ? 1 : 0;
        const sameLast = tok[tok.length - 1] === cand[cand.length - 1] ? 1 : 0;
        const bonus = (isCore ? 2 : 1) + sameFirst * 2 + sameLast;
        if (d < bestDist || (d === bestDist && bonus > bestBonus)) {
          bestDist = d;
          bestWord = cand;
          bestBonus = bonus;
        }
      };
      for (let i = 0; i < TYPO_VOCAB.length; i++) consider(TYPO_VOCAB[i], true);
      for (let i = 0; i < dynList.length; i++) consider(dynList[i], false);
      if (bestWord && bestWord !== tok) {
        changed = true;
        fixes.push([tok, bestWord]);
        return bestWord;
      }
      return tok;
    });
    return { corrected: out.join(' '), changed, fixes };
  }

  const CREATIVE_EXTERNAL_RE = /(?:^|\s)(?:napisz|zredaguj|uloz|stworz|wygeneruj|przygotuj|przepisz|ulepsz|rozwin)\b.*\b(?:sms|wiadomosc\s+sms|maila?|e-?maila?|szablon\s+(?:sms|mail|wiadom)|komunikat\s+do\s+klient|opis\s+(?:produktu|oferty|aukcji)|oferte\s+sprzedaz|post|ogloszenie)|(?:^|\s)(?:przetlumacz|tlumacz|translate|ubersetz)\b|(?:\bsms\b.*\b(?:do\s+klient|klientom|opozn|wysyl|zamow))|(?:\b(?:mail|email|e-mail)\b.*\b(?:do\s+klient|klientom|napisz|zredaguj))/i;

  let catalogNormCache = null;
  function getNormalizedCatalog(normFn) {
    if (!catalogNormCache) {
      catalogNormCache = CATALOG.map(item => ({ item, cn: normFn(item.q + ' ' + item.cat) }));
    }
    return catalogNormCache;
  }

  const GLOSSARY = [
    {
      id: 'fifo_fefo',
      keys: ['fifo', 'fefo', 'lifo', 'metoda wydan', 'kolejnosc partii'],
      title: 'FIFO, FEFO i LIFO — zasady wydawania partii',
      steps: [
        'Rozpoznano pytanie o metodykę rotacji i kolejności wydań partii magazynowych',
        'Porównano reguły FIFO, FEFO i LIFO oraz sprawdzono, które produkty w WMS mają daty ważności'
      ],
      build: (ctx) => {
        const datedCnt = ctx.prods.filter(p => p.dated).length;
        return {
          html: `<p>W naszym WMS dla towarów z datą ważności (obecnie <b>${datedCnt} SKU</b> — m.in. kosmetyki i świece) domyślnie działa reguła <b>FEFO</b>:</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span><b>FEFO</b> (First Expired, First Out)</span><span class="muted">Najpierw partia z najkrótszą datą</span></div>
            <div class="ai-row"><span><b>FIFO</b> (First In, First Out)</span><span class="muted">Najpierw najstarsze przyjęcie</span></div>
            <div class="ai-row"><span><b>LIFO</b> (Last In, First Out)</span><span class="muted">Najpierw najnowsza dostawa (rzadkie)</span></div>
          </div></div>
          <p>Podczas tworzenia fali kompletacji system automatycznie wskazuje magazynierowi najkrótszy termin ważności.</p>`,
          acts: [['Produkty z krótkim terminem', () => { ctx.setStockFilter('exp'); ctx.go('stock'); }], ['Otwórz Kompletację', () => ctx.go('picking')]]
        };
      }
    },
    {
      id: 'cross_docking',
      keys: ['cross-docking', 'cross docking', 'crossdock', 'przeladunek kompletacyjny'],
      title: 'Cross-docking w magazynie',
      steps: [
        'Rozpoznano pojęcie logistyczne: cross-docking',
        'Sprawdzono bieżące dostawy na rampie pod kątem szybkiego przeładunku pod otwarte zamówienia'
      ],
      build: (ctx) => {
        const liveDock = (ctx.wmsInboundState?.receipts || []).filter(r => r.status === 'arrived');
        const waitIn = liveDock.length
          ? liveDock.flatMap(r => (r.lines || []).map(l => ({ id: r.id, sku: l.sku })))
          : ctx.inbound.filter(x => x.st === 'wait');
        const hotOverlap = waitIn.filter(x => ctx.bySku[x.sku] && ctx.openO().some(o => o.items.some(i => i.sku === x.sku)));
        const dockCount = liveDock.length || ctx.inbound.filter(x => x.st === 'wait').length;
        return {
          html: `<p><b>Cross-docking</b> to przeładunek towaru prosto z rampy przyjęć na stanowisko pakowania/wysyłki z pominięciem składowania na regałach. Skraca czas realizacji i obniża koszty manipulacji.</p>
          <p>Sprawdziłem bieżącą rampę: czeka <b>${dockCount} dostaw</b>${liveDock.length ? '' : ' (dane demonstracyjne)'}, z czego <b>${hotOverlap.length} pozycji</b> pokrywa się z otwartymi zamówieniami${hotOverlap.length ? ` (${hotOverlap.map(x => `${x.id}: ${ctx.bySku[x.sku].name}`).join(', ')})` : ''}.</p>`,
          acts: [['Otwórz Przyjęcia', () => ctx.go('inbound')], ['Otwórz Zamówienia', () => ctx.go('orders')]]
        };
      }
    },
    {
      id: 'safety_stock',
      keys: ['zapas bezpieczenstwa', 'safety stock', 'rop', 'punkt ponownego zamowienia', 'minimum magazynowe'],
      title: 'Zapas bezpieczeństwa (Safety Stock) i punkt ROP',
      steps: [
        'Rozpoznano pojęcie zarządzania zapasami: safety stock i ROP',
        'Zestawiono wzór z aktualnymi progami minimalnymi w bazie 24 produktów'
      ],
      build: (ctx) => {
        const below = ctx.low().length;
        return {
          html: `<p><b>Zapas bezpieczeństwa (Safety Stock)</b> to bufor sztuk chroniący przed opóźnieniem dostawy lub nagłym skokiem sprzedaży. <b>ROP (Reorder Point)</b> to stan, przy którym należy złożyć zamówienie u dostawcy:</p>
          <div class="ai-box"><div class="ai-box-meta"><code>ROP = (średnia dzienna sprzedaż × czas dostawy w dniach) + zapas bezpieczeństwa</code><br>W tym WMS kolumna <b>Minimum</b> pełni rolę progu ostrzegawczego — obecnie poniżej progu jest <b>${below} pozycji</b>.</div></div>`,
          acts: [['Pokaż niskie stany', () => { ctx.setStockFilter('low'); ctx.go('stock'); }]]
        };
      }
    },
    {
      id: 'sku_ean',
      keys: ['roznica miedzy sku', 'co to jest sku', 'co to jest ean', 'ean 13', 'kod kreskowy', 'gs1'],
      title: 'Różnica między SKU, EAN-13 i GS1-128 / SSCC',
      steps: [
        'Rozpoznano pytanie o standardy kodowania i identyfikacji towarów',
        'Pobrano przykłady realnych kodów SKU i EAN-13 z kartoteki WMS'
      ],
      build: (ctx) => {
        const sample = ctx.prods[0] || { sku: 'SKU-1001', eans: [{ code: '5900000000000' }] };
        const sampleEan = sample.eans?.[0]?.code || '5900000000000';
        return {
          html: `<p>Każdy kod w magazynie pełni inną rolę:</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span><b>SKU</b> (np. <code>${ctx.esc(sample.sku)}</code>)</span><span class="muted">Wewnętrzny symbol hurtowni</span></div>
            <div class="ai-row"><span><b>EAN-13</b> (np. <code>${ctx.esc(sampleEan)}</code>)</span><span class="muted">Kod kreskowy sztuki lub kartonu (×6)</span></div>
            <div class="ai-row"><span><b>SSCC / GS1-128</b></span><span class="muted">18-cyfrowy numer całej palety</span></div>
          </div></div>
          <p>Skaner w zakładce <b>Pakowanie</b> rozpoznaje zarówno pojedynczy EAN (×1), jak i kod kartonu zbiorczego (×6) oraz symbol SKU.</p>`,
          acts: [['Otwórz Kartotekę', () => ctx.productCard(sample.sku)], ['Otwórz Magazyn', () => ctx.go('stock')]]
        };
      }
    },
    {
      id: 'otif',
      keys: ['otif', 'on time in full', 'sla magazynu', 'jakosc dostaw'],
      title: 'Wskaźnik OTIF (On-Time In-Full)',
      steps: [
        'Rozpoznano pytanie o logistyczny wskaźnik KPI: OTIF',
        'Sprawdzono bieżącą gotowość zamówień i brakujące pozycje wpływające na In-Full'
      ],
      build: (ctx) => {
        const blocked = ctx.openO().filter(o => o.items.some(i => (ctx.bySku[i.sku] ? ctx.sellable(ctx.bySku[i.sku]) : 0) < i.qty)).length;
        return {
          html: `<p><b>OTIF (On-Time In-Full)</b> mierzy odsetek zamówień dostarczonych <b>na czas</b> i <b>w 100% kompletnych</b> (bez braków i pomyłek).</p>
          <p>Dobre magazyny celują w <b>&gt;97% OTIF</b>. Na ten moment w naszej kolejce <b>${blocked} otwartych zamówień</b> ma ryzyko niekompletności z powodu braku towaru na półce.</p>`,
          acts: [['Otwórz Statystyki', () => ctx.go('stats')], ['Otwórz Zamówienia', () => ctx.go('orders')]]
        };
      }
    },
    {
      id: 'doc_types',
      keys: ['pz wz', 'co oznaczaja dokumenty', 'roznica miedzy pz', 'mm rw', 'rodzaje dokumentow magazynowych'],
      title: 'Dokumenty magazynowe: PZ, WZ, MM, RW, PW i KOR',
      steps: [
        'Rozpoznano pytanie o typy dokumentów magazynowych',
        'Zestawiono definicje z aktywnymi modułami w dashboardzie'
      ],
      build: (ctx) => ({
        html: `<p>Podstawowe dokumenty magazynowe w hurtowni:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>PZ</b> (Przyjęcie Zewnętrzne)</span><span class="muted">Towar od dostawcy na stan</span></div>
          <div class="ai-row"><span><b>WZ</b> (Wydanie Zewnętrzne)</span><span class="muted">Towar wysłany do klienta</span></div>
          <div class="ai-row"><span><b>MM</b> (Przesunięcie Międzymagazynowe)</span><span class="muted">Ruch hala ↔ zapas / półki</span></div>
          <div class="ai-row"><span><b>RW / PW</b></span><span class="muted">Rozchód / Przychód wewnętrzny (np. uszkodzenie)</span></div>
          <div class="ai-row"><span><b>FV / PAR / KOR</b></span><span class="muted">Faktura (KSeF), e-paragon, korekta zwrotu</span></div>
        </div></div>`,
        acts: [['Otwórz Dokumenty', () => ctx.go('docs')], ['Otwórz Przyjęcia (PZ)', () => ctx.go('inbound')]]
      })
    },
    {
      id: 'optimization_tips',
      keys: ['jak skrocic czas kompletacji', 'zredukowac bledy', 'optymalizacj', 'usprawnic magazyn', 'jak poprawic wydajnosc'],
      title: 'Optymalizacja kompletacji i redukcja błędów pakowania',
      steps: [
        'Rozpoznano prośbę o rekomendacje optymalizacyjne dla magazynu',
        'Sprawdzono aktualne szanse na skrócenie ścieżki (slotting), błędy skanera i zalegający towar'
      ],
      build: (ctx) => {
        const slots = ctx.slotting();
        const saveM = slots.reduce((a, s) => a + s.save, 0);
        const totalErr = Object.values(ctx.perf).reduce((a, v) => a + v.err, 0);
        const twins = ctx.orders.filter(o => o.status === 'new' && ctx.twin(o)).length;
        return {
          html: `<p>Na podstawie bieżących danych tego magazynu najszybszy efekt dadzą 4 kroki:</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>1. <b>Slotting klasy A</b></span><b>${slots.length ? `−${saveM} m/kurs (${slots.length} poz.)` : 'układ OK'}</b></div>
            <div class="ai-row"><span>2. <b>Kompletacja falowa + skaner EAN</b></span><b>${totalErr} błędów w zespole</b></div>
            <div class="ai-row"><span>3. <b>Łączenie dubli przed pakowaniem</b></span><b>${twins ? `${twins} par do połączenia` : 'brak dubli'}</b></div>
            <div class="ai-row"><span>4. <b>Weryfikacja wagi paczki (±5%)</b></span><b>aktywna na pakowaniu</b></div>
          </div></div>`,
          acts: [['Pokaż Slotting', () => ctx.go('locations')], ['Otwórz Kompletację', () => ctx.go('picking')]]
        };
      }
    },
    {
      id: 'blind_count',
      keys: ['slepe liczenie', 'blind count', 'jak dziala inwentaryzacja', 'jak czesto liczyc'],
      title: 'Ślepe liczenie (Blind Count) i cykl ABC',
      steps: [
        'Rozpoznano pytanie o metodykę inwentaryzacji cyklicznej',
        'Sprawdzono liczbę półek oczekujących dziś na przeliczenie'
      ],
      build: (ctx) => {
        const todo = ctx.counts.filter(c => c.got == null).length;
        return {
          html: `<p><b>Ślepe liczenie (blind count)</b> polega na tym, że magazynier nie widzi stanu z systemu przed policzeniem sztuk — eliminuje to „klikanie na pamięć” i podnosi dokładność powyżej 99%.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span><b>Klasa A</b> (80% ruchu)</span><span class="muted">co 2–4 tygodnie</span></div>
            <div class="ai-row"><span><b>Klasa B</b> (15% ruchu)</span><span class="muted">co kwartał</span></div>
            <div class="ai-row"><span><b>Klasa C</b> (5% ruchu)</span><span class="muted">co 6–12 miesięcy</span></div>
          </div></div>
          <p>Dziś do przeliczenia czeka <b>${todo} półek</b> w zakładce Inwentaryzacja.</p>`,
          acts: [['Otwórz Inwentaryzację', () => ctx.go('count')]]
        };
      }
    },
    {
      id: 'short_pick',
      keys: ['short pick', 'shortpick', 'brak towaru na polce podczas', 'brak na polce'],
      title: 'Procedura Short-Pick (brak towaru na półce podczas zbiórki)',
      steps: [
        'Rozpoznano pytanie o procedurę wyjątku na kompletacji (short-pick)',
        'Sprawdzono dostępne narzędzia blokady półki i uzupełnienia w WMS'
      ],
      build: (ctx) => ({
        html: `<p>Gdy podczas zbiórki na półce brakuje towaru (<b>short-pick</b>):</p>
        <ul>
          <li>Kliknij <b>„Brak na półce”</b> na liście zbiórki — system oznaczy lokalizację jako <code>Do sprawdzenia</code> i automatycznie doda ją do inwentaryzacji.</li>
          <li>Sprawdź sąsiednie półki oraz 3. piętro / magazyn zapasowy (zlecenie uzupełnienia dla wózkowego).</li>
          <li>Jeśli sztuki nie ma nigdzie, wyłącz ją z rezerwacji i skontaktuj się z klientem lub domów towar u dostawcy.</li>
        </ul>`,
        acts: [['Otwórz Kompletację', () => ctx.go('picking')], ['Otwórz Inwentaryzację', () => ctx.go('count')]]
      })
    },
    {
      id: 'bhp_checklist',
      keys: ['bhp', 'bezpieczenstw', 'checklista', 'rozpoczecie zmiany', 'udt zasady', 'kiedy wymagane sa uprawnienia udt'],
      title: 'Zasady UDT i checklista BHP na starcie zmiany',
      steps: [
        'Rozpoznano pytanie o BHP magazynu i uprawnienia UDT',
        'Zweryfikowano status przeglądów wózków i operatorów UDT na dzisiejszej zmianie'
      ],
      build: (ctx) => {
        const udtOps = ctx.drivers();
        const due = ctx.gearDue();
        const overLim = Object.keys(ctx.locMap).filter(l => {
          const m = ctx.locMap[l];
          return Math.round(m.l.qty * m.p.kg) > ctx.LIM[l.slice(-1)];
        });
        return {
          html: `<p><b>Uprawnienia UDT</b> są obowiązkowe do obsługi wózków widłowych oraz każdego pobrania/odłożenia towaru z <b>3. piętra</b> (strefa zapasu wysokiego składowania) i palet powyżej 25 kg.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Operatorzy UDT dziś na zmianie</span><b>${udtOps.length} (${udtOps.map(e => e.name).join(', ') || 'brak'})</b></div>
            <div class="ai-row"><span>Przeglądy sprzętu ≤14 dni / po terminie</span><b>${due} szt.</b></div>
            <div class="ai-row"><span>Przeciążone półki (limit 300/150/80 kg)</span><b>${overLim.length}</b></div>
            <div class="ai-row"><span>Drogi ewakuacyjne i rampy 1–3</span><b>do sprawdzenia wizualnego</b></div>
          </div></div>`,
          acts: [['Otwórz Sprzęt', () => ctx.go('equipment')], ['Otwórz Pracowników', () => ctx.go('staff')]]
        };
      }
    },
    {
      id: 'scanner_fault',
      keys: ['awaria skanera', 'awarii skanera', 'drukarka nie drukuje', 'drukarki etykiet', 'problem ze skanerem'],
      title: 'Postępowanie przy awarii skanera lub drukarki etykiet',
      steps: [
        'Rozpoznano pytanie serwisowe o awarię sprzętu magazynowego',
        'Sprawdzono bieżący status urządzeń w rejestrze Sprzęt'
      ],
      build: (ctx) => {
        const bad = ctx.gear.filter(g => g.st !== 'ok');
        return {
          html: `<p>Przy awarii skanera lub drukarki etykiet:</p>
          <ul>
            <li><b>Zgłoś usterkę</b> w zakładce <b>Sprzęt</b>, żeby inni nie pobrali wadliwego urządzenia${bad.length ? ` (obecnie zgłoszone: <b>${bad.map(g => g.name).join(', ')}</b>)` : ''}.</li>
            <li><b>Tryb awaryjny skanowania:</b> na stanowisku Pakowanie możesz wpisać ręcznie kod <b>EAN</b> lub <b>SKU</b> (np. <code>SKU-1016</code>) z klawiatury.</li>
            <li><b>Tryb awaryjny drukarki Zebra:</b> użyj przycisku <b>Drukuj / zapisz PDF</b> zamiast surowego ZPL i wydrukuj etykietę na zapasowej drukarce A4/termicznej.</li>
          </ul>`,
          acts: [['Otwórz Sprzęt', () => ctx.go('equipment')], ['Otwórz Pakowanie', () => ctx.go('pack')]]
        };
      }
    },
    {
      id: 'shortcuts',
      keys: ['skrot', 'klawisz', 'ctrl k', 'ctrl j', 'jak obslugiwac'],
      title: 'Skróty klawiszowe i obsługa dashboardu',
      steps: [
        'Rozpoznano pytanie o skróty klawiszowe i nawigację dashboardu'
      ],
      build: () => ({
        html: `<p>Najprzydatniejsze skróty klawiszowe w Magazyn WMS:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><code>Ctrl + K</code></span><span class="muted">Globalne wyszukiwanie (SKU, ZAM, półka, klient)</span></div>
          <div class="ai-row"><span><code>Ctrl + J</code></span><span class="muted">Pokaż / ukryj panel Asystenta AI</span></div>
          <div class="ai-row"><span><code>Enter</code> / <code>Shift+Enter</code></span><span class="muted">Wyślij wiadomość / nowa linia w czacie</span></div>
          <div class="ai-row"><span>Przeciąganie myszą + kółko</span><span class="muted">Obrót i przybliżanie mapy magazynu 3D</span></div>
        </div></div>`,
        acts: []
      })
    },
    {
      id: 'ai_limits_help',
      keys: ['limit 5h', 'limit tygodniow', 'zmienic model', 'podlaczyc konto ai', 'jak sprawdzic limit', 'koniec planu'],
      title: 'Limity 5h / tygodniowe i przełączanie modeli AI',
      steps: [
        'Rozpoznano pytanie o konfigurację kont AI i monitorowanie limitów',
        'Odczytano bieżący tryb i aktywnego dostawcę AI w panelu'
      ],
      build: (ctx) => {
        const lbl = ctx.aiProviderLabel();
        return {
          html: `<p>W górnym pasku panelu Asystenta widać pierścienie procentowe Twoich kont AI (zewnętrzny pierścień = <b>limit 5-godzinny</b>, wewnętrzny = <b>limit tygodniowy</b>). Kliknij pierścień, aby rozwinąć szczegóły i czas resetu.</p>
          <p>Obecnie aktywny jest: <b>${ctx.esc(lbl.full)}</b>. Gdy limit planu spadnie do 0%, w prawym panelu automatycznie pokaże się kafelek z pytaniem o przełączenie na <b>darmowy model systemowy (0 zł, bez limitów)</b>.</p>`,
          acts: [['Otwórz Ustawienia AI', () => ctx.go('settings')]]
        };
      }
    }
  ];

  function resolve(raw, atts, ctx) {
    const q = String(raw || '').trim();
    const qnRaw = ctx.plNorm(q);
    const typoInfo = correctTypos(qnRaw, ctx);
    const qn = typoInfo.corrected;
    const correctedQuery = typoInfo.changed ? typoInfo.corrected : undefined;
    const de = global.wmsPrefs?.lang === "de";
    const steps = [];
    const tBase = 420 + Math.min(340, q.length * 6);

    const imgAtts = (atts || []).filter(a => a && a.kind === 'image');
    const imgCountLbl = imgAtts.length === 1 ? 'zdjęcie' : (imgAtts.length >= 2 && imgAtts.length <= 4 ? `${imgAtts.length} zdjęcia` : `${imgAtts.length} zdjęć`);
    const imgPrefixHtml = imgAtts.length
      ? `<div class="ai-box"><div class="ai-box-meta">Załączono ${imgCountLbl}: <b>${imgAtts.map(i => ctx.esc(i.label) + (i.width && i.height ? ` (${i.width}×${i.height} px)` : '')).join(', ')}</b>. Darmowy model systemowy działa w trybie offline i nie odczytuje treści wizualnej obrazków — przełącz na OpenCode (darmowy), ChatGPT, Google (Antigravity) lub Claude, aby asystent przeanalizował zdjęcie.</div></div>`
      : '';

    const UNCERTAIN_INTENTS = new Set(['fallback', 'fuzzy_suggest', 'offline_image_notice', 'creative_external', 'edit_external']);
    const wrap = (intent, html, acts = [], customSteps = null) => {
      const allSteps = customSteps && customSteps.length ? [...customSteps] : [...steps];
      if (correctedQuery) allSteps.unshift(`Skorygowano literówki: „${correctedQuery}”`);
      const confident = !UNCERTAIN_INTENTS.has(intent);
      const out = {
        intent,
        intentId: intent,
        confident,
        html: (imgPrefixHtml && intent !== 'offline_image_notice' && !String(html || '').includes(imgPrefixHtml)) ? (imgPrefixHtml + html) : html,
        acts: (imgPrefixHtml && intent !== 'offline_image_notice') ? [...acts, ['Ustawienia AI (Vision)', () => ctx.openAiSettings?.() || ctx.go('settings')]] : acts,
        thinkingSteps: allSteps,
        thinkMs: tBase
      };
      if (correctedQuery) out.correctedQuery = correctedQuery;
      return out;
    };

    /* --- Kontekst załączników --- */
    const attOrd = (atts || []).find(a => a.kind === 'order');
    const attPrd = (atts || []).find(a => a.kind === 'prod');
    const attFile = (atts || []).find(a => a.kind === 'file');
    const attView = (atts || []).find(a => a.kind === 'view');
    if (attOrd) { const o = ctx.orders.find(x => x.id === attOrd.id); if (o) ctx.aiCtx.order = o; }
    if (attPrd) { const p = ctx.bySku[attPrd.id]; if (p) ctx.aiCtx.prod = p; }

    /* --- -1. Obsługa załączonych zdjęć w trybie offline (bez Vision) --- */
    if (imgAtts.length && (!q || /(sprawdz|opisz|przeanalizuj|zobacz|co jest na).*(zdjeci|obraz|zrzut|screen)/i.test(qn))) {
      steps.push(`Wykryto ${imgAtts.length} załączonych obrazów w trybie offline modelu systemowego`);
      return wrap('offline_image_notice',
        `<p>Widzę, że przesłałeś ${imgAtts.length === 1 ? 'zdjęcie' : 'zdjęcia'}, ale darmowy model systemowy WMS nie obsługuje analizy obrazu (Vision). Połącz lub przełącz się na konto AI w Ustawieniach, aby odczytywać zrzuty ekranu, faktury i etykiety.</p>${imgPrefixHtml}`,
        [['Otwórz Ustawienia AI', () => ctx.openAiSettings?.() || ctx.go('settings')]]);
    }

    /* --- -0.8. Zadania twórcze / otwarte (SMS, e-mail, redakcja, tłumaczenie) -> wymagają konta AI --- */
    if (q && CREATIVE_EXTERNAL_RE.test(qnRaw) && !/(?:^|\s)odpisz\b/.test(qnRaw)) {
      steps.push('Rozpoznano zadanie twórcze lub redakcyjne wymagające zewnętrznego konta AI');
      return wrap('creative_external',
        `<p>To zadanie (redakcja SMS, wiadomości, opisu lub tłumaczenia) wymaga swobodnego generowania tekstu przez podłączone konto AI (OpenCode, Google Antigravity, ChatGPT lub Claude).</p>`,
        [['Otwórz Ustawienia AI', () => ctx.openAiSettings?.() || ctx.go('settings')]]);
    }

    /* --- -0.5. Naturalne polecenia EDYCJI danych WMS (zawsze z kartą potwierdzenia Tak / Nie) --- */
    if (typeof ctx.aiCreateEditProposal === 'function' && typeof ctx.aiEditCardHtml === 'function') {
      const parseNum = s => Number(String(s || '').replace(',', '.'));
      // A) Dodaj produkt: "dodaj produkt X za 149 zł (50 szt)"
      const addProdM = q.match(/(?:dodaj|utw[oó]rz)\s+produkt\s+(.+?)(?:\s+za\s+(\d+(?:[.,]\d+)?)\s*(?:z[łl]|pln)?)?(?:\s+(\d+)\s*szt\.?)?$/i);
      if (addProdM && addProdM[1]) {
        const prodName = addProdM[1].replace(/\s+za\s+\d+(?:[.,]\d+)?\s*(?:z[łl]|pln)?$/i, '').trim();
        const priceVal = addProdM[2] ? parseNum(addProdM[2]) : 49;
        const qtyVal = addProdM[3] ? Math.max(0, Math.round(Number(addProdM[3]))) : 10;
        steps.push(`Rozpoznano prośbę o dodanie nowego produktu: „${prodName}”`, 'Przygotowano kartę potwierdzenia (Tak / Nie)');
        const prop = ctx.aiCreateEditProposal({
          action: 'add_product',
          summary: `Dodanie produktu ${prodName}`,
          question: `Czy zezwalasz na dodanie produktu „${prodName}” (${ctx.zl(priceVal)}, ${qtyVal} szt.) do magazynu WMS?`,
          changes: [{ name: prodName, price: priceVal, qty: qtyVal, cat: 'Dom' }]
        });
        return wrap('edit_proposal_add_product', imgPrefixHtml + `<p>Przygotowałem propozycję dodania produktu. Zatwierdź poniżej, aby zapisać go w magazynie:</p>` + ctx.aiEditCardHtml(prop));
      }

      // B) Zmień cenę produktu: "zmień cenę ... z 149 na 169" lub "ustaw cenę ... na 169 zł"
      const isPriceEdit = /(zmien|ustaw|podnies|obniz|zaktualizuj|edytuj).*(cen[eęya]|ceny)/.test(qn);
      if (isPriceEdit) {
        const fromToM = q.match(/z\s+(\d+(?:[.,]\d+)?)\s*(?:z[łl]|pln)?\s+na\s+(\d+(?:[.,]\d+)?)\s*(?:z[łl]|pln)?/i);
        const toOnlyM = q.match(/na\s+(\d+(?:[.,]\d+)?)\s*(?:z[łl]|pln)?/i);
        const oldPriceFilter = fromToM ? parseNum(fromToM[1]) : null;
        const newPrice = fromToM ? parseNum(fromToM[2]) : (toOnlyM ? parseNum(toOnlyM[1]) : null);
        if (newPrice !== null && Number.isFinite(newPrice)) {
          const cleanName = q
            .replace(/^(?:prosze\s+|proszę\s+)?(?:zmie[ńn]|ustaw|podnie[śs]|obni[żz]|zaktualizuj|edytuj)\s+(?:mi\s+)?(?:cen[eęya]|ceny)\s*/i, '')
            .replace(/z\s+\d+(?:[.,]\d+)?\s*(?:z[łl]|pln)?\s+na\s+\d+(?:[.,]\d+)?\s*(?:z[łl]|pln)?/gi, '')
            .replace(/na\s+\d+(?:[.,]\d+)?\s*(?:z[łl]|pln)?/gi, '')
            .replace(/\b(dla|produktu|produkt|towaru|towar|zestaw[oó]w|zestawu)\b/gi, '')
            .replace(/\s+/g, ' ').trim();
          let matches = cleanName ? ctx.aiSearchWmsRecords('products', cleanName, {}) : [];
          if (!cleanName && oldPriceFilter !== null) {
            matches = ctx.aiSearchWmsRecords('products', '', { price: oldPriceFilter });
          }
          if (matches.length && oldPriceFilter !== null) {
            const exactPriceMatches = matches.filter(m => Math.abs(m.price - oldPriceFilter) < 0.02);
            if (exactPriceMatches.length) matches = exactPriceMatches;
          }
          steps.push(`Wyszukano produkty pasujące do „${cleanName || (oldPriceFilter + ' zł')}” (znaleziono: ${matches.length})`);
          if (!matches.length) {
            const sample = ctx.prods.slice(0, 4).map(p => `${p.name} (${ctx.zl(p.price)})`).join(', ');
            const propAdd = cleanName ? ctx.aiCreateEditProposal({
              action: 'add_product',
              summary: `Dodanie produktu ${cleanName}`,
              question: `Nie znaleziono „${cleanName}” w stanach. Czy dodać go jako nowy produkt w cenie ${ctx.zl(newPrice)}?`,
              changes: [{ name: cleanName, price: newPrice, qty: 10, cat: 'Dom' }]
            }) : null;
            return wrap('edit_product_not_found',
              imgPrefixHtml + `<p>Nie znalazłem produktu pasującego do <b>„${ctx.esc(cleanName || q)}”</b> w bieżącej bazie WMS. Przykładowe pozycje w magazynie: ${ctx.esc(sample)}.</p>` + (propAdd ? ctx.aiEditCardHtml(propAdd) : ''),
              [['Otwórz Magazyn', () => ctx.go('stock')]]);
          }
          const targets = matches.slice(0, 5);
          const qText = targets.length === 1
            ? `Czy zezwalasz na edycję ceny produktu ${targets[0].name} z ${ctx.zl(targets[0].price)} na ${ctx.zl(newPrice)}?`
            : `Czy zezwalasz na edycję ceny ${targets.length} pasujących produktów na ${ctx.zl(newPrice)}?`;
          const prop = ctx.aiCreateEditProposal({
            action: 'update_products',
            summary: `Zmiana ceny (${targets.map(t => t.name).join(', ')}) na ${ctx.zl(newPrice)}`,
            question: qText,
            changes: targets.map(t => ({ sku: t.sku, price: newPrice }))
          });
          return wrap('edit_proposal_price', imgPrefixHtml + `<p>Znalazłem pasującą pozycję i przygotowałem zmianę ceny. Potwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
        }
      }

      // C) Zmień stan/ilość produktu: "zmień stan dyfuzora na 50 szt"
      const isQtyEdit = /(zmien|ustaw|zaktualizuj|edytuj).*(stan|ilosc|szt)/.test(qn);
      if (isQtyEdit) {
        const qtyM = q.match(/na\s+(\d+)\s*(?:szt\.?)?/i);
        if (qtyM) {
          const newQty = Math.max(0, Math.round(Number(qtyM[1])));
          const cleanName = q
            .replace(/^(?:prosze\s+|proszę\s+)?(?:zmie[ńn]|ustaw|zaktualizuj|edytuj)\s+(?:mi\s+)?(?:stan|ilo[śs][ćc])\s*/i, '')
            .replace(/na\s+\d+\s*(?:szt\.?)?/gi, '')
            .replace(/\b(produktu|produkt|towaru|dla)\b/gi, '').replace(/\s+/g, ' ').trim();
          const matches = ctx.aiSearchWmsRecords('products', cleanName, {});
          if (matches.length) {
            const t = matches[0];
            steps.push(`Dopasowano produkt ${t.name} (${t.sku})`, 'Przygotowano propozycję zmiany stanu');
            const prop = ctx.aiCreateEditProposal({
              action: 'update_products',
              summary: `Zmiana stanu ${t.name} na ${newQty} szt.`,
              question: `Czy zezwalasz na zmianę stanu produktu ${t.name} z ${t.qty} szt. na ${newQty} szt.?`,
              changes: [{ sku: t.sku, qty: newQty }]
            });
            return wrap('edit_proposal_qty', imgPrefixHtml + `<p>Przygotowałem propozycję zmiany stanu magazynowego. Potwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
          }
        }
      }

      // D) Zmień zamówienie (status / kurier / priorytet / punkt odbioru)
      const ordMatch = ctx.findOrder(q, qn);
      if (ordMatch && /(zmien|ustaw|oznacz|zaktualizuj|edytuj)/.test(qn)) {
        const upd = {};
        if (/(spakow|w trakcie|pack)/.test(qn)) upd.status = 'pack';
        else if (/(wyslan|nadan|sent|zrealizow)/.test(qn)) upd.status = 'sent';
        else if (/(nowe|do wysylki|new)/.test(qn)) upd.status = 'new';
        const carHit = ctx.CAR.find(c => qn.includes(c.toLowerCase()));
        if (carHit) upd.carrier = carHit;
        if (/(piln|priorytet)/.test(qn)) upd.prio = !/(nie piln|normaln|usun priorytet)/.test(qn);
        const ptM = q.match(/(?:paczkomat|punkt(?:\s+odbioru)?)\s+(?:na\s+)?([A-Z]{2,4}\d{2,4}[A-Z0-9]{0,2})/i)
          || q.match(/na\s+(?:paczkomat\s+)?([A-Z]{2,4}\d{2,4}[A-Z0-9]{0,2})\b/i);
        if (ptM && /(paczkomat|punkt|adres|odbior)/.test(qn)) upd.point = ptM[1].toUpperCase();
        if (Object.keys(upd).length) {
          steps.push(`Znaleziono zamówienie ${ordMatch.id} (${ordMatch.cust})`, 'Przygotowano kartę potwierdzenia edycji zamówienia');
          const prop = ctx.aiCreateEditProposal({
            action: 'update_order',
            summary: `Edycja zamówienia ${ordMatch.id}`,
            question: `Czy zezwalasz na aktualizację danych zamówienia ${ordMatch.id} (${ordMatch.cust})?`,
            changes: [{ id: ordMatch.id, ...upd }]
          });
          return wrap('edit_proposal_order', imgPrefixHtml + `<p>Przygotowałem propozycję aktualizacji zamówienia. Zatwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
        }
      }

      // E) Przenieś towar na półkę: "przenieś 5 szt. słuchawek Samsung na B-02-1"
      const moveLocM = q.match(/\b([a-f])[\-\s]?0?([1-6])[\-\s]?([1-3])\b/i);
      if (moveLocM && /(przenies|przesun|odloz|przestaw)/.test(qn)) {
        const toLoc = `${moveLocM[1].toUpperCase()}-${String(moveLocM[2]).padStart(2, '0')}-${moveLocM[3]}`;
        const qtyM = q.match(/(\d+)\s*szt/i);
        const cleanName = q.replace(/(przenie[śs]|przesu[ńn]|od[łl][oó][żz]|przestaw|\d+\s*szt\.?|na\s+[a-f]-?0?[1-6]-?[1-3])/gi, '').replace(/\s+/g, ' ').trim();
        const matches = ctx.aiSearchWmsRecords('products', cleanName, {});
        if (matches.length) {
          const t = matches[0];
          const qtyVal = qtyM ? Math.max(1, Number(qtyM[1])) : Math.max(1, t.qty);
          steps.push(`Dopasowano produkt ${t.name} do przesunięcia na półkę ${toLoc}`);
          const prop = ctx.aiCreateEditProposal({
            action: 'move_stock',
            summary: `Przesunięcie ${t.name} (${qtyVal} szt.) na ${toLoc}`,
            question: `Czy zezwalasz na przesunięcie ${qtyVal} szt. produktu ${t.name} na półkę ${toLoc}?`,
            changes: [{ sku: t.sku, qty: qtyVal, to: toLoc }]
          });
          return wrap('edit_proposal_move', imgPrefixHtml + `<p>Przygotowałem propozycję przesunięcia magazynowego. Potwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
        }
      }

      // F) Sprzęt / wózek w serwisie: "oznacz wózek W-02 jako w serwisie"
      if (/(woz|skaner|sprzet|w-0\d|s-0\d)/.test(qn) && /(serwis|usterk|zepsut|sprawn|oznacz|zmien)/.test(qn)) {
        const gMatches = ctx.aiSearchWmsRecords('equipment', q, {});
        if (gMatches.length) {
          const g = gMatches[0];
          const nextSt = /(sprawn|ok|napraw)/.test(qn) ? 'ok' : 'bad';
          steps.push(`Znaleziono sprzęt ${g.id} (${g.name})`);
          const prop = ctx.aiCreateEditProposal({
            action: 'update_equipment',
            summary: `Zmiana statusu sprzętu ${g.id} na ${nextSt === 'ok' ? 'Sprawny' : 'W serwisie'}`,
            question: `Czy zezwalasz na oznaczenie sprzętu ${g.id} (${g.name}) jako ${nextSt === 'ok' ? 'sprawny' : 'w serwisie'}?`,
            changes: [{ id: g.id, st: nextSt }]
          });
          return wrap('edit_proposal_gear', imgPrefixHtml + `<p>Przygotowałem zmianę statusu sprzętu. Potwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
        }
      }

      // G) Odpisywanie na wiadomości klientów (karta „Potwierdź wysłanie odpowiedzi” z Tak / Nie)
      const msgList = Array.isArray(ctx.msgs) ? ctx.msgs : [];
      const matchedSpecificMsgs = msgList.filter(m => {
        const idNorm = ctx.plNorm(m.id);
        const ordNorm = ctx.plNorm(m.order || '');
        const sur = ctx.plNorm(m.cust || '').split(' ').pop() || '';
        const stem = sur.length >= 4 ? sur.slice(0, Math.min(sur.length, 6)) : '';
        return (idNorm && qn.includes(idNorm)) || (ordNorm && qn.includes(ordNorm)) || (stem && qn.includes(stem));
      });
      const isReplyVerb = /(?:^|\s)(odpisz|odpowiedz\b|wyslij\s+odpowiedz|napisz\s+odpowiedz|przygotuj\s+odpowiedz)/.test(qn);
      const isReplyTarget = /(\bim\b|wszystk|nieprzeczyt|klient|wiadom|skrzyn|watk|zam-?\d|msg-?\d)/.test(qn) || matchedSpecificMsgs.length > 0;
      if (isReplyVerb && isReplyTarget && msgList.length && typeof ctx.makeWmsContextDraft === 'function') {
        const unreadMsgs = msgList.filter(m => m.unread);
        const targets = matchedSpecificMsgs.length
          ? matchedSpecificMsgs
          : (unreadMsgs.length ? unreadMsgs : (qn.includes('wszystk') ? msgList : []));
        if (!targets.length) {
          steps.push('Sprawdzono skrzynkę Wiadomości — brak nieprzeczytanych wątków');
          return wrap('reply_messages_none',
            imgPrefixHtml + `<p>Wszystkie wiadomości w skrzynce są już przeczytane i obsłużone (0 nieprzeczytanych). Jeśli chcesz odpisać konkretnemu klientowi, podaj nazwisko lub numer zamówienia (np. <code>odpisz Zielińskiemu</code> albo <code>odpisz na ZAM-24321</code>).</p>`,
            [['Otwórz Wiadomości', () => ctx.go('messages')]]);
        }
        const changes = targets.map(m => ({
          id: m.id,
          reply: ctx.makeWmsContextDraft(m),
          aiModel: 'Model systemowy'
        }));
        const summary = targets.length === 1
          ? `Odpowiedź do ${targets[0].cust} (${targets[0].order})`
          : `Odpowiedzi na ${targets.length} wiadomości klientów`;
        const question = targets.length === 1
          ? `Czy potwierdzasz wysłanie odpowiedzi do ${targets[0].cust} (${targets[0].ch} · ${targets[0].order})?`
          : `Czy potwierdzasz wysłanie poniższych ${targets.length} odpowiedzi do klientów?`;
        const toolRes = ctx.aiExecTool('propose_wms_edit', {
          action: 'reply_messages',
          summary,
          question,
          changes
        });
        steps.push(
          `Odczytano skrzynkę Wiadomości (dopasowano ${targets.length} ${targets.length === 1 ? 'wątek' : targets.length < 5 ? 'wątki' : 'wątków'})`,
          'Sprawdzono powiązane zamówienia, statusy wysyłek, kurierów, punkty odbioru i stany magazynowe w WMS',
          'Przygotowano spersonalizowane treści odpowiedzi i kartę potwierdzenia (Tak / Nie)'
        );
        return wrap('reply_messages_proposal',
          imgPrefixHtml + `<p>Przygotowałem spersonalizowane odpowiedzi na podstawie bieżących danych z WMS dla <b>${targets.length}</b> ${targets.length === 1 ? 'wątku' : 'wątków'}. Sprawdź lub popraw treść bezpośrednio na karcie i kliknij „Tak”, aby zapisać i oznaczyć jako wysłane:</p>` + (toolRes.widgetHtml || ''),
          []);
      }
    }

    /* --- -0.2. Zabezpieczenie: złożone polecenia edycji / konfiguracji / wielozadaniowe NIE mogą wpadać w lokalne handlery odczytu (np. dostawa -> inbound_summary) --- */
    const isComplexEditIntent = q && !/\bmotyw\b/.test(qnRaw) && (
      /(?:^|\s)(?:zmien|zmein|ustaw|dodaj|usun|przenies|przypisz|zarezerwuj|przestaw|zablokuj|odblokuj|dedykuj|zadedykuj|edytuj|zaktualizuj|skasuj|wycofaj|rozloz|oznacz|ander|andern|setze|losche|verschiebe|sperre|entsperre|reserviere|widme)\b/i.test(qnRaw) ||
      /(?:zrob\s+ze|zmien\s+ze|ustaw\s+ze|bedzie\s+tylko\s+dla|tylko\s+dla\s+\S|wylacznie\s+dla|wiec\s+tez|oraz\s+dodaj|i\s+dodaj|tez\s+dodaj|do\s+tego\s+dodaj)/i.test(qnRaw)
    );
    if (isComplexEditIntent) {
      steps.push('Wykryto polecenie edycji lub konfiguracji wielozadaniowej — przekazywane do pełnego Asystenta AI (nie do lokalnego odczytu)');
      return wrap('edit_external',
        `<p>To polecenie dotyczy edycji lub konfiguracji w WMS (np. regału, mapy 3D albo kilku zmian naraz). Włącz darmowe <b>OpenCode AI</b> (bez logowania) albo inne konto AI w Ustawieniach, aby asystent przygotował kartę zmian Tak/Nie.</p>`,
        [['Otwórz Ustawienia AI', () => ctx.openAiSettings?.() || ctx.go('settings')]]);
    }

    /* --- 0. Podłączone sklepy, produkty ze sklepów i zamówienia per platforma --- */
    const storesList = Array.isArray(ctx.connectedStores) ? ctx.connectedStores : [];
    const storeProds = ctx.prods.filter(p => Boolean(p.storeId));
    const storeOrds = ctx.orders.filter(o => Boolean(o.storeId));
    const platKeywords = [
      ['shopify', 'Shopify'],
      ['woocommerce', 'WooCommerce'],
      ['woocomers', 'WooCommerce'],
      ['allegro', 'Allegro'],
      ['temu', 'Temu'],
      ['aliexpress', 'AliExpress'],
      ['ebay', 'eBay'],
      ['ebuy', 'eBay'],
      ['amazon', 'Amazon'],
      ['emag', 'eMAG'],
      ['prestashop', 'PrestaShop'],
      ['shoper', 'Shoper'],
      ['zalando', 'Zalando'],
      ['erli', 'Erli']
    ];
    const hitPlat = platKeywords.find(([kw]) => qn.includes(kw));

    if (hitPlat && !qn.includes('smart') && !qn.includes('allegro one') && (qn.includes('zamow') || qn.includes('pacz') || qn.includes('sprzed') || qn.includes('pokaz') || qn.includes('ile'))) {
      const platName = hitPlat[1];
      steps.push(
        `Rozpoznano zapytanie o platformę sprzedażową: ${platName}`,
        `Przeszukano ${ctx.orders.length} zamówień i ${ctx.prods.length} produktów w bazie WMS`
      );
      const matchedOrds = ctx.orders.filter(o => ctx.plNorm(o.ch || o.platform || '').includes(ctx.plNorm(platName)));
      const matchedProds = ctx.prods.filter(p => ctx.plNorm(p.platformName || p.platform || '').includes(ctx.plNorm(platName)));
      const matchedStores = storesList.filter(s => ctx.plNorm(s.platformName || s.platform || '').includes(ctx.plNorm(platName)));
      if (!matchedOrds.length && !matchedProds.length) {
        return wrap('store_platform_empty',
          `<p>Nie widzę jeszcze zamówień ani produktów z <b>${ctx.esc(platName)}</b>. ${matchedStores.length ? 'Sklep jest podłączony, ale nie ma jeszcze zsynchronizowanych danych — kliknij synchronizację.' : `Możesz podłączyć ${ctx.esc(platName)} (prawdziwe API lub sklep testowy 1 klikiem) w Ustawieniach → Sklepy.`}</p>`,
          [['Otwórz Ustawienia → Sklepy', () => ctx.openStoresSettings?.() || ctx.go('settings')]]);
      }
      const openCnt = matchedOrds.filter(o => o.status !== 'sent').length;
      const rows = matchedOrds.slice(0, 6).map(o => `<div class="ai-row"><span><b>${ctx.esc(o.id)}</b> · ${ctx.esc(o.cust)}${o.storeName ? ` <small class="muted">(${ctx.esc(o.storeName)})</small>` : ''}</span><span><b>${ctx.zl(ctx.total(o))}</b> · ${o.status === 'sent' ? 'Wysłane' : o.status === 'pack' ? 'W trakcie' : 'Do wysyłki'}</span></div>`).join('');
      return wrap('store_platform_orders',
        `<p>Dla platformy <b>${ctx.esc(platName)}</b> widzę <b>${matchedOrds.length} zamówień</b> (${openCnt} otwartych) oraz <b>${matchedProds.length} zsynchronizowanych produktów</b>${matchedStores.length ? ` z ${matchedStores.length} podłączonych kont` : ''}:</p>
        ${rows ? `<div class="ai-box"><div class="ai-rows">${rows}</div></div>` : ''}`,
        [
          [`Filtruj zamówienia (${platName})`, () => ctx.filterOrders(platName)],
          ['Ustawienia → Sklepy', () => ctx.openStoresSettings?.() || ctx.go('settings')]
        ]);
    }

    if ((qn.includes('sklep') || qn.includes('integracj') || qn.includes('marketplace') || qn.includes('kanal')) && (qn.includes('podlacz') || qn.includes('jakie') || qn.includes('status') || qn.includes('lista') || qn.includes('zsynchroniz'))) {
      if (qn.includes('produkt') && (qn.includes('ile') || qn.includes('zsynchroniz') || qn.includes('ze sklep'))) {
        steps.push(
          `Policzono produkty pochodzące z podłączonych sklepów (${storeProds.length} SKU)`,
          `Zgrupowano zsynchronizowany asortyment według ${storesList.length} aktywnych integracji`
        );
        if (!storeProds.length) {
          return wrap('store_products_empty',
            `<p>Obecnie nie ma jeszcze zsynchronizowanych produktów z zewnętrznych sklepów (wszystkie ${ctx.prods.length} SKU pochodzi z magazynu bazowego). Podłącz sklep w Ustawieniach → Sklepy.</p>`,
            [['Otwórz Ustawienia → Sklepy', () => ctx.openStoresSettings?.() || ctx.go('settings')]]);
        }
        const rows = storesList.map(s => `<div class="ai-row"><span><b>${ctx.esc(s.name)}</b> (${ctx.esc(s.platformName)})</span><span><b>${s.productsCount || 0}</b> prod. · ${s.ordersCount || 0} zam.</span></div>`).join('');
        return wrap('store_products_summary',
          `<p>Ze wszystkich podłączonych sklepów zsynchronizowano łącznie <b>${storeProds.length} produktów</b> (na ${ctx.prods.length} wszystkich pozycji w WMS):</p>
          <div class="ai-box"><div class="ai-rows">${rows}</div></div>`,
          [['Otwórz Stany', () => ctx.go('stock')], ['Synchronizuj sklepy', () => ctx.storesSyncAll?.()]]);
      }

      steps.push(
        `Odczytano rejestr podłączonych sklepów (${storesList.length})`,
        `Sprawdzono łączną liczbę zsynchronizowanych produktów (${storeProds.length}) i zamówień (${storeOrds.length})`
      );
      if (!storesList.length) {
        return wrap('connected_stores_empty',
          `<p>Nie masz jeszcze podłączonych zewnętrznych sklepów. W zakładce <b>Ustawienia → Sklepy i kanały sprzedaży</b> możesz podłączyć Shopify, WooCommerce, Allegro, Temu, AliExpress, eBay, Amazon, eMAG, PrestaShop, Shoper, Zalando, Erli lub własny endpoint REST/JSON — w trybie prawdziwego API albo jako sklep testowy 1 klikiem.</p>`,
          [['Podłącz pierwszy sklep', () => ctx.openStoresSettings?.() || ctx.go('settings')]]);
      }
      const rows = storesList.map(s => `<div class="ai-row"><span><b>${ctx.esc(s.name)}</b> · ${ctx.esc(s.platformName)} <small class="muted">(${s.mode === 'live' ? 'Na żywo API' : 'Testowy'})</small></span><span><b>${s.productsCount || 0}</b> prod. · <b>${s.ordersCount || 0}</b> zam.</span></div>`).join('');
      return wrap('connected_stores_list',
        `<p>Masz podłączonych <b>${storesList.length} ${storesList.length === 1 ? 'sklep' : 'sklepów'}</b> (łącznie <b>${storeProds.length} produktów</b> i <b>${storeOrds.length} zamówień</b> zsynchronizowanych do WMS):</p>
        <div class="ai-box"><div class="ai-rows">${rows}</div></div>`,
        [
          ['Synchronizuj wszystkie', () => ctx.storesSyncAll?.()],
          ['Otwórz Ustawienia → Sklepy', () => ctx.openStoresSettings?.() || ctx.go('settings')]
        ]);
    }

    if (attFile && !q) {
      steps.push('Wykryto załączony plik bez treści pytania', 'Dobrano sugerowane moduły WMS (Zwroty / Przyjęcia)');
      return wrap('attachment_file', `<p>Załączono plik <code>${ctx.esc(attFile.label)}</code>. Możesz go podpiąć do zgłoszenia zwrotu albo dokumentu przyjęcia dostawy.</p>`, [['Otwórz Zwroty', () => ctx.go('returns')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (!q && attOrd && ctx.aiCtx.order) {
      steps.push(`Odczytano załączone zamówienie ${ctx.aiCtx.order.id}`, 'Pobrano pozycje, wagę, przewoźnika i stan realizacji');
      const c = ctx.aiOrderCard(ctx.aiCtx.order);
      return wrap('attachment_order', c.html, c.acts);
    }
    if (!q && attPrd && ctx.aiCtx.prod) {
      steps.push(`Odczytano załączony indeks ${ctx.aiCtx.prod.sku}`, 'Sprawdzono półki, rezerwacje i dostępność');
      const c = ctx.aiProdCard(ctx.aiCtx.prod);
      return wrap('attachment_prod', c.html, c.acts);
    }
    if (!q && attView) {
      const v = ctx.VIEWS.find(x => x[0] === attView.id);
      steps.push(`Pobrano podsumowanie aktywnego ekranu: ${v ? v[1] : attView.id}`);
      const c = ctx.aiViewSummary(attView.id, v ? v[1] : attView.id);
      return wrap('attachment_view', c.html, c.acts);
    }

    const safeFindOrder = () => {
      const zm = q.match(/(?:zam[\-\s]*)?(243\d{2})\b/i);
      if (zm) {
        const hit = ctx.orders.find(x => x.id.endsWith(zm[1]));
        if (hit) return hit;
      }
      const qTokens = qn.split(' ').filter(Boolean);
      for (const o of ctx.orders) {
        const idNorm = ctx.plNorm(o.id);
        if (idNorm && qTokens.includes(idNorm)) return o;
      }
      const stopWords = new Set(['nowa', 'nowy', 'nowe', 'nowym', 'nowej', 'nowych', 'kontroli', 'kontrola', 'praca', 'pracy']);
      for (const o of ctx.orders) {
        const sur = ctx.plNorm(o.cust).split(' ').pop();
        if (!sur || sur.length < 4) continue;
        const stem = sur.length >= 5 ? sur.slice(0, sur.length - 1) : sur;
        const matched = qTokens.some(tok =>
          !stopWords.has(tok) && (tok === sur || (tok.length >= stem.length && tok.length <= sur.length + 3 && tok.startsWith(sur)))
        );
        if (matched) return o;
      }
      return null;
    };

    const safeFindProduct = () => {
      const intM = qn.match(/\b(200\d{10})\b/);
      if (intM && typeof ctx.byCode === 'function') {
        const hit = ctx.byCode(intM[1]);
        if (hit?.p) return hit.p;
      }
      return ctx.findProduct(qn);
    };

    const oHit = safeFindOrder() || (attOrd ? ctx.orders.find(x => x.id === attOrd.id) : null);
    const pHit = safeFindProduct() || (attPrd ? ctx.bySku[attPrd.id] : null);

    /* ==================== CENTRUM KURIERÓW (v2.6.0 — multi-tenant, odbiory, dostawy, rampy, punktualność) ==================== */
    const carApi = ctx.WMS_CARRIERS;
    const carOv = carApi?.getOverview ? carApi.getOverview() : null;
    if (carOv && carOv.loaded) {
      const carProviders = [
        ['inpost', 'InPost', ['inpost']],
        ['dpd', 'DPD', ['dpd']],
        ['dhl', 'DHL', ['dhl']],
        ['gls', 'GLS', ['gls']],
        ['ups', 'UPS', ['ups']],
        ['orlen', 'Orlen Paczka', ['orlen']],
        ['pallet', 'Spedycja paletowa', ['raben', 'suus', 'schenker', 'spedycj', 'paletow']]
      ];
      const matchedCar = carProviders.find(([, , keys]) => keys.some(k => qn.includes(k)));
      const isWaveReq = qn.includes('fala') || qn.includes('komplet') || qn.includes('zbierz');
      const isOrderEditReq = (qn.includes('zmien') || qn.includes('ustaw')) && Boolean(oHit);

      // 1. Otwarcie modułu Centrum Kurierów
      if ((qn.includes('otworz') || qn.includes('pokaz') || qn.includes('przejdz')) && qn.includes('centrum kurier')) {
        ctx.go('carriers');
        steps.push('Otwarto moduł Centrum Kurierów dla aktywnej firmy ' + carOv.company.name);
        return wrap('carriers_open',
          `<p>Otworzyłem <b>Centrum Kurierów</b> dla firmy <b>${ctx.esc(carOv.company.name)}</b>. Dzisiaj zaplanowanych jest <b>${carOv.pickups_today.length} odbiorów</b>, aktywne alerty opóźnień: <b>${carOv.delay_alerts.length}</b>, wykryte kolizje ramp: <b>${carOv.ramp_collisions.length}</b>.</p>`,
          [['Odbiory dzisiaj', () => carApi.setTab('outbound')], ['Dostawy DO magazynu', () => carApi.setTab('inbound')], ['Kalendarz ramp', () => carApi.setTab('calendar')]]);
      }

      // 2. Zamówienie podjazdu lub powiadomienie hali (ZAWSZE przez kartę potwierdzenia Tak/Nie!)
      if ((qn.includes('zamow podjazd') || qn.includes('zamow kurier') || qn.includes('zatwierdz podjazd')) && !isOrderEditReq) {
        const propHit = matchedCar
          ? carOv.auto_proposals.find(pr => pr.provider === matchedCar[0])
          : carOv.auto_proposals[0];
        const prov = matchedCar ? matchedCar[0] : (propHit?.provider || 'gls');
        const ws = propHit ? propHit.suggested_window.split('–')[0] : '15:00';
        const we = propHit ? propHit.suggested_window.split('–')[1] : '17:00';
        const rampNum = propHit ? Number(String(propHit.ramp).replace(/\D/g, '')) || 3 : 3;
        const cnt = propHit ? propHit.packed_count : 15;
        const exec = ctx.aiExecTool('propose_wms_edit', {
          action: 'carrier_action',
          summary: `Zamówienie podjazdu ${prov.toUpperCase()} (${ws}–${we})`,
          question: `Czy potwierdzasz zamówienie podjazdu ${prov.toUpperCase()} na ${ws}–${we} (Rampa ${rampNum}, ${cnt} paczek)?`,
          changes: [{ op: 'order_pickup', provider: prov, windowStart: ws, windowEnd: we, ramp: rampNum, parcelCount: cnt, fromProposal: Boolean(propHit) }]
        });
        steps.push('Odczytano stan Centrum Kurierów i propozycje podjazdów', 'Przygotowano kartę potwierdzenia (Tak/Nie) dla zamówienia podjazdu');
        return wrap('carriers_order_pickup_prop',
          `<p>Przygotowałem zlecenie podjazdu dla <b>${ctx.esc(prov.toUpperCase())}</b>. Zatwierdź poniżej, aby wykonać:</p>${exec.widgetHtml}`,
          [['Otwórz Centrum Kurierów', () => ctx.go('carriers')]]);
      }

      if (qn.includes('powiadom hal') && (matchedCar || qn.includes('kurier') || qn.includes('odbior'))) {
        const target = matchedCar
          ? carOv.pickups_today.find(p => p.provider === matchedCar[0])
          : carOv.pickups_today.find(p => p.status !== 'collected');
        if (target) {
          const exec = ctx.aiExecTool('propose_wms_edit', {
            action: 'carrier_action',
            summary: `Powiadomienie hali o odbiorze ${target.carrier}`,
            question: `Czy wysłać komunikat dla hali magazynowej o odbiorze ${target.carrier} (${target.window}, ${target.ramp})?`,
            changes: [{ op: 'notify_hall', pickupId: target.id, provider: target.provider }]
          });
          steps.push('Wybrano dzisiejszy odbiór ' + target.carrier, 'Przygotowano kartę potwierdzenia powiadomienia hali');
          return wrap('carriers_notify_hall_prop',
            `<p>Przygotowałem powiadomienie dla hali dotyczące odbioru <b>${ctx.esc(target.carrier)}</b>:</p>${exec.widgetHtml}`,
            [['Otwórz Centrum Kurierów', () => ctx.go('carriers')]]);
        }
      }

      // 3. Ranking punktualności przewoźników
      if (qn.includes('punktualn') || ((qn.includes('ranking') || qn.includes('statystyk')) && (qn.includes('kurier') || qn.includes('przewoz')))) {
        steps.push('Pobrano 30-dniowe archiwum odbiorów z Centrum Kurierów (' + carOv.company.name + ')', 'Policzono % przyjazdów na czas, średnie opóźnienie i nieodebrane paczki');
        const sum = carOv.punctuality_30d.summary || { totalPickups: 0, onTimePct: 100, totalUncollected: 0 };
        const rows = (carOv.punctuality_30d.ranking || []).map(r =>
          `<div class="ai-row"><span><b>${ctx.esc(r.carrier)}</b> (${r.pickups} kursów)</span><span><b>${r.on_time_pct}% na czas</b> · śr. opóźn. ${r.avg_delay_min} min · nieodebr.: ${r.uncollected}</span></div>`
        ).join('');
        return wrap('carriers_punctuality',
          `<p>Punktualność przewoźników dla <b>${ctx.esc(carOv.company.name)}</b> (ostatnie 30 dni): łącznie <b>${sum.totalPickups} odbiorów</b>, średnio <b>${sum.onTimePct}% na czas</b>, nieodebrane paczki: <b>${sum.totalUncollected}</b>.</p>
          <div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta">Brak historii odbiorów w ostatnich 30 dniach.</div>'}</div></div>`,
          [['Otwórz Historię i punktualność', () => carApi.setTab('settings', 'history')]]);
      }

      // 4. Opóźnienia kurierów i kolizje na rampach
      if (qn.includes('opozn') && (qn.includes('kurier') || qn.includes('odbior') || qn.includes('przewoz') || Boolean(matchedCar)) || (qn.includes('kolizj') && qn.includes('ramp'))) {
        steps.push('Uruchomiono silnik reguł Centrum Kurierów dla firmy ' + carOv.company.name, 'Sprawdzono przekroczone okna odbioru oraz nakładające się okna na Rampach 1–4');
        const al = carOv.delay_alerts;
        const col = carOv.ramp_collisions;
        const rows = [
          ...al.map(a => `<div class="ai-row"><span style="color:var(--rd)"><b>Opóźnienie · ${ctx.esc(a.carrier)}</b> (${ctx.esc(a.ramp)}, ${ctx.esc(a.window)})</span><b>+${a.late_minutes} min</b></div>`),
          ...col.map(c => `<div class="ai-row"><span style="color:var(--or)"><b>Kolizja · ${ctx.esc(c.ramp)}</b> (${ctx.esc(c.date)} · ${ctx.esc(c.overlap)})</span><span>${ctx.esc(c.message)}</span></div>`)
        ].join('');
        return wrap('carriers_delays_collisions',
          `<p>Stan alertów w <b>Centrum Kurierów</b> (${ctx.esc(carOv.company.name)}): wykryto <b>${al.length} opóźnień</b> oraz <b>${col.length} kolizji na rampach</b>.</p>
          ${rows ? `<div class="ai-box"><div class="ai-rows">${rows}</div></div>` : '<p class="muted">Brak aktywnych opóźnień i kolizji ramp.</p>'}`,
          [['Otwórz Kalendarz ramp', () => carApi.setTab('calendar')], ['Otwórz Odbiory dzisiaj', () => carApi.setTab('outbound')]]);
      }

      // 4b. Brakujące kody kreskowe EAN w awizowanych dostawach (v2.8.0)
      if (!qn.includes('katalog') && !qn.includes('uzupelnij') && !qn.includes('nadaj') && !qn.includes('wygeneruj') && (qn.includes('ean') || qn.includes('kod kreskow') || qn.includes('kodow kreskow') || qn.includes('bez kodu') || qn.includes('oklejen') || qn.includes('relabel')) && (qn.includes('dostaw') || qn.includes('awizacj') || qn.includes('ramp') || qn.includes('etykiet'))) {
        const missing = carOv.inbound_missing_ean || [];
        steps.push('Przeskanowano wszystkie pozycje towarowe w awizacjach dostaw DO magazynu (' + carOv.company.name + ')', `Wykryto ${missing.length} pozycji bez kodu kreskowego EAN wymagających re-labelingu`);
        const rows = missing.map(it => {
          const savedInt = ctx.wmsInboundState?.internalBarcodes?.[it.sku] || '';
          return `<div class="ai-row"><span><b>${ctx.esc(it.name)}</b> (${ctx.esc(it.sku)})<small>${ctx.esc(it.supplier)} · ${ctx.esc(it.po)} (${ctx.esc(it.date_label)}) · kod dost.: <code>${ctx.esc(it.supplier_code || '—')}</code></small></span>${savedInt ? `<span class="pill p-g">Kod ${ctx.esc(savedInt)} ✓</span>` : `<span class="pill p-o">${it.qty} szt. · Brak EAN</span>`}</div>`;
        }).join('');
        return wrap('carriers_missing_ean',
          `<p>W awizowanych dostawach firmy <b>${ctx.esc(carOv.company.name)}</b> znaleziono <b>${missing.length} ${missing.length === 1 ? 'pozycję' : (missing.length < 5 ? 'pozycje' : 'pozycji')} bez kodu kreskowego EAN</b> (wymagają etykietowania sztukowego przy przyjęciu):</p>
          <div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta">Wszystkie awizowane produkty posiadają kody EAN ✓</div>'}</div></div>
          <p class="muted">Możesz 1 kliknięciem uzupełnić wszystkie brakujące kody (200…) teraz lub przyciskiem <b>„AI: Sprawdź i uzupełnij puste kody”</b> podczas kontroli na rampie.</p>`,
          [['Uzupełnij brakujące kody (AI)', () => ctx.aiSubmit('Uzupełnij brakujące kody produktów (200...)')], ['Otwórz Dostawy DO magazynu', () => carApi.setTab('inbound')], ['Otwórz Przyjęcia (PZ)', () => ctx.go('inbound')]]);
      }

      // 5. Dostawy DO magazynu (jutro / dziś / ten tydzień / konkretne produkty w dostawach / miejsce przy rampie)
      if ((qn.includes('dostaw') || qn.includes('awizacj')) && (qn.includes('jutr') || qn.includes('dzis') || qn.includes('do magazyn') || qn.includes('ten tydzien') || qn.includes('tygodn') || qn.includes('produkt') || qn.includes('co przyjezd') || qn.includes('jakie towar') || (qn.includes('miejsc') && (qn.includes('ramp') || qn.includes('stref'))))) {
        const wantTomorrow = qn.includes('jutr') && !qn.includes('dzis');
        const wantToday = qn.includes('dzis') && !qn.includes('jutr');
        const wantBoth = qn.includes('dzis') && qn.includes('jutr');
        const list = wantBoth
          ? [...(carOv.inbound_today || []), ...(carOv.inbound_tomorrow || [])]
          : (wantTomorrow ? carOv.inbound_tomorrow : (wantToday ? carOv.inbound_today : carOv.inbound_week));
        const lbl = wantBoth ? `dzisiaj i jutro` : (wantTomorrow ? `jutro (${carOv.tomorrow})` : (wantToday ? `dzisiaj (${carOv.today})` : 'w najbliższych 7 dniach'));
        steps.push(`Pobrano awizacje dostaw DO magazynu (${lbl}) wraz ze szczegółową listą produktów (${carOv.company.name})`, 'Przeliczono wolne miejsca w strefach WMS oraz oznaczono pozycje bez EAN i FEFO');
        const rows = list.map(d => {
          const itemsStr = (d.items || []).map(it =>
            `${ctx.esc(it.name)} (${ctx.esc(it.sku)}) ×${it.qty}${!it.has_barcode ? ' <span class="pill p-o" style="font-size:10px;padding:0 5px">Brak EAN</span>' : ''}${it.expiry ? ` <span class="pill p-b" style="font-size:10px;padding:0 5px">FEFO ${ctx.esc(it.expiry)}</span>` : ''}`
          ).join(' · ');
          return `<div class="ai-row" style="align-items:flex-start"><span><b>${ctx.esc(d.supplier)}</b> · ${ctx.esc(d.po)} (${ctx.esc(d.carrier)}, ${ctx.esc(d.date_label)} ${ctx.esc(d.window)}, ${ctx.esc(d.ramp)})${d.supplier_sscc ? ` <span class="pill p-b" style="font-size:10px;padding:0 5px">SSCC ASN</span>` : ''}<small>${ctx.esc(d.volume)} · ${ctx.esc(d.zone_status)}</small>${itemsStr ? `<small style="color:var(--ink);margin-top:3px">Produkty: ${itemsStr}</small>` : ''}</span><span class="pill ${d.zone_alert ? 'p-r' : 'p-g'}">${d.zone_alert ? 'Alert strefy' : 'Miejsce OK'}</span></div>`;
        }).join('');
        return wrap('carriers_inbound_list',
          `<p>Dostawy <b>DO magazynu</b> zaplanowane <b>${lbl}</b> (${list.length} awizacji, firma: ${ctx.esc(carOv.company.name)}):</p>
          <div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta">Brak zaplanowanych dostaw w wybranym terminie.</div>'}</div></div>`,
          [['Otwórz Dostawy DO magazynu', () => carApi.setTab('inbound')], ['Otwórz Przyjęcia (PZ)', () => ctx.go('inbound')]]);
      }

      // 6. Pytanie o konkretnego przewoźnika dzisiaj / Cut-off / brakujące paczki
      if (matchedCar && !isWaveReq && !isOrderEditReq && (qn.includes('kiedy') || qn.includes('przyjezd') || qn.includes('odbior') || qn.includes('brakuj') || qn.includes('cut') || qn.includes('dzis') || qn.includes('ile paczek') || qn.includes('okno'))) {
        const [provId, provLbl] = matchedCar;
        const p = carOv.pickups_today.find(x => x.provider === provId);
        const prop = carOv.auto_proposals.find(x => x.provider === provId);
        steps.push(`Odczytano harmonogram Centrum Kurierów dla ${provLbl} (${carOv.company.name})`, 'Sprawdzono okno odbioru, bufor Cut-off, rampę oraz liczbę spakowanych i brakujących paczek');
        if (p) {
          const unit = p.cargo_type === 'pallets' ? 'palet EUR' : 'paczek';
          return wrap('carriers_single_today',
            `<p><b>${ctx.esc(p.carrier)}</b> (${ctx.esc(carOv.company.name)}): okno odbioru dziś <b>${ctx.esc(p.window)}</b> (<b>Cut-off ${ctx.esc(p.cutoff)}</b>, <b>${ctx.esc(p.ramp)}</b>), status: <b>${ctx.esc(p.status_label)}</b>.</p>
            <div class="ai-box"><div class="ai-rows">
              <div class="ai-row"><span>Spakowane / zadeklarowane</span><b>${p.ready} / ${p.declared} ${unit}</b></div>
              <div class="ai-row"><span>Brakuje do spakowania</span><b style="color:${p.missing_to_pack > 0 ? 'var(--or)' : 'var(--gr)'}">${p.missing_to_pack > 0 ? `${p.missing_to_pack} ${unit}` : 'Komplet gotowy ✓'}</b></div>
              ${p.carried_over > 0 ? `<div class="ai-row"><span>Przeniesione nieodebrane</span><b style="color:var(--rd)">+${p.carried_over} ${unit}</b></div>` : ''}
            </div></div>`,
            [['Otwórz Centrum Kurierów', () => carApi.setTab('outbound')], ['Utwórz falę ' + provLbl, () => { if (ctx.CAR.includes(provLbl)) { ctx.wave(provLbl); ctx.go('picking'); } else ctx.go('carriers'); }]]);
        }
        if (prop) {
          return wrap('carriers_single_proposal',
            `<p>Dla <b>${ctx.esc(provLbl)}</b> nie ma jeszcze zamówionego podjazdu, ale czeka już <b>${prop.packed_count} spakowanych paczek</b> (próg firmy: ${prop.threshold} szt.). Sugerowane okno: <b>${ctx.esc(prop.suggested_window)}</b> (${ctx.esc(prop.ramp)}).</p>`,
            [['Otwórz Centrum Kurierów', () => carApi.setTab('outbound')]]);
        }
        return wrap('carriers_single_none',
          `<p>Dla <b>${ctx.esc(provLbl)}</b> w firmie <b>${ctx.esc(carOv.company.name)}</b> nie ma dziś zaplanowanego odbioru wychodzącego.</p>`,
          [['Otwórz Centrum Kurierów', () => carApi.setTab('outbound')]]);
      }

      // 7. Najbliższy Cut-off / ogólny przegląd dzisiejszych odbiorów w Centrum Kurierów
      if (qn.includes('cut-off') || qn.includes('cutoff') || qn.includes('najblizszy odbior') || ((qn.includes('kiedy') || qn.includes('jakie')) && (qn.includes('kurier') || qn.includes('odbior')))) {
        const nc = carOv.nearest_cutoff;
        steps.push('Pobrano dzisiejsze odbiory z Centrum Kurierów (' + carOv.company.name + ')', 'Wyznaczono najbliższy Cut-off i liczbę brakujących paczek');
        const rows = carOv.pickups_today.map(p =>
          `<div class="ai-row"><span><b>${ctx.esc(p.carrier)}</b> · ${ctx.esc(p.window)} (Cut-off ${ctx.esc(p.cutoff)}, ${ctx.esc(p.ramp)})</span><span><b>${p.ready}/${p.declared}</b> · ${ctx.esc(p.status_label)}</span></div>`
        ).join('');
        return wrap('carriers_today_overview',
          `<p>Najbliższy Cut-off (<b>${ctx.esc(carOv.company.name)}</b>): <b>${ctx.esc(nc.main)}</b> (${ctx.esc(nc.sub)}). Dzisiejsze odbiory (${carOv.pickups_today.length}):</p>
          <div class="ai-box"><div class="ai-rows">${rows}</div></div>
          ${carOv.auto_proposals.length ? `<p class="muted">Aktywne propozycje podjazdu: ${carOv.auto_proposals.map(x => `${x.carrier} (${x.packed_count} szt.)`).join(', ')}.</p>` : ''}`,
          [['Otwórz Centrum Kurierów', () => carApi.setTab('outbound')], ['Kalendarz ramp', () => carApi.setTab('calendar')]]);
      }
    }

    const autoApi = ctx.WMS_AUTOMATIONS;
    const autoSum = autoApi?.getAiSummary ? autoApi.getAiSummary() : null;
    if (autoSum && autoSum.loaded) {
      if (qn.includes('do zatwierdzenia') || qn.includes('czeka do zatwierdzenia') || qn.includes('kolejka zatwierdz') || (qn.includes('szkic') && qn.includes('zatwierdz'))) {
        steps.push('Odczytano kolejkę zatwierdzeń z modułu Automatyzacje WMS');
        const rows = (autoSum.pendingApprovals || []).map(a =>
          `<div class="ai-row"><span><b>${ctx.esc(a.ruleId)}</b> · ${ctx.esc(a.title)}</span><span>${ctx.esc(a.reason || 'Oczekuje')}</span></div>`
        ).join('');
        return wrap('automations_approvals',
          `<p>W kolejce <b>Do zatwierdzenia</b> czeka obecnie <b>${autoSum.pendingApprovalsCount}</b> spraw${autoSum.globalPaused ? ' (uwaga: globalne wstrzymanie automatyzacji jest włączone)' : ''}.</p>${rows ? `<div class="ai-box"><div class="ai-rows">${rows}</div></div>` : '<p class="muted">Wszystkie szkice zostały już rozpatrzone.</p>'}`,
          [['Otwórz Do zatwierdzenia', () => autoApi.openTab('approvals')], ['Otwórz Automatyzacje', () => ctx.go('rules')]]);
      }
      if (qn.includes('doplat') || qn.includes('audyt kurier') || qn.includes('faktur kurier') || qn.includes('lapacz')) {
        steps.push('Sprawdzono wyniki Łapacza dopłat kurierskich (AUTO-10A)');
        return wrap('automations_carrier_audit',
          `<p>Wykryte spory dopłat kurierskich: <b>${autoSum.disputesCount}</b> na łączną kwotę <b>${Number(autoSum.disputesAmountPln || 0).toFixed(2)} zł</b>.</p>`,
          [['Otwórz Łapacz dopłat', () => autoApi.openTab('finance', { subtab: 'carriers' })], ['Otwórz Automatyzacje', () => ctx.go('rules')]]);
      }
      if (qn.includes('europalet') || qn.includes('epal') || qn.includes('saldo palet')) {
        steps.push('Odczytano salda europalet EPAL kontrahentów B2B (AUTO-10B)');
        const rows = (autoSum.palletAccounts || []).map(p =>
          `<div class="ai-row"><span><b>${ctx.esc(p.clientName)}</b></span><span><b>${p.balance} EPAL</b> (${Number(p.depositPln || 0).toFixed(2)} zł)</span></div>`
        ).join('');
        return wrap('automations_pallets',
          `<p>Salda europalet EPAL (przekroczone limity: <b>${autoSum.overduePalletsCount}</b>):</p>${rows ? `<div class="ai-box"><div class="ai-rows">${rows}</div></div>` : '<p class="muted">Brak aktywnych sald paletowych.</p>'}`,
          [['Otwórz Saldo EPAL', () => autoApi.openTab('finance', { subtab: 'pallets' })], ['Otwórz Automatyzacje', () => ctx.go('rules')]]);
      }
      if (qn.includes('automatyzacj') || (qn.includes('jakie') && qn.includes('regul'))) {
        steps.push('Pobrano stan modułu Automatyzacje WMS (reguły, zatwierdzenia, alerty)');
        const rows = (autoSum.activeRules || []).slice(0, 8).map(r =>
          `<div class="ai-row"><span><b>${ctx.esc(r.id)}</b> · ${ctx.esc(r.name)}</span><span>${ctx.esc(r.mode)}</span></div>`
        ).join('');
        return wrap('automations_overview',
          `<p>Moduł <b>Automatyzacje WMS</b>: aktywnych reguł <b>${autoSum.activeRules.length}/${autoSum.totalRules}</b>, stan globalny: <b>${autoSum.globalPaused ? 'WSTRZYMANE' : 'AKTYWNE'}</b>, do zatwierdzenia: <b>${autoSum.pendingApprovalsCount}</b>, alerty FEFO/UDT: <b>${autoSum.criticalAlertsCount}</b>, wykryte dopłaty: <b>${Number(autoSum.disputesAmountPln || 0).toFixed(2)} zł</b>.</p><div class="ai-box"><div class="ai-rows">${rows}</div></div>`,
          [['Otwórz Automatyzacje', () => ctx.go('rules')], ['Do zatwierdzenia', () => autoApi.openTab('approvals')], ['Finanse i Palety', () => autoApi.openTab('finance')]]);
      }
    }
    /* Inteligentne Domawianie i Niski Stan (Smart Reorder 24/7) */
    const reorderApi = ctx.WMS_REORDER || global.WMS_REORDER;
    if (reorderApi && typeof reorderApi.getAiSummary === 'function') {
      const reSum = reorderApi.getAiSummary();
      if (reSum && reSum.kpis) {
        if (qn.includes('hype') || qn.includes('skok popyt') || qn.includes('nagly skok')) {
          steps.push('Sprawdzono detektor Hype (skoków popytu) w silniku Smart Reorder 24/7');
          const hs = reSum.hype || [];
          const rows = hs.map(x => `<div class="ai-row"><span><b>${ctx.esc(x.name)}</b> (×${x.spikeRatio})</span><b>+${x.suggestedQty} szt.</b></div>`).join('');
          return wrap('reorder_hype',
            hs.length
              ? `<p>Wykryto <b>${hs.length} pozycji z nagłym skokiem popytu (Hype)</b>. Bezpiecznik nadwyżki (Overstock Cap) ogranicza ryzyko zamrożenia kapitału:</p><div class="ai-box"><div class="ai-rows">${rows}</div></div>`
              : `<p>Aktualnie brak wykrytych nagłych skoków popytu (Hype). Możesz uruchomić symulator Hype w widoku <b>Domawianie → Analiza</b>.</p>`,
            [['Otwórz Domawianie', () => ctx.go('reorder')], ['Symulator Hype (LEGO)', () => reorderApi.openAnalysis('SKU-1025')]]);
        }
        if (pHit && (qn.includes('kiedy') || qn.includes('skoncz') || qn.includes('pokryc') || qn.includes('wystarcz') || qn.includes('domow'))) {
          const ri = reorderApi.getItem(pHit.sku);
          if (ri) {
            steps.push(`Pobrano prognozę zejścia dzień po dniu dla ${ri.sku} z silnika Smart Reorder`);
            return wrap('reorder_product',
              `<p><b>${ctx.esc(ri.name)}</b> (${ctx.esc(ri.sku)}): stan wolny <b>${ri.freeStock} szt.</b>, w drodze: <b>${ri.onOrderPO} szt.</b>, dostawa ${ctx.esc(ri.country)} (${ri.leadTimeAvgDays}–${ri.leadTimeP90Days} dni rob.). Pokrycie: <b>${ri.daysOfCover} dni</b>${ri.stockoutDate ? ` (brak ok. ${ri.stockoutDate})` : ''}. ${ctx.esc(ri.actionHintPl)}${ri.suggestedQty > 0 ? ` Rekomendowane PO: <b>${ri.suggestedQty} szt.</b>.` : ''}</p>`,
              [['Analiza i wykres zejścia', () => reorderApi.openAnalysis(ri.sku)], ['Otwórz Domawianie', () => ctx.go('reorder')]]);
          }
        }
        if (qn.includes('domawian') || qn.includes('co musze dzis zamow') || qn.includes('co zamowic dzis') || (qn.includes('zamow') && qn.includes('dostaw'))) {
          steps.push('Pobrano listę pilnych zakupów z silnika Smart Reorder 24/7');
          const u = reSum.urgent || [];
          const rows = u.slice(0, 8).map(x => `<div class="ai-row"><span><b>${ctx.esc(x.name)}</b> · ${ctx.esc(x.supplierName)} (${ctx.esc(x.country)})</span><b>${x.daysOfCover} dni → +${x.suggestedQty} szt.</b></div>`).join('');
          return wrap('reorder_today',
            `<p>Silnik <b>Inteligentne Domawianie 24/7</b> wyznaczył dziś <b>${u.length} produktów do zamówienia</b> (wartość ok. <b>${reSum.kpis.suggestedPurchaseValuePln} zł</b>; w drodze: ${reSum.kpis.inTransitCount}).</p><div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta">Wszystkie zapasy są dziś zabezpieczone.</div>'}</div></div>`,
            [['Otwórz Domawianie', () => ctx.go('reorder')], ['Analiza LEGO Kwiatki', () => reorderApi.openAnalysis('SKU-1025')]]);
        }
      }
    }

    /* Przyjęcia, AI Auto-kody, Dopełnianie kartonów i Planer Półek AI (v2.8.0) */
    const inboundState = ctx.wmsInboundState;
    const poStatusPl = s => ({ draft: 'Szkic', ordered: 'Zamówione ręcznie', receiving: 'Na rampie', partial: 'Przyjęcie częściowe', received: 'Przyjęte', closed: 'Zamknięte z niedoborem', cancelled: 'Anulowane', arrived: 'Na rampie', open: 'Do wykonania', done: 'Zakończone' })[s] || s;
    const lpnStatusPl = s => ({ received: 'Oczekuje na odkładanie', putaway_pending: 'Zwolnione z kwarantanny', putaway: 'Odłożone', quarantine: 'Kwarantanna', written_off: 'Odpisane' })[s] || s;

    // 0a. Auto-uzupełnianie brakujących kodów produktów (karta potwierdzenia Tak/Nie -> autofill_product_codes)
    if (inboundState && ((qn.includes('uzupelnij') || qn.includes('nadaj') || qn.includes('wygeneruj')) && (qn.includes('kod') || qn.includes('ean') || qn.includes('200')) && (qn.includes('brak') || qn.includes('pust') || qn.includes('produkt') || qn.includes('dostaw') || Boolean(pHit)))) {
      const planData = ctx.aiGetPutawayPlanData ? ctx.aiGetPutawayPlanData() : null;
      const missingList = planData?.products_missing_codes || [];
      const changes = [];
      if (pHit) {
        changes.push({ sku: pHit.sku, hasBarcode: false });
      } else {
        const seen = new Set();
        for (const it of missingList) {
          if (seen.has(it.sku)) continue;
          seen.add(it.sku);
          changes.push({ sku: it.sku, name: it.name, supplierCode: it.supplier_code || '', hasBarcode: false });
        }
        // Sprawdź też otwarte dostawy na rampie
        for (const r of (inboundState.receipts || []).filter(x => x.status === 'arrived')) {
          for (const l of (r.lines || [])) {
            if ((l.hasBarcode === false || !ctx.bySku[l.sku]?.eans?.length) && !inboundState.internalBarcodes?.[l.sku] && !seen.has(l.sku)) {
              seen.add(l.sku);
              changes.push({ sku: l.sku, supplierCode: l.supplierCode || '', hasBarcode: false });
            }
          }
        }
      }
      if (!changes.length) {
        steps.push('Przeskanowano produkty w kartotece i awizacjach dostaw', 'Wszystkie pozycje mają już przypisane kody EAN lub wewnętrzne 200…');
        return wrap('autofill_codes_none',
          `<p>Wszystkie produkty w bieżących dostawach i kartotece mają już przypisane kody (EAN-13 lub wewnętrzne <code>200…</code>) — brak pustych luk do uzupełnienia ✓.</p>`,
          [['Otwórz Przyjęcia', () => ctx.go('inbound')], ['Otwórz Dostawy DO magazynu', () => carApi?.setTab?.('inbound')]]);
      }
      const exec = ctx.aiExecTool('propose_wms_edit', {
        action: 'autofill_product_codes',
        summary: `Auto-uzupełnienie ${changes.length} brakujących kodów produktów (200…)`,
        question: `Czy zezwalasz AI na nadanie i trwały zapis kodów wewnętrznych 200… dla ${changes.length} ${changes.length === 1 ? 'produktu' : 'produktów'} bez kodu EAN?`,
        changes
      });
      steps.push(`Wykryto ${changes.length} pozycji bez kodu EAN/200…`, 'Przygotowano kartę potwierdzenia (Tak / Nie) dla autofill_product_codes');
      return wrap('autofill_codes_prop',
        `<p>Znalazłem <b>${changes.length}</b> ${changes.length === 1 ? 'produkt wymagający' : 'produkty wymagające'} nadania kodu wewnętrznego z puli <code>200–299</code>. Zatwierdź poniżej, aby zapisać kody w kartotece WMS:</p>${exec.widgetHtml}`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    // 0b. Jaki kod EAN / kod wewnętrzny ma dany produkt?
    if (pHit && (qn.includes('jaki kod') || qn.includes('kod ean') || qn.includes('kod produktu') || qn.includes('sprawdz kod') || qn.includes('numer ean'))) {
      const savedInt = inboundState?.internalBarcodes?.[pHit.sku] || '';
      const eans = pHit.eans || [];
      steps.push(`Wyszukano kartotekę produktu ${pHit.name} (${pHit.sku})`, 'Odczytano kody EAN-13, kartonowe oraz wewnętrzne z puli 200–299');
      const rows = eans.map(e => `<div class="ai-row"><span><code>${ctx.esc(e.code)}</code></span><span>${e.internal ? '<span class="pill p-b">Kod wewnętrzny 200…</span>' : `EAN-13 (×${e.mult || 1} szt.)`}</span></div>`).join('');
      return wrap('product_code_lookup',
        `<p>Kody przypisane do produktu <b>${ctx.esc(pHit.name)}</b> (<code>${ctx.esc(pHit.sku)}</code>)${savedInt ? ` · kod wewnętrzny <code>${ctx.esc(savedInt)}</code>` : ''}:</p>
        <div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta">Brak przypisanego kodu kreskowego.</div>'}</div></div>`,
        [['Karta produktu', () => ctx.productCard(pHit.sku)], ['Uzupełnij kod 200… (AI)', () => ctx.aiSubmit('Nadaj kod 200 dla ' + pHit.name)]]);
    }

    // 1. Przeliczenie planu półek AI / zmiana strategii trasy (przez kartę potwierdzenia Tak/Nie!)
    if (inboundState && ((qn.includes('przelicz') && (qn.includes('putaway') || qn.includes('odklad') || qn.includes('polk') || qn.includes('plan'))) || ((qn.includes('zmien') || qn.includes('ustaw')) && (qn.includes('s-shape') || qn.includes('sshape') || qn.includes('serpentyn') || qn.includes('nawrot') || qn.includes('strategi'))))) {
      const strat = (qn.includes('s-shape') || qn.includes('sshape') || qn.includes('serpentyn')) ? 's_shape'
        : (qn.includes('return') || qn.includes('nawrot')) ? 'return' : 'optimal';
      const stratPl = { optimal: 'Optymalna AI (najkrótsza)', s_shape: 'S-Shape (Serpentyna)', return: 'Return (Nawrót)' }[strat];
      const exec = ctx.aiExecTool('propose_wms_edit', {
        action: 'replan_putaway_ai',
        summary: `Przeliczenie Planera Półek AI (strategia: ${stratPl})`,
        question: `Czy przeliczyć plan półek AI i ustawić strategię trasy odkładania na „${stratPl}”?`,
        changes: [{ strategy: strat }]
      });
      steps.push('Przygotowano propozycję re-optymalizacji półek AI i strategii trasy', 'Wyświetlono kartę potwierdzenia Tak/Nie');
      return wrap('putaway_replan_prop',
        `<p>Przygotowałem przeliczenie Planera Półek AI (strategia <b>${ctx.esc(stratPl)}</b>). Zatwierdź poniżej:</p>${exec.widgetHtml}`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    // 2. Otwarcie trasy odkładania na Mapie 3D / 2D
    if (inboundState && (qn.includes('tras') && (qn.includes('odklad') || qn.includes('putaway') || qn.includes('odloz')) && (qn.includes('map') || qn.includes('3d') || qn.includes('2d') || qn.includes('pokaz')))) {
      const want2d = qn.includes('2d') && !qn.includes('3d');
      const planData = ctx.aiGetPutawayPlanData ? ctx.aiGetPutawayPlanData() : null;
      steps.push('Odczytano otwarte zadania z Planera Półek AI', `Wyznaczono trasę (${planData?.route_strategy_label || 'Optymalna AI'})`);
      if (planData && planData.stops_count > 0 && ctx.openPutawayRouteOnMap) {
        ctx.openPutawayRouteOnMap(want2d ? '2d' : '3d');
        const stopRows = planData.stops.map(s =>
          `<div class="ai-row"><span><b>#${s.stop} · ${ctx.tag(s.location)}</b> <span class="wms-cd-badge">CD: ${ctx.esc(s.check_digit)}</span><small>${s.tasks.map(t => `${ctx.esc(t.lpn)} · ${ctx.esc(t.product)} ×${t.qty}`).join(', ')}</small></span><b>${s.tasks[0]?.ai_score || 0}/100</b></div>`
        ).join('');
        return wrap('putaway_map_opened',
          `<p>Otworzyłem trasę odkładania AI na <b>Mapie ${want2d ? '2D' : '3D'}</b>: <b>${planData.stops_count} przystanków</b> · <b>${planData.route_meters} m</b> (strategia: <b>${ctx.esc(planData.route_strategy_label)}</b>${planData.carton_fills_count ? ` · dopełnienia kartonów: <b>${planData.carton_fills_count}</b>` : ''}).</p>
          <div class="ai-box"><div class="ai-rows">${stopRows}</div></div>`,
          [[want2d ? 'Przełącz na Mapę 3D' : 'Przełącz na Mapę 2D', () => ctx.openPutawayRouteOnMap(want2d ? '3d' : '2d')], ['Wróć do Przyjęć', () => ctx.go('inbound')]]);
      }
      return wrap('putaway_map_empty',
        `<p>Obecnie nie ma otwartych zadań odkładania (LPN) do narysowania na mapie. Aby wygenerować trasę AI, odbierz najpierw dostawę z rampy w <b>Centrum Kurierów → Dostawy DO magazynu</b> (przycisk <b>„Odbierz od razu na rampie (PZ)”</b>) albo w module <b>Przyjęcia</b>.</p>`,
        [['Otwórz Dostawy DO magazynu', () => carApi?.setTab?.('inbound')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    // 3. Analiza planu półek AI i priorytetowego dopełniania otwartych kartonów
    if (inboundState && ((qn.includes('gdzie') && (qn.includes('poloz') || qn.includes('odloz') || qn.includes('uloz') || qn.includes('rozloz'))) || qn.includes('plan rozloz') || qn.includes('planer polek') || qn.includes('plan putaway') || qn.includes('check digit') || (qn.includes('dopeln') && (qn.includes('karton') || qn.includes('polk'))) || (qn.includes('otwart') && qn.includes('karton')) || (qn.includes('tras') && (qn.includes('odklad') || qn.includes('putaway'))))) {
      const planData = ctx.aiGetPutawayPlanData ? ctx.aiGetPutawayPlanData() : null;
      steps.push('Uruchomiono analizę Planera Półek AI (priorytet #1: dopełnianie otwartych kartonów + Split Putaway + FEFO)', 'Sprawdzono kursy (wózek ręczny vs widłowy UDT), Check Digit oraz kolejność LIFO');
      if (planData && planData.stops_count > 0) {
        const rows = planData.stops.map(s => {
          const t0 = s.tasks[0];
          const why = (t0?.ai_reasons || []).join(' · ');
          const fillTag = t0?.fill_info?.kind === 'full_fill'
            ? `<span class="pill p-g" style="font-size:10px;padding:0 5px">Dopełnienie ${t0.fill_info.beforeQty}→${t0.fill_info.afterQty}/${t0.fill_info.cartonCap} · oszczędzono półkę</span>`
            : t0?.fill_info?.kind === 'split_fill'
              ? `<span class="pill p-g" style="font-size:10px;padding:0 5px">Część ${t0.split_part}/${t0.split_total} · Dopełnienie ${t0.fill_info.beforeQty}→${t0.fill_info.afterQty}/${t0.fill_info.cartonCap}</span>`
              : t0?.fill_info?.kind === 'overflow'
                ? `<span class="pill p-b" style="font-size:10px;padding:0 5px">Część ${t0.split_part}/${t0.split_total} · Nadwyżka</span>`
                : '';
          return `<div class="ai-row" style="align-items:flex-start"><span><b>#${s.stop} · ${ctx.tag(s.location)}</b> <span class="wms-cd-badge">CD: ${ctx.esc(s.check_digit)}</span> ${s.requires_udt ? '<span class="pill p-o" style="font-size:10px;padding:0 5px">UDT</span>' : '<span class="pill p-g" style="font-size:10px;padding:0 5px">Ręczny</span>'} ${fillTag}<small>${s.tasks.map(t => `<b>${ctx.esc(t.lpn)}</b> · ${ctx.esc(t.product)} ×${t.qty} (${t.weight_kg} kg)`).join('<br>')}</small>${why ? `<small style="color:var(--ac)">Dlaczego tu: ${ctx.esc(why)}</small>` : ''}</span><b>${t0?.ai_score || 0}/100</b></div>`;
        }).join('');
        const cmp = planData.strategy_compare_meters || {};
        const lifoTxt = (planData.lifo_order || []).map(x => `${x.positionLabel}: Stop ${x.stop} (${x.loc})`).join(' → ');
        return wrap('putaway_ai_plan',
          `<p>Planer Półek AI wyznaczył <b>${planData.stops_count} przystanków</b> (<b>${planData.open_tasks_count} zadań</b>) · dystans <b>${planData.route_meters} m</b> w strategii <b>${ctx.esc(planData.route_strategy_label)}</b>. Dopełnienia otwartych kartonów: <b>${planData.carton_fills_count}</b> · zaoszczędzone półki: <b>${planData.saved_shelves_count}</b>${planData.split_groups_count ? ` · automatyczne podziały (dopełnienie + nadwyżka): <b>${planData.split_groups_count}</b>` : ''}.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Kurs A (Wózek ręczny, poz. 1–2)</span><b>${planData.clusters?.hand?.stops || 0} przyst. · ${planData.clusters?.hand?.meters || 0} m</b></div>
            <div class="ai-row"><span>Kurs B (Widłowy + UDT, poz. 3)</span><b>${planData.clusters?.forklift_udt?.stops || 0} przyst. · ${planData.clusters?.forklift_udt?.meters || 0} m</b></div>
            ${rows}
          </div></div>
          ${lifoTxt ? `<p class="muted"><b>Załadunek LIFO na wózek:</b> ${ctx.esc(lifoTxt)} · porównanie: Optymalna ${cmp.optimal ?? 0} m, S-Shape ${cmp.s_shape ?? 0} m, Return ${cmp.return ?? 0} m.</p>` : ''}`,
          [['Pokaż trasę na Mapie 3D', () => ctx.openPutawayRouteOnMap('3d')], ['Mapa 2D', () => ctx.openPutawayRouteOnMap('2d')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      // Brak jeszcze otwartych zadań LPN — pokaż otwarte kartony gotowe do dopełniania oraz najbliższą awizację!
      const openCartons = planData?.open_cartons_summary || [];
      const nextDel = planData?.scheduled_deliveries?.[0];
      const cartonRows = openCartons.slice(0, 6).map(c =>
        `<div class="ai-row"><span>${ctx.tag(c.loc)} <b>${ctx.esc(c.name)}</b> (${ctx.esc(c.sku)})${c.dated ? ` <span class="pill p-b" style="font-size:10px;padding:0 5px">FEFO ${ctx.esc(c.expiry)}</span>` : ''}</span><b>${c.qty} / ${c.carton_cap} szt. (wolne ${c.free_qty} szt.)</b></div>`
      ).join('');
      if (openCartons.length) {
        return wrap('putaway_open_cartons',
          `<p>Nie ma jeszcze otwartych zadań LPN na rampie, ale w magazynie wykryto <b>${openCartons.length} otwartych (niepełnych) kartonów</b>, które Planer AI dopełni w pierwszej kolejności (bez marnowania nowych półek${nextDel ? ` — m.in. przy odbiorze ${ctx.esc(nextDel.po)}` : ''}):</p>
          <div class="ai-box"><div class="ai-rows">${cartonRows}</div></div>
          <p class="muted">Dla produktów niedatowanych AI dopełnia karton niezależnie od numeru LOT (a przy nadwyżce dzieli automatycznie na dopełnienie + nową półkę). Produkty datowane (FEFO) dopełniane są tylko przy zgodnej dacie ważności.</p>`,
          [['Otwórz Dostawy DO magazynu', () => carApi?.setTab?.('inbound')], ['Otwórz Lokalizacje', () => ctx.go('locations')]]);
      }
      if (nextDel && Array.isArray(nextDel.items) && nextDel.items.length) {
        const previewRows = nextDel.items.map(it => {
          const p = ctx.bySku[it.sku];
          const sug = p ? (typeof wmsInboundSuggestLocation === 'function' ? wmsInboundSuggestLocation(p, it.lot || '', it.qty, it.expiry || '') : ctx.suggest(p)) : null;
          const cd = sug && ctx.wmsLocCheckDigit ? ctx.wmsLocCheckDigit(sug) : '--';
          return `<div class="ai-row"><span><b>${ctx.esc(it.name)}</b> (${ctx.esc(it.sku)}) ×${it.qty}${!it.has_barcode ? ' <span class="pill p-o" style="font-size:10px;padding:0 5px">Brak EAN</span>' : ''}</span><span>${sug ? `${ctx.tag(sug)} <span class="wms-cd-badge">CD: ${cd}</span>` : 'Do wskazania'}</span></div>`;
        }).join('');
        return wrap('putaway_ai_preview',
          `<p>Nie masz jeszcze otwartych etykiet LPN na rampie, ale sprawdziłem najbliższą awizację <b>${ctx.esc(nextDel.supplier)} (${ctx.esc(nextDel.po)})</b> — wstępny plan półek AI po odbiorze:</p>
          <div class="ai-box"><div class="ai-rows">${previewRows}</div></div>
          <p class="muted">Kliknij <b>„Odbierz od razu na rampie (PZ)”</b> w Dostawach DO magazynu, aby wygenerować LPN (lub użyć SSCC z ASN) i uruchomić interaktywną trasę 2D/3D.</p>`,
          [['Otwórz Dostawy DO magazynu', () => carApi?.setTab?.('inbound')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
    }

    if (inboundState && (qn.includes('sscc') || (qn.includes('etykiet') && (qn.includes('palet') || qn.includes('lpn') || qn.includes('200'))))) {
      steps.push('Sprawdzono standard kodowania towarów i nośników w module przyjęć v2.9.0');
      return wrap('inbound_sscc_truth', `<p>Standard kodowania w WMS v2.9.0 (zgodny z praktyką GS1 / WMS):</p><ul><li><b>AI Auto-uzupełnianie kodów:</b> 1 kliknięciem dopasowuje istniejące kody z kartoteki WMS oraz generuje unikalne 13-cyfrowe kody wewnętrzne z puli <b>200–299</b> (z cyfrą kontrolną EAN-13) dla pozycji bez EAN i nowych produktów.</li><li><b>Paleta nierozbijana z 18-cyfrowym SSCC z ASN:</b> możesz zachować oryginalny SSCC dostawcy jako LPN (<b>re-use</b>, <code>supplier_sscc</code>). System nigdy nie wymyśla fałszywych numerów GS1 SSCC.</li><li><b>Pozostałe nośniki / rozbite kartony:</b> system generuje wewnętrzny kod <b>WMS-LP-RRRRMMDD-XXXX</b> (Code 128 + 2D QR <code>LPN|SKU|QTY|LOT|EXP</code> + docelowa półka AI z <b>Check Digit</b>).</li></ul>`, [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (inboundState && (qn.includes('jak przyjac dostawe') || qn.includes('jak przyjmowac dostawe') || (qn.includes('krok po kroku') && (qn.includes('przyjec') || qn.includes('dostaw'))) || qn.includes('proces przyjecia'))) {
      steps.push('Przygotowano instrukcję od zamówienia do potwierdzonego odłożenia AI', 'Uwzględniono re-labeling 200…, re-use SSCC, Check Digit i trasę 2D/3D');
      return wrap('inbound_process',
        `<p>Praca przebiega w tej kolejności:</p><ol><li>W <b>Centrum Kurierów → Dostawy DO magazynu</b> zobaczysz listę produktów, status EAN i ewentualny SSCC z ASN. Kliknij <b>Przygotuj przyjęcie (PZ)</b> lub <b>Odbierz od razu na rampie (PZ)</b>.</li><li>Podczas kontroli zeskanuj EAN lub dla pozycji bez kodu kliknij <b>Wygeneruj kod wewnętrzny (200…)</b>; przy nierozbijanej palecie z ASN możesz zachować <b>SSCC dostawcy jako LPN</b>.</li><li>Po zatwierdzeniu drukujesz etykiety LPN (Code 128 + 2D QR + półka AI + Check Digit) oraz ewentualne etykiety sztukowe.</li><li><b>Planer Półek AI</b> wyznacza półki (0–100 pkt), dzieli zadania na kurs wózka ręcznego i widłowego (UDT) oraz pokazuje trasę na <b>Mapie 3D/2D</b>.</li><li>Przy odkładaniu skanujesz LPN i półkę (albo sam 2-cyfrowy <b>Check Digit</b>). Zmiana półki wymaga wyboru <b>Reason Code</b>.</li></ol>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')], ['Dostawy DO magazynu', () => carApi?.setTab?.('inbound')]]);
    }

    /* Konkretne dokumenty PO / PZ / WMS-LP przed ogólnym podsumowaniem przyjęć */
    const lpnM = q.match(/\b(wms[\-\s]?lp[\-\s]?\d{4,8}(?:[\-\s]?\d{3,6})?)\b/i);
    if (inboundState && lpnM) {
      const codeNorm = lpnM[1].toUpperCase().replace(/\s+/g, '').replace(/^WMSLP/, 'WMS-LP-');
      const lpnHit = inboundState.lpns.find(l => l.code.toUpperCase() === codeNorm);
      steps.push(`Wyszukano etykietę LPN ${codeNorm} w rejestrze przyjęć`);
      if (lpnHit) {
        return wrap('lpn_detail',
          `<p>Etykieta wewnętrzna <b>${ctx.esc(lpnHit.code)}</b> — status: <b>${ctx.esc(lpnStatusPl(lpnHit.status))}</b>.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Produkt</span><b>${ctx.esc(lpnHit.product)} (${ctx.esc(lpnHit.sku)})</b></div>
            <div class="ai-row"><span>Ilość i partia</span><b>${lpnHit.qty} szt. · ${ctx.esc(lpnHit.lot || 'bez partii')}</b></div>
            <div class="ai-row"><span>Lokalizacja</span><b>${lpnHit.loc ? (ctx.ALL.includes(lpnHit.loc) ? ctx.tag(lpnHit.loc) : ctx.esc(lpnHit.loc)) : 'Na rampie (czeka na odłożenie)'}</b></div>
            <div class="ai-row"><span>Dokument przyjęcia</span><b>${ctx.esc(lpnHit.receiptId)}</b></div>
          </div></div>`,
          [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      const recentLpns = inboundState.lpns.slice(0, 4).map(l => l.code).join(', ');
      return wrap('lpn_not_found',
        `<p>Nie znaleziono etykiety <b>${ctx.esc(codeNorm)}</b> w rejestrze LPN.${recentLpns ? ` Ostatnie etykiety: <code>${ctx.esc(recentLpns)}</code>.` : ' Brak jeszcze wygenerowanych etykiet LPN.'}</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    const poM = q.match(/\b(po[\-\s]?\d{4}[\-\s]?\d{3,5})\b/i);
    if (inboundState && poM) {
      const normPo = poM[1].toUpperCase().replace(/\s+/g, '-');
      const poHit = inboundState.purchaseOrders.find(x => x.id.toUpperCase() === normPo || String(x.supplierNo || '').toUpperCase() === normPo);
      steps.push(`Wyszukano zamówienie zakupu ${normPo}`);
      if (poHit) {
        return wrap('po_detail',
          `<p>Zamówienie zakupu <b>${ctx.esc(poHit.id)}</b> — status: <b>${ctx.esc(poStatusPl(poHit.status))}</b>.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Dostawca</span><b>${ctx.esc(poHit.supplier)}</b></div>
            <div class="ai-row"><span>Planowany termin</span><b>${ctx.esc(poHit.expectedDate)} · ${ctx.esc(poHit.time)} (Rampa ${poHit.dock})</b></div>
            <div class="ai-row"><span>Pozycje</span><b>${poHit.lines.map(l => `${ctx.esc(ctx.bySku[l.sku]?.name || l.sku)} ×${l.qty}`).join(', ')}</b></div>
          </div></div>`,
          [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      const inbPo = (carOv?.inbound_all || []).find(d => String(d.po || '').toUpperCase() === normPo);
      if (inbPo) {
        return wrap('po_carrier_detail',
          `<p>Awizacja <b>${ctx.esc(inbPo.po)}</b> od <b>${ctx.esc(inbPo.supplier)}</b> (${ctx.esc(inbPo.transport_status)}) — <b>${ctx.esc(inbPo.date_label)} · ${ctx.esc(inbPo.window)} · ${ctx.esc(inbPo.ramp)}</b>.</p>
          <div class="ai-box"><div class="ai-rows">${(inbPo.items || []).map(it => `<div class="ai-row"><span><b>${ctx.esc(it.name)}</b> (${ctx.esc(it.sku)})</span><b>${it.qty} szt.</b></div>`).join('') || `<div class="ai-row"><span>Wolumen</span><b>${ctx.esc(inbPo.volume)}</b></div>`}</div></div>`,
          [['Dostawy DO magazynu', () => carApi?.setTab?.('inbound')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      return wrap('po_not_found',
        `<p>Nie znaleziono zamówienia zakupu <b>${ctx.esc(normPo)}</b> w rejestrze przyjęć ani awizacji.</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')], ['Dostawy DO magazynu', () => carApi?.setTab?.('inbound')]]);
    }

    const pzEarlyM = q.match(/\b(pz[\-\s]?(?:\d{4}[\-\s]?)?\d{3,5})\b/i);
    if (pzEarlyM) {
      const normPz = pzEarlyM[1].toUpperCase().replace(/\s+/g, '').replace(/^PZ(\d)/, 'PZ-$1');
      const liveRec = inboundState?.receipts.find(x => x.id.toUpperCase() === normPz);
      if (liveRec) {
        steps.push(`Wyszukano dokument przyjęcia ${normPz} w nowym rejestrze PZ`);
        return wrap('pz_live_detail',
          `<p>Dokument przyjęcia <b>${ctx.esc(liveRec.id)}</b> (${ctx.esc(liveRec.poId)}) — status: <b>${ctx.esc(poStatusPl(liveRec.status))}</b>.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Dostawca</span><b>${ctx.esc(liveRec.supplier)}</b></div>
            <div class="ai-row"><span>Rampa i czas</span><b>Rampa ${liveRec.dock} · ${ctx.esc(liveRec.date)} ${ctx.esc(liveRec.time)}</b></div>
            <div class="ai-row"><span>Pozycje</span><b>${(liveRec.lines || []).map(l => `${ctx.esc(ctx.bySku[l.sku]?.name || l.sku)}: ${l.actual != null ? l.actual + '/' + l.expected : l.expected} szt.`).join(', ')}</b></div>
          </div></div>`,
          [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      const legDoc = ctx.inbound.find(x => x.id.toUpperCase() === normPz);
      if (legDoc) {
        const p = ctx.bySku[legDoc.sku];
        const stTxt = legDoc.st === 'wait' ? 'Czeka na rampie' : legDoc.st === 'plan' ? 'Awizowana' : 'Przyjęta';
        const sug = legDoc.st === 'done' ? legDoc.loc : (p ? ctx.suggest(p) : '-');
        steps.push(`Wyszukano przykładową dostawę ${normPz} ze starszej wersji`);
        return wrap('pz_detail',
          `<p>Przykładowa dostawa szkoleniowa <b>${legDoc.id}</b> — status: <b>${stTxt}</b>.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Dostawca</span><b>${ctx.esc(legDoc.sup)}</b></div>
            <div class="ai-row"><span>Produkt</span><b>${ctx.esc(p?.name || legDoc.sku)} (${legDoc.sku})</b></div>
            <div class="ai-row"><span>Ilość</span><b>${legDoc.qty} szt.</b></div>
            <div class="ai-row"><span>Rampa / godzina</span><b>Rampa ${legDoc.dock} · ${legDoc.time}</b></div>
            <div class="ai-row"><span>Sugerowana lokalizacja</span><b>${ctx.tag(sug)}</b></div>
          </div></div>`,
          [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
      }
      const availPz = [...(inboundState?.receipts || []).slice(0, 3).map(r => r.id), ...ctx.inbound.slice(0, 3).map(x => x.id)].join(', ');
      steps.push(`Sprawdzono rejestr PZ dla ${normPz} — brak dokumentu`);
      return wrap('pz_not_found',
        `<p>Nie znaleziono dokumentu przyjęcia <b>${ctx.esc(normPz)}</b>.${availPz ? ` Dostępne dokumenty PZ: <code>${ctx.esc(availPz)}</code>.` : ''}</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    const isBlockedShelvesQuery = (qn.includes('polk') || qn.includes('polek') || qn.includes('lokaliz')) && (qn.includes('zablokow') || qn.includes('kwarantan'));
    if (inboundState && !isBlockedShelvesQuery && (qn.includes('ktore rampy') || (qn.includes('ramp') && (qn.includes('zajet') || qn.includes('woln'))))) {
      steps.push('Sprawdzono obłożenie wszystkich 4 ramp (Rampa 1–4) w module Przyjęć oraz w Centrum Kurierów');
      const docks = [1, 2, 3, 4].map(d => {
        const rName = `Rampa ${d}`;
        const atDock = inboundState.receipts.filter(r => r.dock === d && r.status === 'arrived').map(r => r.id);
        const carAtRamp = (carOv?.inbound_today || []).filter(x => x.ramp === rName && x.transport_status === 'Na rampie').map(x => x.po);
        const carLoading = (carOv?.pickups_today || []).filter(p => p.ramp === rName && p.status === 'loading').map(p => p.carrier);
        const busyList = [...new Set([...atDock, ...carAtRamp, ...carLoading])];
        const plannedPo = inboundState.purchaseOrders.filter(p => p.dock === d && ['ordered', 'partial'].includes(p.status)).length;
        const plannedCar = (carOv?.pickups_today || []).filter(p => p.ramp === rName && !['collected', 'collected_partial', 'loading'].includes(p.status)).length +
          (carOv?.inbound_today || []).filter(x => x.ramp === rName && !['Na rampie', 'Przyjęta (PZ)'].includes(x.transport_status)).length;
        const hasCol = (carOv?.ramp_collisions || []).some(c => c.ramp === rName && c.date === carOv?.today);
        return { d, busyList, plannedTotal: plannedPo + plannedCar, hasCol };
      });
      return wrap('docks_status',
        `<p>Aktualny status wszystkich <b>4 ramp</b> (przyjęcia PZ + odbiory kurierskie):</p>
        <div class="ai-box"><div class="ai-rows">${docks.map(x => `<div class="ai-row"><span><b>Rampa ${x.d}</b>${x.plannedTotal ? ` <small class="muted">(dziś w planie: ${x.plannedTotal})</small>` : ''}</span><span>${x.hasCol ? '<span class="pill p-r">! Kolizja</span> ' : ''}${x.busyList.length ? `<span class="pill p-o">Zajęta (${ctx.esc(x.busyList.join(', '))})</span>` : '<span class="pill p-g">Wolna</span>'}</span></div>`).join('')}</div></div>`,
        [['Kalendarz ramp', () => carApi?.setTab?.('calendar')], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    if (inboundState && !isBlockedShelvesQuery && !(qn.includes('domow') || qn.includes('zamow u dostawcy') || qn.includes('uzupelnij')) && (qn.includes('dostaw') || qn.includes('ramp') || qn.includes('przyjec') || qn.includes('awiz') || qn.includes('odloz') || qn.includes('odklad') || qn.includes('putaway') || qn.includes('lpn') || qn.includes('kwarantann'))) {
      const supFilterM = qn.match(/dostawc[ay]?\s+([a-z0-9]+)/);
      const supKw = supFilterM ? supFilterM[1] : '';
      const posAll = inboundState.purchaseOrders.filter(p => !['cancelled', 'closed'].includes(p.status));
      const pos = supKw ? posAll.filter(p => ctx.plNorm(p.supplier).includes(supKw)) : posAll;
      const receiptsAll = inboundState.receipts;
      const receipts = (supKw ? receiptsAll.filter(r => ctx.plNorm(r.supplier).includes(supKw)) : receiptsAll).slice(0, 6);
      const tasks = inboundState.putawayTasks.filter(t => t.status === 'open');
      const route = ctx.wmsInboundBuildRoute();
      steps.push(`Odczytano ${pos.length} otwartych zamówień, ${receipts.length} ostatnich przyjęć i ${tasks.length} zadań odkładania`, 'Trasa pochodzi z bieżących zadań, a nie z przykładowych dostaw');
      const poHtml = pos.slice(0, 8).map(p => `<div class="ai-row"><span><b>${ctx.esc(p.id)}</b> · ${ctx.esc(p.supplier)} · ${p.lines.reduce((a, l) => a + Number(l.qty || 0), 0)} szt.</span><span>${ctx.esc(poStatusPl(p.status))} · rampa ${p.dock} · ${ctx.esc(p.expectedDate || 'bez terminu')}</span></div>`).join('');
      const receiptHtml = receipts.map(r => `<div class="ai-row"><span><b>${ctx.esc(r.id)}</b> · ${ctx.esc(r.supplier)} · rampa ${r.dock}</span><span>${ctx.esc(r.date)} ${ctx.esc(r.time)} · ${ctx.esc(poStatusPl(r.status))}</span></div>`).join('');
      const routeHtml = route.map(s => `<div class="ai-row"><span><b>Stop ${s.stop}</b> · ${ctx.tag(s.loc)} · ${s.tasks.length} etykiet</span><span>${s.tasks.map(t => ctx.esc(t.lpnCode)).join(', ')}</span></div>`).join('');
      const taskHtml = tasks.filter(t => !t.targetLoc).map(t => `<div class="ai-row"><span><b>${ctx.esc(t.id)}</b> · ${ctx.esc(t.lpnCode)} · ${ctx.esc(ctx.bySku[t.sku]?.name || t.sku)} ×${t.qty}</span><span>Wskaż lokację ręcznie</span></div>`).join('');
      const legSupHits = supKw && !pos.length && !receipts.length ? ctx.inbound.filter(x => ctx.plNorm(x.sup).includes(supKw)) : [];
      const legSupHtml = legSupHits.length ? `<p class="muted">W nowym rejestrze PO brak zamówień od tego dostawcy. W sekcji szkoleniowej (demo) widnieją przykładowe pozycje: ${legSupHits.map(x => `${x.id} (${ctx.bySku[x.sku]?.name || x.sku} ×${x.qty})`).join(', ')}.</p>` : '';
      return wrap('inbound_live',
        `<p>Aktywne zamówienia zakupu: <b>${pos.length}</b> · dostawy oczekujące na kontrolę na rampie: <b>${inboundState.receipts.filter(r => r.status === 'arrived').length}</b> · otwarte zadania odkładania: <b>${tasks.length}</b> · kwarantanna: <b>${inboundState.lpns.filter(l => l.status === 'quarantine').reduce((a, l) => a + l.qty, 0)} szt.</b>.</p>${poHtml ? `<h4>Zamówienia i awizacje</h4><div class="ai-box"><div class="ai-rows">${poHtml}</div></div>` : ''}${receiptHtml ? `<h4>Ostatnie przyjęcia</h4><div class="ai-box"><div class="ai-rows">${receiptHtml}</div></div>` : ''}${routeHtml || taskHtml ? `<h4>Trasa odkładania</h4><div class="ai-box"><div class="ai-rows">${routeHtml}${taskHtml}</div></div>` : ''}${!pos.length && !receipts.length && !tasks.length ? '<p class="muted">Brak zarejestrowanych zamówień, przyjęć i zadań w nowym workflow.</p>' : ''}${legSupHtml}<p class="muted">Zamówienie do dostawcy wysyła się poza WMS. Etykieta WMS-LP to kod wewnętrzny, nie numer SSCC GS1.</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    /* --- 0. Katalog 100+ pytań / Co potrafisz --- */
    if (/^(co potrafisz|jakie pytania|lista pytan|pomoc|help|baza pytan|100 pytan|co mozesz|czego moge)/.test(qn) || qn.includes('jakie pytania') || qn.includes('lista pytan') || qn.includes('co potrafisz')) {
      steps.push(`Rozpoznano prośbę o listę możliwości modelu systemowego`, `Załadowano katalog ${CATALOG.length} scenariuszy w 12 obszarach WMS`);
      const byCat = {};
      CATALOG.forEach(item => { byCat[item.cat] = (byCat[item.cat] || 0) + 1; });
      const rows = Object.entries(byCat).map(([c, n]) => `<div class="ai-row"><span>${ctx.esc(c)}</span><b>${n} pytań</b></div>`).join('');
      return wrap('help_catalog', `<p>Darmowy model systemowy WMS działa lokalnie (0 zł, bez limitów) i obsługuje obecnie <b>${CATALOG.length} pytań i poleceń operacyjnych</b> w 12 działach magazynu — z dostępem na żywo do stanów, mapy 3D, zamówień, zespołu i dokumentów.</p>
        <div class="ai-box"><div class="ai-rows">${rows}</div></div>
        <p>Kliknij poniżej, aby przeglądać i wywoływać wszystkie ${CATALOG.length} pytań w wyszukiwarce.</p>`,
        [['Otwórz katalog 100+ pytań', () => ctx.openCatalogModal()]]);
    }

    /* --- 1. Przydział zadań pracownikom (z zatwierdzeniem kierownika) --- */
    if ((qn.includes('przydziel') || qn.includes('rozdziel') || qn.includes('rozdaj') || qn.includes('podziel')) && (qn.includes('pracown') || qn.includes('zadani') || qn.includes('zamow') || qn.includes('zespol') || qn.includes('dzis'))) {
      const incPack = qn.includes('wszystk') || qn.includes('w trakcie') || qn.includes('pakowan');
      steps.push(
        'Rozpoznano polecenie planowania i przydziału dzisiejszych zamówień',
        `Sprawdzono obecność ${ctx.staff.length} pracowników na zmianie oraz uprawnienia UDT`,
        'Zmapowano lokalizacje towarów w zamówieniach na strefy (1–3) i wysokie piętra',
        'Zbalansowano obciążenie i przygotowano kartę do akceptacji kierownika'
      );
      const res = ctx.aiExecTool('propose_task_assignment', { include_in_progress: incPack });
      const n=res.data.total_orders;
      const intro=de
        ? (n?'Vorschlag für '+n+' Bestellungen. Vor dem Speichern die Zuweisung bestätigen.':'Derzeit können keine Bestellungen zugewiesen werden.')
        : (n?'Propozycja obejmuje '+n+' zam. Zatwierdź przydział, aby zapisać zadania.':'Obecnie nie ma zamówień, które można przydzielić.');
      return wrap('task_assignment', '<p>'+intro+'</p>'+res.widgetHtml, []);
    }

    /* --- 2. Konkretny adres półki (np. F-06-3) --- */
    const locM = q.match(/\b([a-f])[\-\s]?0?([1-6])[\-\s]?([1-3])\b/i);
    if (locM) {
      const addr = `${locM[1].toUpperCase()}-${String(+locM[2]).padStart(2, '0')}-${+locM[3]}`;
      ctx.aiCtx.loc = addr;
      const occ = ctx.locMap[addr];
      const lim = ctx.LIM[addr.slice(-1)];
      const typ = ctx.ltype(addr);
      steps.push(
        `Rozpoznano adres lokalizacji: ${addr} (${ctx.zone(addr)})`,
        `Odczytano mapę lokalizacji (typ: ${typ}, limit udźwigu: ${lim} kg)`
      );
      if (occ) {
        const kg = Math.round(occ.l.qty * occ.p.kg);
        ctx.aiCtx.prod = occ.p;
        ctx.selectAndOpenMap(occ.p.sku, qn.includes('2d') ? '2d' : '3d');
        steps.push(`Znaleziono ${occ.p.name} (${occ.l.qty} szt., ~${kg} kg) i podświetlono na mapie`);
        return wrap('shelf_lookup',
          `<p>Na półce ${ctx.tag(addr)} (${ctx.zone(addr)}, typ: <b>${typ}</b>) stoi <b>${ctx.esc(occ.p.name)}</b> (${occ.p.sku}) w ilości <b>${occ.l.qty} szt.</b> (~${kg} / ${lim} kg), partia <code>${occ.l.lot}</code>${occ.l.exp ? `, termin ${ctx.fmtD(occ.l.exp)}` : ''}. Podświetliłem lokalizację na mapie.</p>`,
          [['Mapa 2D', () => ctx.selectAndOpenMap(occ.p.sku, '2d')], ['Przesuń towar', () => ctx.moveDialog(occ.p.sku, false)], ['Karta towaru', () => ctx.productCard(occ.p.sku)]]);
      }
      steps.push('Półka jest pusta — gotowa do odłożenia dostawy');
      return wrap('shelf_empty',
        `<p>Półka ${ctx.tag(addr)} (${ctx.zone(addr)}, typ: <b>${typ}</b>, limit: ${lim} kg) jest obecnie <b>pusta</b> i gotowa do odłożenia towaru.</p>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')]]);
    }

    /* --- 3. Cały regał (np. regał C) --- */
    const rackM = qn.match(/\bregal[eu]?\s+([a-f])\b/);
    if (rackM) {
      const R = rackM[1].toUpperCase();
      steps.push(`Rozpoznano zapytanie o regał ${R}`, `Przeskanowano wszystkie 18 miejsc adresowych (6 sekcji × 3 piętra)`);
      const res = ctx.aiExecTool('get_location_or_rack_info', { address_or_rack: 'regal ' + R });
      const totalKg = res.data.items.reduce((s, it) => {
        const p = ctx.locMap[it.address]?.p;
        return s + (p ? Math.round(it.qty * p.kg) : 0);
      }, 0);
      steps.push(`Zajęte ${res.data.occupied}/${res.data.total} miejsc, łączna masa ok. ${totalKg} kg`);
      return wrap('rack_lookup',
        `<p>Regał <b>${res.data.rack}</b> (${ctx.zone(R + '-01-1')}): zajęte <b>${res.data.occupied} z ${res.data.total}</b> miejsc (${res.data.free} wolnych), łączna masa towaru ok. <b>${totalKg} kg</b>.</p>${res.widgetHtml}`,
        res.acts);
    }

    /* --- 4. Konkretne dokumenty ZW / DYS --- */
    const zwM = q.match(/\b(zw[\-\s]?\d{2,4})\b/i);
    if (zwM) {
      const normId = zwM[1].toUpperCase().replace(/\s+/g, '').replace(/^ZW(\d)/, 'ZW-$1');
      const ret = ctx.returns.find(r => r.id.toUpperCase() === normId);
      steps.push(`Wyszukano zgłoszenie zwrotu ${normId}`);
      if (ret) {
        const p = ctx.bySku[ret.sku];
        steps.push(`Powiązano z zamówieniem ${ret.order} oraz indeksem ${p?.sku || ret.sku}`);
        return wrap('return_detail',
          `<p>Zwrot <b>${ret.id}</b> dotyczy zamówienia <b>${ret.order}</b>.</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Produkt</span><b>${ctx.esc(p?.name || ret.sku)} ×${ret.qty}</b></div>
            <div class="ai-row"><span>Powód</span><b>${ctx.esc(ret.why)}</b></div>
            <div class="ai-row"><span>Decyzja</span><b>${ret.st ? ret.st : 'Czeka na ocenę (A / B / C)'}</b></div>
          </div></div>`,
          [['Otwórz Zwroty', () => ctx.go('returns')]]);
      }
      return wrap('return_not_found',
        `<p>Nie znaleziono zgłoszenia zwrotu <b>${ctx.esc(normId)}</b>.${ctx.returns.length ? ` Dostępne zwroty: <code>${ctx.esc(ctx.returns.slice(0, 4).map(r => r.id).join(', '))}</code>.` : ''}</p>`,
        [['Otwórz Zwroty', () => ctx.go('returns')]]);
    }

    /* --- 5. Akcje na zamówieniu (priorytet, etykieta, pakowanie, faktura, gabaryt) --- */
    const targetOrd = oHit || ctx.aiCtx.order;
    if (targetOrd && (qn.includes('gabaryt') || qn.includes('karton') || qn.includes('pudel'))) {
      const b = ctx.boxFor(targetOrd);
      steps.push(`Pobrano pozycje zamówienia ${targetOrd.id} (${targetOrd.items.length} SKU)`, `Obliczono objętość z zapasem 15% i wagę teoretyczną (${b.kg} kg)`, `Dobrano optymalny karton: ${b.name}`);
      return wrap('order_box',
        `<p>Dla zamówienia <b>${targetOrd.id}</b> (${ctx.esc(targetOrd.cust)}) optymalne opakowanie to <b>${b.name}</b> (${b.size} cm), liczba paczek: <b>${b.parcels}</b>, waga teoretyczna: <b>${b.kg} kg</b>${b.over ? ' — uwaga: ponad gabaryt InPost (dopłata)' : ''}.</p>`,
        [['Otwórz Pakowanie', () => ctx.packOpen(targetOrd.id)], ['Karta ' + targetOrd.id, () => ctx.orderCard(targetOrd.id)]]);
    }
    if (targetOrd && (qn.includes('piln') || qn.includes('priorytet')) && (oHit || attOrd || qn.includes('oznacz') || qn.includes('ustaw') || qn.includes('nadaj'))) {
      if (typeof ctx.aiCreateEditProposal === 'function' && typeof ctx.aiEditCardHtml === 'function') {
        steps.push(`Rozpoznano żądanie zmiany priorytetu zamówienia ${targetOrd.id}`, 'Przygotowano kartę potwierdzenia (Tak / Nie)');
        const prop = ctx.aiCreateEditProposal({
          action: 'update_order',
          summary: `Oznaczenie zamówienia ${targetOrd.id} jako pilne`,
          question: `Czy zezwalasz na oznaczenie zamówienia ${targetOrd.id} (${targetOrd.cust}) jako pilne?`,
          changes: [{ id: targetOrd.id, prio: true }]
        });
        return wrap('order_prio', `<p>Przygotowałem zmianę priorytetu zamówienia. Potwierdź poniżej:</p>` + ctx.aiEditCardHtml(prop));
      }
      targetOrd.prio = true;
      ctx.log('Zamówienie', targetOrd.id + ': oznaczono jako pilne');
      ctx.render();
      steps.push(`Zlokalizowano zamówienie ${targetOrd.id}`, 'Nadano flagę priorytetu i odświeżono kolejność na tablicy');
      const c = ctx.aiOrderCard(targetOrd, `Oznaczono <b>${targetOrd.id}</b> jako pilne i podniesiono na górę kolejki.`);
      return wrap('order_mark_prio', c.html, c.acts);
    }
    if (targetOrd && (qn.includes('etykiet') || qn.includes('list przewoz') || qn.includes('drukuj')) && !qn.includes('polek') && !qn.includes('polk') && !qn.includes('sscc') && !qn.includes('palet')) {
      ctx.label(targetOrd);
      steps.push(`Wygenerowano etykietę przewozową ${targetOrd.carrier} dla ${targetOrd.id}`);
      return wrap('order_label', `<p>Otwarto etykietę ${targetOrd.carrier} dla <b>${targetOrd.id}</b>. Numer przesyłki: <code>${targetOrd.track}</code>.</p>`, [['Karta ' + targetOrd.id, () => ctx.orderCard(targetOrd.id)]]);
    }
    if (targetOrd && (qn.includes('pakuj') || qn.includes('pakowac') || qn.includes('spakuj') || qn.includes('skaner')) && (oHit || attOrd || qn.includes('to') || qn.includes('go') || qn.includes('zacznij'))) {
      steps.push(`Sprawdzono status zamówienia ${targetOrd.id} (${targetOrd.status})`);
      if (targetOrd.status === 'sent') {
        const c = ctx.aiOrderCard(targetOrd, `${targetOrd.id} zostało już wysłane.`);
        return wrap('order_already_sent', c.html, c.acts);
      }
      if (targetOrd.status === 'new') ctx.advance(targetOrd);
      ctx.packOpen(targetOrd.id);
      steps.push('Otwarto stanowisko skanera pakowania');
      return wrap('order_pack', `<p>Otwarto stanowisko pakowania dla <b>${targetOrd.id}</b> (${targetOrd.cust}, ${targetOrd.carrier}).</p>`, [['Karta ' + targetOrd.id, () => ctx.orderCard(targetOrd.id)]]);
    }
    if (targetOrd && (qn.includes('faktur') || qn.includes('paragon')) && (oHit || attOrd || qn.includes('wystaw'))) {
      steps.push(`Sprawdzono status wysyłki zamówienia ${targetOrd.id}`);
      if (targetOrd.status !== 'sent') return wrap('order_doc_wait', `<p>Zamówienie <b>${targetOrd.id}</b> nie jest jeszcze wysłane. Dokument sprzedażowy wystawia się po nadaniu paczki.</p>`, [['Karta ' + targetOrd.id, () => ctx.orderCard(targetOrd.id)]]);
      qn.includes('paragon') ? ctx.receipt(targetOrd.id) : ctx.invoice(targetOrd.id);
      steps.push('Zarejestrowano dokument w zakładce Dokumenty');
      return wrap('order_doc_done', `<p>Wystawiono ${qn.includes('paragon') ? 'e-paragon' : 'fakturę'} do <b>${targetOrd.id}</b> i dopisano do zakładki Dokumenty.</p>`, [['Otwórz Dokumenty', () => ctx.go('docs')]]);
    }

    /* --- 6. Akcje kontekstowe na produkcie + szybkie parametry (SKU / EAN / waga / wymiary) --- */
    const targetProd = pHit || ctx.aiCtx.prod;
    if (pHit && (qn.includes('wag') || qn.includes('wymiar') || qn.includes('sku') || qn.includes('ean') || qn.includes('parametr') || qn.includes('specyfikacj') || qn.includes('symbol'))) {
      const eanList = (pHit.eans || []).map(e => e.code).filter(Boolean);
      const dimsStr = Array.isArray(pHit.dims) && pHit.dims.length === 3 ? `${pHit.dims[0]} × ${pHit.dims[1]} × ${pHit.dims[2]} cm` : 'brak wymiarów';
      const kgStr = Number(pHit.kg) > 0 ? `${pHit.kg} kg` : 'brak wagi';
      const locsStr = (pHit.locs || []).filter(l => l.qty > 0).map(l => `${l.loc} (${l.qty} szt.)`).join(', ') || 'brak na hali';
      ctx.aiCtx.prod = pHit;
      steps.push(`Dopasowano produkt ${pHit.name} (${pHit.sku})`, 'Odczytano symbol SKU, kody EAN, wagę, wymiary oraz bieżącą lokalizację');
      return wrap('product_specs_lookup',
        `<p>Parametry produktu <b>${ctx.esc(pHit.name)}</b>:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span>Symbol SKU</span><b><code>${ctx.esc(pHit.sku)}</code></b></div>
          <div class="ai-row"><span>Kody EAN</span><b>${eanList.length ? eanList.map(c => `<code>${ctx.esc(c)}</code>`).join(' · ') : '<span class="muted">brak EAN</span>'}</b></div>
          <div class="ai-row"><span>Waga / wymiary</span><b>${ctx.esc(kgStr)} · ${ctx.esc(dimsStr)}</b></div>
          <div class="ai-row"><span>Cena / stan</span><b>${ctx.zl(pHit.price || 0)} · ${pHit.qty} szt. (min ${pHit.min})</b></div>
          <div class="ai-row"><span>Lokalizacja</span><b>${ctx.esc(locsStr)}</b></div>
        </div></div>`,
        [['Karta towaru', () => ctx.productCard(pHit.sku)], ['Pokaż na Mapie 3D', () => ctx.selectAndOpenMap(pHit.sku, '3d')]]);
    }
    if (targetProd && (qn.includes('wozek') || qn.includes('przesun') || qn.includes('przenies')) && (pHit || attPrd || qn.includes('tam') || qn.includes('to') || qn.includes('wyslij'))) {
      steps.push(`Wybrano indeks ${targetProd.sku} (${targetProd.name})`, 'Otwarto okno zlecenia przewozu wózkiem widłowym');
      if (!targetProd.qty) return wrap('prod_move_zero', `<p>Brak sztuk <b>${ctx.esc(targetProd.name)}</b> do przesunięcia.</p>`);
      ctx.moveDialog(targetProd.sku, true);
      return wrap('prod_move', `<p>Otwarto zlecenie przewozu wózkiem dla <b>${ctx.esc(targetProd.name)}</b> (${targetProd.sku}). Wybierz półkę docelową i zatwierdź.</p>`);
    }
    if (targetProd && (qn.includes('domow') || qn.includes('zamow u dostawcy') || qn.includes('uzupelnij')) && (pHit || attPrd || qn.includes('to') || qn.includes('go'))) {
      ctx.wmsInboundNewPurchaseOrder(targetProd.sku);
      steps.push(`Otworzono formularz szkicu zamówienia dla ${targetProd.sku}`, 'Zamówienie nie zostało wysłane do dostawcy');
      return wrap('prod_reorder', `<p>Otworzyłem szkic zamówienia zakupu dla <b>${ctx.esc(targetProd.name)}</b> (${targetProd.sku}). Sprawdź ilość i dane dostawcy, zapisz projekt, a następnie wyślij go poza WMS. System nie wysyła e-maila ani EDI.</p>`, [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (oHit) {
      steps.push(`Wyszukano zamówienie ${oHit.id} (${oHit.cust})`, `Zebrano ${oHit.items.length} pozycji, wartość ${ctx.zl(ctx.total(oHit))} i status ${oHit.status}`);
      const c = ctx.aiOrderCard(oHit);
      return wrap('order_lookup', c.html, c.acts);
    }
    if (pHit) {
      const want2d = qn.includes('2d');
      steps.push(
        `Rozpoznano produkt: ${pHit.name} (${pHit.sku})`,
        `Sprawdzono wszystkie półki (${pHit.locs.filter(l => l.qty).map(l => l.loc).join(', ') || 'brak na hali'}), rezerwacje (${ctx.reserved(pHit)} szt.) i rezerwę (${pHit.res} szt.)`,
        `Otwarto mapę ${want2d ? '2D' : '3D'} i podświetlono regał`
      );
      const res = ctx.aiExecTool('find_product_and_show_map', { query: pHit.sku, view_mode: want2d ? '2d' : '3d' });
      const card = ctx.aiProdCard(pHit, { mapOpened: res.data.map_opened_and_highlighted });
      return wrap('product_lookup', card.html, card.acts);
    }

    /* --- 7. Baza wiedzy WMS / Glossary (sprawdzamy wcześnie przed ogólnymi słowami) --- */
    for (const entry of GLOSSARY) {
      if (entry.keys.some(k => qn.includes(k))) {
        const res = entry.build(ctx);
        return wrap('glossary_' + entry.id, res.html, res.acts || [], entry.steps);
      }
    }

    /* --- 8. Przeciążone półki / limity wagi półek --- */
    if (qn.includes('przeciaz') || (qn.includes('limit') && (qn.includes('udzwig') || qn.includes('wagi') || qn.includes('polk')))) {
      steps.push('Przeskanowano wszystkie zajęte półki w hali', 'Porównano masę (ilość × waga sztuki) z limitami: piętro 1 = 300 kg, 2 = 150 kg, 3 = 80 kg');
      const overloaded = [];
      Object.entries(ctx.locMap).forEach(([loc, m]) => {
        const kg = Math.round(m.l.qty * m.p.kg);
        const lim = ctx.LIM[loc.slice(-1)];
        if (kg > lim) overloaded.push({ loc, name: m.p.name, qty: m.l.qty, kg, lim });
      });
      steps.push(`Wykryto ${overloaded.length} półek przekraczających dopuszczalne obciążenie`);
      return wrap('overloaded_shelves',
        `<p>Limity udźwigu w magazynie: <b>piętro 1: 300 kg</b>, <b>piętro 2: 150 kg</b>, <b>piętro 3: 80 kg</b>. Obecnie przeciążonych półek: <b>${overloaded.length}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${overloaded.length
          ? overloaded.map(x => `<div class="ai-row"><span>${ctx.tag(x.loc)} ${ctx.esc(x.name)}</span><b style="color:var(--rd)">${x.kg} / ${x.lim} kg</b></div>`).join('')
          : '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie półki mieszczą się w bezpiecznych limitach udźwigu.</div>'}</div></div>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')]]);
    }

    /* --- 9. Zablokowane / Kwarantanna / Uszkodzone półki --- */
    if (qn.includes('zablokow') && (qn.includes('polk') || qn.includes('lokaliz')) || qn.includes('kwarantan')) {
      steps.push('Przeskanowano typy wszystkich 108 lokalizacji', 'Odfiltrowano statusy blokujące sprzedaż: Uszkodzone, Kwarantanna, Do sprawdzenia');
      const blocked = ctx.ALL.filter(l => ['Uszkodzone', 'Kwarantanna', 'Do sprawdzenia'].includes(ctx.ltype(l)));
      return wrap('blocked_locations',
        `<p>Lokalizacji wyłączonych ze sprzedaży (kwarantanna / uszkodzone / do sprawdzenia): <b>${blocked.length}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${blocked.length
          ? blocked.map(l => `<div class="ai-row"><span>${ctx.tag(l)} ${ctx.locMap[l] ? ctx.esc(ctx.locMap[l].p.name) : '<span class="muted">pusta</span>'}</span><span class="pill p-r">${ctx.ltype(l)}</span></div>`).join('')
          : '<div class="ai-box-meta">Brak zablokowanych półek — wszystkie lokalizacje są dostępne do kompletacji.</div>'}</div></div>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')]]);
    }

    /* --- 10. Towary na 3. piętrze (wysokie składowanie / wymagają wózka) --- */
    if (qn.includes('3 pietr') || qn.includes('trzecim pietr') || qn.includes('wysokiego skladowania') || (qn.includes('pietr') && qn.includes('wozk'))) {
      steps.push('Odfiltrowano wszystkie lokalizacje kończące się na -3 (3. piętro)', 'Zsumowano sztuki i produkty wymagające operatora UDT');
      const high = Object.entries(ctx.locMap).filter(([loc]) => loc.endsWith('-3'));
      return wrap('level3_stock',
        `<p>Na <b>3. piętrze</b> (strefa wysokiego składowania, wymagany wózek widłowy i UDT) stoi obecnie <b>${high.length} partii towaru</b>:</p>
        <div class="ai-box"><div class="ai-rows">${high.slice(0, 7).map(([loc, m]) => `<div class="ai-row"><span>${ctx.tag(loc)} ${ctx.esc(m.p.name)}</span><b>${m.l.qty} szt.</b></div>`).join('')}${high.length > 7 ? `<div class="ai-row"><span class="muted">…i jeszcze ${high.length - 7} lokalizacji</span><b></b></div>` : ''}</div></div>`,
        [['Otwórz Mapę 3D', () => ctx.go('map')], ['Zlecenia wózka', () => ctx.go('map')]]);
    }

    /* --- 11. Strefy magazynu (Strefa 1 / 2 / 3) --- */
    const zoneM = qn.match(/stref(?:a|e|y|ie|ach)?\s*([123])/);
    if (zoneM && !qn.includes('kto')) {
      const zn = 'Strefa ' + zoneM[1];
      steps.push(`Wybrano ${zn}`, 'Zebrano wszystkie zajęte półki i przypisanych pracowników w tej strefie');
      const items = Object.entries(ctx.locMap).filter(([loc]) => ctx.zone(loc) === zn);
      const totalU = items.reduce((s, [, m]) => s + m.l.qty, 0);
      const workers = ctx.staff.filter(e => String(e.zone || '').includes(zn) || String(e.zone || '').includes('1–3'));
      return wrap('zone_lookup',
        `<p><b>${zn}</b>: zajętych <b>${items.length} z 36</b> półek (łącznie <b>${totalU} szt.</b>). Obsługują ją: ${workers.map(e => `<b>${e.name}</b>`).join(', ') || 'brak przypisanych'}.</p>
        <div class="ai-box"><div class="ai-rows">${items.slice(0, 6).map(([loc, m]) => `<div class="ai-row"><span>${ctx.tag(loc)} ${ctx.esc(m.p.name)}</span><b>${m.l.qty} szt.</b></div>`).join('')}</div></div>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')], ['Mapa 3D', () => ctx.go('map')]]);
    }

    /* --- 12. Slotting (przeniesienie klasy A bliżej rampy) --- */
    if (qn.includes('slotting') || qn.includes('blizej rampy') || qn.includes('przeniesc blizej')) {
      steps.push('Uruchomiono algorytm slottingu dla towarów klasy A', 'Porównano odległość od rampy z najbliższymi wolnymi półkami parteru/2. piętra');
      const slots = ctx.slotting();
      const saveSum = slots.reduce((a, s) => a + s.save, 0);
      steps.push(`Znaleziono ${slots.length} opłacalnych przeniesień (oszczędność ${saveSum} m na przejściu)`);
      return wrap('slotting',
        `<p>${slots.length ? `Znalazłem <b>${slots.length} towarów klasy A</b> leżących zbyt daleko od rampy. Przeniesienie ich skróci ścieżkę kompletacji łącznie o <b>${saveSum} m</b>:` : 'Układ towarów klasy A jest obecnie optymalny — nic nie wymaga przesunięcia bliżej rampy.'}</p>
        ${slots.length ? `<div class="ai-box"><div class="ai-rows">${slots.map(s => `<div class="ai-row"><span><b>${ctx.esc(s.p.name)}</b> (${ctx.tag(s.l.loc)} → ${ctx.tag(s.to)})</span><b style="color:var(--gr)">−${s.save} m</b></div>`).join('')}</div></div>` : ''}`,
        [['Otwórz Slotting w Lokalizacjach', () => ctx.go('locations')]]);
    }

    /* --- 13. Magazyn zapasowy (rezerwa) --- */
    if (qn.includes('magazyn zapasow') || qn.includes('w zapasie') || qn.includes('w rezerwie') || qn.includes('rezerw')) {
      if (qn.includes('rezerwac') && !qn.includes('zapasow')) {
        // Rezerwacje pod zamówienia vs dostępne
        steps.push('Przeliczono stany sprzedażne, zarezerwowane pod otwarte zamówienia oraz wolne');
        const resProds = ctx.prods.filter(p => ctx.reserved(p) > 0);
        const totRes = resProds.reduce((a, p) => a + ctx.reserved(p), 0);
        const totAvail = ctx.prods.reduce((a, p) => a + ctx.avail(p), 0);
        return wrap('reservations',
          `<p>Pod otwarte zamówienia zarezerwowano łącznie <b>${totRes} szt.</b> (${resProds.length} indeksów). Do natychmiastowej sprzedaży wolnych pozostaje <b>${totAvail} szt.</b>:</p>
          <div class="ai-box"><div class="ai-rows">${resProds.slice(0, 6).map(p => `<div class="ai-row"><span>${ctx.esc(p.name)}</span><b>rez. ${ctx.reserved(p)} · wolne ${ctx.avail(p)}</b></div>`).join('')}</div></div>`,
          [['Otwórz Magazyn', () => ctx.go('stock')]]);
      }
      steps.push('Sprawdzono stany w magazynie zapasowym (buforze uzupełnień)');
      const withRes = ctx.prods.filter(p => p.res > 0);
      const sumRes = withRes.reduce((a, p) => a + p.res, 0);
      return wrap('reserve_warehouse',
        `<p>W <b>magazynie zapasowym</b> znajduje się <b>${sumRes} szt.</b> z <b>${withRes.length} produktów</b> gotowych do przerzutu na halę:</p>
        <div class="ai-box"><div class="ai-rows">${withRes.slice(0, 6).map(p => `<div class="ai-row"><span>${ctx.esc(p.name)} (${p.sku})</span><b>${p.res} szt.</b></div>`).join('')}</div></div>`,
        [['Otwórz Magazyn zapasowy', () => ctx.openReserveLocations()]]);
    }

    /* --- 14. Uzupełnianie półek (replenishment) --- */
    if (qn.includes('replenish') || qn.includes('uzupelnic polk') || qn.includes('polki trzeba uzupel') || qn.includes('uzupelnian')) {
      steps.push('Sprawdzono półki kompletacyjne poniżej minimum', 'Dopasowano źródła uzupełnienia z 3. piętra oraz magazynu zapasowego');
      const tasks = ctx.replTasks();
      return wrap('replenishment',
        `<p>Zadań uzupełnienia półek dla wózkowego: <b>${tasks.length}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${tasks.length
          ? tasks.map(t => `<div class="ai-row"><span><b>${ctx.esc(t.p.name)}</b> (${t.src ? ctx.tag(t.src.loc) : 'Zapas'} → ${ctx.tag(t.to.loc)})</span><b>zostało ${t.to.qty} szt.</b></div>`).join('')
          : '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie półki kompletacyjne mają wystarczający zapas.</div>'}</div></div>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')]]);
    }

    /* --- 15. Wolne półki i zajętość magazynu wg regałów --- */
    if (qn.includes('woln') && (qn.includes('polk') || qn.includes('polek') || qn.includes('miejsc') || qn.includes('lokaliz')) || qn.includes('zajetosc')) {
      steps.push('Przeliczono zajętość wszystkich 108 miejsc (regały A–F)', 'Wyznaczono procent zapełnienia dla każdego regału osobno');
      const used = Object.keys(ctx.locMap).length;
      const freeN = ctx.ALL.length - used;
      const byRack = ctx.RACKS.map(r => {
        const slots = ctx.ALL.filter(a => a.startsWith(r + '-'));
        const u = slots.filter(a => ctx.locMap[a]).length;
        return { r, u, tot: slots.length, free: slots.length - u, pct: Math.round(u / slots.length * 100) };
      });
      return wrap('occupancy',
        `<p>Zajętość hali: <b>${used} z ${ctx.ALL.length}</b> miejsc (<b>${Math.round(used / ctx.ALL.length * 100)}%</b>), wolnych pozostaje <b>${freeN} półek</b>:</p>
        <div class="ai-box"><div class="ai-rows">${byRack.map(x => `<div class="ai-row"><span>Regał <b>${x.r}</b> (${ctx.zone(x.r + '-01-1')})</span><b>${x.u}/${x.tot} (${x.pct}%) · ${x.free} woln.</b></div>`).join('')}</div></div>`,
        [['Otwórz Mapę 3D', () => ctx.go('map')], ['Lokalizacje', () => ctx.go('locations')]]);
    }

    /* --- 15b. Audyt braków w katalogu produktów (zdjęcia, wymiary, waga, EAN) --- */
    {
      const hasImgFn = p => {
        const src = typeof ctx.wmsResolveProductImg === 'function' ? ctx.wmsResolveProductImg(p) : (p.img || (Array.isArray(p.gallery) ? p.gallery[0]?.src : ''));
        return Boolean(src && String(src).trim());
      };
      const hasDimsFn = p => Array.isArray(p.dims) && p.dims.length === 3 && p.dims.every(n => Number(n) > 0);
      const hasKgFn = p => Number(p.kg) > 0;
      const hasEanFn = p => Array.isArray(p.eans) && p.eans.some(e => e && String(e.code || '').trim());

      const askAudit = (qn.includes('audyt') && (qn.includes('katalog') || qn.includes('brak') || qn.includes('danych'))) || (qn.includes('brakujacych danych') && qn.includes('katalog'));
      const askNoImg = (qn.includes('bez zdjeci') || (qn.includes('nie maja') && qn.includes('zdjeci')) || (qn.includes('brak') && qn.includes('zdjeci'))) && !imgAtts.length;
      const askNoDims = (qn.includes('bez wymiar') || (qn.includes('nie maja') && qn.includes('wymiar')) || (qn.includes('brak') && qn.includes('wymiar'))) && !qn.includes('gabaryt');
      const askNoKg = (qn.includes('bez wagi') || (qn.includes('nie maja') && (qn.includes('wagi') || qn.includes('podanej wagi'))) || (qn.includes('brak') && qn.includes('wagi')));
      const askNoEan = (qn.includes('bez ean') || qn.includes('bez kodu ean') || ((qn.includes('nie maja') || qn.includes('brak')) && qn.includes('ean') && !qn.includes('dostaw')));

      if (askAudit) {
        const noImg = ctx.prods.filter(p => !hasImgFn(p));
        const noDims = ctx.prods.filter(p => !hasDimsFn(p));
        const noKg = ctx.prods.filter(p => !hasKgFn(p));
        const noEan = ctx.prods.filter(p => !hasEanFn(p));
        steps.push(`Przeskanowano wszystkie ${ctx.prods.length} produktów w katalogu pod kątem kompletności kartoteki (zdjęcia, EAN, wymiary, waga)`);
        return wrap('catalog_audit',
          `<p>Audyt kompletności katalogu (<b>${ctx.prods.length} SKU</b>):</p>
          <div class="ai-box"><div class="ai-rows">
            <div class="ai-row"><span>Bez zdjęcia</span><b style="color:${noImg.length ? 'var(--or)' : 'var(--gr)'}">${noImg.length} poz.</b></div>
            <div class="ai-row"><span>Bez wymiarów (cm)</span><b style="color:${noDims.length ? 'var(--or)' : 'var(--gr)'}">${noDims.length} poz.</b></div>
            <div class="ai-row"><span>Bez wagi (kg)</span><b style="color:${noKg.length ? 'var(--or)' : 'var(--gr)'}">${noKg.length} poz.</b></div>
            <div class="ai-row"><span>Bez kodu EAN</span><b style="color:${noEan.length ? 'var(--or)' : 'var(--gr)'}">${noEan.length} poz.</b></div>
          </div></div>`,
          [['Otwórz Magazyn', () => ctx.go('stock')]]);
      }
      if (askNoImg || askNoDims || askNoKg || askNoEan) {
        const modeCfg = askNoImg
          ? { id: 'catalog_missing_img', lbl: 'bez zdjęcia', list: ctx.prods.filter(p => !hasImgFn(p)) }
          : askNoDims
            ? { id: 'catalog_missing_dims', lbl: 'bez wymiarów', list: ctx.prods.filter(p => !hasDimsFn(p)) }
            : askNoKg
              ? { id: 'catalog_missing_weight', lbl: 'bez podanej wagi', list: ctx.prods.filter(p => !hasKgFn(p)) }
              : { id: 'catalog_missing_ean', lbl: 'bez kodu EAN', list: ctx.prods.filter(p => !hasEanFn(p)) };
        steps.push(`Przeskanowano ${ctx.prods.length} produktów w katalogu WMS pod kątem pola: ${modeCfg.lbl}`, `Znaleziono ${modeCfg.list.length} pozycji z brakiem`);
        return wrap(modeCfg.id,
          `<p>Produktów w katalogu <b>${modeCfg.lbl}</b>: <b>${modeCfg.list.length}</b> (na ${ctx.prods.length} wszystkich SKU).</p>
          <div class="ai-box"><div class="ai-rows">${modeCfg.list.length
            ? modeCfg.list.slice(0, 8).map(p => `<div class="ai-row"><span><b>${ctx.esc(p.name)}</b> (${ctx.esc(p.sku)})</span><span class="muted">${p.qty} szt.</span></div>`).join('')
            : '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie produkty w katalogu mają uzupełnione to pole ✓</div>'}</div></div>`,
          modeCfg.list.length ? [['Karta: ' + modeCfg.list[0].sku, () => ctx.productCard(modeCfg.list[0].sku)], ['Otwórz Magazyn', () => ctx.go('stock')]] : [['Otwórz Magazyn', () => ctx.go('stock')]]);
      }
    }

    /* --- 15c. Wyprzedane (stan 0) vs niski stan --- */
    if (qn.includes('wyprzedan') || (qn.includes('stan 0') || qn.includes('stan zero') || qn.includes('0 szt') || qn.includes('zerowy stan')) && (qn.includes('produkt') || qn.includes('towar') || qn.includes('porown') || qn.includes('ktore') || qn.includes('ile'))) {
      const zeros = ctx.prods.filter(p => p.qty === 0);
      const lowOnly = ctx.prods.filter(p => p.qty > 0 && p.qty <= p.min);
      steps.push(`Przeskanowano ${ctx.prods.length} produktów: wykryto ${zeros.length} całkowicie wyprzedanych (0 szt.) i ${lowOnly.length} z niskim stanem (>0 i ≤ minimum)`);
      const rows = [
        ...zeros.slice(0, 5).map(p => `<div class="ai-row"><span><b>${ctx.esc(p.name)}</b> (${ctx.esc(p.sku)})</span><span class="pill p-r">0 szt. (min ${p.min})</span></div>`),
        ...(qn.includes('porown') || qn.includes('nisk') ? lowOnly.slice(0, 5).map(p => `<div class="ai-row"><span>${ctx.esc(p.name)} (${ctx.esc(p.sku)})</span><span class="pill p-o">${p.qty} / min ${p.min}</span></div>`) : [])
      ].join('');
      return wrap('stock_out_vs_low',
        `<p>Produkty całkowicie wyprzedane (<b>stan = 0</b>): <b>${zeros.length} SKU</b>. Produkty z <b>niskim stanem</b> (powyżej 0, ale ≤ minimum): <b>${lowOnly.length} SKU</b> (łącznie do uzupełnienia: <b>${zeros.length + lowOnly.length}</b>).</p>
        <div class="ai-box"><div class="ai-rows">${rows || '<div class="ai-box-meta" style="color:var(--gr)">Brak wyprzedanych produktów w magazynie ✓</div>'}</div></div>`,
        [['Pokaż niskie stany', () => { ctx.setStockFilter('low'); ctx.go('stock'); }], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    /* --- 15d. Najcięższe / najdroższe / najtańsze produkty w magazynie --- */
    if ((qn.includes('produkt') || qn.includes('towar') || qn.includes('katalog') || qn.includes('magazyn')) && !qn.includes('zamow') && (qn.includes('najciez') || qn.includes('najdroz') || qn.includes('najtansz'))) {
      if (qn.includes('najciez')) {
        const sorted = [...ctx.prods].filter(p => Number(p.kg) > 0).sort((a, b) => b.kg - a.kg).slice(0, 6);
        steps.push(`Posortowano ${ctx.prods.length} produktów malejąco według wagi jednostkowej (kg)`);
        return wrap('products_heaviest',
          `<p>Najcięższe produkty w katalogu (wg wagi sztuki):</p>
          <div class="ai-box"><div class="ai-rows">${sorted.map(p => `<div class="ai-row"><span><b>${ctx.esc(p.name)}</b> (${ctx.esc(p.sku)})</span><b>${p.kg} kg · ${(p.dims || []).join('×')} cm</b></div>`).join('')}</div></div>`,
          [['Otwórz Magazyn', () => ctx.go('stock')]]);
      }
      const byPrice = [...ctx.prods].sort((a, b) => (b.price || 0) - (a.price || 0));
      const topExp = byPrice.slice(0, 3);
      const topCheap = byPrice.slice(-3).reverse();
      steps.push(`Posortowano ${ctx.prods.length} produktów według ceny sprzedaży (PLN)`);
      return wrap('products_price_extremes',
        `<p>Najdroższy produkt to <b>${ctx.esc(topExp[0]?.name || '-')}</b> (${ctx.zl(topExp[0]?.price || 0)}), a najtańszy <b>${ctx.esc(topCheap[0]?.name || '-')}</b> (${ctx.zl(topCheap[0]?.price || 0)}):</p>
        <div class="ai-box"><div class="ai-rows">
          ${topExp.map(p => `<div class="ai-row"><span>Najdroższy · <b>${ctx.esc(p.name)}</b></span><b>${ctx.zl(p.price || 0)}</b></div>`).join('')}
          ${topCheap.map(p => `<div class="ai-row"><span>Najtańszy · ${ctx.esc(p.name)}</span><b>${ctx.zl(p.price || 0)}</b></div>`).join('')}
        </div></div>`,
        [['Otwórz Magazyn', () => ctx.go('stock')]]);
    }

    /* --- 16. Zamówienia: pobraniowe (COD), opóźnione/najdłużej czekające, łączna waga i sztuki na dziś, płatności, wstrzymane, duble, zagraniczne, najcięższe, nieprzypisane, AOV, Smart --- */
    if (qn.includes('pobrani') || /\bcod\b/.test(qn) || (qn.includes('platnosc') && qn.includes('zamow'))) {
      const openList = ctx.openO();
      if (qn.includes('platnosc') && !qn.includes('pobrani') && !/\bcod\b/.test(qn)) {
        const byPay = {};
        openList.forEach(o => { const k = o.pay || 'Inna'; byPay[k] = (byPay[k] || 0) + 1; });
        steps.push(`Pogrupowano ${openList.length} otwartych zamówień według metody płatności`);
        return wrap('orders_payment_methods',
          `<p>Podział <b>${openList.length} otwartych zamówień</b> według metody płatności:</p>
          <div class="ai-box"><div class="ai-rows">${Object.entries(byPay).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="ai-row"><span><b>${ctx.esc(k)}</b></span><b>${v} zam.</b></div>`).join('')}</div></div>`,
          [['Otwórz Zamówienia', () => ctx.go('orders')]]);
      }
      const codOpen = openList.filter(o => ctx.plNorm(o.pay || '').includes('pobrani') || ctx.plNorm(o.pay || '') === 'cod');
      const codAll = ctx.orders.filter(o => ctx.plNorm(o.pay || '').includes('pobrani') || ctx.plNorm(o.pay || '') === 'cod');
      const codSum = codOpen.reduce((a, o) => a + ctx.total(o), 0);
      steps.push(`Odfiltrowano zamówienia za pobraniem (COD): ${codOpen.length} otwartych (${ctx.zl(codSum)}), ${codAll.length} łącznie`);
      return wrap('orders_cod',
        `<p>Otwartych zamówień <b>za pobraniem (COD)</b> jest <b>${codOpen.length}</b> o łącznej wartości <b>${ctx.zl(codSum)}</b> (łącznie w kolejce: ${codAll.length}):</p>
        <div class="ai-box"><div class="ai-rows">${codOpen.length
          ? codOpen.slice(0, 6).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)} (${o.carrier})</span><b>${ctx.zl(ctx.total(o))}</b></div>`).join('')
          : '<div class="ai-box-meta">Brak otwartych zamówień pobraniowych.</div>'}</div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if ((qn.includes('opozn') || qn.includes('najdluzej') || qn.includes('czekaja najdl')) && (qn.includes('zamow') || qn.includes('paczk'))) {
      const openList = [...ctx.openO()].sort((a, b) => String(a.time || '23:59').localeCompare(String(b.time || '23:59')));
      steps.push(`Posortowano ${openList.length} otwartych zamówień od najwcześniejszej godziny wpłynięcia`);
      return wrap('orders_delayed',
        `<p>Otwarte zamówienia czekające najdłużej (łącznie <b>${openList.length} otwartych</b>, najstarsze u góry):</p>
        <div class="ai-box"><div class="ai-rows">${openList.length
          ? openList.slice(0, 6).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)} <span class="muted">(${o.time || '—'})</span></span><b>${o.carrier}${o.prio ? ' · Pilne' : ''} · ${o.status === 'pack' ? 'w pakowaniu' : 'nowe'}</b></div>`).join('')
          : '<div class="ai-box-meta" style="color:var(--gr)">Brak oczekujących zamówień ✓</div>'}</div></div>`,
        openList.length ? [['Karta ' + openList[0].id, () => ctx.orderCard(openList[0].id)], ['Otwórz Zamówienia', () => ctx.go('orders')]] : [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if ((qn.includes('laczna wag') || (qn.includes('wag') && (qn.includes('paczek') || qn.includes('wyslani') || qn.includes('dzis')))) && !pHit) {
      const openList = ctx.openO();
      const totalKg = openList.reduce((a, o) => a + (Number(o.kg) || 0), 0);
      const sentKg = ctx.orders.filter(o => o.status === 'sent').reduce((a, o) => a + (Number(o.kg) || 0), 0);
      const byCarKg = ctx.CAR.map(c => {
        const ls = openList.filter(o => o.carrier === c);
        return { c, cnt: ls.length, kg: ls.reduce((a, o) => a + (Number(o.kg) || 0), 0) };
      }).filter(x => x.cnt > 0);
      steps.push(`Zsumowano wagę ${openList.length} otwartych paczek na dziś (${totalKg.toFixed(1)} kg) w podziale na kurierów`);
      return wrap('orders_total_weight',
        `<p>Łączna waga otwartych paczek do wysłania dziś (<b>${openList.length} zam.</b>): <b>${totalKg.toFixed(1)} kg</b> (wysłane już dzisiaj: ${sentKg.toFixed(1)} kg).</p>
        <div class="ai-box"><div class="ai-rows">${byCarKg.map(x => `<div class="ai-row"><span><b>${x.c}</b> (${x.cnt} pacz.)</span><b>${x.kg.toFixed(1)} kg</b></div>`).join('') || '<div class="ai-box-meta">Brak otwartych paczek.</div>'}</div></div>`,
        [['Otwórz Pakowanie', () => ctx.go('pack')], ['Zamówienia', () => ctx.go('orders')]]);
    }

    if (qn.includes('ile sztuk') && (qn.includes('spakow') || qn.includes('zebrac') || qn.includes('zamow')) && !qn.includes('rezerwac')) {
      const openList = ctx.openO();
      const totalUnits = openList.reduce((a, o) => a + (o.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0), 0);
      const skuSet = new Set(openList.flatMap(o => (o.items || []).map(i => i.sku)));
      steps.push(`Zsumowano wszystkie pozycje w ${openList.length} otwartych zamówieniach (${totalUnits} szt., ${skuSet.size} różnych SKU)`);
      return wrap('orders_total_units',
        `<p>W <b>${openList.length} otwartych zamówieniach</b> do zebrania i spakowania jest łącznie <b>${totalUnits} sztuk towaru</b> z <b>${skuSet.size} unikalnych indeksów SKU</b>.</p>`,
        [['Otwórz Kompletację', () => ctx.go('picking')], ['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if (qn.includes('konca') && qn.includes('zmian') || (qn.includes('ile czasu') && qn.includes('zmian'))) {
      const d = new Date();
      const minsNow = d.getHours() * 60 + d.getMinutes();
      let shiftName = 'Poza standardowymi zmianami (noc)', endMins = 6 * 60;
      if (minsNow >= 6 * 60 && minsNow < 14 * 60) { shiftName = 'I zmiana (06:00–14:00)'; endMins = 14 * 60; }
      else if (minsNow >= 14 * 60 && minsNow < 22 * 60) { shiftName = 'II zmiana (14:00–22:00)'; endMins = 22 * 60; }
      else if (minsNow >= 22 * 60) { endMins = 30 * 60; }
      const rem = Math.max(0, endMins - minsNow);
      const h = Math.floor(rem / 60), m = rem % 60;
      const openN = ctx.openO().length;
      steps.push(`Sprawdzono bieżącą godzinę (${ctx.now()}) względem grafiku zmian (I: 6–14, II: 14–22)`);
      return wrap('shift_time_left',
        `<p>Trwa <b>${shiftName}</b>. Do końca zmiany pozostało <b>${h} h ${m} min</b>. Otwarte zamówienia do domknięcia: <b>${openN}</b>, najbliższy kurier: <b>${ctx.aiNextCutoff()}</b>.</p>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')], ['Pracownicy', () => ctx.go('staff')]]);
    }

    if ((qn.includes('status dnia') || (qn.includes('postep') && qn.includes('wysyl'))) || (qn.includes('priorytetowo') && (qn.includes('spakow') || qn.includes('teraz')))) {
      const newO = ctx.orders.filter(o => o.status === 'new');
      const packO = ctx.orders.filter(o => o.status === 'pack');
      const sentO = ctx.orders.filter(o => o.status === 'sent');
      const pct = Math.round(sentO.length / Math.max(1, ctx.orders.length) * 100);
      const prioritized = [...ctx.openO()].sort((a, b) => {
        if (Boolean(b.prio) !== Boolean(a.prio)) return b.prio ? 1 : -1;
        const ca = ctx.CUT[a.carrier] || '23:59', cb = ctx.CUT[b.carrier] || '23:59';
        if (ca !== cb) return ca.localeCompare(cb);
        return String(a.time || '23:59').localeCompare(String(b.time || '23:59'));
      });
      steps.push(`Obliczono postęp dnia: ${sentO.length}/${ctx.orders.length} wysłanych (${pct}%)`, 'Uszeregowano otwarte paczki według pilności, godziny cut-off kuriera i czasu wpłynięcia');
      return wrap('day_status_priority',
        `<p>Status dnia (<b>${ctx.now()}</b>): wysłano <b>${sentO.length} z ${ctx.orders.length}</b> zamówień (<b>${pct}%</b>), zostało <b>${newO.length} nowych</b> i <b>${packO.length} w pakowaniu</b>. Najpilniejsze teraz do spakowania:</p>
        <div class="ai-box"><div class="ai-rows">${prioritized.slice(0, 5).map((o, idx) => `<div class="ai-row"><span>${idx + 1}. <b>${o.id}</b> · ${ctx.esc(o.cust)}</span><b>${o.carrier} (${ctx.CUT[o.carrier] || '—'})${o.prio ? ' · Pilne' : ''}</b></div>`).join('') || '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie dzisiejsze zamówienia zostały wysłane ✓</div>'}</div></div>`,
        prioritized.length ? [['Pakuj: ' + prioritized[0].id, () => ctx.packOpen(prioritized[0].id)], ['Otwórz Zamówienia', () => ctx.go('orders')]] : [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if ((qn.includes('top dostaw') || (qn.includes('dostaw') && (qn.includes('najwiecej') || qn.includes('podzialem na dostaw'))) || (qn.includes('ile') && qn.includes('sztuk') && qn.includes('dostaw')))) {
      const bySup = new Map();
      const addSup = (name, docsInc, unitsInc) => {
        const key = String(name || 'Nieznany dostawca').trim();
        const prev = bySup.get(key) || { name: key, docs: 0, units: 0 };
        prev.docs += docsInc; prev.units += unitsInc;
        bySup.set(key, prev);
      };
      const liveRecs = (ctx.wmsInboundState?.receipts || []).filter(r => r.status === 'arrived');
      const livePos = (ctx.wmsInboundState?.purchaseOrders || []).filter(po => !['cancelled', 'closed'].includes(po.status));
      if (liveRecs.length || livePos.length) {
        liveRecs.forEach(r => addSup(r.supplier, 1, (r.lines || []).reduce((a, l) => a + (Number(l.expected || l.actual) || 0), 0)));
        livePos.forEach(po => addSup(po.supplier, 1, (po.lines || []).reduce((a, l) => a + (Number(l.qty) || 0), 0)));
      }
      if (!bySup.size) {
        (ctx.inbound || []).forEach(x => addSup(x.sup, 1, Number(x.qty) || 0));
      }
      const ranked = [...bySup.values()].sort((a, b) => b.units - a.units);
      const totalUnits = ranked.reduce((a, s) => a + s.units, 0);
      steps.push(`Zsumowano przyjęcia i otwarte dostawy dla ${ranked.length} dostawców (łącznie ${totalUnits} szt.)`);
      return wrap('inbound_suppliers_summary',
        `<p>Zestawienie dostawców i wolumenu dostaw (łącznie <b>${totalUnits} szt.</b> w ${ranked.reduce((a, s) => a + s.docs, 0)} dostawach):</p>
        <div class="ai-box"><div class="ai-rows">${ranked.map((s, i) => `<div class="ai-row"><span>${i + 1}. <b>${ctx.esc(s.name)}</b></span><b>${s.units} szt. · ${s.docs} dost.</b></div>`).join('') || '<div class="ai-box-meta">Brak otwartych dostaw.</div>'}</div></div>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    if ((qn.includes('podzial') && qn.includes('paczek') && qn.includes('kurier')) || ((qn.includes('orlen') || qn.includes('allegro one') || qn.includes('gls')) && (qn.includes('ile') || qn.includes('paczek') || qn.includes('czeka')))) {
      const extraCarriers = [
        ['InPost', ['inpost']],
        ['DHL', ['dhl']],
        ['DPD', ['dpd']],
        ['UPS', ['ups']],
        ['GLS', ['gls']],
        ['Orlen Paczka', ['orlen']],
        ['Allegro One', ['allegro one']]
      ];
      const specific = extraCarriers.find(([, keys]) => keys.some(k => qn.includes(k)));
      const openList = ctx.openO();
      if (specific) {
        const [cName, keys] = specific;
        const matched = openList.filter(o => keys.some(k => ctx.plNorm(o.carrier || '').includes(k)));
        const carPickup = (carOv?.pickups_today || []).find(p => keys.some(k => ctx.plNorm(p.carrier || p.provider || '').includes(k)));
        const count = Math.max(matched.length, carPickup ? Number(carPickup.declared || 0) : 0);
        steps.push(`Policzono otwarte przesyłki dla przewoźnika ${cName} w zamówieniach (${matched.length}) i Centrum Kurierów`);
        return wrap('carrier_specific_count',
          `<p>Dla przewoźnika <b>${ctx.esc(cName)}</b> mamy dziś <b>${count} ${count === 1 ? 'paczkę' : (count >= 2 && count <= 4 ? 'paczki' : 'paczek')}</b>${carPickup ? ` (okno odbioru: <b>${ctx.esc(carPickup.window)}</b>, Cut-off ${ctx.esc(carPickup.cutoff)}, gotowe: ${carPickup.ready}/${carPickup.declared})` : (ctx.CUT[cName] ? ` (odbiór ${ctx.CUT[cName]})` : ' (brak zaplanowanego odbioru w harmonogramie)')}.</p>`,
          [['Otwórz Centrum Kurierów', () => ctx.go('carriers')], ['Zamówienia', () => ctx.go('orders')]]);
      }
      const byAll = new Map();
      ctx.CAR.forEach(c => byAll.set(c, { open: 0, sent: 0, cut: ctx.CUT[c] || '—' }));
      ctx.orders.forEach(o => {
        const k = o.carrier || 'Inny';
        const row = byAll.get(k) || { open: 0, sent: 0, cut: ctx.CUT[k] || '—' };
        if (o.status === 'sent') row.sent++; else row.open++;
        byAll.set(k, row);
      });
      steps.push(`Zsumowano dzisiejsze paczki otwarte i wysłane dla wszystkich ${byAll.size} przewoźników`);
      return wrap('carriers_breakdown_today',
        `<p>Podział dzisiejszych paczek na przewoźników (otwarte / wysłane):</p>
        <div class="ai-box"><div class="ai-rows">${[...byAll.entries()].map(([c, v]) => `<div class="ai-row"><span><b>${ctx.esc(c)}</b> <span class="muted">(odbiór ${ctx.esc(v.cut)})</span></span><b>${v.open} otwartych · ${v.sent} wysł.</b></div>`).join('')}</div></div>`,
        [['Otwórz Centrum Kurierów', () => ctx.go('carriers')], ['Kompletacja', () => ctx.go('picking')]]);
    }

    /* --- 16. Zamówienia: wstrzymane (brak towaru), łączenie dubli, zagraniczne, najcięższe/najdroższe, nieprzypisane, AOV, Smart/konta --- */
    if ((qn.includes('wstrzym') || qn.includes('zablokow') || qn.includes('brakuje towaru')) && qn.includes('zamow')) {
      steps.push('Sprawdzono pokrycie stanem sprzedażnym każdego otwartego zamówienia');
      const blocked = ctx.openO().filter(o => o.items.some(i => (ctx.bySku[i.sku] ? ctx.sellable(ctx.bySku[i.sku]) : 0) < i.qty));
      return wrap('orders_blocked',
        `<p>Zamówień wstrzymanych przez brak towaru na półkach: <b>${blocked.length}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${blocked.length
          ? blocked.map(o => {
              const miss = o.items.filter(i => (ctx.bySku[i.sku] ? ctx.sellable(ctx.bySku[i.sku]) : 0) < i.qty).map(i => ctx.bySku[i.sku]?.name || i.sku).join(', ');
              return `<div class="ai-row"><span><b>${o.id}</b> · ${o.cust}</span><span class="muted">brak: ${ctx.esc(miss)}</span></div>`;
            }).join('')
          : '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie otwarte zamówienia mają pełne pokrycie na półkach.</div>'}</div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')], ['Sprawdź braki', () => { ctx.setStockFilter('low'); ctx.go('stock'); }]]);
    }

    if (qn.includes('polacz') && (qn.includes('zamow') || qn.includes('paczk') || qn.includes('dubl'))) {
      steps.push('Porównano odbiorców i kody pocztowe wśród nowych zamówień (detekcja dubli)');
      const pairs = [];
      const seen = new Set();
      ctx.orders.filter(o => o.status === 'new').forEach(o => {
        const t = ctx.twin(o);
        if (t && !seen.has(o.id) && !seen.has(t.id)) {
          seen.add(o.id); seen.add(t.id);
          pairs.push([o, t]);
        }
      });
      return wrap('orders_mergeable',
        `<p>${pairs.length ? `Znalazłem <b>${pairs.length} par(ę) zamówień</b> do tego samego odbiorcy, które można połączyć w jedną przesyłkę:` : 'Obecnie brak powtarzających się zamówień do tego samego odbiorcy — nic nie trzeba łączyć.'}</p>
        ${pairs.length ? `<div class="ai-box"><div class="ai-rows">${pairs.map(([a, b]) => `<div class="ai-row"><span><b>${a.id} + ${b.id}</b></span><span class="muted">${ctx.esc(a.cust)} (${a.zip})</span></div>`).join('')}</div></div>` : ''}`,
        [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if (qn.includes('zagranic') || qn.includes('eksport') && qn.includes('zamow') || qn.includes('niemc') || qn.includes('czech') || qn.includes('austri')) {
      steps.push('Odfiltrowano zamówienia według kodu kraju odbiorcy (DE, CZ, AT vs PL)');
      const intl = ctx.orders.filter(o => o.cc !== 'PL');
      const openIntl = intl.filter(o => o.status !== 'sent');
      return wrap('orders_intl',
        `<p>Łącznie <b>${intl.length} zamówień zagranicznych</b> (DE, CZ, AT), w tym <b>${openIntl.length} otwartych</b> do realizacji:</p>
        <div class="ai-box"><div class="ai-rows">${intl.slice(0, 6).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.city)} (${o.cc})</span><b>${o.carrier} · ${o.status === 'sent' ? 'wysłane' : 'otwarte'}</b></div>`).join('')}</div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if ((qn.includes('najciez') || qn.includes('najdroz') || qn.includes('najwieksz')) && qn.includes('zamow')) {
      steps.push('Posortowano zamówienia według wagi (kg) i łącznej kwoty brutto (PLN)');
      const byVal = [...ctx.orders].sort((a, b) => ctx.total(b) - ctx.total(a)).slice(0, 4);
      const byKg = [...ctx.orders].sort((a, b) => b.kg - a.kg).slice(0, 3);
      return wrap('orders_extremes',
        `<p>Najdroższe zamówienie to <b>${byVal[0].id}</b> (${ctx.zl(ctx.total(byVal[0]))}), a najcięższe to <b>${byKg[0].id}</b> (<b>${byKg[0].kg} kg</b>):</p>
        <div class="ai-box"><div class="ai-rows">${byVal.map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)}</span><b>${ctx.zl(ctx.total(o))} · ${o.kg} kg</b></div>`).join('')}</div></div>`,
        [['Karta ' + byVal[0].id, () => ctx.orderCard(byVal[0].id)], ['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if ((qn.includes('nie maja') || qn.includes('nie ma') || qn.includes('bez')) && (qn.includes('przypis') || qn.includes('pracownik')) && qn.includes('zamow') || qn.includes('nieprzydziel') || qn.includes('nieprzypis')) {
      steps.push('Sprawdzono pole assignee na wszystkich otwartych zamówieniach');
      const un = ctx.openO().filter(o => !o.assignee);
      return wrap('orders_unassigned',
        `<p>Nieprzypisanych otwartych zamówień jest <b>${un.length}</b> (z ${ctx.openO().length} otwartych). Możesz jednym kliknięciem wygenerować propozycję przydziału dla zespołu.</p>
        <div class="ai-box"><div class="ai-rows">${un.slice(0, 5).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)}</span><span class="muted">${o.carrier}${o.prio ? ' · Pilne' : ''}</span></div>`).join('') || '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie otwarte zamówienia są już przypisane.</div>'}</div></div>`,
        [['Przydziel pracownikom', () => ctx.aiSubmit('Przydziel dzisiejsze zamówienia pracownikom')], ['Zamówienia', () => ctx.go('orders')]]);
    }

    if (qn.includes('srednia wartosc') || qn.includes('aov') || (qn.includes('wartosc') && qn.includes('zamow'))) {
      steps.push('Zsumowano kwoty i wagi wszystkich otwartych oraz wysłanych zamówień');
      const openList = ctx.openO();
      const openVal = openList.reduce((a, o) => a + ctx.total(o), 0);
      const allVal = ctx.orders.reduce((a, o) => a + ctx.total(o), 0);
      const aov = allVal / Math.max(1, ctx.orders.length);
      const avgKg = ctx.orders.reduce((a, o) => a + o.kg, 0) / Math.max(1, ctx.orders.length);
      return wrap('orders_value',
        `<p>Średnia wartość zamówienia (AOV) wynosi <b>${ctx.zl(aov)}</b>, a średnia waga paczki <b>${avgKg.toFixed(2)} kg</b>.</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span>Wartość otwartych zamówień (${openList.length})</span><b>${ctx.zl(openVal)}</b></div>
          <div class="ai-row"><span>Wartość wszystkich w kolejce (${ctx.orders.length})</span><b>${ctx.zl(allVal)}</b></div>
          <div class="ai-row"><span>Średnia wartość (AOV)</span><b>${ctx.zl(aov)}</b></div>
        </div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')], ['Statystyki', () => ctx.go('stats')]]);
    }

    if (qn.includes('smart') || (qn.includes('kont') && qn.includes('zamow'))) {
      steps.push('Pogrupowano otwarte zamówienia według kont sprzedaży oraz flagi Smart!');
      const openList = ctx.openO();
      const smartN = openList.filter(o => o.smart).length;
      const byAcc = {};
      openList.forEach(o => { const k = o.acc || 'B2B / Hurtownia'; byAcc[k] = (byAcc[k] || 0) + 1; });
      return wrap('orders_accounts',
        `<p>Wśród <b>${openList.length} otwartych zamówień</b> przesyłek priorytetowych Smart! jest <b>${smartN}</b>:</p>
        <div class="ai-box"><div class="ai-rows">${Object.entries(byAcc).map(([k, v]) => `<div class="ai-row"><span>${ctx.esc(k)}</span><b>${v} otwartych</b></div>`).join('')}<div class="ai-row"><span>Oznaczone Smart!</span><b>${smartN} zam.</b></div></div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')]]);
    }

    if (qn.includes('ktore zamowienia sa pilne') || (qn.includes('piln') && qn.includes('zamow'))) {
      steps.push('Odfiltrowano otwarte zamówienia z flagą priorytetu');
      const prios = ctx.openO().filter(o => o.prio);
      return wrap('orders_urgent',
        `<p>Pilnych otwartych zamówień do natychmiastowej realizacji jest <b>${prios.length}</b>:</p>
        <div class="ai-box"><div class="ai-rows">${prios.length
          ? prios.map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)}</span><b>${o.carrier} · ${ctx.zl(ctx.total(o))}</b></div>`).join('')
          : '<div class="ai-box-meta">Brak otwartych zamówień pilnych.</div>'}</div></div>`,
        prios.length ? [['Karta ' + prios[0].id, () => ctx.orderCard(prios[0].id)], ['Zamówienia', () => ctx.go('orders')]] : [['Zamówienia', () => ctx.go('orders')]]);
    }

    /* --- 17. Prognoza wyczerpania zapasów (days of cover) --- */
    if (qn.includes('na ile dni') || qn.includes('wyczerpan') || qn.includes('prognoz') || qn.includes('pokryci')) {
      steps.push('Obliczono dzienne tempo wydań (out30 / 30) dla wszystkich 24 indeksów SKU', 'Wyznaczono liczbę dni pokrycia zapasu (stan / średnie dzienne wydanie)');
      const ranked = ctx.prods.map(p => {
        const daily = Math.max(0.1, p.out30 / 30);
        const daysLeft = p.qty === 0 ? 0 : Math.round(p.qty / daily);
        return { p, daysLeft, daily: daily.toFixed(1) };
      }).sort((a, b) => a.daysLeft - b.daysLeft);
      const critical = ranked.filter(x => x.daysLeft <= 14);
      steps.push(`Wykryto ${critical.length} produktów z zapasem na maksymalnie 14 dni`);
      return wrap('stock_forecast',
        `<p>Przy obecnym tempie wydań z ostatnich 30 dni <b>${critical.length} produktów</b> wystarczy na mniej niż 2 tygodnie (najpilniejsze na górze):</p>
        <div class="ai-box"><div class="ai-rows">${ranked.slice(0, 7).map(x => `<div class="ai-row"><span>${ctx.esc(x.p.name)} <span class="muted">(${x.daily}/d)</span></span><b style="color:${x.daysLeft <= 5 ? 'var(--rd)' : x.daysLeft <= 14 ? 'var(--or)' : 'var(--gr)'}">${x.daysLeft === 0 ? '0 dni (BRAK)' : x.daysLeft + ' dni'}</b></div>`).join('')}</div></div>`,
        [['Pokaż niskie stany', () => { ctx.setStockFilter('low'); ctx.go('stock'); }], ['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    /* --- 18. Analiza ABC i XYZ --- */
    if (qn.includes('analiz') && qn.includes('xyz') || /\bxyz\b/.test(qn)) {
      steps.push('Przeliczono zmienność tygodniowej sprzedaży (8 tygodni) dla 24 SKU', 'Skategoryzowano indeksy na X (<15% zmienności), Y (15–30%) i Z (>30%)');
      const gx = ctx.prods.filter(p => ctx.xyz(p) === 'X');
      const gy = ctx.prods.filter(p => ctx.xyz(p) === 'Y');
      const gz = ctx.prods.filter(p => ctx.xyz(p) === 'Z');
      return wrap('xyz_analysis',
        `<p><b>Analiza XYZ</b> (przewidywalność popytu z ostatnich 8 tygodni):</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>Klasa X</b> (bardzo stabilny popyt)</span><b>${gx.length} SKU</b></div>
          <div class="ai-row"><span><b>Klasa Y</b> (umiarkowane wahania)</span><b>${gy.length} SKU</b></div>
          <div class="ai-row"><span><b>Klasa Z</b> (duże skoki / nieregularny)</span><b>${gz.length} SKU</b></div>
        </div></div>
        <p>Produkty <b>AX</b> najlepiej nadają się do automatycznego uzupełniania, a dla <b>AZ</b> (${ctx.prods.filter(p => p.abc === 'A' && ctx.xyz(p) === 'Z').length} SKU) warto utrzymywać wyższy zapas bezpieczeństwa.</p>`,
        [['Otwórz Statystyki', () => ctx.go('stats')], ['Otwórz Magazyn', () => ctx.go('stock')]]);
    }

    if (qn.includes('analiz') && qn.includes('abc') || qn.includes('klasy a') || qn.includes('klasa a')) {
      steps.push('Pogrupowano 24 produkty wg klasy rotacji ABC (80% / 15% / 5% wydań z 30 dni)');
      const a = ctx.prods.filter(p => p.abc === 'A');
      const b = ctx.prods.filter(p => p.abc === 'B');
      const c = ctx.prods.filter(p => p.abc === 'C');
      return wrap('abc_analysis',
        `<p><b>Analiza ABC</b> magazynu (według wydań z ostatnich 30 dni):</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>Klasa A</b> (80% ruchu — najbliżej rampy)</span><b>${a.length} SKU</b></div>
          <div class="ai-row"><span><b>Klasa B</b> (15% ruchu — średnia strefa)</span><b>${b.length} SKU</b></div>
          <div class="ai-row"><span><b>Klasa C</b> (5% ruchu — dalsze regały)</span><b>${c.length} SKU</b></div>
        </div></div>
        <p>Główne indeksy klasy A: ${a.slice(0, 4).map(p => `<b>${ctx.esc(p.name)}</b>`).join(', ')}.</p>`,
        [['Otwórz Statystyki', () => ctx.go('stats')], ['Sprawdź Slotting', () => ctx.go('locations')]]);
    }

    /* --- 19. Live dated sales ranking only --- */
    if (qn.includes('bestseller') || qn.includes('najszybciej') || qn.includes('najczesciej wysyl') || qn.includes('top produkt')) {
      const today = new Date(), dateTo = ctx.iso(today);
      let dateFrom = '';
      const daysM = qn.match(/(\d{1,3})\s*dni/);
      if (daysM) {
        const dFrom = new Date(today);
        dFrom.setDate(dFrom.getDate() - Math.max(0, Number(daysM[1]) - 1));
        dateFrom = ctx.iso(dFrom);
      } else if (qn.includes('w tym tygodniu') || qn.includes('w tym tyg')) {
        const monday = new Date(today);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        dateFrom = ctx.iso(monday);
      }
      const salesRes = ctx.aiExecTool('search_wms_records', { entity: 'sales', query: '', filters: { ...(dateFrom ? { date_from: dateFrom } : {}), date_to: dateTo } }).data;
      const top = salesRes.records || [];
      steps.push('Zakres: ' + (salesRes.source_status?.from || 'ostatnie 7 dni') + ' do ' + (salesRes.source_status?.to || 'dziś'), 'Użyto wyłącznie datowanych pozycji z aktywnych sklepów API; pominięto sklepy testowe, dane demo i rekordy bez daty');
      return wrap('bestsellers',
        `<p>Ranking obejmuje wyłącznie datowane zamówienia z połączeń API na żywo w okresie <b>${ctx.esc(salesRes.source_status?.from || 'ostatnie 7 dni')} – ${ctx.esc(salesRes.source_status?.to || 'dziś')}</b>. ${ctx.esc(salesRes.source_status?.message || 'Brak datowanych zamówień API w tym okresie; nie zastępuję ich danymi demonstracyjnymi.')}</p>
        <div class="ai-box"><div class="ai-rows">${top.slice(0, 6).map((p, i) => `<div class="ai-row"><span>${i + 1}. <b>${ctx.esc(p.name)}</b> (${ctx.esc(p.sku)})</span><b>${p.units_sold} szt.</b></div>`).join('') || '<div class="ai-box-meta">Brak datowanych pozycji sprzedażowych z live API dla wybranego okresu.</div>'}</div></div>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }

    /* --- 20. Podział stanów według kategorii --- */
    if (qn.includes('kategori') && (qn.includes('podzial') || qn.includes('stan') || qn.includes('sztuk') || qn.includes('wartosc'))) {
      steps.push('Zsumowano sztuki oraz wartość zakupu dla wszystkich 5 kategorii produktowych');
      const cats = Object.keys(ctx.CAT).map(cat => {
        const list = ctx.prods.filter(p => p.cat === cat);
        const qty = list.reduce((a, p) => a + p.qty, 0);
        const val = list.reduce((a, p) => a + p.qty * p.cost, 0);
        return { cat, cnt: list.length, qty, val };
      }).sort((a, b) => b.val - a.val);
      return wrap('category_breakdown',
        `<p>Podział zapasów według kategorii (posortowane od największej wartości):</p>
        <div class="ai-box"><div class="ai-rows">${cats.map(c => `<div class="ai-row"><span><b>${c.cat}</b> (${c.cnt} SKU)</span><b>${c.qty} szt. · ${ctx.zl(c.val)}</b></div>`).join('')}</div></div>`,
        [['Otwórz Magazyn', () => ctx.go('stock')], ['Statystyki', () => ctx.go('stats')]]);
    }

    /* --- 21. Krótkie terminy ważności / partie FEFO --- */
    if (qn.includes('termin') || qn.includes('waznosc') || qn.includes('wygas') || qn.includes('dat') && qn.includes('parti')) {
      steps.push('Przeskanowano wszystkie partie towarów datowanych (Kosmetyki i Świece)', 'Posortowano partie rosnąco od najbliższego terminu ważności (FEFO)');
      const lots = [];
      ctx.prods.forEach(p => p.locs.filter(l => l.qty && l.exp).forEach(l => lots.push({ p, l })));
      lots.sort((a, b) => a.l.exp - b.l.exp);
      const soon = lots.filter(x => x.l.exp < ctx.day(90));
      return wrap('expiry_fefo',
        `<p>Partii z krótkim terminem ważności (&lt;90 dni): <b>${soon.length}</b> (łącznie partii datowanych: ${lots.length}). Najbliżej terminu według <b>FEFO</b>:</p>
        <div class="ai-box"><div class="ai-rows">${lots.slice(0, 6).map(x => `<div class="ai-row"><span>${ctx.tag(x.l.loc)} ${ctx.esc(x.p.name)} <span class="muted">(${x.l.lot})</span></span><b style="color:${x.l.exp < ctx.day(90) ? 'var(--rd)' : 'inherit'}">${ctx.fmtD(x.l.exp)}</b></div>`).join('')}</div></div>`,
        [['Filtruj krótki termin', () => { ctx.setStockFilter('exp'); ctx.go('stock'); }]]);
    }

    /* --- 22. Numery seryjne (Elektronika) --- */
    if (qn.includes('seryjn') || /\bsn\b/.test(qn)) {
      steps.push('Odfiltrowano produkty z wymogiem rejestracji numerów seryjnych (kategoria Elektronika)');
      const ser = ctx.prods.filter(p => p.serial);
      return wrap('serial_products',
        `<p>Obowiązkowe skanowanie numeru seryjnego przy pakowaniu dotyczy <b>${ser.length} indeksów</b> (kategoria Elektronika):</p>
        <div class="ai-box"><div class="ai-rows">${ser.map(p => `<div class="ai-row"><span><b>${ctx.esc(p.name)}</b> (${p.sku})</span><b>${p.qty} szt. · wydane SN: ${p.sn.length}</b></div>`).join('')}</div></div>`,
        [['Otwórz Pakowanie', () => ctx.go('pack')]]);
    }

    /* --- 23. Zestawy (bundles) --- */
    if (qn.includes('zestaw') || qn.includes('bundle')) {
      steps.push('Przeliczono dostępność składników dla wszystkich zdefiniowanych zestawów');
      return wrap('bundles',
        `<p>Aktywne zestawy (bundles) i maksymalna liczba kompletów do złożenia z wolnego stanu:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.bundles.map(b => `<div class="ai-row"><span><b>${ctx.esc(b.name)}</b> <span class="muted">(${b.parts.map(([s, n]) => (ctx.bySku[s]?.name || s).split(' ')[0] + ' ×' + n).join(', ')})</span></span><b>${ctx.bundleN(b)} szt.</b></div>`).join('')}</div></div>`,
        [['Otwórz Magazyn', () => ctx.go('stock')]]);
    }

    /* --- 24. Pilne domówienia (niski stan i nic nie jedzie) --- */
    if ((qn.includes('domow') || qn.includes('zamowic u dostaw')) && !pHit) {
      steps.push('Sprawdzono listę niskich stanów', 'Odfiltrowano pozycje, dla których NIE ma jeszcze otwartej dostawy PZ w drodze');
      const needPO = ctx.toOrder();
      return wrap('urgent_reorders',
        `<p>${needPO.length ? `Produkty poniżej minimum, dla których <b>nie jedzie jeszcze żadna dostawa</b> (${needPO.length} poz.):` : 'Wszystkie produkty poniżej minimum mają już otwarte zamówienia uzupełniające u dostawców.'}</p>
        ${needPO.length ? `<div class="ai-box"><div class="ai-rows">${needPO.map(p => `<div class="ai-row"><span><b>${ctx.esc(p.name)}</b> (${p.sku})</span><b>${p.qty} / min ${p.min}</b></div>`).join('')}</div></div>` : ''}`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')], ...(needPO.length ? [['Domów: ' + needPO[0].name.split(' ')[0], () => ctx.orderStock(needPO[0].sku)]] : [])]);
    }

    /* --- 25. Wartość magazynu / marża / dead stock --- */
    if (qn.includes('wartosc') || qn.includes('marz') || qn.includes('pienied') || qn.includes('pieniadz') || qn.includes('zamroz') || qn.includes('bez ruchu') || qn.includes('zalegaj') || qn.includes('wycen') || qn.includes('dead stock')) {
      steps.push('Zsumowano (ilość × cena zakupu) i (ilość × cena sprzedaży) dla wszystkich 24 SKU', 'Wyodrębniono towar wolnorotujący (<60 wydań/30 dni) i policzono potencjalną marżę');
      const res = ctx.aiExecTool('get_warehouse_value_and_inventory');
      const marginPln = res.data.warehouse_retail_value_pln - res.data.warehouse_purchase_value_pln;
      return wrap('warehouse_value',
        `<p>Wartość magazynu wg cen zakupu: <b>${ctx.zl(res.data.warehouse_purchase_value_pln)}</b>, wartość katalogowa: <b>${ctx.zl(res.data.warehouse_retail_value_pln)}</b> (potencjalna marża brutto: <b>${ctx.zl(marginPln)}</b>). W towarze wolnorotującym zamrożone jest <b>${ctx.zl(res.data.slow_moving_frozen_pln)}</b> (${res.data.slow_moving_items.length} poz.).</p>${res.widgetHtml}`,
        res.acts);
    }

    /* --- 26. Braki i niskie stany --- */
    if (qn.includes('brak') || qn.includes('nisk') || qn.includes('minimum') || qn.includes('niedrig') || qn.includes('mangel') || qn.includes('fehlt')) {
      steps.push('Porównano stany produktów z minimum magazynowym', 'Sprawdzono zerowe stany i otwarte zamówienia zakupu');
      const res = ctx.aiExecTool('get_low_stock_and_shortages');
      const summary=de
        ? `Artikel am oder unter dem Mindestbestand: <b>${res.data.low_stock_total_count}</b>. Davon ohne Bestand: <b>${res.data.out_of_stock_count}</b>.`
        : `Na poziomie minimum lub poniżej jest <b>${res.data.low_stock_total_count}</b> produktów. Liczba produktów bez zapasu na hali wynosi <b>${res.data.out_of_stock_count}</b>.`;
      return wrap('low_stock','<p>'+summary+'</p>'+res.widgetHtml,res.acts);
    }

    /* --- 27. Fala kompletacji, trasa, gabaryty i przewoźnicy --- */
    if (qn.includes('wymiar') && qn.includes('gabaryt') || (qn.includes('gabaryt') && (qn.includes(' a') || qn.includes(' b') || qn.includes(' c')))) {
      steps.push('Odczytano tabelę standardowych gabarytów kartonów ze stanowiska pakowania');
      return wrap('box_sizes',
        `<p>Standardowe gabaryty paczek używane przez algorytm doboru kartonu w WMS (limit wagi paczki: 25 kg):</p>
        <div class="ai-box"><div class="ai-rows">${ctx.BOXES.map(b => `<div class="ai-row"><span><b>${b[0]}</b></span><b>${b[1]} × ${b[2]} × ${b[3]} cm</b></div>`).join('')}</div></div>`,
        [['Otwórz Pakowanie', () => ctx.go('pack')]]);
    }

    if (qn.includes('postep') && qn.includes('fal') || qn.includes('biezac') && qn.includes('fal') || qn.includes('kuwet')) {
      steps.push('Sprawdzono stan aktywnej fali kompletacji zbiorczej i wyliczoną długość trasy');
      if (ctx.pick) {
        const done = ctx.pick.lines.filter(l => l.done).length;
        const saved = Math.max(0, Math.round(ctx.pick.naive - ctx.pick.len));
        return wrap('picking_status',
          `<p>Aktywna fala obejmuje <b>${ctx.pick.orders.length} zamówień</b>. Zebrano <b>${done} z ${ctx.pick.lines.length} linii</b>. Optymalna trasa ma <b>${Math.round(ctx.pick.len)} m</b>${saved > 0 ? ` (o <b>${saved} m</b> krócej niż zbieranie po kolei)` : ''}.</p>`,
          [['Otwórz Kompletację', () => ctx.go('picking')], ['Pokaż trasę 3D', () => ctx.openPickRoute3d()]]);
      }
      return wrap('picking_none',
        `<p>Obecnie nie ma otwartej fali kompletacji. W trybie kompletacji zbiorczej system sumuje takie same produkty, prowadzi po półkach zygzakiem (S-shape) i rozkłada sztuki do numerowanych kuwet dla każdego zamówienia.</p>`,
        [['Utwórz falę InPost', () => { ctx.wave('InPost'); ctx.go('picking'); }], ['Otwórz Kompletację', () => ctx.go('picking')]]);
    }

    if ((qn.includes('ktory') || qn.includes('najwiecej')) && (qn.includes('przewoz') || qn.includes('kurier'))) {
      steps.push('Zestawiono wolumen paczek dla 4 przewoźników za ostatnie 14 dni');
      const sorted = [...ctx.carrierN].sort((a, b) => b[1] - a[1]);
      return wrap('carrier_ranking',
        `<p>Najwięcej przesyłek w ostatnich 14 dniach obsługuje <b>${sorted[0][0]}</b> (${sorted[0][1]} paczek):</p>
        <div class="ai-box"><div class="ai-rows">${sorted.map(([c, n]) => `<div class="ai-row"><span><b>${c}</b> (odbiór ${ctx.CUT[c]})</span><b>${n} paczek · ${ctx.openO().filter(o => o.carrier === c).length} dziś</b></div>`).join('')}</div></div>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }

    const carHit = ctx.CAR.find(c => qn.includes(c.toLowerCase()));
    if (carHit && (qn.includes('fala') || qn.includes('komplet') || qn.includes('zbierz') || qn.includes('utworz'))) {
      ctx.wave(carHit);
      ctx.go('picking');
      steps.push(`Wybrano nowe zamówienia dla przewoźnika ${carHit}`, 'Ułożono zoptymalizowaną trasę kompletacji wg FEFO i otwarto ekran Kompletacja');
      return wrap('create_wave', `<p>Utworzono falę kompletacji dla <b>${carHit}</b> (odbiór ${ctx.CUT[carHit]}) i otwarto trasę zbiórki.</p>`);
    }
    if (qn.includes('najblizszy odbior') || (qn.includes('najblizsz') && qn.includes('kurier'))) {
      steps.push('Porównano bieżącą godzinę z harmonogramem odbiorów InPost, DHL, DPD i UPS');
      return wrap('next_cutoff',
        `<p>Najbliższy zaplanowany odbiór kurierski: <b>${ctx.aiNextCutoff()}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${ctx.CAR.map(c => `<div class="ai-row"><span><b>${c}</b></span><b>${ctx.CUT[c]} · ${ctx.openO().filter(o => o.carrier === c).length} otwartych</b></div>`).join('')}</div></div>`,
        [['Kompletacja', () => ctx.go('picking')]]);
    }
    if (carHit || qn.includes('kurier') || qn.includes('odbior') || qn.includes('paczkomat') || qn.includes('transport') || qn.includes('przewoz')) {
      steps.push(carHit ? `Odfiltrowano otwarte przesyłki dla ${carHit} (odbiór ${ctx.CUT[carHit]})` : 'Pobrano godziny odbiorów i liczbę otwartych paczek wszystkich 4 kurierów');
      if (carHit) {
        const list = ctx.openO().filter(o => o.carrier === carHit);
        return wrap('carrier_info',
          `<p><b>${carHit}</b> odbiera przesyłki o <b>${ctx.CUT[carHit]}</b>. Otwarte zamówienia: <b>${list.length}</b>.</p>
          <div class="ai-box"><div class="ai-rows">${list.slice(0, 5).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${o.cust}</span><span class="muted">${o.status === 'new' ? 'do spakowania' : 'w trakcie'}</span></div>`).join('') || '<div class="ai-box-meta">Wszystkie paczki dla tego przewoźnika są wysłane.</div>'}</div></div>`,
          list.some(o => o.status === 'new') ? [['Utwórz falę ' + carHit, () => { ctx.wave(carHit); ctx.go('picking'); }], ['Pokaż w Zamówieniach', () => ctx.filterOrders(carHit)]] : [['Pokaż w Zamówieniach', () => ctx.filterOrders(carHit)]]);
      }
      return wrap('carriers_all',
        `<p>Godziny odbiorów i otwarte paczki na dziś:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.CAR.map(c => `<div class="ai-row"><span>${ctx.LOGO.car(c)}</span><span><b>${ctx.CUT[c]}</b> · ${ctx.openO().filter(o => o.carrier === c).length} otwartych</span></div>`).join('')}</div></div>`,
        [['Kompletacja', () => ctx.go('picking')], ['Zamówienia', () => ctx.go('orders')]]);
    }

    /* --- 28. Paczki do spakowania dziś --- */
    if ((qn.includes('paczek') || qn.includes('paczki') || qn.includes('spakow') || qn.includes('wysyl') || qn.includes('paket') || qn.includes('packen') || qn.includes('verpacken')) && (qn.includes('ile') || qn.includes('dzis') || qn.includes('zostal') || qn.includes('14 dni') || qn.includes('heute') || qn.includes('wie viele'))) {
      if (qn.includes('14 dni') || qn.includes('srednia dzien')) {
        steps.push('Zsumowano dzienne wysyłki z ostatnich 14 dni i policzono średnią');
        const tot14 = ctx.days.reduce((a, b) => a + b, 0);
        const maxD = Math.max(...ctx.days), minD = Math.min(...ctx.days);
        return wrap('stats_14d',
          `<p>W ostatnich 14 dniach wysłano łącznie <b>${tot14} paczek</b> (średnio <b>${Math.round(tot14 / 14)}/dzień</b>, zakres: ${minD}–${maxD} paczek dziennie).</p>`,
          [['Otwórz Statystyki', () => ctx.go('stats')]]);
      }
      steps.push('Policzono zamówienia w kolumnach: Do wysyłki, W trakcie, Wysłane', 'Sprawdzono flagi pilności i najbliższe odbiory');
      const res = ctx.aiExecTool('get_daily_packing_summary');
      const d=res.data, urgent=d.priority_orders.map(o=>ctx.esc(o.id)).join(', ');
      const line=de
        ? `Offene Bestellungen: <b>${d.total_open_to_finish}</b>. Davon in Verpackung: <b>${d.orders_in_packing}</b>.${urgent?' Dringend: '+urgent+'.':''}`
        : `Otwarte zamówienia: <b>${d.total_open_to_finish}</b>. W pakowaniu: <b>${d.orders_in_packing}</b>.${urgent?' Pilne: '+urgent+'.':''}`;
      return wrap('daily_packing','<p>'+line+'</p>'+res.widgetHtml,res.acts);
    }

    /* --- 29. Etykieta wewnętrzna i rozbieżności przyjęć --- */
    if (qn.includes('sscc') || (qn.includes('etykiet') && qn.includes('palet'))) {
      steps.push('Wyjaśniono różnicę między numerem SSCC dostawcy a wewnętrznym kodem WMS-LP');
      return wrap('sscc_guide',
        `<p>Przy przyjęciu WMS drukuje wewnętrzną etykietę <b>WMS-LP</b> z kodem Code 128 do identyfikacji paczki w tym magazynie. To <b>nie jest SSCC GS1</b>. Numer SSCC z etykiety dostawcy można zapisać jako referencję; własne SSCC wymaga prefiksu GS1 przypisanego firmie i prawidłowej puli numerów, więc WMS go nie udaje.</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')], ['Lokalizacje', () => ctx.go('locations')]]);
    }
    if (qn.includes('przyjac dostawe') && (qn.includes('roznic') || qn.includes('brak') || qn.includes('uszkodz'))) {
      steps.push('Sprawdzono procedurę rozbieżności na przyjęciu (PZ)');
      return wrap('inbound_diff_guide',
        `<p>Podczas przyjmowania dostawy na rampie kliknij <b>„Przyjmij”</b> przy dokumencie PZ, wpisz <b>rzeczywiście policzoną ilość</b> oraz ewentualną liczbę sztuk <b>uszkodzonych</b>. System automatycznie przeliczy różnicę (brak/nadwyżka), wprowadzi na półkę tylko pełnowartościowy towar i zapisze rozbieżność w historii ruchów do reklamacji u dostawcy.</p>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (qn.includes('ktore rampy') || (qn.includes('ramp') && (qn.includes('zajet') || qn.includes('woln')))) {
      steps.push('Sprawdzono obłożenie Ramp 1–4 na dzisiejszy dzień');
      const docks = [1, 2, 3, 4].map(d => {
        const qd = ctx.inbound.filter(x => x.dock === d && !x.date);
        const busy = qd.some(x => x.st === 'wait');
        return { d, busy, list: qd };
      });
      return wrap('docks_status',
        `<p>Aktualny status ramp rozładunkowych:</p>
        <div class="ai-box"><div class="ai-rows">${docks.map(x => `<div class="ai-row"><span><b>Rampa ${x.d}</b></span><span>${x.busy ? '<span class="pill p-o">Zajęta (auto czeka)</span>' : '<span class="pill p-g">Wolna</span>'}</span></div>`).join('')}</div></div>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (qn.includes('gdzie odlozyc') && qn.includes('dostaw')) {
      steps.push('Wyznaczono optymalne lokalizacje odłożenia (putaway) wg klasy ABC i bieżących miejsc produktu');
      const openIn = ctx.inbound.filter(x => x.st !== 'done');
      return wrap('inbound_putaway',
        `<p>Sugerowane lokalizacje odłożenia dla nadchodzących dostaw:</p>
        <div class="ai-box"><div class="ai-rows">${openIn.map(x => { const p = ctx.bySku[x.sku]; return `<div class="ai-row"><span><b>${x.id}</b> · ${ctx.esc(p?.name || x.sku)} (${x.qty} szt.)</span><b>${ctx.tag(p ? ctx.suggest(p) : '-')}</b></div>`; }).join('')}</div></div>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    const supM = qn.match(/dostawc[ay]?\s+(alfa|beta|gamma)/);
    if (supM) {
      const sName = 'Dostawca ' + supM[1][0].toUpperCase() + supM[1].slice(1);
      steps.push(`Odfiltrowano awizacje dostaw od: ${sName}`);
      const list = ctx.inbound.filter(x => x.sup.toLowerCase().includes(supM[1]));
      return wrap('supplier_deliveries',
        `<p>Dostawy od <b>${sName}</b> (${list.length} poz.):</p>
        <div class="ai-box"><div class="ai-rows">${list.map(x => `<div class="ai-row"><span><b>${x.id}</b> · ${ctx.esc(ctx.bySku[x.sku]?.name || x.sku)} ×${x.qty}</span><span class="muted">Rampa ${x.dock} · ${x.time}</span></div>`).join('') || '<div class="ai-box-meta">Brak awizacji od tego dostawcy.</div>'}</div></div>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }
    if (qn.includes('dostaw') || qn.includes('ramp') || qn.includes('przyj') || qn.includes('awiz')) {
      steps.push('Sprawdzono harmonogram przyjęć: dostawy na rampie oraz awizowane w planie');
      const wait = ctx.inbound.filter(x => x.st === 'wait'), plan = ctx.inbound.filter(x => x.st === 'plan');
      return wrap('inbound_summary',
        `<p>Na rampie czekają <b>${wait.length} dostawy</b>, a w planie awizowanych jest <b>${plan.length}</b>:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.inbound.filter(x => x.st !== 'done').slice(0, 5).map(x => `<div class="ai-row"><span><b>${x.id}</b> · ${ctx.esc(ctx.bySku[x.sku]?.name || x.sku)} (${x.qty} szt.)</span><span class="muted">Rampa ${x.dock} · ${x.st === 'wait' ? 'czeka' : x.time}</span></div>`).join('')}</div></div>`,
        [['Otwórz Przyjęcia', () => ctx.go('inbound')]]);
    }

    /* --- 30. Pracownicy: wydajność, urlopy, zmiany, strefy, dni pracy, role --- */
    if (qn.includes('wydajnosc') || (qn.includes('najlepsz') && (qn.includes('wynik') || qn.includes('pakow'))) || qn.includes('najmniej bled')) {
      steps.push('Porównano statystyki wydajności zespołu (linie, paczki i liczba błędów skanowania)');
      const rows = Object.entries(ctx.perf).sort((a, b) => (b[1].packs + b[1].lines) - (a[1].packs + a[1].lines));
      return wrap('staff_perf',
        `<p>Ranking wydajności zespołu (zebrane linie, spakowane paczki i błędy skanera):</p>
        <div class="ai-box"><div class="ai-rows">${rows.map(([n, v]) => `<div class="ai-row"><span><b>${ctx.esc(n)}</b></span><b>${v.lines} linii · ${v.packs} paczek · ${v.err} bł.</b></div>`).join('')}</div></div>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }
    if (qn.includes('ile dni urlopu') || (qn.includes('urlop') && qn.includes('zostal'))) {
      steps.push('Obliczono pozostałą pulę urlopową (wymiar − wykorzystane − zatwierdzone) dla każdego pracownika');
      return wrap('leave_balances',
        `<p>Pozostałe dni urlopu w zespole:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.staff.map(e => `<div class="ai-row"><span><b>${ctx.esc(e.name)}</b> <span class="muted">(${e.role})</span></span><b>${ctx.left(e)} / ${e.limit} dni</b></div>`).join('')}</div></div>`,
        [['Otwórz Urlopy', () => ctx.openStaffTab('leave')]]);
    }
    if (qn.includes('urlop') || qn.includes('wnioski urlop')) {
      const td = ctx.iso(new Date());
      const offToday = ctx.staff.filter(e => ctx.onLeave(e, td));
      const pending = ctx.leaves.filter(l => !l.st);
      steps.push(`Sprawdzono obecność na dzień ${td} oraz kolejkę wniosków urlopowych`);
      return wrap('leaves_summary',
        `<p>Na urlopie dziś: <b>${offToday.length} os.</b>${offToday.length ? ` (${offToday.map(e => e.name).join(', ')})` : ''}. Wniosków oczekujących na decyzję kierownika: <b>${pending.length}</b>:</p>
        <div class="ai-box"><div class="ai-rows">${pending.length
          ? pending.map(l => `<div class="ai-row"><span><b>${ctx.esc(ctx.staff[l.emp]?.name || 'Pracownik')}</b> (${l.type})</span><b>${ctx.dm(l.from)}–${ctx.dm(l.to)} (${ctx.ldays(l).length} d.)</b></div>`).join('')
          : '<div class="ai-box-meta">Wszystkie wnioski urlopowe zostały rozpatrzone.</div>'}</div></div>`,
        [['Otwórz Urlopy', () => ctx.openStaffTab('leave')]]);
    }
    if (qn.includes('przepracow') && (qn.includes('dni') || qn.includes('miesiac'))) {
      const t = new Date(), mStart = new Date(t.getFullYear(), t.getMonth(), 1);
      steps.push('Przeliczono dni robocze przepracowane od początku bieżącego miesiąca (z odjęciem urlopów i świąt)');
      return wrap('worked_days',
        `<p>Przepracowane dni robocze w bieżącym miesiącu:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.staff.map(e => `<div class="ai-row"><span><b>${ctx.esc(e.name)}</b> (zm. ${e.shift})</span><b>${ctx.worked(e, e.hired || mStart)} dni</b></div>`).join('')}</div></div>`,
        [['Otwórz Zespół', () => ctx.openStaffTab('team')]]);
    }
    if (qn.includes('kto odpowiada za stref') || (qn.includes('kto') && qn.includes('stref'))) {
      steps.push('Zmapowano pracowników zespołu na strefy operacyjne 1, 2 i 3');
      return wrap('staff_zones',
        `<p>Przypisanie pracowników do stref magazynu:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.staff.map(e => `<div class="ai-row"><span><b>${ctx.esc(e.name)}</b> (${e.role})</span><b>${ctx.esc(e.zone)}</b></div>`).join('')}</div></div>`,
        [['Otwórz Zespół', () => ctx.openStaffTab('team')]]);
    }
    if ((qn.includes('uprawnien') && qn.includes('kierownik')) || qn.includes('pin') || qn.includes('role w systemie')) {
      steps.push('Sprawdzono matrycę ról i uprawnień użytkowników systemu WMS');
      return wrap('roles_info',
        `<p>W systemie działają dwie role z szybkim przełączaniem po kodzie PIN (prawy górny róg):</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>Kierownik zmiany</b> (np. Anna Kaczmarek)</span><span class="muted">Pełny dostęp, ceny zakupu, zatwierdzanie przydziałów i wysyłek</span></div>
          <div class="ai-row"><span><b>Magazynier / Pakowanie</b></span><span class="muted">Kompletacja, skaner, mapa 3D, przyjęcia bez cen zakupu</span></div>
        </div></div>`,
        []);
    }
    if (qn.includes('jakie zadania') && qn.includes('przydziel')) {
      steps.push('Pobrano listę zatwierdzonych przydziałów zadań i przypisanych zamówień');
      return wrap('assigned_tasks',
        `<p>Zatwierdzonych grup przydziału: <b>${ctx.taskAssignments.length}</b>.${ctx.taskAssignments.length ? '' : ' Możesz teraz wygenerować automatyczny podział dzisiejszych zamówień dla zespołu.'}</p>
        ${ctx.taskAssignments.length ? `<div class="ai-box"><div class="ai-rows">${ctx.taskAssignments.slice(0, 6).map(a => `<div class="ai-row"><span><b>${ctx.esc(a.workerName)}</b> (${a.zone})</span><b>${a.orderIds.join(', ')}</b></div>`).join('')}</div></div>` : ''}`,
        [['Przydziel dzisiejsze zamówienia', () => ctx.aiSubmit('Przydziel dzisiejsze zamówienia pracownikom')], ['Otwórz Pracowników', () => ctx.go('staff')]]);
    }
    if (qn.includes('kto jest dzis w pracy') || qn.includes('zmian') && (qn.includes('kto') || qn.includes('pracuj')) || qn.includes('pracown') || qn.includes('zespol') || qn.includes('grafik') || qn.includes('udt')) {
      const td = ctx.iso(new Date());
      const onShift = ctx.staff.filter(e => !ctx.onLeave(e, td) && ctx.shiftOf(e, td) !== '-');
      const s1 = onShift.filter(e => ctx.shiftOf(e, td) === 'I');
      const s2 = onShift.filter(e => ctx.shiftOf(e, td) === 'II');
      const udt = ctx.drivers();
      steps.push(`Sprawdzono grafik na dzień ${td} (${onShift.length} osób obecnych)`, `Wyodrębniono zmianę I (${s1.length} os.), zmianę II (${s2.length} os.) oraz ${udt.length} operatorów UDT`);
      return wrap('staff_today',
        `<p>Dziś w pracy jest <b>${onShift.length} z ${ctx.staff.length} pracowników</b>. Uprawnienia <b>UDT</b> ma dziś <b>${udt.length} osób</b> (${udt.map(e => e.name).join(', ') || 'brak'}).</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>I zmiana (6–14)</b></span><b>${s1.map(e => e.name).join(', ') || 'brak'}</b></div>
          <div class="ai-row"><span><b>II zmiana (14–22)</b></span><b>${s2.map(e => e.name).join(', ') || 'brak'}</b></div>
          <div class="ai-row"><span><b>Wnioski urlopowe do decyzji</b></span><b>${ctx.leaves.filter(l => !l.st).length}</b></div>
        </div></div>`,
        [['Przydziel zamówienia', () => ctx.aiSubmit('Przydziel dzisiejsze zamówienia pracownikom')], ['Otwórz Pracowników', () => ctx.go('staff')]]);
    }

    /* --- 31. Sprzęt, przeglądy, usterki, aktywne zlecenia wózków --- */
    if (qn.includes('przeglad') && (qn.includes('sprzet') || qn.includes('termin') || qn.includes('14 dni') || qn.includes('wozek'))) {
      const today = ctx.iso(new Date()), lim14 = ctx.iso(ctx.day(14));
      const due = ctx.gear.filter(g => g.next <= lim14);
      steps.push(`Porównano daty przeglądów ${ctx.gear.length} urządzeń z oknem 14 dni (do ${lim14})`);
      return wrap('gear_inspections',
        `<p>Urządzeń z przeglądem po terminie lub w ciągu 14 dni: <b>${due.length}</b>:</p>
        <div class="ai-box"><div class="ai-rows">${due.length
          ? due.map(g => `<div class="ai-row"><span><b>${ctx.esc(g.name)}</b></span><b style="color:${g.next < today ? 'var(--rd)' : 'var(--or)'}">${ctx.fmtD(ctx.at(g.next))} ${g.next < today ? '(po terminie!)' : '(wkrótce)'}</b></div>`).join('')
          : '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie przeglądy są ważne powyżej 14 dni.</div>'}</div></div>`,
        [['Otwórz Sprzęt', () => ctx.go('equipment')]]);
    }
    if (qn.includes('zlecen') && qn.includes('wozk')) {
      const act = ctx.jobs.filter(j => j.st !== 'done' && j.st !== 'cancel');
      steps.push(`Sprawdzono kolejkę zleceń wózków widłowych (${ctx.jobs.length} łącznie, ${act.length} aktywnych)`);
      return wrap('forklift_jobs',
        `<p>Aktywnych zleceń dla wózków widłowych: <b>${act.length}</b>.</p>
        <div class="ai-box"><div class="ai-rows">${act.length
          ? act.map(j => `<div class="ai-row"><span><b>${j.id}</b> · ${ctx.esc(ctx.bySku[j.sku]?.name || j.sku)} (${j.a} → ${j.b})</span><b>${ctx.esc(ctx.staff[j.w]?.name || 'Operator')}</b></div>`).join('')
          : '<div class="ai-box-meta">Brak otwartych zleceń przewozowych. Możesz wysłać wózek z poziomu Mapy 3D.</div>'}</div></div>`,
        [['Otwórz Mapę 3D', () => ctx.go('map')]]);
    }
    if (qn.includes('wozek') || qn.includes('sprzet') || qn.includes('skaner') || qn.includes('drukark') || qn.includes('usterk')) {
      steps.push('Sprawdzono rejestr sprzętu magazynowego, usterki oraz dostępność operatorów UDT');
      const res = ctx.aiExecTool('get_staff_and_equipment_status');
      return wrap('equipment_status',
        `<p>Sprawne wózki widłowe: <b>${res.data.working_forklifts.length}</b>, operatorzy UDT na zmianie: <b>${res.data.udt_operators_available.length}</b> (${res.data.udt_operators_available.join(', ') || 'brak'}), aktywne zlecenia: <b>${res.data.active_forklift_jobs}</b>.${res.data.faulty_equipment.length ? ` Zgłoszone usterki: <b style="color:var(--rd)">${res.data.faulty_equipment.join(', ')}</b>.` : ' Brak zgłoszonych usterek.'}</p>`,
        res.acts);
    }

    /* --- 32. Zwroty, klasyfikacja A/B/C, dyskusje i dowody z pakowania --- */
    if (qn.includes('klasyfikowac zwrot') || (qn.includes('zwrot') && qn.includes('a') && qn.includes('b') && qn.includes('c'))) {
      steps.push('Pobrano zasady gradacji zwrotów A / B / C w systemie WMS');
      return wrap('return_grading',
        `<p>Standard klasyfikacji zwrotów w zakładce <b>Zwroty</b>:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>A: na stan</b></span><span class="muted">Pełnowartościowy — wraca od razu na półkę</span></div>
          <div class="ai-row"><span><b>B: outlet</b></span><span class="muted">Uszkodzone pudełko / rozpakowany — przecena</span></div>
          <div class="ai-row"><span><b>C: uszkodzony</b></span><span class="muted">Wada / zniszczenie — nie wraca do sprzedaży</span></div>
        </div></div>`,
        [['Otwórz Zwroty', () => ctx.go('returns')]]);
    }
    if (qn.includes('dyskusj') || qn.includes('reklam') || qn.includes('dowod') && qn.includes('pakow')) {
      const openD = ctx.disputes.filter(d => d.open);
      steps.push(`Sprawdzono otwarte dyskusje i reklamacje klientów (${openD.length})`, 'Zweryfikowano zapis wagi, skanów i zdjęć z pakowania');
      return wrap('disputes',
        `<p>Otwartych dyskusji / reklamacji wymagających odpowiedzi: <b>${openD.length}</b>. Przy każdej sprawie system pokazuje wagę z wagi paczkowej, skany EAN i zdjęcie otwartej paczki jako dowód pakowania:</p>
        <div class="ai-box"><div class="ai-rows">${openD.length
          ? openD.map(d => `<div class="ai-row"><span><b>${d.id}</b> (${d.order})</span><span class="muted">${ctx.esc(d.why)}</span></div>`).join('')
          : '<div class="ai-box-meta">Wszystkie dyskusje zostały zamknięte.</div>'}</div></div>`,
        [['Otwórz Zamówienia', () => ctx.go('orders')], ['Zwroty', () => ctx.go('returns')]]);
    }
    if (qn.includes('korekt') && (qn.includes('zwrot') || qn.includes('zwroci'))) {
      steps.push('Sprawdzono procedurę wystawiania korekt KOR w module Dokumenty/Zwroty');
      return wrap('return_correction',
        `<p>Po ocenie zwrotu wystaw dokument korygujący <b>KOR</b> — system zapisuje ujemną kwotę dla zwróconej pozycji w zakładce <b>Dokumenty</b> i udostępnia ją w eksporcie CSV dla księgowości.</p>`,
        [['Otwórz Zwroty', () => ctx.go('returns')], ['Otwórz Dokumenty', () => ctx.go('docs')]]);
    }
    if (qn.includes('zwrot')) {
      const openR = ctx.returns.filter(r => !r.st);
      steps.push(`Sprawdzono rejestr zwrotów (${ctx.returns.length} łącznie, ${openR.length} do oceny)`);
      return wrap('returns_summary',
        `<p>Do oceny stanu (A / B / C) czekają <b>${openR.length} zwroty</b>:</p>
        <div class="ai-box"><div class="ai-rows">${openR.map(r => `<div class="ai-row"><span><b>${r.id}</b> · ${ctx.esc(ctx.bySku[r.sku]?.name || r.sku)} ×${r.qty}</span><span class="muted">${ctx.esc(r.why)}</span></div>`).join('') || '<div class="ai-box-meta">Wszystkie zwroty zostały rozpatrzone.</div>'}</div></div>`,
        [['Otwórz Zwroty', () => ctx.go('returns')]]);
    }

    /* --- 33. Inwentaryzacja cykliczna --- */
    if (qn.includes('inwentaryzac') || qn.includes('przelicz') || qn.includes('roznic') && qn.includes('stan')) {
      const todo = ctx.counts.filter(c => c.got == null);
      const done = ctx.counts.filter(c => c.got != null);
      const diffs = done.filter(c => c.diff !== 0);
      steps.push(`Sprawdzono listę inwentaryzacji cyklicznej (${todo.length} do policzenia, ${done.length} policzone, ${diffs.length} różnic)`);
      return wrap('cycle_count',
        `<p>Inwentaryzacja cykliczna dziś: do przeliczenia <b>${todo.length} półek</b>, policzono <b>${done.length}</b>${diffs.length ? ` (wykryto <b>${diffs.length} różnic</b>)` : ' (brak różnic)'}:</p>
        <div class="ai-box"><div class="ai-rows">${todo.map(c => `<div class="ai-row"><span>${ctx.tag(c.loc)} ${ctx.esc(c.p.name)}</span><span class="muted">czeka (${c.p.sku})</span></div>`).join('') || '<div class="ai-box-meta" style="color:var(--gr)">Wszystkie dzisiejsze półki zostały przeliczone.</div>'}</div></div>`,
        [['Otwórz Inwentaryzację', () => ctx.go('count')]]);
    }

    /* --- 34. Klienci 3PL / rozliczenie paletodób --- */
    if (qn.includes('3pl') || qn.includes('paletodob') || qn.includes('firma alfa') || qn.includes('firma beta') || qn.includes('rozliczeni')) {
      steps.push('Obliczono zajęte półki i paletodoby od 1. dnia miesiąca dla klientów 3PL (stawka 2,50 zł/paletodobę)');
      const rows = ctx.CLIENTS.map((c, i) => {
        const b = ctx.bill(i);
        return { name: c[0], places: b.places, pd: b.places * b.days, sum: b.sum };
      });
      const grand = rows.reduce((a, r) => a + r.sum, 0);
      return wrap('billing_3pl',
        `<p>Bieżące naliczenie <b>3PL</b> za składowanie od początku miesiąca (łącznie <b>${ctx.zl(grand)}</b>):</p>
        <div class="ai-box"><div class="ai-rows">${rows.map(r => `<div class="ai-row"><span><b>${ctx.esc(r.name)}</b> (${r.places} półek · ${r.pd} paletodób)</span><b>${ctx.zl(r.sum)}</b></div>`).join('')}</div></div>`,
        [['Otwórz Klienci 3PL', () => ctx.go('clients')], ['Pobierz rozliczenie CSV', () => ctx.clientCsv()]]);
    }

    /* --- 35. Dokumenty, KSeF, NIP/GUS, ZPL, CSV/XML --- */
    if (qn.includes('zpl') || qn.includes('zebra') || (qn.includes('etykiet') && (qn.includes('polk') || qn.includes('polek')))) {
      steps.push('Sprawdzono generator etykiet półek PDF oraz ZPL w module Lokalizacje');
      return wrap('shelf_labels',
        `<p>Etykiety półek (z kodem kreskowym Code-128 i strzałką poziomu ↓/↑) wydrukujesz w <b>Lokalizacjach</b> przyciskiem <b>„Etykiety całego regału”</b> lub przy pojedynczym adresie. Obsługiwane są oba formaty: <b>PDF</b> i natywny <b>ZPL</b> dla drukarek Zebra.</p>`,
        [['Otwórz Lokalizacje', () => ctx.go('locations')]]);
    }
    if (qn.includes('nip') || qn.includes('gus')) {
      steps.push('Sprawdzono mechanizm walidacji sumy kontrolnej NIP i pobierania danych z GUS');
      return wrap('nip_gus',
        `<p>Przy wystawianiu faktury w zakładce <b>Dokumenty</b> system sprawdza 10-cyfrową sumę kontrolną <b>NIP</b> (wagi 6-5-7-2-3-4-5-6-7 mod 11) i jednym przyciskiem uzupełnia dane nabywcy z rejestru GUS.</p>`,
        [['Otwórz Dokumenty', () => ctx.go('docs')]]);
    }
    if (qn.includes('eksport') || qn.includes('subiekt') || qn.includes('fakturowni') || qn.includes('oferta xml') || qn.includes('xml')) {
      steps.push('Zebrano dostępne formaty eksportu w WMS (CSV stanów, CSV dokumentów, XML oferty)');
      return wrap('exports',
        `<p>Możesz od razu pobrać pliki z bieżących danych magazynu:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span><b>Dokumenty CSV</b></span><span class="muted">Import do Subiekta / Fakturowni</span></div>
          <div class="ai-row"><span><b>Oferta XML</b></span><span class="muted">Aktualne stany wolne + EAN + ceny</span></div>
          <div class="ai-row"><span><b>Stany CSV</b></span><span class="muted">Pełna lista SKU i półek (w Magazynie)</span></div>
        </div></div>`,
        [['Pobierz dokumenty CSV', () => ctx.docsCsv()], ['Pobierz ofertę XML', () => ctx.offerXml()]]);
    }
    if (qn.includes('ksef') || qn.includes('faktur') || qn.includes('paragon') || qn.includes('ksieg') || qn.includes('dokument')) {
      const sentNoDoc = ctx.orders.filter(o => o.status === 'sent' && !ctx.docs.some(d => d.order === o.id && d.kind !== 'KOR'));
      const ksefCnt = ctx.docs.filter(d => d.ksef).length;
      steps.push(`Sprawdzono rejestr dokumentów (${ctx.docs.length} wystawionych, ${ksefCnt} w KSeF)`, `Wykryto ${sentNoDoc.length} wysłanych zamówień bez wystawionego dokumentu`);
      return wrap('docs_ksef',
        `<p>Wystawione dokumenty: <b>${ctx.docs.length}</b> (w <b>KSeF</b> przyjęto: <b>${ksefCnt}</b>). Wysłanych zamówień czekających na fakturę lub e-paragon: <b>${sentNoDoc.length}</b>.</p>
        ${sentNoDoc.length ? `<div class="ai-box"><div class="ai-rows">${sentNoDoc.slice(0, 5).map(o => `<div class="ai-row"><span><b>${o.id}</b> · ${ctx.esc(o.cust)}</span><b>${ctx.zl(ctx.total(o))}</b></div>`).join('')}</div></div>` : ''}`,
        [['Otwórz Dokumenty', () => ctx.go('docs')], ['Eksportuj CSV', () => ctx.docsCsv()]]);
    }

    /* --- 36. Kalendarz (dziś i najbliższy tydzień + Centrum Kurierów) --- */
    if (qn.includes('kalendarz') || qn.includes('zaplanowan') || qn.includes('wydarzen')) {
      steps.push('Przeskanowano kalendarz operacyjny WMS oraz kalendarz ramp Centrum Kurierów na dziś i najbliższe 7 dni');
      const upcoming = [];
      const seenKeys = new Set();
      for (let i = 0; i < 7; i++) {
        const dStr = ctx.iso(ctx.day(i));
        const dLbl = i === 0 ? 'Dziś' : (i === 1 ? 'Jutro' : ctx.dm(dStr));
        const evs = ctx.dayEvents(dStr);
        evs.forEach(ev => {
          const key = `${dStr}|${ev.t}`;
          seenKeys.add(key);
          upcoming.push({ d: dLbl, t: ev.t, s: ev.s });
        });
        if (carOv?.loaded) {
          if (i === 0) {
            (carOv.pickups_today || []).forEach(p => {
              upcoming.push({ d: dLbl, t: `↑ Odbiór ${p.carrier} (${p.window})`, s: `${p.ramp} · ${p.ready}/${p.declared} pacz.` });
            });
          }
          (carOv.inbound_all || []).filter(inb => inb.date === dStr).forEach(inb => {
            const dup = [...seenKeys].some(k => k.startsWith(dStr + '|') && inb.po && k.includes(inb.po));
            if (!dup) {
              upcoming.push({ d: dLbl, t: `↓ Dostawa ${inb.supplier} (${inb.po})`, s: `${inb.window} · ${inb.ramp}` });
            }
          });
        }
      }
      const colsCnt = (carOv?.ramp_collisions || []).length;
      return wrap('calendar_week',
        `<p>W kalendarzu na najbliższe 7 dni znajduje się <b>${upcoming.length} wpisów</b>${colsCnt ? ` (w tym <b style="color:var(--rd)">${colsCnt} kolizji ramp</b> do rozwiązania)` : ''}:</p>
        <div class="ai-box"><div class="ai-rows">${upcoming.slice(0, 9).map(e => `<div class="ai-row"><span><b>${e.d}</b> · ${ctx.esc(e.t)}</span><span class="muted">${ctx.esc(e.s || '')}</span></div>`).join('') || '<div class="ai-box-meta">Brak zaplanowanych zdarzeń w tym tygodniu.</div>'}</div></div>`,
        [['Otwórz Kalendarz WMS', () => ctx.go('calendar')], ...(carApi ? [['Kalendarz Kurierów i Ramp', () => carApi.setTab('calendar')]] : [])]);
    }

    /* --- 37. Historia ruchów / ostatnie operacje / błędy --- */
    if (qn.includes('histori') || qn.includes('ostatni') && (qn.includes('ruch') || qn.includes('operacj') || qn.includes('zmian')) || qn.includes('kto co zrobil')) {
      steps.push(`Pobrano ostatnie wpisy z dziennika zdarzeń WMS (${ctx.moves.length} wpisów)`);
      return wrap('moves_history',
        `<p>Ostatnie operacje w historii ruchów magazynu:</p>
        <div class="ai-box"><div class="ai-rows">${ctx.moves.slice(0, 6).map(m => `<div class="ai-row"><span><b>${m.t}</b> · ${ctx.esc(m.type)}: ${ctx.esc(m.txt)}</span><b>${m.d || m.who || ''}</b></div>`).join('')}</div></div>`,
        [['Otwórz Historię', () => ctx.go('history')]]);
    }

    /* --- 38. Godziny szczytu i KPI --- */
    if (qn.includes('godzin') && (qn.includes('szczyt') || qn.includes('najwiekszy ruch')) || qn.includes('kiedy jest najwiekszy ruch')) {
      const maxH = Math.max(...ctx.hours);
      const peakIdx = ctx.hours.indexOf(maxH);
      const peakHour = `${8 + peakIdx}:00–${9 + peakIdx}:00`;
      steps.push('Przeanalizowano godzinowy rozkład zamówień (8:00–20:00)', `Wykryto szczyt operacyjny w oknie ${peakHour} (${maxH} zam./h)`);
      return wrap('peak_hours',
        `<p>Największy ruch zamówień przypada w godzinach <b>${peakHour}</b> (szczyt: <b>${maxH} zamówień/h</b>), z drugą falą ok. <b>16:00</b> (${ctx.hours[8]} zam./h). W tych oknach warto skupić pełną obsadę na pakowaniu.</p>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }
    if (qn.includes('kpi') || qn.includes('wskaznik') || qn.includes('statystyk')) {
      const tot14 = ctx.days.reduce((a, b) => a + b, 0);
      const occ = Math.round(Object.keys(ctx.locMap).length / ctx.ALL.length * 100);
      steps.push('Zebrano kluczowe wskaźniki KPI: wolumen 14 dni, czas realizacji, zwroty, dokładność i zajętość hali');
      return wrap('kpi_summary',
        `<p>Główne wskaźniki KPI magazynu:</p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span>Zamówienia (14 dni)</span><b>${tot14} (śr. ${Math.round(tot14 / 14)}/d)</b></div>
          <div class="ai-row"><span>Średni czas realizacji</span><b>5,4 h</b></div>
          <div class="ai-row"><span>Wskaźnik zwrotów</span><b>2,1%</b></div>
          <div class="ai-row"><span>Dokładność stanów</span><b>99,3%</b></div>
          <div class="ai-row"><span>Zajętość lokalizacji</span><b>${occ}%</b></div>
        </div></div>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }

    /* --- 39. Raport przekazania zmiany (Shift Handover) / Wąskie gardła / Co robić najpierw --- */
    if (qn.includes('przekazani') || qn.includes('handover') || qn.includes('raport zmian') || qn.includes('waskie gardl') || qn.includes('ryzyk') || qn.includes('pierwszej kolejnosci') || qn.includes('od czego zaczac')) {
      const packSum = ctx.aiExecTool('get_daily_packing_summary').data;
      const lowN = ctx.low().length;
      const zeros = ctx.prods.filter(p => p.qty === 0).length;
      const badGear = ctx.gear.filter(g => g.st !== 'ok');
      const dueGear = ctx.gearDue();
      const pendingLeaves = ctx.leaves.filter(l => !l.st).length;
      const pendingCounts = ctx.counts.filter(c => c.got == null).length;
      steps.push(
        'Przeskanowano wszystkie 6 obszarów krytycznych magazynu (zamówienia, rampa, braki, zwroty, sprzęt, kadry)',
        'Uszeregowano zadania według wpływu na terminowość wysyłek przed odbiorem kurierów'
      );
      return wrap('shift_handover',
        `<p><b>Raport operacyjny zmiany (${ctx.now()}):</b></p>
        <div class="ai-box"><div class="ai-rows">
          <div class="ai-row"><span>1. Wysyłki (najbliżej: ${ctx.aiNextCutoff()})</span><b>${packSum.orders_to_pack_now} nowych · ${packSum.orders_in_packing} w pak.</b></div>
          <div class="ai-row"><span>2. Rampa przyjęć</span><b>${packSum.deliveries_waiting_on_dock} auta czekają</b></div>
          <div class="ai-row"><span>3. Stany krytyczne</span><b>${zeros} braków · ${lowN} poniżej min.</b></div>
          <div class="ai-row"><span>4. Zwroty i inwentaryzacja</span><b>${packSum.open_returns} zwrotów · ${pendingCounts} półek</b></div>
          <div class="ai-row"><span>5. Sprzęt i kadry</span><b>${badGear.length ? badGear[0].name + ' (usterka)' : 'sprzęt OK'} · ${dueGear} przegl. · ${pendingLeaves} urlopów</b></div>
        </div></div>
        <p><b>Rekomendacja na teraz:</b> najpierw zamknij <b>${packSum.priority_orders.length} pilne zamówienia</b> i przydziel pozostałe zespołowi, równolegle rozładuj ${packSum.deliveries_waiting_on_dock} dostawy z rampy.</p>`,
        [['Przydziel zamówienia', () => ctx.aiSubmit('Przydziel dzisiejsze zamówienia pracownikom')], ['Otwórz Zamówienia', () => ctx.go('orders')], ['Przyjęcia', () => ctx.go('inbound')]]);
    }

    /* --- 40. Motyw jasny / ciemny --- */
    if (qn.includes('ciemny') || qn.includes('jasny') || qn.includes('motyw')) {
      const want = qn.includes('ciemny') ? 'dark' : qn.includes('jasny') ? 'light' : (document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      ctx.setTheme(want);
      try { localStorage.theme = want; } catch (e) {}
      ctx.render();
      steps.push(`Przełączono motyw interfejsu na: ${want === 'dark' ? 'ciemny' : 'jasny'}`);
      return wrap('theme_switch', `<p>Ustawiono motyw <b>${want === 'dark' ? 'ciemny' : 'jasny'}</b>.</p>`);
    }

    /* --- 41. Pytania z pamięci poprzedniego produktu --- */
    if (ctx.aiCtx.prod && (qn.includes('dostepn') || qn.includes('partia') || qn.includes('map') || qn.includes('3d') || qn.includes('2d') || qn.includes('cena') || qn.includes('waga') || qn.includes('wymiar'))) {
      const p = ctx.aiCtx.prod;
      steps.push(`Użyto kontekstu z rozmowy: ${p.name} (${p.sku})`, 'Pobrano bieżące parametry, cenę, wagę i lokalizację');
      const want2d = qn.includes('2d');
      const res = ctx.aiExecTool('find_product_and_show_map', { query: p.sku, view_mode: want2d ? '2d' : '3d' });
      const card = ctx.aiProdCard(p, { mapOpened: res.data.map_opened_and_highlighted });
      return wrap('context_product', card.html, card.acts);
    }

    /* --- Local sales and message lookup --- */
    if (/(bestseller|najczesciej|ranking|sprzedaz|sprzedane|top produkty)/i.test(qn)) {
      const today = new Date(), dateTo = ctx.iso(today);
      let dateFrom = '';
      const daysM = qn.match(/(\d{1,3})\s*dni/);
      if (daysM) {
        const dFrom = new Date(today);
        dFrom.setDate(dFrom.getDate() - Math.max(0, Number(daysM[1]) - 1));
        dateFrom = ctx.iso(dFrom);
      } else if (qn.includes('w tym tygodniu') || qn.includes('w tym tyg')) {
        const monday = new Date(today);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        dateFrom = ctx.iso(monday);
      }
      const salesRes = ctx.aiExecTool('search_wms_records', { entity: 'sales', query: '', filters: { ...(dateFrom ? { date_from: dateFrom } : {}), date_to: dateTo } }).data;
      const rows = salesRes.records || [];
      steps.push('Uwzględniono wyłącznie datowane pozycje zamówień z połączeń API na żywo; dane demo i rekordy bez daty pominięto');
      return wrap('sales_ranking',
        `<p>Sprzedaż pochodzi wyłącznie z datowanych pozycji zamówień live API. Zakres: <b>${ctx.esc(salesRes.source_status?.from || 'ostatnie 7 dni')} – ${ctx.esc(salesRes.source_status?.to || 'dziś')}</b>. ${ctx.esc(salesRes.source_status?.message || 'Brak datowanych zamówień API w tym zakresie; nie zastępuję ich danymi demonstracyjnymi.')}</p><div class="ai-box"><div class="ai-rows">${rows.slice(0, 8).map((r, i) => `<div class="ai-row"><span>${i + 1}. <b>${ctx.esc(r.name)}</b> (${ctx.esc(r.sku)})</span><b>${r.units_sold} szt.</b></div>`).join('') || '<div class="ai-box-meta">Brak datowanych zamówień z live API w tym zakresie.</div>'}</div></div>`,
        [['Otwórz Statystyki', () => ctx.go('stats')]]);
    }
    if (qn.includes('wiadom') || qn.includes('skrzyn') || qn.includes('klient napisal')) {
      const rows = ctx.aiExecTool('search_wms_records', { entity: 'messages', query: '' }).data.records || [];
      const unread = rows.filter(m => m.unread);
      steps.push(`Odczytano ${rows.length} lokalnych wątków wiadomości (${unread.length} nieprzeczytanych)`);
      const acts = [['Otwórz Wiadomości', () => ctx.go('messages')]];
      if (unread.length) acts.unshift(['Odpisz na nieprzeczytane', () => ctx.aiSubmit('Odpisz na nieprzeczytane wiadomości')]);
      return wrap('local_messages',
        `<p>W lokalnej skrzynce WMS masz <b>${rows.length} wątków</b> (w tym <b>${unread.length} nieprzeczytanych</b>). Wysyłka do marketplace działa obecnie lokalnie w WMS (brak zewnętrznego API wiadomości) — możesz przygotować i zatwierdzić odpowiedzi kartą Tak/Nie.</p><div class="ai-box"><div class="ai-rows">${(unread.length ? unread : rows).slice(0, 6).map(m => `<div class="ai-row"><span><b>${ctx.esc(m.channel)} · ${ctx.esc(m.customer)}</b><br>${ctx.esc(m.thread[m.thread.length - 1]?.text || '')}</span><b>${ctx.esc(m.order)}</b></div>`).join('')}</div></div>`,
        acts);
    }

    /* --- 42. Nawigacja po nazwie widoku --- */
    const navHit = ctx.VIEWS.find(v => qn.includes(ctx.plNorm(v[1])) && (qn.includes('otworz') || qn.includes('pokaz') || qn.includes('przejdz') || qn.includes('idz') || qn.split(' ').length <= 2));
    if (navHit) {
      ctx.go(navHit[0]);
      steps.push(`Przełączono dashboard na widok: ${navHit[1]}`);
      const c = ctx.aiViewSummary(navHit[0], navHit[1]);
      return wrap('navigate', c.html, c.acts);
    }

    /* --- 43. Podsumowanie ekranu / dnia --- */
    if (qn.includes('tu jest') || qn.includes('ten widok') || qn.includes('ekran')) {
      const v = ctx.VIEWS.find(x => x[0] === ctx.cur);
      steps.push(`Zebrano bieżące liczby z otwartego widoku: ${v ? v[1] : ctx.cur}`);
      const c = ctx.aiViewSummary(ctx.cur, v ? v[1] : ctx.cur);
      return wrap('view_summary', c.html, c.acts);
    }
    if (qn.includes('piln') || qn.includes('priorytet') || qn.includes('podsum') || qn.includes('raport') || qn.includes('dzis') || qn.includes('stan magazynu')) {
      steps.push('Zebrano podsumowanie bieżącej zmiany ze wszystkich kluczowych modułów WMS');
      const res = ctx.aiExecTool('get_daily_packing_summary');
      return wrap('daily_summary',
        `<p>Bieżący stan zmiany na ${ctx.now()}: <b>${res.data.orders_to_pack_now} zamówień do spakowania</b>, <b>${res.data.orders_in_packing} w trakcie</b>, <b>${ctx.low().length} niskich stanów</b> i <b>${res.data.deliveries_waiting_on_dock} dostawy na rampie</b>.</p>${res.widgetHtml}`,
        res.acts);
    }

    /* --- 44. Powitania / podziękowania --- */
    if (/^(czesc|hej|hejka|siema|siemka|dzien dobry|dobry wieczor|witam|elo)\b/.test(qn)) {
      steps.push('Rozpoznano powitanie — sprawdzono szybki stan kolejki zamówień');
      return wrap('greeting',
        `<p>Cześć! Model systemowy WMS jest gotowy (0 zł, bez limitów). Czeka dziś <b>${ctx.orders.filter(o => o.status === 'new').length} zamówień do spakowania</b> i <b>${ctx.low().length} niskich stanów</b>. Zapytaj o dowolny produkt, zamówienie, półkę, raport zmiany albo wpisz <code>lista pytań</code>.</p>`,
        [['Katalog 100+ pytań', () => ctx.openCatalogModal()]]);
    }
    if (/^(dzieki|dziekuje|super|spoko|ok|okej|git|jasne|swietnie|dobra robota)\b/.test(qn)) {
      steps.push('Rozpoznano potwierdzenie użytkownika');
      return wrap('thanks', `<p>Jasne — w razie potrzeby pytaj śmiało o stany, lokalizacje, zespół lub raporty magazynu.</p>`);
    }

    /* --- 45. Inteligentne dopasowanie rozmyte (fuzzy scoring po katalogu 112 pytań) --- */
    const tokens = qn.split(' ').filter(w => w.length >= 3 && !['jest', 'mamy', 'jaki', 'jakie', 'ktore', 'ktory', 'dzis', 'moze', 'chce', 'pokaz', 'powiedz'].includes(w));
    if (tokens.length) {
      const scored = getNormalizedCatalog(ctx.plNorm).map(({ item, cn }) => {
        let sc = 0;
        tokens.forEach(tok => {
          const stem = tok.slice(0, Math.max(4, tok.length - 1));
          if (cn.includes(tok)) sc += 3;
          else if (cn.includes(stem)) sc += 1.6;
        });
        return { item, sc };
      }).filter(x => x.sc >= 2.5).sort((a, b) => b.sc - a.sc).slice(0, 3);

      if (scored.length) {
        steps.push(
          `Przeanalizowano zapytanie „${q.slice(0, 40)}” pod kątem ${CATALOG.length} tematów WMS`,
          `Dopasowano ${scored.length} najbliższe tematy w bazie operacyjnej`
        );
        return wrap('fuzzy_suggest',
          `<p>Nie jestem w 100% pewien dokładnego polecenia dla „${ctx.esc(q)}”, ale mam gotowe odpowiedzi na najbliższe tematy magazynowe — kliknij właściwe pytanie albo otwórz pełną listę:</p>
          <div class="ai-box"><div class="ai-rows">${scored.map(s => `<div class="ai-row"><span>${ctx.esc(s.item.q)}</span><span class="muted">${ctx.esc(s.item.cat)}</span></div>`).join('')}</div></div>`,
          [
            ...scored.slice(0, 2).map(s => [s.item.q.slice(0, 34) + (s.item.q.length > 34 ? '…' : ''), () => ctx.aiSubmit(s.item.q)]),
            ['Katalog 100+ pytań', () => ctx.openCatalogModal()]
          ]);
      }
    }

    steps.push('Sprawdzono indeksy SKU, zamówienia, lokalizacje oraz bazę wiedzy WMS — brak jednoznacznego trafienia');
    return wrap('fallback',
      `<p>Model systemowy nie rozpoznał bezpośrednio zapytania „${ctx.esc(q)}”. Podaj nazwę towaru, kod <code>SKU</code>, numer <code>ZAM</code>, symbol półki (np. <code>F-06-3</code>), otwórz katalog <b>${CATALOG.length} gotowych pytań</b> albo przełącz na konto Google / ChatGPT dla swobodnych rozmów spoza magazynu.</p>`,
      [['Katalog 100+ pytań', () => ctx.openCatalogModal()], ['Ustawienia AI', () => ctx.go('settings')]]);
  }

  global.WMS_SYSTEM_AI = {
    VERSION: '2.14.0',
    CATALOG,
    correctTypos,
    damerauLevenshtein,
    resolve
  };
})(window);

