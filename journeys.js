// Player journeys (v0.40, gameplay-006). Pure option builders turn /state into the contextual actions a
// player can take, using the same role, place and treasury conditions the server enforces (the server
// remains the authority). Renderers attach them to existing pages. Loaded lazily by integration-ui.js.

const BUILD = {guild: 'workshop', academy: 'library', coven: 'sanctuary', militaryOrder: 'trainingHall', religiousOrder: 'chapel', householdSchool: 'school'};
const PROJECT = {guild: 'tradeFair', academy: 'research', coven: 'herbalGarden', militaryOrder: 'drill', religiousOrder: 'charity', householdSchool: 'instruction'};
const PETITIONS = ['marketAccess', 'taxRelief', 'publicWorks'];
const ROYAL = ['revoke', 'close', 'seize', 'destroy'];
export const words = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
const people = (s, ids) => ids.map(id => ({value: id, label: nameOf(s, id)}));
export function nameOf(s, id) {
  if (id === s.actor?.id) return s.actor.name;
  return (s.localContacts ?? []).find(c => c.id === id)?.name ?? (s.family ?? []).find(c => c.id === id)?.name ?? 'a member';
}
const amount = (key = 'amount', min = 1, value = 10) => ({kind: 'number', key, min, value});

export function institutionOptions(i, s) {
  const me = s.actor.id, day = s.day, out = [], add = (label, body, extra = {}) => out.push({label, route: '/institution', body: {institution: i.id, ...body}, ...extra});
  const member = !!i.members?.[me], leader = i.leader === me, local = i.region === s.actor.regionId;
  const ruler = local && s.region?.owner === me, p = i.politics ?? {}, crisis = p.crisis?.status === 'pending' ? p.crisis : null;
  const steward = leader || (i.canonicalLibrary && me === 'rowan');
  const supporter = member || p.alumni?.[me] || p.patrons?.[me];
  if (i.closed) out.push({note: i.name + ' is closed' + (crisis ? ' under a royal order.' : '.')});
  if (!i.closed) {
    if (member && !leader) add('Donate to ' + i.name, {action: 'donate'}, {input: amount()});
    if (member && local && !i.apprentices?.[me]) {
      const active = Object.entries(s.actor.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k);
      if (active.length) add('Train with ' + i.name + ' (5 gold)', {action: 'train'}, {input: {kind: 'select', key: 'profession', options: active.map(v => ({value: v, label: words(v)}))}});
    }
    if (p.election && p.election.ends > day && member) {
      if (!p.election.candidates?.[me]) add('Stand for leadership of ' + i.name, {action: 'stand'});
      const cands = Object.keys(p.election.candidates ?? {});
      if (cands.length) add('Vote in the ' + i.name + ' election', {action: 'vote'}, {input: {kind: 'select', key: 'other', options: people(s, cands)}});
    }
    if (i.nominee === me && member) add('Accept succession to lead ' + i.name, {action: 'succeed'});
    if (leader) {
      if (!p.election) add('Call a leadership election', {action: 'election'});
      const others = Object.keys(i.members ?? {}).filter(x => x !== me);
      if (others.length) add('Nominate a successor', {action: 'nominate'}, {input: {kind: 'select', key: 'other', options: people(s, others)}});
      const apps = Object.keys(i.applications ?? {});
      if (apps.length) add('Admit an applicant', {action: 'admit'}, {input: {kind: 'select', key: 'other', options: people(s, apps)}});
      if (local && BUILD[i.type] && !i.property?.[BUILD[i.type]] && i.treasury >= 150) add('Build a ' + words(BUILD[i.type]) + ' (150 from treasury)', {action: 'build', kind: BUILD[i.type]});
      if (local && PROJECT[i.type] && !p.projects?.[PROJECT[i.type]] && i.treasury >= 50) add('Start project: ' + words(PROJECT[i.type]) + ' (50 from treasury)', {action: 'project', kind: PROJECT[i.type]});
      if (local && (i.influence ?? 0) >= 10) for (const kind of PETITIONS) if (p.petitions?.[kind]?.status !== 'pending') add('Petition the ruler for ' + words(kind), {action: 'petition', kind});
      if (local && (p.grievance ?? 0) >= 20 && (i.influence ?? 0) >= 20 && i.treasury >= 25 && !((p.suspensionUntil ?? 0) > day)) add('Suspend services in protest', {action: 'suspendServices'}, {confirm: 'Suspending services raises unrest in the region. Continue?'});
      const contacts = (s.localContacts ?? []).filter(c => c.id !== me);
      if (i.treasury >= 110 && contacts.length) add('Offer a loan from the treasury', {action: 'loan'}, {input: {kind: 'select', key: 'other', options: contacts.slice(0, 30).map(c => ({value: c.id, label: c.name}))}, input2: amount('amount', 10, 20)});
      const rivals = (s.institutions ?? []).filter(t => t.id !== i.id && t.region === i.region && t.type === i.type);
      if (rivals.length) add('Declare a rivalry', {action: 'rival'}, {input: {kind: 'select', key: 'other', options: rivals.map(t => ({value: t.id, label: t.name}))}});
    }
    for (const [loan, l] of Object.entries(p.loans ?? {})) {
      if (l.borrower !== me) continue;
      if (l.status === 'offered' && l.expires >= day) add('Accept loan of ' + l.principal + ' gold from ' + i.name, {action: 'acceptLoan', loan});
      if (l.status === 'active' && s.actor.gold >= l.balance) add('Repay ' + l.balance + ' gold to ' + i.name, {action: 'repay', loan});
    }
  }
  if (crisis) {
    if (steward && !crisis.appealed) add('Appeal to members and patrons against the royal order', {action: 'appeal'});
    if (steward && !crisis.evacuated && i.treasury >= 20) add('Evacuate the archives', {action: 'evacuate'});
    if (crisis.appealed && supporter && crisis.ruler !== me && !crisis.support?.[me]) {
      add('Fund the defence of ' + i.name, {action: 'support', kind: 'fund'}, {input: amount()});
      add('Mediate with the crown', {action: 'support', kind: 'mediate'});
      if (local && s.actor.soldiers > 0) add('Defend ' + i.name + ' with your soldiers', {action: 'support', kind: 'defend'});
      if (!local && s.actor.soldiers > 0 && s.actor.gold >= 10) add('Dispatch an expedition to defend it (10 gold)', {action: 'dispatchDefense'});
    }
    if (crisis.ruler === me) add('Withdraw the royal order', {action: 'withdrawOrder'});
  }
  if (ruler && !crisis && !i.closed) add('Issue a royal order against ' + i.name, {action: 'royalOrder'}, {input: {kind: 'select', key: 'kind', options: ROYAL.map(v => ({value: v, label: words(v)}))}, confirm: 'A royal order can close or destroy this institution after 14 days. Continue?'});
  for (const [kind, q] of Object.entries(p.petitions ?? {})) if (q.status === 'pending' && q.ruler === me && q.expires >= day) {
    add('Grant petition for ' + words(kind), {action: 'answerPetition', kind, accept: true});
    add('Refuse petition for ' + words(kind), {action: 'answerPetition', kind, accept: false});
  }
  const sanct = p.sanctuary;
  if (sanct?.status === 'requested' && sanct.ruler === me && sanct.expires >= day) {
    add('Grant sanctuary to ' + i.name, {action: 'answerSanctuary', accept: true});
    add('Refuse sanctuary to ' + i.name, {action: 'answerSanctuary', accept: false});
  }
  if (steward) {
    const dests = (s.destinations ?? []).filter(d => d.id !== i.region);
    if (!sanct || sanct.status === 'refused' || sanct.expires < day) { if (dests.length && (crisis || i.closed)) add('Seek sanctuary in another realm', {action: 'seekSanctuary'}, {input: {kind: 'select', key: 'destination', options: dests.map(d => ({value: d.id, label: d.name}))}}); }
    if (sanct?.status === 'accepted' && sanct.expires >= day) {
      if (!p.relocation && i.treasury >= 50) add('Relocate to ' + (dests.find(d => d.id === sanct.destination)?.name ?? 'the sanctuary'), {action: 'relocate'});
      if (p.archiveCampaign?.status !== 'active') add('Begin moving the archive', {action: 'archiveCampaign'});
    }
    if (i.closed && local && i.treasury >= 150 && !p.rebuild) add('Rebuild ' + i.name + ' (150 from treasury)', {action: 'rebuild'});
    const helpers = Object.keys(i.members ?? {}).filter(x => x !== me);
    if (p.archiveCampaign?.status === 'active' && helpers.length) add('Ask a member to carry archive copies', {action: 'requestArchiveTurn'}, {input: {kind: 'select', key: 'other', options: people(s, helpers)}});
  }
  const job = p.archiveCampaign;
  if (job?.status === 'active' && local && (steward || job.requests?.[me]?.status === 'pending')) add('Carry archive copies (2 gold)', {action: 'archiveTurn'});
  if (job?.requests?.[me]?.status === 'pending') add('Decline the archive request', {action: 'declineArchiveTurn'});
  if (i.archiveLost && local && (member || p.alumni?.[me]) && !p.recovery && s.actor.gold >= 10) add('Search for lost manuscripts (10 gold)', {action: 'recoverManuscript'});
  return out;
}

