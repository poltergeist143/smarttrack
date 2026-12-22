const express = require('express'), { Pool } = require('pg'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
require('dotenv').config();
const { DATABASE_URL, JWT_SECRET, PORT = 3000, COMPANY_TZ = 'Asia/Singapore', ALLOW_SIM = '' } = process.env;
const GRACE = +(process.env.GRACE_MIN || 540); // clock in after 09:00 = late
if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 16) throw new Error('Set DATABASE_URL and a JWT_SECRET of 16+ characters (see .env.example)');

const pool = new Pool({ connectionString: DATABASE_URL });
const q = (sql, p) => pool.query(sql, p).then(r => r.rows);
const ROLES = ['employee', 'hr', 'admin'], DEPTS = ['Design', 'Engineering', 'People', 'Sales', 'Finance', 'Marketing', 'IT', 'Operations'];
const USER = 'id, name, email, role, title, dept, site_id AS site, since::text AS since, arrangement, schedule, home_addr AS "homeAddr", home_lat AS "homeLat", home_lng AS "homeLng", home_radius AS "homeRadius", must_change_password AS "mustChange"';
const attCols = p => ['user_id AS emp', 'date::text AS date', 'clock_in AS inn', 'clock_out AS "out"', 'site_id AS site', 'distance AS dist', 'status', 'mode'].map(c => p + c).join(', ');
const ATT = attCols('');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }) };
const h = f => (req, res, next) => f(req, res, next).catch(next);

function nowLocal() { // current date and minute in the company time zone, from the server clock
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: COMPANY_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
function metres(a, b, c, d) {
  const R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, k = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(k));
}

// Loads the signed-in user from the database on every request, so role changes and deactivation apply immediately.
// A temporary password only opens /api/me and the change-password call.
const sign = (id, v) => jwt.sign({ sub: id, v }, JWT_SECRET, { expiresIn: '12h' });
const TEMP_OK = ['/api/me', '/api/auth/password'];
const auth = (...roles) => h(async (req, res, next) => {
  let t; try { t = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET) } catch { fail(401, 'Please sign in again.') }
  const [u] = await q(`SELECT ${USER}, token_version AS tv FROM users WHERE id = $1 AND active`, [t.sub]);
  if (!u || (t.v || 0) !== u.tv) fail(401, 'Please sign in again.');
  delete u.tv;
  if (u.mustChange && !TEMP_OK.includes(req.path)) fail(403, 'Change your temporary password first.');
  if (roles.length && !roles.includes(u.role)) fail(403, 'You do not have access to this.');
  req.user = u; next();
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const fails = new Map(); // shortcut: in-memory login throttle, fine for one server process; use a shared store if you run several
app.post('/api/auth/login', h(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), key = email + '|' + req.ip, f = fails.get(key), live = f && Date.now() - f.t < 15 * 60e3;
  if (live && f.n >= 5) fail(429, 'Too many attempts. Try again in 15 minutes.');
  const [u] = await q('SELECT id, name, role, title, password_hash, token_version AS tv FROM users WHERE lower(email) = $1 AND active', [email]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) {
    fails.set(key, { n: live ? f.n + 1 : 1, t: Date.now() }); fail(401, 'Invalid email or password.');
  }
  fails.delete(key);
  res.json({ token: sign(u.id, u.tv), userId: u.id, name: u.name, role: u.role, title: u.title });
}));

app.get('/api/me', auth(), h(async (req, res) => res.json({ user: req.user, today: nowLocal().date, area: await todaysArea(req.user), grace: GRACE, allowSim: !!ALLOW_SIM })));

