# Separate sign-ins for McCray and Korben

Two people, two computers, two passwords. Rehearsed by `tests/two-player-signin.test.js`. Nothing here has been run on the live world.

Character ids: Ser Aldric McCray `mccray` (42), Korben McCray `korben-mccray` (12), both in region-5.

## First, see who holds them (read only)

    OPERATOR_SECRET='…' node scripts/operator-login-setup.mjs --base https://<alpha host> --characters mccray,korben-mccray --list

- **No account holds the character:** issue it an invite (below).
- **An account already holds it:** issue a setup link for that one account instead, once per person:
  `--characters mccray`, then separately `--characters korben-mccray`. Never list both in one command: that makes one shared sign-in.
- **Both are already on one sign-in** (for example Nicholas's): add `--relink` to move one of them to its own. This signs the old one out of that character.

## Invite a person to an unclaimed character (operator)

`POST /operator/alpha/canonical-invite {"id":"mccray"}` and again with `{"id":"korben-mccray"}`. Each reply is a one-time code.
Send each code privately to its own person. The code has no expiry, so send it only when they are ready.

## Each person, on their own computer

1. Open the game, paste the code in **Private alpha invitation** and start.
2. In **Sign-in & security**, choose a username and a password of at least 12 characters. No email address is needed.
3. Next time, sign in with that username and password.

## Korben's player

- Do not enter an email address: the server refuses one only once an account is marked as a minor's, and a new account's age is unknown.
- The character stays 12, so adult-only actions stay closed whoever plays him.
- The account's age stays unverified, so free text is locked. Do not mark either account verified; there is no approved age check yet.
- If the player is a child, a parent or guardian should decide and set the password up with them.