export function familyOptions(s) {
  const o = s.options ?? {}, out = [];
  if (!o.adult) return out;
  if (o.courtship?.married) out.push({note: 'You are married.'});
  else if (!o.courtship?.enabled) out.push({note: 'Courtship is off for you. Turn it on above to receive and make proposals.'});
  else if (!o.courtship.partners?.length) out.push({note: 'No unmarried adults here are open to courtship. Partners must live in your region and not be close kin.'});
  else {
    out.push({note: 'A partner accepts a proposal once their trust in you reaches 60. Raise trust by inviting them to gatherings below.'});
    out.push({label: 'Propose marriage', route: '/dynastic', body: {action: 'propose', gold: 0},
      input: {kind: 'select', key: 'other', options: o.courtship.partners.map(p => ({value: p.id, label: p.name + ' (' + p.age + ') \u00b7 trust ' + (p.trust ?? 0) + '/60'}))}, input2: amount('gold', 0, 0)});
  }
  for (const r of o.regency ?? []) out.push({label: 'Claim regency over your child\u2019s ' + words(r.kind ?? 'property'), route: '/economy', body: {action: 'regencyClaim', property: r.id}});
  return out;
}

// Gatherings: guests who attend gain trust in the host (+2 dinner to +7 festival, +3 for the honoured guest).
export const GATHERINGS = {dinner: [5, 5, 2], hunt: [10, 10, 3], banquet: [20, 20, 5], festival: [40, 40, 7]};
export function hospitalityOptions(s) {
  if (!s.options?.adult) return [];
  if (s.travel) return [{note: 'You are on the march. Gatherings need the host at home; leaving cancels any you have planned.'}];
  const recent = (s.hospitality?.events ?? s.hospitality ?? []);
  const mine = (Array.isArray(recent) ? recent : Object.values(recent)).filter(e => e?.host === s.actor.id).sort((a, b) => b.day - a.day);
  const out = [];
  const held = mine.find(e => e.status === 'held');
  if (held) {
    const words = {attended: 'attended (trust rose)', accepted: 'accepted but was not there when it was held', declined: 'declined', pending: 'never answered'};
    out.push({note: 'Your ' + held.kind + ' on day ' + held.day + ': ' + Object.entries(held.guests ?? {}).map(([id, st]) => nameOf(s, id) + ' ' + (words[st] ?? st)).join('; ') + '.'});
  }
  const hosted = mine.find(e => s.day - e.day < 7);
  if (hosted) return [...out, {note: 'You hosted a ' + hosted.kind + ' on day ' + hosted.day + '. You can host again on day ' + (hosted.day + 7) + '.'}];
  const partners = new Set((s.options.courtship?.partners ?? []).map(p => p.id));
  const guests = [...(s.options.courtship?.partners ?? []), ...(s.localContacts ?? []).filter(c => !partners.has(c.id))].slice(0, 40);
  if (!guests.length) return [...out, {note: 'Nobody is nearby to invite.'}];
  return [...out, {label: 'Host a gathering', route: '/hospitality', body: {action: 'host'},
    input: {kind: 'select', key: 'kind', options: Object.entries(GATHERINGS).map(([k, [g, f, b]]) => ({value: k, label: k + ' (' + g + ' gold, ' + f + ' food, +' + b + ' trust)'}))},
    input2: {kind: 'multi', key: 'guests', options: guests.map(c => ({value: c.id, label: c.name + (c.trust != null ? ' \u00b7 trust ' + c.trust : '')}))},
    after: body => ({...body, honored: body.guests?.[0] ?? null})}];
}

