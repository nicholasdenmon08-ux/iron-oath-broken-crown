// Iron Oath gameplay integration layer (v0.40).
// Loaded by mobile.html; enhance() runs after every full render. It connects existing server
// systems that had no controls, makes the terrain atlas the default world map, explains empty
// pages, and adds a "What can I do now?" guide. It adds no mechanics: every control calls an
// existing route with the payload that route already accepts.
import {marketCards} from './market-ui.js?v=1';
import {mountDecisionInbox} from './decision-inbox-client.js?v=2';
import {clarifyLabel, explainRefusal, hospitalityOptions, institutionOptions, familyOptions, claimOptions, rivalryOptions, rulerOptions, factionOptions, journalLines, installIdPrompt, renderOptions} from './journeys.js?v=1.40.6';

const HINTS = {
  'Generational ambitions': 'Ambitions appear once your house has heirs and holdings. Start a family (Household → Family) or acquire property (Realm affairs → Campaigns → Buy property).',
  'Family chronicles': 'Your family chronicle fills as days pass and your household marries, has children and acts. Advance through Missions and daily activities.',
  'House ambitions': 'House ambitions unlock when your house has members besides you. Invite family or create a descendant in Household → Family.',
  'Dynastic wealth': 'Dynastic wealth tracks shared holdings. Buy property or found a trading house to begin.',
  'Sacred studies': 'Sacred studies require a sacred profession (seer, witch, sorcerer, clergy). Join one in Livelihood → Professions.',
  'Rowan chronicle': 'Sir Rowan Peregrine acts on his own; his deeds are recorded here as the days pass.',
  'Faith & council': 'Councils and faith leadership appear once you have chosen a faith (Other pursuits → Beliefs) and a council forms in your region.',
  'Dispatches': 'Dispatches from your lord, vassals and family arrive as the world advances each day.',
  'Household and works': 'The ruler of a kingdom sets its budget here, orders roads and bridges, and hears petitions.',
  'Work and companions': 'Find paid work for a craft you practise, and hire someone beside you to travel with you.',
  'War and peace': 'Kingdoms at war, occupied lands and offers of peace. A ruler with a lawful cause can declare war here.',
  'Rebellions and loyalists': 'Rebellions appear when vassals turn against their lords. Swear fealty (Realm affairs → Fealty) to take part.',
  'Feudal obligations': 'Obligations begin when you swear fealty to a lord or accept vassals. See Realm affairs → Fealty.',
  'Pacts and sacred journeys': 'Pacts form between families and houses. Marry, or create family links, to begin.',
  'Estates and commerce': 'Buy a farm, shop or estate (Realm affairs → Campaigns → Buy property) to run it here.',
  'Estates': 'You hold no estates yet. Property can be bought under Realm affairs → Campaigns.',
  'Missions': 'Royal dispatches are issued each day to your realm. If none are listed, wait for the next day; some require a profession or soldiers.',
  'Health & gear': 'Craft or buy items to equip them here. Artisans can forge gear (Daily life → Market → Workshop).',
  'Realm': 'Realms outside your own show only what your scouts and holdings reveal.',
};
const PRETTY = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, c => c.toUpperCase());

function sectionOf(main, page) { return [...main.children].find(x => x.dataset.page === page); }
function isEmpty(section) {
  const clone = section.cloneNode(true);
  clone.querySelector('.pageHero')?.remove();
  return !clone.textContent.trim() && !clone.querySelector('button,select,input');
}
function readable(value) {
  if (value == null) return 'none';
  if (Array.isArray(value)) return value.length ? value.map(v => typeof v === 'object' ? Object.entries(v).map(([k, x]) => PRETTY(k) + ' ' + x).join(', ') : v).join('; ') : 'none';
  if (typeof value === 'object') { const e = Object.entries(value); return e.length ? e.map(([k, v]) => PRETTY(k) + ': ' + readable(v)).join(' · ') : 'none'; }
  return String(value);
}

// Replaces raw JSON dumps, "undefined" and internal region ids with readable text.
export function tidy(main, s) {
  const regionNames = new Map((s.regions ?? []).map(r => [r.id, r.name]));
  for (const p of main.querySelectorAll('p,span,strong,h3,div')) {
    if (p.children.length) continue;
    const text = p.textContent.trim();
    if (/^[[{].*[\]}]$/s.test(text)) { try { const v = JSON.parse(text); p.textContent = readable(v) === 'none' ? 'None yet.' : readable(v); p.classList.add('ioReadable'); continue; } catch {} }
    if (regionNames.has(text)) { p.textContent = regionNames.get(text); continue; }
    if (/\bundefined\b|\bNaN\b/.test(text)) p.textContent = text.replace(/\bundefined\b|\bNaN\b/g, 'unknown');
  }
}

// What a player can usefully do right now, each linked to the page where they can do it.
export function nextSteps(s) {
  const steps = [], a = s.actor ?? {}, adult = (a.age ?? 0) >= 18;
  const missions = (s.missions ?? []).filter(m => m.status === 'available');
  const active = (s.missions ?? []).filter(m => m.assignment?.actorId === a.id && m.status === 'active');
  if (s.integration?.turnsRemaining > 0) steps.push({text: `You have ${s.integration.turnsRemaining} activity turn${s.integration.turnsRemaining === 1 ? '' : 's'} left today.`, page: null});
  if (missions.length) steps.push({text: missions.length === 1 ? 'A royal dispatch awaits your answer.' : `${missions.length} royal dispatches await your answer.`, page: 'Missions'});
  if (active.length) steps.push({text: `You are on ${active.length} mission${active.length === 1 ? '' : 's'}; decisions may be pending.`, page: 'Missions'});
  const professions = Object.entries(a.professions ?? {}).filter(([, p]) => p?.active);
  if (adult && !professions.length) steps.push({text: 'Choose a profession to earn a living and unlock crafting, trade and guilds.', page: 'Professions'});
  if (adult && !(a.soldiers > 0)) steps.push({text: 'Raise a retinue: recruit levies to defend your lands, answer levies and fight battles.', page: 'Military'});
  if (adult && a.soldiers > 0 && (s.opponents ?? []).length) steps.push({text: `${s.opponents.length} hostile force${s.opponents.length === 1 ? ' is' : 's are'} in your region.`, page: 'Military'});
  if (!(s.politics?.lords ?? []).some(l => l.current) && adult && !(s.regions ?? []).some(r => r.owner === a.id)) steps.push({text: 'Swear fealty to a lord to join a realm’s wars and politics.', page: 'Fealty'});
  if (adult && !(s.properties ?? []).length) steps.push({text: 'Buy a home, farm or shop to start an estate.', page: 'Campaigns'});
  steps.push({text: 'Explore the world atlas: borders, armies and caravans update as the days pass.', page: 'Map'});
  if (s.day === 0) steps.push({text: 'The world advances one day at a time. Missions, harvests, caravans and campaigns resolve at each new day.', page: null});
  return steps;
}

function controls(ctx) {
  const {el, button, select, number} = ctx;
  return {
    heading(parent, text) { const h = el('h3', text, parent); h.className = 'ioHeading'; return h; },
    note(parent, text) { const p = el('p', text, parent); p.className = 'ioNote'; return p; },
    el, button, select, number,
  };
}

// --- Connections for routes that previously had no UI ------------------------------------------
function militaryControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), a = s.actor;
  if ((a.age ?? 0) < 18) return;
  const onMission = (s.missions ?? []).some(m => m.status === 'active' && m.assignment?.actorId === a.id);
  if (onMission && a.soldiers > 0) { const n = c.el('p', 'You are on an active mission: your army cannot march until it ends (see Missions).', section); n.className = 'ioCard ioNote'; section.querySelector('.pageHero')?.after(n); }
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Battle');
  const opponents = s.opponents ?? [];
  if (!opponents.length) c.note(box, 'No hostile armies are in ' + (s.region?.name ?? 'your region') + '. Battles happen when your realm is at war and enemy forces are present.');
  for (const o of opponents) {
    c.note(box, o.name + ' — ' + (o.soldiers == null ? 'strength unknown (no recent scouting report)' : o.soldiers + ' soldiers'));
    if (a.soldiers > 0) c.button(box, 'Attack ' + o.name, async () => { if (await (await import('/ui-kit.js')).askConfirm('Attack ' + o.name + '? Battle costs a daily turn.', {confirmLabel: 'Attack'})) return api('/battle', {defender: o.id}); });
  }
  if (!(a.soldiers > 0)) c.note(box, 'You have no soldiers. Recruit above to field an army.');
  if (a.soldiers > 0) {
    c.heading(box, 'Demobilize');
    c.note(box, 'Return soldiers raised in this region to their homes.');
    const n = c.number(box, 'Soldiers', 1, a.soldiers);
    c.button(box, 'Demobilize soldiers', () => api('/demobilize', {count: Number(n.value)}));
  }
}

// --- War chest (warplus.js), #21: the Campaigns page offered seven bare words ("garrison", "ship", "surrender"…)
// that all read the same two typed ids and one number, and printed the war ledger as raw JSON. Each action is now
// a labelled control next to what it acts on, with its cost, and disabled with the server's rule when it cannot
// succeed. The server (warAction) still decides.
const WAR_WORDS = ['garrison', 'withdraw', 'equipment', 'ship', 'surrender', 'ransom', 'release'];
export function warRules(s) {
  const a = s.actor ?? {}, gold = a.gold ?? 0;
  return {
    build: n => (Number.isSafeInteger(n) && n > 0 && n <= 10000) ? (gold >= n * 20 ? null : 'You have ' + gold + ' gold; ' + n + ' cost ' + n * 20 + '.') : 'Choose how many.',
    ships: n => s.naval && !s.naval.coastal ? 'Ships are built on a coast; ' + (s.region?.name ?? 'this region') + ' has none.' : null,
    garrison: n => !(a.soldiers > 0) ? 'You have no soldiers to station. Recruit on the Armies page first.' : n > a.soldiers ? 'You have only ' + a.soldiers + ' soldiers.' : null,
  };
}
function warChestControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), mil = s.military;
  if (!mil || (s.actor.age ?? 0) < 18) return;
  const raw = [...section.querySelectorAll(':scope > button')].filter(b => WAR_WORDS.includes((b.dataset.ioRaw ?? b.textContent).trim()));
  if (raw.length !== WAR_WORDS.length) return; // the classic form changed: leave it as it is
  const json = [...section.querySelectorAll(':scope > p')].find(p => p.textContent.trim() === JSON.stringify(mil));
  const names = new Map([...(s.characters ?? []), ...(s.localContacts ?? []), ...(s.opponents ?? [])].filter(x => x?.id).map(x => [x.id, x.name]));
  const who = id => names.get(id) ?? 'another lord';
  const box = c.el('div', '', section); box.className = 'ioCard ioWarChest';
  c.heading(box, 'War chest');
  const hon = mil.honors;
  c.note(box, 'Equipment ' + (mil.equipment ?? 0) + ' · Ships ' + (mil.ships ?? 0) + ' · Soldiers ' + (s.actor.soldiers ?? 0) + (hon ? ' · ' + hon.rank + ' (' + hon.victories + ' of ' + hon.battles + ' battles won)' : ''));
  const rules = warRules(s);
  const n = c.number(box, 'How many', 1, 10000);
  const equip = c.button(box, 'Forge equipment (20 gold each)', () => api('/military', {action: 'equipment', count: Number(n.value)}));
  const ships = c.button(box, 'Build ships (20 gold each)', () => api('/military', {action: 'ship', count: Number(n.value)}));
  const why = c.note(box, ''); why.classList.add('ioWhy');
  const sync = () => {
    const k = Number(n.value), e = rules.build(k), sh = e ?? rules.ships(k);
    for (const [b, r] of [[equip, e], [ships, sh]]) { b.disabled = !!r; b.title = r ?? ''; }
    why.textContent = [...new Set([e, sh].filter(Boolean))].join(' '); why.hidden = !why.textContent;
  };
  n.addEventListener('input', sync); sync();
  // garrisons you hold here, and your captives (either way)
  for (const [place] of mil.garrisons ?? []) c.button(box, 'Withdraw the garrison from ' + (placesCache?.places?.find(q => q.id === place)?.name ?? 'your fortress'), () => api('/military', {action: 'withdraw', place}));
  for (const [captive, cap] of mil.captives ?? []) {
    if (captive === s.actor.id) { const b = c.button(box, 'Pay your ransom to ' + who(cap.captor) + ' (' + cap.ransom + ' gold)', () => api('/military', {action: 'ransom'})); if (cap.political) gate(b, 'You are held as a political prisoner: no ransom is accepted until day ' + cap.until + '.'); else if ((s.actor.gold ?? 0) < cap.ransom) gate(b, 'The ransom is ' + cap.ransom + ' gold; you have ' + (s.actor.gold ?? 0) + '.'); }
    else c.button(box, 'Release ' + who(captive) + ' and return their soldiers', () => api('/military', {action: 'release', other: captive}));
  }
  // stationing a garrison needs a fortress you own or command in this region: offered only where that is true
  localPlaces(api, s).then(places => {
    if (!box.isConnected) return;
    const forts = places.filter(q => q.type === 'fortress' && [q.owner, q.commander].includes(s.actor.id) && !(mil.garrisons ?? []).some(([id]) => id === q.id));
    for (const q of forts) { const b = c.button(box, 'Station soldiers in ' + q.name, () => api('/military', {action: 'garrison', place: q.id, count: Number(n.value)})); const r = rules.garrison(Number(n.value)); if (r) gate(b, r); }
    if (!forts.length && !(mil.garrisons ?? []).length) c.note(box, 'Garrisons: you hold no fortress in ' + (s.region?.name ?? 'this region') + '. A castle you own or command can be garrisoned from here.');
  }).catch(e => c.note(box, 'Your fortresses could not be read: ' + e.message));
  // the surrender order stays available while at war with a hostile force here, behind a confirmation
  for (const o of (s.opponents ?? []).filter(o => o.soldiers !== 0)) if (s.actor.soldiers > 0) c.button(box, 'Surrender to ' + o.name + '…', async () => { if (await (await import('/ui-kit.js')).askConfirm('Surrender your army to ' + o.name + '? You become their captive until ransomed (20 gold); your soldiers are held with you.', {confirmLabel: 'Surrender'})) return api('/military', {action: 'surrender', other: o.id}); });
  raw[0].before(box);
  for (const b of raw) b.remove();
  json?.remove();
}

