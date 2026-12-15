# VelTik: strona internetowa

Strona systemu WMS VelTik. Zwykły HTML, CSS i JavaScript, bez bibliotek, 14 języków.

- `site/`: gotowa strona, ten folder wrzuca się na hosting
- `zrodlo/`: polskie szablony stron
- `teksty.txt`: tłumaczenia (14 linii na tekst: pl, en, de, fr, es, it, cs, uk, ru, nl, pt, sk, ro, hu)
- `buduj.py`: składa `site/*.html` ze źródeł; plików HTML w `site/` nie edytuj ręcznie
- `site/style.css` i `site/app.js`: wygląd i animacje, edytowane bezpośrednio

Budowanie: `py -X utf8 buduj.py`

Podgląd: `py -I serwer.py`, potem http://127.0.0.1:8790 (z `?ruch` animacje grają zawsze)