export function claimOptions(s) {
  const claims = s.options?.claims ?? [];
  if (!s.options?.adult) return [];
  if (!claims.length) return [{note: 'You have no bloodline claim. Claims come from descent from a ruler or from a displaced ruling family.'}];
  return claims.map(r => ({label: 'Press your claim to ' + r.name, route: '/succession', body: {action: 'claim', region: r.id}, confirm: 'Pressing a claim challenges the current ruler. Continue?'}));
}

export function rivalryOptions(s) {
  const out = [];
  for (const r of s.options?.rivals ?? []) for (const profession of r.professions)
    out.push({label: 'Challenge ' + r.name + ' as a rival ' + words(profession), route: '/economy', body: {action: 'rival', other: r.id, profession}});
  return out.slice(0, 8);
}

export function rulerOptions(s) {
  const out = [], r = s.region, me = s.actor.id;
  if (!r || r.owner !== me) return out;
  out.push({label: 'Run counter-intelligence in ' + r.name + ' (10 gold, 7 days)', route: '/network', body: {action: 'counterintel'}});
  const vassals = s.options?.vassals ?? [];
  if (vassals.length) out.push({label: 'Promote a sworn vassal for service in war', route: '/military-command', body: {action: 'reward'},
    input: {kind: 'select', key: 'other', options: vassals.map(v => ({value: v.id, label: v.name}))},
    input2: {kind: 'select', key: 'reward', options: [['knight', 3], ['captain', 5], ['general', 10], ['marshal', 15]].map(([r, v]) => ({value: r, label: r + ' (needs ' + v + ' victories)'}))}});
  out.push({label: 'Issue standing orders to your steward', route: '/governance', body: {action: 'orders', region: r.id, relief: true, defense: true}, input: amount('reserve', 100, 200)});
  return out;
}

