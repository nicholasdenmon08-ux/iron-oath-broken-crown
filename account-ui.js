// Sign-in & security (P0, 2026-12-20): password sign-in, the one-time setup link, the character selection screen
// and account settings. Server side: login.js and docs/account-login.md. mobile.html provides window.ioAuth =
// {setToken(token, persistent), clearToken(), api, refresh, pollNotices, status(text)}. Notifications: notify-ui.js.
import {h, sheet, consequence} from './ui-kit.js';

const auth = () => window.ioAuth;
const field = (label, props = {}) => { const input = h('input', {class: 'ioAskInput', ...props}); return {input, row: h('label', {class: 'ioAuthField'}, h('span', {text: label}), input)}; };
const note = text => h('p', {class: 'ioNote', text});
const check = (label, checked = false) => { const input = h('input', {type: 'checkbox'}); input.checked = checked; return {input, row: h('label', {class: 'ioAuthCheck'}, input, ' ' + label)}; };
let styled = false;
function styles() {
  if (styled) return; styled = true;
  document.head.append(h('style', {text: `.ioAuthField{display:grid;gap:4px;margin:8px 0}.ioAuthField span{font-size:.85rem;color:#c9aa71}
.ioAuthCheck{display:flex;align-items:center;gap:8px;margin:8px 0;color:#d9c7a3}.ioAuthChars{display:grid;gap:8px;margin:6px 0}
.ioAuthSection{border-top:1px solid rgba(201,170,113,.2);margin-top:12px;padding-top:8px}.ioAuthSection h4{margin:4px 0;font-family:Georgia,serif;color:#f3e7cc}`}));
}
// POST without a session (sign-in and setup): no retries, so a rate limit is not spent twice.
async function post(path, body) {
  const r = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d.error || 'Request failed (' + r.status + ')');
  return d;
}

export async function signIn({login, password, persistent}) {
  const d = await post('/login', {login, password, persistent});
  auth().setToken(d.token, persistent);
  await afterSignIn(d.characters, persistent);
}

// Character selection screen: shown when a sign-in reaches more than one character.
export async function afterSignIn(characters, persistent) {
  auth().pollNotices?.();
  const living = (characters ?? []).filter(c => c.alive);
  if (living.length <= 1) return auth().refresh();
  await auth().refresh().catch(() => {});
  chooseCharacter(characters, persistent);
}
export function chooseCharacter(characters, persistent) {
  styles();
  const list = h('div', {class: 'ioAuthChars'});
  const box = sheet({title: 'Choose your character', kicker: 'Your characters', body: [note('Every character you hold is listed here. You can switch at any time from the account menu.'), list],
    actions: [{label: 'Close', close: true}]});
  for (const c of characters) {
    list.append(h('button', {type: 'button', class: 'ioKitChoice' + (c.current ? ' on' : '') + (c.alive ? '' : ' off'), disabled: !c.alive || null,
      onclick: async () => {
        if (c.current) return box.close();
        try { await switchTo(c, persistent); box.close(); } catch (e) { list.append(consequence({why: e.message})); }
      }}, h('strong', {text: c.name}), h('span', {class: 'ioKitChoiceText', text: c.current ? 'Playing now' : c.alive ? 'Play as ' + c.name : 'Deceased'})));
  }
}
async function switchTo(c, persistent) {
  const d = await auth().api('/account/switch', {accountId: c.accountId, characterId: c.id});
  auth().setToken(d.token, d.persistent ?? persistent);
  await auth().refresh();
}

function passwordPair() {
  const pw = field('Password (12 or more characters)', {type: 'password', autocomplete: 'new-password', minlength: 12, maxlength: 200});
  const again = field('Confirm password', {type: 'password', autocomplete: 'new-password'});
  const value = () => { if (pw.input.value !== again.input.value) throw Error('The passwords do not match'); if (pw.input.value.length < 12) throw Error('Password must be 12 to 200 characters'); return pw.input.value; };
  return {rows: [pw.row, again.row], value};
}

// One-time setup link (#setup=<token>), issued by the operator to restore access without a recovery key.
export function setupFromLink(token) {
  styles();
  const user = field('Username', {autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 32});
  const mail = field('Email (optional, private)', {type: 'email', autocomplete: 'email', maxlength: 254});
  const pw = passwordPair(), keep = check('Keep me signed in on this device');
  sheet({title: 'Set up your sign-in', kicker: 'One-time link', body: [
    note('Choose a username and password for your characters. This link works once and expires within a day. Your username and email are private and never shown to other players.'),
    user.row, mail.row, ...pw.rows, keep.row],
  actions: [{label: 'Cancel', close: true}, {label: 'Save and sign in', primary: true, run: async box => {
    const password = pw.value();
    const d = await post('/account/setup', {token, username: user.input.value.trim(), email: mail.input.value.trim() || undefined, password, persistent: keep.input.checked});
    auth().setToken(d.token, keep.input.checked); box.close();
    await afterSignIn(d.characters, keep.input.checked);
  }}]});
  setTimeout(() => user.input.focus(), 50);
}

