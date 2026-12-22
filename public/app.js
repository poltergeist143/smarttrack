    const $ = (s, r = document) => r.querySelector(s);
    const ROLES = { employee: 'Employee', hr: 'HR', admin: 'Admin' };
    // Everything below was loaded from the server by index.html. The role comes from the database, not from the login token.
    const { me: ME_USER, users: USERS, sites: SITES, att: ATT, today: TODAY, area: AREA, grace: GRACE, allowSim: ALLOW_SIM } = window.BOOT;
    const ME = ME_USER.id, ROLE = ME_USER.role, NAME = ME_USER.name;
    const siteOf = id => SITES.find(s => s.id === id);

    const IC = { dash: 'table-columns', me: 'user', clock: 'clock', list: 'list-check', users: 'users', pin: 'location-dot', chart: 'chart-line', menu: 'bars', search: 'magnifying-glass', dl: 'download', check: 'check', alert: 'triangle-exclamation', bell: 'bell', x: 'xmark', nav: 'location-arrow', plus: 'user-plus', phone: 'mobile-screen', key: 'key' };
    const ic = n => `<i class="fa-solid fa-${IC[n]}"></i>`;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Random id this browser keeps, so the server can tell which phone is confirming a QR sign in/out
    const DEVICE = (() => { try { let d = localStorage.getItem('smarttrack_device'); if (!d) { d = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('smarttrack_device', d) } return d } catch { return '' } })();
    const DEVICE_LABEL = (navigator.userAgent.match(/\(([^)]+)\)/) || [])[1] || 'Phone';

    /* ---------- Data ---------- */
    const COL = ['#2864A5', '#16A36A', '#36A3F7', '#173B67', '#8B5CF6', '#F4B740', '#E0709B', '#0EA5A4'];
    const DEPTS = ['Design', 'Engineering', 'People', 'Sales', 'Finance', 'Marketing', 'IT', 'Operations'];
    let ALL = [], EMP = []; // ALL = every account, EMP = staff who clock in (everyone except admins)
    function refreshEmp() {
      ALL = USERS.map(u => ({ ...u, color: COL[u.id % COL.length], ini: u.name.split(' ').map(w => w[0]).join('').slice(0, 2) }));
      EMP = ALL.filter(u => u.role !== 'admin');
    }
    refreshEmp();
    const eById = id => ALL.find(e => e.id === id);
    const STATUS = { present: ['Present', 'c-ok'], late: ['Late', 'c-warn'], absent: ['Absent', 'c-bad'], remote: ['Remote', 'c-info'] };
    const RC = { admin: 'c-warn', hr: 'c-info', employee: 'c-navy' }, roleChip = r => `<span class="chip ${RC[r]}">${ROLES[r]}</span>`;
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const T = m => m == null ? '—' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const D = s => new Date(s + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
    const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
    const today = new Date(TODAY + 'T00:00'); // today in the company time zone, as told by the server
    const PAST = []; for (let i = 29; i >= 1; i--) { const d = new Date(today); d.setDate(d.getDate() - i); if (d.getDay() % 6) PAST.push(iso(d)) }
    const DAYS = PAST.concat(TODAY); // today is always included so clock-ins show up even on weekends
    const records = () => ATT, recOf = (emp, date) => ATT.find(r => r.emp === emp && r.date === date);
    let mine = recOf(ME, TODAY);
    function dayStats(date) {
      const ids = new Set(EMP.map(e => e.id)), r = records().filter(x => x.date === date && ids.has(x.emp)), c = s => r.filter(x => x.status === s).length;
      const p = c('present'), l = c('late'), rm = c('remote'), n = EMP.filter(e => (e.since || '') <= date).length;
      return { p, l, rm, n, in: p + l + rm, a: Math.max(0, n - p - l - rm) }
    }
    const refDay = () => [...DAYS].reverse().find(d => dayStats(d).in > 0) || TODAY;

    // one person's days, newest first (rec is undefined when there is no record)
    const udays = u => [...new Set([...DAYS, ...ATT.filter(r => r.emp === u.id).map(r => r.date)])].sort().reverse()
      .filter(d => d >= (u.since || '')).map(date => ({ date, rec: recOf(u.id, date) }));
    const att = x => x.rec && x.rec.status !== 'absent';
    const stOf = x => x.rec ? x.rec.status : x.date === TODAY ? null : 'absent';
    const stChip = s => s ? chip(s) : '<span class="chip c-navy">Not in yet</span>';
    const lateBy = r => r && r.status === 'late' ? (r.inn - GRACE) + ' min' : '—';
    const hrsOf = r => r && r.out != null && r.inn != null ? ((r.out - r.inn) / 60).toFixed(1) + 'h' : '—';
    const whereOf = r => r.mode === 'wfh' ? 'Work from home' : r.site ? siteOf(r.site)?.name || '—' : 'Remote';
    const place = r => r && r.inn != null ? whereOf(r) + (r.dist != null ? ' · ' + r.dist + ' m' : '') : '—';
    const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], DAY_NAME = { o: 'Office', h: 'Home', x: 'Rest' };
    const setupText = u => u.arrangement !== 'hybrid' ? 'Any authorised site' : 'Home: ' + (DOW.filter((_, i) => u.schedule[i] === 'h').join(', ') || 'none');
    function ustats(u, n = 30) { // last n counted days; today only counts once the person has clocked in
      const d = udays(u).filter(x => x.date !== TODAY || x.rec).slice(0, n), a = d.filter(att), late = a.filter(x => x.rec.status === 'late'), done = a.filter(x => x.rec.out != null);
      const mins = late.map(x => x.rec.inn - GRACE);
      return {
        n: d.length, att: a.length, ontime: a.length - late.length, late: late.length, absent: d.length - a.length,
        lateMin: mins.reduce((s, m) => s + m, 0), worst: Math.max(0, ...mins), rate: pct(a.length, d.length), punct: pct(a.length - late.length, a.length),
        hrs: done.length ? done.reduce((s, x) => s + x.rec.out - x.rec.inn, 0) / done.length / 60 : 0,
        avgIn: a.length ? Math.round(a.reduce((s, x) => s + x.rec.inn, 0) / a.length) : null
      }
    }

    /* ---------- Utilities ---------- */
    const av = (e, s = 38) => `<div class="av" style="background:${e.color};width:${s}px;height:${s}px">${esc(e.ini)}</div>`;
    const chip = s => `<span class="chip ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
    function toast(msg, type = 'ok') {
      const t = document.createElement('div'); t.className = 'toast ' + (type === 'info' ? '' : type);
      t.innerHTML = `<span class="${type === 'bad' ? 'down' : type === 'warn' ? '' : 'up'}">${ic(type === 'ok' || type === 'info' ? 'check' : 'alert')}</span><div>${msg}</div>`;
      $('#toasts').append(t); setTimeout(() => { t.style.transition = '.3s'; t.style.opacity = 0; setTimeout(() => t.remove(), 300) }, 3800)
    }
    function countUp(el) { const to = +el.dataset.to, t0 = performance.now(), sf = el.dataset.suf || ''; (function f(t) { const k = Math.min((t - t0) / 800, 1); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + sf; if (k < 1) requestAnimationFrame(f) })(t0) }
    function csv(name, head, rows) {
      const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }; // leading ' stops spreadsheet formula injection
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([[head, ...rows].map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' })), download: name + '.csv' });
      a.click(); URL.revokeObjectURL(a.href)
    }
    const tip = $('#tip');
    document.addEventListener('mousemove', e => {
      const t = e.target.closest('[data-tip]');
      if (!t) { tip.style.opacity = 0; return } tip.textContent = t.dataset.tip; tip.style.opacity = 1; tip.style.transform = 'none';
      tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 16) + 'px'
    });
    function haversine(a, b, c, d) {
      const R = 6371000, q = Math.PI / 180, x = (c - a) * q, y = (d - b) * q,
        h = Math.sin(x / 2) ** 2 + Math.cos(a * q) * Math.cos(c * q) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h))
    }
    const kpi = (l, v, c, i, d = '', sf = '') => { const n = Number.isInteger(v); return `<div class="card hover kpi"><div class="ic ${c}">${ic(i)}</div><div><div class="l">${l}</div><div class="v" ${n ? `data-to="${v}" data-suf="${sf}"` : ''}>${n ? 0 : v + sf}</div><div class="d">${d}</div></div></div>` };
    const tbl = (head, rows) => `<div class="tw"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td>${i ? '' : '<b class="text-white">'}${esc(c)}${i ? '' : '</b>'}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">No data for this period.</td></tr>`}</tbody></table></div>`;
    const HIST_HEAD = ['Date', 'Clock in', 'Clock out', 'Hours', 'Location', 'Status', 'Late (min)'];
    const histCsv = x => { const r = x.rec; return [x.date, T(r?.inn), T(r?.out), hrsOf(r), place(r), stOf(x) ? STATUS[stOf(x)][0] : 'Not in yet', r?.status === 'late' ? r.inn - GRACE : 0] };
    const histTable = days => `<div class="tw"><table><thead><tr>${HIST_HEAD.slice(0, 6).concat('Late by').map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${days.map(x => `<tr><td>${D(x.date)}</td><td>${T(x.rec?.inn)}</td><td>${T(x.rec?.out)}</td><td>${hrsOf(x.rec)}</td><td>${place(x.rec)}</td><td>${stChip(stOf(x))}</td><td>${lateBy(x.rec)}</td></tr>`).join('') || '<tr><td colspan="7">No records.</td></tr>'}</tbody></table></div>`;

    /* ---------- Charts (inline SVG) ---------- */
    function stacked(data, max) {
      const W = 620, H = 250, L = 34, B = 28, Tp = 10, bw = (W - L) / data.length, h = H - B - Tp; let s = '';
      for (let i = 0; i <= 4; i++) { const y = Tp + h - h * i / 4; s += `<line x1="${L}" x2="${W}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,0.08)"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${Math.round(max * i / 4)}</text>` }
      data.forEach((d, i) => {
        let y = Tp + h; const x = L + i * bw + bw * .2, w = bw * .6;
        [['p', '#16A36A', 'On time'], ['l', '#F4B740', 'Late'], ['rm', '#36A3F7', 'Remote']].forEach(([k, c, n]) => {
          const hh = d[k] / max * h; y -= hh;
          s += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="3" fill="${c}" style="animation-delay:${i * 40}ms" data-tip="${d.label}\n${n}: ${d[k]}"/>`
        });
        s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${d.label}</text>`
      });
      return `<svg viewBox="0 0 ${W} ${H}" class="bars" width="100%">${s}</svg>`
    }
    function line(pts, lo, hi, unit = '%', fmt = v => Math.round(v) + unit) {
      if (pts.length < 2) return '<p class="sub">Not enough data yet.</p>';
      const W = 620, H = 250, L = 38, B = 28, Tp = 14, h = H - B - Tp, w = W - L - 10,
        X = i => L + i * w / (pts.length - 1), Y = v => Tp + h - (v - lo) / (hi - lo) * h; let s = '';
      for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); s += `<line x1="${L}" x2="${W}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,0.08)"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>` }
      const path = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join(' ');
      s += `<defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FBCE8" stop-opacity=".35"/><stop offset="1" stop-color="#8FBCE8" stop-opacity="0"/></linearGradient></defs>
 <path d="${path} L${X(pts.length - 1)} ${Tp + h} L${L} ${Tp + h}Z" fill="url(#lg)"/><path class="draw" d="${path}" fill="none" stroke="#8FBCE8" stroke-width="2.6" stroke-linejoin="round"/>`;
      pts.forEach((p, i) => {
        s += `<circle class="pt" cx="${X(i)}" cy="${Y(p.v)}" r="6" fill="#101216" stroke="#F5F7FA" stroke-width="3" data-tip="${p.label}\n${fmt(p.v)}"/>`;
        if (i % Math.ceil(pts.length / 8) === 0) s += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${p.label}</text>`
      });
      return `<svg viewBox="0 0 ${W} ${H}" width="100%">${s}</svg>`
    }
    function donut(seg, center) {
      const R = 62, C = 2 * Math.PI * R, tot = seg.reduce((a, b) => a + b.v, 0); let off = 0, s = '';
      seg.forEach(g => { const len = g.v / tot * C; s += `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${g.c}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)" data-tip="${g.n}: ${g.v}" style="transition:stroke-width .2s;cursor:pointer" onmouseover="this.setAttribute('stroke-width',26)" onmouseout="this.setAttribute('stroke-width',22)"/>`; off += len });
      return `<svg viewBox="0 0 180 180" width="190">${s}<text x="90" y="88" text-anchor="middle" style="font-size:28px;font-weight:700;fill:#FFFFFF">${center}</text><text x="90" y="108" text-anchor="middle">attendance</text></svg>`
    }
    const legend = seg => `<div class="justify-center mt-2 legend">${seg.map(g => `<span><i style="background:${g.c}"></i>${g.n} ${g.v}</span>`).join('')}</div>`;

    /* ---------- Views ---------- */
    const V = {};
    // HR + Admin: company-wide dashboard
    V.dashboard = () => {
      const REF = refDay(), s = dayStats(REF), prev = dayStats(DAYS[DAYS.indexOf(REF) - 1]), rate = pct(s.in, s.n), live = REF === TODAY;
      const dl = (a, b, inv) => { const d = a - b; return `<span class="${(d >= 0) !== !!inv ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)} vs previous day</span>` };
      const wk = DAYS.slice(-10).map(d => { const x = dayStats(d); return { label: D(d).split(' ').slice(0, 2).join(' '), p: x.p, l: x.l, rm: x.rm } });
      const tr = PAST.map(d => { const x = dayStats(d); return { label: D(d).slice(5), v: pct(x.in, x.n) } });
      const feed = records().filter(r => r.date === REF && r.inn != null && eById(r.emp)).sort((a, b) => b.inn - a.inn).slice(0, 6);
      const seg = [{ n: 'On time', v: s.p, c: '#16A36A' }, { n: 'Late', v: s.l, c: '#F4B740' }, { n: 'Remote', v: s.rm, c: '#36A3F7' }, { n: live ? 'Not in yet' : 'Absent', v: s.a, c: '#DC3545' }];
      return `<div class="mb-[18px] row between wrap"><div><h2 class="text-navy text-2xl font-bold">Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, ${esc(NAME.split(' ')[0])} 👋</h2>
 <p class="text-mute">Showing ${live ? 'today' : D(REF) + ' (no check-ins yet today)'} · ${today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
 ${NAV.some(n => n[0] === 'checkin') ? `<a class="btn" href="#checkin">${ic('nav')} Check in now</a>` : ''}</div>
 <div class="grid g4">${kpi('Checked in', s.in, 'c-navy', 'users', dl(s.in, prev.in))}${kpi('On time', s.p, 'c-ok', 'check', dl(s.p, prev.p))}
 ${kpi('Late arrivals', s.l, 'c-warn', 'clock', dl(s.l, prev.l, 1))}${kpi(live ? 'Not in yet' : 'Absent', s.a, 'c-bad', 'alert', dl(s.a, prev.a, 1))}</div>
 <div class="mt-5 grid g21"><div class="card"><div class="row between wrap"><div><h3>Daily attendance</h3><p class="sub">Last 10 working days</p></div>
 <div class="legend"><span><i class="bg-[#16A36A]"></i>On time</span><span><i class="bg-[#F4B740]"></i>Late</span><span><i class="bg-[#36A3F7]"></i>Remote</span></div></div>${stacked(wk, Math.max(EMP.length, 1))}</div>
 <div class="card"><h3>${live ? "Today's" : D(REF)} status</h3><p class="sub">${s.n} employees</p><div class="justify-center row">${s.n ? donut(seg, rate + '%') : ''}</div>${legend(seg)}</div></div>
 <div class="mt-5 grid g21"><div class="card"><h3>Attendance rate trend</h3><p class="sub">Share of employees checked in, last 30 days</p>${line(tr, 50, 100)}</div>
 <div class="card"><h3>Recent check-ins</h3><p class="sub">Verified by geofence</p>${feed.map(r => { const e = eById(r.emp); return `<div class="act">${av(e, 36)}<div class="flex-1"><b>${esc(e.name)}</b><small>${esc(place(r))}</small></div><div class="text-right"><b>${T(r.inn)}</b><br>${chip(r.status)}</div></div>` }).join('') || '<p class="sub">No check-ins yet.</p>'}</div></div>`
    };

    // Employee (and HR): personal summary
    V.summary = () => {
      const u = eById(ME), s = ustats(u), days = udays(u);
      const pts = days.filter(att).reverse().slice(-30).map(x => ({ label: D(x.date).slice(5), v: x.rec.inn }));
      const vs = pts.map(p => p.v), lo = Math.min(420, Math.floor(Math.min(...vs) / 60) * 60), hi = Math.max(660, Math.ceil(Math.max(...vs) / 60) * 60);
      const cnt = k => days.filter(x => x.rec && x.rec.status === k).length;
      const seg = [{ n: 'On time', v: cnt('present'), c: '#16A36A' }, { n: 'Late', v: cnt('late'), c: '#F4B740' }, { n: 'Remote', v: cnt('remote'), c: '#36A3F7' }, { n: 'Absent', v: s.absent, c: '#DC3545' }];
      return `<div class="mb-[18px] row between wrap"><div><h2 class="text-navy text-2xl font-bold">Hello, ${esc(NAME.split(' ')[0])} 👋</h2><p class="text-mute">Your attendance summary · last 30 working days</p></div>
 <a class="btn" href="#checkin">${ic('nav')} Check in / out</a></div>
 <div class="banner ${mine ? 'c-ok' : 'c-info'}">${ic(mine ? 'check' : 'clock')}<div><b>${mine ? 'Clocked in at ' + T(mine.inn) + (mine.out != null ? ' · out ' + T(mine.out) : '') : 'Not clocked in yet today'}</b>${mine ? STATUS[mine.status][0] + ' · ' + place(mine) : 'Open Check In / Out to verify your location and clock in.'}</div></div>
 <div class="grid g4">${kpi('Attendance rate', s.rate, 'c-info', 'chart', `${s.att} of ${s.n} days`, '%')}${kpi('On-time rate', s.punct, 'c-ok', 'check', 'of days attended', '%')}
 ${kpi('Late arrivals', s.late, 'c-warn', 'clock', `${s.lateMin} min in total`)}${kpi('Average hours / day', s.hrs.toFixed(1), 'c-navy', 'me', 'clock-in to clock-out', 'h')}</div>
 <div class="mt-5 grid g21"><div class="card"><h3>Clock-in times</h3><p class="sub">Your arrival time per day (grace period ends ${T(GRACE)})</p>${line(pts, lo, hi, '', v => T(Math.round(v)))}</div>
 <div class="card"><h3>Status breakdown</h3><p class="sub">${s.n} days</p><div class="justify-center row">${s.n ? donut(seg, s.rate + '%') : '<p class="sub">No history yet.</p>'}</div>${s.n ? legend(seg) : ''}</div></div>
 <div class="mt-5 card"><div class="row between"><div><h3>Recent days</h3><p class="sub">Your last five days</p></div><a class="btn ghost" href="#history">View all history</a></div>
 ${days.slice(0, 5).map(x => `<div class="act"><div class="flex-1"><b>${D(x.date)}</b><small>${place(x.rec)}</small></div><div class="text-right"><b>${T(x.rec?.inn)} – ${T(x.rec?.out)}</b><br>${stChip(stOf(x))}</div></div>`).join('') || '<p class="sub">No records yet.</p>'}</div>`
    };

    // Employee (and HR): full personal history
    let hf = '';
    const exportHist = () => csv('my-attendance', HIST_HEAD, udays(eById(ME)).filter(x => !hf || stOf(x) === hf).map(histCsv));
    V.history = () => {
      const rows = udays(eById(ME)).filter(x => !hf || stOf(x) === hf);
      return `<div class="card"><div class="row wrap between"><div><h3>My attendance history</h3><p class="sub">${rows.length} day${rows.length === 1 ? '' : 's'}</p></div>
 <div class="row wrap"><div class="field"><select onchange="hf=this.value;render()"><option value="">All statuses</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === hf ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
 <button class="btn ghost" onclick="exportHist()">${ic('dl')} Export CSV</button></div></div>${histTable(rows)}</div>`
    };

    let pos = null;
    const PRESETS = { ...(AREA?.mode === 'wfh' && { home: ['At home', 0, 20, 20] }), 'in1': ['At Headquarters', 1, 40, 30], 'in2': ['At Tech Park Branch', 2, -60, 50], 'edge': ['Just outside Headquarters', 1, 260, 90], 'far': ['Across town', 1, 3200, -2100] };
    function mapSvg(site, p) {
      const W = 420, H = 260, cx = W / 2, cy = H / 2; let dx = 0, dy = 0, d = 0;
      if (p) { dx = (p.lng - site.lng) * 111320 * Math.cos(site.lat * Math.PI / 180); dy = (p.lat - site.lat) * 110540; d = Math.hypot(dx, dy) }
      const sc = 100 / Math.max(site.r * 1.15, Math.min(d * 1.1, site.r * 8) || 0), r = site.r * sc, ok = d <= site.r;
      const ux = cx + Math.max(-190, Math.min(190, dx * sc)), uy = cy - Math.max(-115, Math.min(115, dy * sc));
      let g = ''; for (let i = 0; i < W; i += 30)g += `<line x1="${i}" x2="${i}" y1="0" y2="${H}" stroke="rgba(255,255,255,0.08)"/>`; for (let i = 0; i < H; i += 30)g += `<line y1="${i}" y2="${i}" x1="0" x2="${W}" stroke="rgba(255,255,255,0.08)"/>`;
      return `<svg class="map" viewBox="0 0 ${W} ${H}">${g}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ok || !p ? 'rgba(54,163,247,.18)' : 'rgba(220,53,69,.12)'}" stroke="${ok || !p ? '#2864A5' : '#DC3545'}" stroke-width="2" stroke-dasharray="6 5"/>
 <circle cx="${cx}" cy="${cy}" r="7" fill="#F5F7FA"/><text x="${cx}" y="${cy + 24}" text-anchor="middle" style="font-weight:600;fill:#C7D5E8">${esc(site.name)} · ${site.r} m</text>
 ${p ? `<line x1="${cx}" y1="${cy}" x2="${ux}" y2="${uy}" stroke="#173B67" stroke-opacity=".3" stroke-dasharray="3 4"/><circle cx="${ux}" cy="${uy}" r="16" fill="${ok ? '#16A36A' : '#DC3545'}" opacity=".25"><animate attributeName="r" values="8;18;8" dur="2s" repeatCount="indefinite"/></circle><circle cx="${ux}" cy="${uy}" r="8" fill="${ok ? '#16A36A' : '#DC3545'}" stroke="#fff" stroke-width="3"/>` : ''}</svg>`
    }
    function verdict() { if (!pos || AREA?.mode === 'off') return null; let best = null; (AREA ? [AREA] : SITES).forEach(s => { const d = haversine(pos.lat, pos.lng, s.lat, s.lng); if (!best || d < best.d) best = { s, d } }); return { ...best, ok: best.d <= best.s.r } }
    V.checkin = () => {
      const v = verdict(), site = v ? v.s : AREA && AREA.mode !== 'off' ? AREA : SITES[0], has = mine && mine.inn != null, done = mine && mine.out != null;
      return `<div class="grid g2"><div class="card"><div class="row between"><div><h3>Today's attendance</h3><p class="sub">${today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>${mine ? chip(mine.status) : '<span class="chip c-navy">Not checked in</span>'}</div>
 <div class="bigclock" id="bc">--:--:--</div>
 ${AREA ? `<div class="banner c-info">${ic('pin')}<div><b>${AREA.mode === 'off' ? 'Rest day' : AREA.mode === 'wfh' ? 'Work-from-home day' : 'Office day'}</b>${AREA.mode === 'off' ? 'Your schedule has no time in today.' : 'Today you can time in only within ' + AREA.r + ' m of ' + (AREA.mode === 'wfh' ? 'your registered home' : esc(AREA.name)) + '.'}</div></div>` : ''}
 <div class="steps"><div><b>${T(mine?.inn)}</b>Clock in</div><div><b>${T(mine?.out)}</b>Clock out</div><div><b>${mine && mine.out ? ((mine.out - mine.inn) / 60).toFixed(1) + 'h' : '—'}</b>Hours</div></div>
 <div id="verdict">${v ? (v.ok ? `<div class="banner c-ok">${ic('check')}<div><b>Location verified</b>You are ${Math.round(v.d)} m from ${esc(v.s.name)} (limit ${v.s.r} m).</div></div>`
          : `<div class="banner c-bad">${ic('alert')}<div><b>Outside allowed area</b>You are ${v.d >= 1000 ? (v.d / 1000).toFixed(1) + ' km' : Math.round(v.d) + ' m'} from ${AREA ? '' : 'the nearest site, '}${esc(v.s.name)} (limit ${v.s.r} m).</div></div>`)
          : AREA?.mode === 'off' ? '' : `<div class="banner c-info">${ic('pin')}<div><b>Verify your location</b>Allow GPS access, or pick a demo position, to enable clocking in.</div></div>`}</div>
 <div id="devbox"></div>
 <div class="row wrap"><button class="btn ghost" onclick="detect()">${ic('nav')} Detect my location</button>
 ${ALLOW_SIM ? `<div class="field">${ic('pin')}<select id="sim" onchange="simulate(this.value)"><option value="">Simulate position…</option>${Object.entries(PRESETS).map(([k, x]) => `<option value="${k}">${x[0]}</option>`).join('')}</select></div>` : ''}</div>
 <div class="mt-[18px] row wrap"><button class="btn ok lg" ${v && v.ok && !has ? '' : 'disabled'} onclick="clock('in')">${ic('check')} Clock in</button>
 <button class="btn bad lg" ${has && !done ? '' : 'disabled'} onclick="clock('out')">${ic('x')} Clock out</button></div></div>
 <div class="card"><h3>Geofence map</h3><p class="sub">${pos ? `Source: ${pos.src}${pos.acc ? ' · accuracy ±' + Math.round(pos.acc) + ' m' : ''}` : 'Schematic view of the nearest authorised site'}</p>${mapSvg(site, pos)}
 <div class="mt-3 legend"><span><i class="bg-[#2864A5]"></i>Authorised radius</span><span><i class="bg-[#16A36A]"></i>You (inside)</span><span><i class="bg-[#DC3545]"></i>You (outside)</span></div></div></div>`};
    function detect() {
      if (!navigator.geolocation) return toast('Geolocation is not supported. Use a simulated position.', 'warn');
      toast('Requesting your location…', 'info');
      navigator.geolocation.getCurrentPosition(p => { pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, src: 'Device GPS' }; render() },
        e => toast('Location unavailable (' + esc(e.message) + '). Try a simulated position.', 'warn'), { enableHighAccuracy: true, timeout: 10000 })
    }
    function simulate(k) {
      if (!k) return; const [n, sid, dx, dy] = PRESETS[k], s = sid ? siteOf(sid) : AREA;
      pos = { lat: s.lat + dy / 110540, lng: s.lng + dx / (111320 * Math.cos(s.lat * Math.PI / 180)), src: 'Simulated — ' + n }; render()
    }
    async function clock(type, token) { // token is set when it comes from a scanned QR; returns the error message, if any
      if (type === 'in' && !token && !(verdict()?.ok)) return toast('Location not verified.', 'bad');
      let err;
      try { // the server re-checks the location (and, for QR, the token and the registered phone)
        const r = await api(token ? '/api/clock/qr' : '/api/clock/' + type, token ? { token, action: type, lat: pos.lat, lng: pos.lng, device: DEVICE, label: DEVICE_LABEL } : type === 'in' ? { lat: pos.lat, lng: pos.lng } : {});
        const i = ATT.findIndex(x => x.emp === ME && x.date === r.date); i < 0 ? ATT.push(r) : ATT[i] = r; mine = r;
        if (type === 'in') toast(r.status === 'late' ? 'Clocked in at ' + T(r.inn) + ' (late).' : 'Clocked in at ' + T(r.inn) + '. Have a great day!', r.status === 'late' ? 'warn' : 'ok');
        else toast('Clocked out at ' + T(r.out) + '. See you tomorrow!');
      } catch (e) { err = e.message; toast(esc(err), 'bad') }
      render(); return err
    }

    function qrClockIn(token) { // opened from a scanned QR: read GPS, then let the employee choose
      if (!navigator.geolocation) return toast('Geolocation is not supported on this device.', 'warn');
      toast('Verifying your location…', 'info');
      navigator.geolocation.getCurrentPosition(p => { pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, src: 'Device GPS' }; render(); qrChoose(token) },
        e => toast('Location unavailable (' + esc(e.message) + '). Allow location access, then scan again.', 'warn'), { enableHighAccuracy: true, timeout: 10000 })
    }
    function qrChoose(token) { // green Time in / red Time out, then a confirmation step
      const m = document.createElement('div'); m.className = 'modal';
      const show = h => m.innerHTML = `<div class="card">${h}</div>`, bt = (a, c, t) => `<button class="btn ${c} lg" data-a="${a}">${t}</button>`, approver = ROLE === 'hr' ? 'an admin' : 'HR';
      const pick = () => show(`<h3>Time in or out</h3><p class="sub">${esc(NAME)}</p><div class="row wrap">${bt('in', 'ok', ic('check') + ' Time in')}${bt('out', 'bad', ic('x') + ' Time out')}</div><div class="mt-3">${bt('x', 'ghost', 'Cancel')}</div>`);
      m.onclick = async e => {
        const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
        if (a === 'x') return m.remove();
        if (a === 'back') return pick();
        if (a === 'chk') { m.remove(); return location.hash = '#checkin' }
        if (a === 'reg') {
          try { await api('/api/devices/request', { device: DEVICE, label: DEVICE_LABEL }); show(`<h3>Request sent</h3><p class="sub">Wait for ${approver} to approve this phone, then scan again.</p>${bt('x', 'ghost', 'Close')}`) }
          catch (err) { toast(esc(err.message), 'bad') }
          return
        }
        if (a === 'in' || a === 'out') return show(`<h3>Confirm time ${a}?</h3><p class="sub">Time ${a} now.</p><div class="row wrap">${bt('go-' + a, a === 'in' ? 'ok' : 'bad', ic('check') + ' Confirm')}${bt('back', 'ghost', 'Back')}</div>`);
        const err = await clock(a.slice(3), token); // go-in / go-out
        if (!err) return m.remove();
        const unknown = /not recognized/.test(err), st = unknown ? await devStatus().catch(() => ({ total: 1 })) : null;
        show(`<h3>Could not time ${a.slice(3)}</h3><p class="sub">${esc(err)}</p><div class="row wrap">${unknown ? bt('reg', st.total ? 'ghost' : 'ok', ic('plus') + ' Register this device') : ''}${unknown ? bt('chk', 'ghost', ic('nav') + ' Check In / Out page') : ''}${bt('x', 'ghost', 'Close')}</div>`)
      };
      pick(); document.body.append(m)
    }

    // This phone's registration status. total = how many phones the account has ever asked for (0 means first time).
    const devStatus = () => api('/api/devices/status?device=' + encodeURIComponent(DEVICE));
    async function regDevice() {
      try { await api('/api/devices/request', { device: DEVICE, label: DEVICE_LABEL }); toast('Request sent. Wait for ' + (ROLE === 'hr' ? 'an admin' : 'HR') + ' to approve this phone.') }
      catch (e) { toast(esc(e.message), 'bad') }
      loadDevBox()
    }
    async function loadDevBox() { // fills the phone card on the Check In / Out page
      const b = $('#devbox'); if (!b) return;
      try {
        const d = await devStatus(), by = ROLE === 'hr' ? 'An admin' : 'HR';
        if ($('#devbox') !== b) return; // page changed while loading
        b.innerHTML = d.status === 'approved' ? `<div class="banner c-ok">${ic('check')}<div><b>This phone is registered</b>You can time in and out by scanning the QR code.</div></div>`
          : d.status === 'pending' ? `<div class="banner c-info">${ic('clock')}<div><b>Waiting for approval</b>${by} must approve this phone before you can use the QR code.</div></div>`
          : `<div class="banner c-info">${ic('pin')}<div><b>This phone is not registered</b>Register it to time in and out by scanning the QR code.</div></div>
 <button class="btn ${d.total ? 'ghost' : 'ok'}" onclick="regDevice()">${ic('plus')} Register this device</button>`
      } catch { }
    }

    // HR + Admin: every employee's clock-ins with date, time and lateness
    let rf = { from: DAYS[Math.max(0, DAYS.length - 7)], to: TODAY, dept: '', st: '', q: '' };
    const recRows = () => { const q = rf.q.toLowerCase(); return records().filter(r => { const e = eById(r.emp); return e && e.role !== 'admin' && (!rf.from || r.date >= rf.from) && (!rf.to || r.date <= rf.to) && (!rf.dept || e.dept === rf.dept) && (!rf.st || r.status === rf.st) && (!q || e.name.toLowerCase().includes(q)) }).sort((a, b) => b.date.localeCompare(a.date) || (b.inn ?? -1) - (a.inn ?? -1)) };
    V.records = () => `<div class="card"><div class="row wrap">
 <div class="field"><input type="date" id="rf-from" value="${rf.from}" aria-label="From"></div><div class="field"><input type="date" id="rf-to" value="${rf.to}" aria-label="To"></div>
 <div class="field"><select id="rf-dept"><option value="">All departments</option>${[...new Set(EMP.map(e => e.dept))].map(d => `<option ${d === rf.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
 <div class="field"><select id="rf-st"><option value="">All statuses</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === rf.st ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
 <div class="field">${ic('search')}<input id="rf-q" placeholder="Search employee…" value="${esc(rf.q)}"></div>
 <div class="sp"></div><button class="btn ghost" onclick="exportRecs()">${ic('dl')} Export CSV</button></div>
 <p class="sub mt-3" id="rf-n"></p>
 <div class="tw"><table><thead><tr><th>Employee</th><th>Date</th><th>Clock in</th><th>Clock out</th><th>Hours</th><th>Location</th><th>Status</th><th>Late by</th></tr></thead><tbody id="rf-body"></tbody></table></div></div>`;
    function fillRecs() {
      const rows = recRows();
      $('#rf-n').textContent = `${rows.length} record${rows.length === 1 ? '' : 's'}${rows.length > 300 ? ' · showing the first 300, export for all' : ''}`;
      $('#rf-body').innerHTML = rows.slice(0, 300).map(r => { const e = eById(r.emp); return `<tr><td><div class="who">${av(e, 32)}<div><b>${esc(e.name)}</b><small>${esc(e.dept)}</small></div></div></td><td>${D(r.date)}</td><td>${T(r.inn)}</td><td>${T(r.out)}</td><td>${hrsOf(r)}</td><td>${esc(place(r))}</td><td>${chip(r.status)}</td><td>${lateBy(r)}</td></tr>` }).join('') || '<tr><td colspan="8">No records match these filters.</td></tr>'
    }
    function bindRecords() {
      [['from', 'rf-from'], ['to', 'rf-to'], ['dept', 'rf-dept'], ['st', 'rf-st'], ['q', 'rf-q']].forEach(([k, id]) => $('#' + id).addEventListener('input', e => { rf[k] = e.target.value; fillRecs() }));
      fillRecs()
    }
    const exportRecs = () => csv('attendance', ['Employee', 'Department', 'Date', 'Clock in', 'Clock out', 'Hours', 'Location', 'Status', 'Late (min)'],
      recRows().map(r => { const e = eById(r.emp); return [e.name, e.dept, r.date, T(r.inn), T(r.out), hrsOf(r), place(r), STATUS[r.status][0], r.status === 'late' ? r.inn - GRACE : 0] }));

    // HR: add users (employee role only). Admin: add users and assign any role.
    let uf = { title: '', dept: '', site: '', role: '' };
    V.employees = () => {
      const admin = ROLE === 'admin', base = ALL.filter(u => admin || u.role !== 'admin'),
        list = base.filter(u => (!uf.title || u.title === uf.title) && (!uf.dept || u.dept === uf.dept) && (!uf.site || u.site === +uf.site) && (!uf.role || u.role === uf.role)),
        uniq = k => [...new Set(base.map(u => u[k]))].sort().map(v => [v, v]),
        sel = (k, all, opts) => `<div class="field"><select onchange="uf.${k}=this.value;render()"><option value="">${all}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === uf[k] ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
      return `<div class="card"><div class="row wrap between"><div><h3>${admin ? 'Users & roles' : 'Employees'}</h3><p class="sub">${list.length} of ${base.length} accounts${admin ? ' · only admins can grant the HR and admin roles' : ''}</p></div>
 <button class="btn" onclick="userForm()">${ic('plus')} Add user</button></div>
 <div class="row wrap mb-[18px]">${sel('title', 'All job titles', uniq('title'))}${sel('dept', 'All departments', uniq('dept'))}${sel('site', 'All sites', SITES.map(s => [s.id, s.name]))}${sel('role', 'All roles', Object.entries(ROLES).filter(([k]) => admin || k !== 'admin'))}
 ${Object.values(uf).some(Boolean) ? `<button class="btn ghost" onclick="uf={title:'',dept:'',site:'',role:''};render()">${ic('x')} Clear</button>` : ''}</div>
 <div class="tw"><table><thead><tr><th>User</th><th>Job title</th><th>Department</th><th>Site</th><th>Work setup</th><th>System role</th><th></th></tr></thead><tbody>${list.map(u => `<tr><td><div class="who">${av(u, 36)}<div><b>${esc(u.name)}</b><small>${esc(u.email)}</small></div></div></td><td>${esc(u.title)}</td><td>${esc(u.dept)}</td><td>${esc(siteOf(u.site)?.name || '—')}</td>
 <td>${u.role === 'admin' ? '—' : `<span class="chip ${u.arrangement === 'hybrid' ? 'c-info' : 'c-navy'}">${u.arrangement === 'hybrid' ? 'Hybrid' : 'Onsite'}</span><small style="display:block">${esc(setupText(u))}</small>`}</td>
 <td>${admin ? `<div class="field sm"><select ${u.id === ME ? 'disabled title="You cannot change your own role"' : ''} onchange="setRole(${u.id},this.value)">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : roleChip(u.role)}</td>
 <td>${u.id !== ME && (admin || u.role === 'employee') ? `<div class="row wrap">${u.role === 'admin' ? '' : `<button class="btn ghost" onclick="setupForm(${u.id})">${ic('pin')} Work setup</button>`}<button class="btn ghost" onclick="resetPw(${u.id})">${ic('key')} Reset password</button><button class="btn ghost" onclick="delUser(${u.id})">${ic('x')} Delete</button></div>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">No users match these filters.</td></tr>'}</tbody></table></div></div>`
    };
    function userForm() {
      const admin = ROLE === 'admin', m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      const f = (l, h) => `<label>${l}</label><div class="field">${h}</div>`;
      m.innerHTML = `<form class="card" onsubmit="addUser(event)" autocomplete="off"><h3>Add user</h3><p class="sub">Creates a login for this person.</p>
 ${f('Full name', '<input name="name" required maxlength="60" placeholder="Jane Tan">')}${f('Work email', '<input name="email" type="email" required placeholder="jane@company.com">')}
 ${f('Temporary password (they must change it at first sign in)', '<input name="password" type="text" required minlength="8" placeholder="At least 8 characters">')}${f('Job title', '<input name="title" required maxlength="60" placeholder="e.g. Sales Executive">')}
 ${f('Department', `<select name="dept">${DEPTS.map(d => `<option>${d}</option>`).join('')}</select>`)}${f('Work site', `<select name="site">${SITES.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>`)}
 ${f('System role', `<select name="role" ${admin ? '' : 'disabled'}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`)}
 ${admin ? '' : '<p class="sub mt-1">HR can create employee accounts. Only an admin can grant HR or admin roles.</p>'}
 <label><input type="checkbox" name="regdev" style="margin-right:8px"> Register this device for the new user</label>
 <div class="row mt-3"><button class="btn" type="submit">${ic('check')} Create user</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      document.body.append(m)
    }
    async function addUser(e) {
      e.preventDefault(); const f = new FormData(e.target), v = k => String(f.get(k) || '').trim(), pw = String(f.get('password') || '');
      const body = { name: v('name'), email: v('email').toLowerCase(), password: pw, title: v('title'), dept: v('dept'), site: +v('site'), role: v('role'), ...(f.get('regdev') && { device: DEVICE, label: DEVICE_LABEL }) };
      if (pw.length < 8) return toast('Password needs at least 8 characters.', 'warn');
      try { // the server validates everything again and forces the employee role for HR
        const u = await api('/api/users', body); USERS.push(u); refreshEmp();
        e.target.closest('.modal').remove(); toast(`${esc(u.name)} added as ${ROLES[u.role]}.`); render()
      } catch (err) { toast(esc(err.message), 'bad') }
    }
    async function setRole(id, role) {
      const u = USERS.find(x => x.id === id);
      if (ROLE !== 'admin' || id === ME || !u || !ROLES[role]) return render();
      try { Object.assign(u, await api('/api/users/' + id + '/role', { role }, 'PATCH')); refreshEmp(); toast(`${esc(u.name)} is now ${ROLES[role]}.`) }
      catch (e) { toast(esc(e.message), 'bad') }
      render()
    }

    function delUser(id) {
      const u = USERS.find(x => x.id === id); if (!u) return;
      const m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      m.innerHTML = `<form class="card" autocomplete="off"><h3>Delete ${esc(u.name)}?</h3><p class="sub">They will no longer be able to sign in. Enter your password to confirm.</p>
 <div class="field"><input name="password" type="password" required placeholder="Your password" autocomplete="current-password"></div>
 <div class="row mt-3"><button class="btn bad" type="submit">${ic('x')} Delete user</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      m.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        try { await api('/api/users/' + id, { password: new FormData(e.target).get('password') }, 'DELETE'); USERS.splice(USERS.indexOf(u), 1); refreshEmp(); m.remove(); toast(`${esc(u.name)} deleted.`); render() }
        catch (err) { toast(esc(err.message), 'bad') }
      };
      document.body.append(m); m.querySelector('input').focus()
    }

    function resetPw(id) {
      const u = USERS.find(x => x.id === id); if (!u) return;
      const m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m && !m.dataset.shown) m.remove() };
      m.innerHTML = `<form class="card" autocomplete="off"><h3>Reset password for ${esc(u.name)}</h3><p class="sub">A temporary password is generated. They are signed out and must choose a new one at next sign in.</p>
 <label>Your password</label><div class="field"><input name="password" type="password" required placeholder="Confirm with your own password" autocomplete="current-password"></div>
 <div class="row mt-3"><button class="btn" type="submit">${ic('key')} Generate temporary password</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      m.querySelector('form').onsubmit = async e => {
        e.preventDefault(); const f = new FormData(e.target), b = e.target.querySelector('[type=submit]'); b.disabled = true;
        try {
          const { temporaryPassword: temp } = await api('/api/users/' + id + '/password', { password: f.get('password') });
          u.mustChange = true; m.dataset.shown = 1; // a stray click outside must not lose it
          m.innerHTML = `<div class="card"><h3>Temporary password for ${esc(u.name)}</h3><p class="sub">Copy it now and give it to them privately. It is shown only once.</p>
 <div class="field"><input id="temp" readonly value="${esc(temp)}" style="font-family:monospace;font-size:18px"></div>
 <div class="row mt-3"><button class="btn" id="copy">${ic('check')} Copy</button><button class="btn ghost" onclick="this.closest('.modal').remove()">Done</button></div></div>`;
          m.querySelector('#copy').onclick = () => { m.querySelector('#temp').select(); navigator.clipboard?.writeText(temp).then(() => toast('Copied.'), () => toast('Press Ctrl+C to copy.', 'warn')) || toast('Press Ctrl+C to copy.', 'warn') };
        }
        catch (err) { b.disabled = false; toast(esc(err.message), 'bad') }
      };
      document.body.append(m); m.querySelector('input').focus()
    }

    // HR + Admin: onsite or hybrid, and for hybrid the office, home area and weekly schedule
    function setupForm(id) {
      const u = USERS.find(x => x.id === id); if (!u) return;
      const m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      const f = (l, h) => `<label>${l}</label><div class="field">${h}</div>`, sch = u.schedule || 'oooooxx';
      const opt = (v, t, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`;
      m.innerHTML = `<form class="card" autocomplete="off"><h3>Work setup · ${esc(u.name)}</h3><p class="sub">Onsite staff can time in at any authorised site. Hybrid staff can time in only where the schedule says for that day.</p>
 ${f('Category', `<select name="arrangement">${opt('onsite', 'Onsite', u.arrangement)}${opt('hybrid', 'Hybrid', u.arrangement)}</select>`)}
 <fieldset id="hy" style="border:0;padding:0">
 ${f('Office for onsite days', `<select name="site">${SITES.map(s => opt(s.id, esc(s.name), u.site)).join('')}</select>`)}
 ${DOW.map((d, i) => f(d, `<select name="d${i}">${opt('o', DAY_NAME.o, sch[i])}${opt('h', DAY_NAME.h, sch[i])}${i > 4 ? opt('x', DAY_NAME.x, sch[i]) : ''}</select>`)).join('')}
 ${f('Home address', `<input name="homeAddr" required maxlength="120" value="${esc(u.homeAddr)}">`)}
 ${f('Home latitude', `<input name="homeLat" type="number" step="any" min="-90" max="90" required value="${u.homeLat ?? ''}">`)}${f('Home longitude', `<input name="homeLng" type="number" step="any" min="-180" max="180" required value="${u.homeLng ?? ''}">`)}
 <p class="sub mt-1">In Google Maps, right-click the home and click the two numbers to copy them.</p>
 ${f('Home radius (m, 50–500)', `<input name="homeRadius" type="number" min="50" max="500" step="10" required value="${u.homeRadius ?? 150}">`)}
 </fieldset>
 <div class="row mt-3"><button class="btn" type="submit">${ic('check')} Save</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      const form = m.querySelector('form'), el = k => form.elements[k], hy = m.querySelector('#hy');
      const show = () => { const on = el('arrangement').value === 'hybrid'; hy.disabled = !on; hy.style.display = on ? '' : 'none' };
      el('arrangement').addEventListener('change', show); show();
      // Pasting "1.3521, 103.8198" into latitude fills both fields
      el('homeLat').addEventListener('paste', e => { const p = e.clipboardData.getData('text').match(/^\s*\(?(-?[\d.]+)\s*,\s*(-?[\d.]+)\)?\s*$/); if (p) { e.preventDefault(); el('homeLat').value = p[1]; el('homeLng').value = p[2] } });
      form.onsubmit = async e => {
        e.preventDefault();
        const body = el('arrangement').value === 'onsite' ? { arrangement: 'onsite' } : {
          arrangement: 'hybrid', site: +el('site').value, schedule: DOW.map((_, i) => el('d' + i).value).join(''),
          homeAddr: el('homeAddr').value.trim(), homeLat: +el('homeLat').value, homeLng: +el('homeLng').value, homeRadius: +el('homeRadius').value
        };
        try { Object.assign(u, await api('/api/users/' + id + '/arrangement', body, 'PUT')); refreshEmp(); m.remove(); toast(`Work setup saved for ${esc(u.name)}.`); render() }
        catch (err) { toast(esc(err.message), 'bad') }
      };
      document.body.append(m)
    }

    // Admin only
    V.locations = () => `<div class="row between wrap mb-[18px]"><p class="text-mute">${SITES.length} authorised site${SITES.length === 1 ? '' : 's'}</p><button class="btn" onclick="siteForm(-1)">${ic('pin')} Add location</button></div>
 <div class="grid g3">${SITES.map((s, i) => `<div class="card hover"><div class="row between"><div><h3>${esc(s.name)}</h3><p class="!m-0 sub">${esc(s.addr)}</p></div><span class="chip c-ok">Active</span></div>
 <div class="my-3.5">${mapSvg(s, null)}</div><div class="row between"><span class="!m-0 sub">Allowed radius</span><b id="r${s.id}">${s.r} m</b></div>
 <input type="range" min="50" max="500" step="10" value="${s.r}" oninput="SITES[${i}].r=+this.value;$('#r${s.id}').textContent=this.value+' m'" onchange="saveRadius(${i})">
 <div class="row between mt-2"><p class="!m-0 sub">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)} · ${EMP.filter(e => e.site === s.id).length} assigned</p><button class="btn ghost" onclick="siteForm(${i})">${ic('pin')} Set location</button></div></div>`).join('')}</div>`;

    function siteForm(i) {
      const s = SITES[i] || { name: '', addr: '', lat: '', lng: '', r: 150 }, m = document.createElement('div');
      m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      const f = (l, h) => `<label>${l}</label><div class="field">${h}</div>`;
      m.innerHTML = `<form class="card" autocomplete="off"><h3>${i < 0 ? 'Add location' : 'Set location'}</h3><p class="sub">Staff can only clock in within the radius of a site.</p>
 ${f('Site name', `<input name="name" required maxlength="60" value="${esc(s.name)}" placeholder="Headquarters">`)}${f('Address', `<input name="addr" required maxlength="120" value="${esc(s.addr)}" placeholder="Street, city">`)}
 ${f('Latitude', `<input name="lat" type="number" step="any" min="-90" max="90" required value="${s.lat}">`)}${f('Longitude', `<input name="lng" type="number" step="any" min="-180" max="180" required value="${s.lng}">`)}
 ${f('Radius (m, 50–500)', `<input name="radius" type="number" min="50" max="500" step="10" required value="${s.r}">`)}
 <button type="button" class="btn ghost mt-3" id="usegps">${ic('nav')} Use my current location</button>
 <div class="row mt-3"><button class="btn" type="submit">${ic('check')} Save</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      const form = m.querySelector('form'), el = k => form.elements[k];
      m.querySelector('#usegps').onclick = () => navigator.geolocation
        ? navigator.geolocation.getCurrentPosition(p => { el('lat').value = p.coords.latitude.toFixed(6); el('lng').value = p.coords.longitude.toFixed(6) }, e => toast('Location unavailable (' + esc(e.message) + ').', 'warn'), { enableHighAccuracy: true, timeout: 10000 })
        : toast('Geolocation is not supported.', 'warn');
      form.onsubmit = async e => {
        e.preventDefault();
        const v = k => el(k).value.trim(), body = { name: v('name'), addr: v('addr'), lat: +v('lat'), lng: +v('lng'), radius: +v('radius') };
        try {
          const r = i < 0 ? await api('/api/sites', body) : await api('/api/sites/' + s.id, body, 'PUT');
          i < 0 ? SITES.push(r) : (SITES[i] = r);
          $('#siteCount').textContent = SITES.length; m.remove(); toast(`${esc(r.name)} saved.`); render()
        } catch (err) { toast(esc(err.message), 'bad') }
      };
      document.body.append(m)
    }

    async function saveRadius(i) {
      try { await api('/api/sites/' + SITES[i].id, { radius: SITES[i].r }, 'PATCH'); toast(SITES[i].name + ' radius updated.') } catch (e) { toast(esc(e.message), 'bad') }
      render()
    }

    // HR + Admin: reports by department, late arrivals, tardiness and user
    let rp = { tab: 'dept', days: 30, user: null };
    function repData() {
      const us = EMP.map(e => ({ e, s: ustats(e, rp.days) }));
      if (rp.tab === 'dept') return {
        head: ['Department', 'Headcount', 'Attendance', 'On time', 'Late arrivals', 'Minutes late'],
        rows: [...new Set(EMP.map(e => e.dept))].map(d => { const g = us.filter(x => x.e.dept === d), k = f => g.reduce((s, x) => s + x.s[f], 0); return [d, g.length, pct(k('att'), k('n')) + '%', pct(k('ontime'), k('att')) + '%', k('late'), k('lateMin')] })
      };
      if (rp.tab === 'late') return {
        head: ['Employee', 'Department', 'Late arrivals', 'Share of days attended'],
        rows: us.filter(x => x.s.late).sort((a, b) => b.s.late - a.s.late).map(x => [x.e.name, x.e.dept, x.s.late, pct(x.s.late, x.s.att) + '%'])
      };
      if (rp.tab === 'tardy') return {
        head: ['Employee', 'Department', 'Total minutes late', 'Avg per late arrival', 'Worst day (min)', 'Avg clock-in'],
        rows: us.filter(x => x.s.late).sort((a, b) => b.s.lateMin - a.s.lateMin).map(x => [x.e.name, x.e.dept, x.s.lateMin, Math.round(x.s.lateMin / x.s.late), x.s.worst, T(x.s.avgIn)])
      };
      return null
    }
    function exportRep() {
      if (rp.tab === 'user') { const u = eById(rp.user); return u && csv('attendance-' + u.name.replace(/\W+/g, '-').toLowerCase(), HIST_HEAD, udays(u).slice(0, rp.days).map(histCsv)) }
      const d = repData(); csv('report-' + rp.tab, d.head, d.rows)
    }
    V.reports = () => {
      const tabs = [['dept', 'By department'], ['late', 'Late arrivals'], ['tardy', 'Tardiness'], ['user', 'By user']];
      if (!eById(rp.user) || eById(rp.user).role === 'admin') rp.user = EMP[0]?.id;
      const d = repData(), u = eById(rp.user), s = u && ustats(u, rp.days);
      return `<div class="row wrap between mb-[18px]"><div class="row wrap">${tabs.map(([k, l]) => `<button class="btn ${rp.tab === k ? '' : 'ghost'}" onclick="rp.tab='${k}';render()">${l}</button>`).join('')}</div>
 <div class="row wrap">${rp.tab === 'user' ? `<div class="field">${ic('users')}<select onchange="rp.user=+this.value;render()">${EMP.map(e => `<option value="${e.id}" ${e.id === rp.user ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>` : ''}
 <div class="field"><select onchange="rp.days=+this.value;render()">${[7, 14, 30].map(n => `<option value="${n}" ${n === rp.days ? 'selected' : ''}>Last ${n} working days</option>`).join('')}</select></div>
 <button class="btn ghost" onclick="exportRep()">${ic('dl')} Export CSV</button></div></div>
 ${d ? `<div class="card"><h3>${tabs.find(t => t[0] === rp.tab)[1]}</h3><p class="sub">Last ${rp.days} working days · ${EMP.length} employees</p>${tbl(d.head, d.rows)}</div>`
          : !u ? '<div class="card">No employees yet.</div>' : `<div class="grid g4">${kpi('Attendance', s.rate, 'c-info', 'chart', `${s.att} of ${s.n} days`, '%')}${kpi('On time', s.punct, 'c-ok', 'check', 'of days attended', '%')}${kpi('Late arrivals', s.late, 'c-warn', 'clock', `${s.lateMin} min in total`)}${kpi('Avg hours / day', s.hrs.toFixed(1), 'c-navy', 'me', '', 'h')}</div>
 <div class="mt-5 card"><h3>${esc(u.name)}</h3><p class="sub">${esc(u.title)} · ${esc(u.dept)}</p>${histTable(udays(u).slice(0, rp.days))}</div>`}`
    };

    // HR + Admin: phones allowed to confirm a QR sign in or sign out
    V.devices = () => `<div class="card"><div class="row wrap between"><div><h3>Registered phones</h3><p class="sub">Only approved phones can confirm a QR sign in or sign out. Employees ask to register their phone from the QR screen or the Check In page, and it appears here as pending. HR approves employees' phones; an admin approves HR's.</p></div>
 <button class="btn" onclick="devForm()">${ic('phone')} Register this device</button></div>
 <div class="tw"><table><thead><tr><th>Employee</th><th>Phone</th><th>Requested</th><th>Status</th><th></th></tr></thead><tbody id="dv-body"><tr><td colspan="5">Loading…</td></tr></tbody></table></div></div>`;
    function devForm() {
      const m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      const list = ALL.filter(u => u.id !== ME && (ROLE === 'admin' ? u.role !== 'admin' : u.role === 'employee'));
      m.innerHTML = `<form class="card" autocomplete="off"><h3>Register this device</h3><p class="sub">Registers the phone or browser you are using now for the person below, so they can confirm QR sign ins from it.</p>
 <label>Employee</label><div class="field"><select name="user">${list.map(u => `<option value="${u.id}">${esc(u.name)} · ${esc(u.dept)}</option>`).join('')}</select></div>
 <div class="row mt-3"><button class="btn" type="submit">${ic('check')} Register</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      m.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        try { await api('/api/devices', { user: +e.target.elements.user.value, device: DEVICE, label: DEVICE_LABEL }); m.remove(); toast('Device registered.'); loadDevices() }
        catch (err) { toast(esc(err.message), 'bad') }
      };
      document.body.append(m)
    }
    let DEVS = [];
    function renderDevRows() { // the Devices page table, when it is open
      const b = $('#dv-body'); if (!b) return;
      b.innerHTML = DEVS.map(d => `<tr><td><div class="who"><div><b>${esc(d.name)}</b><small>${esc(d.dept)} · ${ROLES[d.role]}</small></div></div></td><td>${esc(d.label)}</td><td>${esc(d.at)}</td>
 <td>${d.approved ? '<span class="chip c-ok">Approved</span>' : '<span class="chip c-warn">Pending</span>'}</td>
 <td>${d.user === ME ? '' : `<div class="row wrap">${d.approved ? '' : `<button class="btn ok" onclick="devSet(${d.id},1)">Approve</button>`}${ROLE === 'admin' ? `<button class="btn ghost" onclick="devEdit(${d.id})">Edit</button>` : ''}<button class="btn ghost" onclick="devSet(${d.id})">Remove</button></div>`}</td></tr>`).join('') || '<tr><td colspan="5">No phones yet.</td></tr>'
    }
    async function loadDevices(quiet) { // also the source of the bell: new pending phones raise a notification
      try {
        DEVS = await api('/api/devices');
        const now = new Set(DEVS.filter(d => !d.approved).map(d => d.id));
        if (pend) DEVS.filter(d => !d.approved && !pend.has(d.id)).forEach(d => { unread++; toast(`${esc(d.name)} registered a new phone (${esc(d.label)}). It is waiting for ${ROLE === 'admin' ? 'approval' : 'your approval'}.`, 'warn') });
        pend = now; renderDevRows(); bell()
      } catch (e) { if (!quiet) toast(esc(e.message), 'bad') }
    }

    /* ---------- Live updates and notifications (HR + Admin) ---------- */
    let pend = null, events = [], unread = 0; // pend = ids of phones waiting for approval at the last check (null before the first one)
    const curView = () => NAV.some(n => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : NAV[0][0];
    function bell() {
      const d = $('.icon-btn .dotb'); if (d) d.style.display = (pend && pend.size) || unread ? '' : 'none';
      notifFill()
    }
    function notifFill() {
      const p = $('#notif'); if (!p) return;
      if (ROLE === 'employee') return p.innerHTML = '<h3>Notifications</h3><p class="sub">You are all caught up.</p>';
      const wait = DEVS.filter(d => !d.approved);
      p.innerHTML = `<h3>Notifications</h3><h4>Phones waiting for approval · ${wait.length}</h4>
 ${wait.map(d => `<div class="nrow"><div class="flex-1"><b>${esc(d.name)}</b><small>${esc(d.label)} · ${esc(d.at)}${d.role === 'hr' ? ' · HR' : ''}</small></div><button class="btn ok" onclick="devSet(${d.id},1)">Approve</button></div>`).join('') || '<p class="sub">Nothing waiting.</p>'}
 <h4>Recent time in / out</h4>
 ${events.map(e => `<div class="nrow"><div class="flex-1"><b>${esc(e.name)}</b><small>Timed ${e.kind} at ${T(e.at)}${e.late ? ' · late' : ''}${e.where ? ' · ' + esc(e.where) : ''}</small></div></div>`).join('') || '<p class="sub">No activity yet.</p>'}`
    }
    function toggleNotif() {
      const old = $('#notif'); if (old) return old.remove();
      const p = document.createElement('div'); p.id = 'notif'; p.className = 'notif'; document.body.append(p);
      unread = 0; bell();
      const away = e => { if (!p.contains(e.target) && !e.target.closest('.icon-btn')) { p.remove(); document.removeEventListener('click', away) } };
      setTimeout(() => document.addEventListener('click', away))
    }
    async function loadToday() { // today's time in/out for all staff; refreshes whatever is on screen when something changed
      const rows = await api('/api/attendance?from=' + TODAY), sig = a => JSON.stringify(a.slice().sort((x, y) => x.emp - y.emp));
      const old = new Map(ATT.filter(r => r.date === TODAY).map(r => [r.emp, r]));
      if (sig(rows) === sig([...old.values()])) return;
      if (rows.some(r => !eById(r.emp))) { USERS.splice(0, USERS.length, ...await api('/api/users')); refreshEmp() } // someone new clocked in
      const fresh = [];
      rows.forEach(r => { const o = old.get(r.emp); if (!o) fresh.push([r, 'in']); else if (o.out == null && r.out != null) fresh.push([r, 'out']) });
      for (let i = ATT.length; i--;) if (ATT[i].date === TODAY) ATT.splice(i, 1);
      ATT.push(...rows); mine = recOf(ME, TODAY);
      const evs = fresh.filter(([r]) => r.emp !== ME && eById(r.emp)), msg = ([r, kind]) => {
        const late = kind === 'in' && r.status === 'late'; events.unshift({ name: eById(r.emp).name, kind, late, at: kind === 'in' ? r.inn : r.out, where: whereOf(r) });
        if (evs.length <= 3) toast(`${esc(eById(r.emp).name)} timed ${kind} at ${T(kind === 'in' ? r.inn : r.out)}${late ? ' (late)' : ''}.`, late ? 'warn' : 'info')
      };
      evs.forEach(msg); if (evs.length > 3) toast(`${evs.length} employees timed in or out.`, 'info');
      events.length = Math.min(events.length, 15); unread += evs.length;
      const k = curView(); if (k === 'records') fillRecs(); else if (k === 'dashboard' || k === 'reports') render();
      bell()
    }
    function pollNow() { if (document.hidden) return; loadToday().catch(() => { }); loadDevices(true) }

    function devEdit(id) { // admin only
      const d = DEVS.find(x => x.id === id); if (!d) return;
      const m = document.createElement('div'); m.className = 'modal'; m.onclick = e => { if (e.target === m) m.remove() };
      m.innerHTML = `<form class="card" autocomplete="off"><h3>Edit device</h3><p class="sub">${esc(d.name)} · ${ROLES[d.role]}</p>
 <label>Device name</label><div class="field"><input name="label" required maxlength="80" value="${esc(d.label)}"></div>
 <label>Status</label><div class="field"><select name="approved"><option value="1" ${d.approved ? 'selected' : ''}>Approved</option><option value="0" ${d.approved ? '' : 'selected'}>Pending</option></select></div>
 <div class="row mt-3"><button class="btn" type="submit">${ic('check')} Save</button><button type="button" class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button></div></form>`;
      m.querySelector('form').onsubmit = async e => {
        e.preventDefault(); const f = new FormData(e.target);
        try { await api('/api/devices/' + id, { label: f.get('label'), approved: f.get('approved') === '1' }, 'PATCH'); m.remove(); toast('Device updated.'); loadDevices() }
        catch (err) { toast(esc(err.message), 'bad') }
      };
      document.body.append(m)
    }
    async function devSet(id, ok) { // ok: approve, otherwise remove
      try { await api('/api/devices/' + id, ok ? { approved: true } : undefined, ok ? 'PATCH' : 'DELETE') } catch (e) { toast(esc(e.message), 'bad') }
      loadDevices()
    }

    /* ---------- Custom dropdowns: every .field select becomes a rounded, animated list ---------- */
    function prettySelects() {
      document.querySelectorAll('.field select:not([data-pretty])').forEach(sel => {
        sel.dataset.pretty = 1; sel.style.display = 'none'; // the real select stays hidden and keeps the value and the onchange handlers
        const box = document.createElement('div'), btn = document.createElement('button'); let list;
        box.className = 'dd'; btn.type = 'button'; btn.className = 'dd-btn'; btn.disabled = sel.disabled; btn.title = sel.title; btn.setAttribute('aria-haspopup', 'listbox');
        const label = () => btn.innerHTML = `<span>${esc(sel.selectedOptions[0]?.textContent ?? '')}</span><i class="fa-solid fa-chevron-down"></i>`;
        const pick = i => { if (!sel.options[i] || i === sel.selectedIndex) return; sel.selectedIndex = i; label(); ['input', 'change'].forEach(t => sel.dispatchEvent(new Event(t, { bubbles: true }))) };
        const away = e => { if (!box.contains(e.target) && !list?.contains(e.target)) close() };
        const onScroll = e => { if (!list?.contains(e.target)) close() };
        function close() {
          if (!list) return; const l = list; list = null; box.classList.remove('open'); l.classList.remove('open'); setTimeout(() => l.remove(), 180);
          removeEventListener('scroll', onScroll, true); removeEventListener('resize', close); document.removeEventListener('click', away)
        }
        function open() {
          list = document.createElement('div'); list.className = 'dd-list'; list.setAttribute('role', 'listbox');
          list.innerHTML = [...sel.options].map((o, i) => `<div role="option" data-i="${i}" class="${i === sel.selectedIndex ? 'on' : ''}">${esc(o.textContent)}</div>`).join('');
          list.onclick = e => { const i = e.target.closest('[data-i]')?.dataset.i; if (i != null) { pick(+i); close() } };
          document.body.append(list);
          const r = btn.getBoundingClientRect(), hh = Math.min(list.scrollHeight, 260), flip = r.bottom + hh + 12 > innerHeight && r.top > hh;
          Object.assign(list.style, { left: r.left + 'px', minWidth: r.width + 'px', top: flip ? 'auto' : r.bottom + 6 + 'px', bottom: flip ? innerHeight - r.top + 6 + 'px' : 'auto' });
          list.classList.toggle('flip', flip); list.offsetHeight; list.classList.add('open'); box.classList.add('open');
          addEventListener('scroll', onScroll, true); addEventListener('resize', close); setTimeout(() => document.addEventListener('click', away))
        }
        btn.onclick = () => list ? close() : open();
        btn.onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); pick(sel.selectedIndex + d) } else if (e.key === 'Escape') close() };
        label(); box.append(btn); sel.after(box)
      })
    }
    new MutationObserver(prettySelects).observe(document.body, { childList: true, subtree: true }); prettySelects(); // also covers pages and pop-up forms built later

    /* ---------- Router ---------- */
    // [hash, menu label, icon, page title, roles allowed]; anything not listed for the current role is unreachable in the UI
    const NAV = [['dashboard', 'Dashboard', 'dash', 'Dashboard', ['hr', 'admin']], ['summary', 'My Summary', 'me', 'My Summary', ['employee', 'hr']],
    ['checkin', 'Check In / Out', 'clock', 'Check In / Out', ['employee', 'hr']], ['history', 'My History', 'list', 'My Attendance History', ['employee', 'hr']],
    ['records', 'Attendance', 'list', 'Attendance Records', ['hr', 'admin']], ['employees', ROLE === 'admin' ? 'Users & Roles' : 'Employees', 'users', ROLE === 'admin' ? 'Users & Roles' : 'Employees', ['hr', 'admin']],
    ['devices', 'Devices', 'phone', 'Registered Phones', ['hr', 'admin']],
    ['reports', 'Reports', 'chart', 'Reports & Analytics', ['hr', 'admin']], ['locations', 'Locations', 'pin', 'Authorised Locations', ['admin']]].filter(n => n[4].includes(ROLE));
    $('.burger').innerHTML = ic('menu'); $('.icon-btn').insertAdjacentHTML('afterbegin', ic('bell') + '<i class="dotb"></i>'); $('#siteCount').textContent = SITES.length;
    $('#uname').textContent = NAME; $('#urole').textContent = ROLES[ROLE] + (ME_USER?.title ? ' · ' + ME_USER.title : ''); $('#uini').textContent = NAME.split(' ').map(w => w[0]).join('').slice(0, 2);
    $('#nav').innerHTML = NAV.map(n => `<a href="#${n[0]}" data-v="${n[0]}">${ic(n[2])}${n[1]}</a>`).join('');
    function render() {
      const k = NAV.some(n => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : NAV[0][0], n = NAV.find(x => x[0] === k);
      document.body.classList.remove('menu'); document.title = `${n[3]} · SMARTTRACK`; $('#title').textContent = n[3];
      document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.v === k));
      $('#view').innerHTML = V[k](); $('#view').style.animation = 'none'; $('#view').offsetHeight; $('#view').style.animation = '';
      document.querySelectorAll('[data-to]').forEach(countUp); if (k === 'records') bindRecords(); if (k === 'devices') loadDevices(); if (k === 'checkin') loadDevBox(); tick()
    }
    function tick() { const n = new Date(), t = n.toLocaleTimeString('en-GB'); $('#topclock').innerHTML = ic('clock') + `<span>${t}</span>`; const b = $('#bc'); if (b) b.textContent = t }
    const qrTok = (location.hash.match(/^#qr=([\w.-]+)$/) || [])[1]; if (qrTok) history.replaceState(null, '', '#checkin');
    addEventListener('hashchange', render); setInterval(tick, 1000); render(); if (qrTok) qrClockIn(qrTok);
    bell(); if (ROLE !== 'employee') { loadDevices(true); setInterval(pollNow, 5000); document.addEventListener('visibilitychange', pollNow) } // HR + admin: live attendance and phone requests

  