export function factionOptions(s) {
  const out = [];
  for (const f of Object.values(s.court?.factions ?? {})) if (f.leader === s.actor.id)
    out.push({label: 'Fund your faction ' + (f.name ?? ''), route: '/court', body: {action: 'fund', faction: f.id}, input: amount()});
  return out;
}

// Journal entries are already readable; this only formats them.
export function journalLines(s, limit = 15) {
  return (s.actionJournal ?? []).slice(0, limit).map(e => 'Day ' + e.day + ' \u00b7 ' + e.label + (e.detail ? ' (' + e.detail + ')' : '') + (e.effects?.length ? ': ' + e.effects.join(', ') : ''));
}

// window.prompt asks for internal ids in older controls; offer numbered real choices instead.
export function idChoices(message, s) {
  const m = String(message);
  if (!/\bIDs?\b/.test(m)) return null;
  const contacts = [...(s.family ?? []), ...(s.localContacts ?? [])].filter((x, i, a) => x?.id && a.findIndex(y => y.id === x.id) === i);
  // Every ID prompt gets its own eligible list; an empty one says so. Nothing here may reveal who is secretly an agent.
  const people = contacts.map(c => ({value: c.id, label: c.name ?? 'someone'})).sort((x, y) => x.label.localeCompare(y.label)), person = id => contacts.find(c => c.id === id)?.name ?? 'someone';
  if (/conspiracy/i.test(m)) return (s.succession?.plots ?? []).filter(p => p.exposedBy === s.actor.id && p.status !== 'exposed').map(p => ({value: p.id, label: 'Conspiracy of ' + person(p.leader) + ' (' + words(p.status) + ')'}));
  if (/Agent/i.test(m)) { const mine = new Set((s.network?.agents ?? []).map(a => a.id)); return people.filter(p => !mine.has(p.value)); }
  if (/unicorn|animal/i.test(m)) return (s.companions?.pets ?? []).filter(p => p.alive && (!/unicorn/i.test(m) || p.species === 'unicorn')).map(p => ({value: p.id, label: p.name}));
  if (/Building/i.test(m)) return (s.network?.buildings ?? []).filter(b => b.owner === s.actor.id).map(b => ({value: b.id, label: words(b.kind)}));
  if (/destination/i.test(m)) return (s.destinations ?? []).filter(r => r.id !== s.region?.id).map(r => ({value: r.id, label: r.name}));
  if (/Property/i.test(m)) return (s.properties ?? []).filter(p => p.owner === s.actor.id).map(p => ({value: p.id, label: words(p.kind ?? 'property') + (p.place ? ' at ' + p.place : '')}));
  if (/Business/i.test(m)) return (s.enterprises?.records ?? s.enterprises ?? []).filter?.(e => e?.id).map(e => ({value: e.id, label: e.name ?? words(e.kind ?? 'business')})) ?? [];
  if (/Institution/i.test(m)) return (s.institutions ?? []).map(i => ({value: i.id, label: i.name}));
  if (/Region/i.test(m)) return [s.region, ...(s.destinations ?? [])].filter(Boolean).map(r => ({value: r.id, label: r.name}));
  return people;
}