// Anyone signed in can change their own password at any time. Other sessions are signed out.
app.post('/api/auth/password', auth(), h(async (req, res) => {
  const current = String(req.body.current ?? ''), pw = String(req.body.newPassword ?? ''), key = 'pw|' + req.user.id, f = fails.get(key), live = f && Date.now() - f.t < 15 * 60e3;
  if (live && f.n >= 5) fail(429, 'Too many attempts. Try again in 15 minutes.');
  if (pw.length < 8 || Buffer.byteLength(pw) > 72) fail(400, 'Password must be 8–72 characters.');
  const [me] = await q('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  // 403, not 401: the client signs you out on 401
  if (!(await bcrypt.compare(current, me.password_hash))) { fails.set(key, { n: live ? f.n + 1 : 1, t: Date.now() }); fail(403, 'Your current password is wrong.') }
  if (pw === current) fail(400, 'Choose a password that is different from the current one.');
  fails.delete(key);
  const [u] = await q('UPDATE users SET password_hash = $1, must_change_password = false, token_version = token_version + 1 WHERE id = $2 RETURNING token_version AS tv', [await bcrypt.hash(pw, 10), req.user.id]);
  res.json({ token: sign(req.user.id, u.tv) });
}));

app.get('/api/sites', auth(), h(async (req, res) => res.json(await q('SELECT id, name, addr, lat, lng, radius AS r FROM sites ORDER BY id'))));
app.patch('/api/sites/:id', auth('admin'), h(async (req, res) => {
  const r = req.body.radius; if (!Number.isInteger(r) || r < 50 || r > 500) fail(400, 'Radius must be 50–500 m.');
  const [s] = await q('UPDATE sites SET radius = $1 WHERE id = $2 RETURNING id, name, addr, lat, lng, radius AS r', [r, +req.params.id]);
  s ? res.json(s) : fail(404, 'Site not found.');
}));

const SITE = 'id, name, addr, lat, lng, radius AS r';
function siteFields(b) {
  const name = String(b.name ?? '').trim(), addr = String(b.addr ?? '').trim(), { lat, lng, radius } = b;
  if (name.length < 2 || name.length > 60) fail(400, 'Enter a site name.');
  if (addr.length < 2 || addr.length > 120) fail(400, 'Enter an address.');
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Enter a valid latitude and longitude.');
  if (!Number.isInteger(radius) || radius < 50 || radius > 500) fail(400, 'Radius must be 50–500 m.');
  return [name, addr, lat, lng, radius];
}
app.post('/api/sites', auth('admin'), h(async (req, res) => {
  const [s] = await q(`INSERT INTO sites (name, addr, lat, lng, radius) VALUES ($1,$2,$3,$4,$5) RETURNING ${SITE}`, siteFields(req.body));
  res.status(201).json(s);
}));
app.put('/api/sites/:id', auth('admin'), h(async (req, res) => {
  const [s] = await q(`UPDATE sites SET name=$1, addr=$2, lat=$3, lng=$4, radius=$5 WHERE id=$6 RETURNING ${SITE}`, [...siteFields(req.body), +req.params.id]);
  s ? res.json(s) : fail(404, 'Site not found.');
}));

app.get('/api/users', auth('hr', 'admin'), h(async (req, res) =>
  res.json(await q(`SELECT ${USER} FROM users WHERE active ${req.user.role === 'admin' ? '' : "AND role <> 'admin'"} ORDER BY name`))));

app.post('/api/users', auth('hr', 'admin'), h(async (req, res) => {
  const b = req.body, s = k => String(b[k] ?? '').trim(), email = s('email').toLowerCase(), temp = tempPassword();
  const role = req.user.role === 'admin' ? s('role') : 'employee'; // HR can only create employees
  if (!/^[\p{L}\p{M} .'’-]{2,60}$/u.test(s('name'))) fail(400, 'Enter a valid name.');
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 120) fail(400, 'Enter a valid email address.');

  if (!/^[\p{L}\p{N} &.,'/-]{2,60}$/u.test(s('title'))) fail(400, 'Job title has unsupported characters.');
  if (!ROLES.includes(role) || !DEPTS.includes(s('dept'))) fail(400, 'Invalid role or department.');
  try {
    const [u] = await q(`INSERT INTO users (name, email, password_hash, role, title, dept, site_id, since, must_change_password) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING ${USER}`,
      [s('name'), email, await bcrypt.hash(temp, 10), role, s('title'), s('dept'), +b.site, nowLocal().date]);
    if (DEVICE_ID.test(String(b.device))) await q(`INSERT INTO devices (user_id, device_id, label, approved) VALUES ($1,$2,$3,true) ON CONFLICT DO NOTHING`, [u.id, b.device, String(b.label || 'Phone').slice(0, 80)]);
    res.set('Cache-Control', 'no-store').status(201).json({ ...u, temporaryPassword: temp });
  } catch (e) { fail(e.code === '23505' ? 409 : e.code === '23503' ? 400 : 500, e.code === '23505' ? 'That email is already in use.' : e.code === '23503' ? 'Unknown site.' : 'Server error.') }
}));

app.patch('/api/users/:id/role', auth('admin'), h(async (req, res) => {
  const id = +req.params.id, role = req.body.role;
  if (id === req.user.id) fail(400, 'You cannot change your own role.');
  if (!ROLES.includes(role)) fail(400, 'Invalid role.');
  // an admin who becomes staff starts counting attendance from today
  const [u] = await q(`UPDATE users SET role = $1, since = CASE WHEN role = 'admin' AND $1 <> 'admin' THEN $3::date ELSE since END WHERE id = $2 AND active RETURNING ${USER}`, [role, id, nowLocal().date]);
  u ? res.json(u) : fail(404, 'User not found.');
}));

app.delete('/api/users/:id', auth('hr', 'admin'), h(async (req, res) => {
  const id = +req.params.id;
  if (id === req.user.id) fail(400, 'You cannot delete your own account.');
  const [me] = await q('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  // 403, not 401: the client signs you out on 401
  if (!(await bcrypt.compare(String(req.body.password || ''), me.password_hash))) fail(403, 'Wrong password.');
  // soft delete keeps attendance history; renaming the email frees it for reuse. HR may only delete employees.
  const [u] = await q(`UPDATE users SET active = false, email = email || '.deleted.' || id WHERE id = $1 AND active ${req.user.role === 'admin' ? '' : "AND role = 'employee'"} RETURNING id`, [id]);
  u ? res.json({ id }) : fail(404, 'User not found.');
}));

// HR can reset an employee's password; an admin can reset anyone else's. The caller confirms with their own password.
// The server makes a temporary password, returns it once, and the user must replace it at the next sign-in.
// New accounts and resets get a temporary password made by the server. It is returned once and must be replaced at the first sign-in.
const TEMP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; // no look-alikes such as 0/O or 1/l/I
const tempPassword = () => Array.from({ length: 12 }, () => TEMP_CHARS[crypto.randomInt(TEMP_CHARS.length)]).join('');
app.post('/api/users/:id/password', auth('hr', 'admin'), h(async (req, res) => {
  const id = +req.params.id;
  if (id === req.user.id) fail(400, 'Use Change password for your own account.');
  const [me] = await q('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(String(req.body.password || ''), me.password_hash))) fail(403, 'Wrong password.');
  const temp = tempPassword();
  const [u] = await q(`UPDATE users SET password_hash = $1, must_change_password = true, token_version = token_version + 1 WHERE id = $2 AND active ${req.user.role === 'admin' ? '' : "AND role = 'employee'"} RETURNING id`, [await bcrypt.hash(temp, 10), id]);
  u ? res.set('Cache-Control', 'no-store').json({ id: u.id, temporaryPassword: temp }) : fail(404, 'User not found.');
}));

// Work setup. Onsite: may time in at any authorised site. Hybrid: follows a weekly schedule of office and home days.
// HR sets it for employees, an admin for employees and HR. Nobody sets their own.
app.put('/api/users/:id/arrangement', auth('hr', 'admin'), h(async (req, res) => {
  const id = +req.params.id, b = req.body;
  if (id === req.user.id) fail(400, 'You cannot change your own work setup.');
  if (!['onsite', 'hybrid'].includes(b.arrangement)) fail(400, 'Choose onsite or hybrid.');
  const scope = req.user.role === 'admin' ? "AND role <> 'admin'" : "AND role = 'employee'";
  let sql = "arrangement = 'onsite'", args = []; // switching to onsite keeps the saved hybrid details for later
  if (b.arrangement === 'hybrid') {
    // weekdays must be office or home; rest days are only allowed on Saturday and Sunday (the app counts weekdays as working days)
    if (!/^[oh]{5}[ohx]{2}$/.test(String(b.schedule))) fail(400, 'Set every weekday to office or home.');
    const { homeLat: lat, homeLng: lng, homeRadius: radius } = b, addr = String(b.homeAddr ?? '').trim(), site = +b.site;
    if (addr.length < 2 || addr.length > 120) fail(400, 'Enter the home address.');
    if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Enter a valid home latitude and longitude.');
    if (!Number.isInteger(radius) || radius < 50 || radius > 500) fail(400, 'Radius must be 50–500 m.');
    if (!Number.isInteger(site) || !(await q('SELECT 1 FROM sites WHERE id = $1', [site])).length) fail(400, 'Unknown site.');
    sql = "arrangement = 'hybrid', schedule = $2, site_id = $3, home_addr = $4, home_lat = $5, home_lng = $6, home_radius = $7";
    args = [b.schedule, site, addr, lat, lng, radius];
  }
  const [u] = await q(`UPDATE users SET ${sql} WHERE id = $1 AND active ${scope} RETURNING ${USER}`, [id, ...args]);
  u ? res.json(u) : fail(404, 'User not found.');
}));

// Dynamic QR: token = 30 s time slot + HMAC. Valid for its slot and the next one (30–60 s).
const QR_STEP = 30e3, qrUsed = new Set(); // shortcut: single-use list is in memory and resets on restart (tokens last ≤60 s); use a table if you run several servers
const qrSig = w => crypto.createHmac('sha256', JWT_SECRET).update('qr' + w).digest('base64url').slice(0, 22);
function qrCheck(token, uid) {
  const [w, sig = ''] = String(token || '').split('.'), age = Math.floor(Date.now() / QR_STEP) - +w;
  if (!/^\d+$/.test(w) || !/^[\w-]{22}$/.test(sig) || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(qrSig(w)))) fail(400, 'Invalid QR code. Scan the code on the screen again.');
  if (age < 0 || age > 1) fail(400, 'This QR code has expired. Scan the new one on the screen.');
  if (qrUsed.has(uid + ':' + w)) fail(409, 'You already used this QR code.');
  return uid + ':' + w;
}
app.get('/api/qr', (req, res) => { // public: the landing page shows it before anyone signs in
  const w = Math.floor(Date.now() / QR_STEP);
  res.set('Cache-Control', 'no-store').json({ token: w + '.' + qrSig(w), expires: (w + 1) * QR_STEP - Date.now() });
});

// Where this person may time in today. null = any authorised site (onsite staff).
async function todaysArea(u) {
  if (u.arrangement !== 'hybrid') return null;
  const day = u.schedule[(new Date(nowLocal().date + 'T00:00Z').getUTCDay() + 6) % 7]; // Monday = 0
  if (day === 'x') return { mode: 'off' };
  if (day === 'h') return { mode: 'wfh', id: null, name: 'Home', lat: u.homeLat, lng: u.homeLng, r: u.homeRadius };
  const [s] = await q('SELECT id, name, lat, lng, radius AS r FROM sites WHERE id = $1', [u.site]);
  return { mode: 'onsite', ...s };
}
async function checkArea(uid, lat, lng) { // the allowed area the phone is in, or an error
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Location is required.');
  const [u] = await q(`SELECT ${USER} FROM users WHERE id = $1`, [uid]), area = await todaysArea(u);
  if (area?.mode === 'off') fail(403, 'Today is a rest day in your work schedule.');
  const areas = area ? [area] : (await q('SELECT id, name, lat, lng, radius AS r FROM sites')).map(s => ({ mode: 'onsite', ...s }));
  const best = areas.map(s => ({ s, d: metres(lat, lng, s.lat, s.lng) })).sort((a, b) => a.d - b.d)[0];
  if (best.d > best.s.r) fail(403, `${area ? (area.mode === 'wfh' ? 'Today is a work-from-home day. ' : 'Today is an office day. ') : ''}You are ${best.d >= 1000 ? (best.d / 1000).toFixed(1) + ' km' : Math.round(best.d) + ' m'} from ${best.s.name} (limit ${best.s.r} m).`);
  return best;
}
async function clockIn(uid, lat, lng) {
  const best = await checkArea(uid, lat, lng), { date, min } = nowLocal();
  const [r] = await q(`INSERT INTO attendance (user_id, date, clock_in, site_id, distance, status, mode) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id, date) DO NOTHING RETURNING ${ATT}`,
    [uid, date, min, best.s.id, Math.round(best.d), min > GRACE ? 'late' : 'present', best.s.mode]);
  return r || fail(409, 'You already clocked in today.');
}
async function clockOut(uid) {
  const { date, min } = nowLocal();
  const [r] = await q(`UPDATE attendance SET clock_out = $3 WHERE user_id = $1 AND date = $2 AND clock_out IS NULL RETURNING ${ATT}`, [uid, date, min]);
  return r || fail(409, 'You are not clocked in, or already clocked out.');
}
app.post('/api/clock/in', auth('employee', 'hr'), h(async (req, res) => res.json(await clockIn(req.user.id, req.body.lat, req.body.lng))));
app.post('/api/clock/out', auth('employee', 'hr'), h(async (req, res) => res.json(await clockOut(req.user.id))));

// Only approved phones may confirm a QR time in/out. The employee asks to register a phone; HR approves employees' phones, an admin approves HR's.
// The phone id is a random value the browser keeps in localStorage; it is not a hardware id, and clearing site data makes the phone new again.
const DEVICE_ID = /^[\w-]{16,64}$/;
async function checkDevice(user, device) {
  if (!DEVICE_ID.test(String(device))) fail(403, 'Device not recognized.');
  const [d] = await q('SELECT approved FROM devices WHERE user_id = $1 AND device_id = $2', [user.id, device]);
  if (!d) fail(403, 'Device not recognized. Register this device and wait for approval, or time in from the Check In / Out page.');
  if (!d.approved) fail(403, `This phone is waiting for approval from ${user.role === 'hr' ? 'an admin' : 'HR'}.`);
}
// One time in/out from a scanned QR: valid code, then the location check. The code is only burned once it worked.
async function qrPunch(uid, { token, action, lat, lng }) {
  const key = qrCheck(token, uid);
  if (action !== 'in' && action !== 'out') fail(400, 'Choose time in or time out.');
  const r = action === 'in' ? await clockIn(uid, lat, lng) : (await checkArea(uid, lat, lng), await clockOut(uid));
  qrUsed.add(key); setTimeout(() => qrUsed.delete(key), 2 * QR_STEP);
  return r;
}
app.post('/api/clock/qr', auth('employee', 'hr'), h(async (req, res) => { // signed in with email and password
  await checkDevice(req.user, req.body.device);
  res.json(await qrPunch(req.user.id, req.body));
}));

// Shortcut for registered phones: the phone's approved device id identifies the person, so no email or password is needed.
// It can only time in/out (with a live QR code, inside the geofence), nothing else. Remove the phone to revoke it.
// A phone registered for two accounts is ambiguous, so it falls back to email and password.
async function deviceOwner(device) {
  if (!DEVICE_ID.test(String(device))) fail(404, 'Device not recognized.');
  const rows = await q(`SELECT u.id, u.name FROM devices d JOIN users u ON u.id = d.user_id WHERE d.device_id = $1 AND d.approved AND u.active AND u.role <> 'admin'`, [device]);
  return rows.length === 1 ? rows[0] : fail(404, 'Device not recognized.');
}
app.post('/api/device/whoami', h(async (req, res) => res.json({ name: (await deviceOwner(req.body.device)).name })));
app.post('/api/device/clock', h(async (req, res) => res.json(await qrPunch((await deviceOwner(req.body.device)).id, req.body))));

// The signed-in employee/HR asks to register the phone they are holding, and can see where that stands.
app.post('/api/devices/request', auth('employee', 'hr'), h(async (req, res) => {
  const { device, label } = req.body;
  if (!DEVICE_ID.test(String(device))) fail(400, 'This browser has no device id yet. Reload the page and try again.');
  const [{ n }] = await q('SELECT count(*)::int AS n FROM devices WHERE user_id = $1 AND NOT approved', [req.user.id]);
  if (n >= 5) fail(429, 'You already have several requests waiting. Ask for them to be approved or removed first.');
  await q('INSERT INTO devices (user_id, device_id, label) VALUES ($1,$2,$3) ON CONFLICT (user_id, device_id) DO NOTHING', [req.user.id, device, String(label || 'Phone').slice(0, 80)]);
  res.status(201).json({ ok: true });
}));
app.get('/api/devices/status', auth('employee', 'hr'), h(async (req, res) => {
  const rows = await q('SELECT device_id, approved FROM devices WHERE user_id = $1', [req.user.id]), d = rows.find(r => r.device_id === req.query.device);
  res.json({ status: d ? (d.approved ? 'approved' : 'pending') : 'none', total: rows.length }); // total 0 = first phone ever
}));

// HR manages employees' phones; an admin manages everyone's. Nobody can change their own phones.
const ownerScope = u => u.role === 'admin' ? '' : "AND role = 'employee'";
app.get('/api/devices', auth('hr', 'admin'), h(async (req, res) =>
  res.json(await q(`SELECT d.id, d.user_id AS "user", u.name, u.dept, u.role, d.label, d.approved, to_char(d.created_at, 'YYYY-MM-DD HH24:MI') AS at FROM devices d JOIN users u ON u.id = d.user_id
    WHERE u.active ${ownerScope(req.user).replace('role', 'u.role')} ORDER BY d.approved, d.created_at DESC`))));
app.patch('/api/devices/:id', auth('hr', 'admin'), h(async (req, res) => { // approve (HR + admin); an admin can also rename or set the status back
  const b = req.body, label = b.label === undefined ? null : String(b.label).trim().slice(0, 80);
  if (b.label !== undefined && (req.user.role !== 'admin' || !label)) fail(403, 'Only an admin can edit a device name.');
  if (b.approved !== undefined && typeof b.approved !== 'boolean') fail(400, 'Invalid status.');
  const [d] = await q(`UPDATE devices SET approved = COALESCE($1, approved), label = COALESCE($2, label) WHERE id = $3 AND user_id <> $4 AND user_id IN (SELECT id FROM users WHERE active ${ownerScope(req.user)}) RETURNING id`,
    [b.approved ?? null, label, +req.params.id, req.user.id]);
  d ? res.json(d) : fail(404, 'Device not found.');
}));
app.delete('/api/devices/:id', auth('hr', 'admin'), h(async (req, res) => {
  const [d] = await q(`DELETE FROM devices WHERE id = $1 AND user_id <> $2 AND user_id IN (SELECT id FROM users WHERE active ${ownerScope(req.user)}) RETURNING id`, [+req.params.id, req.user.id]);
  d ? res.json(d) : fail(404, 'Device not found.');
}));
app.post('/api/devices', auth('hr', 'admin'), h(async (req, res) => { // registers the browser the caller is using for another account
  const { user, device, label } = req.body, uid = +user;
  if (!DEVICE_ID.test(String(device))) fail(400, 'This browser has no device id yet. Reload the page and try again.');
  if (uid === req.user.id) fail(400, 'You cannot register a phone for your own account.');
  const [t] = await q(`SELECT id FROM users WHERE id = $1 AND active AND ${req.user.role === 'admin' ? "role <> 'admin'" : "role = 'employee'"}`, [uid]);
  if (!t) fail(404, 'User not found.');
  await q(`INSERT INTO devices (user_id, device_id, label, approved) VALUES ($1,$2,$3,true) ON CONFLICT (user_id, device_id) DO UPDATE SET approved = true`, [uid, device, String(label || 'Phone').slice(0, 80)]);
  res.status(201).json({ ok: true });
}));

// Employees get only their own rows. HR/admin get all staff, last 120 days unless ?from=YYYY-MM-DD is given.
app.get('/api/attendance', auth(), h(async (req, res) => {
  if (req.user.role === 'employee') return res.json(await q(`SELECT ${ATT} FROM attendance WHERE user_id = $1 ORDER BY date`, [req.user.id]));
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : null;
  res.json(await q(`SELECT ${attCols('a.')} FROM attendance a JOIN users u ON u.id = a.user_id WHERE u.role <> 'admin' AND a.date >= COALESCE($1::date, current_date - 120) ORDER BY a.date`, [from]));
}));

app.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ message: err.status ? err.message : 'Server error.' });
});

async function init() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  if (!(await q('SELECT 1 FROM sites LIMIT 1')).length) await pool.query(`INSERT INTO sites (name, addr, lat, lng, radius) VALUES
    ('Headquarters','Marina Boulevard',1.2834,103.8607,150), ('Tech Park Branch','One-North Crescent',1.3329,103.7436,200), ('Harbour Office','Telok Blangah Road',1.2644,103.8222,120)`);
  if (!(await q('SELECT 1 FROM users LIMIT 1')).length) {
    const email = process.env.ADMIN_EMAIL || 'admin@gmail.com', pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    await q(`INSERT INTO users (name, email, password_hash, role, title, dept, site_id) VALUES ('Administrator',$1,$2,'admin','Administrator','IT',1)`, [email, await bcrypt.hash(pw, 10)]);
    console.log(`Created first admin: ${email}${process.env.ADMIN_PASSWORD ? '' : ' / ' + pw + '  (change it, this is shown once)'}`);
  }
}
if (require.main === module) init().then(() => app.listen(PORT, () => console.log('SMARTTRACK on http://localhost:' + PORT))).catch(e => { console.error(e); process.exit(1) });
module.exports = { app, init, pool };