// Family links (dynasty.js linkFamily), #21: three long buttons per house member, including the player themself
// (always refused: "invalid family link"), become one compact row per relative. The buttons keep their handlers.
// Household (#21, owner feedback): each family control said only "Create descendant", "Create family invitation" or
// "Join family". Each is shown here next to what it acts on, saying which feature it is and what the server's rule
// is (dynasty.js createDescendant: an adult parent, at most 5 characters per account; life.js inviteHouse/joinHouse:
// a one-time code valid 24 hours, joining only while your house has no other member). Data: s.characters (your
// account's characters), s.house.members (accounts in your house, by their current character's name).
const initials = n => String(n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
function tile(c, parent, name, lines, extra) {
  const t = c.el('div', '', parent); t.className = 'ioTile' + (extra ? ' ' + extra : '');
  const av = c.el('span', initials(name), t); av.className = 'ioAvatar'; av.setAttribute('aria-hidden', 'true');
  const body = c.el('div', '', t); const n = c.el('strong', name, body); n.className = 'ioTileName';
  for (const l of lines.filter(Boolean)) { const p = c.el('span', l, body); p.className = 'ioTileLine'; }
  return t;
}
export const HOUSE_RULES = {maxCharacters: 5, adultAge: 18, inviteHours: 24};
function householdCards(ctx, section) {
  const {s} = ctx, c = controls(ctx), a = s.actor ?? {};
  const raw = b => (b.dataset.ioRaw ?? b.textContent).trim();
  const own = [...section.querySelectorAll(':scope > button')];
  const play = own.filter(b => /^Play as /.test(raw(b))), create = own.find(b => raw(b) === 'Create descendant');
  const invite = own.find(b => raw(b) === 'Create family invitation'), join = own.find(b => raw(b) === 'Join family');
  const members = s.house?.members ?? [], chars = s.characters ?? [];
  const namesP = [...section.querySelectorAll(':scope > p')].find(p => p.textContent.trim() === members.map(m => m.name).join(', '));
  const first = section.querySelector(':scope > h2') ?? section.querySelector('.pageHero');
  const wrap = c.el('div', '', section); wrap.className = 'ioHousehold'; first ? first.after(wrap) : section.prepend(wrap);
  // your characters
  const mine = c.el('div', '', wrap); mine.className = 'ioCard ioHouseChars';
  c.heading(mine, 'Your characters');
  c.note(mine, 'The characters on your account. You play one at a time; the others live on in the world. ' + chars.length + ' of ' + HOUSE_RULES.maxCharacters + ' places used.');
  const grid = c.el('div', '', mine); grid.className = 'ioTiles';
  for (const ch of chars) {
    const t = tile(c, grid, ch.name, [ch.alive ? 'Age ' + ch.age : 'Died', ch.id === a.id ? 'Playing now' : null], ch.id === a.id ? 'ioCurrent' : ch.alive ? '' : 'ioGone');
    const b = play.find(x => raw(x) === 'Play as ' + ch.name); if (b) { b.textContent = 'Play as ' + ch.name.split(' ')[0]; b.dataset.ioKey = raw(b); b.setAttribute('aria-label', raw(b)); t.append(b); }
  }
  for (const b of play) if (b.isConnected && b.parentElement === section) grid.append(b);
  if (create) {
    const row = c.el('div', '', mine); row.className = 'ioHouseAct';
    create.dataset.ioKey = 'Create descendant'; create.textContent = 'Add a child to your line…'; row.append(create);
    c.note(row, 'A newborn child of ' + a.name + ' joins your account as a new character. You will be asked for their name.');
    if (chars.length >= HOUSE_RULES.maxCharacters) gate(create, 'Your account already has ' + HOUSE_RULES.maxCharacters + ' characters, the most it can hold.');
  } else if ((a.age ?? 0) < HOUSE_RULES.adultAge) c.note(mine, 'Children can join your line once ' + a.name + ' is an adult (18).');
  // your house: other players' accounts
  const house = c.el('div', '', wrap); house.className = 'ioCard ioHouseMembers';
  c.heading(house, 'Your house');
  const others = members.filter(m => m.name !== a.name);
  c.note(house, others.length ? 'Players in your house, each on their own account, shown by the character they play now.' : 'Only you so far. A house can bring together family members who each play on their own account.');
  const mg = c.el('div', '', house); mg.className = 'ioTiles';
  for (const m of members) tile(c, mg, m.name, [m.name === a.name ? 'You' : 'Family member'], m.name === a.name ? 'ioCurrent' : '');
  namesP?.remove();
  const acts = c.el('div', '', house); acts.className = 'ioHouseActs';
  if (invite) {
    const row = c.el('div', '', acts); row.className = 'ioHouseAct';
    invite.dataset.ioKey = 'Create family invitation'; invite.textContent = 'Invite a family member'; row.append(invite);
    c.note(row, 'Makes a private one-time code, valid for ' + HOUSE_RULES.inviteHours + ' hours. Share it only with your family; when they enter it on their own account, they join your house.');
  }
  if (join) {
    const row = c.el('div', '', acts); row.className = 'ioHouseAct';
    join.dataset.ioKey = 'Join family'; join.textContent = 'Join a family member’s house…'; row.append(join);
    c.note(row, 'Enter the code a family member gave you. You can join only while your own house has no other members.');
    if (others.length) gate(join, 'Your house already has other members, so you cannot leave it to join another.');
  }
}
// Family chronicle (chronicles.js familyChronicle): births, deaths, comings of age and marriages in your bloodline,
// recorded on the day they happen. Said in words, newest first; the empty state says what will appear.
const CHRONICLE = {birth: ['Birth', n => n + ' was born'], death: ['Death', n => n + ' died'], 'coming-of-age': ['Coming of age', n => n + ' came of age'], marriage: ['Marriage', n => n + ' married']};
export function chronicleLine(e) { const [kind, say] = CHRONICLE[e.type] ?? [String(e.type ?? 'Event').replace(/-/g, ' '), n => n]; return {day: e.day, kind, text: say(e.name ?? 'Someone')}; }
function familyChronicleList(ctx, section) {
  const {s} = ctx, c = controls(ctx), list = s.chronicles ?? [];
  for (const p of [...section.querySelectorAll(':scope > p')]) if (/^Day \d+ — /.test(p.textContent)) p.remove();
  const box = c.el('div', '', section); box.className = 'ioCard ioChronicle';
  if (!list.length) {
    c.heading(box, 'Nothing recorded yet');
    c.note(box, 'Births, deaths, marriages and comings of age in your bloodline (you, your parents and their line, and your children) are written here on the day they happen. Your house has none since you arrived.');
    return;
  }
  const ol = c.el('ol', '', box); ol.className = 'ioTimeline';
  for (const e of [...list].sort((x, y) => (y.day ?? 0) - (x.day ?? 0) || (y.id ?? 0) - (x.id ?? 0)).slice(0, 60)) {
    const l = chronicleLine(e), li = c.el('li', '', ol); li.className = 'ioTimelineItem ioChron-' + String(e.type).replace(/[^a-z-]/g, '');
    const d = c.el('span', 'Day ' + l.day, li); d.className = 'ioTimelineDay';
    const k = c.el('strong', l.kind, li); k.className = 'ioTimelineKind';
    c.el('span', ' — ' + l.text + '.', li);
  }
  if (list.length > 60) c.note(box, 'The 60 most recent of ' + list.length + ' entries.');
}
function familyLinkRows(ctx, section) {
  const {s} = ctx;
  const groups = new Map();
  for (const b of section.querySelectorAll(':scope > button')) {
    const m = /^Request (sibling|parent|child) link with (.+)$/.exec((b.dataset.ioRaw ?? b.textContent).trim());
    if (m) (groups.get(m[2]) ?? groups.set(m[2], []).get(m[2])).push([m[1], b]);
  }
  if (!groups.size) return;
  const box = document.createElement('div'); box.className = 'ioCard ioFamilyLinks';
  const h = document.createElement('h3'); h.className = 'ioHeading'; h.textContent = 'Record family ties'; box.append(h);
  const n = document.createElement('p'); n.className = 'ioNote'; n.textContent = 'A tie is recorded when both of you ask for it the same way round (one says parent, the other child; or both sibling). Until then your request waits for them.'; box.append(n);
  [...groups.values()][0][0][1].before(box);
  for (const [name, list] of groups) {
    if (name === s.actor.name) { for (const [, b] of list) b.remove(); continue; } // you cannot be your own relative
    const row = document.createElement('div'); row.className = 'ioRow ioFamilyLink';
    const who = document.createElement('strong'); who.textContent = name; row.append(who, ' — I am their ');
    for (const [rel, b] of list) { b.dataset.ioKey = b.dataset.ioRaw ?? b.textContent.trim(); b.setAttribute('aria-label', b.dataset.ioKey); b.textContent = rel; row.append(b); }
    box.append(row);
  }
}
// Older panels print records as raw JSON ({"day":4,"type":"scout",...}). Say them in words. Pure.
export function readableRecord(text) {
  let v; try { v = JSON.parse(text); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const say = x => x == null ? '—' : typeof x === 'object' ? (Array.isArray(x) ? x.map(say).join(', ') : Object.entries(x).map(([k, y]) => PRETTY(k).toLowerCase() + ' ' + say(y)).join(', ')) : String(x);
  const entries = Array.isArray(v) ? v.map((x, i) => [String(i + 1), x]) : Object.entries(v);
  if (!entries.length) return 'None.';
  const day = !Array.isArray(v) && v.day != null ? 'Day ' + v.day + ' · ' : '';
  return day + entries.filter(([k, x]) => k !== 'day' && !/^(id|.*Id)$/.test(k) && x !== '' && x != null).map(([k, x]) => PRETTY(k) + ': ' + say(x)).join(' · ');
}
function readableJson(main) {
  for (const p of main.querySelectorAll('section[data-page] p')) {
    const t = p.textContent.trim();
    if (!/^[[{].*[}\]]$/.test(t)) continue;
    const said = readableRecord(t); if (said) p.textContent = said;
  }
}
// The army line printed the raw composition object ({"levy":5}); say it in words.
function readableArmy(s, section) {
  const raw = JSON.stringify(s.actor?.army ?? {});
  const p = [...section.querySelectorAll(':scope > p')].find(x => x.textContent.trim() === raw);
  if (!p) return;
  const parts = Object.entries(s.actor.army ?? {}).filter(([, n]) => n > 0).map(([k, n]) => n + ' ' + PRETTY(k).toLowerCase());
  p.textContent = parts.length ? 'Your army: ' + parts.join(', ') + ' (' + (s.actor.soldiers ?? 0) + ' soldiers).' : 'You have no soldiers yet.';
}

function productionControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), prod = s.production;
  if (!prod || (s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Workshop and goods');
  const stock = Object.entries(prod.stock ?? {}).filter(([, n]) => n > 0);
  c.note(box, 'Your trade stock: ' + (stock.length ? stock.map(([g, n]) => n + ' ' + g).join(', ') : 'empty'));
  const goods = ['food', 'wood', 'iron', 'flour', 'bread', 'steel', 'planks', 'tools'];
  const good = c.select(box, goods.map(g => [g, g]));
  const qty = c.number(box, 'Quantity', 1, 100);
  c.button(box, 'Buy for stock', () => api('/production-chain', {action: 'buy', good: good.value, quantity: Number(qty.value)}));
  c.button(box, 'Sell from stock', () => api('/production-chain', {action: 'sell', good: good.value, quantity: Number(qty.value)}));
  c.button(box, 'Eat from stock', () => api('/production-chain', {action: 'consume', good: good.value, quantity: Number(qty.value)}));
  const active = new Set(Object.entries(s.actor.professions ?? {}).filter(([, p]) => p?.active).map(([k]) => k));
  const recipes = Object.entries(prod.recipes ?? {});
  if (recipes.length) {
    c.heading(box, 'Process goods');
    for (const [out, r] of recipes) {
      const label = out + ' ← ' + Object.entries(r.input).map(([g, n]) => n + ' ' + g).join(' + ') + ' (makes ' + r.output + ', ' + r.profession + ')';
      if (active.has(r.profession)) c.button(box, 'Make ' + label, () => api('/production-chain', {action: 'process', good: out, quantity: Number(qty.value)}));
      else c.note(box, label + ' — requires the ' + r.profession + ' profession');
    }
  }
  if (active.has('miner') && prod.deposit) c.button(box, 'Mine iron (' + (prod.deposit.remaining ?? '?') + ' ore left)', () => api('/production-chain', {action: 'extract', good: 'iron', quantity: Math.min(5, Number(qty.value))}));
  if (active.has('merchant') && (s.destinations ?? []).length) {
    const dest = c.select(box, s.destinations.map(d => [d.id, d.name]));
    c.button(box, 'Ship stock to neighbouring market', () => api('/production-chain', {action: 'ship', good: good.value, quantity: Number(qty.value), destination: dest.value}));
  }
  for (const sh of prod.shipments ?? []) {
    c.note(box, sh.quantity + ' ' + sh.good + ' to ' + ((s.regions ?? []).find(r => r.id === sh.destination)?.name ?? sh.destination) + ' — ' + sh.status);
    if (sh.status === 'warehouse') {
      c.button(box, 'Sell shipment remotely', () => api('/production-chain', {action: 'remoteSell', shipment: sh.id, good: sh.good, quantity: sh.quantity}));
      if (sh.destination === s.region?.id) c.button(box, 'Collect shipment', () => api('/production-chain', {action: 'collect', shipment: sh.id, good: sh.good, quantity: sh.quantity}));
    }
  }
  // Crafting (artisans) and item care.
  const catalog = Object.entries(s.craftCatalog ?? {});
  if (catalog.length) {
    c.heading(box, 'Crafting');
    if (active.has('artisan')) {
      const type = c.select(box, catalog.map(([k, v]) => [k, PRETTY(k) + ' (' + v[2] + ')']));
      c.button(box, 'Craft item (10 gold, 3 materials)', () => api('/craft-item', {action: 'craft', type: type.value}));
    } else c.note(box, 'Artisans can craft ' + catalog.length + ' kinds of items. Join the artisan profession under Livelihood → Professions.');
  }
  for (const [key, item] of Object.entries(s.actor.items ?? {})) if (item && item.durability < 100) c.button(box, 'Repair ' + PRETTY(item.type ?? key) + ' (' + item.durability + '%)', () => api('/craft-item', {action: 'repair', item: key}));
}

function institutionControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx);
  if ((s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Guilds, academies and orders');
  const list = s.institutions ?? [];
  if (!list.length) c.note(box, 'No institutions in your region yet.');
  for (const i of list) {
    const member = !!i.members?.[s.actor.id];
    c.note(box, i.name + ' — ' + PRETTY(i.type) + (i.closed ? ' (closed)' : '') + ' · ' + Object.keys(i.members ?? {}).length + ' members' + (member ? ' · you are a member' : ''));
    if (!member && !i.closed && i.region === s.region?.id) c.button(box, 'Apply to ' + i.name, () => api('/institution', {action: 'apply', institution: i.id}));
    if (member && i.leader !== s.actor.id) c.button(box, 'Leave ' + i.name, () => api('/institution', {action: 'leave', institution: i.id}));
    if (i.region === s.region?.id || i.canonicalLibrary) c.button(box, 'Patronize ' + i.name + ' (10 gold)', () => api('/institution', {action: 'patronize', institution: i.id, amount: 10}));
  }
  const types = {guild: 'artisan, merchant, miner or farmer', academy: 'scholar, physician, explorer or diplomat', coven: 'witch, sorcerer or seer', militaryOrder: 'soldier, swordsman or sailor', religiousOrder: 'clergy', householdSchool: 'household or spy'};
  c.heading(box, 'Found an institution (100 gold)');
  const type = c.select(box, Object.entries(types).map(([k, v]) => [k, PRETTY(k) + ' — for ' + v]));
  const name = c.el('input', '', box); name.placeholder = 'Name (up to 60 letters)'; name.maxLength = 60;
  c.button(box, 'Found', () => api('/institution', {action: 'found', type: type.value, name: name.value.trim()}));
}

// Phase III society: letters, friendship requests, employment and apprenticeships (server rules; templated
// letters only, never free text). Requests and letters addressed to the player are answered here.
function societyControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), v = s.society;
  if (!v) return;
  const box = c.el('div', '', section); box.className = 'ioCard ioSociety';
  c.heading(box, 'Letters and companions');
  const send = body => () => api('/society', body);
  const req = v.relationships?.requests?.filter(r => r.direction === 'received') ?? [];
  for (const r of req) { c.note(box, r.name + ' offers you friendship.'); c.button(box, 'Accept ' + r.name + '\u2019s friendship', send({system: 'relationships', action: 'accept', request: r.id})); c.button(box, 'Decline', send({system: 'relationships', action: 'decline', request: r.id})); }
  const friends = (v.relationships?.bonds ?? []).filter(b => b.bond === 'friend');
  if (friends.length) c.note(box, 'Friends: ' + friends.map(b => b.name).join(', '));
  for (const k of v.employment?.contracts ?? []) if (k.status === 'offered' && k.worker === s.actor.id) { c.note(box, (k.employer?.name ?? 'An employer') + ' offers you work as ' + String(k.profession ?? '').replaceAll('_', ' ') + ' for ' + k.wage + ' gold a week.'); c.button(box, 'Accept the position', send({system: 'employment', action: 'accept', contract: k.id})); c.button(box, 'Decline', send({system: 'employment', action: 'decline', contract: k.id})); }
  for (const m of v.mentorship?.bonds ?? []) if (m.awaitingYou) { c.note(box, (m.role === 'mentor' ? (m.studentName ?? 'Someone') + ' asks to learn ' : (m.mentorName ?? 'Someone') + ' offers to teach you ') + String(m.profession ?? '').replaceAll('_', ' ') + '.'); c.button(box, 'Agree', send({system: 'mentorship', action: 'accept', bond: m.id})); c.button(box, 'Decline', send({system: 'mentorship', action: 'decline', bond: m.id})); }
  const inbox = v.correspondence?.inbox ?? [];
  c.note(box, inbox.length ? 'Letters received:' : 'No letters have reached you yet. Letters travel by road and take days to arrive.');
  for (const l of inbox.slice(-8).reverse()) {
    const card = c.el('div', '', box); card.className = 'ioLetter';
    c.el('p', (l.fromName ?? 'A correspondent') + ' \u2014 day ' + (l.delivered ?? l.sent ?? ''), card).className = 'ioNote';
    for (const line of l.lines ?? []) c.el('p', line, card);
    if (!l.read) c.button(card, 'Mark as read', send({system: 'correspondence', action: 'read', letter: l.id}));
    c.button(card, 'Send thanks in reply', send({system: 'correspondence', action: 'send', to: l.from, template: 'reply', choices: {answer: 'thanks'}, replyTo: l.id}));
  }
}
// Age of Knowledge (Phase III): your learning, a scholarly work in progress, the manuscripts you hold, and the
// Grand Library of Nicholi De'mon. Titles come from fixed vocabulary; every rule is enforced by the server.
function knowledgeControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), k = s.knowledge;
  if (!k) return;
  const box = c.el('div', '', section); box.className = 'ioCard ioKnowledge';
  c.heading(box, 'Learning and manuscripts');
  const fields = Object.values(k.fields ?? {});
  c.note(box, (k.literate ? 'You can read and write. ' : 'You cannot yet read: study public works or find a teacher. ') + 'Scholarly standing: ' + (k.standing ?? 'unknown') + (fields.length ? '. Knowledge: ' + fields.map(f => f.label + ' ' + f.level).join(', ') : '') + '.');
  const go = body => () => api('/knowledge', body);
  if (k.project) { c.note(box, 'Work in progress: a ' + (k.vocabulary?.forms?.[k.project.form] ?? k.project.form) + ' on ' + (k.vocabulary?.fields?.[k.project.field] ?? k.project.field) + ' \u2014 ' + Math.round(100 * (k.project.progress ?? 0) / (k.project.required || 1)) + '%' + (k.project.venue ? ' at ' + k.project.venue : '') + (k.project.stalled ? ' (stalled)' : '')); c.button(box, 'Work on it today', go({action: 'work'})); c.button(box, 'Abandon the work', go({action: 'abandon'})); }
  else if (k.literate && (s.actor.age ?? 0) >= 18) {
    const form = c.select(box, Object.entries(k.vocabulary?.forms ?? {})); const field = c.select(box, Object.entries(k.vocabulary?.fields ?? {}));
    // An account concerns one public event (or archival record) chosen from the server's list; memoirs need no field.
    const subject = c.select(box, [['', 'Choose the event your account concerns']]); subject.hidden = true;
    form.addEventListener('change', async () => { subject.hidden = form.value !== 'account'; field.hidden = ['account', 'memoir', 'chronicle'].includes(form.value);
      if (form.value === 'account' && subject.options.length < 2) try { for (const x of (await api('/library?view=subjects')).subjects ?? []) subject.append(new Option(x.label, x.key)); } catch {} });
    c.button(box, 'Begin writing (' + (k.costs?.research ?? 2) + ' gold)', () => api('/knowledge', {action: 'research', form: form.value, field: field.value, ...(form.value === 'account' ? {subject: subject.value} : {})}));
  }
  for (const p of k.openProjects ?? []) c.button(box, 'Join a scholar\u2019s work on ' + (k.vocabulary?.fields?.[p.field] ?? p.field), go({action: 'join', project: p.id}));
  for (const copy of (k.collection ?? []).slice(0, 8)) {
    const row = c.el('div', '', box); row.className = 'ioLetter';
    c.el('p', (copy.title ?? 'A manuscript') + (copy.condition ? ' \u2014 ' + copy.condition : ''), row);
    if (copy.canStudy === false) c.note(row, 'You cannot study this here and now.');
    c.button(row, 'Study it', go({action: 'study', copy: copy.id}));
    c.button(row, 'Copy it (' + (k.costs?.copy ?? 3) + ' gold)', go({action: 'copy', copy: copy.id, destination: 'self'}));
    if (k.library) c.button(row, 'Give it to the ' + k.library.name, go({action: 'donate', copy: copy.id, to: 'grand-library'}));
  }
  for (const x of k.summons ?? []) { // the Keeper's Summons: answer here, present yourself inside the Grand Library
    c.note(box, 'The Keeper\u2019s Summons (day ' + x.day + ', lapses after day ' + x.expires + '): ' + (k.library?.keeperName ?? 'The Keeper') + ' asks you to come to the Grand Library' + (x.title ? ' with your copy of ' + x.title : '') + '.' + (x.status === 'accepted' ? ' You have accepted; present yourself inside the library.' : ''));
    if (x.status === 'open') { c.button(box, 'Accept the summons', () => api('/library', {action: 'answer', summons: x.id, answer: 'accept'})); c.button(box, 'Decline politely', () => api('/library', {action: 'answer', summons: x.id, answer: 'decline'})); }
  }
  if (k.library) c.note(box, k.library.name + (k.library.keeperName ? ', kept by ' + k.library.keeperName : '') + ': ' + (k.library.holdings ?? 0) + ' manuscripts' + (k.library.open ? '' : ' (closed)') + '. Visit it in person to read its catalogue, commission copies, study under its scholars and compare disputed accounts.');
}
function livelihoodControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), l = s.livelihood;
  if (!l || (s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Household budget and contracts');
  c.note(box, 'Reserve kept for living costs: ' + (l.reserve ?? 100) + ' gold' + (l.specialty ? ' · regional specialty: ' + l.specialty : ''));
  const reserve = c.number(box, 'Reserve', 0, 100000); reserve.value = l.reserve ?? 100;
  c.button(box, 'Set living reserve', () => api('/livelihood', {action: 'budget', reserve: Number(reserve.value)}));
  for (const k of l.contracts ?? []) {
    c.note(box, PRETTY(k.profession) + ' contract — ' + k.status + ', ' + k.escrow + ' gold in escrow');
    if (k.status === 'offered' && k.worker === s.actor.id) { c.button(box, 'Accept contract', () => api('/livelihood', {action: 'accept', contract: k.id})); c.button(box, 'Decline contract', () => api('/livelihood', {action: 'decline', contract: k.id})); }
    if (k.status === 'offered' && k.client === s.actor.id) c.button(box, 'Cancel contract', () => api('/livelihood', {action: 'cancel', contract: k.id}));
  }
}

function familyGrantControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx);
  const grants = s.familyGrants ?? [];
  if (!grants.length) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Provide for adult children');
  for (const g of grants) {
    if (g.decision && g.decision.choice !== 'defer') { c.note(box, g.name + ': ' + g.decision.choice + (g.decision.gold ? ' (' + g.decision.gold + ' gold)' : '')); continue; }
    const gold = c.number(box, 'Gold for ' + g.name, 0, s.actor.gold);
    c.button(box, 'Grant ' + g.name + ' an inheritance', () => api('/family/grant', {child: g.id, choice: 'grant', gold: Number(gold.value)}));
    c.button(box, 'Withhold from ' + g.name, () => api('/family/grant', {child: g.id, choice: 'withhold'}));
    c.button(box, 'Defer decision for ' + g.name, () => api('/family/grant', {child: g.id, choice: 'defer'}));
  }
}

function rulerControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx);
  const ruled = (s.regions ?? []).filter(r => r.owner === s.actor.id);
  if (!ruled.length || (s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Population programs');
  c.note(box, 'Funded from the regional treasury for 90 days.');
  const region = c.select(box, ruled.map(r => [r.id, r.name]));
  const kind = c.select(box, [['familySupport', 'Family support'], ['midwives', 'Midwives'], ['settlement', 'Settlement'], ['festival', 'Festival'], ['veteranCare', 'Veteran care']]);
  const budget = c.number(box, 'Budget', 10, 100000);
  c.button(box, 'Fund program', () => api('/population-policy', {region: region.value, kind: kind.value, budget: Number(budget.value)}));
}

function ritualControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), a = s.actor;
  const caster = ['witch', 'sorcerer'].some(k => a.professions?.[k]?.active);
  if (a.faith !== 'mystic' || !caster) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Weather ritual');
  c.note(box, 'Costs 30 gold and 5 provisions; storms, drought and snow need mastery.');
  const cond = c.select(box, ['rain', 'clear', 'fog', 'storm', 'drought', 'snow'].map(k => [k, PRETTY(k)]));
  c.button(box, 'Perform ritual', () => api('/weather-ritual', {region: s.region?.id, condition: cond.value}));
}

