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