// Account settings: characters, password, sign out everywhere, recovery key.
export async function openSettings() {
  styles();
  const v = await auth().api('/account/login');
  const body = [];
  if (v.username) body.push(note('Signed in as ' + v.username + (v.email ? ' (' + v.email + ')' : '') + '. Only you can see this.'));
  else if (v.hasLogin) body.push(note('This account has a password sign-in. Sign in with it to manage all your characters together.'));
  else body.push(note('Set a username and password so you can sign in on any device without your recovery key.'));

  if (v.characters.length > 1) {
    const list = h('div', {class: 'ioAuthChars'});
    for (const c of v.characters) list.append(h('button', {type: 'button', class: 'ioKitChoice' + (c.current ? ' on' : ''), disabled: c.current || !c.alive || null,
      onclick: async () => { try { await switchTo(c); box.close(); } catch (e) { list.append(consequence({why: e.message})); } }},
    h('strong', {text: c.name}), h('span', {class: 'ioKitChoiceText', text: c.current ? 'Playing now' : c.alive ? 'Switch to ' + c.name : 'Deceased'})));
    body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Your characters'}), list));
  }

  const pw = passwordPair();
  const user = field('Username', {autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 32});
  const mail = field('Email (optional, private)', {type: 'email', autocomplete: 'email', maxlength: 254});
  const current = field('Current password', {type: 'password', autocomplete: 'current-password'});
  const credMsg = h('div');
  const cred = h('div', {class: 'ioAuthSection'}, h('h4', {text: v.hasLogin ? 'Change password' : 'Set a password'}));
  if (!v.hasLogin) cred.append(user.row);
  if (!v.minor && !v.hasLogin) cred.append(mail.row);
  if (v.hasLogin) cred.append(current.row, note('Not needed within an hour of signing in with your recovery key.'));
  cred.append(...pw.rows, credMsg, h('button', {type: 'button', class: 'ioBtn primary', text: v.hasLogin ? 'Change password' : 'Save sign-in', onclick: async () => {
    credMsg.replaceChildren();
    try {
      const req = {password: pw.value()};
      if (!v.hasLogin) { req.username = user.input.value.trim(); if (mail.input.value.trim()) req.email = mail.input.value.trim(); }
      if (current.input.value) req.currentPassword = current.input.value;
      await auth().api('/account/credentials', req);
      credMsg.append(note(v.hasLogin ? 'Password changed. Your other devices have been signed out.' : 'Saved. You can now sign in with your username and password.'));
      for (const i of [current.input]) i.value = '';
    } catch (e) { credMsg.append(consequence({why: e.message})); }
  }}));
  body.push(cred);

  if (v.signedInWithPassword) {
    const key = field('Recovery key of another of your accounts', {type: 'password', autocomplete: 'off'}), linkMsg = h('div');
    body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Add another account'}), note('Have another character with its own recovery key? Link it here to manage it from this sign-in.'), key.row, linkMsg,
      h('button', {type: 'button', class: 'ioBtn', text: 'Link account', onclick: async () => {
        linkMsg.replaceChildren();
        try { const d = await auth().api('/account/link', {recoveryKey: key.input.value.trim()}); key.input.value = ''; linkMsg.append(note('Linked. Its recovery key was replaced; the new one is: ' + d.recoveryKey)); }
        catch (e) { linkMsg.append(consequence({why: e.message})); }
      }})));
  }
  if (v.signedInWithPassword && v.hasRecoveryKey) {
    const cur = field('Current password', {type: 'password', autocomplete: 'current-password'}), msg = h('div');
    body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Recovery key'}), note('Recovery keys are optional once you have a password. Removing it means only your password (or the operator) can restore access.'), cur.row, msg,
      h('button', {type: 'button', class: 'ioBtn', text: 'Remove recovery key', onclick: async () => {
        msg.replaceChildren();
        try { await auth().api('/account/recovery-key/remove', {currentPassword: cur.input.value}); cur.input.value = ''; msg.append(note('Recovery key removed.')); }
        catch (e) { msg.append(consequence({why: e.message})); }
      }})));
  }
  body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Notifications'}), note('Choose what reaches your devices, quiet hours and digests, and see what was delivered.'),
    h('button', {type: 'button', class: 'ioBtn', text: 'Notification settings', onclick: () => openNotifications().catch(e => import('./ui-kit.js').then(k => k.askConfirm(e.message, {title: 'Unavailable', confirmLabel: 'OK'})))})));
  body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Sign out everywhere'}), note('Ends every session of your characters on every device, including this one.'),
    h('button', {type: 'button', class: 'ioBtn', text: 'Sign out everywhere', onclick: async () => {
      try { await auth().api('/account/signout-all', {}); } catch {}
      auth().clearToken(); location.reload();
    }})));
  const box = sheet({title: 'Sign-in & security', kicker: 'Private', wide: true, body, actions: [{label: 'Close', close: true}]});
  return box;
}

// Characters on other accounts of the same sign-in, for the account menu.
export async function linkedCharacters() {
  try { const v = await auth().api('/account/login'); return v.characters; } catch { return []; }
}
export {switchTo};
// Notifications settings card (notify-ui.js, docs/notifications.md).
export async function openNotifications() { return (await import('./notify-ui.js?v=4')).openNotifications(); }
