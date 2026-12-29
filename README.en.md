# transFlow

[Polski](README.md)

[![CI](https://github.com/kkamilll/transFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/transFlow/actions/workflows/ci.yml)

A transport management system for small and medium haulage companies: orders, fleet, drivers, deadlines, costs and invoices in one place. The interface is in Polish.

**[Demo](https://kkamilll.github.io/transFlow/)**: runs entirely in the browser, the data stays on your device.

![transFlow dashboard](docs/screenshot.png)

## Features

- **Orders:** automatic numbering, road route with distance and rate per km, warning about a busy vehicle or driver, margin, CSV export
- **Map:** order routes, distance covered, vehicle positions from GPS
- **Fleet and drivers:** vehicle and trailer records, documents, servicing, fuel consumption, financial result per vehicle
- **Deadlines:** inspections, insurance, tachograph, medical checks and licences, as a list and a calendar
- **Invoices:** VAT invoices for print and PDF, payments, overdue amounts
- **Roles:** owner, dispatcher, and driver with a phone panel (navigation to the address, trip steps, delays, refuelling, CMR photo, fault reports)

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install
npm run setup    # creates .env and prints the admin password
npm run dev      # http://localhost:3000
```

The database starts empty. To begin with a sample company, set `SEED_DEMO=true` in `.env` before the first start.

| Command | Description |
| --- | --- |
| `npm run build` and `npm start` | Production version with a server |
| `npm run dev:pages` | Preview of the browser-only version |
| `npm run build:pages` | Browser-only version as static files in `out/` |
| `npm test` | Business rule and API tests |
| `npm run test:e2e` | Browser tests (once: `npx playwright install chromium`) |
| `npm run lint`, `npm run typecheck` | Code and type checks |

## Configuration

Server version only. Full list (e-mail, GPS, maps, backups): [`.env.example`](.env.example).

| Variable | Description |
| --- | --- |
| `APP_PASSWORD` | Password of the `admin` account, at least 10 characters |
| `SESSION_SECRET` | Session key, at least 32 characters |
| `DOMAIN` | Domain for which Caddy obtains a certificate |
| `DATA_DIR` | Directory for the database, files and backups, `data` by default |

## Hosting

| | Where | Database | What it takes |
| --- | --- | --- | --- |
| **Now** | GitHub Pages (demo) | in the browser | nothing, published on every `git push` |
| **Now** | Your computer | SQLite | see Getting started |
| **Can be** | Own server (VPS) | SQLite | Docker, a domain and HTTPS (Caddy) |
| **Later** | Several servers | PostgreSQL, e.g. Neon or Supabase | changes to the database queries |

- **GitHub Pages:** set Settings → Pages → Source to **GitHub Actions**. Every push to `main` publishes a new version. No accounts, e-mails or GPS; the data stays in one browser.
- **Server** (a VPS or a cloud virtual machine, e.g. AWS, Azure, Google Cloud, Hetzner, OVH; with Docker, a domain and open ports 80 and 443): needs a persistent disk, so serverless hosting is not enough.

```bash
cp .env.example .env    # fill in DOMAIN, APP_PASSWORD and SESSION_SECRET
docker compose up -d --build
```

In Docker the data is kept in the `transflow-data` volume, not in a folder next to the code. It survives rebuilding the containers, but `docker compose down -v` deletes it. To copy it to the server's disk:

```bash
docker compose stop app
docker compose cp app:/app/data ./data-copy
docker compose start app
```

Step by step (in Polish): [docs/hosting.md](docs/hosting.md).

## Security

Server version: scrypt password hashes, optional authenticator codes (TOTP), login rate limiting, sessions revoked after signing out or changing the password, CSRF protection, CSP and HSTS headers, permissions and data checked on every request, content checks on uploaded files. The GitHub Pages version has no login, so do not leave data in it on someone else's computer.

## Architecture

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, SQLite, Leaflet, Vitest, Playwright.

```
src/app/          pages and API (*.server.ts files only in the server version)
src/components/   views, forms, map
src/lib/core/     business rules shared by both versions
src/lib/local/    storage in the browser
src/lib/server/   database, login, e-mails, backups
deploy/           Caddy configuration (HTTPS)
tests/            tests of the rules, browser storage and API
e2e/              browser tests
```

Key decisions:

- **One set of rules, two environments.** The rules in `core/` do not know where they run. The server gives them SQLite and the browser-only version gives them localStorage, so the demo behaves like the application on a server.
- **SQLite instead of a database server.** The application serves one company, so a single file and the driver built into Node are enough. Records are stored as JSON in rows, so both versions share one data model. The cost is filtering in memory rather than in SQL.
- **A change is saved completely or not at all.** Every write is one transaction. Forms send the version of the record, so nobody's changes are silently overwritten.
- **Permissions on the server.** Rates and invoices are left out of the API response for drivers, not just hidden on the screen.

## Author and license

[Kamil](https://github.com/kkamilll). [MIT](LICENSE) license.