export function installIdPrompt(getState, nativePrompt = globalThis.prompt?.bind(globalThis)) {
  if (!nativePrompt || globalThis.prompt?.ioWrapped) return;
  const wrapped = (message, value) => {
    const s = getState(), choices = s && idChoices(message, s);
    if (!choices) return nativePrompt(message, value);
    if (!choices.length) { nativePrompt(String(message).replace(/\s*IDs?\b.*/, '') + ': there is nothing suitable to choose right now.'); return null; }
    const list = choices.slice(0, 30).map((c, n) => (n + 1) + '. ' + c.label).join('\n');
    const answer = nativePrompt(String(message).replace(/\s*IDs?\b/, '') + ' \u2014 enter a number:\n' + list, '1');
    if (answer === null) return null;
    const n = Number(answer.trim());
    return Number.isInteger(n) && choices[n - 1] ? choices[n - 1].value : answer.trim();
  };
  wrapped.ioWrapped = true;
  globalThis.prompt = wrapped;
}

// Renders option lists into a section with readable inputs and confirmations.
export function renderOptions(ctx, parent, title, options) {
  if (!options.length) return null;
  const box = document.createElement('div'); box.className = 'ioCard ioJourney';
  const h = document.createElement('h3'); h.textContent = title; box.append(h);
  for (const o of options) {
    if (o.note) { const p = document.createElement('p'); p.className = 'ioNote'; p.textContent = o.note; box.append(p); continue; }
    const row = document.createElement('div'); row.className = 'ioRow';
    const inputs = [o.input, o.input2].filter(Boolean).map(spec => {
      let f;
      if (spec.kind === 'multi') { f = document.createElement('select'); f.multiple = true; f.size = Math.min(6, spec.options.length); f.setAttribute('aria-label', 'Choose ' + words(spec.key) + ' (first is honoured)'); for (const c of spec.options) { const opt = document.createElement('option'); opt.value = c.value; opt.textContent = c.label; f.append(opt); } }
      else if (spec.kind === 'select') { f = document.createElement('select'); for (const c of spec.options) { const opt = document.createElement('option'); opt.value = c.value; opt.textContent = c.label; f.append(opt); } }
      else { f = document.createElement('input'); f.type = 'number'; f.min = spec.min ?? 0; f.value = spec.value ?? spec.min ?? 0; f.inputMode = 'numeric'; f.setAttribute('aria-label', words(spec.key)); }
      row.append(f); return [spec, f];
    });
    ctx.button(row, o.label, async () => {
      if (o.confirm && !(await (await import('/ui-kit.js')).askConfirm(o.confirm))) return;
      const body = {...o.body};
      for (const [spec, f] of inputs) body[spec.key] = spec.kind === 'number' ? Number(f.value) : spec.kind === 'multi' ? [...f.selectedOptions].map(x => x.value) : f.value;
      await ctx.api(o.route, o.after ? o.after(body) : body);
    });
    box.append(row);
  }
  parent.append(box);
  return box;
}

