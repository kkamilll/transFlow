# Hosting

## Porównanie

| | GitHub Pages (demo) | Na komputerze (teraz) | Własny serwer (VPS) | Później: kilka serwerów |
| --- | --- | --- | --- | --- |
| Baza | w przeglądarce | SQLite | SQLite | PostgreSQL, np. Neon lub Supabase |
| Gdzie są dane | localStorage, a pliki w IndexedDB, tylko na tym urządzeniu | `data/transflow.db`, zdjęcia i dokumenty w `data/uploads/` | wolumen `transflow-data` albo ścieżka w `DATA_DIR` | w usłudze bazodanowej |
| HTTPS | jest | niepotrzebny | Caddy | jest |
| Zmiany w kodzie | nie | nie | nie | tak: `src/lib/server/db.ts` |
| Konta i hasła | brak, role tylko do podglądu | tak | tak, z logowaniem dwuetapowym | tak, z logowaniem dwuetapowym |
| E-maile, GPS, kopie automatyczne | brak | tak | tak | tak |

SQLite to jeden plik obsługiwany przez samą aplikację, więc nie trzeba instalować ani opłacać serwera bazy. Wystarcza, dopóki aplikacja działa w jednej kopii. Każdy odczyt ładuje wszystkie wpisy, dlatego przy kilku tysiącach zleceń aplikacja zacznie zwalniać (5000 zleceń to ok. 0,5 s na odczyt). Wtedy warto przenieść filtrowanie do zapytań SQL.

## GitHub Pages

W repozytorium ustaw Settings → Pages → Source: **GitHub Actions**. Każdy push na `main` publikuje nową wersję.

## Serwer

VPS lub maszyna wirtualna w chmurze (np. AWS, Azure, Google Cloud, Hetzner, OVH) z Dockerem, domeną i otwartymi portami 80 i 443:

```bash
git clone https://github.com/kkamilll/transFlow.git
cd transFlow
cp .env.example .env    # uzupełnij DOMAIN, APP_PASSWORD i SESSION_SECRET
docker compose up -d --build
```

Caddy sam pobiera certyfikat HTTPS. Potrzebny jest trwały dysk, więc hosting serverless (np. Vercel) nie wystarczy.

Po wdrożeniu włącz logowanie dwuetapowe konta admin. Do użytku firmowego ustaw kafelki mapy od dostawcy z kluczem (np. MapTiler, `NEXT_PUBLIC_MAP_TILES_LIGHT`) i własny serwer tras OSRM (`ROUTING_URL`), bo publiczne są przeznaczone do lekkiego użytku.

## Dane i kopie zapasowe

Dane w Dockerze są w wolumenie `transflow-data`, a nie w folderze obok kodu. Zostają po przebudowaniu kontenerów, ale `docker compose down -v` je usuwa. Kopia na dysk serwera:

```bash
docker compose stop app
docker compose cp app:/app/data ./kopia-danych
docker compose start app
```

## Przeniesienie danych z przeglądarki na serwer

Ustawienia → Pobierz kopię, a na serwerze Ustawienia → Wczytaj kopię. Kopia zawiera dane firmy, bez kont i haseł, więc konta załóż na serwerze. Zdjęcia i dokumenty trzeba dodać ponownie.

## Odtworzenie całej bazy z kontami

Zatrzymaj serwer, przenieś `data/transflow.db` w inne miejsce, skopiuj wybrany plik z `data/backups` jako `data/transflow_db.json` i uruchom serwer. W Dockerze te pliki są w `/app/data`.