// --- Places instead of internal ids --------------------------------------------------------------
let placesCache = null;
async function localPlaces(api, s) {
  const key = s.day + ':' + (s.region?.id ?? '');
  if (placesCache?.key !== key) placesCache = {key, places: (await api('/exploration')).places ?? []};
  return placesCache.places;
}
const PRICES = {home: 60, farm: 120, shop: 180, estate: 400};
const WORKSITE_OPTIONS = {
  farm: [{craft: null, label: 'Provisions (2 food → 6 provisions/wk)', input: 'food', amount: 2, output: 'provisions', yield: 6}],
  estate: [
    {craft: null, label: 'Provisions (3 food → 8 provisions/wk)', input: 'food', amount: 3, output: 'provisions', yield: 8},
    {craft: 'sawmill', label: 'Sawmill (3 food → 5 wood/wk to market)', input: 'food', amount: 3, output: 'wood', yield: 5},
  ],
  shop: [
    {craft: null, label: 'Provisions (2 food → 4 provisions/wk)', input: 'food', amount: 2, output: 'provisions', yield: 4},
    {craft: 'smithy', label: 'Smithy (2 wood → 3 iron/wk to market)', input: 'wood', amount: 2, output: 'iron', yield: 3},
  ],
};
export function worksitePreview(prop, s) {
  const opts = WORKSITE_OPTIONS[prop?.kind] ?? null;
  if (!opts) return null;
  const gold = s?.actor?.gold ?? 0, assigned = new Set((s?.properties ?? []).map(p => p.production?.worker).filter(Boolean));
  const followers = (s?.service?.followers ?? []).map(([fid, tie]) => ({id: fid, name: (s?.localContacts ?? []).find(c => c.id === fid)?.name ?? 'Follower', role: tie?.role ?? 'household', busy: assigned.has(fid)}));
  const eligible = followers.filter(f => !f.busy);
  const market = s?.treasurySummary?.market ?? s?.region?.market ?? {};
  const foodSupply = s?.treasurySummary?.foodSupply ?? s?.region?.foodSupply ?? 0;
  const blockers = [];
  if (prop.owner !== s?.actor?.id) blockers.push('You must own this property.');
  if ((prop.shares ?? 100) !== 100) blockers.push('Requires 100% undivided ownership.');
  if (prop.dispute) blockers.push('Resolve the ownership dispute first.');
  if (prop.condition) blockers.push('Fulfil the conditional service obligation first.');
  if (!prop.production && gold < 15) blockers.push(`Opening costs 15g; you have ${gold}g.`);
  if (!prop.production && !eligible.length) blockers.push('No unassigned follower available in your service.');
  return {
    propertyId: prop.id, kind: prop.kind, open: !!prop.production,
    openFee: 15, weeklyWage: 2, gold, options: opts.map(o => ({...o, stockAvailable: o.input === 'food' ? foodSupply : (market[o.input] ?? 0)})),
    eligibleFollowers: eligible, totalFollowers: followers.length, blockers,
  };
}
function worksiteControls(ctx, section) {
  const {s, api, navigate} = ctx, c = controls(ctx);
  const owned = (s.properties ?? []).filter(p => p.owner === s.actor?.id && WORKSITE_OPTIONS[p.kind]);
  if (!owned.length || (s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard ioWorksites';
  c.heading(box, 'Worksites & weekly production');
  c.note(box, 'Assign a follower in your service to run a farm, estate or shop. Opening fee: 15 gold (to regional treasury). Weekly wage: 2 gold (to your worker).');
  for (const prop of owned) {
    const pv = worksitePreview(prop, s); if (!pv) continue;
    const row = c.el('div', '', box); row.className = 'ioWorksiteRow';
    c.el('strong', `${PRETTY(prop.kind)} #${prop.id} — ${pv.open ? 'Running' : 'Idle'}`, row);
    if (pv.open) {
      const q = prop.production;
      c.note(row, `Mode: ${q.craft ? PRETTY(q.craft) : 'Provisions'} · Output so far: ${q.output ?? 0} · Wage: 2g/week.`);
      const crew = prop.crew, send = b => () => api('/property', {property: prop.id, ...b});
      if (crew) {
        c.note(row, `Foreman ${crew.foreman.name}, ${crew.yield}% of ordinary yield. Hands: ${crew.hands.length} of ${crew.most}${crew.hands.length ? ' (' + crew.hands.map(h => h.name).join(', ') + ')' : ''}, ${crew.wage}g each a week. Repair ${crew.repair} of 100.`);
        if (crew.last) c.note(row, crew.last.why ? `Last week nothing was made: ${crew.last.why}.` : `Last week: ${crew.last.output} made for ${crew.last.wages}g in wages.`);
        if (crew.hands.length < crew.most && crew.candidates.length) { const who = c.select(row, crew.candidates.map(x => [x.id, x.name])); c.button(row, 'Hire a hand', () => api('/property', {action: 'hire', property: prop.id, worker: who.value})); }
        for (const h of crew.hands) c.button(row, `Let ${h.name} go`, send({action: 'release', worker: h.id}));
        if (crew.repair < 100) c.button(row, `Repair (${crew.repairWood} timber)`, send({action: 'repair'}));
        const o = crew.orders;
        if (o) { c.note(row, `Standing orders: ${o.hands} hands${o.repair ? ' and repairs' : ''}, ${o.spent} of ${o.budget}g spent. The foreman works on while you are away.`); c.button(row, 'End standing orders', send({action: 'orders', budget: 0})); }
        else { const most = c.select(row, [[200, 'Up to 200g'], [500, 'Up to 500g'], [50, 'Up to 50g']]); c.button(row, 'Leave the foreman in charge', () => api('/property', {action: 'orders', property: prop.id, hands: crew.most, repair: true, budget: Number(most.value)})); }
      }
      c.button(row, 'Close worksite', () => api('/property', {action: 'close', property: prop.id}));
    } else {
      const optSel = c.select(row, pv.options.map(o => [o.craft ?? '', `${o.label} [stock: ${o.stockAvailable}]`]));
      const workerSel = pv.eligibleFollowers.length ? c.select(row, pv.eligibleFollowers.map(f => [f.id, `${f.name} (${PRETTY(f.role)})`])) : null;
      const openBtn = c.button(row, 'Open worksite (15 gold)', () => api('/property', {action: 'open', property: prop.id, worker: workerSel?.value, craft: optSel.value || null}));
      if (pv.blockers.length) {
        gate(openBtn, pv.blockers.join(' '));
        if (!pv.eligibleFollowers.length && typeof navigate === 'function') {
          const link = c.button(row, 'Find a follower in Service →', () => navigate('Service'));
          link.className = 'ioStep';
        }
      }
    }
  }
}
const BASE_WEEKLY_REVENUE = {home: 1, farm: 8, shop: 12, estate: 20};
const WORKSITE_RECIPES = {
  farm: 'Open worksite (15 gold + 2 gold/week wage, eligible follower): 2 regional food → 6 personal provisions/week.',
  estate: 'Open worksite (15 gold + 2 gold/week wage): 3 food → 8 provisions/week, or Sawmill craft (3 food → 5 wood/week to market).',
  shop: 'Open worksite (15 gold + 2 gold/week wage): 2 food → 4 provisions/week, or Smithy craft (2 wood → 3 iron/week to market).',
  home: 'Shelter & household base (no worksite production slot).',
};
export function propertyPreview(kind, s) {
  const cost = PRICES[kind] ?? 0, gold = s?.actor?.gold ?? 0, r = s?.region ?? {}, cap = s?.life?.populationCapacity ?? null;
  const baseWeekly = BASE_WEEKLY_REVENUE[kind] ?? 0, defaultTax = Math.floor(baseWeekly * 5 / 100);
  return {
    kind, cost, gold, shortfall: Math.max(0, cost - gold), affordable: gold >= cost,
    weeklyBase: baseWeekly, weeklyNetAtDefaultTax: baseWeekly - defaultTax,
    regionTreasury: typeof r.treasury === 'number' ? r.treasury : null,
    workers: typeof cap?.workers === 'number' ? cap.workers : null,
    recruitable: typeof cap?.recruitable === 'number' ? cap.recruitable : null,
    worksiteNote: WORKSITE_RECIPES[kind] ?? '',
  };
}
// Pure Steward's Briefing model computed strictly from authoritative viewer-scoped /state fields (zero fabricated stats or hidden leakage).
export function stewardBriefing(s) {
  const a = s?.actor ?? {}, r = s?.region ?? {}, cap = s?.life?.populationCapacity ?? null, pol = s?.politics ?? {};
  const vassals = (pol.vassals ?? []).map(v => ({id: v.id, name: v.name ?? v.id, loyalty: v.loyalty ?? null, fiefdom: v.fiefdom ?? null}));
  const localOther = (pol.lords ?? []).filter(l => l.regionId === r.id && l.allegianceStatus !== 'vassal' && l.id !== a.id);
  const activeCampaigns = (s?.campaigns ?? []).filter(c => ['active', 'besieging', 'organizing'].includes(c.status));
  const pendingCount = (pol.requests ?? []).filter(x => x.to === a.id && x.status === 'pending').length;
  const foodNet = typeof s?.treasurySummary?.foodNetDaily === 'number' ? s.treasurySummary.foodNetDaily : (typeof r.foodSupply === 'number' && typeof r.foodDemand === 'number' ? r.foodSupply - r.foodDemand : null);
  const objectives = [];
  if (pendingCount > 0) objectives.push({text: `${pendingCount} diplomatic request${pendingCount === 1 ? '' : 's'} await your answer.`, page: 'Fealty'});
  if (localOther.length > 0 && (a.age ?? 0) >= 18) objectives.push({text: `${localOther.length} noble${localOther.length === 1 ? '' : 's'} in ${r.name ?? 'your realm'} have no confirmed oath to you — seek counsel or oaths.`, page: 'Fealty'});
  if ((a.age ?? 0) >= 18 && !(a.soldiers > 0)) objectives.push({text: 'Raise a levy to defend your estates and answer summons.', page: 'Military'});
  if ((a.age ?? 0) >= 18) objectives.push({text: 'Review arms, heraldry & equipment weight in your Wardrobe.', page: 'Health & gear'});
  if ((a.age ?? 0) >= 18 && !(s?.properties ?? []).length) objectives.push({text: 'Acquire land (farm, shop or estate) to establish weekly income & worksite output.', page: 'Campaigns'});
  if (activeCampaigns.length > 0) objectives.push({text: `${activeCampaigns.length} active campaign${activeCampaigns.length === 1 ? '' : 's'} in ${r.name ?? 'your realm'}.`, page: 'Campaigns'});
  const metrics = [
    r.name ? {label: 'Seat / Region', value: r.name} : null,
    typeof r.treasury === 'number' ? {label: 'Regional Treasury', value: `${r.treasury}g`} : null,
    typeof cap?.workers === 'number' ? {label: 'Workforce / Recruitable', value: `${cap.workers} / ${cap.recruitable ?? 0}`} : null,
    foodNet != null ? {label: 'Food Reserve (Net/day)', value: `${r.foodSupply} (${foodNet >= 0 ? '+' : ''}${foodNet})`} : null,
    typeof r.loyalty === 'number' ? {label: 'Loyalty / Unrest', value: `${r.loyalty} / ${r.unrest ?? 0}`} : null,
    typeof r.tax === 'number' ? {label: 'Tax Rate', value: `${r.tax}%`} : null,
    {label: 'Turns Left Today', value: `${turnsLeft(s)} / 3`},
  ].filter(Boolean);
  return {metrics, vassals, localOther, activeCampaigns, pendingCount, objectives};
}
function lordAllegianceLabel(info, actorId) {
  if (info.allegianceStatus === 'vassal' || info.swornTo === actorId) return `sworn to you · loyalty ${info.loyalty ?? '?'}`;
  if (info.allegianceStatus === 'liege') return 'your liege';
  if (info.allegianceStatus === 'fellow-vassal') return 'sworn to your liege';
  return 'allegiance unknown';
}
function stewardBriefingCard(ctx, overview) {
  const {s, el, navigate} = ctx, b = stewardBriefing(s);
  const box = el('div', '', overview); box.className = 'ioCard ioBriefing';
  const h = el('h3', `Steward\u2019s Briefing \u2014 ${s.region?.name ?? 'The Realm'} (Day ${s.day ?? 0})`, box); h.className = 'ioHeading';
  const grid = el('dl', '', box); grid.className = 'ioBriefGrid';
  for (const m of b.metrics) { el('dt', m.label, grid); el('dd', m.value, grid); }
  if (b.vassals.length) {
    el('p', 'Sworn vassals: ' + b.vassals.map(v => `${v.name}${v.fiefdom ? ` (${v.fiefdom})` : ''}${v.loyalty != null ? ` \u00b7 loyalty ${v.loyalty}` : ''}`).join(' · '), box).className = 'ioNote';
  }
  if (b.localOther.length) {
    el('p', `Local nobles in ${s.region?.name ?? 'your region'} (allegiance unconfirmed): ` + b.localOther.slice(0, 6).map(l => `${l.name}${l.fiefdom ? ` (${l.fiefdom})` : ''}`).join(' · '), box).className = 'ioNote';
  }
  if (b.activeCampaigns.length) {
    el('p', 'Active realm movements: ' + b.activeCampaigns.map(c => `${PRETTY(c.type)} (${c.status})`).join(' · '), box).className = 'ioNote';
  }
  const ts = s.treasurySummary;
  if (ts) {
    const det = el('details', '', box); det.className = 'ioTreasuryBreakdown';
    el('summary', `Treasury & supply breakdown (${ts.treasury}g / ${ts.reserve}g reserve)`, det);
    const daysLeft = ts.foodDemand > 0 ? Math.floor(ts.foodSupply / ts.foodDemand) : null;
    const mk = ts.market ? `Food ${ts.market.food} (target ${ts.marketFoodTarget}) · Wood ${ts.market.wood} · Iron ${ts.market.iron}` : 'unavailable';
    el('p', `Surplus above reserve: ${ts.surplus}g · Daily wage pool: ${ts.wagePoolDaily}g · Tax rate: ${ts.taxRate}% · Fiscal pressure: ${ts.fiscalPressure}`, det).className = 'ioNote';
    el('p', `Granary: ${ts.foodSupply} (${ts.foodNetDaily >= 0 ? '+' : ''}${ts.foodNetDaily}/day${daysLeft != null ? `, ~${daysLeft}d stock` : ''}) · Market: ${mk}`, det).className = 'ioNote';
    const row = el('div', '', det); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px';
    for (const [label, page] of [['Estates & worksites →', 'Campaigns'], ['Market & trade →', 'Market'], ['Tax & programs →', 'Governance']]) {
      const btn = el('button', label, row); btn.className = 'ioStep'; btn.onclick = () => navigate(page);
    }
  }
  if (b.objectives.length) {
    const sub = el('p', 'Realm objectives', box); sub.className = 'ioNote'; sub.style.fontWeight = '600';
    for (const o of b.objectives) {
      const btn = el('button', o.text + ' →', box); btn.className = 'ioStep'; btn.onclick = () => navigate(o.page);
    }
  }
}
function fealtyLordLabels(ctx, section) {
  const {s, el} = ctx, pol = s.politics ?? {};
  const byId = new Map((pol.lords ?? []).map(l => [l.id, l]));
  const regions = new Map((s.regions ?? []).map(r => [r.id, r.name]));
  const sel = section.querySelector('select');
  if (sel) for (const o of sel.options) {
    const info = byId.get(o.value); if (!info) continue;
    const parts = [info.name];
    if (info.fiefdom) parts.push(info.fiefdom);
    if (info.regionId) parts.push(info.regionId === s.region?.id ? 'here' : (regions.get(info.regionId) ?? info.regionId));
    else parts.push('location unknown');
    parts.push(lordAllegianceLabel(info, s.actor.id));
    o.textContent = parts.join(' — ');
  }
  const localOther = (pol.lords ?? []).filter(l => l.regionId === s.region?.id && l.allegianceStatus !== 'vassal');
  if (localOther.length || (pol.vassals ?? []).length) {
    const box = el('div', '', section); box.className = 'ioCard ioFealtyMap';
    const h = el('h3', `Allegiance in ${s.region?.name ?? 'your region'}`, box); h.className = 'ioHeading';
    if ((pol.vassals ?? []).length) el('p', 'Sworn to you: ' + pol.vassals.map(v => `${v.name}${v.fiefdom ? ` (${v.fiefdom})` : ''} · loyalty ${v.loyalty ?? '?'}`).join(' · '), box).className = 'ioNote';
    if (localOther.length) el('p', 'Other local nobles (allegiance unconfirmed): ' + localOther.slice(0, 8).map(l => `${l.name}${l.fiefdom ? ` (${l.fiefdom})` : ''}${l.allegianceStatus === 'liege' ? ' · your liege' : l.allegianceStatus === 'fellow-vassal' ? ' · sworn to your liege' : ' · allegiance unknown'}`).join(' · '), box).className = 'ioNote';
    section.querySelector('.pageHero')?.after(box);
  }
}
function propertyControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx);
  if ((s.actor.age ?? 0) < 18) return;
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Buy property & build income');
  c.note(box, 'Choose a village or holding in ' + (s.region?.name ?? 'your region') + '. Homes 60, farms 120, shops 180, estates 400 gold. You can also buy from the map: tap a settlement.');
  const place = c.select(box, [['', 'Find property for sale…']]);
  place.onfocus = place.onpointerdown = async () => {
    if (place.options.length > 1) return;
    // only offer what is still for sale: other buyers (players and NPC ambitions) take homes, farms and shops
    try { for (const q of (await localPlaces(api, s)).filter(q => ['village', 'fiefdom'].includes(q.type) && !q.owner && (q.soldKinds?.length ?? 0) < Object.keys(PRICES).length)) { const o = document.createElement('option'); o.value = q.id; o.dataset.sold = (q.soldKinds ?? []).join(' '); const free = Object.keys(PRICES).filter(k => !q.soldKinds?.includes(k)); o.textContent = q.name + ' — ' + q.type + (q.soldKinds?.length ? ' (for sale: ' + free.map(PRETTY).join(', ').toLowerCase() + ')' : ''); place.append(o); } }
    catch (e) { c.note(box, e.message); }
  };
  // what you cannot afford is shown as unavailable, with the shortfall, instead of failing after the press
  const gold = s.actor.gold ?? 0, short = k => Math.max(0, PRICES[k] - gold);
  const kind = c.select(box, Object.entries(PRICES).map(([k, v]) => [k, PRETTY(k) + ' — ' + v + ' gold' + (short(k) ? ' (you need ' + short(k) + ' more)' : '')]));
  const preview = c.note(box, ''); preview.classList.add('ioPropPreview');
  const why = c.note(box, ''); why.classList.add('ioWhy');
  const buy = c.button(box, 'Buy selected property', () => { if (!place.value) throw Error('Choose a place first.'); return api('/property', {action: 'buy', place: place.value, kind: kind.value}); });
  const sync = () => {
    const sold = (place.selectedOptions[0]?.dataset.sold ?? '').split(' ');
    for (const o of kind.options) o.disabled = sold.includes(o.value) || short(o.value) > 0;
    if (kind.selectedOptions[0]?.disabled) kind.value = [...kind.options].find(o => !o.disabled)?.value ?? kind.value;
    const p = propertyPreview(kind.value, s);
    preview.textContent = `Preview — Cost: ${p.cost}g (you have ${p.gold}g${p.regionTreasury != null ? `, region treasury ${p.regionTreasury}g` : ''}${p.workers != null ? `, workforce ${p.workers} / ${p.recruitable} recruitable` : ''}). Base income: +${p.weeklyBase}g/week (${p.weeklyNetAtDefaultTax}g net at 5% tax). ${p.worksiteNote}`;
    const reason = !place.value ? 'Choose a place first: open the list to see what is for sale.' : sold.includes(kind.value) ? 'That kind of property is already sold here.' : short(kind.value) ? 'You have ' + gold + ' gold; a ' + kind.value + ' costs ' + PRICES[kind.value] + '. Earn gold at the Market or through Professions and missions.' : '';
    if (buy) { buy.disabled = !!reason; buy.title = reason; }
    why.textContent = reason; why.hidden = !reason;
  };
  place.addEventListener('change', sync); kind.addEventListener('change', sync); sync();
}
// Older controls ask players to type internal ids. Offer a picker that fills the same input.
function idPickers(ctx, main) {
  const {s, api} = ctx;
  const people = [...(s.characters ?? []).filter(x => x.id !== s.actor.id), ...(s.localContacts ?? [])];
  for (const input of main.querySelectorAll('input[placeholder]')) {
    const ph = input.placeholder;
    if (!/\bID\b/.test(ph) || input.dataset.ioPicker) continue;
    input.dataset.ioPicker = '1';
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', ph.replace(/\s*ID\b/, ''));
    const first = document.createElement('option'); first.value = ''; first.textContent = 'Choose ' + ph.replace(/\s*ID\b/, '').toLowerCase() + '…'; pick.append(first);
    const fill = list => { for (const [v, label] of list) { const o = document.createElement('option'); o.value = v; o.textContent = label; pick.append(o); } };
    if (/character|heir|other/i.test(ph)) fill(people.map(p => [p.id, p.name]));
    else pick.onfocus = pick.onpointerdown = async () => { if (pick.options.length > 1) return; try { fill((await localPlaces(api, s)).filter(q => !['tavern', 'library'].includes(q.type)).map(q => [q.id, q.name + ' — ' + q.type])); } catch {} };
    pick.onchange = () => { input.value = pick.value; };
    input.hidden = true;
    input.after(pick);
    // the actions that use this choice say so before anything is sent, instead of the server's bare refusal
    const what = ph.replace(/\s*ID\b/, '').toLowerCase() || 'someone';
    input.parentElement?.addEventListener('click', e => {
      const b = e.target.closest?.('button');
      // only actions that act on the chosen person ("the chosen ruler", "them", Appoint officer) wait for a choice
      if (!b || input.value || !/\bchosen (?:ruler|patron|person|character|heir)\b|\bthem\b|^Appoint officer$/i.test((b.dataset.ioRaw ?? '') + ' ' + b.textContent)) return;
      let uses = false; // only the controls between this choice and the next heading use it
      for (let n = input.nextElementSibling; n && !/^H[1-4]$/.test(n.tagName) && !(n.tagName === 'INPUT' && n.placeholder); n = n.nextElementSibling) if (n === b || n.contains(b)) { uses = true; break; }
      if (!uses) return;
      e.preventDefault(); e.stopImmediatePropagation();
      window.ioToast?.('Choose ' + (/^[aeiou]/.test(what) ? 'an ' : 'a ') + what + ' from the list first.', {error: true}); pick.focus();
    }, true);
  }
}
// Very long runs of plain paragraphs (hundreds of places or inhabitants) become one summary.
function collapseLongLists(main) {
  for (const section of main.children) {
    let run = [];
    const flush = () => {
      if (run.length > 25) {
        const d = document.createElement('details'); d.className = 'ioLongList';
        const sum = document.createElement('summary'); sum.textContent = 'Show all ' + run.length + ' entries';
        run[0].before(d); d.append(sum, ...run);
      }
      run = [];
    };
    for (const node of [...section.children]) { if (node.tagName === 'P' && !node.querySelector('button')) run.push(node); else flush(); }
    flush();
  }
}