// --- Choice clarity (gameplay-006, owner screenshot) ---------------------------------------------
// Bare enum buttons become explicit verb + object labels. Effects are stated only where verified in
// the engine source (rite traits, patronage, mission branches, expeditions); otherwise the label only
// says what the action is. Keyed by page, then by the button's exact text.
const RITE = {
  plan: 'Plan a careful route across (+4 insight)', persevere: 'Push straight through the crossing (+4 courage)', cooperate: 'Lead the group across together (+4 leadership)',
  share: 'Share your scarce supplies with the stranger (+4 empathy)', organize: 'Organize others to help the stranger (+4 stewardship)', continue: 'Keep your supplies and continue on your way (+4 independence)',
  mediate: 'Mediate between the two companions (+4 diplomacy)', uphold: 'Hold them to the promise as it was made (+4 loyalty)', investigate: 'Find out what was really promised (+4 learning)',
  warrior: 'Pursue the calling of a warrior (+4 martial)', scholar: 'Pursue the calling of a scholar (+4 learning)', merchant: 'Pursue the calling of a merchant (+4 commerce)',
  steward: 'Pursue the calling of a steward (+4 stewardship)', diplomat: 'Pursue the calling of a diplomat (+4 diplomacy)'};
export const CHOICE_TEXT = {
  Overview: RITE,
  Missions: {press: 'Press on with the dispatch (+5 standing with the giver)', caution: 'Proceed with caution (+2 standing)', aid: 'Send provisions to aid the effort (costs 5 food, +8 standing)'},
  'Pacts and sacred journeys': {explore: 'Explore deeper (a spring heals; a crypt may injure you, with more learning and influence)', retreat: 'Turn back safely (no reward, no risk)'},
  'Religious authority and relics': {deny: 'Plead innocent before the tribunal', admit: 'Admit the charge before the tribunal', ward: 'Perform a warding rite', relic: 'Venerate a relic', invoke: 'Invoke divine favour',
    explore: 'Explore deeper (more learning, possible injury)', retreat: 'Turn back safely (no reward, no risk)',
    acquit: 'Acquit the accused', censure: 'Censure the accused', dismiss: 'Dismiss the case'},
  Beliefs: {'sunni with Sufi tradition': 'Embrace Sunni Islam with the Sufi tradition', 'shia with Sufi tradition': 'Embrace Shia Islam with the Sufi tradition'},
  Court: {accept: 'Accept this offer', decline: 'Decline this offer', peace: 'Propose peace to the chosen ruler', alliance: 'Propose an alliance to the chosen ruler', scout: 'Send scouts to report on them', persuade: 'Try to persuade them', faction: 'Invite them to your faction'},
  Campaigns: {garrison: 'Station soldiers at the chosen place', withdraw: 'Withdraw your garrison', equipment: 'Equip your soldiers', ship: 'Ship soldiers by sea', surrender: 'Surrender the chosen place', ransom: 'Ransom the chosen captive', release: 'Release the chosen captive',
    transfer: 'Transfer this property to the chosen person', divide: 'Divide shares of this property with them', grant: 'Grant this property to them for service', service: 'Set the service owed for this grant', revoke: 'Revoke this grant', tax: 'Set the rent or tax on this property', regent: 'Appoint them regent of this property'},
  Service: {seek: 'Ask the chosen patron to take you into service', accept: 'Accept the offer of service', decline: 'Decline the offer of service', leave: 'Leave your current service', mentor: 'Mentor the chosen person',
    join: 'Join the chosen institution', study: 'Study at the chosen institution', donate: 'Donate the amount to the institution', pilgrimage: 'Make a pilgrimage', craft: 'Craft a sacred object', spell: 'Practise a sacred rite'},
  Military: {balanced: 'Order a balanced battle line', assault: 'Order an all-out assault', defensive: 'Order a defensive stand', withdraw: 'Order a fighting withdrawal'},
  Fealty: {gift: 'Give a gift of gold (+2 loyalty and trust, more for larger gifts, up to +8)', visit: 'Pay a visit in person (+4 loyalty and trust)', advice: 'Offer counsel (+3 loyalty and trust)', praise: 'Offer public praise (+3 loyalty and trust)',
    accept: 'Accept the request', decline: 'Decline the request', grant: 'Grant the settlement', withhold: 'Withhold the settlement', defer: 'Defer the decision'},
  'Intelligence and household': {'doubleAccept covert offer': 'Accept the covert offer as a double agent', 'doubleDecline covert offer': 'Refuse the covert offer and stay loyal', 'accept agent offer': 'Accept the agent\u2019s offer', 'decline agent offer': 'Decline the agent\u2019s offer'},
  'Feudal obligations': {'accept accord': 'Accept the proposed accord', 'decline accord': 'Decline the proposed accord'},
  Life: {'accept guardian duty': 'Accept the duty of guardian', 'decline guardian duty': 'Decline the duty of guardian'},
};
export function clarifyLabel(page, text) {
  const t = String(text ?? '').trim();
  return CHOICE_TEXT[page]?.[t] ?? null;
}

