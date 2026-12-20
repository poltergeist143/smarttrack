# SMARTTRACK

Needs Node 20+ and PostgreSQL.

1. `createdb smarttrack`
2. `cp .env.example .env` and set `DATABASE_URL`, a long random `JWT_SECRET`, and (optionally) `ADMIN_PASSWORD`.
3. `npm install`
4. `npm start`, then open http://localhost:3000

Tables are created on first start. The first admin is created only when the users table is empty
(`ADMIN_EMAIL` / `ADMIN_PASSWORD`; if no password is set, a random one is printed once).

Production: serve over HTTPS (passwords and tokens travel on every request), keep `ALLOW_SIM` empty,
and back up the database.