// --- Visible consequences --------------------------------------------------------------------------
// Compares the previous and current /state so players see what their choices and the passing
// days changed. Pure; the snapshot is kept in sessionStorage for this browser tab only.
export function snapshot(s) {
  return {day: s.day, gold: s.actor?.gold, food: s.actor?.food, soldiers: s.actor?.soldiers, region: s.region?.name, renown: s.actor?.renown,
    routes: Object.fromEntries((s.routes ?? []).map((r, i) => [r.id ?? r.to + ':' + r.good + ':' + r.due + ':' + i, {status: r.status, good: r.good, quantity: r.quantity, to: r.to}])),
    missions: Object.fromEntries((s.missions ?? []).filter(m => m.assignment?.actorId === s.actor?.id || m.status === 'available').map(m => [m.id, {title: m.title, status: m.status}])),
    properties: (s.properties ?? []).length, travel: s.travel?.destination ?? null};
}
export function consequences(prev, s) {
  if (!prev) return [];
  const now = snapshot(s), out = [], name = id => (s.regions ?? []).find(r => r.id === id)?.name ?? id;
  if (now.day > prev.day) out.push(`${now.day - prev.day} day${now.day - prev.day === 1 ? '' : 's'} passed (now day ${now.day}).`);
  const delta = (k, label) => { const d = (now[k] ?? 0) - (prev[k] ?? 0); if (d) out.push(`${label} ${d > 0 ? '+' : ''}${d} (now ${now[k]}).`); };
  delta('gold', 'Gold'); delta('food', 'Provisions'); delta('soldiers', 'Soldiers'); delta('renown', 'Renown');
  if (prev.region && now.region !== prev.region) out.push(`You are now in ${now.region}.`);
  if (prev.travel && !now.travel) out.push('Your army completed its march.');
  if (!prev.travel && now.travel) out.push(`Your army is marching to ${name(now.travel)}.`);
  for (const [id, r] of Object.entries(now.routes)) { const p = prev.routes[id]; if (!p) out.push(`Caravan of ${r.quantity} ${r.good} set out for ${name(r.to)}.`); else if (p.status !== r.status) out.push(`Caravan of ${r.quantity} ${r.good} to ${name(r.to)}: ${r.status}.`); }
  for (const [id, m] of Object.entries(now.missions)) { const p = prev.missions[id]; if (!p && m.status === 'available') out.push(`New dispatch: ${m.title}.`); else if (p && p.status !== m.status) out.push(`${m.title}: ${m.status}.`); }
  if (now.properties > prev.properties) out.push(`You acquired ${now.properties - prev.properties} propert${now.properties - prev.properties === 1 ? 'y' : 'ies'}.`);
  return out;
}
const SNAP_KEY = 'io.lastSnapshot';
function consequenceCard(ctx, overview) {
  const {s, el} = ctx;
  let prev = null;
  try { prev = JSON.parse(sessionStorage.getItem(SNAP_KEY) ?? 'null'); } catch {}
  if (prev && prev.actor !== s.actor.id) prev = null;
  const fresh = consequences(prev?.data, s);
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem(SNAP_KEY + '.feed') ?? '[]'); } catch {}
  if (fresh.length) history = [...fresh.map(t => ({day: s.day, t})), ...history].slice(0, 12);
  try { sessionStorage.setItem(SNAP_KEY, JSON.stringify({actor: s.actor.id, data: snapshot(s)})); sessionStorage.setItem(SNAP_KEY + '.feed', JSON.stringify(history)); } catch {}
  const reports = (s.reports ?? []).map(r => ({day: r.day, t: r.text})).filter(r => r.t);
  if (!history.length && !reports.length) return;
  const box = el('div', '', overview); box.className = 'ioCard ioConsequences';
  const h = el('h3', 'Since your last look', box); h.className = 'ioHeading';
  for (const e of history) el('p', (e.day != null ? 'Day ' + e.day + ' · ' : '') + e.t, box).className = 'ioNote';
  if (reports.length) { const r = el('h3', 'Regional reports', box); r.className = 'ioHeading'; for (const e of reports.slice(-5)) el('p', 'Day ' + e.day + ' · ' + e.t, box).className = 'ioNote'; }
}

// --- Missions: explain approaches, label troops, preselect an attemptable approach --------------
const TROOP_APPROACHES = ['assault', 'defend'];
function missionHelp(ctx, section) {
  const {s} = ctx;
  const articles = [...section.querySelectorAll('article')];
  articles.forEach((art, i) => {
    const m = s.missions?.[i];
    if (!m) return;
    if (m.description && !art.querySelector('.ioMissionText')) { const d = document.createElement('p'); d.className = 'ioMissionText ioNote'; d.textContent = m.description; art.querySelector('h3')?.after(d); }
    const cost = m.cost ?? {}, short = [];
    if ((cost.gold ?? 0) > (s.actor.gold ?? 0)) short.push((cost.gold - s.actor.gold) + ' more gold');
    if ((cost.food ?? 0) > (s.actor.food ?? 0)) short.push((cost.food - s.actor.food) + ' more provisions');
    if ((cost.gold || cost.food) && !art.querySelector('.ioMissionCost')) {
      const c = document.createElement('p'); c.className = 'ioMissionCost ioNote';
      c.textContent = 'Accepting costs ' + (cost.gold ?? 0) + ' gold and ' + (cost.food ?? 0) + ' provisions.' + (short.length ? ' You need ' + short.join(' and ') + '.' : '');
      art.querySelector('h3')?.after(c);
    }
    const sel = art.querySelector('select'), troops = art.querySelector('input[type=number]');
    if (m.assignment?.joint?.length) { const n = document.createElement('p'); n.className = 'ioNote ioJoint'; const mine = m.outcome?.shares?.[s.actor.id]; n.textContent = m.status === 'active' ? 'You are on this mission with another player. It ends about day ' + m.assignment.due + '.' : 'You took this on with another player.' + (mine != null ? ' Your share: ' + mine + ' gold.' : ''); art.querySelector('h3')?.after(n); }
    if (!sel || !troops) return;
    if (!m.authority) for (const p of (s.party?.people ?? []).slice(0, 4)) {
      const ask = document.createElement('button'), told = document.createElement('p'); told.className = 'ioNote'; told.setAttribute('role', 'status'); ask.type = 'button'; ask.className = 'ioAskMission'; ask.textContent = 'Ask ' + p.name + ' to join you';
      ask.onclick = async () => { if (ask.disabled) return; ask.disabled = true; try { await ctx.rawApi('/player-party', {action: 'mission-ask', other: p.id, missionId: m.id, approach: sel.value, soldiers: Number(troops.value)}); told.textContent = 'You asked ' + p.name + '. The mission begins if they agree today.'; } catch (e) { told.textContent = e.message; ask.disabled = false; } };
      art.append(ask, told);
    }
    const options = [...sel.options].map(o => o.value);
    if (!(s.actor.soldiers > 0)) { const solo = options.find(o => !TROOP_APPROACHES.includes(o)); if (solo) sel.value = solo; }
    for (const o of sel.options) if (TROOP_APPROACHES.includes(o.value)) o.textContent = o.value + ' (needs soldiers)';
    sel.setAttribute('aria-label', 'Approach');
    const label = document.createElement('label'); label.textContent = 'Soldiers committed (you have ' + (s.actor.soldiers ?? 0) + ') ';
    troops.before(label); label.append(troops);
    if (options.every(o => TROOP_APPROACHES.includes(o)) && !(s.actor.soldiers > 0)) { const n = document.createElement('p'); n.className = 'ioNote'; n.textContent = 'Every approach to this dispatch needs soldiers. Recruit a levy under Military first.'; label.after(n); }
  });
}