// --- Actionable refusals -----------------------------------------------------------------------
// The engine's generic refusals ("property unavailable") become reasons and next steps, computed from
// the player's own state and the rules in the engine source. Unknown refusals are left unchanged.
export function explainRefusal(route, body, message, s) {
  const m = String(message ?? ''), a = s?.actor ?? {}, gold = a.gold ?? 0;
  const need = list => list.filter(Boolean).join(' ');
  switch (m) {
    case 'invalid double offer': return 'A double offer works only on someone here who already serves another as an agent, is not already turned and has no offer waiting. It costs 15 gold' + (gold < 15 ? ' (you have ' + gold + ')' : '') + '.';
    case 'property unavailable': return need(['You can buy property only at a village, holding or site in the region you are in, if nobody else owns it.',
      PRICE[body?.kind] && gold < PRICE[body.kind] ? 'A ' + body.kind + ' costs ' + PRICE[body.kind] + ' gold; you have ' + gold + '.' : '',
      'Use \u201cBuy a home here\u201d on a nearby settlement in the atlas, or the property list on the Campaigns page.']);
    case 'materials unavailable': return 'Crafting costs 10 gold' + (gold < 10 ? ' (you have ' + gold + ')' : '') + ' and needs at least 3 units of wood or iron in this region\u2019s market. Try another region or wait for supply.';
    case 'craft unavailable': return 'Crafting needs the artisan profession, once per day, and you must not be travelling.';
    case 'patronage unavailable': return 'Patronage is at least 10 gold' + (gold < 10 ? ' (you have ' + gold + ')' : '') + ', given in person in the institution\u2019s region (the Grand Library accepts patrons from anywhere).';
    case 'founding unavailable': return 'Founding costs 100 gold' + (gold < 100 ? ' (you have ' + gold + ')' : '') + ', needs a matching active profession, and a name not already used in this region.';
    case 'cannot adopt': return 'Adopting needs the animal\u2019s fee, a name, space in your household and, for rare animals, leadership 60. Unicorns cannot be adopted.';
    case 'appointment unauthorized': return 'Only a ruler can appoint officers, and only people of your realm who have sworn fealty to you.';
    case 'insufficient supplies': return 'This dispatch costs more gold or provisions than you carry. The cost is shown on the mission.';
    case 'troops required': return 'Assault and defence approaches need soldiers committed. Recruit a levy on the Military page or choose another approach.';
    case 'cannot march': return 'Marching needs soldiers, a neighbouring destination, no march already under way, and no active mission.';
    case 'marriage unavailable': return 'Both of you must be unmarried adults in the same region, not close kin, with courtship allowed. Eligible partners are listed on the marriage page.';
    case 'no eligible bloodline claim': return 'Claims come from descent from a ruler or from a displaced ruling family. The Succession page lists any you hold.';
    case 'Conversation unavailable': return 'Conversations happen in person in a tavern: you both need to be at the same tavern, adults, and not travelling.';
    case 'The acquaintance declines to talk': return 'They do not trust you enough yet (trust 25 is needed). Host them at a gathering first.';
    case 'invalid gathering': return 'Choose 1 to 12 adult guests who are in your region; you can host once every 7 days.';
    case 'insufficient provisions': return 'You need the gathering\u2019s gold and food, plus 2 of each per guest.';
    case 'Travel unavailable': return 'Personal travel is not possible while someone has stopped you on the road (answer them first), while you lead soldiers (march them instead), are on an active mission or journey, or are a captive. You also cannot travel to the place you are already in.';
    case 'Destination is not adjacent': return 'You can travel within your region or to a neighbouring one.';
    case 'too many requests': return 'You are acting faster than the server allows. Wait a few seconds and try again.';
    default: return null;
  }
}
const PRICE = {home: 60, farm: 120, shop: 180, estate: 400};
