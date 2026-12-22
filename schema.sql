CREATE TABLE IF NOT EXISTS sites (
  id     serial PRIMARY KEY,
  name   text NOT NULL,
  addr   text NOT NULL,
  lat    double precision NOT NULL,
  lng    double precision NOT NULL,
  radius int NOT NULL CHECK (radius BETWEEN 50 AND 500)
);

CREATE TABLE IF NOT EXISTS users (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('employee', 'hr', 'admin')),
  title         text NOT NULL,
  dept          text NOT NULL,
  site_id       int NOT NULL REFERENCES sites(id),
  since         date NOT NULL DEFAULT current_date, -- attendance counts from this day
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

-- One row per person per day. Days without a row are "absent" (computed in the app).
CREATE TABLE IF NOT EXISTS attendance (
  id        serial PRIMARY KEY,
  user_id   int NOT NULL REFERENCES users(id),
  date      date NOT NULL,
  clock_in  int NOT NULL,  -- minutes since midnight, company time zone
  clock_out int,
  site_id   int NOT NULL REFERENCES sites(id),
  distance  int NOT NULL,  -- metres from the site when clocking in
  status    text NOT NULL CHECK (status IN ('present', 'late')),
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance (date);

-- Phones that may confirm a QR sign in/out. A phone seen for the first time is saved as pending until HR approves it.
CREATE TABLE IF NOT EXISTS devices (
  id         serial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id),
  device_id  text NOT NULL,
  label      text NOT NULL,
  approved   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

-- Added later: these also upgrade an existing database, because this file runs on every start.
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version int NOT NULL DEFAULT 0; -- bumped on password change/reset to sign out old sessions
ALTER TABLE users ADD COLUMN IF NOT EXISTS arrangement text NOT NULL DEFAULT 'onsite' CHECK (arrangement IN ('onsite', 'hybrid'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS schedule text CHECK (schedule ~ '^[ohx]{7}$'); -- Monday to Sunday: o = office, h = home, x = rest day
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_addr text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_lat double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_lng double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_radius int CHECK (home_radius BETWEEN 50 AND 500);
ALTER TABLE attendance ALTER COLUMN site_id DROP NOT NULL; -- empty for work-from-home days
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'onsite' CHECK (mode IN ('onsite', 'wfh'));
