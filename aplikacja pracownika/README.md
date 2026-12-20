# Aplikacja pracownika (iOS, dla magazynierów)

Panel (`dashboard.html`) jest dla szefa, apka dla pracowników. Obie działają na tych samych danych: stany, półki, zamówienia, dostawy, grafik, zdjęcia towarów.

## Uruchomienie
1. `START_WMS.bat` startuje serwer i panel (http://127.0.0.1:4173). Panel musi zostać otwarty, bo to on przelicza stan magazynu.
2. Apka na komputerze: http://127.0.0.1:4173/pracownik
3. Apka na telefonie (to samo Wi-Fi): `TELEFON.bat`. Wypisze adres z kodem dostępu. Kod z komputera właściciela: `vRrH7c3gHZoZ` (działa tylko w jego Wi-Fi, adres http://192.168.8.20:4174/pracownik?kod=vRrH7c3gHZoZ). Na własnym komputerze kod powstaje sam w `wms-phone-code.txt`. Przez ten adres telefon widzi tylko apkę, panelu nie.
4. iPhone: Safari > Udostępnij > Dodaj do ekranu początkowego.

Sam plik `index.html` otwarty z dysku działa w trybie pokazowym (dane przykładowe).

## Jak to działa
- `wms-bridge.js` (w panelu) wysyła stan na serwer (`/api/wms/shared`) i wykonuje zdarzenia z apki: pakowanie, przyjęcie, brak na półce, liczenie, zdjęcia.
- Logowanie: wybór pracownika i PIN. Pierwsze wpisanie PIN-u go ustawia.
- Zadania są rezerwowane (15 min), żeby dwie osoby nie robiły tego samego.
- Bez sieci apka trzyma zdarzenia w telefonie i wysyła je po powrocie połączenia.
- Skanowanie: zdjęcie kodu kreskowego (`phone-decoder.js`). Wibracji na iPhonie nie ma, jest dźwięk.
- Zdjęcia towarów idą w obie strony. Szef wysyła wiadomość przyciskiem „📢 Do załogi" w panelu.

## Jeszcze nie działa
- Zdjęcie dodane przy zwrocie lub zgłoszeniu nie trafia do panelu.
- Dane w demo są przykładowe.