// --- Graphical settlement (graphics-011) --------------------------------------------------------
const SETTLEMENT_KEY = 'io.settlementPlace';
const TOWN_TYPES = ['city', 'fiefdom', 'fortress', 'village', 'religious'];
let townModule = null, dir = null; // the realm's settlement directory is public and static: fetched once
let browseOnce = null; // a place opened from the atlas is shown once; Current settlement otherwise follows where you are
export function openSettlement(ctx, placeId, explore = false) {
  exploreOnce = explore;
  browseOnce = placeId; // never persisted: a remote place must not replace your real location in later visits
  ctx.navigate('Daily life');
  const section = sectionOf(ctx.main, 'Daily life'); if (section) mountTown(ctx, section, true);
}
// The last place chosen wins. While a module is still downloading, overlapping imports can finish in any order.
let choice = 0;
let exploreOnce = false; // 'Explore Castle' on the atlas goes straight in
const CATEGORY_ORDER = [['city', 'Cities'], ['fortress', 'Castles'], ['fiefdom', 'Manor estates'], ['village', 'Villages'], ['religious', 'Monasteries']];
// The walkable castle: offered only to a player the server allows (state.preview3d) who stands there now (state.whereabouts), and closed
// when they are no longer there. The server checks both again before it sends anything.
let active3d = null, shown = null;
function leave3d() { const a = active3d; active3d = null; document.getElementById('io3dReturnPill')?.remove(); a?.destroy?.(); }
async function sync3d(ctx, host, render) {
  if (!ctx.s?.preview3d) return;
  const mine = choice, entry = await import('./settlement-3d-entry.js?v=5'); if (mine !== choice) return;
  const at = ctx.s.whereabouts, there = at?.state === 'here' && !!at.place && entry.isSupported3dSettlement(at.place.id);
  if (active3d) { if (!there || at.place.id !== shown) await render(shown, {note: 'You have left the castle, so the walk has ended.'}); return; }
  host.querySelector('.io3dEnter')?.remove();
  const now = exploreOnce; exploreOnce = false;
  if (!there || at.place.id !== shown) return;
  const b = Object.assign(document.createElement('button'), {type: 'button', className: 'io3dEnter', textContent: at.place.type === 'fortress' ? 'Explore Castle' : 'Enter settlement'}); b.style.cssText = 'min-height:48px;padding:12px 20px;margin:8px 0;font-weight:700';
  const placeId = at.place.id;
  b.onclick = async () => {
    const decision = entry.resolveSettlementEntry({state: ctx.s, placeId, webglSupported: entry.detectWebGL()}); if (decision.mode !== '3d') return render(placeId, {note: decision.label});
    const turn = ++choice, stage = host.querySelector('.ioTownMount'); b.remove(); host.querySelector('.io3dNote')?.remove();
    const back = note => render(placeId, {note});
    // Castle Delmont opens Gravity's detailed showcase (manifest-verified, allowlisted assets through the same server gate).
    // If it cannot load (assets not staged, old browser), the basic walkable scene below is used instead.
    const tk = sessionStorage.getItem('token') ?? localStorage.getItem('token') ?? '';
    const hasShowcase = at.place.type === 'fortress' && await fetch('/preview/delmont-3d/config', {headers: {Authorization: 'Bearer ' + tk}}).then(r => r.ok ? r.json() : null).then(c => !!c?.showcase).catch(() => false);
    if (turn !== choice) return;
    if (hasShowcase) {
      try {
        const sm = await import('./showcase-3d-entry.js?v=3'); if (turn !== choice) return;
        const shown3d = await sm.mountShowcase3d(stage, {token: tk, send: body => ctx.rawApi('/live/castle', body), onClose: () => { active3d = null; back(null); }});
        if (turn !== choice) { shown3d.destroy(); return; }
        active3d = shown3d; return;
      } catch (e) { console.warn('showcase unavailable, using the basic scene:', e?.message); }
    }
    const made = await entry.mountSettlement3d(stage, {
      placeId, state: ctx.s, exploration: await ctx.rawApi('/exploration').catch(() => null), api: ctx.rawApi, token: sessionStorage.getItem('token') ?? localStorage.getItem('token') ?? '',
      onOpenMap: (snap, closeMap) => {
        document.getElementById('io3dReturnPill')?.remove();
        const pill = Object.assign(document.createElement('button'), {id: 'io3dReturnPill', type: 'button', textContent: 'Close map \u00b7 back to the castle'});
        pill.style.cssText = 'position:fixed;right:16px;bottom:76px;z-index:999;min-height:44px;padding:10px 16px;border-radius:10px;border:1px solid #e6c47a;background:#7d5b28;color:#fff;font:600 13.5px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.45);cursor:pointer';
        pill.onclick = () => { pill.remove(); ctx.navigate('Daily life'); closeMap(); };
        document.body.append(pill); ctx.navigate('Strategic atlas');
      },
      onLeaveTown: () => { active3d = null; back(null); ctx.navigate('Strategic atlas'); ctx.refresh?.(); },
      onFallback2d: reason => { active3d = null; back(reason); },
      onChanged: () => ctx.refresh?.(),
    });
    if (turn !== choice) { made?.destroy?.(); return; }
    if (!made?.fallback) active3d = made;
  };
  (host.querySelector('.ioTownMount') ?? host.lastElementChild).before(b);
  if (now) b.click();
}
let townCtx = null; // the newest state, for when the page is shown again
const standingKey = s => { const at = s?.whereabouts; return at ? [at.state, at.place?.id ?? at.region?.id ?? at.to?.id].join(':') : ''; };
function mountTown(ctx, section, force = false, note = null) {
  if (!section) return;
  townCtx = ctx;
  const known = section.querySelector('.ioTownHost');
  if (known && !section.hidden && known.dataset.where !== standingKey(ctx.s)) { // you set out, arrived or were taken: choose the place again and rebuild its 'you are here' labels
    known.dataset.where = standingKey(ctx.s); known.querySelector('.ioTownBrowse')?.remove(); known.querySelector('.ioTownReturn')?.remove();
    if (active3d) note = 'You have left the castle, so the walk has ended.';
    force = true;
  }
  if (section.querySelector('.ioTownHost') && !force) { const h = section.querySelector('.ioTownHost'); if (!section.hidden) { townModule?.refreshSettlement(); if (h.ioRender) sync3d(ctx, h, h.ioRender); } return; } // the world moved on: re-read it
  let host = section.querySelector('.ioTownHost');
  if (!host) {
    host = document.createElement('div'); host.className = 'ioCard ioTownHost'; host.dataset.where = standingKey(ctx.s);
    const h = document.createElement('h3'); h.textContent = 'Settlements of the realm'; host.append(h);
    (section.querySelector('.pageHero') ?? section.firstElementChild)?.after(host);
    // Keep the scene in step with the world: when the page is shown again, and every 30 s while it is visible.
    new MutationObserver(() => { if (!section.hidden) mountTown(townCtx, section); }).observe(section, {attributes: true, attributeFilter: ['hidden']});
    const tick = setInterval(() => { if (!host.isConnected) clearInterval(tick); else if (!section.hidden && !document.hidden) townModule?.refreshSettlement(); }, 30000);
  }
  const start = async () => {
    try {
      const ex = await ctx.rawApi('/exploration');
      const towns = (ex.places ?? []).filter(p => TOWN_TYPES.includes(p.type));
      // #21/#23: on the road the reference point is the nearest place on the road (journeyView.near), not where you set out
      const nearId = ex.journey ? ex.journeyView?.near?.id : null;
      const here = ex.places?.find(p => p.id === (nearId && ex.places?.some(q => q.id === nearId) ? nearId : ex.location));
      const current = TOWN_TYPES.includes(here?.type) ? here : ex.places?.find(p => p.id === here?.parent);
      // A place picked to view is remembered only while you stay where you were when you picked it: once you
      // move (march, camp, travel), Current settlement shows where you actually are.
      let chosen = null; try { const raw = sessionStorage.getItem(SETTLEMENT_KEY); const c = raw?.startsWith('{') ? JSON.parse(raw) : raw ? {id: raw, from: null} : null; chosen = c && c.from !== undefined && c.from === (current?.id ?? null) ? c.id : c && c.from === null && !current ? c.id : null; if (c && !chosen) sessionStorage.removeItem(SETTLEMENT_KEY); } catch {}
      const once = browseOnce; browseOnce = null;
      const placeId = once ?? chosen ?? current?.id ?? towns.find(p => p.type === 'city')?.id ?? towns[0]?.id;
      // Every canonical settlement in the realm can be viewed: kingdom, then kind of place, then the place.
      // Being there unlocks people and local actions; the graphics never depend on presence.
      dir ??= (await ctx.rawApi('/settlements').catch(() => ({kingdoms: []}))).kingdoms ?? [];
      const all = dir.flatMap(k => k.settlements.map(p => ({...p, kingdom: k.kingdom}))), byId = new Map(all.map(p => [p.id, p]));
      const target = byId.has(placeId) ? placeId : current?.id ?? all.find(p => p.type === 'city')?.id;
      if (!target) { host.append(Object.assign(document.createElement('p'), {className: 'ioNote', textContent: 'The realm\'s settlements could not be listed just now. Try again in a moment.'})); return; }
      // Viewing somewhere else is browsing, never travel: offer a way back to where you actually are.
      const returnControl = id => {
        host.querySelector('.ioTownReturn')?.remove();
        const bar = host.querySelector('.ioTownPicker'); if (!bar || !current || id === current.id) return; const anchor = bar.closest('details') ?? bar;
        const back = Object.assign(document.createElement('button'), {type: 'button', className: 'ioTownReturn', textContent: ex.journey ? 'Back to ' + current.name + ' (nearest on your road)' : 'Return to my location \u2014 ' + current.name});
        back.onclick = () => { try { sessionStorage.removeItem(SETTLEMENT_KEY); } catch {} back.remove(); bar.sync(current.id); render(current.id); };
        anchor.after(back);
      };
      let bar = host.querySelector('.ioTownPicker');
      if (!bar) {
        bar = document.createElement('div'); bar.className = 'ioTownPicker';
        const sel = (cls, label) => { const s = document.createElement('select'); s.className = cls; s.setAttribute('aria-label', label); bar.append(s); return s; };
        const kSel = sel('ioTownKingdom', 'Kingdom'), cSel = sel('ioTownCategory', 'Kind of settlement'), pick = sel('ioTownPick', 'Choose a settlement to view');
        const opt = (value, text) => Object.assign(document.createElement('option'), {value, textContent: text});
        for (const k of dir) kSel.append(opt(k.kingdom, k.kingdom));
        const fillCats = () => { const have = new Set(all.filter(p => p.kingdom === kSel.value).map(p => p.type)); cSel.replaceChildren(...CATEGORY_ORDER.filter(([t]) => have.has(t)).map(([t, l]) => opt(t, l))); };
        const hereNote = ex.journey ? ' \u2014 nearest on your road' : ' \u2014 you are here'; // #21: never "you are here" while on the road
        const fillPlaces = keep => { pick.replaceChildren(); if (current && current.id !== keep) pick.append(opt(current.id, current.name + hereNote));
          for (const p of all.filter(p => p.kingdom === kSel.value && p.type === cSel.value).sort((a, b) => a.name.localeCompare(b.name))) pick.append(opt(p.id, p.name + (p.port ? ' (port)' : '') + (p.id === current?.id ? hereNote : ''))); };
        bar.sync = id => { const p = byId.get(id); if (!p) return; kSel.value = p.kingdom; fillCats(); cSel.value = p.type; fillPlaces(id); pick.value = id; };
        const go = id => { try { sessionStorage.setItem(SETTLEMENT_KEY, JSON.stringify({id, from: current?.id ?? null})); } catch {} bar.sync(id); returnControl(id); render(id); };
        kSel.onchange = () => { fillCats(); const first = all.find(p => p.kingdom === kSel.value && p.type === 'city') ?? all.find(p => p.kingdom === kSel.value); go(first.id); };
        cSel.onchange = () => { const first = all.filter(p => p.kingdom === kSel.value && p.type === cSel.value).sort((a, b) => a.name.localeCompare(b.name))[0]; if (first) go(first.id); };
        pick.onchange = () => go(pick.value);
        // #21: the three choosers fold into one 'browse' line; your own place is the default view
        const browse = document.createElement('details'); browse.className = 'ioTownBrowse';
        browse.append(Object.assign(document.createElement('summary'), {textContent: 'Browse other settlements (kingdom, kind, place)'}), bar);
        host.querySelector('h3').after(browse);
      }
      bar.sync(target);
      returnControl(target);
      await render(target, {note});
    } catch (e) { console.warn('settlement unavailable', e); host.append(Object.assign(document.createElement('p'), {className: 'ioNote', textContent: 'The settlement view could not load: ' + e.message})); }
  };
  const render = async (placeId, {note = null} = {}) => {
    const mine = ++choice;
    leave3d(); shown = placeId;
    let stage = host.querySelector('.ioTownMount'); if (!stage) { stage = document.createElement('div'); stage.className = 'ioTownMount'; host.append(stage); }
    host.querySelector('.io3dNote')?.remove();
    if (note) host.querySelector('h3')?.after(Object.assign(document.createElement('p'), {className: 'ioNote io3dNote', role: 'status', textContent: note}));
    townModule ??= await import('./settlement-client.js?v=76'); if (mine !== choice) return;
    await townModule.mountSettlement(stage, {placeId, api: ctx.rawApi, state: ctx.s, navigate: ctx.navigate, onChanged: () => ctx.refresh()});
    if (mine === choice) await sync3d(ctx, host, render);
  };
  host.ioRender = render;
  if (!section.hidden || force) start();
  else { const mo = new MutationObserver(() => { if (!section.isConnected) mo.disconnect(); else if (!section.hidden) { mo.disconnect(); start(); } }); mo.observe(section, {attributes: true, attributeFilter: ['hidden']}); }
}

// --- Default atlas -----------------------------------------------------------------------------
let atlasModule = null;
// The atlas page is the game's front door (task #7): the map fills the screen between the top bar, the rail and
// (on phones) the bottom bar; no page card or heading around it. The classic map stays reachable below it.
const ATLAS_PAGE_CSS = `body.ioShell #main>section.ioAtlasPage{position:fixed;top:98px;left:248px;right:0;bottom:0;z-index:1;margin:0;padding:0;border:0;border-radius:0;overflow-y:auto;background:#16282e}
body.ioShell #main>section.ioAtlasPage>.pageHero{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);margin:0!important;padding:0!important}
.ioAtlasPage .ioAtlasHolder{height:100%}.ioAtlasPage .ioAtlas{height:100%!important}
.ioAtlasPage .ioAtlasHolder>.ioNote{margin:0;padding:40vh 0 0;text-align:center;font:italic 15px Georgia,serif;color:#e9dcbc}
.ioAtlasPage .ioClassicToggle{margin:12px}
@media (max-width:899px){body.ioShell #main>section.ioAtlasPage{top:98px;left:0;bottom:64px}}
/* below #5's breadcrumb bar (.ioCrumb: 58+40 px desktop, 52+46 px phone) */`;
function mountDefaultAtlas(ctx, section) {
  if (!section) return;
  section.classList.add('ioAtlasPage');
  if (!document.getElementById('ioAtlasPageCss')) { const st = document.createElement('style'); st.id = 'ioAtlasPageCss'; st.textContent = ATLAS_PAGE_CSS; document.head.append(st); }
  let holder = section.querySelector('.ioAtlasHolder');
  if (!holder) {
    holder = document.createElement('div'); holder.className = 'ioAtlasHolder';
    section.querySelector('.pageHero')?.after(holder);
  }
  const legacy = [...section.children].filter(x => x !== holder && !x.classList.contains('pageHero'));
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'ioClassicToggle';
  const setClassic = on => { for (const x of legacy) x.style.display = on ? '' : 'none'; toggle.textContent = on ? 'Hide classic map and directory' : 'Classic map and directory'; toggle.setAttribute('aria-expanded', String(on)); };
  toggle.onclick = () => setClassic(toggle.getAttribute('aria-expanded') !== 'true');
  holder.after(toggle);
  setClassic(false);
  const status = document.createElement('p'); status.className = 'ioNote'; status.textContent = 'Loading the world atlas…'; holder.append(status);
  const start = async () => {
    try {
      atlasModule ??= await import('/atlas-client.js?v=0.40.84');
      await atlasModule.mountAtlas({container: holder, state: ctx.s, api: ctx.rawApi, refresh: ctx.refresh, act: async (path, body) => { await ctx.rawApi(path, body); await ctx.refresh(); }, open: a => { if (a.open === 'settlement') openSettlement(ctx, a.place, !!a.explore); else if (a.open === 'page' && a.page) ctx.navigate(a.page); else if (a.open === 'military') { window.dispatchEvent(new CustomEvent('io:military-encounter', {detail: {opponent: a.opponent ?? null, region: a.region ?? null, from: 'atlas'}})); ctx.navigate('Military'); } }, notify: m => { const st = document.getElementById('status'); if (st) st.textContent = m; }});
      status.remove();
    } catch (e) {
      status.textContent = 'The terrain atlas could not load (' + e.message + '). Showing the classic map.';
      setClassic(true);
    }
  };
  // Mount only when the Map page is actually visible, so MapLibre measures a real size.
  // enhance() runs before navigate() hides inactive pages, so decide after this task completes.
  setTimeout(() => {
    if (!section.isConnected) return;
    if (!section.hidden) { start(); return; }
    const mo = new MutationObserver(() => { if (!section.isConnected) mo.disconnect(); else if (!section.hidden) { mo.disconnect(); start(); } });
    mo.observe(section, {attributes: true, attributeFilter: ['hidden']});
  }, 0);
}

// Illustrated inventory on the Health & gear page (wardrobe-ui.js), loaded only when the page is shown. The
// classic equipment list stays below it.
function mountWardrobePage(ctx, section) {
  if (!section) return;
  const host = document.createElement('div'); host.className = 'ioWardrobeHost';
  section.querySelector('.pageHero')?.after(host) ?? section.prepend(host);
  const start = () => import('/wardrobe-ui.js?v=6').then(m => m.mountWardrobe(host, {api: ctx.rawApi})).catch(e => { host.textContent = 'The wardrobe could not load (' + e.message + ').'; });
  setTimeout(() => {
    if (!section.isConnected) return;
    if (!section.hidden) { start(); return; }
    const mo = new MutationObserver(() => { if (!section.isConnected) mo.disconnect(); else if (!section.hidden) { mo.disconnect(); start(); } });
    mo.observe(section, {attributes: true, attributeFilter: ['hidden']});
  }, 0);
}

