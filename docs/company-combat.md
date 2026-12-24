# Ten against ten: the rules and the replay file

Twenty people, each fighting as themselves, on the personal combat rules already in the game (`tactical/party-combat.js`).
`tactical/company-combat.js` only turns a leader's order into what each of their people does. No player can reach it in the game yet.

A scene (Unreal or browser) **plays back** a file; it never works out damage. Sample: `tests/fixtures/company-10v10.json`.
Another fight: `node scripts/company-fixture.mjs --seed anything --out file.json`. The people are invented; no saved world is read.

## The file (`replayVersion: 1`, `kind: skirmish`)

- The header matches Merlin's battlefield replay: `replayVersion`, `kind`, `fixture`, `seed`, `rules` (`source`, `sha256`), `outcome`. `orderRules` is the file that turns orders into actions. `orders`: the orders and their labels.
- `sides`: `side` (0 or 1), `name`, `commander`.
- `fighters`: `id`, `side`, `place` (0–9 in the line, 0 is the commander), `rank`, `name`, starting `hp`/`stamina`/`morale`, `protection`, `weapon`, and `look` (`worn` by slot, and `heraldry` with its `colours`): `publicLook`, which is `appearanceOf` without private details, the same shape the live castle sends.
- `rounds[]`: `orders` (one for each side), `acts` in the order they happen, `after` (everyone's condition).
- `acts[]`: `by`, `action`, `target`, `result`, `damage`; when someone was struck at, `struck` with their `hp` and `status` after it.
  - `ready`: took a guard or got their breath. `hit`, `blocked`, `dodged`: against the target.
  - `parried`: the **attacker** is the one in `struck`, and `damage` is the counter-blow.
  - `yielded`, `withdrew`: out of the fight.
- `status`: `fighting`, `down`, `surrendered`, `retreated`. A person who is down is wounded, not dead.
- `outcome`: `status`, `winner` (0, 1, or null for a draw), `rounds`, each person's end.

There are **no positions**: these rules have no map. The scene places people, using `place` for the line and `target` for who closes with whom.

## Not settled

- **Balance.** 200 fights for each pairing, even sides: "all on one foe" beats every other order (169–200 wins), "press" beats everything except that, and "hold" breaks even with fighting freely but loses to both. Better orders than these need a change to the combat rules.
- Archers, horses, ground and formations are not in these rules; they are in the battle engine (`tactical/engine.js`).
- Nothing connects this to the live world: no way to start one, no lasting result there.
