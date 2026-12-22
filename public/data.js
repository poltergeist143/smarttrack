/* SMARTTRACK API client. The session token is saved by the login page (localStorage if "Remember me", else sessionStorage). */
const AUTH = JSON.parse(localStorage.getItem('smarttrack_auth') || sessionStorage.getItem('smarttrack_auth') || 'null') || {};
function logout() { localStorage.removeItem('smarttrack_auth'); sessionStorage.removeItem('smarttrack_auth'); location.replace('login.html') }
async function api(path, body, method) {
  let r;
  try {
    r = await fetch(path, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AUTH.token },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch { throw new Error('Cannot reach the server.') }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) logout();
  if (!r.ok) throw new Error(d.message || 'Request failed.');
  return d;
}

// Change-your-own-password dialog. forced = signed in with a temporary password, so it cannot be skipped.
function passwordForm(forced) {
  const m = document.createElement('div'); m.className = 'modal';
  const f = (label, name, auto) => `<label>${label}</label><div class="field"><input name="${name}" type="password" required ${name === 'current' ? '' : 'minlength="8"'} maxlength="72" autocomplete="${auto}"></div>`;
  m.innerHTML = `<form class="card"><h3>${forced ? 'Set a new password' : 'Change password'}</h3>
    <p class="sub">${forced ? 'You signed in with a temporary password. Choose your own to continue.' : 'You will stay signed in here. Other devices are signed out.'}</p>
    ${f(forced ? 'Temporary password' : 'Current password', 'current', 'current-password')}${f('New password (at least 8 characters)', 'newPassword', 'new-password')}${f('Repeat new password', 'repeat', 'new-password')}
    <p class="sub down" role="alert" style="margin-top:10px"></p>
    <div class="row"><button class="btn" type="submit">Save password</button><button type="button" class="btn ghost" data-x>${forced ? 'Sign out' : 'Cancel'}</button></div></form>`;
  const form = m.querySelector('form'), msg = m.querySelector('[role=alert]');
  m.querySelector('[data-x]').onclick = () => forced ? logout() : m.remove();
  form.onsubmit = async e => {
    e.preventDefault();
    const v = k => form.elements[k].value;
    if (v('newPassword') !== v('repeat')) return msg.textContent = 'The new passwords do not match.';
    try {
      const { token } = await api('/api/auth/password', { current: v('current'), newPassword: v('newPassword') });
      AUTH.token = token; // keep this session signed in, in whichever storage the login used
      (localStorage.getItem('smarttrack_auth') ? localStorage : sessionStorage).setItem('smarttrack_auth', JSON.stringify(AUTH));
      if (forced) return location.reload();
      m.remove(); if (typeof toast === 'function') toast('Password changed.');
    } catch (err) { msg.textContent = err.message }
  };
  document.body.append(m); form.elements.current.focus();
}

// Every password box gets an eye button to show or hide what was typed, including boxes in pop-ups created later.
function addEyes() {
  document.querySelectorAll('input[type=password]:not([data-eye])').forEach(input => {
    input.dataset.eye = 1;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'eye';
    const paint = () => {
      const shown = input.type === 'text';
      b.innerHTML = `<i class="fa-solid fa-eye${shown ? '-slash' : ''}"></i>`;
      b.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    };
    b.onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; paint() };
    paint(); input.after(b);
  });
}
new MutationObserver(addEyes).observe(document.body, { childList: true, subtree: true });