// --- Entry point -------------------------------------------------------------------------------
let latestState = null;
// Bare choice buttons get explicit labels; the original choice is kept for screen readers.
function clarifyChoices(main) {
  for (const section of main.children) {
    const page = section.dataset.page;
    for (const b of section.querySelectorAll('button:not(.ioStep)')) {
      if (b.closest('.ioJourney, .ioAtlas')) continue;
      const label = clarifyLabel(page, b.dataset.ioRaw ?? b.textContent);
      if (!label) continue;
      b.dataset.ioRaw ??= b.textContent.trim(); b.textContent = label; b.classList.add('ioChoice');
    }
  }
  const rite = [...main.querySelectorAll('h2')].find(h => h.textContent === 'Rite of Becoming');
  if (rite && !rite.nextElementSibling?.nextElementSibling?.classList.contains('ioNote')) {
    const n = document.createElement('p'); n.className = 'ioNote';
    n.textContent = 'Your answer permanently shapes one of your traits. There is no wrong answer; the rite has four questions.';
    rite.nextElementSibling?.after(n);
  }
}
// The breadcrumb names the settlement the character stands in (not only the region): read once per day/region/journey.
let whereKey = null;
function whereAmI(ctx, s) {
  const jr = s.army?.journey;
  // #21: on the road you are not "at" the town you left (nav-shell statusLine shows the journey)
  const key = [s.day, s.region?.id, s.actor?.id, JSON.stringify(s.travel ?? null), jr?.destinationName ?? ''].join('|');
  if (whereKey === key) return; whereKey = key;
  if (jr) return;
  ctx.api('/exploration').then(ex => {
    const here = ex.places?.find(p => p.id === ex.location), town = here?.parent ? ex.places.find(p => p.id === here.parent) : null;
    window.__ioWhere = {region: s.region?.id, name: here ? (town && here.type === 'tavern' ? here.name + ' in ' + town.name : here.name) : null};
    const w = document.querySelector('.ioCrumb .ioWhere');
    if (w && here && !/^(Marching|Travelling|Army)/.test(w.textContent)) w.textContent = 'Your character is at ' + window.__ioWhere.name + ', ' + (s.region?.name ?? '');
  }).catch(() => {});
}
// Actions whose server rule is known and plainly unmet are shown as unavailable, with the reason and how to
// unlock them, instead of failing after the press. The server still decides; this only mirrors its rule.
export function gate(button, reason) {
  if (!button || !reason) return;
  button.disabled = true; button.title = reason; button.setAttribute('aria-disabled', 'true');
  const why = document.createElement('p'); why.className = 'ioNote ioWhy'; why.textContent = reason;
  why.id = 'ioWhy' + Math.random().toString(36).slice(2, 8); button.setAttribute('aria-describedby', why.id);
  button.after(why);
}
// integration.js spendTurn(): training, crafting, rituals, recruiting and battle each use one of 3 daily activity
// turns. The pages say how many are left, and once they are spent those actions wait for the next day.
export const TURN_ACTIONS = /— train for \d+ gold$|^Recruit (troops|levy)$|^Craft item \(|^Repair .+ \(\d+%\)$|^Perform ritual$|^Attack .+|^Field battle…$/;
export function turnsLeft(s) { const t = s?.actor?.turnBudget; return 3 - (t && t.day === s.day ? t.used ?? 0 : 0); }
function gateTurns(main, s) {
  const left = turnsLeft(s);
  for (const section of main.children) {
    const acts = [...section.querySelectorAll('button')].filter(b => TURN_ACTIONS.test((b.dataset.ioRaw ?? b.textContent).trim()));
    if (!acts.length) continue;
    if (!section.querySelector('.ioTurns')) {
      const n = document.createElement('p'); n.className = 'ioNote ioTurns'; n.setAttribute('role', 'status');
      n.textContent = left > 0 ? 'Activity turns today: ' + left + ' of 3 left (training, crafting, rituals, recruiting and battle each use one).' : 'You have used all 3 activity turns today. Training, crafting, rituals, recruiting and battle open again on day ' + (s.day + 1) + '.';
      (section.querySelector(':scope > .pageHero') ?? acts[0]).after(n);
    }
    if (left <= 0) for (const b of acts) if (!b.disabled) gate(b, 'No activity turns left today: this opens again on day ' + (s.day + 1) + '.');
  }
}
// Realm cards (#21, owner feedback): unrest, loyalty and fortification are seen live only where you stand or what you
// hold (visibility.js observedRegions). Distant holdings may carry the last report your stewards sent
// (lane #19: reportedDay); anything else is fog of war and is said as such, never "unknown"/"undefined".
export function realmLine(r, s) {
  const here = s.actor?.regionId === r.id || s.region?.id === r.id, mine = r.owner === s.actor?.id;
  const nums = ['unrest', 'loyalty', 'fortification'].every(k => typeof r[k] === 'number');
  const values = nums ? 'Unrest ' + r.unrest + ' · Loyalty ' + r.loyalty + ' · Fortification ' + r.fortification : null;
  if (nums && Number.isFinite(r.reportedDay)) { const age = (s.day ?? r.reportedDay) - r.reportedDay; return {text: values + ' — last report from your stewards, day ' + r.reportedDay + (age > 0 ? ' (' + age + (age === 1 ? ' day' : ' days') + ' old)' : ' (today)') + '.', live: false}; }
  if (nums) return {text: values + (here ? ' — seen with your own eyes: you are here.' : mine ? ' — your holding.' : '.'), live: true};
  if (mine) return {text: 'No report yet from your stewards in ' + r.name + '. Their report comes by road; visit to see it yourself.', live: false};
  return {text: 'No recent report. You neither hold ' + r.name + ' nor stand in it, so its unrest, loyalty and defences are not known to you. Travel there to see for yourself.', live: false};
}
function realmReports(main, s) {
  const sec = sectionOf(main, 'Realm'); if (!sec) return;
  const byName = new Map((s.regions ?? []).map(r => [r.name, r]));
  for (const card of sec.querySelectorAll('article')) {
    const r = byName.get(card.querySelector('h3')?.textContent?.trim()); if (!r) continue;
    const p = [...card.querySelectorAll('p')].find(x => /^Unrest /.test(x.textContent)); if (!p) continue;
    const line = realmLine(r, s); p.textContent = line.text; p.classList.add('ioRealmReport', line.live ? 'ioLive' : 'ioReported');
  }
}
// The shorter-road notice on the atlas page (reroute-banner.js): only while on a journey, from the server's view.
function atlasRerouteNotice(ctx, section) {
  if (!section || !ctx.s?.army?.journey) return;
  ctx.api('/exploration').then(async ex => {
    if (!section.isConnected || !ex?.journeyView) return;
    const {mountRerouteBanner} = await import('./reroute-banner.js?v=1');
    let holder = section.querySelector(':scope > .ioRerouteHolder');
    if (!holder) { holder = document.createElement('div'); holder.className = 'ioRerouteHolder'; (section.querySelector(':scope > .pageHero') ?? section.firstChild)?.after?.(holder) ?? section.prepend(holder); }
    mountRerouteBanner(holder, ex.journeyView, {run: () => ctx.api('/army', {action: 'reroute'}), act: window.ioAct});
  }).catch(() => {});
}
export function plotSearchWhy(s) {
  const a = s.actor ?? {}, r = s.region ?? {};
  if (r.owner !== a.id) return 'Only the ruler of ' + (r.name ?? 'this region') + ' can have it searched for plots. You must hold the region you stand in.';
  if (a.lastPlotSearch === s.day) return 'Your agents already searched ' + r.name + ' today. Search again tomorrow.';
  if ((a.gold ?? 0) < 15) return 'A search costs 15 gold; you have ' + (a.gold ?? 0) + '.';
  return null;
}
function gateKnownRules(main, s) {
  gateTurns(main, s);
  // dynastic.js: a proposal needs courtship allowed by both (players start with it off) and none of yours pending
  const marriage = sectionOf(main, 'Dynastic marriage');
  if (marriage) {
    const raw = b => (b.dataset.ioRaw ?? b.textContent).trim(), on = s.actor?.romance?.courtshipEnabled === true;
    for (const b of marriage.querySelectorAll('button')) if (raw(b) === (on ? 'Allow courtship' : 'Disable courtship')) b.remove(); // only the switch that does something
    const propose = [...marriage.querySelectorAll('button')].find(b => raw(b) === 'Propose marriage');
    if (propose && !on) gate(propose, 'Courtship is off for you. Choose "Allow courtship" first; the person you propose to must allow it too.');
    else if (propose && (s.dynastic ?? []).some(o => o.from === s.actor.id && o.status === 'pending')) gate(propose, 'Your earlier proposal is still awaiting an answer. Withdraw it to propose again.');
  }
  const raw = b => (b.dataset.ioRaw ?? b.textContent).trim();
  // succession.js investigate: only the ruler of the region where you stand, 15 gold, once a day. (It was drawn on the
  // animal formations page by mistake; mobile.html now puts it under Sovereign decisions.)
  for (const b of main.querySelectorAll('button')) if (/^Investigate local conspiracies/.test(raw(b))) {
    const why = plotSearchWhy(s); b.textContent = 'Search ' + (s.region?.name ?? 'your region') + ' for plots against you (15 gold)';
    if (why) gate(b, why);
  }
  // professions.js: at most 3 active professions
  const jobs = sectionOf(main, 'Professions'), active = Object.values(s.careers?.records ?? {}).filter(c => c?.active).length;
  if (jobs && active >= 3) for (const b of jobs.querySelectorAll('button')) if (!b.disabled && /^join \w+$/.test(raw(b))) gate(b, 'You already follow 3 professions, the most anyone can. Retire from one to take up another.');
  // service.js: answering needs someone's request; leaving needs a patron
  const service = sectionOf(main, 'Service'), sv = s.service ?? {};
  if (service) for (const b of service.querySelectorAll('button')) {
    if (b.disabled) continue;
    if (/^(accept|decline)$/.test(raw(b)) && !(sv.requests ?? []).length) gate(b, 'No one has asked to enter your service.');
    else if (raw(b) === 'leave' && !sv.tie) gate(b, 'You serve no patron.');
  }
  // naval.js navalAction(): every order needs ships of your own on this coast
  const fleet = sectionOf(main, 'Fleet and ports');
  if (fleet && !((s.military?.ships ?? 0) > 0)) for (const b of fleet.querySelectorAll('button')) if (!b.disabled && /^(Sail to |Blockade port$|Lift blockade$|Engage fleet of )/.test((b.dataset.ioRaw ?? b.textContent).trim())) gate(b, 'You have no ships. Build them under Military › Campaigns & sieges › War chest (20 gold each, on a coast).');
  const ruler = (s.regions ?? []).some(r => r.owner === s.actor?.id);
  const court = sectionOf(main, 'Court');
  const appoint = court && [...court.querySelectorAll('button')].find(b => (b.dataset.ioRaw ?? b.textContent).trim() === 'Appoint officer');
  // intrigue.js: appointing needs a realm of your own, and the officer must be your sworn vassal in it
  if (appoint && !ruler) gate(appoint, 'Only a ruler can appoint court officers, and only from their own sworn vassals. Hold a realm first (Realm affairs → Fealty and Succession).');
  // intrigue.js: peace and alliance are offered ruler to ruler
  if (court && !ruler) for (const b of court.querySelectorAll('button')) if (/^(peace|alliance)$/.test((b.dataset.ioRaw ?? '').trim())) gate(b, 'Peace and alliances are offered between rulers. You will be able to propose them once you hold a realm.');
}
// Generic refusals become reasons and next steps. Records the last action request so the reason can use it.
let lastAction = null;
function installRefusalHelp() {
  if (globalThis.__ioRefusalHelp || typeof document === 'undefined') return;
  globalThis.__ioRefusalHelp = true;
  const native = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    try { if (init?.method === 'POST') lastAction = {route: new URL(String(input), location.href).pathname, body: JSON.parse(init.body ?? '{}')}; } catch {}
    return native(input, init);
  };
  const status = document.getElementById('status');
  if (!status) return;
  new MutationObserver(() => {
    const text = status.textContent.trim();
    if (!text || status.dataset.ioExplained === text) return;
    const why = explainRefusal(lastAction?.route, lastAction?.body, text, latestState);
    if (!why) return;
    const full = text.charAt(0).toUpperCase() + text.slice(1) + '. ' + why;
    status.dataset.ioExplained = full; status.textContent = full;
  }).observe(status, {childList: true, characterData: true, subtree: true});
}
// gameplay-006: contextual journeys computed from /state (journeys.js); the server enforces every rule.
function journeys(ctx, main, s) {
  latestState = s; installIdPrompt(() => latestState);
  const on = (page, title, options) => { const sec = sectionOf(main, page); if (sec && options.length) renderOptions(ctx, sec, title, options); };
  const guild = sectionOf(main, 'Guilds & contracts') ? 'Guilds & contracts' : 'Professions';
  for (const i of s.institutions ?? []) on(guild, i.name, institutionOptions(i, s).filter(o => o.note || !['apply', 'leave', 'patronize'].includes(o.body?.action)));
  on('Dynastic marriage', 'Marriage and regency', familyOptions(s));
  on('Feasts and hospitality', 'Host a gathering', hospitalityOptions(s));
  on('Dynastic marriage', 'Win their trust', hospitalityOptions(s));
  on('Succession and councils', 'Your claims', claimOptions(s));
  on('Professions', 'Professional rivals', rivalryOptions(s));
  on(sectionOf(main, 'Governance') ? 'Governance' : 'Realm', 'Ruler\u2019s orders', rulerOptions(s));
  on('Court', 'Your factions', factionOptions(s));
  const lines = journalLines(s);
  const chron = sectionOf(main, 'Chronicle') ?? sectionOf(main, 'Overview');
  if (chron && lines.length) {
    const box = document.createElement('div'); box.className = 'ioCard ioJournal';
    const h = document.createElement('h3'); h.textContent = 'Your deeds'; box.append(h);
    for (const t of lines) { const p = document.createElement('p'); p.textContent = t; box.append(p); }
    chron.append(box);
  }
}
// --- The Right of Absence: presence, standing orders, vacation, regent, exile (absence.js) --------------------
const ORDER_LABELS = {hold: 'Hold position', retreat: 'Retreat from foreign campaigns', defend: 'Defend my holdings', trade: 'Keep existing trade', pause: 'Make no trades', sellSurplus: 'Sell surplus goods', maintain: 'Maintain the household', provide: 'Provide allowances to children'};
function absenceCard(ctx, overview) {
  const {s, api, rawApi} = ctx, c = controls(ctx);
  if (!s?.actor || !rawApi) return;
  const box = c.el('div', '', overview); box.className = 'ioCard ioAbsence';
  c.heading(box, 'Absence and standing orders');
  rawApi('/absence').then(v => {
    if (!v || v.error) { c.note(box, 'Absence settings are unavailable right now.'); return; }
    if (v.exile) c.note(box, v.exile.former ? 'You are in protected exile in ' + v.exile.haven + '. Your personal wealth, possessions, heirlooms and claims remain yours.' : 'Your household is in protected exile in ' + v.exile.haven + '.').className = 'ioNote ioStatus';
    else if (v.protected) c.note(box, v.protection).className = 'ioNote ioStatus';
    c.note(box, v.rightOfAbsence);
    if (v.sovereign && v.sovereign.stage !== 'active') c.note(box, v.sovereign.stage === 'vacation' ? 'Your realm is governed by your orders while you are on vacation.' : 'Your realm is under regency while you are away.');
    for (const p of v.proceedingsAgainstMe ?? []) if (p.status === 'notice') c.note(box, 'Your council has voted to transfer your crown to ' + (p.successor ?? 'a successor') + '. Your return before ' + new Date(p.noticeEndsAt).toLocaleString() + ' sets the decision aside.').className = 'ioNote ioStatus';
    if ((s.actor.age ?? 0) < 18) return;
    const picks = {};
    for (const [k, list] of Object.entries(v.choices ?? {})) { c.el('label', k[0].toUpperCase() + k.slice(1) + ' orders ', box); picks[k] = c.select(box, list.map(x => [x, ORDER_LABELS[x] ?? x])); picks[k].value = v.orders[k]; }
    c.button(box, 'Save standing orders', () => api('/absence/orders', Object.fromEntries(Object.entries(picks).map(([k, e]) => [k, e.value]))));
    const people = (s.localContacts ?? []).slice(0, 40);
    if (v.delegate) { c.note(box, 'Your ' + v.delegate.scope + ': ' + (v.delegate.name ?? v.delegate.delegate) + '.'); c.button(box, 'Revoke delegation', () => api('/absence/delegate', {action: 'revoke'})); }
    else if (people.length) { const who = c.select(box, people.map(p => [p.id, p.name])); const scope = c.select(box, [['regent', 'as regent'], ['steward', 'as steward']]); c.button(box, 'Name delegate', () => api('/absence/delegate', {delegate: who.value, scope: scope.value})); }
    const vac = v.vacation;
    if (vac && ['scheduled', 'active'].includes(vac.status)) { c.note(box, (vac.status === 'active' ? 'On vacation until ' : 'Vacation begins ' + new Date(vac.startsAt).toLocaleString() + ', ends ') + new Date(vac.endsAt).toLocaleString() + '. Aggressive actions are paused.'); c.button(box, vac.status === 'active' ? 'End vacation' : 'Cancel vacation', () => api('/absence/vacation', {action: 'end'})); }
    else { const days = c.number(box, 'Vacation days', 1, v.rules?.vacationMaxDays ?? 30); c.button(box, 'Declare vacation', () => api('/absence/vacation', {days: Number(days.value)})); }
    for (const x of v.pendingAnswers ?? []) { c.note(box, x.name + ' asks for ' + (x.kind === 'settlement' ? 'a peaceful settlement (' + x.gold + ' gold)' : 'leave to return') + '.'); c.button(box, 'Accept', () => api('/absence/exile', {action: 'answer', former: x.former, accept: true})); c.button(box, 'Decline', () => api('/absence/exile', {action: 'answer', former: x.former, accept: false})); }
    for (const r of v.exile?.returnPaths ?? []) if (r.route === '/absence/exile') c.button(box, PRETTY(r.path), () => api(r.route, r.body)); else c.note(box, PRETTY(r.path) + (r.note ? ' — ' + r.note : ''));
    for (const r of v.reviewable ?? []) c.button(box, 'Open council review of ' + r.name, () => api('/absence/council', {action: 'openReview', sovereign: r.sovereign}));
    for (const p of v.council ?? []) if (p.status === 'voting' && p.myVote === null) { c.button(box, 'Vote for removal of ' + p.sovereignName, () => api('/absence/council', {action: 'vote', record: p.id, yes: true})); c.button(box, 'Vote against', () => api('/absence/council', {action: 'vote', record: p.id, yes: false})); }
  }).catch(() => c.note(box, 'Absence settings are unavailable right now.'));
}

