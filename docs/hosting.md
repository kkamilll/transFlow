# Hosting

| | GitHub Pages | Serwer |
| --- | --- | --- |
| Dane | w przeglądarce, na jednym urządzeniu | wspólne, SQLite w katalogu `data/` |
| Konta i hasła | brak, role tylko do podglądu | tak, z logowaniem dwuetapowym |
| E-maile, GPS, kopie automatyczne | brak | tak |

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

## Dane i kopie zapasowe

Dane w Dockerze są w wolumenie `transflow-data`, a nie w folderze obok kodu. Zostają po przebudowaniu kontenerów, ale `docker compose down -v` je usuwa. Kopia na dysk serwera:

```bash
docker compose stop app
docker compose cp app:/app/data ./kopia-danych
docker compose start app
```

## Przeniesienie danych z przeglądarki na serwer

Ustawienia → Pobierz kopię, a na serwerze Ustawienia → Wczytaj kopię. Zdjęcia i dokumenty trzeba dodać ponownie.

## Odtworzenie całej bazy z kontami

Zatrzymaj serwer, przenieś `data/transflow.db` w inne miejsce, skopiuj wybrany plik z `data/backups` jako `data/transflow_db.json` i uruchom serwer. W Dockerze te pliki są w `/app/data`.
