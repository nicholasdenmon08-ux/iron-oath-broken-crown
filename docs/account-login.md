# Account sign-in and operator-assisted recovery (P0, 2026-12-20)

Players can now sign in with a **username (or email) and password**. Recovery keys still work but are optional.
One sign-in can hold several game accounts, so a player with more than one character (for example Delmont and the
McCray characters) manages them all from one place and picks one on a character selection screen.

Code: `login.js` (logic), routes in `server.js`, client in `account-ui.js` (with small hooks in `mobile.html` and
`nav-shell.js`), operator script `scripts/operator-login-setup.mjs`. Tests: `tests/login.test.js`,
`tests/account-login-http.test.js`.

## Design

* **Accounts are untouched.** Houses, inboxes, notices, blocks and billing are keyed by account id, so accounts are
  never merged or renamed. A *login* sits above them:
  `w.logins[loginId] = {id, username, email|null, password:{alg:'scrypt',N,r,p,salt,dk}, accounts:[…], lastAccount}`,
  with `account.loginId` pointing back. Character ids, possessions, armies, relationships, wealth, properties and
  histories are not touched by anything in this feature.
* **Nothing creates accounts or characters.** `/login`, `/account/setup` and the operator route only link existing
  accounts. `/join` and its private-alpha invitation rules are unchanged.
* **Sessions** are the existing `w.sessions[sha256(token)]` records, plus `login` and `persistent`. "Keep me signed in"
  gives a 30-day session stored in `localStorage` as well as `sessionStorage`; otherwise the session lasts one day and
  lives only in `sessionStorage`. Signing out clears both.
* **Switching** between accounts on the same login (`POST /account/switch`) revokes the current token and issues a
  new one for the target account. Only password/setup sessions may switch, and only to accounts linked to *their*
  login; a recovery-key session reaches only its own account.

### Routes

| Route | Who | Purpose |
|---|---|---|
| `POST /login {login, password, persistent}` | anyone | Sign in. 10 tries per IP per 15 min; 5 failures lock that name for 15 min. One generic error. |
| `POST /account/setup {token, username, email?, password, persistent}` | holder of a setup link | Create or reset the login for the accounts the link names. |
| `GET /account/login` | signed in | Own username, email, linked characters. |
| `POST /account/credentials` | signed in | Create a login for this account, or change the password (needs the current password, except within an hour of a recovery-key sign-in). Other sessions are revoked. |
| `POST /account/switch {accountId, characterId?}` | password session | Switch character across linked accounts. |
| `POST /account/signout-all` | signed in | End every session of every linked account. |
| `POST /account/link {recoveryKey}` | password session | Link another account you hold the recovery key for (the key is rotated). |
| `POST /account/recovery-key/remove {currentPassword}` | password session | Remove the recovery key (only once a password exists). |
| `POST /operator/alpha/login-setup {characters?, accounts?, relink?}` | operator | Mint a one-time setup link. |
| `GET /operator/alpha/accounts` | operator | Roster now includes characters, `hasLogin` and `username` (never email or hashes). |

## Security properties

* Passwords: scrypt (N=2^15, r=8, p=1, 16-byte random salt, 64-byte key), NFKC normalised, constant-time comparison,
  12–200 characters, not equal to the username. No new dependencies.
* Unknown usernames cost the same scrypt work and return the same error as wrong passwords, so usernames cannot be
  enumerated. Lockout is tracked per typed name whether or not it exists.
* Setup links: 64 random hex characters, stored only as a SHA-256 digest, single use, expire after 24 hours; a new link
  for the same account cancels the old one. The token travels in the URL **fragment** (`/#setup=…`), which browsers
  never send to the server or in `Referer`, and the page removes it from the address bar and history immediately.
* Using a setup link or changing a password revokes every other session of the affected accounts.
* Suspended accounts cannot sign in, switch or receive setup links.
* Usernames and emails are private: only the owner sees them (`GET /account/login`); the operator roster shows the
  username only. Email is refused for any login that includes a minor's account.
* `w.loginAudit` records setup issues, resets, password changes, links and sign-out-all, with account ids and the
  login id only — never passwords, hashes, tokens or emails.
* **Ownership verification.** Only someone holding `OPERATOR_SECRET` (set in Railway, which Nicholas controls) can
  mint a setup link, and the operator chooses which accounts it covers after checking the roster. That is the proof of
  ownership for operator-assisted recovery; no recovery key is needed.

## Steps for Nicholas (restoring Delmont and McCray)

After this version is deployed:

1. On your own computer, in the repository folder, run (paste the secret from Railway → the alpha service →
   Variables → `OPERATOR_SECRET`; it is read from the environment only and never printed):

   ```
   OPERATOR_SECRET='…' node scripts/operator-login-setup.mjs \
     --base https://iron-oath-broken-crown-production-3ae5b9d1.up.railway.app \
     --characters delmont,mccray
   ```

2. The script lists every account holding Delmont, McCray or a related character (for example `zen-mccray`,
   `korben-mccray`). Check they are yours. If another of your accounts is listed by a different id, run again with
   `--accounts delmont,mccray,<other id>`. Answer `y` to issue the link.
3. Open the printed link (`…/#setup=…`) in your browser within 24 hours. Choose a username, optionally an email, and a
   password of at least 12 characters; tick "Keep me signed in" on your own device.
4. You are signed in. The character selection screen lists every character on those accounts; switch at any time from
   the account menu (top right) or **Sign-in & security**.
5. From then on, sign in with "Return to your characters" → username/email and password. Your old recovery keys keep
   working until you remove them in **Sign-in & security** (optional).

If the accounts already belong to different sign-ins, the script stops; add `--relink` to move them onto one new
sign-in (this signs out the old one). To reset a forgotten password later, run the same command again.

## Password reset and the email limitation

There is no email-sending service in the alpha (adding one would be a new external service and expense, which needs
Nicholas's decision). So "reset password" currently means any of:

1. a signed-in password change (Sign-in & security);
2. signing in with the recovery key, then setting a new password within the hour without the old one;
3. an operator-issued one-time link from the script above (same route; it resets the existing login).

**Pending:** email-delivered reset links, once Nicholas chooses an email provider. The login record already stores an
optional, verified-format email for that purpose. Note that Railway blocks outbound SMTP on Hobby plans, so a future
email reset must use an HTTPS email API (for example Resend) rather than SMTP; that needs Nicholas to approve the
provider sign-up and its DNS records. Until then the reset paths are the operator one-time link and the signed-in
password change above.
