# Binder

Binder helps Binus students find teammates for competitions: swipe through profiles, match when the like is mutual, then chat. It is a static HTML/CSS/vanilla-JS site (no build step) designed to run on Supabase (Postgres).

> **Status:** the front end works in demo mode. The SQL in `supabase/` is written and passes its tests on a local PostgreSQL 17 database set up to imitate Supabase. It has not been run on a real Supabase project yet.

## Run it (demo mode)

Needs Node.js 21 or newer (the test scripts use glob patterns).

1. `npm install`
2. `npm run dev`
3. Open http://localhost:5173

Serve the site over http as above. Opening the files directly breaks ES modules and icons.

While `binder/js/config.js` still has its placeholder values, the site runs on in-browser demo data kept in `localStorage`. No account data leaves your browser; only the fonts come from the network.

### Demo accounts

All demo accounts use the password `Binder2027!`.

| Email | Good for |
|---|---|
| `raka.demo@binus.ac.id` | Main demo: has a match and chat with Sinta, and five more people who already liked Raka, so liking them back creates a match |
| `sinta.wulandari@binus.ac.id` | The other side of the Raka chat |

Any other seeded person works too, as `firstname.lastname@binus.ac.id`. You can also register a new account with any `@binus.ac.id` address; demo mode sends no confirmation email, so you can log in straight away.

Demo-mode limits: matches reply automatically after about 1.5 seconds, and uploaded photos last only until the page reloads.

**Reset the demo:** run `binderMockReset()` in the browser console.

## Connect Supabase

1. Create a Supabase project.
2. Copy `.env.example` to `.env` and paste in the **session pooler** connection string. Never commit `.env`.
3. Run `npm run db:apply` to apply the SQL in `supabase/`. **This erases and rebuilds every Binder table.** Accounts people registered themselves stay in Supabase Auth but lose their profile, so remove them under Authentication > Users and register again.
4. Put the project URL and **anon** key in `binder/js/config.js`. Never put the `service_role` key there. The site then uses Supabase and no longer loads the demo backend.
5. In Authentication, keep "Confirm email" on, set the Site URL to `http://localhost:5173`, and add `http://localhost:5173/login.html` to the redirect URLs.

To reset only the demo students: `npm run db:apply -- supabase/04_seed.sql`. Real accounts are kept, except for any swipes, matches and chats they had with demo students.

The demo students' shared password is public in this repository, so remove those accounts before giving the site to real users (the reset statement at the top of `04_seed.sql` does it).

`04_seed.sql` is generated from `binder/js/dev/mock-data.js`. After editing that file, run `npm run db:gen-seed`.

Supabase's built-in email sender is meant for testing and may only deliver to members of your Supabase team. For sign-ups by other people, set up your own SMTP server under Authentication > Emails.

## Deploy

1. Drag the `binder/` folder onto Netlify (or any static host).
2. In Supabase Authentication, set the Site URL to the deployed address and add `https://<your-site>/login.html` to the redirect URLs, otherwise confirmation links will not return to the site.

If `config.js` still has its placeholders (step 4 of "Connect Supabase"), this publishes the demo version, which is fine for showing the interface.

## Tests

- `npm run test:unit`: front-end logic and rendering
- `npm run test:db`: database tests (needs `DATABASE_URL` in `.env`)

## Documentation

- [Product requirements](docs/prd.md)
- [Requirements](docs/requirement.md)
- [Design: database, security and UI](docs/design.md)