// --- Trading-house scale (commerce.js): branches, bulk buying, warehouses, shipping, supply contracts --------------
function commerceControls(ctx, section) {
  const {s, api} = ctx, c = controls(ctx), view = s.enterprises;
  const houses = (view?.records ?? []).filter(e => e.owner === s.actor.id && e.status === 'active');
  if (!houses.length || (s.actor.age ?? 0) < 18) return;
  const name = id => (s.regions ?? []).find(r => r.id === id)?.name ?? id;
  for (const e of houses) {
    const sc = e.scale ?? {locations: [e.region], lotCap: 100, efficiency: 1, staff: 0};
    const box = c.el('div', '', section); box.className = 'ioCard';
    c.heading(box, e.name + ': locations and trade');
    c.note(box, 'Locations: ' + sc.locations.map(name).join(', ') + ' · staff ' + sc.staff + ' · transport efficiency ×' + sc.efficiency + ' · largest order ' + sc.lotCap + ' units');
    if (!sc.locations.includes(s.actor.regionId)) c.button(box, 'Open a branch here (100 gold, then 3 a week)', () => api('/enterprise', {action: 'openBranch', business: e.id}));
    const good = c.select(box, ['food', 'wood', 'iron'].map(g => [g, g]));
    const qty = c.number(box, 'Quantity', 1, sc.lotCap);
    const where = c.select(box, [['', 'Buy here and carry it'], ...sc.locations.map(r => [r, 'Factor buys and stores in ' + name(r)])]);
    c.button(box, 'Buy in bulk', () => api('/enterprise', {action: 'buy', business: e.id, good: good.value, count: Number(qty.value), ...(where.value ? {at: where.value} : {})}));
    for (const cg of (view.cargo ?? []).filter(x => x.business === e.id)) {
      if (cg.status === 'held' && sc.locations.includes(s.actor.regionId)) c.button(box, 'Store ' + cg.count + ' ' + cg.good + ' in the warehouse here', () => api('/enterprise', {action: 'store', business: e.id, cargo: cg.id}));
      if (cg.status === 'stored') {
        c.note(box, cg.count + ' ' + cg.good + ' stored in ' + name(cg.location) + ' (cost ' + (cg.cost + (cg.freight ?? 0)) + ')');
        if (cg.origin !== cg.location) c.button(box, 'Factor sells ' + cg.count + ' ' + cg.good + ' in ' + name(cg.location), () => api('/enterprise', {action: 'sell', business: e.id, cargo: cg.id}));
        for (const to of sc.locations.filter(r => r !== cg.location)) c.button(box, 'Ship ' + cg.count + ' ' + cg.good + ' to ' + name(to), () => api('/enterprise', {action: 'ship', business: e.id, cargo: cg.id, to}));
      }
      if (cg.status === 'shipping') c.note(box, cg.count + ' ' + cg.good + ' on the road to ' + name(cg.to) + ', due day ' + cg.due);
    }
    c.heading(box, 'Supply contracts');
    for (const k of (view.contracts ?? []).filter(k => k.business === e.id)) c.note(box, name(k.region) + ': ' + k.quantity + ' ' + k.good + ' a week at ' + k.price + ' each — ' + k.status + ' (' + k.delivered + '/' + k.weeks + ' delivered' + (k.missed ? ', ' + k.missed + ' missed' : '') + ')');
    const region = c.select(box, sc.locations.map(r => [r, name(r)]));
    const weeks = c.number(box, 'Weeks', 1, 8);
    c.button(box, 'Offer a supply contract to a short market', () => api('/enterprise', {action: 'contract', business: e.id, region: region.value, good: good.value, quantity: Math.max(5, Number(qty.value)), weeks: Number(weeks.value)}));
  }
}

// #21 settlement states: travelling shows the journey, not a town; from afar the scene is shown only on request.
const UX21_CSS = `.ioTownTravelling .ioTownStage,.ioTownTravelling .ioTownPanel,.ioTownTravelling .ioTownList,.ioTownAbsent:not(.ioTownPeek) .ioTownStage{display:none!important}
.ioTownTravel h4{margin:0 0 4px}.ioTownTrip{height:10px;border-radius:5px;background:#2c3036;border:1px solid #6b5532;overflow:hidden;margin:8px 0}.ioTownTrip span{display:block;height:100%;background:linear-gradient(90deg,#8e7954,#e6c47a)}
.ioTownBrowse>summary{cursor:pointer;padding:6px 0;color:#d8c6a0}.ioTownBrowse select{max-width:100%}
.ioFamilyLink{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.ioFamilyLink button{margin:0}
.ioWarChest .ioWhy:empty{display:none}.ioWhy[hidden]{display:none!important}
.ioTiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(12rem,1fr));gap:.5rem;margin:.5rem 0}.ioTile{display:flex;gap:.6rem;align-items:center;padding:.5rem .6rem;border:1px solid rgba(214,177,94,.3);border-radius:10px;background:rgba(255,255,255,.03);flex-wrap:wrap}
.ioTile.ioCurrent{border-color:var(--io-gold,#d6b15e)}.ioTile.ioGone{opacity:.6}.ioAvatar{flex:none;width:2.4rem;height:2.4rem;border-radius:50%;display:grid;place-items:center;background:rgba(214,177,94,.18);color:var(--io-gold,#d6b15e);font-weight:700}
.ioTile>div{display:flex;flex-direction:column;min-width:0;flex:1}.ioTileLine{font-size:.85em;opacity:.85}.ioTile>button{flex-basis:100%}.ioHouseAct{margin:.6rem 0}.ioHouseAct .ioNote{margin:.25rem 0 0}
.ioTimeline{list-style:none;padding:0;margin:.4rem 0}.ioTimelineItem{padding:.35rem 0 .35rem .8rem;border-left:2px solid rgba(214,177,94,.4)}.ioTimelineDay{display:inline-block;min-width:4.5rem;opacity:.8}.ioTimelineKind{color:var(--io-gold,#d6b15e)}
.ioRerouteBanner{border-color:var(--io-gold,#d6b15e);margin:.5rem 0}.ioRerouteBanner .ioRow{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.4rem}
.ioTripCan{margin-top:.6rem}.ioTripCan summary{cursor:pointer;font-weight:600}.ioTripCanList{list-style:none;padding:0;margin:.4rem 0;display:grid;gap:.35rem}.ioTripCanList button{width:100%;text-align:left}.ioCannot .ioWhy{margin:.15rem 0 0;font-size:.85em}
.ioTripActs{display:flex;flex-wrap:wrap;gap:.5rem;align-items:flex-start}.ioTripOffer{flex:1 1 15rem;min-width:0}.ioTripOffer>button{width:100%}.ioTripOffer .ioNote{margin:.3rem 0 0;font-size:.9em}.ioTripOutcome{margin:.6rem 0}
.ioTownTravelling .ioTownHead>h3,.ioTownTravelling .ioCinematic,.ioTownTravelling .ioTownContext{display:none!important}
.ioBriefGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(10.5rem,1fr));gap:.45rem .8rem;margin:.5rem 0}
.ioBriefGrid dt{font-size:.78rem;color:#b9ab8e;text-transform:uppercase;letter-spacing:.05em}
.ioBriefGrid dd{margin:0;font-weight:600;color:#f1e6cf}
.ioPropPreview{background:rgba(207,174,107,.08);border-left:3px solid #a07a45;padding:.45rem .7rem;border-radius:0 6px 6px 0}
.ioTreasuryBreakdown{margin:.5rem 0;padding:.45rem .7rem;border:1px solid rgba(160,122,69,.38);border-radius:6px;background:rgba(20,16,12,.55)}
.ioTreasuryBreakdown>summary{cursor:pointer;color:#e0c78f;font-weight:600;min-height:36px;display:flex;align-items:center}
.ioWorksiteRow{padding:.55rem .7rem;margin:.45rem 0;border:1px solid rgba(160,122,69,.35);border-radius:6px;background:rgba(255,255,255,.02)}
@media (max-width:899px){body.ioShell #ioNotices{bottom:74px!important;left:10px!important;right:10px!important;max-width:none!important}}`;
export function enhance(ctx) {
  const {main, s, el, navigate} = ctx;
  if (!s?.actor) return;
  if (!document.getElementById('ioUx21Css')) { const st = document.createElement('style'); st.id = 'ioUx21Css'; st.textContent = UX21_CSS; document.head.append(st); }
  const wrapped = {...ctx, rawApi: ctx.api};
  mountDecisionInbox({api: ctx.api, main, navigate}).then(v => { const bell = document.querySelector('.ioBell'); if (v && bell) bell.dataset.ioServed = '1'; }).catch(() => {}); // #24 read-only decision inbox; the bell count is the server's from now on
  // Guide on the Overview page.
  const overview = sectionOf(main, 'Overview');
  if (overview) {
    stewardBriefingCard(wrapped, overview);
    consequenceCard(ctx, overview);
    absenceCard(wrapped, overview);
    const box = el('div', '', overview); box.className = 'ioCard ioGuide';
    const h = el('h3', 'What can I do now?', box); h.className = 'ioHeading';
    for (const step of nextSteps(s)) {
      if (step.page && sectionOf(main, step.page)) { const b = el('button', step.text + ' →', box); b.className = 'ioStep'; b.onclick = () => navigate(step.page); }
      else el('p', step.text, box).className = 'ioNote';
    }
  }
  const fealtyPage = sectionOf(main, 'Fealty'); if (fealtyPage) fealtyLordLabels(wrapped, fealtyPage);
  const military = sectionOf(main, 'Military'); if (military) { readableArmy(s, military); militaryControls(wrapped, military); }
  const market = sectionOf(main, 'Market'); if (market) { marketCards(wrapped, market); productionControls(wrapped, market); }
  const trading = sectionOf(main, 'Trading houses') ?? market; if (trading) commerceControls(wrapped, trading);
  const guilds = sectionOf(main, 'Guilds & contracts') ?? sectionOf(main, 'Professions'); if (guilds) { institutionControls(wrapped, guilds); livelihoodControls(wrapped, guilds); knowledgeControls(wrapped, guilds); }
  const family = sectionOf(main, 'Family'); if (family) { householdCards(wrapped, family); familyLinkRows(wrapped, family); familyGrantControls(wrapped, family); }
  const chronicle = sectionOf(main, 'Family chronicles'); if (chronicle) familyChronicleList(wrapped, chronicle);
  const people = sectionOf(main, 'People of the realm') ?? sectionOf(main, 'Family'); if (people) societyControls(wrapped, people);
  const realm = sectionOf(main, 'Governance') ?? sectionOf(main, 'Realm'); if (realm) rulerControls(wrapped, realm);
  const notes = {'Succession and councils': 'Claims need a bloodline tie to a realm’s ruling house; allegiance requests need a lord who will accept you. Unavailable choices explain why when pressed.',
    'Court': 'Appointing officers and diplomacy require holding a lordship or office. Swear fealty and rise in rank to unlock them.'};
  for (const [pageName, text] of Object.entries(notes)) { const sec = sectionOf(main, pageName); if (sec && !(s.regions ?? []).some(r => r.owner === s.actor.id)) { const n = el('p', text, sec); n.className = 'ioCard ioNote'; sec.querySelector('.pageHero')?.after(n); } }
  const missionsPage = sectionOf(main, 'Missions'); if (missionsPage) missionHelp(wrapped, missionsPage);
  const beliefs = sectionOf(main, 'Beliefs'); if (beliefs) ritualControls(wrapped, beliefs);
  const campaigns = sectionOf(main, 'Campaigns'); if (campaigns) warChestControls(wrapped, campaigns);
  const estatesPage = sectionOf(main, 'Campaigns') ?? sectionOf(main, 'Estates'); if (estatesPage) { propertyControls(wrapped, estatesPage); worksiteControls(wrapped, estatesPage); }
  const estatesOnly = sectionOf(main, 'Estates'); if (estatesOnly && estatesOnly !== estatesPage) worksiteControls(wrapped, estatesOnly);
  journeys(wrapped, main, s);
  clarifyChoices(main);
  gateKnownRules(main, s);
  installRefusalHelp();
  idPickers(wrapped, main);
  readableJson(main);
  realmReports(main, s);
  collapseLongLists(main);
  tidy(main, s);
  for (const section of main.children) if (isEmpty(section)) {
    const p = el('p', HINTS[section.dataset.page] ?? 'Nothing to show here yet. This part of your story opens as your character gains family, holdings, offices or a calling.', section);
    p.className = 'ioEmpty';
  }
  whereAmI(ctx, s);
  if (s.party?.invite || s.party?.mission || ['invited', 'active'].includes(s.party?.bout?.status)) import('./player-party-ui.js?v=3').then(m => m.checkParty({api: ctx.rawApi, refresh: ctx.refresh, view: s.party.invite ? s.party : null})).catch(() => {});
  mountDefaultAtlas(wrapped, sectionOf(main, 'Map'));
  atlasRerouteNotice(wrapped, sectionOf(main, 'Map'));
  mountWardrobePage(wrapped, sectionOf(main, 'Health & gear'));
  setTimeout(() => { const d = sectionOf(main, 'Daily life'); if (d?.isConnected) mountTown(wrapped, d); }, 0);
}
if (typeof window !== 'undefined') window.IronIntegration = {enhance};
