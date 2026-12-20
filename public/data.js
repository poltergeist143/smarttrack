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
