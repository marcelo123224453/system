# WMS Dashboard (demo)

System magazynowy w jednym pliku: `dashboard.html`. Bez bibliotek i bez serwera.
Uruchomienie: `START.bat` albo otwórz `dashboard.html` w przeglądarce.

PIN-y demo: kierownik `1111`, magazynier `2222`.
Dane są przykładowe, odświeżenie zeruje zmiany. Allegro, GUS, KSeF i waga to symulacje.

## Jak dodać funkcję
1. `git pull`, potem nowa gałąź: `git switch -c moja-funkcja`
2. Zmiany w `dashboard.html`, test w przeglądarce.
3. `git add -A`, `git commit -m "Co doszło"`, `git push -u origin moja-funkcja`
4. Na GitHubie otwórz Pull Request.

Gdzie co jest: nowy widok to `view.nazwa`, wpis w `VIEWS` i ikona w `ICON`; akcje przycisków w `ACT`.
