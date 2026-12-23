# Binder

Binder helps Binus students find teammates for competitions: swipe through profiles, match when the like is mutual, then chat. It uses a **PHP (PDO `pgsql`) JSON API** backed by **PostgreSQL** (`sql/`) and a static HTML/CSS/vanilla-JS frontend (`binder/`).

## Requirements

- **PHP 8.1+** with the `pdo_pgsql` and `fileinfo` extensions enabled
- **PostgreSQL 14+** (with `pgcrypto` available)
- **Node.js 21+** (optional, for running `npm run db:apply`, `npm run db:gen-seed`, and unit tests)

## Setup & Run

1. Create a PostgreSQL database (for example `binder`):
   ```sql
   CREATE DATABASE binder;
   ```
2. Copy `.env.example` to `.env` and set your PostgreSQL connection string:
   ```env
   DATABASE_URL=postgresql://postgres:yourpassword@127.0.0.1:5432/binder
   ```
3. Apply the SQL schema, functions, and seed data:
   - Using Node: `npm install` then `npm run db:apply`
   - Or directly with `psql`:
     ```bash
     psql "$DATABASE_URL" -f sql/01_schema.sql
     psql "$DATABASE_URL" -f sql/02_functions.sql
     psql "$DATABASE_URL" -f sql/03_seed.sql
     ```
4. Start the PHP server:
   ```bash
   npm run dev
   # or: php -S localhost:8000 -t binder
   ```
5. Open http://localhost:8000

### Demo accounts

All seeded demo accounts use the password `Binder2027!`.

| Email | Good for |
|---|---|
| `raka.demo@binus.ac.id` | Main demo: has a match and chat with Sinta, plus five people who already liked Raka |
| `sinta.wulandari@binus.ac.id` | The other side of the Raka chat |

Any other seeded student also works as `firstname.lastname@binus.ac.id`, or register a new `@binus.ac.id` account directly.

To reset only the demo students without deleting real accounts:
```bash
npm run db:apply -- sql/03_seed.sql
```

`sql/03_seed.sql` is generated from `scripts/seed-data.mjs`. After editing that file, run `npm run db:gen-seed`.

## Architecture

- `sql/` — PostgreSQL schema (`01_schema.sql`), stored functions (`02_functions.sql`), and seed data (`03_seed.sql`)
- `binder/api/` — Plain PHP PDO (`pgsql`) JSON API endpoints using PHP sessions (`$_SESSION`)
- `binder/uploads/` — Local storage for uploaded avatars and post/achievement photos (`.htaccess` blocks script execution)
- `binder/` — Static HTML/CSS/vanilla-JS frontend talking to `binder/api/*.php` via `binder/js/apiClient.js`

## Tests

- `npm run test:unit` — front-end logic and rendering unit tests
