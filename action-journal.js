import {displayName} from './npc-identity.js';
// Player action journal (v0.40). After every successful player action the server records what the
// player did and the visible effect on their own character, so consequences persist across devices and
// sessions instead of living only in the browser. Free text from request bodies is never stored.

export const JOURNAL_LIMIT = 120;

const LABELS = {
  '/road-encounter': 'Road encounter', '/personal-combat': 'Friendly bout', '/venue': 'Tavern or library', '/wardrobe': 'Wardrobe', '/equip': 'Equipment',
  '/trade': 'Market trade', '/route': 'Caravan', '/recruit': 'Recruitment', '/march': 'March', '/battle': 'Battle',
  '/siege': 'Siege', '/demobilize': 'Demobilization', '/property': 'Property', '/production-chain': 'Workshop',
  '/craft-item': 'Crafting', '/career': 'Profession', '/train': 'Training', '/decide': 'Mission', '/branch': 'Mission',
  '/faith': 'Faith', '/sacred': 'Sacred life', '/institution': 'Institution', '/livelihood': 'Contract',
  '/economy': 'Commerce', '/enterprise': 'Enterprise', '/hospitality': 'Hospitality', '/household': 'Household',
  '/dynastic': 'Family', '/succession': 'Succession', '/politics': 'Politics', '/court': 'Court', '/governance': 'Governance',
  '/diplomacy/respond': 'Diplomacy', '/war': 'War', '/realm-war': 'War', '/lordship': 'Lordship', '/accord': 'Diplomacy', '/network': 'Intelligence', '/military-command': 'Command',
  '/levy': 'Levy', '/personal-travel': 'Travel', '/player-party': 'Travelling together', '/naval': 'Fleet', '/fleet': 'Fleet', '/character/create': 'Descendant',
  '/family/grant': 'Family grant', '/population-policy': 'Population policy', '/weather-ritual': 'Weather rite',
  '/heal': 'Healing', '/equip': 'Equipment', '/estate/tax': 'Estate tax', '/region/tax': 'Regional tax', '/rebellion': 'Rebellion',
  '/world-depth': 'Pacts and councils', '/higher-sacred': 'Sacred studies', '/formation': 'Companions', '/service': 'Service',
  '/hierarchy': 'Fealty', '/compact': 'Compact', '/venue': 'Venue', '/conservation': 'Conservation', '/advancement': 'Advancement',
  '/settlement': 'Settlement', '/tavern-conversation': 'Conversation', '/conversation-share': 'Conversation', '/conversation-respond': 'Conversation', '/settlement-interior': 'Settlement', '/rite': 'Rite of Becoming', '/childhood': 'Childhood', '/duty': 'Duty',
};
// Routes that only change preferences, sessions or reading state are not gameplay events.
const SKIP = new Set(['/logout', '/notices/read', '/report', '/character/select', '/conversation-consent', '/life-news-privacy', '/alpha-life']);
// Short, safe identifiers from the request (never free text).
const SAFE = /^[A-Za-z][A-Za-z0-9 -]{0,23}$/;
const pretty = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();

const FIELDS = [['gold', 'Gold'], ['food', 'Provisions'], ['soldiers', 'Soldiers'], ['renown', 'Renown'], ['ships', 'Ships']];

export function actionEffects(before, after) {
  if (!before || !after) return [];
  const out = [];
  for (const [k, label] of FIELDS) {
    const d = (after[k] ?? 0) - (before[k] ?? 0);
    if (d) out.push(label + ' ' + (d > 0 ? '+' : '') + d);
  }
  if (before.regionId !== after.regionId) out.push('Moved region');
  const goods = new Set([...Object.keys(before.goods ?? {}), ...Object.keys(after.goods ?? {})]);
  for (const g of goods) { const d = (after.goods?.[g] ?? 0) - (before.goods?.[g] ?? 0); if (d) out.push(pretty(g) + ' ' + (d > 0 ? '+' : '') + d); }
  const prof = p => Object.entries(p ?? {}).filter(([, v]) => v?.active).map(([k]) => k).sort().join();
  if (prof(before.professions) !== prof(after.professions)) out.push('Professions: ' + (prof(after.professions) || 'none'));
  if (before.faith !== after.faith && after.faith) out.push('Faith: ' + pretty(after.faith));
  if (before.spouse !== after.spouse) out.push(after.spouse ? 'Married' : 'Marriage ended');
  return out;
}

export function recordAction(w, actorId, route, body, beforeWorld) {
  if (SKIP.has(route) || !w.actors[actorId]) return null;
  const detail = [body?.action, body?.kind, body?.mode, body?.decision, body?.choice]
    .filter(x => typeof x === 'string' && SAFE.test(x)).map(pretty);
  const place = typeof body?.destination === 'string' && w.geography?.places?.[body.destination]; // canonical names only
  if (place) detail.push('to ' + place.name);
  const other = ['/tavern-conversation', '/conversation-share', '/conversation-respond'].includes(route) && typeof body?.other === 'string' && w.actors[body.other]; // whom you spoke with (a name, never message text)
  if (other) detail.push('with ' + displayName(w, other));
  const item = typeof body?.item === 'string' && w.actors[actorId]?.items?.[body.item];
  if (item && SAFE.test(String(item.type).replace(/_/g, ' '))) detail.push(pretty(String(item.type).replace(/_/g, ' ')));
  const entry = {day: w.day, route, label: LABELS[route] ?? pretty(route.replace(/^\//, '')),
    detail: [...new Set(detail)].join(' · '), effects: actionEffects(beforeWorld?.actors?.[actorId], w.actors[actorId])};
  const list = (w.actionJournal ??= {})[actorId] ??= [];
  list.push(entry);
  if (list.length > JOURNAL_LIMIT) list.splice(0, list.length - JOURNAL_LIMIT);
  return entry;
}

// Only the requesting character's own journal is ever returned.
export function journalView(w, actorId, limit = 40) {
  return (w.actionJournal?.[actorId] ?? []).slice(-limit).reverse();
}
