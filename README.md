# TransLogix

[![CI](https://github.com/kkamilll/TransFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/TransFlow/actions/workflows/ci.yml)

System TMS dla małej i średniej firmy transportowej: zlecenia, flota, kierowcy, terminy, koszty i faktury w jednym miejscu.

**[Demo](https://kkamilll.github.io/TransFlow/)**: działa w całości w przeglądarce, dane zostają na Twoim urządzeniu.

![Pulpit TransLogix](docs/screenshot.png)

## Funkcje

- **Zlecenia:** automatyczna numeracja, trasa drogowa z kilometrami i stawką za km, ostrzeżenie o zajętym pojeździe lub kierowcy, marża, eksport CSV
- **Mapa:** trasy zleceń, przejechany odcinek, pozycje pojazdów z GPS
- **Flota i kierowcy:** karty pojazdów i naczep, dokumenty, serwis, spalanie, wynik finansowy pojazdu
- **Terminy:** przeglądy, polisy, tachograf, badania i uprawnienia, w liście i kalendarzu
- **Faktury:** VAT do druku i PDF, płatności, należności po terminie
- **Role:** właściciel, dyspozytor oraz kierowca z panelem na telefon (statusy, zdjęcie CMR, zgłaszanie usterek)

## Uruchomienie

Wymaga Node.js 22 lub nowszego.

```bash
npm install
npm run setup    # tworzy .env i pokazuje hasło konta admin
npm run dev      # http://localhost:3000
```

| Komenda | Opis |
| --- | --- |
| `npm run build` i `npm start` | Wersja produkcyjna z serwerem |
| `npm run dev:pages` | Podgląd wersji przeglądarkowej |
| `npm run build:pages` | Wersja przeglądarkowa jako pliki statyczne w `out/` |
| `npm test` | Testy |
| `npm run lint`, `npm run typecheck` | Kontrola kodu i typów |

## Konfiguracja

Dotyczy tylko wersji serwerowej. Pełna lista (e-mail, GPS, mapy, kopie): [`.env.example`](.env.example).

| Zmienna | Opis |
| --- | --- |
| `APP_PASSWORD` | Hasło konta `admin`, min. 10 znaków |
| `SESSION_SECRET` | Klucz sesji, min. 32 znaki |
| `DOMAIN` | Domena, dla której Caddy pobierze certyfikat |
| `DATA_DIR` | Katalog bazy, plików i kopii, domyślnie `data` |

## Hosting

| | GitHub Pages | Serwer |
| --- | --- | --- |
| Dane | w przeglądarce, na jednym urządzeniu | wspólne, w katalogu `data/` |
| Konta i hasła | brak, role tylko do podglądu | tak, z logowaniem dwuetapowym |
| E-maile, GPS, kopie automatyczne | brak | tak |

**GitHub Pages:** w repozytorium ustaw Settings → Pages → Source: **GitHub Actions**. Każdy push na `main` publikuje nową wersję.

**Serwer** (VPS z Dockerem i domeną, porty 80 i 443):

```bash
cp .env.example .env    # uzupełnij DOMAIN, APP_PASSWORD i SESSION_SECRET
docker compose up -d --build
```

Caddy sam pobiera certyfikat HTTPS. Potrzebny jest trwały dysk, więc hosting serverless (np. Vercel) nie wystarczy.

**Przeniesienie danych z przeglądarki na serwer:** Ustawienia → Pobierz kopię, a na serwerze Ustawienia → Wczytaj kopię. Zdjęcia i dokumenty trzeba dodać ponownie.

## Bezpieczeństwo

Dotyczy wersji serwerowej: hasła haszowane scryptem, opcjonalny kod z aplikacji (TOTP), limit prób logowania, sesje unieważniane po zmianie hasła, ochrona CSRF, nagłówki CSP i HSTS, sprawdzanie uprawnień i danych przy każdym żądaniu, kontrola zawartości wgrywanych plików. Wersja na GitHub Pages nie ma logowania, więc nie zostawiaj w niej danych na cudzym komputerze.

## Budowa

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, Leaflet.

```
src/app/          strony i API (pliki *.server.ts tylko w wersji serwerowej)
src/components/   widoki, formularze, mapa
src/lib/core/     reguły biznesowe wspólne dla obu wersji
src/lib/local/    zapis w przeglądarce
src/lib/server/   baza, logowanie, e-maile, kopie
deploy/           konfiguracja Caddy (HTTPS)
tests/            testy reguł, wersji przeglądarkowej i API
```

Plany rozwoju: [TODO.md](TODO.md).

## Autor i licencja

[Kamil](https://github.com/kkamilll). Licencja [MIT](LICENSE).
