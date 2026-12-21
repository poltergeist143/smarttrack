const $ = s => document.querySelector(s);
const read = () => JSON.parse(localStorage.getItem('smarttrack_auth') || sessionStorage.getItem('smarttrack_auth') || 'null');
if (read()) location.replace('index.html' + location.hash);

$('#yr').textContent = new Date().getFullYear();
const showErr = msg => {
    $('#err').innerHTML = msg
        ? `<div class="g-note err"><i class="fa-solid fa-triangle-exclamation"></i><div>${msg}</div></div>`
        : '';
};

$('#eye').onclick = () => {
    const pw = $('#pw');
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    $('#eye').innerHTML = `<i class="fa-solid fa-eye${show ? '-slash' : ''}"></i>`;
    $('#eye').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
};

$('#forgot').onclick = e => {
    e.preventDefault();
    showErr('Contact your HR administrator to reset your password.');
};

// 3D tilt, moving highlight and background parallax (desktop pointers only)
if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
    const card = $('#card');
    const root = document.documentElement.style;
    addEventListener('mousemove', e => {
        const x = e.clientX / innerWidth - 0.5;
        const y = e.clientY / innerHeight - 0.5;
        root.setProperty('--px', x.toFixed(3));
        root.setProperty('--py', y.toFixed(3));
        const r = card.getBoundingClientRect();
        card.style.setProperty('--rx', (-y * 5).toFixed(2) + 'deg');
        card.style.setProperty('--ry', (x * 6).toFixed(2) + 'deg');
        card.style.setProperty('--lx', (((e.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
        card.style.setProperty('--ly', (((e.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
    });
    document.addEventListener('mouseleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
    });
}

async function authenticate(email, password) {
    let r;
    try {
        r = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
    } catch {
        throw new Error('Connection error. Please try again.');
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || 'Invalid email or password.');
    return d;
}

$('#f').onsubmit = async e => {
    e.preventDefault();
    showErr('');
    const email = $('#email').value.trim();
    const password = $('#pw').value;
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return showErr('Enter a valid email address.');
    if (!password) return showErr('Enter your password.');

    const btn = $('#go');
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Signing in…';
    try {
        const u = await authenticate(email, password);
        const keep = $('#remember').checked;
        localStorage.removeItem('smarttrack_auth');
        sessionStorage.removeItem('smarttrack_auth');
        (keep ? localStorage : sessionStorage).setItem(
            'smarttrack_auth',
            JSON.stringify({ token: u.token, userId: u.userId, name: u.name, role: u.role, title: u.title })
        );
        location.replace('index.html' + location.hash);
    } catch (err) {
        showErr(err.message);
        btn.disabled = false;
        btn.innerHTML = label;
        $('#pw').select();
    }
};

// Rotating QR: the server issues a token that lasts 30–60 s; the code is redrawn as each one runs out.
let qrTimer, qrLeft = 0;
async function loadQr() {
    try {
        const d = await (await fetch('/api/qr', { cache: 'no-store' })).json();
        const code = qrcode(0, 'M'); code.addData(location.origin + '/index.html#qr=' + d.token); code.make();
        $('#qr').src = code.createDataURL(6); $('#qr').hidden = false; $('#qr-msg').hidden = true;
        qrLeft = Math.ceil(d.expires / 1000);
        clearTimeout(qrTimer); qrTimer = setTimeout(loadQr, d.expires + 250);
    } catch {
        $('#qr').hidden = true; $('#qr-msg').hidden = false; $('#qr-msg').textContent = 'QR unavailable. Retrying…';
        qrTimer = setTimeout(loadQr, 5000);
    }
}
setInterval(() => { if (qrLeft > 0) $('#qr-sec').textContent = --qrLeft; }, 1000);
loadQr();