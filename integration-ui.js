// Iron Oath gameplay integration layer (v0.40).
// Loaded by mobile.html; enhance() runs after every full render. It connects existing server
// systems that had no controls, makes the terrain atlas the default world map, explains empty
// pages, and adds a "What can I do now?" guide. It adds no mechanics: every control calls an
// existing route with the payload that route already accepts.

const HINTS = {
  'Generational ambitions': 'Ambitions appear once your house has heirs and holdings. Start a family (Household → Family) or acquire property (Realm affairs → Campaigns → Buy property).',
  'Family chronicles': 'Your family chronicle fills as days pass and your household marries, has children and acts. Advance through Missions and daily activities.',
  'House ambitions': 'House ambitions unlock when your house has members besides you. Invite family or create a descendant in Household → Family.',
  'Dynastic wealth': 'Dynastic wealth tracks shared holdings. Buy property or found a trading house to begin.',
  'Sacred studies': 'Sacred studies require a sacred profession (seer, witch, sorcerer, clergy). Join one in Livelihood → Professions.',
  'Rowan chronicle': 'Sir Rowan Peregrine acts on his own; his deeds are recorded here as the days pass.',
  'Faith & council': 'Councils and faith leadership appear once you have chosen a faith (Other pursuits → Beliefs) and a council forms in your region.',
  'Dispatches': 'Dispatches from your lord, vassals and family arrive as the world advances each day.',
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
  const box = c.el('div', '', section); box.className = 'ioCard';
  c.heading(box, 'Battle');
  const opponents = s.opponents ?? [];
  if (!opponents.length) c.note(box, 'No hostile armies are in ' + (s.region?.name ?? 'your region') + '. Battles happen when your realm is at war and enemy forces are present.');
  for (const o of opponents) {
    c.note(box, o.name + ' — ' + (o.soldiers == null ? 'strength unknown (no recent scouting report)' : o.soldiers + ' soldiers'));
    if (a.soldiers > 0) c.button(box, 'Attack ' + o.name, () => { if (confirm('Attack ' + o.name + '? Battle costs a daily turn.')) return api('/battle', {defender: o.id}); });
  }
  if (!(a.soldiers > 0)) c.note(box, 'You have no soldiers. Recruit above to field an army.');
  if (a.soldiers > 0) {
    c.heading(box, 'Demobilize');
    c.note(box, 'Return soldiers raised in this region to their homes.');
    const n = c.number(box, 'Soldiers', 1, a.soldiers);
    c.button(box, 'Demobilize soldiers', () => api('/demobilize', {count: Number(n.value)}));
  }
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

// --- Default atlas -----------------------------------------------------------------------------
let atlasModule = null;
function mountDefaultAtlas(ctx, section) {
  if (!section) return;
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
      atlasModule ??= await import('/atlas-client.js?v=0.40.0');
      await atlasModule.mountAtlas({container: holder, state: ctx.s, api: ctx.rawApi, act: async (path, body) => { await ctx.rawApi(path, body); await ctx.refresh(); }, notify: m => { const st = document.getElementById('status'); if (st) st.textContent = m; }});
      status.remove();
    } catch (e) {
      status.textContent = 'The terrain atlas could not load (' + e.message + '). Showing the classic map.';
      setClassic(true);
    }
  };
  // Mount only when the Map page is actually visible, so MapLibre measures a real size.
  if (!section.hidden) start();
  else {
    const mo = new MutationObserver(() => { if (!section.hidden) { mo.disconnect(); start(); } });
    mo.observe(section, {attributes: true, attributeFilter: ['hidden']});
  }
}

// --- Entry point -------------------------------------------------------------------------------
export function enhance(ctx) {
  const {main, s, el, navigate} = ctx;
  if (!s?.actor) return;
  const wrapped = {...ctx, rawApi: ctx.api};
  // Guide on the Overview page.
  const overview = sectionOf(main, 'Overview');
  if (overview) {
    const box = el('div', '', overview); box.className = 'ioCard ioGuide';
    const h = el('h3', 'What can I do now?', box); h.className = 'ioHeading';
    for (const step of nextSteps(s)) {
      if (step.page && sectionOf(main, step.page)) { const b = el('button', step.text + ' →', box); b.className = 'ioStep'; b.onclick = () => navigate(step.page); }
      else el('p', step.text, box).className = 'ioNote';
    }
  }
  const military = sectionOf(main, 'Military'); if (military) militaryControls(wrapped, military);
  const market = sectionOf(main, 'Market'); if (market) productionControls(wrapped, market);
  const guilds = sectionOf(main, 'Guilds & contracts') ?? sectionOf(main, 'Professions'); if (guilds) { institutionControls(wrapped, guilds); livelihoodControls(wrapped, guilds); }
  const family = sectionOf(main, 'Family'); if (family) familyGrantControls(wrapped, family);
  const realm = sectionOf(main, 'Governance') ?? sectionOf(main, 'Realm'); if (realm) rulerControls(wrapped, realm);
  const beliefs = sectionOf(main, 'Beliefs'); if (beliefs) ritualControls(wrapped, beliefs);
  tidy(main, s);
  for (const section of main.children) if (isEmpty(section)) {
    const p = el('p', HINTS[section.dataset.page] ?? 'Nothing to show here yet. This part of your story opens as your character gains family, holdings, offices or a calling.', section);
    p.className = 'ioEmpty';
  }
  mountDefaultAtlas(wrapped, sectionOf(main, 'Map'));
}
if (typeof window !== 'undefined') window.IronIntegration = {enhance};
